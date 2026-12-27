#!/usr/bin/env python3
"""Sample a small number of files from the remote ASL_Citizen.zip via HTTP Range.

The full archive is ~42.8 GB, but the server supports Range requests, so we can
read the ZIP central directory and pull only the split CSVs plus a handful of MP4s.

LOCAL USE ONLY: the ASL Citizen license forbids redistributing the data or its
derivatives. Never commit downloaded videos or extracted landmarks to GitHub.

Usage:
    python3 scripts/sample_asl_citizen.py --splits-only
    python3 scripts/sample_asl_citizen.py --count 20 --seed 42
"""

from __future__ import annotations

import argparse
import csv
import io
import json
import os
import random
import struct
import urllib.request
import zlib
from pathlib import Path

DEFAULT_URL = (
    "https://download.microsoft.com/download/b/8/8/"
    "b88c0bae-e6c1-43e1-8726-98cf5af36ca4/ASL_Citizen.zip"
)


class RemoteZip:
    def __init__(self, url: str, timeout: int = 60):
        self.url = url
        self.timeout = timeout
        head = urllib.request.urlopen(
            urllib.request.Request(url, method="HEAD"), timeout=timeout
        )
        self.size = int(head.headers["Content-Length"])
        head.close()
        self.entries = self._read_central_directory()

    def fetch(self, start: int, length: int) -> bytes:
        if length <= 0:
            return b""
        end = min(start + length - 1, self.size - 1)
        req = urllib.request.Request(
            self.url, headers={"Range": f"bytes={start}-{end}"}
        )
        with urllib.request.urlopen(req, timeout=self.timeout) as resp:
            data = resp.read()
        if len(data) != end - start + 1:
            raise IOError(f"Short range read: got {len(data)}, expected {end - start + 1}")
        return data

    def _read_central_directory(self) -> dict[str, dict]:
        tail = self.fetch(self.size - 66 * 1024, 66 * 1024)
        eocd = tail.rfind(b"PK\x05\x06")
        if eocd < 0:
            raise ValueError("End of central directory not found")
        _, _, _, total, cd_size, cd_offset, _ = struct.unpack_from("<HHHHIIH", tail, eocd)
        base = self.size - 66 * 1024
        if cd_size == 0xFFFFFFFF or cd_offset == 0xFFFFFFFF or total == 0xFFFF:
            loc = tail.rfind(b"PK\x06\x07", 0, eocd)
            if loc < 0:
                raise ValueError("ZIP64 locator not found")
            (_, z64_offset, _) = struct.unpack_from("<IQI", tail, loc + 4)
            z64 = self.fetch(z64_offset, 56)
            if z64[:4] != b"PK\x06\x06":
                raise ValueError("ZIP64 EOCD not found")
            total = struct.unpack_from("<Q", z64, 32)[0]
            cd_size = struct.unpack_from("<Q", z64, 40)[0]
            cd_offset = struct.unpack_from("<Q", z64, 48)[0]

        cd = self.fetch(cd_offset, cd_size)
        entries: dict[str, dict] = {}
        pos = 0
        for _ in range(total):
            if cd[pos : pos + 4] != b"PK\x01\x02":
                raise ValueError(f"Bad central directory signature at {pos}")
            (
                _, _, _, flags, method, _, _, crc,
                comp_size, uncomp_size, fn_len, extra_len, cmt_len,
                _, _, _, local_offset,
            ) = struct.unpack_from("<4sHHHHHHIIIHHHHHII", cd, pos)
            name = cd[pos + 46 : pos + 46 + fn_len].decode("utf-8", "replace")
            extra = cd[pos + 46 + fn_len : pos + 46 + fn_len + extra_len]
            if comp_size == 0xFFFFFFFF or local_offset == 0xFFFFFFFF:
                ep = 0
                while ep + 4 <= len(extra):
                    hid, hlen = struct.unpack_from("<HH", extra, ep)
                    ep += 4
                    if hid == 0x0001:
                        fp = ep
                        if uncomp_size == 0xFFFFFFFF:
                            uncomp_size = struct.unpack_from("<Q", extra, fp)[0]
                            fp += 8
                        if comp_size == 0xFFFFFFFF:
                            comp_size = struct.unpack_from("<Q", extra, fp)[0]
                            fp += 8
                        if local_offset == 0xFFFFFFFF:
                            local_offset = struct.unpack_from("<Q", extra, fp)[0]
                        break
                    ep += hlen
            entries[name] = {
                "method": method,
                "comp_size": comp_size,
                "uncomp_size": uncomp_size,
                "local_offset": local_offset,
                "crc": crc,
            }
            pos += 46 + fn_len + extra_len + cmt_len
        return entries

    def read(self, name: str) -> bytes:
        ent = self.entries[name]
        loc = self.fetch(ent["local_offset"], 30)
        if loc[:4] != b"PK\x03\x04":
            raise ValueError(f"Bad local header for {name}")
        fn_len, extra_len = struct.unpack_from("<HH", loc, 26)
        data_start = ent["local_offset"] + 30 + fn_len + extra_len
        raw = self.fetch(data_start, ent["comp_size"])
        if ent["method"] == 0:
            return raw
        if ent["method"] == 8:
            return _inflate(raw, ent["uncomp_size"])
        raise ValueError(f"Unsupported compression method {ent['method']}")

    def extract(self, name: str, dest: Path) -> Path:
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(self.read(name))
        return dest


def _inflate(raw: bytes, expected: int) -> bytes:
    d = zlib.decompressobj(-15)
    out = d.decompress(raw, expected)
    d.flush()
    return out


def pick_rows(splits_dir: Path, count: int, seed: int, gloss: str | None) -> list[dict]:
    rows: list[dict] = []
    for split in ("train.csv", "val.csv", "test.csv"):
        path = splits_dir / split
        if not path.exists():
            continue
        with path.open(newline="", encoding="utf-8-sig", errors="replace") as f:
            for row in csv.DictReader(f):
                if gloss and gloss.lower() not in row.get("Gloss", "").lower():
                    continue
                row["_split"] = split
                rows.append(row)
    if gloss:
        pass
    rng = random.Random(seed)
    if len(rows) > count:
        rows = rng.sample(rows, count)
    return rows


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default=DEFAULT_URL)
    ap.add_argument("--out", default="./data/asl_citizen")
    ap.add_argument("--count", type=int, default=20)
    ap.add_argument("--seed", type=int, default=42)
    ap.add_argument("--gloss", default=None, help="Optional gloss substring filter")
    ap.add_argument("--splits-only", action="store_true")
    args = ap.parse_args()

    out = Path(args.out)
    rz = RemoteZip(args.url)
    print(f"Remote archive: {rz.size / 2**30:.2f} GiB, {len(rz.entries)} entries")

    splits = [n for n in rz.entries if n.endswith(".csv") and "splits/" in n]
    print(f"Split CSVs: {splits}")
    for name in splits:
        dest = out / "splits" / Path(name).name
        rz.extract(name, dest)
        print(f"  extracted {dest} ({dest.stat().st_size:,} B)")

    if args.splits_only:
        return

    rows = pick_rows(out / "splits", args.count, args.seed, args.gloss)
    names = set(rz.entries)
    manifest = []
    for row in rows:
        rel = row["Video file"].replace("\\", "/")
        candidates = [n for n in (rel, rel.lstrip("/")) if n in names]
        if not candidates:
            candidates = [n for n in names if n.endswith("/" + Path(rel).name)]
        if not candidates:
            print(f"  SKIP (not in zip): {rel}")
            continue
        name = candidates[0]
        dest = out / "samples" / Path(name).name
        rz.extract(name, dest)
        entry = dict(row)
        entry["local_path"] = str(dest)
        entry["zip_entry"] = name
        entry["bytes"] = dest.stat().st_size
        manifest.append(entry)
        print(f"  extracted {dest.name} ({dest.stat().st_size:,} B) | {row.get('Gloss')} | {row.get('ASL-LEX Code')}")

    manifest_path = out / "samples_manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"Done: {len(manifest)} videos -> {manifest_path}")


if __name__ == "__main__":
    main()
