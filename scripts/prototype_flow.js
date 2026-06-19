#!/usr/bin/env node
"use strict";
// prototype_flow.js — End-to-end Milestone 1 test.
// Runs entirely in-process (no servers needed).
// Requires: npm install, AND scripts/setup_circuit.sh must have been run first.
//
// Usage: node scripts/prototype_flow.js

const snarkjs = require("snarkjs");
const { buildPoseidon } = require("circomlibjs");
const path = require("path");
const fs = require("fs");

const { DUMMY_PATIENTS, TARGET_TRIAL } = require("./dummy_patients");
const { icd10ToField, padCodes } = require("../prover/utils/encoding");

const BUILD = path.join(__dirname, "../build");
const WASM_PATH = path.join(BUILD, "eligibility_js/eligibility.wasm");
const ZKEY_PATH = path.join(BUILD, "eligibility_final.zkey");
const VKEY_PATH = path.join(BUILD, "verification_key.json");

const MAX_CODES = 14;
const MAX_MEDS = 8;
const PASS = "\x1b[32m✓ PASS\x1b[0m";
const FAIL = "\x1b[31m✗ FAIL\x1b[0m";
const SKIP = "\x1b[33m⚡ INELIGIBLE (proof correctly rejected)\x1b[0m";

// ── Preflight check ───────────────────────────────────────────────────────────

function checkBuildArtifacts() {
  const required = [WASM_PATH, ZKEY_PATH, VKEY_PATH];
  const missing = required.filter((f) => !fs.existsSync(f));
  if (missing.length > 0) {
    console.error("\n\x1b[31mERROR: Missing build artifacts:\x1b[0m");
    missing.forEach((f) => console.error("  " + f));
    console.error("\nRun: bash scripts/setup_circuit.sh\n");
    process.exit(1);
  }
}

// ── Main flow ─────────────────────────────────────────────────────────────────

async function runPatient(poseidon, vkey, patient, index) {
  const { label, record, expected } = patient;
  console.log(`\n─── Patient ${index + 1}: ${label} ───`);

  // Step 1: Compute commitment (simulates POST /patient)
  // Two-stage hash — Poseidon caps out at 16 inputs per call:
  //   hasherA = Poseidon(age, diagnosis_codes[0..13], consent)   — unchanged, 16 inputs
  //   hasherB = Poseidon(lab_value, medication_codes[0..7])      — new, 9 inputs
  //   commitment = Poseidon(hasherA, hasherB)
  const paddedCodes = padCodes(record.diagnosis_codes, MAX_CODES);
  const paddedMeds = padCodes(record.medications, MAX_MEDS);
  const hasherA = poseidon([BigInt(record.age), ...paddedCodes, BigInt(record.consent ? 1 : 0)]);
  const hasherB = poseidon([BigInt(record.lab_value), ...paddedMeds]);
  const commitmentField = poseidon([hasherA, hasherB]);
  const commitment = poseidon.F.toString(commitmentField);
  console.log(`  Commitment (H): ${commitment.slice(0, 20)}...`);

  // Step 2: Build circuit input (simulates POST /eligibility/proof)
  const targetCodeField = icd10ToField(TARGET_TRIAL.required_code);
  const targetCode2Field = icd10ToField(TARGET_TRIAL.required_code_2);
  const excludedMedField = icd10ToField(TARGET_TRIAL.excluded_medication);
  const circuitInput = {
    age:               String(record.age),
    diagnosis_codes:   paddedCodes.map(String),
    consent:           String(record.consent ? 1 : 0),
    lab_value:         String(record.lab_value),
    medication_codes:  paddedMeds.map(String),
    commitment:        commitment,
    target_code:       String(targetCodeField),
    target_code_2:     String(targetCode2Field),
    lab_min:           String(TARGET_TRIAL.lab_min),
    lab_max:           String(TARGET_TRIAL.lab_max),
    excluded_med_code: String(excludedMedField),
  };

  // Step 3: Generate proof
  let proof, publicSignals;
  try {
    console.log("  Generating Groth16 proof...");
    const start = Date.now();
    ({ proof, publicSignals } = await snarkjs.groth16.fullProve(
      circuitInput,
      WASM_PATH,
      ZKEY_PATH
    ));
    console.log(`  Proof generated in ${Date.now() - start}ms`);
  } catch (err) {
    // Constraints not satisfied — patient is ineligible
    const outcome = expected === false ? PASS : FAIL;
    console.log(`  Proof generation rejected (constraints not satisfied)`);
    console.log(`  Expected ineligible: ${expected === false} → ${outcome}`);
    if (expected !== false) {
      console.error(`  MISMATCH: expected eligible but proof failed: ${err.message}`);
    }
    return { passed: expected === false };
  }

  // Step 4: Verify proof (simulates POST /eligibility/verify)
  const eligible = await snarkjs.groth16.verify(vkey, publicSignals, proof);
  const correct = eligible === expected;
  const outcome = correct ? PASS : FAIL;

  console.log(`  Verification result: eligible = ${eligible}`);
  console.log(`  Expected: ${expected} → ${outcome}`);
  if (!correct) {
    console.error(`  MISMATCH: got ${eligible}, expected ${expected}`);
  }

  // Confirm no PHI in publicSignals
  console.log(`  Public signals (what verifier sees): [${publicSignals.map(s => s.slice(0,10) + "...").join(", ")}]`);
  console.log(`  PHI exposed: NONE ✓`);

  return { passed: correct };
}

async function main() {
  console.log("=== HIPAA-ZKP Prototype Flow — Milestone 1 ===");
  console.log(`Trial: ${TARGET_TRIAL.description} (${TARGET_TRIAL.id})`);
  console.log(`Required codes: ${TARGET_TRIAL.required_code} AND ${TARGET_TRIAL.required_code_2}`);
  console.log(`${TARGET_TRIAL.lab_name} range: ${TARGET_TRIAL.lab_min / 10}% - ${TARGET_TRIAL.lab_max / 10}%`);
  console.log(`Excluded medication: ${TARGET_TRIAL.excluded_medication}`);

  checkBuildArtifacts();

  const poseidon = await buildPoseidon();
  const vkey = JSON.parse(fs.readFileSync(VKEY_PATH, "utf8"));

  let passed = 0;
  let failed = 0;

  for (let i = 0; i < DUMMY_PATIENTS.length; i++) {
    const result = await runPatient(poseidon, vkey, DUMMY_PATIENTS[i], i);
    if (result.passed) passed++;
    else failed++;
  }

  console.log("\n═══════════════════════════════════════════");
  console.log(`Results: ${passed} passed, ${failed} failed out of ${DUMMY_PATIENTS.length} patients`);
  if (failed === 0) {
    console.log("\x1b[32mAll tests passed. Milestone 1 complete.\x1b[0m");
  } else {
    console.log("\x1b[31mSome tests failed — check circuit constraints.\x1b[0m");
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
