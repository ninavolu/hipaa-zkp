#!/bin/bash
# setup_circuit.sh — Compile the Circom circuit and run the Groth16 trusted setup.
# Run this once before starting the prover server.
#
# Prerequisites:
#   - circom v2 binary in PATH  (https://docs.circom.io/getting-started/installation/)
#   - snarkjs installed globally: npm install -g snarkjs
#   - node_modules present: npm install (from HIPAA_ZKP/)

set -e  # stop on any error

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BUILD="$ROOT/build"
CIRCUIT="$ROOT/circuits/eligibility.circom"

echo "=== Step 1: Compile Circom circuit ==="
mkdir -p "$BUILD"
circom "$CIRCUIT" \
  --r1cs \
  --wasm \
  --sym \
  --output "$BUILD" \
  -l "$ROOT/node_modules"
echo "    -> eligibility.r1cs, eligibility.wasm created"

echo ""
echo "=== Step 2: Powers of Tau ceremony (Phase 1) ==="
# pot13 supports circuits up to 2^13 = 8192 constraints.
# The 8-constraint circuit (two-stage Poseidon commitment) compiles to ~4056
# constraints, right at the edge of pot12 (4096), so pot13 gives headroom.
snarkjs powersoftau new bn128 13 "$BUILD/pot13_0000.ptau" -v
snarkjs powersoftau contribute "$BUILD/pot13_0000.ptau" "$BUILD/pot13_0001.ptau" \
  --name="Initial contribution" -v -e="some random entropy for dev"
snarkjs powersoftau prepare phase2 "$BUILD/pot13_0001.ptau" "$BUILD/pot13_final.ptau" -v
echo "    -> pot13_final.ptau created"

echo ""
echo "=== Step 3: Groth16 setup (Phase 2) ==="
snarkjs groth16 setup "$BUILD/eligibility.r1cs" "$BUILD/pot13_final.ptau" "$BUILD/eligibility_0000.zkey"
snarkjs zkey contribute "$BUILD/eligibility_0000.zkey" "$BUILD/eligibility_final.zkey" \
  --name="Prover contribution" -v -e="more random entropy for dev"
snarkjs zkey export verificationkey "$BUILD/eligibility_final.zkey" "$BUILD/verification_key.json"
echo "    -> eligibility_final.zkey and verification_key.json created"

echo ""
echo "=== Step 4: Verify the setup ==="
snarkjs r1cs info "$BUILD/eligibility.r1cs"

echo ""
echo "=== Done. Build artifacts are in: $BUILD ==="
echo ""
echo "Files created:"
ls "$BUILD"
echo ""
echo "Next: start the prover with 'node prover/app.js'"
echo "      start the verifier with 'node verifier/app.js'"
