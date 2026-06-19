"use strict";
// prover/app.js — Hospital-side prover service.
// Handles patient record storage and ZK proof generation.
// This service stays INSIDE the hospital firewall.

require("dotenv").config({ path: require("path").join(__dirname, "../.env") });

const express = require("express");
const patientRouter = require("./routes/patient");
const eligibilityRouter = require("./routes/eligibility");

const app = express();
const PORT = process.env.PROVER_PORT || 3001;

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

// ── Routes ────────────────────────────────────────────────────────────────────

// Store a new encrypted patient record
app.use("/patient", patientRouter);

// Generate ZK proof for a patient + trial criteria
// POST /eligibility/proof
app.use("/eligibility", eligibilityRouter);

// Health check
app.get("/health", (_req, res) => {
  res.json({ service: "zkp-prover", status: "ok", ts: new Date().toISOString() });
});

// ── Catch-all 404 ─────────────────────────────────────────────────────────────
app.use((_req, res) => {
  res.status(404).json({ error: "Not found" });
});

// ── Global error handler ──────────────────────────────────────────────────────
app.use((err, _req, res, _next) => {
  console.error("Unhandled error:", err);
  res.status(500).json({ error: "Internal server error" });
});

app.listen(PORT, () => {
  console.log(`[Prover] Listening on port ${PORT}`);
  console.log(`[Prover] POST /patient            — store encrypted patient`);
  console.log(`[Prover] POST /eligibility/proof  — generate ZK proof (internal only)`);
});

module.exports = app;
