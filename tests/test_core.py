"""Unit tests for SignMIDI schema, VLQ binary codec, DBA kinematics (CC11/71/74), and lexicon join."""

from __future__ import annotations

import json
from pathlib import Path
import tempfile
import unittest
import numpy as np

from sign_midi import (
    CC11_SPEED_ENV,
    CC20_BROW_RAISE,
    CC71_TENSION,
    CC74_ARC,
    ControlPoint,
    Flexion,
    LexiconEntry,
    MajorLocation,
    MovementType,
    SignNote,
    SignScore,
    SignType,
    compute_arc_curve,
    compute_tension_curve,
    decode_smid,
    decode_vlq,
    encode_smid,
    encode_vlq,
    extract_expressive_profile,
    extract_full_kinematics_profile,
    interpolate_missing_frames,
    normalize_body_landmarks,
)
from sign_midi.lexicon import (
    build_top_k_joined_subset,
    load_asl_citizen_split,
    load_asl_lex_csv,
)


class TestSignMidiCore(unittest.TestCase):
    def test_vlq_roundtrip(self) -> None:
        for val in [0, 1, 127, 128, 480, 16383, 16384, 1_048_575]:
            encoded = encode_vlq(val)
            decoded, next_off = decode_vlq(encoded, 0)
            self.assertEqual(val, decoded)
            self.assertEqual(next_off, len(encoded))

    def test_binary_smid_roundtrip_raw_and_zlib(self) -> None:
        score = SignScore(
            language="ASL",
            ppqn=480,
            lexicon=[
                LexiconEntry(lex_id=0, asl_lex_code="A_03_054", gloss="APPLE"),
                LexiconEntry(lex_id=1, asl_lex_code="L_01_009", gloss="LIKE"),
            ],
            notes=[
                SignNote(
                    tick_on=0,
                    duration=420,
                    channel=0,
                    lex_id=0,
                    sign_type=int(SignType.ONE_HANDED),
                    selected_fingers=0b00010,
                    flexion=int(Flexion.BENT),
                    major_location=int(MajorLocation.HEAD),
                    minor_location=7,
                    movement_type=int(MovementType.INTERNAL),
                    velocity=88,
                    attack_pct=28,
                    hold_pct=22,
                ),
                SignNote(
                    tick_on=460,
                    duration=380,
                    channel=0,
                    lex_id=1,
                    sign_type=int(SignType.ONE_HANDED),
                    selected_fingers=0b00101,
                    flexion=int(Flexion.FULLY_OPEN),
                    major_location=int(MajorLocation.TRUNK),
                    minor_location=3,
                    movement_type=int(MovementType.STRAIGHT),
                    velocity=74,
                    attack_pct=35,
                    hold_pct=18,
                ),
            ],
            controls=[
                ControlPoint(tick=0, cc_number=CC11_SPEED_ENV, value=12),
                ControlPoint(tick=120, cc_number=CC11_SPEED_ENV, value=127),
                ControlPoint(tick=200, cc_number=CC71_TENSION, value=104),
                ControlPoint(tick=240, cc_number=CC74_ARC, value=92),
                ControlPoint(tick=420, cc_number=CC20_BROW_RAISE, value=95),
            ],
        )

        for compress_flag in (False, True):
            blob = encode_smid(score, compress=compress_flag)
            restored = decode_smid(blob)
            self.assertEqual(score.to_dict(), restored.to_dict())
            self.assertLess(len(blob), 130)

    def test_json_schema_compliance_if_installed(self) -> None:
        try:
            import jsonschema
        except ImportError:
            self.skipTest("jsonschema not installed")

        schema_path = Path(__file__).resolve().parent.parent / "schemas" / "sign_midi.schema.json"
        schema = json.loads(schema_path.read_text(encoding="utf-8"))
        score = SignScore(
            lexicon=[LexiconEntry(0, "A_03_054", "APPLE")],
            notes=[SignNote(tick_on=0, duration=480, lex_id=0)],
            controls=[
                ControlPoint(tick=0, cc_number=CC11_SPEED_ENV, value=64),
                ControlPoint(tick=120, cc_number=CC71_TENSION, value=96),
                ControlPoint(tick=240, cc_number=CC74_ARC, value=88),
            ],
        )
        jsonschema.validate(instance=score.to_dict(), schema=schema)

    def test_zero_frame_interpolation_and_body_normalization(self) -> None:
        wrist = np.array([
            [1.0, 2.0, 0.0],
            [1.5, 2.5, 0.0],
            [0.0, 0.0, 0.0],  # dropped MediaPipe detection
            [2.5, 3.5, 0.0],
            [3.0, 4.0, 0.0],
        ])
        repaired = interpolate_missing_frames(wrist)
        np.testing.assert_allclose(repaired[2], [2.0, 3.0, 0.0], atol=1e-6)

        l_sh = np.tile([0.0, 2.0, 0.0], (5, 1))
        r_sh = np.tile([2.0, 2.0, 0.0], (5, 1))
        norm = normalize_body_landmarks(wrist, l_sh, r_sh)
        np.testing.assert_allclose(norm[0], [0.0, 0.0, 0.0], atol=1e-6)
        np.testing.assert_allclose(norm[4], [1.0, 1.0, 0.0], atol=1e-6)

    def test_dba_reduces_random_jitter_noise(self) -> None:
        rng = np.random.default_rng(7)
        t = np.linspace(0.0, 1.0, 60)
        clean = 3.0 * np.exp(-0.5 * ((t - 0.35) / 0.12) ** 2)
        noisy_samples = [
            np.clip(clean + rng.normal(0.0, 0.5, size=60), 0.0, None)
            for _ in range(20)
        ]
        vel, atk_pct, hold_pct, controls, consensus = extract_expressive_profile(noisy_samples)
        single_err = float(np.sqrt(np.mean((noisy_samples[0] - clean) ** 2)))
        dba_err = float(np.sqrt(np.mean((consensus - clean) ** 2)))

        self.assertLess(dba_err, single_err * 0.45)
        self.assertGreater(vel, 40)
        self.assertTrue(15 <= atk_pct <= 55)
        self.assertGreaterEqual(len(controls), 2)

    def test_cc71_tension_distinguishes_gentle_vs_emphatic_strokes(self) -> None:
        u = np.linspace(0.0, 1.0, 60)
        # Gentle sinusoidal rubato glide vs sharp high-jerk arrest ("STOP!")
        gentle_xyz = np.column_stack([np.zeros(60), np.zeros(60), 0.30 * (0.5 - 0.5 * np.cos(np.pi * u))])
        s_sharp = 1.0 / (1.0 + np.exp(-22.0 * (u - 0.35)))
        sharp_xyz = np.column_stack([np.zeros(60), np.zeros(60), 0.65 * s_sharp])

        cc71_gentle = compute_tension_curve(gentle_xyz, fps=30.0)
        cc71_sharp = compute_tension_curve(sharp_xyz, fps=30.0)

        self.assertLess(float(np.max(cc71_gentle)), 55.0)
        self.assertGreater(float(np.max(cc71_sharp)), 95.0)

    def test_cc74_arc_curvature_straight_convex_concave(self) -> None:
        u = np.linspace(0.0, 1.0, 60)
        straight_xyz = np.column_stack([np.zeros(60), np.zeros(60), 0.60 * u])
        convex_xyz = np.column_stack([np.zeros(60), +0.24 * np.sin(np.pi * u), 0.60 * u])
        concave_xyz = np.column_stack([np.zeros(60), -0.24 * np.sin(np.pi * u), 0.60 * u])

        arc_straight = compute_arc_curve(straight_xyz)
        arc_convex = compute_arc_curve(convex_xyz)
        arc_concave = compute_arc_curve(concave_xyz)

        np.testing.assert_allclose(arc_straight, 64.0, atol=1.5)
        self.assertGreater(float(np.max(arc_convex)), 92.0)
        self.assertLess(float(np.min(arc_concave)), 36.0)

    def test_full_kinematics_profile_emits_cc11_cc71_cc74(self) -> None:
        rng = np.random.default_rng(19)
        u = np.linspace(0.0, 1.0, 54)
        trajs = [
            np.column_stack([
                rng.normal(0.0, 0.01, size=54),
                0.20 * np.sin(np.pi * u) + rng.normal(0.0, 0.01, size=54),
                0.55 * (1.0 / (1.0 + np.exp(-12.0 * (u - 0.35)))) + rng.normal(0.0, 0.01, size=54),
            ])
            for _ in range(12)
        ]
        prof = extract_full_kinematics_profile(trajs, tick_on=120, duration_ticks=400, fps=30.0)
        cc_nums = {c.cc_number for c in prof["controls"]}
        self.assertEqual(cc_nums, {CC11_SPEED_ENV, CC71_TENSION, CC74_ARC})
        self.assertGreater(prof["apex_arc_cc74"], 85)
        self.assertGreater(prof["peak_tension_cc71"], 65)

    def test_asl_lex_and_citizen_csv_join(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            lex_csv = Path(tmp) / "asl_lex.csv"
            cit_csv = Path(tmp) / "train.csv"

            lex_csv.write_text(
                "Code,EntryID,SignType.2.0,SelectedFingers.2.0,Flexion.2.0,MajorLocation.2.0,Movement.2.0,Frequency\n"
                "A_03_054,APPLE,OneHanded,i,Bent,Head,Internal,5.8\n",
                encoding="utf-8",
            )
            cit_csv.write_text(
                "Participant ID,Video file,Gloss,ASL-LEX Code\n"
                "P1,p1_apple.mp4,APPLE,A_03_054\n"
                "P2,p2_apple.mp4,APPLE,A_03_054\n",
                encoding="utf-8",
            )

            lex = load_asl_lex_csv(lex_csv)
            cit = load_asl_citizen_split(cit_csv)
            joined = build_top_k_joined_subset(lex, cit, top_k=10, min_videos_per_sign=2)

            self.assertIn("A_03_054", joined)
            rec, vids = joined["A_03_054"]
            self.assertEqual(rec.entry_id, "APPLE")
            self.assertEqual(len(vids), 2)


if __name__ == "__main__":
    unittest.main()
