"use strict";
// routes/eligibility.js — POST /eligibility/proof
// Decrypt a patient record (in-memory), run the ZK circuit, return the proof.
// This endpoint is INTERNAL — it must not be reachable by the trial sponsor.
// Place this behind a firewall or VPN in production.

const express = require("express");
const snarkjs = require("snarkjs");
const path = require("path");
const { getPatient } = require("../db");
const { icd10ToField, padCodes } = require("../utils/encoding");

const router = express.Router();
const MAX_CODES = 14;
const MAX_MEDS = 8;

const WASM_PATH = path.join(__dirname, "../../build/eligibility_js/eligibility.wasm");
const ZKEY_PATH = path.join(__dirname, "../../build/eligibility_final.zkey");

// ── POST /eligibility/proof ───────────────────────────────────────────────────

router.post("/proof", async (req, res) => {
  const {
    patient_id,
    target_code,
    target_code_2,
    lab_min,
    lab_max,
    excluded_medication,
    trial_id,
  } = req.body;

  if (!patient_id || typeof patient_id !== "string") {
    return res.status(400).json({ error: "patient_id is required" });
  }
  if (!target_code || typeof target_code !== "string") {
    return res.status(400).json({ error: "target_code is required (ICD-10 string)" });
  }
  if (!target_code_2 || typeof target_code_2 !== "string") {
    return res.status(400).json({ error: "target_code_2 is required (ICD-10 string)" });
  }
  if (typeof lab_min !== "number" || typeof lab_max !== "number") {
    return res.status(400).json({ error: "lab_min and lab_max are required numbers" });
  }
  if (!excluded_medication || typeof excluded_medication !== "string") {
    return res.status(400).json({ error: "excluded_medication is required (string, use a code that matches no real medication if the trial has no exclusion)" });
  }
  if (!trial_id || typeof trial_id !== "string") {
    return res.status(400).json({ error: "trial_id is required" });
  }

  let patientData;
  try {
    patientData = getPatient(patient_id);
  } catch (err) {
    console.error("DB error:", err.message);
    return res.status(500).json({ error: "Internal server error" });
  }

  if (!patientData) {
    return res.status(404).json({ error: "Patient not found" });
  }

  const { record, commitment } = patientData;

  // Convert private inputs to field elements
  let targetCodeField, targetCode2Field, excludedMedField, paddedCodes, paddedMeds;
  try {
    targetCodeField = icd10ToField(target_code);
    targetCode2Field = icd10ToField(target_code_2);
    excludedMedField = icd10ToField(excluded_medication);
    paddedCodes = padCodes(record.diagnosis_codes, MAX_CODES);
    paddedMeds = padCodes(record.medications, MAX_MEDS);
  } catch (err) {
    return res.status(400).json({ error: `Encoding error: ${err.message}` });
  }

  // Build the private witness — this object NEVER leaves this service
  const circuitInput = {
    age:               String(record.age),
    diagnosis_codes:   paddedCodes.map(String),
    consent:           String(record.consent ? 1 : 0),
    lab_value:         String(record.lab_value),
    medication_codes:  paddedMeds.map(String),
    commitment:        commitment,
    target_code:       String(targetCodeField),
    target_code_2:     String(targetCode2Field),
    lab_min:           String(lab_min),
    lab_max:           String(lab_max),
    excluded_med_code: String(excludedMedField),
  };

  let proof, publicSignals;
  try {
    ({ proof, publicSignals } = await snarkjs.groth16.fullProve(
      circuitInput,
      WASM_PATH,
      ZKEY_PATH
    ));
  } catch (err) {
    // Constraint not satisfied (age out of range, code not found, etc.)
    // Log server-side but don't reveal why — just say ineligible.
    console.log(`Proof generation failed for patient ${patient_id}: ${err.message}`);
    return res.status(200).json({
      eligible: false,
      proof: null,
      public_signals: null,
      trial_id,
      reason: "Patient does not meet eligibility constraints",
    });
  }

  // Return proof and public signals only — no PHI
  // publicSignals = [commitment, target_code, target_code_2, lab_min, lab_max, excluded_med_code]
  // (order matches the `public [...]` list in eligibility.circom — all already public)
  return res.status(200).json({
    proof,
    public_signals: publicSignals,
    trial_id,
  });
});

module.exports = router;
