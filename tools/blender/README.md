# Blender Pipelines — 广寒 · 月下宫殿

Headless Blender **5.2.1 LTS** (`/Applications/Blender.app/Contents/MacOS/Blender`) workflows for:
1. **V2 Fidelity Asset Pipeline** (`tools/blender/lib/**` + `src/assets/loader.js`) — author high-poly architectural/prop modules in Python, bake 2K Normal (OpenGL +Y) + packed ORM (R=AO·cavity, G=rough, B=metal) + BaseColor to low-poly GLBs in `public/assets/<zone>/<asset>.glb`, and instance in Three.js via `ctx.assets`.
2. **Tripo GLB Prep** (`prep_tripo.py`) — clean, orient, decimate, and downscale raw Tripo3D models locally (no paid Tripo retopo/decimate credits needed).
3. **Cinematic Poster Render** (`render_poster.py`) — import the exported live Three.js scene into Cycles (Metal GPU), rebuild physically-based materials + moonlit atmosphere, and render 4K stills.

---

## V2 Asset Pipeline (`tools/blender/lib/**` + `ctx.assets`)

### Quick Build & Preview CLI
```bash
# Build + bake 2K maps + render 1024px moonlit preview for any asset in tools/blender/assets/<zone>/<asset>.py
/Applications/Blender.app/Contents/MacOS/Blender -b --python tools/blender/lib/cli.py -- \
  palace/column_a --tex-size 2048 --samples 24 --preview --preview-base

# Build all asset scripts in a zone
/Applications/Blender.app/Contents/MacOS/Blender -b --python tools/blender/lib/cli.py -- --zone palace --tex-size 2048
```

### Authoring a Zone Asset (`tools/blender/assets/<zone>/<name>.py`)
```python
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from lib import geo, materials, bake

def build(out_glb, tex_size=2048, ao_samples=24, meshopt=False, save_textures_dir=None):
    geo.reset_scene()
    col_hi, col_lo = geo.new_collection("High"), geo.new_collection("Low")
    mat_marble = materials.white_marble("carved")   # granite, white_marble, cinnabar_lacquer, qinglv_paint, glazed_tile, bronze_patina, aged_timber, plaster
    # 1) Sculpt high-poly parts with geo.lathe_profile, geo.make_bevelled_box, geo.sweep_profile,
    #    geo.radial_array, geo.add_bevel, geo.add_subsurf, geo.displace_procedural, geo.boolean_carve, geo.chip_edges
    high_parts = [...]
    geo.normalize_asset(high_parts, center_xz=True, ground_y=True)
    # 2) Retopo-lite low-poly + Smart UV unwrap
    low_obj = geo.make_lowpoly_copy(high_parts, target_tris=3400, name="my_asset", collection=col_lo)
    geo.smart_uv_unwrap(low_obj, angle_deg=64.0, island_margin=0.012)
    # 3) Bake Normal (+Y OpenGL) + BaseColor (EMIT-safe for metals!) + packed ORM (R=AO*cavity, G=rough, B=metal)
    bake.bake_high_to_low(high_parts, low_obj, name="my_asset", tex_size=tex_size, ao_samples=ao_samples,
                          cage_extrusion=0.025, max_ray_distance=0.14, save_textures_dir=save_textures_dir)
    # 4) Export Y-up GLB (Draco off, single shared ORM PNG via glTF Material Output)
    return bake.export_asset_glb([low_obj], out_path=out_glb, meshopt=meshopt)
```

### Loading & Instancing in Three.js (`src/assets/loader.js` → `ctx.assets`)
```js
const col = await ctx.assets.load('palace/column_a'); // cached; returns null silently if missing
if (col) {
  const grp = ctx.assets.instanced('palace/column_a', matrices, {
    castShadow: true, receiveShadow: true, occluder: true,
  });
  group.add(grp);
} else {
  // keep existing procedural fallback
}
```
Also available: `ctx.assets.instancedAsync(id, matrices, opts)`, `ctx.assets.clone(id, opts)`, `ctx.assets.preload(ids)`.

---

## A) Tripo GLB Prep (`prep_tripo.py`)

Drop raw Tripo exports into `public/models/raw/<name>.glb`, then run:

```bash
# Single model (auto triangle budget from name)
/Applications/Blender.app/Contents/MacOS/Blender -b --python tools/blender/prep_tripo.py -- moon_goddess

# Batch-process every GLB in public/models/raw/ -> public/models/
/Applications/Blender.app/Contents/MacOS/Blender -b --python tools/blender/prep_tripo.py -- --all
```

### Default Triangle Budgets
| Model Name / Pattern | Target Triangles |
|---|---|
| `moon_goddess` | `60,000` |
| `moon_god` | `60,000` |
| `bearer` / `bearer_*` | `4,000` |
| `petrified_*` | `6,000` |
| *(other)* | `12,000` |

### Useful Flags
- `--faces 8000` — override target triangle count.
- `--max-tex 2048` — downscale embedded textures to ≤ 2048 px (`0` disables downscaling).
- `--source-facing +Z` — raw model forward axis in glTF space (`+Z` default for Tripo; rotates to `-Z` forward).
- `--yaw 90` — extra CCW yaw rotation (degrees) around Y-up.
- `--height 2.0` — optional uniform scale to a target height in metres (feet stay at `y = 0`).
- `--jpeg` — encode opaque textures as JPEG for smaller web GLBs.
- `--input <raw.glb> --output <out.glb>` — custom input/output paths.

### What It Does
1. Imports raw GLB and bakes all transforms/modifiers into a single merged mesh.
2. Welds tiny seam duplicates and removes degenerate faces while preserving loop UVs.
3. Orients Y-up, forward `-Z`, centered on `X = 0, Z = 0`, base/feet grounded at `Y = 0`.
4. Decimates (collapse) to the target triangle budget and recalculates clean outward smooth normals.
5. Downscales textures over `--max-tex` (default 2K) and exports a clean binary GLB.

---

## B) Cinematic Poster Render (`export-scene.js` + `render_poster.py`)

### 1. Export the live Three.js scene (GLB + JSON sidecar)

With the Vite dev server running at `http://127.0.0.1:5173` (which mounts dev-only `POST /__export` from `vite.config.js`):

**Option 1 — Inside Chrome DevTools (`evaluate_script` or Console):**
```js
(await import('/tools/export/export-scene.js')).exportScene()
```

**Option 2 — Headless CLI capture (no manual tab needed):**
```bash
node tools/export/capture_scene.mjs
```

This writes:
- `exports/scene.glb` (binary glTF 2.0 with `EXT_mesh_gpu_instancing` and StandardMaterial fallbacks for custom `ShaderMaterial`s)
- `exports/scene.meta.json` (camera views, moon light dir & visual disc dir, light colors, and per-mesh/per-material PBR tags)

### 2. Render in Blender Cycles (Metal GPU)

```bash
# Quick 1280x720 preview renders (hero + stairsMid)
/Applications/Blender.app/Contents/MacOS/Blender -b --python tools/blender/render_poster.py -- \
  --views hero,stairsMid --res 1280x720 --samples 48

# Full 4K 3840x2160 hero poster renders
/Applications/Blender.app/Contents/MacOS/Blender -b --python tools/blender/render_poster.py -- \
  --views hero,stairsMid --res 3840x2160 --samples 192
```

### Useful Render Flags
- `--glb exports/scene.glb --meta exports/scene.meta.json` — input files (defaults shown).
- `--out-dir renders` — output directory (writes `renders/<view>.png` or `renders/<prefix><view>.png`).
- `--prefix test_` — optional filename prefix (e.g., `test_hero.png`).
- `--exr` — also write 16-bit half-float EXR alongside PNG.
- `--save-blend exports/poster_scene.blend` — save the assembled Blender scene for inspection/tweaking.
- `--fog-density 0.00055` — tune valley mist / volumetric height-fog density.
- `--device GPU|CPU` — defaults to `GPU` (Apple Silicon Metal + OpenImageDenoise).
