# SignMIDI Web — Studio, Worked Examples & Symbol Lab

Zero-build, zero-backend browser suite that decodes, encodes, and performs `.smid` / `.smid.json` packets on a procedural Studio-Clay 3D humanoid (`SkinnedMesh` upper body & hands + articulated 3D facial grammar rig). See [`docs/SYMBOL_DICTIONARY.md`](../docs/SYMBOL_DICTIONARY.md) for the symbol tables and [`docs/AVATAR_MODEL_SELECTION.md`](../docs/AVATAR_MODEL_SELECTION.md) for the model selection and architecture rationale.

**Live on GitHub Pages**:
- **Studio (A/B + Piano Roll)**: <https://franky100-pig.github.io/sign-midi/>
- **Worked Examples (24 Words + 7 Sentences)**: <https://franky100-pig.github.io/sign-midi/examples.html>
- **Standard Symbol Lab**: <https://franky100-pig.github.io/sign-midi/symbols.html>

## Run locally

```bash
# from the repository root
python3 -m http.server 8000
# open http://127.0.0.1:8000/web/              (Studio)
# open http://127.0.0.1:8000/web/examples.html (Worked Examples)
# open http://127.0.0.1:8000/web/symbols.html  (Symbol Lab)
```

An HTTP server is required (ES modules + `fetch` do not work over `file://`). All vendor libraries and 3D mocap clips are bundled locally — no CDN or external account needed.

## Dual-channel architecture & core-stroke ribbon

A seamless Studio-Clay `SkinnedMesh` interpreter (`studio_avatar.js`, extracted via Surface Nets + Linear Blend Skinning on the canonical 52-bone Mixamo rest skeleton — zero `signer.glb` download required) is driven by two parallel channels per frame, backed by a byte-exact browser `.smid` v1 encoder/decoder (`encodeSMID` / `parseSMID` in `core.js`):

- **Channel A — `Bone.quaternion`**: real CC0 ASL optical mocap (rest-pose retargeted) or `@three-ws/sign-language` lexical templates (`signLookup()`) + fingerspelling fallback, modulated by `CC11` groove time-warping, forearm twist sharing (50% wrist → forearm), shoulder/spine elevation coupling, `CC22` grammatical head yaw/nod/tilt, and continuous legato SLERP co-articulation across multi-word sentences.
- **Channel B — `studio.updateFaceRig()` & `studio.updateTrail()`**:
  - **Expressive 3D Facial Grammar (NMF)**: bold 6-node 3D eyebrows (`CC20` Yes/No brow raise, `CC21` Wh-question V-furrow with inner glabella pinch), sculpted upper clay eyelids (widen on `CC20`, focus squint on `CC21`), articulated 5-node 3D mouth curve (`CC23` aperture, warm greeting smile, inquisitive Wh-purse), 150 ms natural blinking, and hand-following eye gaze with micro-saccades.
  - **Minimalist Core-Stroke Trajectory Ribbon**: preserves 100% of natural hand/wrist micro-movements on the avatar while gating (`coreStrokeState`), low-pass filtering, span-thresholding (`>= 3.2 cm` directional or `>= 7.5 cm` circular), and smoothing `studio.trailLine` so it traces *only* the cleanest meaning-carrying stroke of each sign and fades out gently without preparation/retraction clutter.

## Three interactive views

1. **`index.html` — SignMIDI Studio**: Side-by-side A/B playback comparing **Gen-1 baseline** (constant tempo, neutral face) against **SignMIDI expressive** (`CC11` groove + 3D NMF + core-stroke trail) at a calm default tempo (`0.62×` for compact `you_go_where.smid`, `0.85×` for transferred Worked Examples), paired with an interactive DAW Piano Roll (`CH0`, `Velocity`, `CC11`, `CC20/21`, `CC23`). Supports `?tick=<t>` for deterministic frame inspection.
2. **`examples.html` — Worked Examples (`examples_catalog.js` + `examples.js`)**: Curated library of **24 common ASL words** across 5 semantic/phonological families (highlighting minimal pairs like `PLEASE` ↔ `SORRY` and `ME` ↔ `YOU`, plus forehead cognition verbs `KNOW` / `THINK` / `LEARN`) and **7 complete grammatical ASL sentences**. Displays the live 3D performance alongside a **9-byte `SignNote` hex anatomy inspector**, compression ratio badge, binary `.smid` / `.json` downloads, and one-click handoffs to Studio (`sessionStorage`) and Symbol Lab (URL query parameters).
3. **`symbols.html` — Standard Symbol Lab**: Click any handshape (`selected_fingers` + `flexion`), `major_location`, `movement_type`, `sign_type`, NMF `CC20–23`, or word-level `gloss` to inspect isolated avatar motion (`?view=hand` close-up available) and compose custom `.smid.json` packets.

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
