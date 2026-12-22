#!/usr/bin/env python3
"""
Unified V2 Asset Build CLI — 广寒 · 月下宫殿
============================================
Runs any V2 Blender asset generator under `tools/blender/assets/<zone>/<asset>.py`
(or an entire zone) with consistent `--tex-size`, `--samples`, `--preview`, `--meshopt` flags.

Usage:
  /Applications/Blender.app/Contents/MacOS/Blender -b --python tools/blender/lib/cli.py -- palace/column_a
  /Applications/Blender.app/Contents/MacOS/Blender -b --python tools/blender/lib/cli.py -- palace/column_a --tex-size 2048 --preview
  /Applications/Blender.app/Contents/MacOS/Blender -b --python tools/blender/lib/cli.py -- --zone palace
"""

import argparse
import importlib.util
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[3]
ASSETS_SRC_DIR = REPO_ROOT / "tools" / "blender" / "assets"
PUBLIC_ASSETS_DIR = REPO_ROOT / "public" / "assets"
RENDERS_DIR = REPO_ROOT / "renders" / "assets"

# Ensure tools/blender is on sys.path so `from lib import ...` works in every asset script
BLENDER_TOOLS_DIR = REPO_ROOT / "tools" / "blender"
if str(BLENDER_TOOLS_DIR) not in sys.path:
    sys.path.insert(0, str(BLENDER_TOOLS_DIR))

from lib.preview import render_asset_preview  # noqa: E402


def run_asset_script(script_path: Path, args):
    rel = script_path.relative_to(ASSETS_SRC_DIR).with_suffix("")
    asset_id = rel.as_posix()
    default_out = PUBLIC_ASSETS_DIR / f"{asset_id}.glb"
    out_glb = args.output.resolve() if args.output else default_out

    print(f"\n[cli] Building asset '{asset_id}' ({script_path}) -> {out_glb}", flush=True)
    spec = importlib.util.spec_from_file_location(f"asset_{rel.stem}", script_path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)

    if hasattr(mod, "build"):
        import inspect
        kw = dict(
            out_glb=out_glb,
            tex_size=args.tex_size,
            ao_samples=args.samples,
            meshopt=args.meshopt,
            save_textures_dir=(REPO_ROOT / "exports" / "textures" / asset_id) if args.save_textures else None,
        )
        sig = inspect.signature(mod.build)
        if "device" in sig.parameters:
            kw["device"] = args.device
        res = mod.build(**kw)
    elif hasattr(mod, "main"):
        res = mod.main()
    else:
        raise RuntimeError(f"{script_path} must expose build(out_glb, tex_size, ao_samples, ...) or main()")

    final_glb = Path(res) if isinstance(res, (str, Path)) else out_glb
    if args.preview and final_glb.exists():
        preview_full = RENDERS_DIR / f"{asset_id.replace('/', '_')}_full.png"
        render_asset_preview(final_glb, preview_full, res=1024, samples=48)
        if args.preview_base:
            preview_base = RENDERS_DIR / f"{asset_id.replace('/', '_')}_base.png"
            render_asset_preview(final_glb, preview_base, res=1024, samples=48, focus_z_frac=(0.0, 0.22))
    return final_glb


def parse_args():
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []

    p = argparse.ArgumentParser(description="Build & bake V2 Blender assets to public/assets/<zone>/<asset>.glb.")
    p.add_argument("asset", nargs="?", help="Asset id like 'palace/column_a' (matches tools/blender/assets/<id>.py).")
    p.add_argument("--zone", type=str, help="Build all asset scripts under tools/blender/assets/<zone>/*.py.")
    p.add_argument("--output", "-o", type=Path, default=None, help="Optional custom output GLB path.")
    p.add_argument("--tex-size", type=int, default=2048, help="Baked texture resolution (2048 hero, 1024 small prop).")
    p.add_argument("--samples", type=int, default=12, help="Cycles AO bake samples (default 12 on fast CPU).")
    p.add_argument("--device", choices=["CPU", "GPU"], default="CPU", help="Cycles bake device (CPU avoids Metal compile stalls).")
    p.add_argument("--meshopt", action="store_true", help="Enable glTF Meshopt compression on export.")
    p.add_argument("--save-textures", action="store_true", help="Also save baked PNGs to exports/textures/<id>/.")
    p.add_argument("--preview", action="store_true", help="Render 1024x1024 moonlit preview PNG to renders/assets/.")
    p.add_argument("--preview-base", action="store_true", help="Also render lower-22% base detail close-up preview.")
    return p.parse_args(argv)


def main():
    args = parse_args()
    if args.zone:
        zdir = ASSETS_SRC_DIR / args.zone
        if not zdir.exists():
            raise SystemExit(f"Zone asset dir not found: {zdir}")
        scripts = sorted(p for p in zdir.glob("*.py") if not p.name.startswith("_"))
        for sc in scripts:
            run_asset_script(sc, args)
        return

    if not args.asset:
        raise SystemExit("Pass <zone>/<asset> (e.g. palace/column_a) or --zone <zone>.")

    target = ASSETS_SRC_DIR / f"{args.asset}.py"
    if not target.exists():
        raise SystemExit(f"Asset script not found: {target}")
    run_asset_script(target, args)


if __name__ == "__main__":
    main()
