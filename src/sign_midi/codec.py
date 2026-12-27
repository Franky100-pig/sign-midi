"""Binary (.smid) wire encoder and decoder using MIDI Variable-Length Quantities."""

from __future__ import annotations

import struct
import zlib

from .schema import (
    ControlPoint,
    ID_TO_LANGUAGE,
    LANGUAGE_TO_ID,
    LexiconEntry,
    SignNote,
    SignScore,
)

MAGIC = b"SMID"
FORMAT_VERSION = 1


def encode_vlq(value: int) -> bytes:
    """Encode non-negative integer using MIDI 7-bit Variable-Length Quantity."""
    if value < 0:
        raise ValueError(f"VLQ requires non-negative integer, got {value}")
    chunks = [value & 0x7F]
    value >>= 7
    while value > 0:
        chunks.append((value & 0x7F) | 0x80)
        value >>= 7
    chunks.reverse()
    return bytes(chunks)


def decode_vlq(buf: bytes | memoryview, offset: int = 0) -> tuple[int, int]:
    """Decode MIDI 7-bit VLQ starting at offset; returns (value, next_offset)."""
    value = 0
    idx = offset
    n = len(buf)
    while True:
        if idx >= n:
            raise ValueError("Truncated VLQ stream")
        b = buf[idx]
        idx += 1
        value = (value << 7) | (b & 0x7F)
        if (b & 0x80) == 0:
            break
    return value, idx


def _encode_str(text: str) -> bytes:
    raw = text.encode("utf-8")
    return encode_vlq(len(raw)) + raw


def _decode_str(buf: bytes | memoryview, offset: int) -> tuple[str, int]:
    length, offset = decode_vlq(buf, offset)
    end = offset + length
    if end > len(buf):
        raise ValueError("Truncated UTF-8 string in .smid payload")
    return bytes(buf[offset:end]).decode("utf-8"), end


def encode_smid(score: SignScore, compress: bool = False) -> bytes:
    """Serialize a SignScore into compact .smid binary wire format."""
    if score.language not in LANGUAGE_TO_ID:
        raise ValueError(f"Unsupported language code: {score.language}")

    payload = bytearray()

    # 1. Embedded lexicon table
    for entry in score.lexicon:
        payload.extend(struct.pack(">H", entry.lex_id))
        payload.extend(_encode_str(entry.asl_lex_code))
        payload.extend(_encode_str(entry.gloss))

    # 2. Sorted Note Stream (delta-tick VLQ + bit-packed phonological fields)
    sorted_notes = sorted(score.notes, key=lambda n: (n.tick_on, n.channel))
    payload.extend(encode_vlq(len(sorted_notes)))
    prev_tick = 0
    for note in sorted_notes:
        delta_tick = note.tick_on - prev_tick
        prev_tick = note.tick_on
        payload.extend(encode_vlq(delta_tick))
        payload.extend(encode_vlq(note.duration))

        ch_and_type = ((note.channel & 0x01) << 7) | (note.sign_type & 0x7F)
        fingers_and_flexion = ((note.selected_fingers & 0x1F) << 3) | (note.flexion & 0x07)
        location_byte = ((note.major_location & 0x07) << 5) | (note.minor_location & 0x1F)

        payload.extend(
            struct.pack(
                ">BHBBBBBB",
                ch_and_type,
                note.lex_id & 0xFFFF,
                fingers_and_flexion,
                location_byte,
                note.movement_type & 0xFF,
                note.velocity & 0x7F,
                note.attack_pct & 0xFF,
                note.hold_pct & 0xFF,
            )
        )

    # 3. Sorted ControlPoint Stream
    sorted_controls = sorted(score.controls, key=lambda c: (c.tick, c.cc_number))
    payload.extend(encode_vlq(len(sorted_controls)))
    prev_cc_tick = 0
    for ctrl in sorted_controls:
        delta_tick = ctrl.tick - prev_cc_tick
        prev_cc_tick = ctrl.tick
        payload.extend(encode_vlq(delta_tick))
        payload.extend(struct.pack(">BB", ctrl.cc_number & 0x7F, ctrl.value & 0x7F))

    payload_bytes = bytes(payload)
    use_zlib = False
    if compress:
        compressed = zlib.compress(payload_bytes, level=9)
        if len(compressed) < len(payload_bytes):
            payload_bytes = compressed
            use_zlib = True

    lang_bits = (LANGUAGE_TO_ID[score.language] & 0x07) << 1
    flags = lang_bits | (0x01 if use_zlib else 0x00)
    header = struct.pack(">4sBBHH", MAGIC, FORMAT_VERSION, flags, score.ppqn, len(score.lexicon))
    return header + payload_bytes


def decode_smid(data: bytes) -> SignScore:
    """Deserialize a .smid binary packet back into a SignScore."""
    if len(data) < 10:
        raise ValueError("Data too short to be a valid .smid file")
    magic, version, flags, ppqn, n_lex = struct.unpack(">4sBBHH", data[:10])
    if magic != MAGIC:
        raise ValueError(f"Invalid magic header: {magic!r}")
    if version != FORMAT_VERSION:
        raise ValueError(f"Unsupported .smid version: {version}")

    is_compressed = bool(flags & 0x01)
    lang_id = (flags >> 1) & 0x07
    language = ID_TO_LANGUAGE.get(lang_id, "ASL")

    raw_payload = zlib.decompress(data[10:]) if is_compressed else data[10:]
    view = memoryview(raw_payload)
    offset = 0

    # 1. Lexicon
    lexicon: list[LexiconEntry] = []
    for _ in range(n_lex):
        (lex_id,) = struct.unpack_from(">H", view, offset)
        offset += 2
        asl_lex_code, offset = _decode_str(view, offset)
        gloss, offset = _decode_str(view, offset)
        lexicon.append(LexiconEntry(lex_id=lex_id, asl_lex_code=asl_lex_code, gloss=gloss))

    # 2. Notes
    n_notes, offset = decode_vlq(view, offset)
    notes: list[SignNote] = []
    curr_tick = 0
    for _ in range(n_notes):
        delta_tick, offset = decode_vlq(view, offset)
        curr_tick += delta_tick
        duration, offset = decode_vlq(view, offset)
        (
            ch_and_type,
            lex_id,
            fingers_and_flexion,
            location_byte,
            movement_type,
            velocity,
            attack_pct,
            hold_pct,
        ) = struct.unpack_from(">BHBBBBBB", view, offset)
        offset += 9

        notes.append(
            SignNote(
                tick_on=curr_tick,
                duration=duration,
                channel=(ch_and_type >> 7) & 0x01,
                sign_type=ch_and_type & 0x7F,
                lex_id=lex_id,
                selected_fingers=(fingers_and_flexion >> 3) & 0x1F,
                flexion=fingers_and_flexion & 0x07,
                major_location=(location_byte >> 5) & 0x07,
                minor_location=location_byte & 0x1F,
                movement_type=movement_type,
                velocity=velocity,
                attack_pct=attack_pct,
                hold_pct=hold_pct,
            )
        )

    # 3. Controls
    n_controls, offset = decode_vlq(view, offset)
    controls: list[ControlPoint] = []
    curr_cc_tick = 0
    for _ in range(n_controls):
        delta_tick, offset = decode_vlq(view, offset)
        curr_cc_tick += delta_tick
        cc_number, value = struct.unpack_from(">BB", view, offset)
        offset += 2
        controls.append(ControlPoint(tick=curr_cc_tick, cc_number=cc_number, value=value))

    return SignScore(
        format_version=version,
        language=language,
        ppqn=ppqn,
        lexicon=lexicon,
        notes=notes,
        controls=controls,
    )
