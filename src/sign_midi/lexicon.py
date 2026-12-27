"""Loaders and joiners for ASL-LEX 2.0 phonological tables and ASL Citizen video splits."""

from __future__ import annotations

import csv
from dataclasses import dataclass
from pathlib import Path

from .schema import (
    Flexion,
    MajorLocation,
    MovementType,
    SignType,
    parse_flexion,
    parse_major_location,
    parse_movement_type,
    parse_selected_fingers,
    parse_sign_type,
)


@dataclass(frozen=True)
class PhonologicalRecord:
    asl_lex_code: str
    entry_id: str
    sign_type: SignType
    selected_fingers: int
    flexion: Flexion
    major_location: MajorLocation
    movement_type: MovementType
    frequency: float = 0.0


@dataclass(frozen=True)
class CitizenVideoSample:
    participant_id: str
    video_file: str
    gloss: str
    asl_lex_code: str


def _pick_col(row: dict[str, str], candidates: list[str], default: str = "") -> str:
    lower_map = {k.strip().lower(): v for k, v in row.items() if k is not None}
    for c in candidates:
        if c.lower() in lower_map:
            return (lower_map[c.lower()] or "").strip()
    return default


def load_asl_lex_csv(csv_path: str | Path) -> dict[str, PhonologicalRecord]:
    """Load ASL-LEX 1.0 / 2.0 CSV export keyed by canonical ASL-LEX Code (and EntryID fallback)."""
    records: dict[str, PhonologicalRecord] = {}
    with open(csv_path, "r", encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        for row in reader:
            entry_id = _pick_col(row, ["EntryID", "Entry ID", "Gloss"])
            code = _pick_col(row, ["Code", "ASL-LEX Code", "SignCode", "EntryID"], default=entry_id)
            if not code:
                continue

            freq_str = _pick_col(row, ["ASL-LEX 2.0 Frequency", "Frequency", "SignFrequency(M)"], "0")
            try:
                freq = float(freq_str)
            except ValueError:
                freq = 0.0

            rec = PhonologicalRecord(
                asl_lex_code=code,
                entry_id=entry_id or code,
                sign_type=parse_sign_type(_pick_col(row, ["SignType.2.0", "SignType", "Sign Type"])),
                selected_fingers=parse_selected_fingers(
                    _pick_col(row, ["SelectedFingers.2.0", "SelectedFingers", "Selected Fingers"])
                ),
                flexion=parse_flexion(_pick_col(row, ["Flexion.2.0", "Flexion"])),
                major_location=parse_major_location(
                    _pick_col(row, ["MajorLocation.2.0", "MajorLocation", "Major Location"])
                ),
                movement_type=parse_movement_type(_pick_col(row, ["Movement.2.0", "Movement"])),
                frequency=freq,
            )
            records[code] = rec
            if entry_id and entry_id not in records:
                records[entry_id] = rec
    return records


def load_asl_citizen_split(csv_path: str | Path) -> list[CitizenVideoSample]:
    """Load Microsoft ASL Citizen split CSV (Participant ID, Video file, Gloss, ASL-LEX Code)."""
    samples: list[CitizenVideoSample] = []
    with open(csv_path, "r", encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        for row in reader:
            code = _pick_col(row, ["ASL-LEX Code", "ASL_LEX_Code", "Code"])
            video_file = _pick_col(row, ["Video file", "Video_file", "filename"])
            if not code or not video_file:
                continue
            samples.append(
                CitizenVideoSample(
                    participant_id=_pick_col(row, ["Participant ID", "Participant_ID", "signer"]),
                    video_file=video_file,
                    gloss=_pick_col(row, ["Gloss", "gloss"]),
                    asl_lex_code=code,
                )
            )
    return samples


def build_top_k_joined_subset(
    lex_records: dict[str, PhonologicalRecord],
    citizen_samples: list[CitizenVideoSample],
    top_k: int = 50,
    min_videos_per_sign: int = 15,
) -> dict[str, tuple[PhonologicalRecord, list[CitizenVideoSample]]]:
    """Join ASL Citizen video clips with ASL-LEX phonology and select Top-K frequent signs."""
    grouped: dict[str, list[CitizenVideoSample]] = {}
    for s in citizen_samples:
        if s.asl_lex_code in lex_records:
            grouped.setdefault(s.asl_lex_code, []).append(s)

    eligible = [
        (code, lex_records[code], vids)
        for code, vids in grouped.items()
        if len(vids) >= min_videos_per_sign
    ]
    eligible.sort(key=lambda item: (item[1].frequency, len(item[2])), reverse=True)

    return {code: (rec, vids) for code, rec, vids in eligible[:top_k]}
