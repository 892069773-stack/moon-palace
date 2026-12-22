#!/usr/bin/env python3
"""
Pure-CPU GLB & Terrain Texture VRAM Optimizer — 广寒 · 月下宫殿
===============================================================
Downscales embedded PNG/JPEG textures inside `public/assets/**/*.glb` and
standalone `public/assets/env/terrain_4k_*.png` using Python 3 + Pillow + NumPy
ONLY (ZERO Blender, ZERO GPU) to slash WebGL RGBA+mipmap VRAM on 16 GB Apple Silicon.

Features:
  - Hero / close-up GLBs capped at 1024x1024; repeated/small GLBs capped at 512x512.
  - Terrain 4K maps (`terrain_4k_{albedo,normal,orm}.png`) capped at 2048x2048 (same filenames).
  - Tangent-space normal maps (detected via glTF `normalTexture.index` or filename)
    are LANCZOS-resized and unit-vector re-normalized so lighting stays razor sharp.
  - Rebuilds 4-byte-aligned GLB BIN chunk & JSON chunk atomically and verifies every
    written GLB + embedded image cleanly.

Usage:
  python3 tools/blender/optimize_vram.py
  python3 tools/blender/optimize_vram.py --dry-run
"""

import argparse
import io
import json
import os
import struct
import sys
import time
from pathlib import Path

import numpy as np
from PIL import Image

REPO_ROOT = Path(__file__).resolve().parents[2]
PUBLIC_ASSETS_DIR = REPO_ROOT / "public" / "assets"

GLB_MAGIC = b"glTF"
CHUNK_JSON = b"JSON"
CHUNK_BIN = b"BIN\x00"

# Hero / close-up asset stems kept at 1024x1024 (per coordinator #93 budget)
HERO_1024_STEMS = {
    "moon_goddess_v2",
    "moon_goddess_v4",
    "moon_goddess_v5",
    "moon_god_v2",
    "moon_throne",
    "moon_yubi",
    "column_a",
    "column_cinnabar",
    "dougong_set",
    "dougong_corner",
    "yulu_dragon",
    "sumeru_wall",
    "lattice_door",
    "zaojing_ceiling",
    "throne_screen",
    "plaque_frame",
    "guardian_lion_east",
    "guardian_lion_west",
    "paifang_plaque",
    "paifang_beam_center",
    "paifang_roof_center",
    "petrified_hero_0",
    "petrified_hero_1",
    "lantern",
    "burner",
    "jade_rabbit",
    "osmanthus_tree",
    "bearer_cloaked",
    "petrified_victim",
    "shopfront",
    "carved_cliff_niche",
    "pine_welcoming",
}

TERRAIN_TARGET_SIZE = 2048
HERO_TARGET_SIZE = 1024
STD_TARGET_SIZE = 512


def rgba_mipmap_vram_bytes(w: int, h: int) -> float:
    """Estimated WebGL GPU RGBA8 texture + full mipmap pyramid footprint in bytes."""
    return float(w) * float(h) * 4.0 * (4.0 / 3.0)


def compute_new_dims(w: int, h: int, max_dim: int) -> tuple[int, int]:
    longest = max(w, h)
    if longest <= max_dim:
        return w, h
    scale = max_dim / float(longest)
    nw = max(4, int(round(w * scale)))
    nh = max(4, int(round(h * scale)))
    # Keep even dimensions
    nw = max(4, nw - (nw % 2))
    nh = max(4, nh - (nh % 2))
    return nw, nh


def resize_image_obj(img: Image.Image, nw: int, nh: int, is_normal: bool) -> Image.Image:
    if is_normal:
        rgb = img.convert("RGB")
        resized = rgb.resize((nw, nh), Image.Resampling.LANCZOS)
        arr = np.asarray(resized, dtype=np.float32)
        # Map [0, 255] -> [-1, 1], re-normalize to unit length, guard nz > 0.05
        vec = (arr / 127.5) - 1.0
        vec[:, :, 2] = np.maximum(vec[:, :, 2], 0.05)
        length = np.linalg.norm(vec, axis=2, keepdims=True)
        vec = vec / np.maximum(length, 1e-6)
        out_u8 = np.clip(np.rint((vec + 1.0) * 127.5), 0.0, 255.0).astype(np.uint8)
        return Image.fromarray(out_u8)

    # Preserve RGBA if alpha channel actually carries non-opaque pixels
    if img.mode in ("RGBA", "LA", "PA"):
        rgba = img.convert("RGBA")
        extrema = rgba.getextrema()
        if extrema[3][0] < 255:
            return rgba.resize((nw, nh), Image.Resampling.LANCZOS)
        return rgba.convert("RGB").resize((nw, nh), Image.Resampling.LANCZOS)
    return img.convert("RGB").resize((nw, nh), Image.Resampling.LANCZOS)


def encode_image_bytes(img: Image.Image, mime_type: str, is_normal: bool) -> tuple[bytes, str]:
    buf = io.BytesIO()
    if mime_type == "image/jpeg" and not is_normal and img.mode == "RGB":
        img.save(buf, format="JPEG", quality=90, optimize=True)
        return buf.getvalue(), "image/jpeg"
    img.save(buf, format="PNG", optimize=True, compress_level=6)
    return buf.getvalue(), "image/png"


def parse_glb(data: bytes):
    if len(data) < 20:
        raise ValueError("GLB too short")
    magic, version, total_len = struct.unpack_from("<4sII", data, 0)
    if magic != GLB_MAGIC or version != 2:
        raise ValueError(f"Invalid GLB header: magic={magic!r} version={version}")
    if total_len > len(data):
        raise ValueError(f"Truncated GLB: header={total_len} actual={len(data)}")

    offset = 12
    json_chunk = None
    bin_chunk = b""
    while offset + 8 <= total_len:
        c_len, c_type = struct.unpack_from("<I4s", data, offset)
        offset += 8
        c_data = data[offset : offset + c_len]
        offset += c_len
        if c_type == CHUNK_JSON:
            json_chunk = json.loads(c_data.decode("utf-8"))
        elif c_type == CHUNK_BIN:
            bin_chunk = c_data

    if json_chunk is None:
        raise ValueError("Missing JSON chunk in GLB")
    return json_chunk, bin_chunk


def pack_glb(gltf: dict, bin_bytes: bytes) -> bytes:
    # Pad BIN to 4-byte boundary with 0x00
    bin_pad = (4 - (len(bin_bytes) % 4)) % 4
    bin_padded = bin_bytes + (b"\x00" * bin_pad)
    if gltf.get("buffers"):
        gltf["buffers"][0]["byteLength"] = len(bin_padded)

    # Pad JSON to 4-byte boundary with spaces (0x20)
    json_raw = json.dumps(gltf, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    json_pad = (4 - (len(json_raw) % 4)) % 4
    json_padded = json_raw + (b" " * json_pad)

    total_len = 12 + 8 + len(json_padded) + (8 + len(bin_padded) if bin_padded else 0)
    out = bytearray(total_len)
    struct.pack_into("<4sII", out, 0, GLB_MAGIC, 2, total_len)
    pos = 12
    struct.pack_into("<I4s", out, pos, len(json_padded), CHUNK_JSON)
    pos += 8
    out[pos : pos + len(json_padded)] = json_padded
    pos += len(json_padded)
    if bin_padded:
        struct.pack_into("<I4s", out, pos, len(bin_padded), CHUNK_BIN)
        pos += 8
        out[pos : pos + len(bin_padded)] = bin_padded
    return bytes(out)


def find_normal_image_indices(gltf: dict) -> set[int]:
    normal_imgs = set()
    textures = gltf.get("textures") or []
    for mat in gltf.get("materials") or []:
        n_info = mat.get("normalTexture")
        if n_info is not None and "index" in n_info:
            tex_idx = n_info["index"]
            if 0 <= tex_idx < len(textures):
                tex_def = textures[tex_idx]
                src = tex_def.get("source")
                if src is None:
                    src = (tex_def.get("extensions") or {}).get("EXT_texture_webp", {}).get("source")
                if src is not None:
                    normal_imgs.add(src)
    for idx, img_def in enumerate(gltf.get("images") or []):
        name = (img_def.get("name") or "").lower()
        if "normal" in name or "_nrm" in name:
            normal_imgs.add(idx)
    return normal_imgs


def verify_glb(glb_path: Path):
    raw = glb_path.read_bytes()
    gltf, bin_data = parse_glb(raw)
    bvs = gltf.get("bufferViews") or []
    for i, bv in enumerate(bvs):
        off = bv.get("byteOffset", 0)
        length = bv["byteLength"]
        if off < 0 or off + length > len(bin_data):
            raise ValueError(f"{glb_path}: bufferView[{i}] out of bounds ({off}+{length} > {len(bin_data)})")
    for i, img_def in enumerate(gltf.get("images") or []):
        bv_idx = img_def.get("bufferView")
        if bv_idx is None:
            continue
        bv = bvs[bv_idx]
        off = bv.get("byteOffset", 0)
        chunk = bin_data[off : off + bv["byteLength"]]
        im = Image.open(io.BytesIO(chunk))
        im.verify()


def optimize_glb(glb_path: Path, max_dim: int, dry_run: bool = False) -> dict:
    raw = glb_path.read_bytes()
    orig_disk = len(raw)
    gltf, bin_data = parse_glb(raw)

    images = gltf.get("images") or []
    bvs = gltf.get("bufferViews") or []
    if not images or not bvs:
        return {
            "path": glb_path,
            "tier": max_dim,
            "orig_disk": orig_disk,
            "new_disk": orig_disk,
            "orig_vram": 0.0,
            "new_vram": 0.0,
            "changed": False,
            "images_resized": 0,
        }

    # Map bufferView index -> image index (verify no accessor shares an image bufferView)
    accessor_bvs = {acc.get("bufferView") for acc in (gltf.get("accessors") or []) if "bufferView" in acc}
    bv_to_img = {}
    for img_idx, img_def in enumerate(images):
        bv_idx = img_def.get("bufferView")
        if bv_idx is not None:
            if bv_idx in accessor_bvs:
                raise RuntimeError(f"{glb_path}: bufferView {bv_idx} shared between image and accessor!")
            bv_to_img[bv_idx] = img_idx

    normal_imgs = find_normal_image_indices(gltf)

    orig_vram = 0.0
    new_vram = 0.0
    images_resized = 0
    new_bin = bytearray()
    changed = False

    for bv_idx, bv in enumerate(bvs):
        # Keep every bufferView 4-byte aligned (glTF 2.0 spec)
        pad = (4 - (len(new_bin) % 4)) % 4
        if pad:
            new_bin.extend(b"\x00" * pad)

        orig_off = bv.get("byteOffset", 0)
        orig_len = bv["byteLength"]
        chunk = bin_data[orig_off : orig_off + orig_len]

        if bv_idx in bv_to_img:
            img_idx = bv_to_img[bv_idx]
            img_def = images[img_idx]
            mime = img_def.get("mimeType", "image/png")
            is_norm = img_idx in normal_imgs

            with Image.open(io.BytesIO(chunk)) as im:
                w, h = im.size
                orig_vram += rgba_mipmap_vram_bytes(w, h)
                nw, nh = compute_new_dims(w, h, max_dim)
                new_vram += rgba_mipmap_vram_bytes(nw, nh)

                if (nw, nh) != (w, h):
                    images_resized += 1
                    changed = True
                    if not dry_run:
                        resized = resize_image_obj(im, nw, nh, is_normal=is_norm)
                        chunk, new_mime = encode_image_bytes(resized, mime, is_normal=is_norm)
                        img_def["mimeType"] = new_mime

        bv["byteOffset"] = len(new_bin)
        bv["byteLength"] = len(chunk)
        new_bin.extend(chunk)

    new_disk = orig_disk
    if changed and not dry_run:
        out_bytes = pack_glb(gltf, bytes(new_bin))
        tmp_path = glb_path.with_suffix(".glb.tmp")
        tmp_path.write_bytes(out_bytes)
        os.replace(tmp_path, glb_path)
        verify_glb(glb_path)
        new_disk = len(out_bytes)

    return {
        "path": glb_path,
        "tier": max_dim,
        "orig_disk": orig_disk,
        "new_disk": new_disk,
        "orig_vram": orig_vram,
        "new_vram": new_vram,
        "changed": changed,
        "images_resized": images_resized,
    }


def optimize_standalone_png(png_path: Path, max_dim: int, dry_run: bool = False) -> dict:
    orig_disk = png_path.stat().st_size
    is_norm = "normal" in png_path.stem.lower()
    with Image.open(png_path) as im:
        w, h = im.size
        orig_vram = rgba_mipmap_vram_bytes(w, h)
        nw, nh = compute_new_dims(w, h, max_dim)
        new_vram = rgba_mipmap_vram_bytes(nw, nh)
        changed = (nw, nh) != (w, h)

        new_disk = orig_disk
        if changed and not dry_run:
            resized = resize_image_obj(im, nw, nh, is_normal=is_norm)
            tmp_path = png_path.with_suffix(".png.tmp")
            resized.save(tmp_path, format="PNG", optimize=True, compress_level=6)
            os.replace(tmp_path, png_path)
            with Image.open(png_path) as check:
                check.verify()
            new_disk = png_path.stat().st_size

    return {
        "path": png_path,
        "tier": max_dim,
        "orig_disk": orig_disk,
        "new_disk": new_disk,
        "orig_vram": orig_vram,
        "new_vram": new_vram,
        "changed": changed,
        "images_resized": 1 if changed else 0,
    }


def main():
    p = argparse.ArgumentParser(description="Pure-CPU GLB & terrain texture VRAM optimizer (PIL + NumPy).")
    p.add_argument("--root", type=Path, default=PUBLIC_ASSETS_DIR, help="Assets directory (default: public/assets).")
    p.add_argument("--dry-run", action="store_true", help="Report savings without modifying files.")
    args = p.parse_args()

    t0 = time.time()
    root = args.root.resolve()
    glb_files = sorted(root.rglob("*.glb"))
    terrain_pngs = sorted((root / "env").glob("terrain_4k_*.png")) if (root / "env").exists() else []

    tot_orig_disk = 0
    tot_new_disk = 0
    tot_orig_vram = 0.0
    tot_new_vram = 0.0
    hero_cnt = 0
    std_cnt = 0
    resized_glbs = 0
    resized_imgs = 0

    print(f"[optimize_vram] Scanning {len(glb_files)} GLBs + {len(terrain_pngs)} terrain maps in {root} (dry_run={args.dry_run})...", flush=True)

    for glb in glb_files:
        stem = glb.stem
        is_hero = stem in HERO_1024_STEMS
        cap = HERO_TARGET_SIZE if is_hero else STD_TARGET_SIZE
        if is_hero:
            hero_cnt += 1
        else:
            std_cnt += 1

        res = optimize_glb(glb, cap, dry_run=args.dry_run)
        tot_orig_disk += res["orig_disk"]
        tot_new_disk += res["new_disk"]
        tot_orig_vram += res["orig_vram"]
        tot_new_vram += res["new_vram"]
        if res["changed"]:
            resized_glbs += 1
            resized_imgs += res["images_resized"]
            rel = glb.relative_to(root)
            print(
                f"  [{cap:4d}] {str(rel):42s} "
                f"{res['orig_disk']/1e6:6.2f} -> {res['new_disk']/1e6:5.2f} MB disk | "
                f"{res['orig_vram']/1e6:6.1f} -> {res['new_vram']/1e6:5.1f} MB VRAM ({res['images_resized']} imgs)",
                flush=True,
            )

    for png in terrain_pngs:
        res = optimize_standalone_png(png, TERRAIN_TARGET_SIZE, dry_run=args.dry_run)
        tot_orig_disk += res["orig_disk"]
        tot_new_disk += res["new_disk"]
        tot_orig_vram += res["orig_vram"]
        tot_new_vram += res["new_vram"]
        if res["changed"]:
            resized_imgs += 1
            rel = png.relative_to(root)
            print(
                f"  [{TERRAIN_TARGET_SIZE:4d}] {str(rel):42s} "
                f"{res['orig_disk']/1e6:6.2f} -> {res['new_disk']/1e6:5.2f} MB disk | "
                f"{res['orig_vram']/1e6:6.1f} -> {res['new_vram']/1e6:5.1f} MB VRAM (terrain)",
                flush=True,
            )

    print("=========================================================================", flush=True)
    print(f"[optimize_vram] Complete in {time.time() - t0:.1f}s (dry_run={args.dry_run})", flush=True)
    print(f"  GLBs processed : {len(glb_files)} ({hero_cnt} hero @1024px, {std_cnt} std @512px) | {resized_glbs} modified, {resized_imgs} textures resized", flush=True)
    print(f"  Disk footprint : {tot_orig_disk / (1024*1024):.1f} MB -> {tot_new_disk / (1024*1024):.1f} MB ({(1 - tot_new_disk/max(tot_orig_disk,1))*100:.1f}% saved)", flush=True)
    print(f"  WebGL VRAM est : {tot_orig_vram / (1024*1024):.1f} MB -> {tot_new_vram / (1024*1024):.1f} MB ({(1 - tot_new_vram/max(tot_orig_vram,1))*100:.1f}% saved)", flush=True)
    print("=========================================================================", flush=True)


if __name__ == "__main__":
    main()
