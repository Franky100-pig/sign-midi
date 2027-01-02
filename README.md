# SignMIDI (`sign-midi`)

[![License: MITNC-1.0](https://img.shields.io/badge/License-MITNC--1.0-red.svg)](https://github.com/the-shop/mitnc/blob/v1.1/versions/MITNC-1.0/LICENSE)

> **Symbolic + Expressive Compression & Two-Way Learning Bridge for American Sign Language (ASL)**

SignMIDI (`.smid`) treats sign language the way MIDI 1.0 treated music—combining **clean phonological handshapes** (`ASL-LEX 2.0`, zero finger jitter) with **expressive human dynamics** (`Velocity`, `CC11` speed groove, `CC71` muscular crispness, `CC74` trajectory arc, and `CC20–CC23` grammatical facial contours) in **~50–275 bytes** per phrase (**>8,500× smaller** than MP4 video).

---

## Live Web Suite (100% English · `Education | Expert` Dual Mode)

Every page defaults to a calm, distraction-free **Education Mode** (`0.25×–1.50×` speed controls + `80 ms` frame steppers) while preserving full byte/hex inspection and 5-lane CC curves in **Expert Mode**:

- **[Sign Studio](https://franky100-pig.github.io/sign-midi/)** — Type ASL word sequences (`HELLO -> NICE -> MEET -> YOU`), toggle `Statement ↔ Question Face`, or compare against robotic Gen-1 signing.
- **[Learn Examples](https://franky100-pig.github.io/sign-midi/examples.html)** — Step-by-step choreography, 5-finger visual guides, and learning tips across **35 everyday ASL words** and **14 sentences**.
- **[Hand & Expression Explorer](https://franky100-pig.github.io/sign-midi/symbols.html)** — Interactive 3D explorer and custom sign builder for handshapes, body anchors, motion paths, and facial grammar.
- **[Live Bridge](https://franky100-pig.github.io/sign-midi/translate.html)** — Two-way everyday bridge: type or speak English (`SpeechRecognition` mic) into 3D ASL on the left, and verify 21-point hand/pose/face sign recognition + **Plan A** ASL-to-English word-order reconstruction on the right (built-in CC0/ASL-LEX library clips, video upload, and local MediaPipe camera).
- **[ASL Guide](https://franky100-pig.github.io/sign-midi/guide.html)** — Six short educational articles covering Deaf community stats, ASL linguistics & facial grammar, history (1817 → digital corpora), why SignMIDI was built, and how the browser pipeline works.

---

## Quickstart

```bash
# 1. Run core Python tests (.smid codec + DBA + CC71/CC74 kinematics)
PYTHONPATH=src python3 -m unittest discover -s tests -v

# 2. Run synthetic multi-signer benchmark
PYTHONPATH=src python3 scripts/demo_benchmark.py

# 3. Run the JS boundary tests (recognizer + Live Bridge camera / uploaded-video flows)
#    Node 22+; the recognizer suite is pure Node, the browser suite needs Chrome/Chromium
#    and skips itself (not fails) when Chrome or puppeteer-core is unavailable.
node --test 'tests/web/*.test.mjs'

# 4. Serve the zero-build 3D web suite locally
python3 -m http.server 8000
# Open http://127.0.0.1:8000/web/ (Studio, Learn Examples, Hand Explorer, Live Bridge)
```

---

## Two-Way Communication & Open-Source Fusion Roadmap

Instead of reinventing NLP or Computer Vision from scratch, SignMIDI fuses permissive open-source building blocks (`MIT` / `Apache-2.0` / `CC0` / `CC BY 4.0`) around `.smid` as a shared symbolic hub (full design & paper survey in [`docs/BIDIRECTIONAL_BRIDGE_PLAN.md`](./docs/BIDIRECTIONAL_BRIDGE_PLAN.md)):

1. **Phase 1 — Research & Workspace Scaffold *(Done)***: Linguistic word-order rules, open-source model/license audit, and dual-mode workspace architecture.
2. **Phase 2 — Everyday English / Speech → 3D ASL *(Done — Live in `translate.html`)***: Guarded English-to-ASL syntactic reorderer (ZurichNLP `MIT` rules + 90-sign extended anatomical lexicon + auto `#FINGERSPELL` fallback), browser `Web Speech` mic dictation, embedded 3D signer, and visual **Grammar Bridge**.
3. **Phase 3 — Sign Video / Library / Camera → Natural English (`Plan A` · *Done — Live in `translate.html`*)**: Body-normalized 21-point finger/pose/face feature extractor + velocity-valley stroke segmenter + 76 sign/letter prototypes + `<1ms` **Plan A** inverse ASL-to-English syntax & tense restorer (`asl_to_english.js`), verified with bundled **StudioGalt CC0** + **ASL-LEX 2.0** multi-sign clips, local video upload, and 100% on-device `@mediapipe/tasks-vision` camera tracking.
4. **Phase 4 — Neural Vocabulary & Seq2Seq Expansion (`Plan B` · *Next*)**: Plug `PopSign / Kaggle GISLR` (250 everyday dynamic signs via `onnxruntime-web`) and optional quantized `Transformers.js` (`Flan-T5-Small`) gloss-to-text refinement into `registerPlanBRefiner()`.

---

## Documentation & Bundled Data

| Resource | Description |
| :--- | :--- |
| [`docs/BIDIRECTIONAL_BRIDGE_PLAN.md`](./docs/BIDIRECTIONAL_BRIDGE_PLAN.md) | Two-way `English ↔ ASL` research, linguistic rules, open-source stack & roadmap |
| [`docs/SPEC.md`](./docs/SPEC.md) & [`docs/SYMBOL_DICTIONARY.md`](./docs/SYMBOL_DICTIONARY.md) | `.smid` binary wire format, `CC11/71/74/20–23` controllers & symbol tables |
| [`docs/AVATAR_MODEL_SELECTION.md`](./docs/AVATAR_MODEL_SELECTION.md) | Dual-channel 3D skeleton + facial rig architecture & asset licensing |
| [`data/asl_lex/`](./data/asl_lex/README.md) | Bundled **ASL-LEX 2.0** (`2,723` signs, CC BY 4.0 tabular phonology; no videos) |
| [`scripts/sample_asl_citizen.py`](./scripts/sample_asl_citizen.py) | Local-only HTTP Range sampler for Microsoft **ASL Citizen** (never redistribute) |

---

## License

SignMIDI's original code and documentation are licensed under **[MIT + NO CLAUDE License (MITNC-1.0)](./LICENSE)** (`LicenseRef-MITNC-1.0`): MIT-style permissions for everyone except the Excluded Parties defined in Section 2 (Anthropic, PBC, its affiliates, and Claude/Claude Code/ClaudeBot systems acting for them). It is **source-available, not OSI Open Source** (GitHub displays it as `Other`); independent users may still use the Work with their own chosen tools and services for non-Anthropic purposes.

Bundled third-party assets retain their own licenses and are **not** re-licensed under MITNC: [ICT-FaceKit](./web/assets/signer.LICENSE.txt) (MIT), [`web/vendor/`](./web/vendor/sign-language.LICENSE) (Apache-2.0), ASL-LEX 2.0 (CC BY 4.0), and StudioGalt CC0 clips. See [`docs/AVATAR_MODEL_SELECTION.md`](./docs/AVATAR_MODEL_SELECTION.md) for the full asset audit.
