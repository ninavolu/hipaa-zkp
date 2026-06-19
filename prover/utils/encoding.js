"use strict";
// encoding.js — deterministic ICD-10 string <-> field element conversion.
//
// Circom's BN128 field holds ~254 bits. ICD-10 codes are at most 7 ASCII
// characters (7 bytes = 56 bits), so they fit safely as a single field element.
//
// Both the hospital prover and the trial sponsor must use this same encoding
// when specifying target_code in the circuit. It's public — it's just a codec.

const MAX_ICD10_LEN = 7; // ICD-10 spec maximum

/**
 * Convert an ICD-10 string like "E11.9" to a BigInt field element.
 * Empty string or null maps to 0n (unused slot sentinel).
 */
function icd10ToField(code) {
  if (!code || code.trim() === "") return 0n;
  const trimmed = code.trim().toUpperCase();
  if (trimmed.length > MAX_ICD10_LEN) {
    throw new Error(`ICD-10 code "${code}" exceeds ${MAX_ICD10_LEN} characters`);
  }
  // Interpret ASCII bytes as a big-endian integer.
  // "E11.9" -> 0x45 31 31 2E 39 -> 298257604921n
  return BigInt("0x" + Buffer.from(trimmed, "ascii").toString("hex"));
}

/**
 * Convert a field element back to an ICD-10 string (for debugging only).
 * In production you never need to decode — the prover keeps codes private.
 */
function fieldToIcd10(fieldEl) {
  const n = BigInt(fieldEl);
  if (n === 0n) return "";
  let hex = n.toString(16);
  if (hex.length % 2 !== 0) hex = "0" + hex;
  return Buffer.from(hex, "hex").toString("ascii");
}

/**
 * Pad a diagnosis_codes array to exactly MAX_CODES elements.
 * Extra slots are filled with 0n (the empty-slot sentinel).
 */
function padCodes(codes, maxCodes) {
  const fields = codes.map(icd10ToField);
  while (fields.length < maxCodes) fields.push(0n);
  return fields.slice(0, maxCodes); // truncate if somehow longer
}

module.exports = { icd10ToField, fieldToIcd10, padCodes };
