pragma circom 2.0.0;

// circomlib must be installed: npm install circomlib
include "../node_modules/circomlib/circuits/poseidon.circom";
include "../node_modules/circomlib/circuits/comparators.circom";

// EligibilityCheck proves that a patient record (committed via a two-stage
// Poseidon hash) satisfies all trial criteria without revealing any PHI.
//
// Private inputs (never leave the prover):
//   age                    — integer 0–120
//   diagnosis_codes[16]    — ICD-10 codes encoded as field elements; pad unused slots with 0
//   consent                — 1 = consented, 0 = not
//   lab_value              — a lab result encoded as an integer (e.g. HbA1c x10, so 8.2% -> 82)
//   medication_codes[8]    — current medications encoded as field elements; pad unused slots with 0
//
// Public inputs (shared with verifier):
//   commitment             — Poseidon(hasherA.out, hasherB.out) — see "Commitment" below
//   target_code            — the first ICD-10 code the trial requires (as field element)
//   target_code_2          — the second ICD-10 code the trial requires (as field element)
//   lab_min, lab_max       — acceptable range for lab_value
//   excluded_med_code      — a medication that disqualifies the patient if present (as field element)
//
// Circuit enforces:
//   1. age ∈ [18, 65]
//   2. target_code appears in diagnosis_codes[]
//   3. target_code_2 appears in diagnosis_codes[]        (second required code — both must hold)
//   4. consent == 1
//   5. lab_value ∈ [lab_min, lab_max]                     (e.g. HbA1c within the trial's range)
//   6. excluded_med_code does NOT appear in medication_codes[]  (exclusion criterion)
//   7. commitment matches the actual private data
//
// Commitment:
//   Poseidon only supports up to 16 inputs per call, and a single hash over
//   (age + 14 diagnosis codes + consent + lab_value + 8 medication codes) would
//   be 25 inputs — too many for one call. So the commitment is built in two
//   stages, like a small Merkle tree:
//     hasherA = Poseidon(age, diagnosis_codes[0..13], consent)   — 16 inputs
//     hasherB = Poseidon(lab_value, medication_codes[0..7])      — 9 inputs
//     commitment = Poseidon(hasherA.out, hasherB.out)            — 2 inputs
//   Both stages must be recomputed from the private record, so the proof is
//   still tied to one specific patient — including the new fields.

template EligibilityCheck(MAX_CODES, MAX_MEDS) {
    // ── Private signals ──────────────────────────────────────────────────────
    signal input age;
    signal input diagnosis_codes[MAX_CODES];
    signal input consent;
    signal input lab_value;
    signal input medication_codes[MAX_MEDS];

    // ── Public signals ───────────────────────────────────────────────────────
    signal input commitment;
    signal input target_code;
    signal input target_code_2;
    signal input lab_min;
    signal input lab_max;
    signal input excluded_med_code;

    // ── Constraint 1: age >= 18 ──────────────────────────────────────────────
    // GreaterEqThan(n) works on n-bit values. Age 0-120 fits in 8 bits (2^8 = 256).
    component gte18 = GreaterEqThan(8);
    gte18.in[0] <== age;
    gte18.in[1] <== 18;
    gte18.out === 1;

    // ── Constraint 2: age <= 65 ──────────────────────────────────────────────
    component lte65 = LessEqThan(8);
    lte65.in[0] <== age;
    lte65.in[1] <== 65;
    lte65.out === 1;

    // ── Constraint 3: consent == 1 ───────────────────────────────────────────
    consent === 1;

    // ── Constraint 4: target_code ∈ diagnosis_codes[] ───────────────────────
    // For each slot: check if codes[i] == target_code (IsEqual returns 1 or 0).
    // Running sum must be >= 1 (at least one match).
    component eq1[MAX_CODES];
    signal match_sum_1[MAX_CODES + 1];
    match_sum_1[0] <== 0;

    for (var i = 0; i < MAX_CODES; i++) {
        eq1[i] = IsEqual();
        eq1[i].in[0] <== diagnosis_codes[i];
        eq1[i].in[1] <== target_code;
        match_sum_1[i + 1] <== match_sum_1[i] + eq1[i].out;
    }

    component found1 = GreaterEqThan(5);
    found1.in[0] <== match_sum_1[MAX_CODES];
    found1.in[1] <== 1;
    found1.out === 1;

    // ── Constraint 5: target_code_2 ∈ diagnosis_codes[] ─────────────────────
    // Second required diagnosis code — checked the same way as target_code.
    // Both constraint 4 and constraint 5 must hold (AND), so the trial can
    // require a comorbidity (e.g. diabetes AND hypertension).
    component eq2[MAX_CODES];
    signal match_sum_2[MAX_CODES + 1];
    match_sum_2[0] <== 0;

    for (var i = 0; i < MAX_CODES; i++) {
        eq2[i] = IsEqual();
        eq2[i].in[0] <== diagnosis_codes[i];
        eq2[i].in[1] <== target_code_2;
        match_sum_2[i + 1] <== match_sum_2[i] + eq2[i].out;
    }

    component found2 = GreaterEqThan(5);
    found2.in[0] <== match_sum_2[MAX_CODES];
    found2.in[1] <== 1;
    found2.out === 1;

    // ── Constraint 6: lab_value ∈ [lab_min, lab_max] ─────────────────────────
    // Same range-check pattern as age, applied to a lab result
    // (e.g. HbA1c x10, so "between 7.0% and 10.0%" is lab_min=70, lab_max=100).
    component labGte = GreaterEqThan(8);
    labGte.in[0] <== lab_value;
    labGte.in[1] <== lab_min;
    labGte.out === 1;

    component labLte = LessEqThan(8);
    labLte.in[0] <== lab_value;
    labLte.in[1] <== lab_max;
    labLte.out === 1;

    // ── Constraint 7: excluded_med_code NOT in medication_codes[] ───────────
    // Mirror image of constraints 4/5: the running sum of matches must be
    // exactly 0 — none of the patient's medications may equal the excluded code.
    component eqMed[MAX_MEDS];
    signal med_match_sum[MAX_MEDS + 1];
    med_match_sum[0] <== 0;

    for (var i = 0; i < MAX_MEDS; i++) {
        eqMed[i] = IsEqual();
        eqMed[i].in[0] <== medication_codes[i];
        eqMed[i].in[1] <== excluded_med_code;
        med_match_sum[i + 1] <== med_match_sum[i] + eqMed[i].out;
    }

    med_match_sum[MAX_MEDS] === 0;

    // ── Constraint 8: commitment matches private inputs (two-stage hash) ────
    // Stage A — unchanged from the original circuit: age, diagnosis codes, consent.
    component hasherA = Poseidon(MAX_CODES + 2);
    hasherA.inputs[0] <== age;
    for (var i = 0; i < MAX_CODES; i++) {
        hasherA.inputs[i + 1] <== diagnosis_codes[i];
    }
    hasherA.inputs[MAX_CODES + 1] <== consent;

    // Stage B — new fields: lab value and medication list.
    component hasherB = Poseidon(MAX_MEDS + 1);
    hasherB.inputs[0] <== lab_value;
    for (var i = 0; i < MAX_MEDS; i++) {
        hasherB.inputs[i + 1] <== medication_codes[i];
    }

    // Final commitment combines both stages.
    component hasherFinal = Poseidon(2);
    hasherFinal.inputs[0] <== hasherA.out;
    hasherFinal.inputs[1] <== hasherB.out;
    hasherFinal.out === commitment;
}

// Instantiate with 14 diagnosis code slots and 8 medication slots.
// The `public` pragma declares which signals are exposed in publicSignals[].
component main {public [commitment, target_code, target_code_2, lab_min, lab_max, excluded_med_code]} = EligibilityCheck(14, 8);
