#!/usr/bin/env python3
"""
Subset the self-hosted fonts to only what the page needs.

Reads every character from index.html and src/main.js, adds ASCII, CJK
punctuation, arrows and the numerals used for dynamic dates, then produces
compact WOFF2 files in public/fonts/.

    python scripts/subset_fonts.py

Sources live in .cache/ (downloaded from their official repositories). The
original OFL license texts are copied to public/licenses/.
"""

from __future__ import annotations

import shutil
import subprocess
import sys
import time
import unicodedata
from pathlib import Path

from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / ".cache"
OUT = ROOT / "public" / "fonts"
LICENSES = ROOT / "public" / "licenses"

EXTRA_CHARS = (
    "〇零一二三四五六七八九十百千万亿年月日时分秒星期周"
    "，。！？：；、“”‘’（）《》〈〉【】〔〕—…·～「」『』"
    "♪↑→←↓•–−×÷°℃"
)

FONTS = [
    {
        "name": "Noto Serif SC (variable)",
        "src": "NotoSerifSC-VF.ttf",
        "out": "noto-serif-sc.woff2",
        "mode": "cjk",
        "license": "OFL-NotoSerifSC.txt",
    },
    {
        "name": "LXGW WenKai Regular",
        "src": "LXGWWenKai-Regular.ttf",
        "out": "lxgw-wenkai.woff2",
        "mode": "cjk",
        "license": "OFL-LXGWWenKai.txt",
    },
    {
        "name": "Ma Shan Zheng",
        "src": "MaShanZheng-Regular.ttf",
        "out": "ma-shan-zheng.woff2",
        "mode": "brush",
        "license": "OFL-MaShanZheng.txt",
    },
    {
        "name": "Cormorant Garamond (variable)",
        "src": "CormorantGaramond-VF.ttf",
        "out": "cormorant-garamond.woff2",
        "mode": "latin",
        "license": "OFL-CormorantGaramond.txt",
    },
]


def ascii_chars() -> str:
    return "".join(chr(c) for c in range(0x20, 0x7F))


def is_cjk_or_symbol(ch: str) -> bool:
    code = ord(ch)
    if ch in " \t\n\r":
        return False
    return (
        0x20 <= code <= 0x7E
        or 0x00A0 <= code <= 0x02FF
        or 0x2000 <= code <= 0x206F
        or 0x2190 <= code <= 0x21FF
        or 0x2200 <= code <= 0x22FF
        or 0x2460 <= code <= 0x24FF
        or 0x2500 <= code <= 0x25FF
        or 0x2600 <= code <= 0x27BF
        or 0x3000 <= code <= 0x30FF
        or 0x4E00 <= code <= 0x9FFF
        or 0xFF00 <= code <= 0xFFEF
    )


def collect_chars() -> tuple[str, set[str]]:
    sources = [ROOT / "index.html", ROOT / "src" / "main.js", ROOT / "src" / "snow.js"]
    all_text = "\n".join(p.read_text(encoding="utf-8") for p in sources)
    # Characters used by the brush display face: 见字如面 / 冬至安康 / seals (冬至)
    brush_text = "见字如面冬至安康"
    cjk = {ch for ch in all_text + EXTRA_CHARS if is_cjk_or_symbol(ch) and unicodedata.category(ch)[0] not in {"C"}}
    latin = {ch for ch in all_text + EXTRA_CHARS + ascii_chars() if ord(ch) in range(0x20, 0x7F) or ch in "·–—…“”‘’"}
    return "".join(sorted(cjk | latin)), set(brush_text)


def coverage(font_path: Path, needed: set[str]) -> list[str]:
    font = TTFont(font_path)
    cmap = font.getBestCmap() or {}
    return sorted(ch for ch in needed if ord(ch) not in cmap)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    LICENSES.mkdir(parents=True, exist_ok=True)

    cjk_text, brush_set = collect_chars()
    cjk_set = {ch for ch in cjk_text if ch.strip()}
    latin_set = {ch for ch in cjk_text if ord(ch) < 0x3000}
    work = CACHE / "_subset_work"
    work.mkdir(parents=True, exist_ok=True)

    payloads = {
        "cjk": (cjk_text, cjk_set),
        "brush": ("".join(sorted(brush_set)), brush_set),
        "latin": ("".join(sorted(latin_set)), latin_set),
    }
    text_files = {}
    for key, (text, _) in payloads.items():
        f = work / f"chars-{key}.txt"
        f.write_text(text, encoding="utf-8")
        text_files[key] = f

    print(f"Unique characters - CJK set: {len(cjk_set)}, Latin set: {len(latin_set)}, brush: {len(brush_set)}")

    total = 0
    for spec in FONTS:
        src = CACHE / spec["src"]
        dst = OUT / spec["out"]
        needed = payloads[spec["mode"]][1]
        if not src.exists():
            sys.exit(f"Missing source font: {src}")
        started = time.time()
        cmd = [
            sys.executable, "-m", "fontTools.subset", str(src),
            f"--text-file={text_files[spec['mode']]}",
            "--flavor=woff2",
            f"--output-file={dst}",
            "--layout-features=kern,liga,clig,calt,ccmp,locl,mark,mkmk",
            "--name-IDs=*",
            "--name-languages=*",
            "--name-legacy",
            "--notdef-outline",
            "--recommended-glyphs",
        ]
        res = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")
        if res.returncode != 0:
            print(res.stdout)
            print(res.stderr)
            sys.exit(f"Subsetting failed for {spec['name']}")
        size = dst.stat().st_size
        total += size
        missing = coverage(dst, needed) if spec["mode"] != "cjk" else coverage(dst, cjk_set)
        font = TTFont(dst)
        axes = [f"{a.axisTag}:{a.minValue}-{a.maxValue}" for a in font["fvar"].axes] if "fvar" in font else []
        print(
            f"  {spec['name']}: {src.stat().st_size/1e6:.1f} MB -> {size/1024:.1f} KB "
            f"({time.time()-started:.1f}s) glyphs={len(font.getGlyphOrder())}"
            + (f" axes={','.join(axes)}" if axes else "")
            + (f" MISSING={len(missing)} {ascii(''.join(missing[:20]))}" if missing else " OK")
        )
        license_src = CACHE / spec["license"]
        if license_src.exists():
            shutil.copyfile(license_src, LICENSES / spec["license"])
        else:
            print(f"  ! license text not found: {license_src}")
    print(f"Total WOFF2: {total/1024:.1f} KB -> {OUT}")


if __name__ == "__main__":
    main()
