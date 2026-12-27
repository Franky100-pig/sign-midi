#!/usr/bin/env bash
set -euo pipefail

# SignMIDI Dataset Bootstrap Helper
# Run this on your local dev machine (with internet access & ~45 GB free disk space for full ASL Citizen,
# or inspect the split CSVs inside the zip archive first to extract only the Top-100 MVP subset!).

DATA_DIR="${1:-./data}"
mkdir -p "${DATA_DIR}/asl_lex" "${DATA_DIR}/asl_citizen"

echo "=== Step 1: ASL-LEX 2.0 Phonological Dictionary ==="
echo "Download SignData CSV from:"
echo "  - Official portal: https://asl-lex.org/download.html"
echo "  - OSF repository:  https://osf.io/53vmf/"
echo "Place the CSV at: ${DATA_DIR}/asl_lex/asl_lex_2.0.csv"
echo ""

echo "=== Step 2: Microsoft ASL Citizen Dataset ==="
ASL_CITIZEN_URL="https://download.microsoft.com/download/b/8/8/b88c0bae-e6c1-43e1-8726-98cf5af36ca4/ASL_Citizen.zip"
echo "Direct download command (resumable):"
echo "  curl -L -C - -o ${DATA_DIR}/asl_citizen/ASL_Citizen.zip \"${ASL_CITIZEN_URL}\""
echo ""
echo "Tip: Extract ONLY the split CSVs first so you can filter Top-50/Top-100 signs before unpacking 83k MP4s:"
echo "  unzip -j ${DATA_DIR}/asl_citizen/ASL_Citizen.zip 'ASL_Citizen/splits/*.csv' -d ${DATA_DIR}/asl_citizen/splits/"
