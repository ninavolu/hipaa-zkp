"use strict";
// test_new_circuit.js — Verify the recompiled eligibility circuit (8 constraints,
// two-stage Poseidon commitment) accepts/rejects the 10 dummy patients as expected.
//
// This checks circuit LOGIC by computing a witness for each patient (witness
// calculation runs every <== and === check, so an unsatisfied constraint throws
// "Assert Failed"). It does NOT run the full Groth16 setup/prove/verify — that
// requires a trusted setup (powers of tau + zkey) which is too slow to complete
// in this sandbox for a ~4000-constraint circuit.

const fs = require("fs");
const path = require("path");
const { buildPoseidon } = require("circomlibjs");
const { padCodes, icd10ToField } = require("../prover/utils/encoding");
const { DUMMY_PATIENTS, TARGET_TRIAL } = require("./dummy_patients");

const MAX_CODES = 14;
const MAX_MEDS = 8;
const WASM_PATH = path.join(__dirname, "..", "build", "eligibility_js", "eligibility.wasm");
const WC_PATH = path.join(__dirname, "..", "build", "eligibility_js", "witness_calculator.js");

async function main() {
  const poseidon = await buildPoseidon();
  const F = poseidon.F;
  const wasmBuffer = fs.readFileSync(WASM_PATH);
  const witnessCalculatorBuilder = require(WC_PATH);
  const wc = await witnessCalculatorBuilder(wasmBuffer);

  let pass = 0;
  let fail = 0;

  for (const patient of DUMMY_PATIENTS) {
    const { age, diagnosis_codes, consent, lab_value, medications } = patient.record;

    const paddedCodes = padCodes(diagnosis_codes, MAX_CODES);
    const paddedMeds = padCodes(medications, MAX_MEDS);

    const hasherA = poseidon([BigInt(age), ...paddedCodes, BigInt(consent ? 1 : 0)]);
    const hasherB = poseidon([BigInt(lab_value), ...paddedMeds]);
    const commitmentField = poseidon([hasherA, hasherB]);
    const commitment = F.toObject(commitmentField);

    const input = {
      age: age,
      diagnosis_codes: paddedCodes.map(String),
      consent: consent ? "1" : "0",
      lab_value: lab_value,
      medication_codes: paddedMeds.map(String),
      commitment: commitment.toString(),
      target_code: icd10ToField(TARGET_TRIAL.required_code).toString(),
      target_code_2: icd10ToField(TARGET_TRIAL.required_code_2).toString(),
      lab_min: TARGET_TRIAL.lab_min,
      lab_max: TARGET_TRIAL.lab_max,
      excluded_med_code: icd10ToField(TARGET_TRIAL.excluded_medication).toString(),
    };

    let satisfied;
    let error = null;
    try {
      await wc.calculateWitness(input, /* sanityCheck */ true);
      satisfied = true;
    } catch (e) {
      satisfied = false;
      error = e.message.split("\n")[0];
    }

    const ok = satisfied === patient.expected;
    if (ok) pass++; else fail++;

    console.log(
      `${ok ? "OK  " : "FAIL"}  expected=${patient.expected}  got=${satisfied}  ${patient.label}`
    );
    if (!ok) {
      console.log(`      -> ${error || "(no error, but constraints unexpectedly satisfied)"}`);
    }
  }

  console.log(`\n${pass}/${pass + fail} patients matched their expected outcome.`);
  if (fail > 0) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
