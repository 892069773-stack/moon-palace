#!/usr/bin/env python3
"""Download & pack 7 verified Poly Haven CC0 real-scanned PBR texture sets + 1 night-sky HDRI
for 广寒 · 月下宫殿 (V3 Photorealism Wave — Phase 1).

Outputs (total WebGL RGBA8+mipmap VRAM <= 35 MB across all 7 kits + PMREM cubemap):
  public/textures/pbr/<slot>/{diff.webp, nor.webp, rough.webp}
    - diff.webp  : sRGB Albedo (512x512 WebP, supersampled from 1K scan)
    - nor.webp   : Linear Tangent-Space OpenGL (+Y) Normal (512x512 WebP, unit-renormalized)
    - rough.webp : Linear ARM/ORM (R=AO, G=Roughness, B=Metalness; 512x512 WebP,
                   directly compatible with Three.js roughnessMap [.g] + aoMap [.r]!)
  public/textures/pbr/night_sky.hdr  (1K CC0 equirectangular night-sky HDRI)
  public/textures/pbr/manifest.json
  docs/ASSET_SOURCES.md

Usage:
  HTTPS_PROXY=http://127.0.0.1:7890 python3 tools/fetch_polyhaven.py
"""
import argparse
import io
import json
import math
import os
import sys
import time
import urllib.request
from pathlib import Path

import numpy as np
from PIL import Image

REPO_ROOT = Path(__file__).resolve().parents[1]
OUT_DIR = REPO_ROOT / "public" / "textures" / "pbr"
SOURCES_MD = REPO_ROOT / "docs" / "ASSET_SOURCES.md"

USER_AGENT = "MoonPalaceV3-PolyHavenFetcher/1.0 (+https://polyhaven.com)"

# 7 verified CC0 real-scanned Poly Haven PBR sets for all zones
PBR_SLOTS = [
    {
        "slot": "granite",
        "id": "granite_tile_02",
        "usage": "Great Stair granite treads, landings & Moon Plaza flagstones",
    },
    {
        "slot": "marble",
        "id": "marble_01",
        "usage": "Palace Hanbaiyu white marble podium, balustrades & carved reliefs",
    },
    {
        "slot": "cliff",
        "id": "cliff_side",
        "usage": "Flanking basalt mountain cliffs, escarpment & stair rock-spine causeway",
    },
    {
        "slot": "roof",
        "id": "grey_roof_tiles_02",
        "usage": "Palace glazed roof tiles & Lower City dark slate roofs",
    },
    {
        "slot": "wood",
        "id": "wood_planks_grey",
        "usage": "Ancient weathered timber beams, city shopfronts & canopies",
    },
    {
        "slot": "cobble",
        "id": "cobblestone_floor_001",
        "usage": "Dark Lower City (晦城) cobblestone avenues, alleys & forecourt",
    },
    {
        "slot": "moss_rock",
        "id": "lichen_rock",
        "usage": "Petrified statues, weathered stone micro-relief & cliff frost/lichen breakup",
    },
]

HDRI_ASSET = {
    "slot": "night_sky",
    "id": "dikhololo_night",
    "filename": "night_sky.hdr",
    "usage": "Nocturnal starry sky HDRI blended with directional Moon peak for PMREM IBL",
}


def http_get(url: str, timeout: int = 30) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return resp.read()
        except Exception as exc:
            if attempt == 2:
                raise
            print(f"  [retry {attempt + 1}] {url}: {exc}", flush=True)
            time.sleep(1.5 * (attempt + 1))
    raise RuntimeError(f"Failed fetching {url}")


def fetch_json(url: str) -> dict:
    return json.loads(http_get(url).decode("utf-8"))


def pick_url(files_json: dict, map_key: str, preferred_res=("1k", "2k"), preferred_fmt=("png", "jpg")) -> str:
    node = files_json.get(map_key)
    if not isinstance(node, dict):
        raise KeyError(f"Map '{map_key}' missing from Poly Haven files JSON (keys={list(files_json.keys())})")
    for res in preferred_res:
        rnode = node.get(res)
        if not isinstance(rnode, dict):
            continue
        for fmt in preferred_fmt:
            if fmt in rnode and "url" in rnode[fmt]:
                return rnode[fmt]["url"]
        # Fallback to first available format under this resolution
        for fmt_val in rnode.values():
            if isinstance(fmt_val, dict) and "url" in fmt_val:
                return fmt_val["url"]
    raise KeyError(f"No matching resolution/format for '{map_key}'")


def renormalize_normal_image(img: Image.Image) -> Image.Image:
    """Ensure every pixel of an OpenGL (+Y) tangent-space normal map has exact unit length after resize."""
    arr = np.asarray(img.convert("RGB"), dtype=np.float32) / 255.0
    n = arr * 2.0 - 1.0
    # Guarantee Z >= 0.05 so tangent normals never invert
    n[:, :, 2] = np.maximum(n[:, :, 2], 0.05)
    lens = np.sqrt(np.sum(n * n, axis=2, keepdims=True)) + 1e-8
    n = n / lens
    out = np.clip((n * 0.5 + 0.5) * 255.0 + 0.5, 0.0, 255.0).astype(np.uint8)
    return Image.fromarray(out, mode="RGB")


def save_webp(img: Image.Image, out_path: Path, quality: int = 92) -> int:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    img.save(out_path, format="WEBP", quality=quality, method=6)
    return out_path.stat().st_size


def est_vram_mb(w: int, h: int, bytes_per_px: int = 4) -> float:
    # Uncompressed RGBA8 + full mipmap pyramid (4/3 multiplier)
    return (w * h * bytes_per_px * (4.0 / 3.0)) / (1024.0 * 1024.0)


def process_pbr_slot(spec: dict, target_size: int) -> dict:
    slot = spec["slot"]
    aid = spec["id"]
    print(f"\n[polyhaven] Fetching '{slot}' ({aid})...", flush=True)
    files = fetch_json(f"https://api.polyhaven.com/files/{aid}")
    info = fetch_json(f"https://api.polyhaven.com/info/{aid}")

    diff_url = pick_url(files, "Diffuse", ("1k", "2k"), ("jpg", "png"))
    nor_url = pick_url(files, "nor_gl", ("1k", "2k"), ("png", "jpg"))
    # Prefer packed ARM (R=AO, G=Roughness, B=Metalness); Three.js roughnessMap reads .g and aoMap reads .r!
    rough_key = "arm" if "arm" in files else "Rough"
    rough_url = pick_url(files, rough_key, ("1k", "2k"), ("png", "jpg"))

    slot_dir = OUT_DIR / slot
    slot_dir.mkdir(parents=True, exist_ok=True)

    # 1) Diffuse (sRGB)
    diff_raw = Image.open(io.BytesIO(http_get(diff_url))).convert("RGB")
    if diff_raw.size != (target_size, target_size):
        diff_img = diff_raw.resize((target_size, target_size), Image.Resampling.LANCZOS)
    else:
        diff_img = diff_raw
    diff_bytes = save_webp(diff_img, slot_dir / "diff.webp", quality=92)

    # 2) OpenGL Normal (+Y, linear, unit-renormalized)
    nor_raw = Image.open(io.BytesIO(http_get(nor_url))).convert("RGB")
    if nor_raw.size != (target_size, target_size):
        nor_img = nor_raw.resize((target_size, target_size), Image.Resampling.LANCZOS)
    else:
        nor_img = nor_raw
    nor_img = renormalize_normal_image(nor_img)
    nor_bytes = save_webp(nor_img, slot_dir / "nor.webp", quality=95)

    # 3) ARM / Roughness (linear; R=AO, G=Roughness, B=Metalness)
    rough_raw = Image.open(io.BytesIO(http_get(rough_url))).convert("RGB")
    if rough_key != "arm":
        # Pack grayscale Rough into G, AO=1 into R, Metal=0 into B so channel layout is 100% uniform!
        g_ch = rough_raw.convert("L")
        r_ch = Image.new("L", g_ch.size, 255)
        b_ch = Image.new("L", g_ch.size, 0)
        rough_raw = Image.merge("RGB", (r_ch, g_ch, b_ch))
    if rough_raw.size != (target_size, target_size):
        rough_img = rough_raw.resize((target_size, target_size), Image.Resampling.LANCZOS)
    else:
        rough_img = rough_raw
    rough_bytes = save_webp(rough_img, slot_dir / "rough.webp", quality=92)

    disk_kb = (diff_bytes + nor_bytes + rough_bytes) / 1024.0
    vram_mb = 3.0 * est_vram_mb(target_size, target_size, 4)
    print(
        f"  OK {slot:10s} ({aid}): {target_size}px x3 | disk={disk_kb:.1f} KB | "
        f"est VRAM={vram_mb:.2f} MB | rough_src={rough_key}",
        flush=True,
    )

    return {
        "slot": slot,
        "polyhaven_id": aid,
        "name": info.get("name", aid),
        "authors": list(info.get("authors", {}).keys()) if isinstance(info.get("authors"), dict) else [],
        "license": "CC0 1.0 Universal (Public Domain)",
        "url": f"https://polyhaven.com/a/{aid}",
        "resolution": target_size,
        "source_resolution": "1k",
        "files": {
            "diff": f"/textures/pbr/{slot}/diff.webp",
            "nor": f"/textures/pbr/{slot}/nor.webp",
            "rough": f"/textures/pbr/{slot}/rough.webp",
        },
        "channels": {
            "diff": "sRGB RGB Albedo",
            "nor": "Linear Tangent-Space OpenGL (+Y) Normal (unit-renormalized)",
            "rough": "Linear ARM (R=AO, G=Roughness, B=Metalness; compatible with Three.js roughnessMap [.g] & aoMap [.r])",
        },
        "bytes": {"diff": diff_bytes, "nor": nor_bytes, "rough": rough_bytes},
        "vram_mb": round(vram_mb, 3),
        "usage": spec["usage"],
    }


def process_hdri(spec: dict) -> dict:
    aid = spec["id"]
    print(f"\n[polyhaven] Fetching HDRI '{spec['slot']}' ({aid})...", flush=True)
    files = fetch_json(f"https://api.polyhaven.com/files/{aid}")
    info = fetch_json(f"https://api.polyhaven.com/info/{aid}")
    hdr_url = pick_url(files, "hdri", ("1k", "2k"), ("hdr",))
    raw = http_get(hdr_url, timeout=45)
    out_path = OUT_DIR / spec["filename"]
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_bytes(raw)
    size_kb = len(raw) / 1024.0
    # PMREMGenerator converts equirectangular HDR into a 256x256x6 HalfFloat cubemap atlas (~3-4 MB GPU VRAM)
    # and disposes the source DataTexture immediately.
    pmrem_vram_mb = 4.0
    print(
        f"  OK {spec['filename']} ({aid}): 1K .hdr | disk={size_kb:.1f} KB | est PMREM VRAM={pmrem_vram_mb:.2f} MB",
        flush=True,
    )
    return {
        "slot": spec["slot"],
        "polyhaven_id": aid,
        "name": info.get("name", aid),
        "authors": list(info.get("authors", {}).keys()) if isinstance(info.get("authors"), dict) else [],
        "license": "CC0 1.0 Universal (Public Domain)",
        "url": f"https://polyhaven.com/a/{aid}",
        "file": f"/textures/pbr/{spec['filename']}",
        "source_resolution": "1k",
        "bytes": len(raw),
        "vram_mb": pmrem_vram_mb,
        "usage": spec["usage"],
    }


def write_asset_sources_md(pbr_records: list, hdri_record: dict, total_disk_kb: float, total_vram_mb: float):
    lines = [
        "# External Asset Sources & Licenses — 广寒 · 月下宫殿",
        "",
        "All third-party photorealistic PBR texture sets and HDRI environment maps in `public/textures/pbr/` are sourced from **Poly Haven** under the **CC0 1.0 Universal (Public Domain)** license.",
        "",
        "## Poly Haven CC0 Real-Scanned PBR Texture Kits (`public/textures/pbr/`) & Night HDRI",
        "",
        f"- **Generator Script**: `tools/fetch_polyhaven.py`",
        f"- **Channel Convention**: `diff.webp` (sRGB Albedo), `nor.webp` (Linear Tangent-Space OpenGL `+Y`, unit-renormalized), `rough.webp` (Linear ARM: `R=AO`, `G=Roughness`, `B=Metalness` — works directly as Three.js `roughnessMap` + `aoMap`).",
        f"- **Total Disk Size**: `{total_disk_kb / 1024.0:.2f} MB` (`{total_disk_kb:.0f} KB`) across 7 shared PBR kits + 1K Night HDRI.",
        f"- **Total Estimated GPU VRAM**: **`{total_vram_mb:.2f} MB`** (RGBA8+mipmaps for all 21 shared PBR maps + ~4.0 MB PMREM cubemap; within `<= 35 MB` budget).",
        "",
        "| Slot | Poly Haven Asset | Resolution | Disk (KB) | Est. VRAM (MB) | License | Attribution URL | Intended Scene Usage |",
        "|---|---|---:|---:|---:|---|---|---|",
    ]
    for r in pbr_records:
        kb = sum(r["bytes"].values()) / 1024.0
        lines.append(
            f"| `{r['slot']}` | `{r['polyhaven_id']}` ({r['name']}) | `{r['resolution']}×{r['resolution']}` (from `1k`) | "
            f"{kb:.1f} | {r['vram_mb']:.2f} | CC0 1.0 | {r['url']} | {r['usage']} |"
        )
    lines.append(
        f"| `{hdri_record['slot']}` | `{hdri_record['polyhaven_id']}` ({hdri_record['name']}) | `1k` `.hdr` (PMREM) | "
        f"{hdri_record['bytes'] / 1024.0:.1f} | {hdri_record['vram_mb']:.2f} | CC0 1.0 | {hdri_record['url']} | {hdri_record['usage']} |"
    )
    lines.append("")
    SOURCES_MD.parent.mkdir(parents=True, exist_ok=True)
    SOURCES_MD.write_text("\n".join(lines), encoding="utf-8")
    print(f"\n[polyhaven] Wrote attribution log -> {SOURCES_MD}")


def main():
    parser = argparse.ArgumentParser(description="Fetch & pack Poly Haven CC0 PBR sets + night HDRI.")
    parser.add_argument("--size", type=int, default=512, help="Output px per PBR map (default 512 => 28 MB VRAM for 21 maps; <=35 MB total incl. PMREM)")
    args = parser.parse_args()

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    pbr_records = [process_pbr_slot(s, args.size) for s in PBR_SLOTS]
    hdri_record = process_hdri(HDRI_ASSET)

    total_pbr_kb = sum(sum(r["bytes"].values()) for r in pbr_records) / 1024.0
    total_disk_kb = total_pbr_kb + hdri_record["bytes"] / 1024.0
    total_pbr_vram = sum(r["vram_mb"] for r in pbr_records)
    total_vram_mb = total_pbr_vram + hdri_record["vram_mb"]

    manifest = {
        "generatedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "license": "CC0 1.0 Universal (Poly Haven)",
        "summary": {
            "pbrKits": len(pbr_records),
            "pbrMaps": len(pbr_records) * 3,
            "resolution": args.size,
            "totalDiskKB": round(total_disk_kb, 1),
            "pbrVramMB": round(total_pbr_vram, 2),
            "hdriPmremVramMB": round(hdri_record["vram_mb"], 2),
            "totalVramMB": round(total_vram_mb, 2),
        },
        "kits": {r["slot"]: r for r in pbr_records},
        "hdri": hdri_record,
    }
    manifest_path = OUT_DIR / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    write_asset_sources_md(pbr_records, hdri_record, total_disk_kb, total_vram_mb)

    print("\n============================================================")
    print(f"[polyhaven] COMPLETE: 7 CC0 PBR kits ({args.size}px WebP) + 1K night_sky.hdr")
    print(f"  Disk total : {total_disk_kb / 1024.0:.2f} MB ({total_disk_kb:.1f} KB)")
    print(f"  VRAM total : {total_vram_mb:.2f} MB (21 PBR maps = {total_pbr_vram:.2f} MB + PMREM = {hdri_record['vram_mb']:.2f} MB)")
    print(f"  Manifest   : {manifest_path}")
    print("============================================================")


if __name__ == "__main__":
    main()
