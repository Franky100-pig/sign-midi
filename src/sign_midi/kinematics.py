"""Anti-noise kinematics normalization and DTW Barycenter Averaging (DBA) for SignMIDI."""

from __future__ import annotations

import numpy as np
from scipy.signal import savgol_filter

from .schema import CC11_SPEED_ENV, ControlPoint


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


def compute_speed_curve(norm_xyz: np.ndarray, fps: float = 30.0) -> np.ndarray:
    """Compute smoothed scalar speed v(t) (in shoulder-widths / sec) from normalized 3D path."""
    clean = interpolate_missing_frames(norm_xyz)
    T = len(clean)
    if T < 4:
        vel = np.gradient(clean, 1.0 / fps, axis=0)
        return np.linalg.norm(vel, axis=-1)

    win = min(7, T if T % 2 == 1 else T - 1)
    if win >= 5:
        smoothed = savgol_filter(clean, window_length=win, polyorder=3, axis=0, mode="interp")
    else:
        smoothed = clean
    vel = np.gradient(smoothed, 1.0 / fps, axis=0)
    return np.linalg.norm(vel, axis=-1)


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
) -> np.ndarray:
    """DTW Barycenter Averaging (DBA) across multiple variable-length noisy signer curves.

    Cancels zero-mean single-camera pose jitter across ~20-30 signers while preserving
    sharp consensus acceleration peaks instead of blurring them via naive linear resampling.
    """
    if not curves:
        raise ValueError("curves must be non-empty")

    # Resample each curve initially onto [0, 1] to seed medoid/mean initialization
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
    return np.clip(barycenter, 0.0, None)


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

    # Map peak speed (shoulder-widths/sec) into MIDI Velocity [1..127] around 64 = ref_median_speed
    ratio = peak_speed / max(ref_median_speed, 1e-4)
    velocity = int(np.clip(round(64.0 * np.log2(1.0 + ratio)), 1, 127))

    peak_idx = int(np.argmax(consensus))
    attack_pct = int(np.clip(round(100.0 * peak_idx / max(len(consensus) - 1, 1)), 5, 90))

    # Post-stroke hold: fraction of tail frames below 20% of peak velocity
    tail = consensus[peak_idx:]
    hold_frames = int(np.sum(tail <= 0.20 * max(peak_speed, 1e-4)))
    hold_pct = int(np.clip(round(100.0 * hold_frames / len(consensus)), 0, 100 - attack_pct))

    # Normalize consensus envelope into [0..127] and sparsify via Ramer-Douglas-Peucker
    norm_cc = (127.0 * consensus / max(peak_speed, 1e-6)) if peak_speed > 1e-6 else np.zeros_like(consensus)
    norm_time = np.linspace(0.0, 100.0, len(consensus))
    kept_indices = simplify_curve_rdp(norm_time, norm_cc, epsilon=rdp_epsilon)

    controls: list[ControlPoint] = []
    for k in kept_indices:
        tick = tick_on + int(round(duration_ticks * k / (len(consensus) - 1)))
        val = int(np.clip(round(norm_cc[k]), 0, 127))
        controls.append(ControlPoint(tick=tick, cc_number=cc_number, value=val))

    return velocity, attack_pct, hold_pct, controls, consensus
