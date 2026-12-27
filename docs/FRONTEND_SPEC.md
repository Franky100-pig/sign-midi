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
