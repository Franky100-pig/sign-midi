# AGENTS.md / CLAUDE.md — SignMIDI Autonomous Engineering Guide

## 1. Mission Overview
**SignMIDI** (`sign-midi`) is a symbolic, expressive compression protocol and synthesis pipeline for **American Sign Language (ASL)** inspired by MIDI 1.0.

Instead of transmitting multi-megabyte RGB videos (like WAV audio) or robotic, expressionless linguistic symbols (like raw MusicXML/HamNoSys), **SignMIDI** combines:
1. **Noise-Free Discrete Phonology (Generation-1 Backbone)**: Canonical handshape, finger selection, flexion, location, and movement primitives anchored to **ASL-LEX 2.0**.
2. **Expressive Kinematics & Non-Manual Envelopes (MIDI Velocity & CC Tracks)**: Continuous dynamics (`Velocity` 0–127, attack/sustain/release timing, wrist speed curves, and grammatical eyebrow/head/mouth trajectories) extracted and denoised via **DTW Barycenter Averaging (DBA)** across ~30 real Deaf signers per sign from **ASL Citizen**.

---

## 2. Repository Layout
```text
sign-midi/
├── AGENTS.md                     # Instructions & roadmap for AI coding agents (Claude Code / Codex)
├── CLAUDE.md                     # Symlink / mirror pointer to AGENTS.md
├── README.md                     # Project overview, quickstart, and architecture
├── LICENSE                       # MIT license
├── pyproject.toml                # Python package configuration (Python 3.10+)
├── data/asl_lex/                 # Bundled ASL-LEX 2.0 core CSVs (CC BY 4.0; no reference videos)
├── web/                          # Zero-build Symbol-to-Avatar studio + Symbol Lab (GitHub Pages)
│   ├── index.html / app.js       # .smid A/B playback, DAW piano roll
│   ├── symbols.html / symbols.js # Standard symbol catalog, phoneme synthesizer & .smid.json composer
│   ├── core.js                   # Shared .smid parser, retargeting, ARKit morph & biomechanics runtime
│   ├── assets/                   # CC0 signer.glb (52 Mixamo bones + 52 ARKit morphs) + mocap GLBs
│   └── vendor/                   # Local three.js r160 + @three-ws/sign-language + SkeletonUtils
├── .github/workflows/pages.yml   # Deploy web/ to GitHub Pages (Actions)
├── docs/
│   ├── SPEC.md                   # SignMIDI v0.1 binary (.smid) & JSON (.smid.json) specification
│   ├── SYMBOL_DICTIONARY.md      # Standard symbol tables, encoding rules & body motion mappings
│   ├── FRONTEND_SPEC.md          # Spec for the DAW-style Sign Piano Roll & Avatar Player UI
│   ├── AVATAR_MODEL_SELECTION.md # Open-source avatar/face model selection & dual-channel architecture
│   └── ESSAY_BRIDGE.md           # Essay & architecture bridge note (JWST origami <-> piano roll)
├── examples/
│   ├── you_go_where.smid         # Sample binary SignMIDI packet
│   └── you_go_where.smid.json    # Human-readable JSON counterpart
├── schemas/
│   └── sign_midi.schema.json     # JSON Schema (Draft 2020-12) for .smid.json files
├── src/sign_midi/
│   ├── __init__.py
│   ├── schema.py                 # Dataclasses & phonological enum tables (ASL-LEX 2.0 aligned)
│   ├── codec.py                  # MIDI-style VLQ binary encoder/decoder (.smid <-> SignScore)
│   ├── kinematics.py             # Body-relative normalization, Savitzky-Golay + DBA denoiser
│   └── lexicon.py                # ASL-LEX 2.0 + ASL Citizen CSV joiner & subset builder
├── scripts/
│   ├── download_guide.sh         # Helper script to fetch ASL-LEX & slice ASL Citizen safely
│   ├── sample_asl_citizen.py     # HTTP Range sampler for ASL Citizen splits & videos
│   ├── extract_face_blendshapes.py # MediaPipe 52 ARKit -> sparse CH3 CC events (local only)
│   └── demo_benchmark.py         # Runnable end-to-end demo: denoise 25 noisy clips -> .smid binary
└── tests/
    ├── test_core.py              # Unit tests for binary codec, VLQ, DBA denoising, and lexicon join
    └── web/                      # JS tests (node --test 'tests/web/*.test.mjs')
        ├── sign_recognizer.boundaries.test.mjs        # Pure-Node recognizer / grammar / overlay contracts
        ├── translate_camera_upload.browser.test.mjs   # Headless-Chrome camera + uploaded-video flow tests
        └── fixtures/blank_2s.webm                     # 160x120 VP8 fixture used by upload tests
```

---

## 3. Data Sources & Join Strategy (Verified)

### A. Generation-1 Phonological Dictionary: **ASL-LEX 2.0**
- **Source**: `https://asl-lex.org/download.html` / OSF (`https://osf.io/53vmf/`)
- **Role**: Provides clean discrete phonological features for **2,723 ASL signs** (`EntryID`, `ASL-LEX Code`, `SignType`, `SelectedFingers`, `Flexion`, `MajorLocation`, `MinorLocation`, `Movement`).
- **Why**: Locks spatial hand topology so MediaPipe finger-occlusion jitter never corrupts finger geometry.

### B. Multi-Signer Real Video Corpus: **ASL Citizen** (Microsoft Research)
- **Direct CLI Download**:
  ```bash
  wget https://download.microsoft.com/download/b/8/8/b88c0bae-e6c1-43e1-8726-98cf5af36ca4/ASL_Citizen.zip
  ```
- **Official Baseline Repo**: `https://github.com/microsoft/ASL-citizen-code`
- **Scale**: 83,399 videos across 2,731 signs recorded by 52 Deaf/hard-of-hearing signers.
- **Exact CSV Schema (`splits/train.csv`, `val.csv`, `test.csv`)**:
  `Participant ID, Video file, Gloss, ASL-LEX Code` (e.g., `P1, 15890...APPLE.mp4, APPLE, A_03_054`).
- **Foreign Key Join**: Join `ASL Citizen` (`ASL-LEX Code`) directly to `ASL-LEX 2.0` (`Code` / `EntryID`).

---

## 4. Critical Engineering Guardrails (Read Before Coding!)

1. **DO NOT Load All 84k Videos Into RAM**:
   - Build a **Top-50 / Top-100 High-Frequency MVP Subset** first using `src/sign_midi/lexicon.py`.
   - Stream landmark extraction video-by-video and cache per-clip `.npz` files on disk (`data/landmarks/<asl_lex_code>/<video_stem>.npz`).
2. **macOS / Apple Silicon Compatibility**:
   - Prefer `mediapipe.tasks.python.vision` (`HandLandmarker`, `PoseLandmarker`, `FaceLandmarker`) over deprecated `mp.solutions.holistic` when running on Python 3.11+ / Apple Silicon (`arm64`).
   - When using Python `multiprocessing` or `ProcessPoolExecutor` on macOS/Linux, guard entrypoints under `if __name__ == "__main__":` and avoid sharing MediaPipe GPU/TFLite delegates across forked processes (instantiate the landmarker inside each worker initializer).
3. **Zero-Frame & Occlusion Protection**:
   - Real-world videos occasionally drop hand detections for 1–4 frames during fast motion blur (`velocity` peak!). Never fill dropped frames with `(0, 0, 0)` before computing derivatives—that creates massive fake velocity spikes. Always run `interpolate_missing_frames()` in `src/sign_midi/kinematics.py` first.
4. **Keep Spatial Geometry & Temporal Groove Disentangled**:
   - Never overwrite the discrete `Handshape` / `SelectedFingers` from `ASL-LEX` with noisy MediaPipe finger joint angles.
   - Use MediaPipe landmarks strictly for **body-normalized wrist trajectory**, **scalar speed envelope $v(t)$**, **onset/hold/release phase timing**, and **normalized facial ratios** (brow-to-eye distance divided by inter-ocular distance).

---

## 5. Autonomous Execution Roadmap (Milestones)

Execute these milestones sequentially, running `pytest` (or `python3 -m unittest discover -s tests`) after every change:

- [x] **M0 (Bootstrapped)**: Core `SignMIDI v0.1` schema, `.smid` binary VLQ codec, DBA multi-signer kinematics denoiser, lexicon joiner, and unit tests (`tests/test_core.py`).
- [ ] **M1 — Real Data Ingestion CLI (`scripts/extract_landmarks.py`)**:
  - Use `scripts/sample_asl_citizen.py` (HTTP Range) to fetch split CSVs and a small local video sample without downloading the 42.8 GB archive.
  - `scripts/extract_face_blendshapes.py` already extracts 52 ARKit facial coefficients into CH3 CC events (`--self-test` works with zero dependencies).
  - Parse `ASL-LEX 2.0` CSV + `ASL Citizen` split CSVs.
  - Select Top-100 signs ranked by subjective frequency and sample count (>= 20 signers/sign).
  - Run MediaPipe Pose + Hand + Face landmark extraction into `data/landmarks/` with resumable progress bar.
- [ ] **M2 — Expressive Groove Bank Compiler (`scripts/build_groove_bank.py`)**:
  - Group extracted `.npz` trajectories by `ASL-LEX Code`.
  - Run `kinematics.compile_expressive_template()` across all ~30 signers per sign to produce a denoised `.smid` preset library (`data/presets/top100_asl.smid.json` + binary `.smid`).
  - Output a quantitative report: compression ratio (raw MP4 bytes vs raw landmarks `.npz` vs `.smid`), plus SNR / smoothness comparison before vs after DBA denoising.
- [ ] **M3 — Sentence Sequencer & Co-Articulation (`src/sign_midi/sequencer.py`)**:
  - Concatenate isolated sign presets into multi-sign ASL sentences (e.g., `TODAY IX-1 HAPPY` or `IX-2 NAME WHAT?` with grammatical `CC21_BROW_FURROW` arched across the wh-clause).
  - Implement smooth cubic Hermite transition blending between consecutive signs (analogous to MIDI `Legato` / `Portamento`).
- [x] **M4 — Interactive DAW Piano-Roll + Avatar Web Player (`web/`)** *(CC0 unified signer.glb with 52 Mixamo bones + 52 ARKit blendshapes; dual-channel bones/morphs, rest-pose retargeting, forearm twist sharing, shoulder/spine coupling, CC11 cross-fade, CC20–23 automation lanes)*:
  - Follow `docs/FRONTEND_SPEC.md` to build an interactive browser player showing:
    1. Multi-track **Sign Piano Roll** (Dominant Hand notes, Non-Dominant Hand notes, Velocity stalks, and CC automation lanes for Speed & Eyebrows).
    2. Side-by-side **A/B Avatar Viewport**: Mode A ("Gen-1 Robotic Linear Interpolation") vs Mode B ("SignMIDI Expressive Groove + NMF") so viewers immediately see the human "breathing" difference!
