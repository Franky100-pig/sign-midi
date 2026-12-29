#!/usr/bin/env python3
"""End-to-end SignMIDI benchmark: Multi-signer DBA denoising (CC11/CC71/CC74) + .smid compression."""

from __future__ import annotations

from pathlib import Path
import numpy as np

from sign_midi import (
    CC21_BROW_FURROW,
    ControlPoint,
    Flexion,
    LexiconEntry,
    MajorLocation,
    MovementType,
    SignNote,
    SignScore,
    SignType,
    compute_speed_curve,
    decode_smid,
    encode_smid,
    extract_full_kinematics_profile,
)
from sign_midi.schema import FINGER_INDEX, FINGER_THUMB


def synthesize_3d_stroke(
    u: np.ndarray,
    start_xyz: np.ndarray,
    end_xyz: np.ndarray,
    arc_height: float,
    sharpness: float,
) -> np.ndarray:
    """Generate a smooth 3D body-normalized wrist trajectory with controllable tension & arc."""
    # Higher sharpness concentrates acceleration/deceleration (higher muscular jerk -> CC71)
    s = 1.0 / (1.0 + np.exp(-sharpness * (u - 0.36)))
    s = (s - s[0]) / max(float(s[-1] - s[0]), 1e-6)
    chord = start_xyz[None, :] + s[:, None] * (end_xyz - start_xyz)[None, :]
    bow = np.zeros_like(chord)
    bow[:, 1] = arc_height * np.sin(np.pi * s)
    return chord + bow


def simulate_noisy_3d_signers(
    rng: np.random.Generator,
    n_signers: int,
    start_xyz: tuple[float, float, float],
    end_xyz: tuple[float, float, float],
    arc_height: float,
    sharpness: float,
    pos_noise_std: float = 0.014,
    fps: float = 30.0,
) -> tuple[np.ndarray, list[np.ndarray]]:
    """Simulate N signers with tempo warp, variable clip length, and 3D camera landmark jitter."""
    p0 = np.asarray(start_xyz, dtype=np.float64)
    p1 = np.asarray(end_xyz, dtype=np.float64)
    ref_u = np.linspace(0.0, 1.0, 32)
    clean_3d = synthesize_3d_stroke(ref_u, p0, p1, arc_height=arc_height, sharpness=sharpness)
    clean_speed = compute_speed_curve(clean_3d, fps=fps)

    noisy_trajs: list[np.ndarray] = []
    for _ in range(n_signers):
        n_frames = int(rng.integers(26, 40))
        raw_u = np.linspace(0.0, 1.0, n_frames)
        gamma = float(rng.uniform(0.86, 1.18))
        warped_u = raw_u**gamma
        scale = float(rng.uniform(0.92, 1.08))
        traj = scale * synthesize_3d_stroke(warped_u, p0, p1, arc_height=arc_height, sharpness=sharpness)
        traj += rng.normal(0.0, pos_noise_std, size=traj.shape)
        noisy_trajs.append(traj)

    return clean_speed, noisy_trajs


def rmse(a: np.ndarray, b: np.ndarray) -> float:
    if len(a) != len(b):
        b = np.interp(np.linspace(0, 1, len(a)), np.linspace(0, 1, len(b)), b)
    return float(np.sqrt(np.mean((a - b) ** 2)))


def main() -> None:
    rng = np.random.default_rng(42)
    ppqn = 480  # 480 ticks = 1.0 second

    # Simulate an ASL 3-sign wh-question: "IX-2 (YOU) GO WHERE?" (total duration: 2.25 sec)
    # 1. IX-2 : straight forward index point (arc=0.00 -> CC74~64, calm-conversational CC71)
    # 2. GO   : symmetrical convex upward arc (arc=+0.26 -> CC74~100, medium launch)
    # 3. WHERE: crisp emphatic wh-question arrest (sharpness=14.0 -> high CC71 tension)
    signs_spec = [
        ("IX_2", "IX-2", 0, 320, FINGER_INDEX, Flexion.FULLY_OPEN, MajorLocation.NEUTRAL_SPACE, MovementType.STRAIGHT, (-0.18, 0.15, 0.18), (-0.18, 0.16, 0.72), 0.00, 5.2),
        ("G_01_012", "GO", 360, 360, FINGER_INDEX, Flexion.BENT, MajorLocation.NEUTRAL_SPACE, MovementType.CURVED, (-0.22, 0.12, 0.16), (-0.16, 0.18, 0.84), 0.26, 7.6),
        ("W_02_088", "WHERE", 760, 320, FINGER_INDEX | FINGER_THUMB, Flexion.FULLY_OPEN, MajorLocation.NEUTRAL_SPACE, MovementType.BACK_AND_FORTH, (-0.26, 0.28, 0.30), (0.14, 0.30, 0.42), 0.00, 14.5),
    ]

    lexicon: list[LexiconEntry] = []
    notes: list[SignNote] = []
    controls: list[ControlPoint] = []

    single_clip_rmses: list[float] = []
    dba_rmses: list[float] = []

    for lex_id, (code, gloss, tick_on, dur, fingers, flex, loc, mov, p0, p1, arc_h, sharp) in enumerate(signs_spec):
        lexicon.append(LexiconEntry(lex_id=lex_id, asl_lex_code=code, gloss=gloss))
        clean_speed, noisy_trajs = simulate_noisy_3d_signers(
            rng, n_signers=25, start_xyz=p0, end_xyz=p1, arc_height=arc_h, sharpness=sharp
        )

        single_speed = compute_speed_curve(noisy_trajs[0], fps=30.0)
        single_resampled = np.interp(np.linspace(0, 1, 60), np.linspace(0, 1, len(single_speed)), single_speed)

        prof = extract_full_kinematics_profile(noisy_trajs, tick_on=tick_on, duration_ticks=dur, fps=30.0)
        single_clip_rmses.append(rmse(clean_speed, single_resampled))
        dba_rmses.append(rmse(clean_speed, prof["speed_consensus"]))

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
                velocity=prof["velocity"],
                attack_pct=prof["attack_pct"],
                hold_pct=prof["hold_pct"],
            )
        )
        controls.extend(prof["controls"])
        print(
            f"  [{gloss:5s}] vel={prof['velocity']:3d} | CC71_tension={prof['peak_tension_cc71']:3d} "
            f"| CC74_arc={prof['apex_arc_cc74']:3d}"
        )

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

    est_mp4_bytes = int(2.25 * 1_200_000)
    est_pose_bytes = 135 * 543 * 3 * 4
    json_bytes = len(score.to_json(indent=None).encode("utf-8"))

    out_dir = Path(__file__).resolve().parent.parent / "examples"
    out_dir.mkdir(exist_ok=True)
    (out_dir / "you_go_where.smid.json").write_text(score.to_json(indent=2), encoding="utf-8")
    (out_dir / "you_go_where.smid").write_bytes(zlib_smid)

    print("=== SignMIDI v0.1 End-to-End Benchmark ('IX-2 GO WHERE?' w/ CC11+CC71+CC74+CC21) ===")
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
