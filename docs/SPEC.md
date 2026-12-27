# SignMIDI Specification (`v0.1`)

## 1. Design Philosophy
A 2-second 1080p ASL video clip takes ~1.5–4.0 MB. Raw 3D skeletal keypoints (543 landmarks × 3 floats × 60 fps) still require ~78 KB for 2 seconds and suffer from camera-depth jitter and signer-identity leakage.

**SignMIDI (`.smid`)** applies the core principle of Musical Instrument Digital Interface (MIDI):
> **Never transmit the heavy physical waveform; transmit lightweight symbolic events plus expressive performance envelopes, and let a local synthesizer ("Avatar SoundFont") render the physics.**

A typical 2-second isolated ASL sign in binary `.smid` occupies **45–120 bytes** (~15,000× smaller than video, ~700× smaller than raw pose streams), while preserving human acceleration groove and grammatical facial expressions.

---

## 2. Multi-Track Architecture

Every `SignScore` contains global timing metadata (`ppqn`: pulses/ticks per second, default `480`) and four synchronized logical channels:

| Channel | Name | MIDI Equivalent | Role in ASL |
| :--- | :--- | :--- | :--- |
| **CH 0** | `DOMINANT_HAND` | Lead Melody (`Note On/Off` + `Velocity`) | Discrete ASL-LEX phonological sign blocks + peak launch velocity (`0–127`) + phase ratios (`attack`, `hold`, `release`). |
| **CH 1** | `NON_DOMINANT_HAND` | Counterpoint Voice | Controlled either by `SignType` symmetry coupling (`OneHanded`, `Symmetrical`, `AsymmetricalSameShape`) or independent `SignNote` events. |
| **CH 2** | `KINEMATICS_CC` | Expression `CC11` / Modulation `CC1` | Sparse normalized speed profile (`CC11_SPEED`), path curvature/arc (`CC74_ARC`), and wrist tension (`CC71_TENSION`) quantized to `0–127`. |
| **CH 3** | `NON_MANUAL_CC` | Pitch Bend / Aftertouch / Pedal | Grammatical Non-Manual Features (NMF): `CC20_BROW_RAISE` (Y/N question), `CC21_BROW_FURROW` (Wh-question), `CC22_HEAD_YAW` (negation/shake), `CC23_MOUTH_OPEN`. |

---

## 3. Phonological Note Event (`SignNote`)

Aligned directly with **ASL-LEX 2.0** fields:

- `tick_on` (`uint32` via VLQ delta): Start tick.
- `duration` (`uint32` via VLQ): Duration in ticks.
- `lex_id` (`uint16`): Compact dictionary index (0–65535; maps to `ASL-LEX Code`, e.g., `A_03_054` -> `APPLE`). `0xFFFF` denotes an ad-hoc/fingerspelled phonological sign without lexicon lookup.
- `sign_type` (`uint8`, 3 bits):
  - `0`: `ONE_HANDED`
  - `1`: `SYMMETRICAL_ALTERNATING`
  - `2`: `SYMMETRICAL_SIMULTANEOUS`
  - `3`: `ASYMMETRICAL_SAME_HANDSHAPE`
  - `4`: `ASYMMETRICAL_DIFF_HANDSHAPE`
- `selected_fingers` (`uint8`, 5-bit bitmask): Thumb(`1`), Index(`2`), Middle(`4`), Ring(`8`), Pinky(`16`).
- `flexion` (`uint8`, 0–7): `FULLY_OPEN(0)`, `BENT(1)`, `FLAT(2)`, `CURVED(3)`, `CLOSED(4)`, `CROSSED(5)`, `STACKED(6)`, `OTHER(7)`.
- `major_location` (`uint8`, 0–7): `HEAD(0)`, `TRUNK(1)`, `ARM(2)`, `HAND(3)`, `NEUTRAL_SPACE(4)`, `OTHER(5)`.
- `minor_location` (`uint8`, 0–31): Sub-zone on face/body/neutral space.
- `movement_type` (`uint8`, 0–7): `NONE(0)`, `STRAIGHT(1)`, `CURVED(2)`, `CIRCLE(3)`, `BACK_AND_FORTH(4)`, `ZIGZAG(5)`, `INTERNAL_WRIST_FINGER(6)`, `OTHER(7)`.
- `velocity` (`uint8`, `0–127`): Peak normalized wrist/hand speed mapped logarithmically to MIDI `0–127` (`64` = median native ASL speed).
- `attack_pct` (`uint8`, `0–100`): Percentage of `duration` spent accelerating to peak velocity (stroke onset).
- `hold_pct` (`uint8`, `0–100`): Percentage of `duration` held in target posture (post-stroke hold / linguistic lengthening).

---

## 4. Control Change Event (`ControlPoint`)

Instead of 60 frames/sec, denoised kinematics and facial contours are stored as sparse piecewise-Hermite or linear keypoints:

- `tick` (`uint32` via VLQ delta from previous CC event)
- `cc_number` (`uint8`):
  - `11`: `CC11_SPEED_ENV` (`0–127`, instantaneous relative speed envelope)
  - `71`: `CC71_TENSION` (`0–127`, muscular crispness / jerk index)
  - `74`: `CC74_ARC` (`0–127`, `64` = straight line, `<64` = concave, `>64` = convex arc)
  - `20`: `CC20_BROW_RAISE` (`0–127`, `64` = neutral, `>85` = polar question raise)
  - `21`: `CC21_BROW_FURROW` (`0–127`, `64` = neutral, `>85` = wh-question furrow)
  - `22`: `CC22_HEAD_YAW` (`0–127`, `64` = center, `<64` = left, `>64` = right; oscillation = negation headshake)
  - `23`: `CC23_MOUTH_OPEN` (`0–127`, mouthing aperture)
- `value` (`uint8`, `0–127`)

---

## 5. Binary Wire Format (`.smid`)

All multi-byte integers are Big-Endian (matching Standard MIDI Files). Timestamps use **MIDI Variable-Length Quantity (VLQ)** encoding on **delta ticks** (`tick[i] - tick[i-1]`).

### Header (10 bytes fixed)
| Offset | Size | Type | Description |
| :--- | :--- | :--- | :--- |
| `0` | 4 B | ASCII | Magic bytes `"SMID"` |
| `4` | 1 B | `uint8` | Format version (`0x01`) |
| `5` | 1 B | `uint8` | Flags (`bit 0`: `1` = zlib-compressed payload, `0` = raw payload; `bits 1..3`: language ID `0=ASL, 1=CSL, 2=BSL`) |
| `6` | 2 B | `uint16` | `ppqn` (ticks per second, default `480`) |
| `8` | 2 B | `uint16` | Number of lexicon table entries embedded (`N_lex`) |

### Payload (Raw or zlib-compressed)
1. **Embedded Mini-Lexicon Table (`N_lex` entries)**:
   Maps `uint16 lex_id` -> length-prefixed UTF-8 `asl_lex_code` (e.g., `"A_03_054"`) and `gloss` (e.g., `"APPLE"`), so `.smid` files remain self-contained without external database dependencies.
2. **Note Stream (`CH0` & `CH1`)**:
   - `VLQ` count of notes
   - Sorted by `tick_on`. Each note encodes:
     - `VLQ delta_tick_on`
     - `VLQ duration`
     - `uint8 channel_and_signtype` (`bit 7`: channel `0/1`; `bits 0..6`: `sign_type`)
     - `uint16 lex_id`
     - `uint8 fingers_and_flexion` (`bits 3..7`: 5-bit `selected_fingers`; `bits 0..2`: 3-bit `flexion`)
     - `uint8 location_byte` (`bits 5..7`: 3-bit `major_location`; `bits 0..4`: 5-bit `minor_location`)
     - `uint8 movement_type`
     - `uint8 velocity` (`0–127`)
     - `uint8 attack_pct` (`0–100`)
     - `uint8 hold_pct` (`0–100`)
   *(Only **9–11 bytes** per complete phonological sign note!)*
3. **CC Envelope Stream (`CH2` & `CH3`)**:
   - `VLQ` count of CC events
   - Sorted by `tick`. Each CC event encodes:
     - `VLQ delta_tick`
     - `uint8 cc_number`
     - `uint8 value` (`0–127`)
   *(Only **3 bytes** per expressive control point!)*
