# Frontend Specification: SignMIDI DAW Piano-Roll & A/B Avatar Studio

## 1. Core Goal
Build a lightweight, zero-backend-required Web application (`Vite + React + TypeScript + Three.js / HTML5 Canvas`) that reads `.smid.json` or `.smid` files and visually proves two claims:
1. **Extreme Compression**: Display live badge comparing Original Video (`~2.4 MB`) vs Raw 3D Landmarks (`~82 KB`) vs SignMIDI `.smid` (`~98 Bytes`).
2. **Expressive "Humanization" (Why Gen-1 Alone Fails)**: Side-by-side synchronous playback of **Gen-1 Linear Mode** (constant velocity, neutral face — robotic like traditional SiGML) vs **SignMIDI Expressive Mode** (DBA-denoised Velocity attack/decay curve + grammatical eyebrow CC tracks).

---

## 2. Layout & Components

### Top Split: Dual Synchronous Avatar Viewports
- **Left Viewport (`Gen-1 Baseline: Constant Velocity`)**:
  - Renders canonical handshape transitions linearly from `tick_on` to `tick_on + duration` (`v(t) = const`, flat eyebrows).
- **Right Viewport (`SignMIDI: +Velocity & NMF CC`)**:
  - Warps time progression within each sign using `CC11_SPEED_ENV` + `attack_pct` / `hold_pct` (crisp snap into target location, natural linguistic hold at the end).
  - Drives eyebrow elevation/furrow (`CC20`, `CC21`), head yaw (`CC22`), and mouthing (`CC23`).

### Bottom Split: DAW-Style Multi-Track Sign Piano Roll
Modeled directly after Ableton Live / Logic Pro Piano Roll:
1. **Note Grid (`CH0 Dominant` & `CH1 Non-Dominant`)**:
   - Horizontal blocks spanning `[tick_on, tick_on + duration]`, labeled with Gloss + Handshape badge (e.g., `APPLE [A_03_054]`), color-coded by `MajorLocation`.
   - Draggable edges to stretch/compress sign duration in real time!
2. **Velocity Stalks Lane**:
   - Vertical stems (`0–127`) beneath each `SignNote`. Dragging a stalk up makes the avatar snap faster and crisper into the sign (emphatic signing); dragging it down makes the sign soft/casual.
3. **CC Automation Lanes (`CC11 Speed`, `CC20 Brow Raise`, `CC21 Brow Furrow`)**:
   - Smooth spline curves through sparse `ControlPoint` nodes.
   - **Interactive Linguistic Demo Toggle**: A 1-click button `"Toggle Statement <-> Question"` that flips `CC20_BROW_RAISE` from `64` to `110` on the final clause without changing a single hand note—demonstrating visually how ASL grammar works like musical modulation!

---

## 3. Symbol-to-Avatar Renderer ("Avatar SoundFont")

The core claim of SignMIDI is that a `.smid` packet is **instructions for a local synthesizer**, not a video. The renderer is a deterministic `SignScore -> per-frame skeleton pose` compiler that can drive any humanoid rig with finger bones:

| `.smid` field | Renderer target |
| :--- | :--- |
| `selected_fingers`, `flexion`, `Handshape.2.0` (ASL-LEX) | Finger joint angles via a handshape pose table (MediaPipe 21-point hand topology or MANO-like params) |
| `major_location`, `minor_location`, `sign_type` | Body-relative wrist anchors (head, chin, chest, neutral space) + arm two-bone IK |
| `movement_type`, `CC74_ARC`, `CC71_TENSION` | Wrist trajectory shape (line / arc / circle / repeat) |
| `velocity`, `attack_pct`, `hold_pct`, `CC11_SPEED_ENV` | Time warp of the stroke: ease-in to peak, linguistic hold, release |
| `CC20`–`CC23` | Eyebrow raise/furrow, head yaw/shake, mouth aperture blendshapes |

**Practical build path (no ASL Citizen download required to close the loop):**
1. **Stage A — Symbol playback**: Parse `examples/you_go_where.smid.json`, map handshape codes to a pose dictionary, interpolate between anchors, and render on a Three.js + glTF humanoid (or a lightweight 2D skeleton/SVG fallback first). This proves "abstract symbols -> virtual signer" end to end using only the bundled ASL-LEX data.
2. **Stage B — Expressive groove**: Feed `CC11` and `CC20–CC23` into the time warp and facial blendshapes; wire up the A/B viewports from §2.
3. **Stage C — Data-driven refinement**: Replace canonical trajectories with locally computed DBA templates from ASL Citizen (never commit the raw data or derivatives).

**Reference implementations worth inspecting**: `@three-ws/sign-language` (npm) already compiles anatomical handshape / body-anchor / movement descriptions into a standard three.js `AnimationClip` with two-bone arm IK and face markers; `feifei9126/SignBridge` shows a dictionary-driven glTF avatar playback architecture. SignMIDI's advantage is that its expressive CC tracks already encode the timing and NMF modulation those systems usually hard-code.

> Scope note: a symbol-driven avatar is a **compact sign playback instrument**, not a certified ASL interpreter. Any user-facing output should be reviewed by Deaf signers.
