"""Core data structures and ASL-LEX 2.0 phonological mappings for SignMIDI."""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from enum import IntEnum
import json
from typing import Any

# MIDI-inspired Control Change (CC) numbers
CC11_SPEED_ENV = 11     # Instantaneous normalized speed envelope (0..127)
CC71_TENSION = 71       # Muscular crispness / jerk index (0..127)
CC74_ARC = 74           # Path curvature (64 = straight, <64 concave, >64 convex)
CC20_BROW_RAISE = 20    # Polar yes/no question marker (64 = neutral, >85 raised)
CC21_BROW_FURROW = 21   # Wh-question marker (64 = neutral, >85 furrowed)
CC22_HEAD_YAW = 22      # Head turn / negation shake (64 = center)
CC23_MOUTH_OPEN = 23    # Mouthing aperture (0..127)

LANGUAGE_TO_ID = {"ASL": 0, "CSL": 1, "BSL": 2}
ID_TO_LANGUAGE = {v: k for k, v in LANGUAGE_TO_ID.items()}


class SignType(IntEnum):
    ONE_HANDED = 0
    SYMMETRICAL_ALTERNATING = 1
    SYMMETRICAL_SIMULTANEOUS = 2
    ASYMMETRICAL_SAME_HANDSHAPE = 3
    ASYMMETRICAL_DIFF_HANDSHAPE = 4


class Flexion(IntEnum):
    FULLY_OPEN = 0
    BENT = 1
    FLAT = 2
    CURVED = 3
    CLOSED = 4
    CROSSED = 5
    STACKED = 6
    OTHER = 7


class MajorLocation(IntEnum):
    HEAD = 0
    TRUNK = 1
    ARM = 2
    HAND = 3
    NEUTRAL_SPACE = 4
    OTHER = 5


class MovementType(IntEnum):
    NONE = 0
    STRAIGHT = 1
    CURVED = 2
    CIRCLE = 3
    BACK_AND_FORTH = 4
    ZIGZAG = 5
    INTERNAL = 6
    OTHER = 7


# Finger selection bitmask flags (5 bits: 0..31)
FINGER_THUMB = 1 << 0
FINGER_INDEX = 1 << 1
FINGER_MIDDLE = 1 << 2
FINGER_RING = 1 << 3
FINGER_PINKY = 1 << 4


def parse_selected_fingers(raw: str) -> int:
    """Convert ASL-LEX SelectedFingers string (e.g. 'imrp', 'i', 't') into 5-bit mask."""
    s = (raw or "").strip().lower()
    if not s or s in {"na", "none"}:
        return 0
    mask = 0
    if "t" in s or "thumb" in s:
        mask |= FINGER_THUMB
    if "i" in s or "index" in s:
        mask |= FINGER_INDEX
    if "m" in s or "mid" in s:
        mask |= FINGER_MIDDLE
    if "r" in s or "ring" in s:
        mask |= FINGER_RING
    if "p" in s or "pink" in s:
        mask |= FINGER_PINKY
    return mask


def parse_sign_type(raw: str) -> SignType:
    s = (raw or "").strip().lower()
    if "one" in s:
        return SignType.ONE_HANDED
    if "alternat" in s:
        return SignType.SYMMETRICAL_ALTERNATING
    if "symmetr" in s:
        return SignType.SYMMETRICAL_SIMULTANEOUS
    if "same" in s:
        return SignType.ASYMMETRICAL_SAME_HANDSHAPE
    if "diff" in s or "asym" in s:
        return SignType.ASYMMETRICAL_DIFF_HANDSHAPE
    return SignType.ONE_HANDED


def parse_flexion(raw: str) -> Flexion:
    s = (raw or "").strip().lower()
    mapping = {
        "fully open": Flexion.FULLY_OPEN,
        "fullyopen": Flexion.FULLY_OPEN,
        "open": Flexion.FULLY_OPEN,
        "bent": Flexion.BENT,
        "flat": Flexion.FLAT,
        "curved": Flexion.CURVED,
        "closed": Flexion.CLOSED,
        "crossed": Flexion.CROSSED,
        "stacked": Flexion.STACKED,
    }
    for key, val in mapping.items():
        if key in s:
            return val
    return Flexion.OTHER


def parse_major_location(raw: str) -> MajorLocation:
    s = (raw or "").strip().lower()
    if "head" in s or "face" in s:
        return MajorLocation.HEAD
    if "trunk" in s or "body" in s or "chest" in s:
        return MajorLocation.TRUNK
    if "arm" in s:
        return MajorLocation.ARM
    if "hand" in s or "weak" in s:
        return MajorLocation.HAND
    if "neutral" in s:
        return MajorLocation.NEUTRAL_SPACE
    return MajorLocation.OTHER


def parse_movement_type(raw: str) -> MovementType:
    s = (raw or "").strip().lower()
    if not s or s in {"none", "no movement", "na"}:
        return MovementType.NONE
    if "straight" in s:
        return MovementType.STRAIGHT
    if "curv" in s or "arc" in s:
        return MovementType.CURVED
    if "circ" in s:
        return MovementType.CIRCLE
    if "back" in s:
        return MovementType.BACK_AND_FORTH
    if "zig" in s:
        return MovementType.ZIGZAG
    if "intern" in s or "wrist" in s or "twist" in s:
        return MovementType.INTERNAL
    return MovementType.OTHER


@dataclass(frozen=True)
class LexiconEntry:
    lex_id: int
    asl_lex_code: str
    gloss: str


@dataclass(frozen=True)
class SignNote:
    tick_on: int
    duration: int
    channel: int = 0
    lex_id: int = 0xFFFF
    sign_type: int = int(SignType.ONE_HANDED)
    selected_fingers: int = FINGER_INDEX
    flexion: int = int(Flexion.FULLY_OPEN)
    major_location: int = int(MajorLocation.NEUTRAL_SPACE)
    minor_location: int = 0
    movement_type: int = int(MovementType.STRAIGHT)
    velocity: int = 64
    attack_pct: int = 30
    hold_pct: int = 20

    def __post_init__(self) -> None:
        if self.tick_on < 0 or self.duration <= 0:
            raise ValueError("tick_on must be >= 0 and duration must be > 0")
        if self.channel not in (0, 1):
            raise ValueError("SignNote channel must be 0 (dominant) or 1 (non-dominant)")
        if not (0 <= self.velocity <= 127):
            raise ValueError("velocity must be in [0, 127]")
        if not (0 <= self.attack_pct <= 100 and 0 <= self.hold_pct <= 100):
            raise ValueError("attack_pct and hold_pct must be in [0, 100]")


@dataclass(frozen=True)
class ControlPoint:
    tick: int
    cc_number: int
    value: int

    def __post_init__(self) -> None:
        if self.tick < 0:
            raise ValueError("tick must be >= 0")
        if not (0 <= self.cc_number <= 127 and 0 <= self.value <= 127):
            raise ValueError("cc_number and value must be in [0, 127]")


@dataclass
class SignScore:
    language: str = "ASL"
    ppqn: int = 480
    lexicon: list[LexiconEntry] = field(default_factory=list)
    notes: list[SignNote] = field(default_factory=list)
    controls: list[ControlPoint] = field(default_factory=list)
    format_version: int = 1

    def to_dict(self) -> dict[str, Any]:
        return {
            "format_version": self.format_version,
            "language": self.language,
            "ppqn": self.ppqn,
            "lexicon": [asdict(e) for e in self.lexicon],
            "notes": [asdict(n) for n in sorted(self.notes, key=lambda x: (x.tick_on, x.channel))],
            "controls": [asdict(c) for c in sorted(self.controls, key=lambda x: (x.tick, x.cc_number))],
        }

    def to_json(self, indent: int | None = 2) -> str:
        return json.dumps(self.to_dict(), indent=indent)

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> "SignScore":
        return cls(
            format_version=int(data.get("format_version", 1)),
            language=str(data.get("language", "ASL")),
            ppqn=int(data.get("ppqn", 480)),
            lexicon=[LexiconEntry(**e) for e in data.get("lexicon", [])],
            notes=[SignNote(**n) for n in data.get("notes", [])],
            controls=[ControlPoint(**c) for c in data.get("controls", [])],
        )

    @classmethod
    def from_json(cls, raw: str) -> "SignScore":
        return cls.from_dict(json.loads(raw))
