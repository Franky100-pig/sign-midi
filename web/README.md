# SignMIDI Web — Symbol-to-Avatar Studio & Symbol Lab

Zero-build, zero-backend browser demo that plays a `.smid` / `.smid.json` packet on a unified, rigged 3D humanoid with real facial blendshapes, plus an interactive catalog of every standard symbol. See [`docs/SYMBOL_DICTIONARY.md`](../docs/SYMBOL_DICTIONARY.md) for the symbol tables and [`docs/AVATAR_MODEL_SELECTION.md`](../docs/AVATAR_MODEL_SELECTION.md) for the model selection and architecture rationale.

**Live on GitHub Pages**: <https://franky100-pig.github.io/sign-midi/> (Studio) and <https://franky100-pig.github.io/sign-midi/symbols.html> (Symbol Lab).

## Run

```bash
# from the repository root
python3 -m http.server 8000
# open http://127.0.0.1:8000/web/          (Studio)
# open http://127.0.0.1:8000/web/symbols.html (Symbol Lab)
```

An HTTP server is required (ES modules + `fetch` do not work over `file://`). All vendor libraries and 3D assets are bundled locally — no CDN or account needed.

## Dual-channel architecture

A seamless Studio-Clay `SkinnedMesh` interpreter (`studio_avatar.js`, built from an implicit SDF surface on the canonical 52-bone Mixamo rest skeleton — no `signer.glb` download) is driven by two parallel channels per frame:

- **Channel A — `Bone.quaternion`**: real CC0 ASL mocap (rest-pose retargeted from Mixamo T-pose to the A-pose rig) or anatomical compiler / fingerspelling fallback, plus `CC11` groove time warp, forearm twist sharing (50% wrist → forearm), shoulder/spine coupling, CC22 head yaw, and continuous legato SLERP co-articulation.
- **Channel B — `studio.updateFaceRig()`**: `CC20` brow raise, `CC21` brow furrow, `CC23` mouth open, plus 150 ms random blink every 3–5 s, hand-following eye gaze with micro-saccades, and a hand motion trail (`studio.trailLine`).

Side-by-side A/B playback compares **Gen-1 baseline** (constant tempo, neutral face) vs **SignMIDI expressive** (CC11 groove + ARKit non-manual markers). The DAW Piano Roll shows note blocks, velocity stalks, CC11, CC20/CC21, and CC23 automation lanes. `?tick=<t>` pauses at a specific tick for deterministic screenshots.

`symbols.html` is the **Standard Symbol Lab**: click any handshape (`selected_fingers` + `flexion`), `major_location`, `movement_type`, `sign_type`, NMF `CC20–23`, or word-level `gloss` to see the exact avatar motion, with a hand close-up camera (`?view=hand`) and a live composer that exports a real `.smid.json` note. Deep links like `?cat=Handshape&sym=1` select a specific symbol.

## Bundled assets & licenses

| Asset | Origin | License |
| :--- | :--- | :--- |
| `assets/signer.glb` | [nirholas/three.ws](https://github.com/nirholas/three.ws) `workers/avatar-reconstruction/templates/parametric.glb` — MakeHuman/MPFB2 base + Anny Mixamo rig + ICT-FaceKit ARKit shapes | CC0-1.0 (mesh) / Apache-2.0 (Anny) / MIT (ICT-FaceKit); see `assets/signer.NOTICE` |
| `assets/mocap/*.glb` | [StudioGalt Sign-Language-Mocap-Archive](https://github.com/StudioGalt/Sign-Language-Mocap-Archive) (APPLE, HELLO, WHERE, YOU) | CC0-1.0 |
| `vendor/sign-language.js` | [@three-ws/sign-language](https://github.com/nirholas/sign-language) v0.1.1 (71 unique ASL words + fingerspelling) | Apache-2.0 |
| `vendor/three.module.min.js`, `GLTFLoader.js`, `SkeletonUtils.js`, `meshopt_decoder.module.js` | [three.js](https://github.com/mrdoob/three.js) r160 | MIT |

## Adding more mocap signs

Download the `SLMA-*-gltf.zip` pack from StudioGalt releases, copy any `No Mesh Mixamo.glb` into `assets/mocap/`, and add `"GLOSS": "./assets/mocap/GLOSS.glb"` to the `MOCAP` map in `core.js`. The loader trims trailing static frames, filters out cm-scale bone translation offsets, and retargets quaternion rotations onto the CC0 rig automatically.

## Offline facial marker extraction

To create your own CH3 control events from local sign videos:

```bash
pip install mediapipe opencv-python
curl -L -o face_landmarker.task \
  https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task
python3 scripts/extract_face_blendshapes.py --dir data/asl_citizen/samples --model face_landmarker.task --out-dir /tmp/face_cc
```

The resulting `*.cc.json` contains `controls` entries (`tick`, `cc_number`, `value`) in the same format as `.smid.json`. Never commit ASL Citizen videos or extracted derivatives to this public repository.
