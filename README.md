# HIPAA-Aware ZKP Clinical Trial Eligibility MVP

Proves a patient is eligible for a clinical trial without revealing their medical record to the trial sponsor. The circuit checks six criteria:

- Age between 18 and 65
- Has a first required diagnosis code (e.g. E11.9 — type 2 diabetes)
- Has a second required diagnosis code (e.g. I10 — hypertension, a comorbidity requirement)
- Gave consent
- A lab value (e.g. HbA1c) falls within the trial's required range
- Is NOT taking an excluded medication (e.g. warfarin, due to drug interaction risk)

See `circuits/eligibility.circom` for the exact constraints, and `scripts/dummy_patients.js` for the trial's specific thresholds and example patients.

## How it works

```
Flutter Form → POST /patient (hospital) → POST /eligibility/proof (hospital) → POST /eligibility/verify (sponsor)
                stores encrypted record    generates Groth16 ZK proof           returns eligible: true/false
                returns patient_id         returns proof + commitment            learns NOTHING about patient
```

## Prerequisites

| Tool | Version | Install |
|---|---|---|
| Node.js | ≥ 18 | https://nodejs.org |
| circom | v2.x | https://docs.circom.io/getting-started/installation/ |
| snarkjs | latest | `npm install -g snarkjs` |

## Setup (run once)

```bash
# 1. Install Node dependencies
npm install

# 2. Compile circuit + run Groth16 trusted setup (~2 min)
npm run setup
# This creates build/ with: eligibility.wasm, eligibility_final.zkey, verification_key.json

# 3. Copy env and set your encryption key
cp .env.example .env
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
# Paste the output as ENCRYPTION_KEY in .env
```

> **If you already had `build/` from before:** the circuit's signals changed (new
> `lab_value`, `medication_codes`, `target_code_2`, `lab_min`, `lab_max`,
> `excluded_med_code` inputs, plus a new two-stage commitment). Delete `build/`
> and re-run `npm run setup` so the wasm, zkey, and verification key match the
> updated `circuits/eligibility.circom`. Any patients stored under the old
> circuit will need to be re-created via `POST /patient` with the new fields.

## Milestone 1 — Run the end-to-end prototype (no servers)

```bash
npm test
# Runs 10 dummy patients through create → prove → verify
# Expected: 3 eligible, 7 ineligible — all match expected outcomes
```

## Milestone 2 — Run the API servers

```bash
# Terminal 1 — Hospital prover service (keep behind firewall)
npm run prover
# Listening on port 3001

# Terminal 2 — Sponsor verifier service
npm run verifier
# Listening on port 3002
```

**Test with curl:**

```bash
# Store a patient
curl -s -X POST http://localhost:3001/patient \
  -H "Content-Type: application/json" \
  -d '{"age":34,"diagnosis_codes":["E11.9","I10"],"consent":true,"lab_value":82,"medications":["MET","LISIN"]}' | jq

# Generate proof (copy patient_id from above)
curl -s -X POST http://localhost:3001/eligibility/proof \
  -H "Content-Type: application/json" \
  -d '{"patient_id":"<paste-id>","target_code":"E11.9","target_code_2":"I10","lab_min":70,"lab_max":100,"excluded_medication":"WARF","trial_id":"NCT04567890"}' | jq

# Verify proof (copy proof + public_signals from above)
curl -s -X POST http://localhost:3002/eligibility/verify \
  -H "Content-Type: application/json" \
  -d '{"proof":<paste-proof>,"public_signals":<paste-signals>,"trial_id":"NCT04567890"}' | jq
```

`lab_value` is an integer (HbA1c x10, so 8.2% is `82`). `medications` is an array of short codes (<=7 characters); use `[]` if the patient takes none. `excluded_medication` must always be supplied — use a code that matches none of the patient's medications if the trial has no exclusion criterion.

## Milestone 3 — Flutter integration

1. Copy `flutter/lib/eligibility_service.dart` and `flutter/lib/eligibility_button.dart` into your Flutter project's `lib/` directory.
2. Add `http: ^1.2.0` to your `pubspec.yaml` (see `flutter/pubspec_snippet.yaml`).
3. On form submit, call `EligibilityService.storePatient(...)` and hold the returned `patient_id` in state.
4. Place `EligibilityButton(patientId: ..., targetCode: 'E11.9', trialId: '...', trialName: '...')` in your UI.

## File structure

```
HIPAA_ZKP/
├── circuits/
│   └── eligibility.circom       # ZK circuit (age range + diagnosis membership + consent)
├── prover/
│   ├── app.js                   # Hospital Express server (port 3001)
│   ├── db.js                    # AES-256-GCM encrypted SQLite storage
│   ├── routes/
│   │   ├── patient.js           # POST /patient
│   │   └── eligibility.js       # POST /eligibility/proof
│   └── utils/
│       └── encoding.js          # ICD-10 string ↔ field element
├── verifier/
│   └── app.js                   # Sponsor Express server (port 3002)
├── scripts/
│   ├── setup_circuit.sh         # One-time circuit compile + trusted setup
│   ├── dummy_patients.js        # Synthetic test data (no real PHI)
│   └── prototype_flow.js        # Milestone 1 end-to-end test
├── flutter/
│   └── lib/
│       ├── eligibility_service.dart   # API client
│       └── eligibility_button.dart    # UI widget
├── build/                       # Created by setup_circuit.sh (gitignore this)
├── package.json
├── .env.example
└── README.md
```

## What the sponsor never learns

The sponsor's verifier receives: a ~192 byte Groth16 proof and six public values — a Poseidon commitment hash (opaque), the two required diagnosis codes, the lab value range, and the excluded medication code (all already public per the trial protocol). It cannot extract age, actual diagnosis codes, consent status, the patient's real lab value, their medication list, or patient identity — not by policy, but by mathematics.

## Security notes for production

- Run the prover behind a VPN or private subnet — it must not be reachable by the sponsor.
- Store `ENCRYPTION_KEY` in a secrets manager (AWS Secrets Manager, HashiCorp Vault), not in `.env`.
- Run a proper multi-party Powers of Tau ceremony (not the single-contributor dev setup used here).
- Add HTTPS (TLS) to both services.
- Add rate limiting and authentication to `POST /patient` — only the intake app should call it.
