"use strict";
// verifier/app.js — Trial sponsor verifier service.
// Receives a ZK proof + public signals and returns eligible: true/false.
// This service can be hosted by the sponsor — it learns NOTHING about the patient.

require("dotenv").config({ path: require("path").join(__dirname, "../.env") });

const express = require("express");
const snarkjs = require("snarkjs");
const path = require("path");
const fs = require("fs");

const app = express();
const PORT = process.env.VERIFIER_PORT || 3002;

// Verification key is public — it encodes the circuit structure, not any secrets.
// Both parties can share and audit it.
const VKEY_PATH = path.join(__dirname, "../build/verification_key.json");

// Allow the Flutter web app (served on a different localhost port) to call this API.
// In production, restrict this to your actual app's origin.
app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.header("Access-Control-Allow-Headers", "Content-Type, Accept");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

app.use(express.json());

// ── Load verification key once at startup ─────────────────────────────────────

let vkey = null;
try {
  vkey = JSON.parse(fs.readFileSync(VKEY_PATH, "utf8"));
  console.log("[Verifier] Verification key loaded.");
} catch (err) {
  console.error(`[Verifier] Could not load verification key at ${VKEY_PATH}`);
  console.error("           Run scripts/setup_circuit.sh first.");
  process.exit(1);
}

// ── POST /eligibility/verify ──────────────────────────────────────────────────
//
// Request body:
//   proof         — Groth16 proof object { pi_a, pi_b, pi_c, protocol }
//   public_signals — array of 6 decimal strings:
//                    [commitment, target_code, target_code_2, lab_min, lab_max, excluded_med_code]
//   trial_id      — string, echoed back in response
//
// Response:
//   { eligible: bool, trial_id: string, verified_at: string }
//
// The verifier NEVER receives age, diagnosis codes, consent, lab value, medications, or patient_id.

app.post("/eligibility/verify", async (req, res) => {
  const { proof, public_signals, trial_id } = req.body;

  if (!proof || !public_signals || !trial_id) {
    return res.status(400).json({
      error: "proof, public_signals, and trial_id are required",
    });
  }

  if (!Array.isArray(public_signals) || public_signals.length !== 6) {
    return res.status(400).json({
      error: "public_signals must be an array of exactly 6 elements " +
             "[commitment, target_code, target_code_2, lab_min, lab_max, excluded_med_code]",
    });
  }

  let eligible = false;
  try {
    eligible = await snarkjs.groth16.verify(vkey, public_signals, proof);
  } catch (err) {
    console.error("Verification error:", err.message);
    return res.status(400).json({
      error: "Proof verification failed — proof may be malformed",
    });
  }

  return res.status(200).json({
    eligible,
    trial_id,
    verified_at: new Date().toISOString(),
    // Intentionally omit: patient age, diagnosis codes, consent, identity
  });
});

// ── GET /circuit/vkey — serve the verification key publicly (optional) ─────────
// Sponsors can use this to verify proofs locally without calling this service.
app.get("/circuit/vkey", (_req, res) => {
  res.json(vkey);
});

// ── Health check ──────────────────────────────────────────────────────────────
app.get("/health", (_req, res) => {
  res.json({ service: "zkp-verifier", status: "ok", ts: new Date().toISOString() });
});

app.listen(PORT, () => {
  console.log(`[Verifier] Listening on port ${PORT}`);
  console.log(`[Verifier] POST /eligibility/verify — verify a ZK proof`);
  console.log(`[Verifier] GET  /circuit/vkey        — fetch verification key`);
});

module.exports = app;
