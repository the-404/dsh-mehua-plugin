#!/usr/bin/env python3
"""Regenerate test/fixtures/reference-cases.json from the original Python CLI.

Usage:
    python3 test/generate-reference-fixture.py path/to/scripts/meihua.py

The path points at the original meihua-skill checkout this plugin was ported
from. The fixture lets `npm test` verify the JavaScript port without requiring
Python at test time.
"""

import json
import pathlib
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent
OUTPUT = ROOT / "fixtures" / "reference-cases.json"


def cases():
    out = []
    # shang, xia, dong (None = auto), info (None = omitted)
    for shang, xia in [
        (3, 6), (8, 1), (1, 4), (1, 1), (7, 0), (0, 0), (-3, -3),
        (2024, 6), (99991, -12345), (-8, 9), (15, 16), (6, 3),
        (2, 5), (4, 7), (5, 2), (7, 7), (123456, 654321), (-1, -9),
    ]:
        out.append((shang, xia, None, None))
    for shang, xia, dong in [
        (3, 6, 4), (1, 4, 5), (8, 1, 6), (3, 6, 0), (3, 6, 7),
        (3, 6, -1), (-3, -3, 2), (2024, 6, 13), (1, 1, 1), (1, 1, 6),
        (6, 3, 4), (0, 0, 0), (7, 2, -13),
    ]:
        out.append((shang, xia, dong, None))
    out.extend([
        (3, 6, None, "近期事业走向"),
        (1, 1, None, "test"),
        (78, 99, None, "甲" * 510),
        (3, 6, 4, "explicit dong with info"),
        (12, -4, None, "😀" * 501),
    ])
    return out


def run_case(script, shang, xia, dong, info):
    command = [
        sys.executable, str(script), "--indent=0",
        f"--shang={shang}", f"--xia={xia}",
    ]
    args = {"shang": shang, "xia": xia}
    if dong is not None:
        command.append(f"--dong={dong}")
        args["dong"] = dong
    if info is not None:
        command.append(f"--info={info}")
        args["info"] = info
    completed = subprocess.run(command, check=True, capture_output=True, text=True)
    return {"args": args, "expected": json.loads(completed.stdout)}


def main():
    if len(sys.argv) != 2:
        print("Usage: python3 test/generate-reference-fixture.py path/to/meihua-skill/scripts/meihua.py", file=sys.stderr)
        return 1
    script = pathlib.Path(sys.argv[1]).resolve()
    if not script.is_file():
        print(f"reference script not found: {script}", file=sys.stderr)
        return 1
    cases_out = [run_case(script, *case) for case in cases()]
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(json.dumps(cases_out, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"wrote {OUTPUT} ({len(cases_out)} cases) from {script}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
