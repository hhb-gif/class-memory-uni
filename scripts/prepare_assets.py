#!/usr/bin/env python3
"""Derive responsive WebP variants, LQIP placeholders and EXIF-free originals.

Reads content/photos.json (visible photos only) and raw/raw-meta.json, writes:
  dist/assets/photos/<id>-480.webp (always, width = min(origW, 480))
  dist/assets/photos/<id>-960.webp (only when origW > 480)
  dist/assets/photos/<id>-1600.webp (only when origW > 960)
  dist/originals/<id>.<ext>
  assets/photo-meta.json
"""
from __future__ import annotations

import base64
import hashlib
import io
import json
import shutil
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
PHOTOS = ROOT / "content" / "photos.json"
RAW_META = ROOT / "raw" / "raw-meta.json"
OUT_PHOTOS = ROOT / "dist" / "assets" / "photos"
OUT_ORIGINALS = ROOT / "dist" / "originals"
META_OUT = ROOT / "assets" / "photo-meta.json"

# cap width -> (webp quality, size budget note for tests)
VARIANTS = [(480, 78), (960, 80), (1600, 82)]
LQIP_WIDTH = 24


def strip_exif_original(src: Path, dst: Path, ext: str) -> bool:
    """Copy src to dst; if it carries EXIF, re-encode without it. Returns True when stripped."""
    with Image.open(src) as img:
        has_exif = bool(img.getexif())
        if not has_exif:
            shutil.copyfile(src, dst)
            return False
        if ext in ("jpg", "jpeg"):
            out = img.convert("RGB")
            out.save(dst, "JPEG", quality=95, optimize=True)
        else:
            out = img.copy()
            out.info.pop("exif", None)
            out.save(dst, "PNG", optimize=True)
            return True
    return True


def main() -> int:
    photos = [p for p in json.loads(PHOTOS.read_text(encoding="utf-8")) if not p.get("hidden")]
    # raw-meta.json is only a cache written by fetch_photos.py for downloaded sources.
    # Manually added photos (dropped into raw/ + listed in photos.json) are measured and hashed here.
    raw_meta = {}
    if RAW_META.exists():
        raw_meta = {m["file"]: m for m in json.loads(RAW_META.read_text(encoding="utf-8"))}

    OUT_PHOTOS.mkdir(parents=True, exist_ok=True)
    OUT_ORIGINALS.mkdir(parents=True, exist_ok=True)
    for old in list(OUT_PHOTOS.glob("*.webp")) + list(OUT_ORIGINALS.glob("*")):
        old.unlink()

    meta = {}
    variant_sizes = {cap: [] for cap, _ in VARIANTS}
    stripped = 0

    for p in photos:
        pid = p["id"]
        raw_path = ROOT / p["raw"]
        if not raw_path.exists():
            print(f"missing raw file for {pid}: {p['raw']}", file=sys.stderr)
            return 1
        raw_info = raw_meta.get(p["raw"], {})
        sha256 = raw_info.get("sha256") or hashlib.sha256(raw_path.read_bytes()).hexdigest()
        ext = raw_path.suffix.lstrip(".").lower()

        with Image.open(raw_path) as img:
            orig_w, orig_h = img.size
            has_alpha = img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info)
            base = img.convert("RGBA" if has_alpha else "RGB")

            variants = {}
            for cap, quality in VARIANTS:
                # 480 is always produced; 960 only when wider than 480; 1600 only when wider than 960
                need = cap == 480 or (cap == 960 and orig_w > 480) or (cap == 1600 and orig_w > 960)
                if not need:
                    continue
                target_w = min(orig_w, cap)
                target_h = max(1, int(orig_h * target_w / orig_w + 0.5))
                resized = base.resize((target_w, target_h), Image.LANCZOS) if target_w != orig_w else base
                buf = io.BytesIO()
                resized.save(buf, "WEBP", quality=quality, method=6)
                data = buf.getvalue()
                rel = f"assets/photos/{pid}-{cap}.webp"
                (ROOT / "dist" / rel).write_bytes(data)
                variants[str(cap)] = {"src": rel, "w": target_w, "h": target_h, "bytes": len(data)}
                variant_sizes[cap].append(len(data))

            lw = LQIP_WIDTH
            lh = max(1, int(orig_h * lw / orig_w + 0.5))
            lbuf = io.BytesIO()
            base.resize((lw, lh), Image.LANCZOS).save(lbuf, "WEBP", quality=35)
            lqip = "data:image/webp;base64," + base64.b64encode(lbuf.getvalue()).decode("ascii")

        original_rel = f"originals/{pid}.{ext}"
        did_strip = strip_exif_original(raw_path, ROOT / "dist" / original_rel, ext)
        stripped += int(did_strip)

        meta[pid] = {
            "raw": p["raw"],
            "sha256": sha256,
            "origW": orig_w,
            "origH": orig_h,
            "ext": ext,
            "original": original_rel,
            "exifStripped": did_strip,
            "variants": variants,
            "lqip": lqip,
        }
        print(f"{pid}: {orig_w}x{orig_h} -> " + " ".join(f"{k}:{v['bytes'] / 1024:.0f}KB" for k, v in variants.items()))

    META_OUT.parent.mkdir(parents=True, exist_ok=True)
    META_OUT.write_text(json.dumps(meta, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    print(f"photos: {len(photos)}, originals: {len(photos)}, exif stripped: {stripped}")
    for cap, sizes in variant_sizes.items():
        if sizes:
            print(f"  {cap}w: {len(sizes)} files, {min(sizes) / 1024:.0f}-{max(sizes) / 1024:.0f} KB")
    return 0


if __name__ == "__main__":
    sys.exit(main())
