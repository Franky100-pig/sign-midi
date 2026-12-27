"""SignMIDI: Symbolic + Expressive Compression for Sign Language."""

from .schema import (
    CC11_SPEED_ENV,
    CC20_BROW_RAISE,
    CC21_BROW_FURROW,
    CC22_HEAD_YAW,
    CC23_MOUTH_OPEN,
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
)
from .codec import decode_smid, encode_smid, decode_vlq, encode_vlq
from .kinematics import (
    dba_envelope,
    extract_expressive_profile,
    interpolate_missing_frames,
    normalize_body_landmarks,
)

__all__ = [
    "CC11_SPEED_ENV",
    "CC20_BROW_RAISE",
    "CC21_BROW_FURROW",
    "CC22_HEAD_YAW",
    "CC23_MOUTH_OPEN",
    "CC71_TENSION",
    "CC74_ARC",
    "ControlPoint",
    "Flexion",
    "LexiconEntry",
    "MajorLocation",
    "MovementType",
    "SignNote",
    "SignScore",
    "SignType",
    "decode_smid",
    "encode_smid",
    "decode_vlq",
    "encode_vlq",
    "dba_envelope",
    "extract_expressive_profile",
    "interpolate_missing_frames",
    "normalize_body_landmarks",
]
