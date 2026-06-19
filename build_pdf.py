from reportlab.lib.pagesizes import letter
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, ListFlowable, ListItem
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import inch
from reportlab.lib import colors

styles = getSampleStyleSheet()
styles.add(ParagraphStyle(name='Body2', parent=styles['Normal'], fontSize=10.5, leading=15, spaceAfter=8))
styles.add(ParagraphStyle(name='H1c', parent=styles['Heading1'], spaceBefore=4, spaceAfter=8, textColor=colors.HexColor('#241f1b')))
styles.add(ParagraphStyle(name='H2c', parent=styles['Heading2'], spaceBefore=14, spaceAfter=6, textColor=colors.HexColor('#b8472b')))
styles.add(ParagraphStyle(name='H3c', parent=styles['Heading3'], spaceBefore=8, spaceAfter=4, textColor=colors.HexColor('#241f1b')))
styles.add(ParagraphStyle(name='Mono', parent=styles['Normal'], fontName='Courier', fontSize=9, leading=13,
                           backColor=colors.HexColor('#f4f1ec'), borderPadding=6, spaceAfter=8))

doc = SimpleDocTemplate("/sessions/eloquent-jolly-franklin/mnt/outputs/HIPAA_ZKP_project_summary.pdf",
                         pagesize=letter, topMargin=0.85*inch, bottomMargin=0.85*inch,
                         leftMargin=0.9*inch, rightMargin=0.9*inch)
story = []

story.append(Paragraph("HIPAA-Aware ZKP Clinical Trial Eligibility &mdash; Project Summary", styles['Title']))
story.append(Paragraph(
    "A zero-knowledge proof system that proves a patient qualifies for a clinical trial "
    "(age 18&ndash;65, has two required diagnosis codes, a lab value in range, gave consent, "
    "and is not on an excluded medication) without the trial sponsor ever seeing the "
    "patient's actual medical record.", styles['Normal']))
story.append(Spacer(1, 16))

# ---- How it works ----
story.append(Paragraph("How it works: three steps, two computers, zero shared records", styles['H1c']))
story.append(Paragraph(
    "1. <b>Hospital intake (Flutter form / portal.html)</b> &mdash; a patient's age, diagnosis "
    "codes, lab value, medication list, and consent are entered and sent to the hospital's "
    "prover service, which stores them encrypted and returns a patient_id.", styles['Body2']))
story.append(Paragraph(
    "2. <b>Hospital prover</b> &mdash; given a patient_id and the trial's six public criteria "
    "(two required diagnosis codes, a lab value range, and an excluded medication code), it "
    "runs the Circom circuit and produces a Groth16 zero-knowledge proof plus those six public "
    "values, including a Poseidon commitment hash.", styles['Body2']))
story.append(Paragraph(
    "3. <b>Sponsor verifier</b> &mdash; receives only the proof and the six public values, checks "
    "the proof is valid, and returns eligible: true or false. It never receives age, diagnosis "
    "codes, lab value, medications, consent, or patient identity.", styles['Body2']))

# ---- What the circuit checks ----
story.append(Paragraph("What the circuit actually checks", styles['H2c']))
story.append(Paragraph("The Circom circuit (circuits/eligibility.circom) enforces eight constraints on private inputs:", styles['Body2']))
story.append(ListFlowable([
    ListItem(Paragraph("Age is &ge; 18 (range check)", styles['Body2'])),
    ListItem(Paragraph("Age is &le; 65 (range check)", styles['Body2'])),
    ListItem(Paragraph("Consent flag equals 1", styles['Body2'])),
    ListItem(Paragraph("A first required ICD-10 code (e.g. E11.9, type 2 diabetes) appears somewhere in the patient's diagnosis codes", styles['Body2'])),
    ListItem(Paragraph("A second required ICD-10 code (e.g. I10, hypertension &mdash; a comorbidity requirement) also appears, AND'd with the previous constraint", styles['Body2'])),
    ListItem(Paragraph("A lab value (e.g. HbA1c &times; 10) falls within a public [lab_min, lab_max] range", styles['Body2'])),
    ListItem(Paragraph("An excluded medication code (e.g. warfarin, for drug interaction risk) does NOT appear in the patient's medication list", styles['Body2'])),
    ListItem(Paragraph("A two-stage Poseidon commitment matches a public commitment hash, so the proof is tied to one specific patient record and can't be reused for someone else", styles['Body2'])),
], bulletType='bullet', leftIndent=18))
story.append(Paragraph(
    "The commitment is built in two stages because circomlib's Poseidon gadget caps out at 16 "
    "inputs, and this record now has 25 private values: hasherA = Poseidon(age, 14 diagnosis "
    "codes, consent), hasherB = Poseidon(lab value, 8 medication codes), and "
    "commitment = Poseidon(hasherA, hasherB).", styles['Body2']))
story.append(Paragraph(
    "If any constraint fails, snarkjs throws immediately when generating the proof. The prover "
    "catches this and returns a clean { eligible: false } response &mdash; this fast failure is "
    "expected behavior, not a bug.", styles['Body2']))

# ---- What sponsor never learns ----
story.append(Paragraph("What the sponsor never learns", styles['H2c']))
story.append(Paragraph(
    "The verifier receives a ~192 byte proof and six public values &mdash; an opaque commitment "
    "hash, the two required diagnosis codes, the lab value range, and the excluded medication "
    "code (all already public per the trial protocol). It cannot extract age, actual diagnosis "
    "codes, consent status, the patient's real lab value, their medication list, or patient "
    "identity &mdash; not by policy, but by mathematics.", styles['Body2']))

# ---- Components built ----
story.append(Paragraph("Components built", styles['H1c']))

story.append(Paragraph("Circuit and proving system", styles['H3c']))
story.append(Paragraph(
    "circuits/eligibility.circom defines the eight constraints above, with six public signals "
    "(commitment, target_code, target_code_2, lab_min, lab_max, excluded_med_code). build/ holds "
    "the compiled wasm, the Groth16 proving key (eligibility_final.zkey), and the public "
    "verification_key.json.", styles['Body2']))

story.append(Paragraph("Prover service (hospital, port 3001)", styles['H3c']))
story.append(Paragraph(
    "Express server with AES-256-GCM encrypted SQLite storage. POST /patient stores a record "
    "(now including lab_value and medications); POST /eligibility/proof runs the circuit with "
    "the trial's six public criteria and returns a proof or { eligible: false }. Meant to run "
    "behind a firewall &mdash; the sponsor must never reach it directly.", styles['Body2']))

story.append(Paragraph("Verifier service (sponsor, port 3002)", styles['H3c']))
story.append(Paragraph(
    "Express server. POST /eligibility/verify checks a Groth16 proof against the public "
    "verification key and returns eligible: true/false plus the trial_id.", styles['Body2']))

story.append(Paragraph("Flutter intake app", styles['H3c']))
story.append(Paragraph(
    "lib/eligibility_service.dart (API client) and lib/eligibility_button.dart (UI widget) "
    "let a hospital form submit a patient record and trigger a proof from the same screen.", styles['Body2']))

story.append(Paragraph("Provider portal (portal.html)", styles['H3c']))
story.append(Paragraph(
    "An EHR-style dashboard for local testing: shows connected services, a patient roster, "
    "and lets you run an eligibility check and see PROOF GENERATED / NOT ELIGIBLE results. "
    "The intake and proof forms now collect the full new field set &mdash; lab value, a "
    "medication chip-input, a second required diagnosis code, a lab value range, and an "
    "excluded medication. Only works with the prover and verifier running locally, so it is "
    "not part of the published site.", styles['Body2']))

story.append(Paragraph("Landing page (index.html) and math explainer (math.html)", styles['H3c']))
story.append(Paragraph(
    "index.html is the public-facing page explaining the project, the flow, and what's built. "
    "math.html walks through the underlying math (Groth16, BN254 curve, R1CS constraints, "
    "Poseidon hashing) in more depth, now covering all eight constraints and the two-stage "
    "Poseidon commitment.", styles['Body2']))

# ---- Recent updates ----
story.append(Paragraph("Recent updates to the site", styles['H1c']))

story.append(Paragraph("Expanded the circuit from 4 to 8 constraints", styles['H2c']))
story.append(Paragraph(
    "The circuit originally checked age range, one diagnosis code, and consent. It now also "
    "checks: a second required diagnosis code (AND logic, e.g. a comorbidity requirement), a "
    "lab value range (e.g. HbA1c), and a medication exclusion (e.g. not on warfarin). The "
    "single-stage Poseidon(16) commitment was replaced with a two-stage commitment "
    "(hasherA = Poseidon(16), hasherB = Poseidon(9), commitment = Poseidon(hasherA, hasherB)) "
    "because the record now has 25 private values, more than Poseidon's 16-input cap.", styles['Body2']))

story.append(Paragraph("Updated prover and verifier routes", styles['H2c']))
story.append(Paragraph(
    "POST /patient now accepts lab_value and medications. POST /eligibility/proof now accepts "
    "target_code_2, lab_min, lab_max, and excluded_medication, and returns six public signals "
    "instead of two. POST /eligibility/verify checks the larger public signal set against the "
    "updated verification key.", styles['Body2']))

story.append(Paragraph("Updated dummy patient data", styles['H2c']))
story.append(Paragraph(
    "scripts/dummy_patients.js now has 10 synthetic patients (up from 7): 3 eligible and 7 "
    "ineligible against the trial's full six-criteria profile. npm test runs all 10 through "
    "create &rarr; prove &rarr; verify and checks each outcome matches the expected result.", styles['Body2']))

story.append(Paragraph("Updated portal.html for the new fields", styles['H2c']))
story.append(Paragraph(
    "The intake form gained a lab value field and a medication chip-input (up to 8 codes). The "
    "proof form gained a second required-code field, a lab value min/max range, and an "
    "excluded-medication field. The &quot;what happens here&quot; explainer panels were updated to "
    "describe the two-stage Poseidon commitment and the six public signals.", styles['Body2']))

story.append(Paragraph("Updated index.html, publish/index.html, and math.html descriptions", styles['H2c']))
story.append(Paragraph(
    "The landing page's hero text, problem-statement cards, analogy section, flow steps, and "
    "&quot;What's Built&quot; card now describe all six trial criteria, eight constraints, the "
    "two-stage commitment, and 10 test patients. math.html's constraint-by-constraint section "
    "was extended from 5 cards to 8, the Groth16 walkthrough was annotated to note the live "
    "circuit now has six public signals (the worked numeric example still uses two for "
    "readability), and the Poseidon section now explains the hasherA/hasherB/hasherFinal "
    "two-stage construction.", styles['Body2']))

story.append(Paragraph("Removed the dashed connector line entirely", styles['H2c']))
story.append(Paragraph(
    "The three &quot;How It Works&quot; step cards previously had a decorative dashed connector line "
    "(.flow-steps::before) running behind them, including a mobile-only override. A previous "
    "fix made the cards opaque so the line no longer bled through, but the line itself was "
    "still in the CSS. It has now been removed entirely from both index.html and "
    "publish/index.html.", styles['Body2']))

story.append(Paragraph("Fixed a stale test count in README.md", styles['H2c']))
story.append(Paragraph(
    "The Milestone 1 section still said &quot;Runs 7 dummy patients&hellip; Expected: 3 eligible, "
    "4 ineligible&quot;, left over from before the dummy_patients.js rewrite. Corrected to "
    "&quot;Runs 10 dummy patients&hellip; Expected: 3 eligible, 7 ineligible&quot; to match the "
    "actual test data.", styles['Body2']))

story.append(Paragraph("Created a publish/ folder ready to upload", styles['H2c']))
story.append(Paragraph(
    "Images only show up on a published site if the image files travel with the HTML. A "
    "publish/ folder contains:", styles['Body2']))
story.append(Paragraph(
    "publish/index.html\npublish/math.html\npublish/screenshot-overview.png\n"
    "publish/screenshot-patients.png\npublish/screenshot-rejected.png\n"
    "publish/screenshot-success.png\npublish/screenshot-activity.png", styles['Mono']))
story.append(Paragraph(
    "To publish, upload the whole publish/ folder as-is, not just the two HTML files, so the "
    "relative image paths still resolve.", styles['Body2']))

story.append(Spacer(1, 18))
story.append(Paragraph(
    "All edits were validated with an HTML parser (index.html, publish/index.html, math.html, "
    "portal.html) and node --check (portal.html's inline script) to confirm they are "
    "well-formed.", styles['Body2']))

doc.build(story)
print("done")
