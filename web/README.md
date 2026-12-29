# SignMIDI Web — Studio, Worked Examples & Symbol Lab

Zero-build, zero-backend, 100% English browser suite that compiles, decodes, encodes, and performs `.smid` / `.smid.json` packets on a procedural Studio-Clay 3D humanoid (`SkinnedMesh` upper body & hands + articulated 3D facial grammar rig). See [`docs/SYMBOL_DICTIONARY.md`](../docs/SYMBOL_DICTIONARY.md) for the symbol tables and [`docs/AVATAR_MODEL_SELECTION.md`](../docs/AVATAR_MODEL_SELECTION.md) for the model selection and architecture rationale.

**Live on GitHub Pages**:
- **Studio (A/B + Live Sequence + Piano Roll)**: <https://franky100-pig.github.io/sign-midi/>
- **Worked Examples (24 Words + 7 Sentences + Sequence Input)**: <https://franky100-pig.github.io/sign-midi/examples.html>
- **Standard Symbol Lab (Phonemes + CC71/CC74)**: <https://franky100-pig.github.io/sign-midi/symbols.html>

## Run locally

```bash
# from the repository root
python3 -m http.server 8000
# open http://127.0.0.1:8000/web/              (Studio)
# open http://127.0.0.1:8000/web/examples.html (Worked Examples)
# open http://127.0.0.1:8000/web/symbols.html  (Symbol Lab)
```

An HTTP server is required (ES modules + `fetch` do not work over `file://`). All vendor libraries and 3D mocap clips are bundled locally — no CDN or external account needed.

## Dual-channel architecture, `CC71`/`CC74` kinematics & Live Sequence Compiler

A seamless Studio-Clay `SkinnedMesh` interpreter (`studio_avatar.js`, extracted via Surface Nets + Linear Blend Skinning on the canonical 52-bone Mixamo rest skeleton — zero `signer.glb` download required) is driven by two parallel channels per frame, backed by a byte-exact browser `.smid` v1 encoder/decoder (`encodeSMID` / `parseSMID` in `core.js`) and a real-time shorthand compiler (`sequence_parser.js`):

- **Live Sequence Shorthand (`sequence_parser.js`)**: Compiles human-readable token chains (`HELLO [warm] -> NICE -> MEET -> YOU`, `#FRANKY` fingerspelling, `{1H imrp:flat @TRUNK >circle}` phoneme blocks, and `[wh?]` / `[yn?]` / `[shake]` / `[tense]` / `[fluid]` / `[arc]` / `[scoop]` / `[cc71=...]` / `[cc74=...]` modifiers) directly into `.smid` packets, raising clear step-accurate `SyntaxError` diagnostics with closest-gloss suggestions whenever an unknown or un-renderable token is entered.
- **Channel A — `Bone.quaternion` (`CC11` Groove + `CC71` Tension + `CC74` Arc)**:
  - Plays CC0 ASL optical mocap (rest-pose retargeted), `@three-ws/sign-language` lexical templates (`signLookup()`), `#WORD` fingerspelling, or `buildPhonemeClip()` 2-bone analytical IK clips with continuous legato SLERP co-articulation across multi-word phrases.
  - **`CC11_SPEED_ENV`**: Integral time-warping inside each note (`0–127`).
  - **`CC71_TENSION`**: Dynamically scales per-bone spring-damper stiffness (`0.48×` fluid rubato to `2.07×` crisp muscular arrest), sharpens inter-sign crossfades, adds subtle `Spine2` chest bracing on high-tension stops, and widens the active stroke ribbon.
  - **`CC74_ARC`**: Symmetrically bows left and right upper-arm stroke trajectories along world `+Y`/`-Y` (`64` = straight chord, `>64` = lofty convex arc, `<64` = concave scoop) independent of Mixamo T-pose bone roll.
- **Channel B — `studio.updateFaceRig()` & `studio.updateTrail()`**:
  - **Expressive 3D Facial Grammar (NMF)**: bold 6-node 3D eyebrows (`CC20` Yes/No brow raise, `CC21` Wh-question V-furrow with inner glabella pinch), sculpted upper clay eyelids (widen on `CC20`, focus squint on `CC21`), articulated 5-node 3D mouth curve (`CC23` aperture, warm greeting smile, inquisitive Wh-purse), 150 ms natural blinking, and hand-following eye gaze with micro-saccades.
  - **Minimalist Core-Stroke Trajectory Ribbon**: preserves 100% of natural hand/wrist micro-movements on the avatar while gating (`coreStrokeState`), low-pass filtering, span-thresholding (`>= 3.2 cm` directional or `>= 7.5 cm` circular), and smoothing `studio.trailLine` so it traces *only* the cleanest meaning-carrying stroke of each sign and fades out gently.

## Three interactive views & learner speed controls

All three views share a synchronized **Learner Speed Control** (`0.25×` study detail, `0.5×` slow-mo, `0.75×` calm default, `1×` standard, `1.25×` brisk quick pills + continuous `0.20×–1.50×` fine slider, persisted across pages via `sessionStorage` and `?speed=`), plus keyboard shortcuts (`Space` Play/Pause, `[` / `]` `-0.10×` / `+0.10×` speed, and `←` / `→` `80 ms` frame stepping in Studio and Worked Examples):

1. **`index.html` — SignMIDI Studio**: Side-by-side A/B playback comparing **Gen-1 baseline** (constant tempo, neutral tension `CC71=64`, straight `CC74=64`, neutral face) against **SignMIDI expressive** (`CC11` groove + `CC71` crispness + `CC74` arc + 3D NMF + core-stroke trail), complete with `‹ Step` / `Step ›` frame buttons, Live Sequence Compiler, and interactive DAW Piano Roll (`CH0`, `Velocity`, `CC11`, `CC71`, `CC74`, `CC20/21`, `CC23`). Supports `?tick=<t>` and `?speed=<r>`.
2. **`examples.html` — Worked Examples (`examples_catalog.js` + `examples.js`)**: Curated library of **24 common ASL words** across 5 semantic/phonological families (highlighting minimal pairs like `PLEASE` ↔ `SORRY` and `ME` ↔ `YOU`, plus forehead cognition verbs `KNOW` / `THINK` / `LEARN`) and **7 complete grammatical ASL sentences**, plus the Live Sequence Shorthand bar, `‹` / `›` frame steppers, **9-byte `SignNote` hex anatomy inspector**, `CC11/71/74` & `CC20–23` readouts, binary `.smid` / `.json` downloads, and one-click handoffs to Studio and Symbol Lab.
3. **`symbols.html` — Standard Symbol Lab**: Click any handshape (`selected_fingers` + `flexion`), `major_location`, `movement_type`, `sign_type`, `CC11/CC71/CC74` kinematics, NMF `CC20–23`, or word-level `gloss` to inspect isolated avatar motion (`?view=hand` close-up + `0.25×–1.50×` speed control) and compose custom `.smid.json` packets.

## Bundled assets & licenses

| Asset | Origin | License |
| :--- | :--- | :--- |
| `studio_avatar.js` | Procedural Surface-Nets + LBS Studio-Clay interpreter built on canonical Mixamo rest skeleton | MIT (project code) |
| `assets/mocap/*.glb` | [StudioGalt Sign-Language-Mocap-Archive](https://github.com/StudioGalt/Sign-Language-Mocap-Archive) (APPLE, HELLO, WHERE, YOU) | CC0-1.0 |
| `vendor/sign-language.js` | [@three-ws/sign-language](https://github.com/nirholas/sign-language) v0.1.1 (73-entry ASL lexicon + fingerspelling) | Apache-2.0 |
| `vendor/three.module.min.js`, `GLTFLoader.js`, `SkeletonUtils.js`, `meshopt_decoder.module.js` | [three.js](https://github.com/mrdoob/three.js) r160 | MIT |
| `assets/signer.glb` *(legacy optional reference)* | [nirholas/three.ws](https://github.com/nirholas/three.ws) parametric template | CC0-1.0 / Apache-2.0 / MIT; see `assets/signer.NOTICE` |

## Adding more mocap signs

Download the `SLMA-*-gltf.zip` pack from StudioGalt releases, copy any `No Mesh Mixamo.glb` into `assets/mocap/`, and add `"GLOSS": "./assets/mocap/GLOSS.glb"` to the `MOCAP` map in `core.js`. The loader trims trailing static frames, filters out cm-scale bone translation offsets, and retargets quaternion rotations onto the rig automatically.

## Offline facial marker extraction

To create your own CH3 control events from local sign videos:

```bash
pip install mediapipe opencv-python
curl -L -o face_landmarker.task \
  https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task
python3 scripts/extract_face_blendshapes.py --dir data/asl_citizen/samples --model face_landmarker.task --out-dir /tmp/face_cc
```

The resulting `*.cc.json` contains `controls` entries (`tick`, `cc_number`, `value`) in the same format as `.smid.json`. Never commit ASL Citizen videos or extracted derivatives to this public repository.
