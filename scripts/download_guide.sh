#!/usr/bin/env bash
set -euo pipefail

# SignMIDI Dataset Bootstrap Helper
# ASL-LEX 2.0 tabular data is already bundled in data/asl_lex/ (CC BY 4.0).
# ASL Citizen is ~42.8 GB and must stay local — its Microsoft Research license
# forbids redistribution of the data or modifications to it.

DATA_DIR="${1:-./data}"
mkdir -p "${DATA_DIR}/asl_lex" "${DATA_DIR}/asl_citizen"

echo "=== Step 1: ASL-LEX 2.0 Phonological Dictionary (bundled; re-download if needed) ==="
echo "  curl -fL -o ${DATA_DIR}/asl_lex/signdata.csv    https://osf.io/download/9nygd/"
echo "  curl -fL -o ${DATA_DIR}/asl_lex/signdataKEY.csv https://osf.io/download/ygq4v/"
echo "  - Portal: https://asl-lex.org/download.html"
echo "  - OSF:    https://osf.io/zpha4/  (license: CC BY 4.0; reference videos excluded)"
echo ""

echo "=== Step 2: Microsoft ASL Citizen Dataset (LOCAL ONLY — do NOT commit or publish) ==="
ASL_CITIZEN_URL="https://download.microsoft.com/download/b/8/8/b88c0bae-e6c1-43e1-8726-98cf5af36ca4/ASL_Citizen.zip"
echo "Recommended: HTTP Range sampling (no 42.8 GB full download needed):"
echo "  python3 scripts/sample_asl_citizen.py --splits-only"
echo "  python3 scripts/sample_asl_citizen.py --count 20 --seed 42"
echo "  python3 scripts/sample_asl_citizen.py --count 20 --gloss APPLE"
echo ""
echo "Alternative full download (resumable, ~42.8 GB):"
echo "  curl -L -C - -o ${DATA_DIR}/asl_citizen/ASL_Citizen.zip \"${ASL_CITIZEN_URL}\""
echo ""
echo "License: https://www.microsoft.com/en-us/research/project/asl-citizen/dataset-license/"
echo "  Non-commercial research only; redistribution of data or derivatives is prohibited."
echo ""
echo "Tip: Extract ONLY the split CSVs first so you can filter a Top-50/Top-100 MVP subset before unpacking 83k MP4s:"
echo "  unzip -j ${DATA_DIR}/asl_citizen/ASL_Citizen.zip 'ASL_Citizen/splits/*.csv' -d ${DATA_DIR}/asl_citizen/splits/"
