# SignMIDI (`sign-midi`)

> **Symbolic + Expressive Compression for American Sign Language (ASL), Inspired by MIDI 1.0**

Traditional sign language transmission faces a painful trade-off:
- **Raw Video / 3D Pose Streams ("WAV")**: Expressive, but heavy (`2–5 MB` per clip for RGB video; `~80 KB` for raw 3D keypoints), bandwidth-fragile, non-editable, and contaminated by camera jitter and signer appearance noise.
- **Generation-1 Linguistic Notation ("Sheet Music", e.g., HamNoSys / SiGML)**: Tiny (`< 1 KB`), clean, and editable, but **robotic**—lacking human acceleration dynamics (`Velocity`), rhythmic holds (`Rubato`), and grammatical facial contours (`Non-Manual Features`).

**SignMIDI (`.smid`)** bridges both worlds just like MIDI did for music:
1. **Generation-1 Phonological Notes (`CH0` / `CH1`)**: Anchored to **ASL-LEX 2.0** discrete phonology (`SelectedFingers`, `Flexion`, `MajorLocation`, `MinorLocation`, `Movement`, `SignType`)—guaranteeing **zero spatial finger-jitter noise**.
2. **Multi-Signer Denoised Expressive Envelopes (`CH2` / `CH3`)**: Extracts body-normalized speed curves (`Velocity` `0–127`, `CC11` speed envelope) and grammatical eyebrow/head/mouth curves (`CC20–CC23`) across ~30 Deaf signers per word from **ASL Citizen**, cancelling single-camera noise via **Dynamic Time Warping Barycenter Averaging (DBA)**.
3. **Compact Binary Wire Format (`.smid`)**: Uses MIDI Variable-Length Quantity (VLQ) delta ticks and bit-packed phonological bytes to compress a 2-second expressive ASL sign into **~50–190 bytes** (**>12,000–24,000× smaller** than MP4 video).

---

## Quickstart

```bash
# 1. Run unit test suite (zero external dependencies beyond numpy & scipy)
PYTHONPATH=src python3 -m unittest discover -s tests -v

# 2. Run synthetic multi-signer DBA denoising + binary .smid compression benchmark
PYTHONPATH=src python3 scripts/demo_benchmark.py

# 3. Visualize .smid packets on the 3D signing avatar (zero build, no CDN)
python3 -m http.server 8000
#   - Studio (A/B + Piano Roll):   http://127.0.0.1:8000/web/
#   - Worked Examples (Words/Sent): http://127.0.0.1:8000/web/examples.html
#   - Standard Symbol Lab:         http://127.0.0.1:8000/web/symbols.html

# 4. (Optional) Extract 52 ARKit facial markers from local sign videos into CH3 CC events
python3 scripts/extract_face_blendshapes.py --self-test
```

## Public Datasets Used
1. **ASL-LEX 2.0** (Phonological Dictionary, 2,723 signs, CC BY 4.0): `https://asl-lex.org/download.html` / `https://osf.io/zpha4/`
   - Core CSVs (`signdata.csv`, `signdataKEY.csv`, ~2 MB total) are bundled in [`data/asl_lex/`](./data/asl_lex/README.md) as the offline base data.
   - Sign reference videos are © ASL-LEX.org and are **not** included.
2. **ASL Citizen** (Microsoft Research, 83,399 real-signer videos linked via `ASL-LEX Code`, ~42.8 GB):
   - Metadata & Download: `https://www.microsoft.com/en-us/research/project/asl-citizen/`
   - Direct Archive: `https://download.microsoft.com/download/b/8/8/b88c0bae-e6c1-43e1-8726-98cf5af36ca4/ASL_Citizen.zip`
   - **Local use only**: its license prohibits redistribution of the data or derivatives, so never commit it (or extracted landmarks/templates) to this repository. See [`scripts/download_guide.sh`](./scripts/download_guide.sh).
   - **Fast sampling**: the server supports HTTP Range, so [`scripts/sample_asl_citizen.py`](./scripts/sample_asl_citizen.py) can pull the split CSVs and any N videos from the remote zip without downloading the full 42.8 GB archive.

## Examples & Live Web Suite

- [`examples/you_go_where.smid`](./examples/you_go_where.smid) (`189 B`) and [`examples/you_go_where.smid.json`](./examples/you_go_where.smid.json) — a sample `"IX-2 GO WHERE?"` packet in binary and JSON form.

**Live visualization (GitHub Pages)**:
- **[SignMIDI Studio](https://franky100-pig.github.io/sign-midi/)** — Side-by-side A/B comparison (**Gen-1 constant-tempo baseline** vs. **SignMIDI expressive**) + interactive DAW Piano Roll (`CH0`, `Velocity`, `CC11`, `CC20–CC23`) on a zero-download Studio-Clay 3D `SkinnedMesh` interpreter with a minimalist core-stroke trajectory ribbon.
- **[Worked Examples](https://franky100-pig.github.io/sign-midi/examples.html)** — Curated showcase of **24 everyday ASL words** (organized into semantic families and minimal pairs such as `PLEASE` ↔ `SORRY` and `ME` ↔ `YOU`) and **7 complete grammatical ASL sentences** (Wh-questions, polar Yes/No brow raises, `CC22` negation headshakes, and legato SLERP co-articulation), complete with a live **9-byte `SignNote` hex inspector**, binary `.smid` / `.json` downloads, and one-click handoffs into Studio or Symbol Lab.
- **[Standard Symbol Lab](https://franky100-pig.github.io/sign-midi/symbols.html)** — Interactive catalog of every standard phonological symbol (`selected_fingers`, `flexion`, `major_location`, `movement_type`, `sign_type`, `CC20–CC23`) with a live `SignScore` composer.

See [`AGENTS.md`](./AGENTS.md) for the milestone build plan, [`docs/SPEC.md`](./docs/SPEC.md) for the `.smid` binary specification, [`docs/SYMBOL_DICTIONARY.md`](./docs/SYMBOL_DICTIONARY.md) for the standard symbol tables and body mappings, [`docs/AVATAR_MODEL_SELECTION.md`](./docs/AVATAR_MODEL_SELECTION.md) for the open-source avatar model selection and dual-channel architecture, and [`docs/ESSAY_BRIDGE.md`](./docs/ESSAY_BRIDGE.md) for the architecture essay bridge.
