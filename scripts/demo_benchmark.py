#!/usr/bin/env python3
"""End-to-end SignMIDI benchmark: Multi-signer DBA denoising + .smid binary compression."""

from __future__ import annotations

import json
from pathlib import Path
import numpy as np

from sign_midi import (
    CC11_SPEED_ENV,
    CC21_BROW_FURROW,
    ControlPoint,
    Flexion,
    LexiconEntry,
    MajorLocation,
    MovementType,
    SignNote,
    SignScore,
    SignType,
    decode_smid,
    encode_smid,
    extract_expressive_profile,
)
from sign_midi.schema import FINGER_INDEX, FINGER_THUMB


def ground_truth_groove(t_norm: np.ndarray, peak_pos: float, peak_amp: float) -> np.ndarray:
    """Smooth asymmetric bell curve modeling a natural ASL stroke + post-stroke hold."""
    sigma = np.where(t_norm < peak_pos, 0.12, 0.18)
    return peak_amp * np.exp(-0.5 * ((t_norm - peak_pos) / sigma) ** 2)


def simulate_noisy_signers(
    rng: np.random.Generator,
    n_signers: int,
    peak_pos: float,
    peak_amp: float,
    noise_std: float = 0.45,
) -> tuple[np.ndarray, list[np.ndarray]]:
    """Simulate N signers with tempo warp, variable FPS/clip length, and camera jitter."""
    ref_grid = np.linspace(0.0, 1.0, 60)
    clean_ref = ground_truth_groove(ref_grid, peak_pos=peak_pos, peak_amp=peak_amp)

    noisy_curves: list[np.ndarray] = []
    for _ in range(n_signers):
        n_frames = int(rng.integers(42, 78))
        raw_t = np.linspace(0.0, 1.0, n_frames)
        # Non-linear tempo warp (each signer starts slightly earlier/later)
        gamma = float(rng.uniform(0.82, 1.22))
        warped_t = raw_t**gamma
        amp_scale = float(rng.uniform(0.90, 1.10))
        jitter = rng.normal(0.0, noise_std, size=n_frames)
        curve = np.clip(amp_scale * ground_truth_groove(warped_t, peak_pos, peak_amp) + jitter, 0.0, None)
        noisy_curves.append(curve)

    return clean_ref, noisy_curves


def rmse(a: np.ndarray, b: np.ndarray) -> float:
    return float(np.sqrt(np.mean((a - b) ** 2)))


def main() -> None:
    rng = np.random.default_rng(42)
    ppqn = 480  # 480 ticks = 1.0 second

    # Simulate an ASL 3-sign wh-question: "IX-2 (YOU) GO WHERE?" (total duration: 2.25 sec)
    signs_spec = [
        ("IX_2", "IX-2", 0, 320, FINGER_INDEX, Flexion.FULLY_OPEN, MajorLocation.NEUTRAL_SPACE, MovementType.STRAIGHT, 0.30, 2.4),
        ("G_01_012", "GO", 360, 360, FINGER_INDEX, Flexion.BENT, MajorLocation.NEUTRAL_SPACE, MovementType.CURVED, 0.38, 3.1),
        ("W_02_088", "WHERE", 760, 320, FINGER_INDEX | FINGER_THUMB, Flexion.FULLY_OPEN, MajorLocation.NEUTRAL_SPACE, MovementType.BACK_AND_FORTH, 0.28, 2.8),
    ]

    lexicon: list[LexiconEntry] = []
    notes: list[SignNote] = []
    controls: list[ControlPoint] = []

    single_clip_rmses: list[float] = []
    dba_rmses: list[float] = []

    for lex_id, (code, gloss, tick_on, dur, fingers, flex, loc, mov, p_pos, p_amp) in enumerate(signs_spec):
        lexicon.append(LexiconEntry(lex_id=lex_id, asl_lex_code=code, gloss=gloss))
        clean_ref, noisy_batch = simulate_noisy_signers(rng, n_signers=25, peak_pos=p_pos, peak_amp=p_amp)

        # Single noisy clip resampled vs DBA multi-signer denoised consensus
        single_resampled = np.interp(np.linspace(0, 1, 60), np.linspace(0, 1, len(noisy_batch[0])), noisy_batch[0])
        vel, atk_pct, hold_pct, cc_pts, consensus = extract_expressive_profile(
            noisy_batch, tick_on=tick_on, duration_ticks=dur
        )

        single_clip_rmses.append(rmse(clean_ref, single_resampled))
        dba_rmses.append(rmse(clean_ref, consensus))

        notes.append(
            SignNote(
                tick_on=tick_on,
                duration=dur,
                channel=0,
                lex_id=lex_id,
                sign_type=int(SignType.ONE_HANDED if gloss != "GO" else SignType.SYMMETRICAL_SIMULTANEOUS),
                selected_fingers=fingers,
                flexion=int(flex),
                major_location=int(loc),
                minor_location=4,
                movement_type=int(mov),
                velocity=vel,
                attack_pct=atk_pct,
                hold_pct=hold_pct,
            )
        )
        controls.extend(cc_pts)

    # Add grammatical ASL Wh-question eyebrow furrow contour (CC21_BROW_FURROW) across clause
    controls.extend(
        [
            ControlPoint(tick=0, cc_number=CC21_BROW_FURROW, value=64),
            ControlPoint(tick=340, cc_number=CC21_BROW_FURROW, value=96),
            ControlPoint(tick=760, cc_number=CC21_BROW_FURROW, value=118),
            ControlPoint(tick=1080, cc_number=CC21_BROW_FURROW, value=68),
        ]
    )

    score = SignScore(language="ASL", ppqn=ppqn, lexicon=lexicon, notes=notes, controls=controls)
    raw_smid = encode_smid(score, compress=False)
    zlib_smid = encode_smid(score, compress=True)
    decoded = decode_smid(zlib_smid)
    assert decoded.to_dict() == score.to_dict(), "Round-trip binary decode mismatch!"

    # Size comparison for a 2.25-second 3-sign ASL utterance (at 60 fps = 135 frames)
    est_mp4_bytes = int(2.25 * 1_200_000)                  # ~2.7 MB HD MP4 clip
    est_pose_bytes = 135 * 543 * 3 * 4                     # ~879,660 B raw float32 MediaPipe Holistic landmarks
    json_bytes = len(score.to_json(indent=None).encode("utf-8"))

    out_dir = Path(__file__).resolve().parent.parent / "examples"
    out_dir.mkdir(exist_ok=True)
    (out_dir / "you_go_where.smid.json").write_text(score.to_json(indent=2), encoding="utf-8")
    (out_dir / "you_go_where.smid").write_bytes(zlib_smid)

    print("=== SignMIDI v0.1 End-to-End Benchmark ('IX-2 GO WHERE?') ===")
    print(f"Denoising RMSE (Single Noisy Clip) : {np.mean(single_clip_rmses):.4f} shoulder-widths/s")
    print(f"Denoising RMSE (25-Signer DBA)     : {np.mean(dba_rmses):.4f} shoulder-widths/s "
          f"({np.mean(single_clip_rmses) / max(np.mean(dba_rmses), 1e-9):.2f}x cleaner)")
    print("-" * 62)
    print(f"1080p MP4 Video (est. 2.25s)       : {est_mp4_bytes:>10,d} bytes (1.0x)")
    print(f"Raw 3D Landmarks (135f x 543 pts)  : {est_pose_bytes:>10,d} bytes ({est_mp4_bytes / est_pose_bytes:,.1f}x smaller)")
    print(f"SignMIDI JSON (.smid.json)         : {json_bytes:>10,d} bytes ({est_mp4_bytes / json_bytes:,.1f}x smaller)")
    print(f"SignMIDI Binary Raw (.smid)        : {len(raw_smid):>10,d} bytes ({est_mp4_bytes / len(raw_smid):,.1f}x smaller)")
    print(f"SignMIDI Binary Zlib (.smid)       : {len(zlib_smid):>10,d} bytes ({est_mp4_bytes / len(zlib_smid):,.1f}x smaller)")
    print(f"Saved sample artifacts to          : {out_dir}")


if __name__ == "__main__":
    main()
