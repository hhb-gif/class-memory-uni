#!/usr/bin/env python3
"""Subset the local CJK fonts into small woff2 files for the site.

Three character sets are derived from the content and the source template:
  DISPLAY -> Source Han Serif Heavy  (cm-serif-heavy.woff2)
  UI      -> Source Han Sans Regular + Bold (cm-sans-regular.woff2 / cm-sans-bold.woff2)
  HAND    -> LXGW WenKai Regular     (cm-hand-regular.woff2)

Total output must stay within 600KB (614400 bytes); the script fails otherwise.
"""
from __future__ import annotations

import json
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FONT_SRC = Path(r"E:\OpenCode\fonts")
BUILD = ROOT / "build"
OUT = ROOT / "assets" / "fonts"

ASCII = "".join(chr(c) for c in range(0x20, 0x7F))
CJK_PUNCT = "，。、；：？！“”‘’（）《》〈〉【】—…·～￥"
FIXED_DISPLAY = "照片墙正在放映回忆册尾声"

CHAR_RE = r"[\u4e00-\u9fff\u3000-\u303f\u2000-\u206f\uff00-\uffef\u0020-\u007e]"


def keep_chars(text: str) -> set[str]:
    import re

    return set(re.findall(CHAR_RE, text))


def strings_of(value) -> list[str]:
    if isinstance(value, str):
        return [value]
    if isinstance(value, list):
        return [s for item in value for s in strings_of(item)]
    if isinstance(value, dict):
        return [s for item in value.values() for s in strings_of(item)]
    return []


def read_text(path: Path) -> str:
    return path.read_text(encoding="utf-8") if path.exists() else ""


def main() -> int:
    site = json.loads((ROOT / "content" / "site.json").read_text(encoding="utf-8"))
    chapters = json.loads((ROOT / "content" / "chapters.json").read_text(encoding="utf-8"))

    template = read_text(ROOT / "src" / "index.html") + "\n" + read_text(ROOT / "src" / "js" / "app.js")
    ui_text = template + "\n" + "\n".join(strings_of(site) + strings_of(chapters))
    hand_text = "\n".join([site["subtitle"], site["ending_title"], site["ending_text"]])
    display_text = "\n".join(
        site["title_lines"] + [site["ending_title"], FIXED_DISPLAY] + [c["name"] for c in chapters]
    )

    base = keep_chars(ASCII + CJK_PUNCT)
    sets = {
        "ui": base | keep_chars(ui_text),
        "hand": base | keep_chars(hand_text),
        "display": base | keep_chars(display_text),
    }

    jobs = [
        ("ui", FONT_SRC / "build" / "SourceHanSansCN-Regular.ttf", "cm-sans-regular.woff2"),
        ("ui", FONT_SRC / "build" / "SourceHanSansCN-Bold.ttf", "cm-sans-bold.woff2"),
        ("hand", FONT_SRC / "src" / "LXGWWenKai-Regular.ttf", "cm-hand-regular.woff2"),
        ("display", FONT_SRC / "build" / "SourceHanSerifCN-Heavy.ttf", "cm-serif-heavy.woff2"),
    ]

    pyftsubset = shutil.which("pyftsubset") or r"D:\Miniconda3\Scripts\pyftsubset.exe"
    BUILD.mkdir(parents=True, exist_ok=True)
    OUT.mkdir(parents=True, exist_ok=True)

    char_files = {}
    for key, chars in sets.items():
        char_file = BUILD / f"chars-{key}.txt"
        char_file.write_text("".join(sorted(chars)), encoding="utf-8")
        char_files[key] = char_file

    total = 0
    for key, src, out_name in jobs:
        if not src.exists():
            print(f"missing source font: {src}", file=sys.stderr)
            return 1
        out_path = OUT / out_name
        cmd = [
            pyftsubset,
            str(src),
            f"--text-file={char_files[key]}",
            "--flavor=woff2",
            "--layout-features=*",
            "--no-hinting",
            f"--output-file={out_path}",
        ]
        result = subprocess.run(cmd, capture_output=True, text=True)
        if result.returncode != 0:
            print(result.stderr, file=sys.stderr)
            return 1
        size = out_path.stat().st_size
        total += size
        print(f"{out_name}: {size / 1024:.1f} KB  ({len(sets[key])} chars)")

    print(f"total: {total / 1024:.1f} KB  (budget 600 KB, limit 614400 bytes)")
    if total > 614400:
        print("font subset exceeds budget; trim character sets", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
