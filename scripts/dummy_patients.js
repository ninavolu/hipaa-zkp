"use strict";
// dummy_patients.js — Synthetic test data. No real PHI.
//
// ICD-10 diagnosis codes used:
//   E11.9  — Type 2 diabetes mellitus without complications
//   I10    — Essential (primary) hypertension
//   J45.20 — Mild intermittent asthma, uncomplicated
//   Z00.00 — General adult medical examination without abnormal findings
//
// Medication codes used (abbreviated, <=7 chars to fit the field encoding):
//   MET     — Metformin
//   LISIN   — Lisinopril
//   ASA     — Aspirin
//   INSULIN — Insulin
//   WARF    — Warfarin (this trial's excluded medication — interacts with the study drug)
//
// Lab value: HbA1c, encoded as an integer x10 (so 8.2% -> 82).

const TARGET_TRIAL = {
  id: "NCT04567890",
  required_code: "E11.9",   // must have type 2 diabetes
  required_code_2: "I10",   // AND essential hypertension (comorbidity requirement)
  description: "Type 2 Diabetes + Hypertension Management Study",
  lab_name: "HbA1c",
  lab_min: 70,               // 7.0% — circuit checks lab_value >= lab_min
  lab_max: 100,              // 10.0% — circuit checks lab_value <= lab_max
  excluded_medication: "WARF", // Warfarin — disqualifies if present
};

const DUMMY_PATIENTS = [
  {
    label: "ELIGIBLE — age 34, has E11.9 + I10, HbA1c 8.2%, no excluded meds",
    record: {
      age: 34,
      diagnosis_codes: ["E11.9", "I10"],
      consent: true,
      lab_value: 82,
      medications: ["MET", "LISIN"],
    },
    expected: true,
  },
  {
    label: "INELIGIBLE — age 17, too young",
    record: {
      age: 17,
      diagnosis_codes: ["E11.9", "I10"],
      consent: true,
      lab_value: 82,
      medications: ["MET"],
    },
    expected: false,
  },
  {
    label: "INELIGIBLE — age 70, too old",
    record: {
      age: 70,
      diagnosis_codes: ["E11.9", "I10"],
      consent: true,
      lab_value: 82,
      medications: ["MET"],
    },
    expected: false,
  },
  {
    label: "INELIGIBLE — no E11.9 diagnosis (first required code missing)",
    record: {
      age: 55,
      diagnosis_codes: ["J45.20", "I10"],
      consent: true,
      lab_value: 82,
      medications: ["LISIN"],
    },
    expected: false,
  },
  {
    label: "INELIGIBLE — consent not given",
    record: {
      age: 45,
      diagnosis_codes: ["E11.9", "I10"],
      consent: false,
      lab_value: 82,
      medications: ["MET"],
    },
    expected: false,
  },
  {
    label: "ELIGIBLE — age 65, boundary case, codes buried in list, HbA1c 9.5%",
    record: {
      age: 65,
      diagnosis_codes: ["J45.20", "Z00.00", "I10", "E11.9"],
      consent: true,
      lab_value: 95,
      medications: ["ASA"],
    },
    expected: true,
  },
  {
    label: "ELIGIBLE — age 18, lower boundary, HbA1c 7.0% (lower lab boundary), no meds",
    record: {
      age: 18,
      diagnosis_codes: ["I10", "J45.20", "Z00.00", "E11.9", "I10", "I10"],
      consent: true,
      lab_value: 70,
      medications: [],
    },
    expected: true,
  },
  {
    label: "INELIGIBLE — has E11.9 but missing I10 (second required code missing)",
    record: {
      age: 40,
      diagnosis_codes: ["E11.9", "J45.20"],
      consent: true,
      lab_value: 85,
      medications: ["MET"],
    },
    expected: false,
  },
  {
    label: "INELIGIBLE — HbA1c 5.0%, below the trial's lab_min (too well-controlled)",
    record: {
      age: 40,
      diagnosis_codes: ["E11.9", "I10"],
      consent: true,
      lab_value: 50,
      medications: ["MET"],
    },
    expected: false,
  },
  {
    label: "INELIGIBLE — taking warfarin (excluded medication)",
    record: {
      age: 40,
      diagnosis_codes: ["E11.9", "I10"],
      consent: true,
      lab_value: 85,
      medications: ["WARF", "MET"],
    },
    expected: false,
  },
];

module.exports = { DUMMY_PATIENTS, TARGET_TRIAL };
