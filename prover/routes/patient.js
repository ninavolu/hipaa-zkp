"use strict";
// routes/patient.js — POST /patient
// Store a new encrypted patient record and return a patient_id + commitment.
// This endpoint is called by the hospital intake form (Flutter app).

const express = require("express");
const { v4: uuidv4 } = require("uuid");
const { buildPoseidon } = require("circomlibjs");
const { savePatient, patientExists, listPatients } = require("../db");
const { padCodes } = require("../utils/encoding");

const router = express.Router();
const MAX_CODES = 14;
const MAX_MEDS = 8;

// Lazily initialize Poseidon (it's async and expensive to build each request)
let poseidon = null;
async function getPoseidon() {
  if (!poseidon) poseidon = await buildPoseidon();
  return poseidon;
}

// ── Input validation ──────────────────────────────────────────────────────────

function validateRecord(body) {
  const errors = [];

  if (typeof body.age !== "number" || !Number.isInteger(body.age)) {
    errors.push("age must be an integer");
  } else if (body.age < 0 || body.age > 120) {
    errors.push("age must be between 0 and 120");
  }

  if (!Array.isArray(body.diagnosis_codes)) {
    errors.push("diagnosis_codes must be an array");
  } else if (body.diagnosis_codes.length === 0) {
    errors.push("diagnosis_codes must contain at least one code");
  } else if (body.diagnosis_codes.length > MAX_CODES) {
    errors.push(`diagnosis_codes cannot exceed ${MAX_CODES} entries`);
  } else {
    for (const code of body.diagnosis_codes) {
      if (typeof code !== "string" || code.trim().length === 0) {
        errors.push("each diagnosis_code must be a non-empty string");
        break;
      }
    }
  }

  if (typeof body.consent !== "boolean") {
    errors.push("consent must be a boolean");
  }

  if (typeof body.lab_value !== "number" || !Number.isInteger(body.lab_value)) {
    errors.push("lab_value must be an integer (e.g. HbA1c x10, so 8.2% -> 82)");
  } else if (body.lab_value < 0 || body.lab_value > 255) {
    errors.push("lab_value must be between 0 and 255");
  }

  if (!Array.isArray(body.medications)) {
    errors.push("medications must be an array (use [] if the patient takes none)");
  } else if (body.medications.length > MAX_MEDS) {
    errors.push(`medications cannot exceed ${MAX_MEDS} entries`);
  } else {
    for (const med of body.medications) {
      if (typeof med !== "string" || med.trim().length === 0) {
        errors.push("each medication must be a non-empty string");
        break;
      }
    }
  }

  return errors;
}

// ── POST /patient ─────────────────────────────────────────────────────────────

router.post("/", async (req, res) => {
  try {
    const errors = validateRecord(req.body);
    if (errors.length > 0) {
      return res.status(400).json({ error: "Validation failed", details: errors });
    }

    const { age, diagnosis_codes, consent, lab_value, medications } = req.body;
    const p = await getPoseidon();

    // Commitment is built in two stages (Poseidon caps out at 16 inputs per call):
    //   hasherA = Poseidon(age, diagnosis_codes[0..13], consent)   — unchanged, 16 inputs
    //   hasherB = Poseidon(lab_value, medication_codes[0..7])      — new, 9 inputs
    //   commitment = Poseidon(hasherA, hasherB)
    const paddedCodes = padCodes(diagnosis_codes, MAX_CODES);
    const paddedMeds = padCodes(medications, MAX_MEDS);

    const hasherA = p([BigInt(age), ...paddedCodes, BigInt(consent ? 1 : 0)]);
    const hasherB = p([BigInt(lab_value), ...paddedMeds]);
    const commitmentField = p([hasherA, hasherB]);
    const commitment = p.F.toString(commitmentField);

    // Store encrypted record
    const patientId = uuidv4();
    const record = { age, diagnosis_codes, consent, lab_value, medications };
    savePatient(patientId, record, commitment);

    // Return only the patient_id and commitment — no PHI
    return res.status(201).json({
      patient_id: patientId,
      commitment,
    });
  } catch (err) {
    console.error("POST /patient error:", err.message);
    return res.status(500).json({ error: "Internal server error" });
  }
});

// ── GET /patient — list patients (non-PHI) ───────────────────────────────────
// Used by the dashboard UI to show a patient roster. Returns only patient_id,
// commitment, and created_at — never age, codes, or consent.

router.get("/", (_req, res) => {
  try {
    const patients = listPatients();
    return res.status(200).json({ patients });
  } catch (err) {
    console.error("GET /patient error:", err.message);
    return res.status(500).json({ error: "Internal server error" });
  }
});

module.exports = router;
