# SignMIDI (`sign-midi`)

> **Symbolic + Expressive Compression & Two-Way Learning Bridge for American Sign Language (ASL)**

SignMIDI (`.smid`) treats sign language the way MIDI 1.0 treated music—combining **clean phonological handshapes** (`ASL-LEX 2.0`, zero finger jitter) with **expressive human dynamics** (`Velocity`, `CC11` speed groove, `CC71` muscular crispness, `CC74` trajectory arc, and `CC20–CC23` grammatical facial contours) in **~50–275 bytes** per phrase (**>8,500× smaller** than MP4 video).

---

## Live Web Suite (100% English · `Education | Expert` Dual Mode)

Every page defaults to a calm, distraction-free **Education Mode** (`0.25×–1.50×` speed controls + `80 ms` frame steppers) while preserving full byte/hex inspection and 5-lane CC curves in **Expert Mode**:

- **[Sign Studio](https://franky100-pig.github.io/sign-midi/)** — Type ASL word sequences (`HELLO -> NICE -> MEET -> YOU`), toggle `Statement ↔ Question Face`, or compare against robotic Gen-1 signing.
- **[Learn Examples](https://franky100-pig.github.io/sign-midi/examples.html)** — Step-by-step choreography, 5-finger visual guides, and learning tips across **35 everyday ASL words** and **14 sentences**.
- **[Hand & Expression Explorer](https://franky100-pig.github.io/sign-midi/symbols.html)** — Interactive 3D explorer and custom sign builder for handshapes, body anchors, motion paths, and facial grammar.
- **[Live Bridge (Two-Way Preview)](https://franky100-pig.github.io/sign-midi/translate.html)** — Two-way communication workspace bridging **English/Speech → 3D ASL** and **Webcam Sign → English/Speech**.

---

## Quickstart

```bash
# 1. Run core Python tests (.smid codec + DBA + CC71/CC74 kinematics)
PYTHONPATH=src python3 -m unittest discover -s tests -v

# 2. Run synthetic multi-signer benchmark
PYTHONPATH=src python3 scripts/demo_benchmark.py

# 3. Serve the zero-build 3D web suite locally
python3 -m http.server 8000
# Open http://127.0.0.1:8000/web/ (Studio, Learn Examples, Hand Explorer, Live Bridge)
```

---

## Two-Way Communication & Open-Source Fusion Roadmap

Instead of reinventing NLP or Computer Vision from scratch, SignMIDI fuses permissive open-source building blocks (`MIT` / `Apache-2.0` / `CC0` / `CC BY 4.0`) around `.smid` as a shared symbolic hub (full design & paper survey in [`docs/BIDIRECTIONAL_BRIDGE_PLAN.md`](./docs/BIDIRECTIONAL_BRIDGE_PLAN.md)):

1. **Phase 1 — Research & Workspace Scaffold *(Done)***: Linguistic word-order rules, open-source model/license audit, and the dual-mode [`web/translate.html`](./web/translate.html) scaffold.
2. **Phase 2 — Everyday English / Speech → 3D ASL *(Next)***: Fuse `compromise` (`MIT`) + `ZurichNLP spoken-to-signed-translation` ASL reordering/omission rules (`MIT`) + browser `Web Speech` mic input + on-demand `StudioGalt` (`CC0`, 2,100+ mocap signs) & `@three-ws/sign-language` (`Apache-2.0`) with an interactive **Grammar Bridge** card.
3. **Phase 3 — Privacy-First Webcam Tracking (`Deaf → Hearing` Part 1)**: Run `@mediapipe/tasks-vision` (`Apache-2.0`, 543 3D keypoints + 52 ARKit facial blendshapes) **100% locally in the browser** (zero video uploaded) to capture live hands, posture, and `CC20–CC22` brow/head grammar.
4. **Phase 4 — Real-Time Sign-to-English & Voice (`Deaf → Hearing` Part 2)**: Run lightweight `PopSign / Kaggle GISLR` (250 core everyday signs, `MIT`/`Apache-2.0`) + `ASLFR` fingerspelling (`Apache-2.0`) via `onnxruntime-web`, fusing recognized signs with brow/head grammar into spoken & written English.

---

## Documentation & Bundled Data

| Resource | Description |
| :--- | :--- |
| [`docs/BIDIRECTIONAL_BRIDGE_PLAN.md`](./docs/BIDIRECTIONAL_BRIDGE_PLAN.md) | Two-way `English ↔ ASL` research, linguistic rules, open-source stack & roadmap |
| [`docs/SPEC.md`](./docs/SPEC.md) & [`docs/SYMBOL_DICTIONARY.md`](./docs/SYMBOL_DICTIONARY.md) | `.smid` binary wire format, `CC11/71/74/20–23` controllers & symbol tables |
| [`docs/AVATAR_MODEL_SELECTION.md`](./docs/AVATAR_MODEL_SELECTION.md) | Dual-channel 3D skeleton + facial rig architecture & asset licensing |
| [`data/asl_lex/`](./data/asl_lex/README.md) | Bundled **ASL-LEX 2.0** (`2,723` signs, CC BY 4.0 tabular phonology; no videos) |
| [`scripts/sample_asl_citizen.py`](./scripts/sample_asl_citizen.py) | Local-only HTTP Range sampler for Microsoft **ASL Citizen** (never redistribute) |
