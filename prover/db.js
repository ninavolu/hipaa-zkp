"use strict";
// db.js — Encrypted patient record storage using SQLite + AES-256-GCM.
//
// Schema:
//   patients(patient_id TEXT PRIMARY KEY, iv TEXT, tag TEXT, data TEXT, commitment TEXT)
//
// The SQLite file itself is plaintext, but each row's `data` field is
// AES-256-GCM encrypted. Only the prover service (which holds the key) can
// decrypt it. The `commitment` column is a Poseidon hash — safe to store plaintext
// because it reveals nothing about the underlying record.

const Database = require("better-sqlite3");
const crypto = require("crypto");
const path = require("path");

const DB_PATH = path.join(__dirname, "../build/patients.db");
const KEY_HEX = process.env.ENCRYPTION_KEY; // 64 hex chars = 32 bytes

if (!KEY_HEX || KEY_HEX.length !== 64) {
  throw new Error("ENCRYPTION_KEY env var must be set to a 64-character hex string (32 bytes)");
}

const KEY = Buffer.from(KEY_HEX, "hex");

// Open (or create) the database
const db = new Database(DB_PATH);

// Create table if it doesn't exist
db.exec(`
  CREATE TABLE IF NOT EXISTS patients (
    patient_id  TEXT PRIMARY KEY,
    iv          TEXT NOT NULL,
    tag         TEXT NOT NULL,
    data        TEXT NOT NULL,
    commitment  TEXT NOT NULL,
    created_at  INTEGER NOT NULL DEFAULT (strftime('%s', 'now'))
  )
`);

// ── Encryption helpers ────────────────────────────────────────────────────────

function encrypt(obj) {
  const iv = crypto.randomBytes(12); // 96-bit IV recommended for GCM
  const cipher = crypto.createCipheriv("aes-256-gcm", KEY, iv);
  const json = JSON.stringify(obj);
  const encrypted = Buffer.concat([cipher.update(json, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag(); // 128-bit authentication tag
  return {
    iv: iv.toString("hex"),
    tag: tag.toString("hex"),
    data: encrypted.toString("hex"),
  };
}

function decrypt(row) {
  const iv = Buffer.from(row.iv, "hex");
  const tag = Buffer.from(row.tag, "hex");
  const data = Buffer.from(row.data, "hex");
  const decipher = crypto.createDecipheriv("aes-256-gcm", KEY, iv);
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
  return JSON.parse(decrypted.toString("utf8"));
  // Note: decrypted Buffer is automatically GC'd — no manual wipe in JS
  // For higher security, use a native addon that can zero memory explicitly.
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Store a new patient record.
 * @param {string} patientId  - UUID
 * @param {object} record     - { age, diagnosis_codes, consent, lab_value, medications }
 * @param {string} commitment - Poseidon hash as decimal string
 */
function savePatient(patientId, record, commitment) {
  const { iv, tag, data } = encrypt(record);
  const insert = db.prepare(`
    INSERT INTO patients (patient_id, iv, tag, data, commitment)
    VALUES (?, ?, ?, ?, ?)
  `);
  insert.run(patientId, iv, tag, data, commitment);
}

/**
 * Retrieve and decrypt a patient record.
 * Returns null if patient_id not found.
 * @param {string} patientId
 * @returns {{ record: object, commitment: string } | null}
 */
function getPatient(patientId) {
  const row = db
    .prepare("SELECT * FROM patients WHERE patient_id = ?")
    .get(patientId);
  if (!row) return null;
  const record = decrypt(row);
  return { record, commitment: row.commitment };
}

/**
 * Check if a patient_id already exists (for idempotency).
 */
function patientExists(patientId) {
  const row = db
    .prepare("SELECT 1 FROM patients WHERE patient_id = ?")
    .get(patientId);
  return !!row;
}

/**
 * List all patients — NON-PHI fields only (id, commitment, created_at).
 * Used by the dashboard UI to render a patient list without ever touching
 * the encrypted `data` column.
 * @returns {Array<{patient_id: string, commitment: string, created_at: number}>}
 */
function listPatients() {
  return db
    .prepare("SELECT patient_id, commitment, created_at FROM patients ORDER BY created_at DESC")
    .all();
}

module.exports = { savePatient, getPatient, patientExists, listPatients };
