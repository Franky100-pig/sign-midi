# CLAUDE.md

Read `@AGENTS.md` and `@docs/SPEC.md` first before making changes.

## Quick Commands
- **Run unit tests**: `python3 -m unittest discover -s tests -v`
- **Run end-to-end denoising & binary compression benchmark**: `PYTHONPATH=src python3 scripts/demo_benchmark.py`
- **Install editable package**: `pip install -e .`

## Core Architecture Rules
1. **Discrete Spatial Backbone (`ASL-LEX 2.0`)**: Handshapes, selected fingers, flexion, and target locations are discrete phonological symbols (`SignNote`). Never overwrite finger geometry with raw noisy MediaPipe coordinates.
2. **Expressive Groove Layer (`ASL Citizen` + DBA)**: MediaPipe pose/hand/face trajectories are normalized to body coordinates (shoulder-center origin, shoulder-width scale), interpolated across missing zero-frames, aligned via Dynamic Time Warping Barycenter Averaging (`dba_envelope`), and encoded as MIDI-style `Velocity` (`0-127`) + sparse `ControlPoint` (`CC11`, `CC20`, `CC21`, `CC22`, `CC23`) curves.
3. **Platform Safety**: Keep all multiprocessing entrypoints inside `if __name__ == "__main__":` for macOS Apple Silicon (`spawn`) compatibility, and stream video processing per-clip to disk rather than holding bulk frames in memory.
