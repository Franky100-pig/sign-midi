# SignMIDI Web — Symbol-to-Avatar Studio

Zero-build, zero-backend browser demo that plays a `.smid` / `.smid.json` packet on a real rigged 3D humanoid.

## Run

```bash
# from the repository root
python3 -m http.server 8000
# open http://127.0.0.1:8000/web/
```

An HTTP server is required (ES modules + `fetch` do not work over `file://`). All vendor libraries and 3D assets are bundled locally — no CDN or account needed.

## What it does

- Parses the binary `.smid` format (10-byte header, VLQ delta ticks, zlib payload via `DecompressionStream`) as well as `.smid.json`.
- Resolves each note's `gloss` to a **real ASL motion-capture clip** when available, otherwise compiles anatomical handshape + body-anchor + movement into a three.js `AnimationClip` (with fingerspelling fallback for unknown words).
- Side-by-side A/B playback: **Gen-1 baseline** (constant tempo, neutral face) vs **SignMIDI expressive** (CC11 speed-envelope time warp + CC20–23 facial/head markers).
- DAW-style Piano Roll with note blocks, velocity stalks, CC11/CC21 curves, scrubbing, speed control, and a statement ↔ question toggle.
- `?tick=<t>` pauses at a specific tick for deterministic screenshots.

## Bundled assets & licenses

| Asset | Origin | License |
| :--- | :--- | :--- |
| `assets/xbot.glb` | [three.ws](https://github.com/nirholas/three.ws) `public/avatars/xbot.glb` (Mixamo skeleton, finger bones) | Apache-2.0 |
| `assets/mocap/*.glb` | [StudioGalt Sign-Language-Mocap-Archive](https://github.com/StudioGalt/Sign-Language-Mocap-Archive) (APPLE, HELLO, WHERE, YOU) | CC0-1.0 |
| `vendor/sign-language.js` | [@three-ws/sign-language](https://github.com/nirholas/sign-language) v0.1.1 (73-word ASL lexicon + fingerspelling) | Apache-2.0 |
| `vendor/three.module.min.js`, `GLTFLoader.js`, `meshopt_decoder.module.js` | [three.js](https://github.com/mrdoob/three.js) r160 | MIT |

## Adding more mocap signs

Download the `SLMA-*-gltf.zip` pack from StudioGalt releases, copy any `No Mesh Mixamo.glb` into `assets/mocap/`, and add `"GLOSS": "./assets/mocap/GLOSS.glb"` to the `MOCAP` map in `app.js`. The loader automatically trims trailing static frames so the motion fills the full note duration.
