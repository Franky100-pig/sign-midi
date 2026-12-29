"""Anti-noise kinematics normalization, DTW Barycenter Averaging (DBA), and CH2 CC11/71/74 extraction."""

from __future__ import annotations

from typing import Any
import numpy as np
from scipy.signal import savgol_filter

from .schema import CC11_SPEED_ENV, CC71_TENSION, CC74_ARC, ControlPoint


def interpolate_missing_frames(traj: np.ndarray, eps: float = 1e-6) -> np.ndarray:
    """Linearly interpolate dropped zero/NaN frames in a (T, ..., D) trajectory.

    Prevents MediaPipe dropped hand frames from causing huge artificial velocity spikes.
    """
    arr = np.asarray(traj, dtype=np.float64).copy()
    flat = arr.reshape(arr.shape[0], -1)
    T, F = flat.shape

    nan_mask = np.isnan(flat).any(axis=1)
    zero_mask = np.linalg.norm(flat, axis=1) < eps
    invalid = nan_mask | zero_mask

    if invalid.all():
        return np.zeros_like(arr)
    if not invalid.any():
        return arr

    valid_idx = np.flatnonzero(~invalid)
    all_idx = np.arange(T)
    for col in range(F):
        flat[:, col] = np.interp(all_idx, valid_idx, flat[valid_idx, col])
    return flat.reshape(arr.shape)


def normalize_body_landmarks(
    wrist_xyz: np.ndarray,
    left_shoulder_xyz: np.ndarray,
    right_shoulder_xyz: np.ndarray,
) -> np.ndarray:
    """Normalize 3D wrist trajectory into signer-invariant body coordinates.

    Origin = midpoint between shoulders; 1.0 unit = median inter-shoulder width.
    Eliminates camera zoom, standing offset, and signer body-size noise.
    """
    w = interpolate_missing_frames(wrist_xyz)
    ls = interpolate_missing_frames(left_shoulder_xyz)
    rs = interpolate_missing_frames(right_shoulder_xyz)

    origin = 0.5 * (ls + rs)
    shoulder_widths = np.linalg.norm(ls - rs, axis=-1)
    scale = float(np.median(shoulder_widths[shoulder_widths > 1e-4])) if np.any(shoulder_widths > 1e-4) else 1.0
    return (w - origin) / scale


def _smooth_series(arr: np.ndarray, max_win: int = 7) -> np.ndarray:
    T = len(arr)
    if T < 5:
        return arr.copy()
    win = min(max_win, T if T % 2 == 1 else T - 1)
    if win >= 5:
        return savgol_filter(arr, window_length=win, polyorder=3, axis=0, mode="interp")
    return arr.copy()


def compute_speed_curve(norm_xyz: np.ndarray, fps: float = 30.0) -> np.ndarray:
    """Compute smoothed scalar speed v(t) (in shoulder-widths / sec) from normalized 3D path."""
    clean = interpolate_missing_frames(norm_xyz)
    smoothed = _smooth_series(clean, max_win=7)
    vel = np.gradient(smoothed, 1.0 / fps, axis=0)
    return np.linalg.norm(vel, axis=-1)


def compute_tension_curve(
    traj_or_speed: np.ndarray,
    fps: float = 30.0,
    ref_jerk: float = 24.0,
) -> np.ndarray:
    """Compute muscular crispness / jerk curve mapped to CC71_TENSION [0..127] (neutral ~64).

    Accepts either a normalized 3D trajectory (T, 3) or a 1D scalar speed series (T,).
    Calibrated to Flash & Hogan (1985) minimum-jerk human arm reaching dynamics:
    soft rubato signs score low (~22-48), conversational strokes peak near ~58-76,
    and emphatic/abrupt arrests (e.g. STOP, NO, FINISH) rise into ~92-126.
    """
    arr = np.asarray(traj_or_speed, dtype=np.float64)
    dt = 1.0 / max(fps, 1e-4)
    if arr.ndim == 1:
        speed = _smooth_series(np.nan_to_num(arr, nan=0.0), max_win=9)
        acc = np.abs(np.gradient(speed, dt))
        jerk = np.abs(np.gradient(_smooth_series(acc, max_win=9), dt))
    else:
        clean = _smooth_series(interpolate_missing_frames(arr), max_win=9)
        vel_vec = np.gradient(clean, dt, axis=0)
        acc_vec = np.gradient(_smooth_series(vel_vec, max_win=9), dt, axis=0)
        jerk_vec = np.gradient(_smooth_series(acc_vec, max_win=9), dt, axis=0)
        acc = np.linalg.norm(acc_vec, axis=-1)
        jerk = np.linalg.norm(jerk_vec, axis=-1)

    # Suppress finite-difference boundary artifacts on the first/last 2 frames
    if len(jerk) >= 8:
        taper = np.ones(len(jerk), dtype=np.float64)
        taper[:2] = [0.25, 0.65]
        taper[-2:] = [0.65, 0.25]
        jerk = jerk * taper
        acc = acc * taper

    crisp_ratio = (0.65 * (jerk / max(ref_jerk, 1e-4))) + (0.35 * (acc / max(ref_jerk * 0.28, 1e-4)))
    cc_float = 18.0 + 109.0 * np.tanh(0.455 * crisp_ratio)
    return np.clip(_smooth_series(cc_float, max_win=7), 0.0, 127.0)


def compute_arc_curve(norm_xyz: np.ndarray, min_chord: float = 0.10) -> np.ndarray:
    """Compute signed path curvature curve mapped to CC74_ARC [0..127] (64 = straight line).

    Measures signed perpendicular deviation from the straight chord connecting stroke
    onset to stroke offset:
      - 64  : Pure straight trajectory (zero perpendicular bow)
      - >64 : Convex / upward-or-outward arched trajectory (e.g. rainbow arc, symmetrical GO)
      - <64 : Concave / downward-or-inward scooped trajectory (e.g. underhand scoop)
    """
    clean = _smooth_series(interpolate_missing_frames(norm_xyz), max_win=7)
    T = len(clean)
    if T < 3:
        return np.full(T, 64.0, dtype=np.float64)

    # Identify active stroke endpoints (trimming stationary boundary frames if present)
    diffs = np.linalg.norm(np.diff(clean, axis=0), axis=-1)
    peak_step = float(np.max(diffs)) if len(diffs) else 0.0
    if peak_step > 1e-5:
        moving = np.flatnonzero(diffs >= 0.12 * peak_step)
        i0 = int(moving[0]) if len(moving) else 0
        i1 = int(moving[-1] + 1) if len(moving) else T - 1
    else:
        i0, i1 = 0, T - 1

    p0 = clean[i0]
    p1 = clean[i1]
    chord = p1 - p0
    chord_len = float(np.linalg.norm(chord))
    if chord_len < 1e-5:
        return np.full(T, 64.0, dtype=np.float64)

    u_hat = chord / chord_len
    rel = clean - p0[None, :]
    proj = (rel @ u_hat)[:, None] * u_hat[None, :]
    perp = rel - proj
    perp_mag = np.linalg.norm(perp, axis=-1)

    # Positive sign when bowing upward (+Y) or forward-outward (+Z) relative to body frame
    ref_dir = np.array([0.0, 0.82, 0.57], dtype=np.float64)
    ref_orth = ref_dir - np.dot(ref_dir, u_hat) * u_hat
    ref_norm = float(np.linalg.norm(ref_orth))
    if ref_norm > 1e-5:
        ref_orth /= ref_norm
    else:
        ref_orth = np.array([1.0, 0.0, 0.0], dtype=np.float64)

    signed_dev = np.sum(perp * ref_orth[None, :], axis=-1)
    # Preserve full perpendicular amplitude along dominant bow hemisphere
    peak_idx = int(np.argmax(perp_mag))
    hemisphere = 1.0 if signed_dev[peak_idx] >= -1e-6 else -1.0
    signed_ratio = hemisphere * perp_mag / max(chord_len, min_chord)

    # Zero out outside active stroke window so pre/post holds stay neutral (64)
    window_mask = np.zeros(T, dtype=np.float64)
    window_mask[i0 : i1 + 1] = 1.0
    signed_ratio = _smooth_series(signed_ratio * window_mask, max_win=7)

    cc_arc = 64.0 + 63.0 * np.tanh(1.85 * signed_ratio)
    return np.clip(cc_arc, 0.0, 127.0)


def dtw_alignment_path(seq_a: np.ndarray, seq_b: np.ndarray) -> list[tuple[int, int]]:
    """Exact 1D Dynamic Time Warping alignment path between two curves."""
    n, m = len(seq_a), len(seq_b)
    cost = np.full((n + 1, m + 1), np.inf, dtype=np.float64)
    cost[0, 0] = 0.0

    diff2 = (seq_a[:, None] - seq_b[None, :]) ** 2
    for i in range(1, n + 1):
        for j in range(1, m + 1):
            best_prev = min(cost[i - 1, j], cost[i, j - 1], cost[i - 1, j - 1])
            cost[i, j] = diff2[i - 1, j - 1] + best_prev

    path: list[tuple[int, int]] = []
    i, j = n, m
    while i > 0 and j > 0:
        path.append((i - 1, j - 1))
        candidates = [
            (cost[i - 1, j - 1], i - 1, j - 1),
            (cost[i - 1, j], i - 1, j),
            (cost[i, j - 1], i, j - 1),
        ]
        _, i, j = min(candidates, key=lambda x: x[0])
    path.reverse()
    return path


def dba_envelope(
    curves: list[np.ndarray],
    target_length: int = 60,
    n_iter: int = 6,
    allow_negative: bool = False,
) -> np.ndarray:
    """DTW Barycenter Averaging (DBA) across multiple variable-length noisy signer curves.

    Cancels zero-mean single-camera pose jitter across ~20-30 signers while preserving
    sharp consensus acceleration peaks instead of blurring them via naive linear resampling.
    """
    if not curves:
        raise ValueError("curves must be non-empty")

    grid = np.linspace(0.0, 1.0, target_length)
    resampled = [
        np.interp(grid, np.linspace(0.0, 1.0, len(c)), np.asarray(c, dtype=np.float64))
        for c in curves
        if len(c) >= 2
    ]
    if not resampled:
        raise ValueError("At least one curve must have length >= 2")

    barycenter = np.median(np.stack(resampled, axis=0), axis=0)

    for _ in range(n_iter):
        assoc_sum = np.zeros(target_length, dtype=np.float64)
        assoc_cnt = np.zeros(target_length, dtype=np.float64)
        for seq in curves:
            arr = np.asarray(seq, dtype=np.float64)
            if len(arr) < 2:
                continue
            for b_idx, s_idx in dtw_alignment_path(barycenter, arr):
                assoc_sum[b_idx] += arr[s_idx]
                assoc_cnt[b_idx] += 1.0
        mask = assoc_cnt > 0
        barycenter[mask] = assoc_sum[mask] / assoc_cnt[mask]

    if target_length >= 7:
        barycenter = savgol_filter(barycenter, window_length=7, polyorder=3, mode="interp")
    return barycenter if allow_negative else np.clip(barycenter, 0.0, None)


def simplify_curve_rdp(t: np.ndarray, y: np.ndarray, epsilon: float = 3.0) -> list[int]:
    """Ramer-Douglas-Peucker 1D polyline simplification returning kept index positions."""
    if len(t) <= 2:
        return list(range(len(t)))

    x0, y0 = float(t[0]), float(y[0])
    x1, y1 = float(t[-1]), float(y[-1])
    dx, dy = x1 - x0, y1 - y0
    denom = float(np.hypot(dx, dy))

    if denom < 1e-9:
        dists = np.hypot(t - x0, y - y0)
    else:
        dists = np.abs(dy * t - dx * y + x1 * y0 - y1 * x0) / denom

    idx = int(np.argmax(dists))
    if float(dists[idx]) > epsilon:
        left = simplify_curve_rdp(t[: idx + 1], y[: idx + 1], epsilon)
        right = simplify_curve_rdp(t[idx:], y[idx:], epsilon)
        return left[:-1] + [idx + r for r in right]
    return [0, len(t) - 1]


def _sparsify_to_cc(
    consensus_cc: np.ndarray,
    tick_on: int,
    duration_ticks: int,
    cc_number: int,
    rdp_epsilon: float,
) -> list[ControlPoint]:
    norm_time = np.linspace(0.0, 100.0, len(consensus_cc))
    kept_indices = simplify_curve_rdp(norm_time, consensus_cc, epsilon=rdp_epsilon)
    controls: list[ControlPoint] = []
    for k in kept_indices:
        tick = tick_on + int(round(duration_ticks * k / max(len(consensus_cc) - 1, 1)))
        val = int(np.clip(round(float(consensus_cc[k])), 0, 127))
        controls.append(ControlPoint(tick=tick, cc_number=cc_number, value=val))
    return controls


def extract_expressive_profile(
    speed_curves: list[np.ndarray],
    tick_on: int = 0,
    duration_ticks: int = 480,
    ref_median_speed: float = 2.2,
    cc_number: int = CC11_SPEED_ENV,
    rdp_epsilon: float = 4.0,
) -> tuple[int, int, int, list[ControlPoint], np.ndarray]:
    """Compile multi-signer speed curves into MIDI Velocity, Attack%, Hold%, and sparse CC points.

    Returns:
        (velocity_0_127, attack_pct, hold_pct, sparse_control_points, consensus_curve)
    """
    consensus = dba_envelope(speed_curves, target_length=60, n_iter=6)
    peak_speed = float(np.max(consensus))

    ratio = peak_speed / max(ref_median_speed, 1e-4)
    velocity = int(np.clip(round(64.0 * np.log2(1.0 + ratio)), 1, 127))

    peak_idx = int(np.argmax(consensus))
    attack_pct = int(np.clip(round(100.0 * peak_idx / max(len(consensus) - 1, 1)), 5, 90))

    tail = consensus[peak_idx:]
    hold_frames = int(np.sum(tail <= 0.20 * max(peak_speed, 1e-4)))
    hold_pct = int(np.clip(round(100.0 * hold_frames / len(consensus)), 0, 100 - attack_pct))

    norm_cc = (127.0 * consensus / max(peak_speed, 1e-6)) if peak_speed > 1e-6 else np.zeros_like(consensus)
    controls = _sparsify_to_cc(norm_cc, tick_on, duration_ticks, cc_number, rdp_epsilon)
    return velocity, attack_pct, hold_pct, controls, consensus


def extract_tension_profile(
    trajectories_or_speeds: list[np.ndarray],
    tick_on: int = 0,
    duration_ticks: int = 480,
    fps: float = 30.0,
    ref_jerk: float = 24.0,
    rdp_epsilon: float = 5.5,
) -> tuple[int, list[ControlPoint], np.ndarray]:
    """Extract multi-signer DBA consensus muscular tension into CC71_TENSION (0..127).

    First aligns and averages 1st-order speed curves via DBA (cancelling single-camera
    landmark jitter before higher-order differentiation), then evaluates normalized
    acceleration/jerk crispness on the denoised consensus speed envelope.
    """
    speed_list = [
        np.asarray(seq, dtype=np.float64) if np.asarray(seq).ndim == 1 else compute_speed_curve(seq, fps=fps)
        for seq in trajectories_or_speeds
    ]
    avg_len = int(np.clip(round(float(np.median([len(s) for s in speed_list]))), 24, 90))
    speed_cons = dba_envelope(speed_list, target_length=avg_len, n_iter=6)
    consensus_cc = np.clip(compute_tension_curve(speed_cons, fps=fps, ref_jerk=ref_jerk), 0.0, 127.0)
    peak_tension = int(np.clip(round(float(np.max(consensus_cc))), 0, 127))
    controls = _sparsify_to_cc(consensus_cc, tick_on, duration_ticks, CC71_TENSION, rdp_epsilon)
    return peak_tension, controls, consensus_cc


def extract_arc_profile(
    trajectories_xyz: list[np.ndarray],
    tick_on: int = 0,
    duration_ticks: int = 480,
    rdp_epsilon: float = 5.5,
) -> tuple[int, list[ControlPoint], np.ndarray]:
    """Extract multi-signer DBA consensus path curvature into CC74_ARC (64 = straight)."""
    per_signer = [compute_arc_curve(traj) for traj in trajectories_xyz]
    # Center around 0 during DBA so concave (<64) and convex (>64) stay symmetric
    centered = [c - 64.0 for c in per_signer]
    consensus_cc = np.clip(64.0 + dba_envelope(centered, target_length=60, n_iter=5, allow_negative=True), 0.0, 127.0)
    idx_apex = int(np.argmax(np.abs(consensus_cc - 64.0)))
    apex_arc = int(np.clip(round(float(consensus_cc[idx_apex])), 0, 127))
    controls = _sparsify_to_cc(consensus_cc, tick_on, duration_ticks, CC74_ARC, rdp_epsilon)
    return apex_arc, controls, consensus_cc


def extract_full_kinematics_profile(
    trajectories_xyz: list[np.ndarray],
    tick_on: int = 0,
    duration_ticks: int = 480,
    fps: float = 30.0,
    ref_median_speed: float = 2.2,
    rdp_epsilon: float = 5.0,
) -> dict[str, Any]:
    """Extract complete CH2 expressive kinematics (Velocity, Attack%, Hold%, CC11, CC71, CC74)."""
    speed_curves = [compute_speed_curve(t, fps=fps) for t in trajectories_xyz]
    vel, atk_pct, hold_pct, cc11_pts, speed_cons = extract_expressive_profile(
        speed_curves,
        tick_on=tick_on,
        duration_ticks=duration_ticks,
        ref_median_speed=ref_median_speed,
        rdp_epsilon=rdp_epsilon,
    )
    peak_tension, cc71_pts, tension_cons = extract_tension_profile(
        trajectories_xyz,
        tick_on=tick_on,
        duration_ticks=duration_ticks,
        fps=fps,
        rdp_epsilon=rdp_epsilon + 1.0,
    )
    apex_arc, cc74_pts, arc_cons = extract_arc_profile(
        trajectories_xyz,
        tick_on=tick_on,
        duration_ticks=duration_ticks,
        rdp_epsilon=rdp_epsilon + 1.0,
    )
    all_controls = sorted(cc11_pts + cc71_pts + cc74_pts, key=lambda c: (c.tick, c.cc_number))
    return {
        "velocity": vel,
        "attack_pct": atk_pct,
        "hold_pct": hold_pct,
        "peak_tension_cc71": peak_tension,
        "apex_arc_cc74": apex_arc,
        "controls": all_controls,
        "speed_consensus": speed_cons,
        "tension_consensus": tension_cons,
        "arc_consensus": arc_cons,
    }
