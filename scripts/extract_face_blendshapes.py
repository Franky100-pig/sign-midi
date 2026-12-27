#!/usr/bin/env python3
"""Extract ASL non-manual facial markers (52 ARKit blendshapes) from local sign videos.

Part of the SignMIDI offline extraction pipeline (see docs/AVATAR_MODEL_SELECTION.md):

    real sign video (.mp4)
      -> MediaPipe Face Landmarker (52 ARKit coefficients, Apache-2.0)
      -> smooth + decimate
      -> CH3 control events (CC20 brow raise, CC21 brow furrow, CC22 head yaw,
         CC23 mouth open) aligned with web/app.js's ARKit morph-target binding.

MediaPipe model (Apache-2.0, ~3.8 MB):
    curl -L -o face_landmarker.task \\
      https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task

Runtime deps (only needed for real video extraction, NOT for --self-test):
    pip install mediapipe opencv-python

PRIVACY / LICENSE: ASL Citizen videos are local-only under Microsoft's research
license; never commit extracted videos, landmarks, or derivative CC tracks to
this public repository. Only this script is published.
"""

from __future__ import annotations

import argparse
import json
import math
from pathlib import Path
import sys
from typing import Any, Iterable

CC20_BROW_RAISE = 20
CC21_BROW_FURROW = 21
CC22_HEAD_YAW = 22
CC23_MOUTH_OPEN = 23

DEFAULT_MODEL_URL = (
    "https://storage.googleapis.com/mediapipe-models/face_landmarker/"
    "face_landmarker/float16/1/face_landmarker.task"
)


def clamp(x: float, lo: float = 0.0, hi: float = 1.0) -> float:
    return max(lo, min(hi, x))


def blendshapes_to_cc(bs: dict[str, float]) -> dict[int, int]:
    """Map 52 ARKit coefficients to .smid CH3 controllers (0..127, 64 = neutral)."""
    def get(name: str) -> float:
        return clamp(float(bs.get(name, 0.0)))

    raise_weight = 0.50 * get("browInnerUp") + 0.25 * (
        get("browOuterUpLeft") + get("browOuterUpRight")
    )
    furrow_weight = 0.50 * (get("browDownLeft") + get("browDownRight"))
    mouth_weight = 0.70 * get("jawOpen") + 0.30 * get("mouthFunnel")
    return {
        CC20_BROW_RAISE: round(64 + 63 * clamp(raise_weight)),
        CC21_BROW_FURROW: round(64 + 63 * clamp(furrow_weight)),
        CC22_HEAD_YAW: 64,  # head yaw needs pose/head orientation, not facial muscles
        CC23_MOUTH_OPEN: round(127 * clamp(mouth_weight)),
    }


def moving_average(values: list[float], window: int = 5) -> list[float]:
    if window <= 1 or not values:
        return list(values)
    half = window // 2
    out: list[float] = []
    for i in range(len(values)):
        lo, hi = max(0, i - half), min(len(values), i + half + 1)
        out.append(sum(values[lo:hi]) / (hi - lo))
    return out


def decimate_controls(
    frames: list[dict[int, int]],
    fps: float,
    ppqn: int = 480,
    min_delta: int = 3,
    max_gap_frames: int = 12,
) -> list[dict[str, int]]:
    """Turn per-frame CC values into sparse .smid control events.

    Emits a point when a CC changes by >= min_delta, when a long quiet stretch
    needs refreshing, or at the start of the clip (so sampleCC has an anchor).
    """
    if not frames:
        return []
    controls: list[dict[str, int]] = []
    last_emitted: dict[int, tuple[int, int]] = {}
    seconds_per_tick = 1.0 / ppqn
    for idx, frame in enumerate(frames):
        tick = round((idx / fps) / seconds_per_tick)
        for cc, value in sorted(frame.items()):
            prev = last_emitted.get(cc)
            changed = prev is None or abs(value - prev[1]) >= min_delta
            stale = prev is not None and (idx - prev[0]) >= max_gap_frames and value != prev[1]
            if changed or stale:
                controls.append({"tick": tick, "cc_number": cc, "value": value})
                last_emitted[cc] = (idx, value)
    return sorted(controls, key=lambda c: (c["tick"], c["cc_number"]))


def extract_from_video(
    video: Path,
    model: Path,
    fps_sample: float = 30.0,
    ppqn: int = 480,
    smooth_window: int = 5,
) -> dict[str, Any]:
    """Run MediaPipe Face Landmarker on one local MP4 and return .smid CH3 events."""
    try:
        import cv2  # type: ignore
        from mediapipe.tasks import python as mp_python  # type: ignore
        from mediapipe.tasks.python import vision as mp_vision  # type: ignore
    except ImportError as exc:
        raise RuntimeError(
            "Real video extraction requires: pip install mediapipe opencv-python"
        ) from exc

    if not model.is_file():
        raise FileNotFoundError(f"MediaPipe model not found: {model}\nDownload: {DEFAULT_MODEL_URL}")

    options = mp_vision.FaceLandmarkerOptions(
        base_options=mp_python.BaseOptions(model_asset_path=str(model)),
        running_mode=mp_vision.RunningMode.VIDEO,
        num_faces=1,
        output_face_blendshapes=True,
        output_facial_transformation_matrixes=True,
    )
    cap = cv2.VideoCapture(str(video))
    if not cap.isOpened():
        raise RuntimeError(f"Cannot open video: {video}")
    src_fps = cap.get(cv2.CAP_PROP_FPS) or fps_sample
    stride = max(1, round(src_fps / fps_sample))

    series: dict[int, list[float]] = {cc: [] for cc in (20, 21, 22, 23)}
    with mp_vision.FaceLandmarker.create_from_options(options) as landmarker:
        idx = 0
        ts_ms = 0
        while True:
            ok, frame_bgr = cap.read()
            if not ok:
                break
            if idx % stride == 0:
                rgb = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2RGB)
                mp_image = mp_vision.Image(image_format=mp_vision.ImageFormat.SRGB, data=rgb)
                result = landmarker.detect_for_video(mp_image, ts_ms)
                if result.face_blendshapes:
                    bs = {c.category_name: c.score for c in result.face_blendshapes[0]}
                    values = blendshapes_to_cc(bs)
                    for cc, value in values.items():
                        series[cc].append(float(value))
            idx += 1
            ts_ms = round(idx * 1000 / src_fps)
    cap.release()

    if not series[CC20_BROW_RAISE]:
        return {
            "source": video.name,
            "fps": fps_sample,
            "ppqn": ppqn,
            "frames": 0,
            "controls": [],
        }
    n = len(series[CC20_BROW_RAISE])
    smoothed_series = {c: moving_average(series[c], smooth_window) for c in series}
    smoothed = [
        {c: round(smoothed_series[c][i]) for c in series}
        for i in range(n)
    ]
    return {
        "source": video.name,
        "fps": fps_sample,
        "ppqn": ppqn,
        "frames": n,
        "controls": decimate_controls(smoothed, fps_sample, ppqn),
    }


def self_test() -> None:
    """Verify mapping, smoothing and decimation without MediaPipe installed."""
    neutral = blendshapes_to_cc({})
    assert neutral == {20: 64, 21: 64, 22: 64, 23: 0}, neutral
    wh_question = blendshapes_to_cc({"browDownLeft": 0.8, "browDownRight": 0.8, "jawOpen": 0.5})
    assert wh_question[21] == 114 and wh_question[23] == 44, wh_question
    yes_question = blendshapes_to_cc({"browInnerUp": 1.0, "browOuterUpLeft": 1.0, "browOuterUpRight": 1.0})
    assert yes_question[20] == 127, yes_question
    assert moving_average([0, 10, 20], 3) == [5, 10, 15]
    frames = [blendshapes_to_cc({"browInnerUp": 1.0 if i < 15 else 0.0}) for i in range(30)]
    events = decimate_controls(frames, fps=30.0)
    assert events and events[0]["tick"] == 0 and events[0]["cc_number"] == 20
    assert any(e["cc_number"] == 20 and e["value"] == 64 for e in events)
    print(f"self-test OK: {len(events)} sparse CC events from 30 synthetic frames")


def main(argv: Iterable[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--video", type=Path, help="Single local .mp4 file")
    parser.add_argument("--dir", type=Path, help="Directory of local .mp4 files (non-recursive)")
    parser.add_argument("--model", type=Path, default=Path("face_landmarker.task"))
    parser.add_argument("--out", type=Path, help="Output JSON path (single video mode)")
    parser.add_argument("--out-dir", type=Path, help="Output directory (batch mode)")
    parser.add_argument("--fps", type=float, default=30.0, help="Sampling FPS")
    parser.add_argument("--ppqn", type=int, default=480, help="Ticks per second (matches .smid)")
    parser.add_argument("--smooth", type=int, default=5, help="Moving average window in frames")
    parser.add_argument("--self-test", action="store_true", help="Test mapping/decimation without MediaPipe")
    args = parser.parse_args(list(argv) if argv is not None else None)

    if args.self_test:
        self_test()
        return 0
    if not args.video and not args.dir:
        parser.error("provide --video, --dir, or --self-test")

    videos = [args.video] if args.video else sorted(args.dir.glob("*.mp4"))
    if not videos:
        print("No .mp4 found", file=sys.stderr)
        return 1
    for video in videos:
        try:
            result = extract_from_video(video, args.model, args.fps, args.ppqn, args.smooth)
        except (RuntimeError, FileNotFoundError) as exc:
            print(f"{video.name}: {exc}", file=sys.stderr)
            return 2
        out = args.out if args.video else (args.out_dir / f"{video.stem}.cc.json")
        if out is None:
            out = video.with_suffix(".cc.json")
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"{video.name}: {result['frames']} frames -> {len(result['controls'])} CC events -> {out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
