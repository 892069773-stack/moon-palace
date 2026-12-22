#!/usr/bin/env python3
"""
Reference V2 Asset: Tang Imperial Palace Column (`palace/column_a`)
===================================================================
Demonstrates the complete High-Poly -> Low-Poly -> Baked Normal/ORM/BaseColor -> GLB
pipeline using `tools/blender/lib` for Black Myth: Wukong / Ghost of Tsushima fidelity.

Canonical dimensions (glTF Y-up metres, base strictly at Y=0, centered X/Z):
  - Total height  : 10.00 m  (scale Y by desired totalH / 10.0)
  - Shaft diameter:  1.10 m  (scale X/Z by desired diameter / 1.10)
  - Plinth width  :  1.86 m  square chamfered Hanbaiyu marble slab

Sculpted architectural components (high-poly ~120k+ tris -> baked ~3,400 tris):
  1. Square chamfered Hanbaiyu white-marble plinth slab (古镜方座, y=0.00..0.38)
     with recessed waist groove (束腰), corner leaf reliefs, and chipped stone edges
  2. Carved Tang lotus-drum pedestal (覆盆莲瓣柱础, y=0.36..0.94)
     with 16 overlapping sculpted lotus petals (midrib + curled tips) + 32-bead pearl ring
  3. Patinated cast bronze damp-collar sleeve (铜箍, y=0.92..1.10)
     with twin raised lip beads and 16 hammered bronze rivets
  4. Tang entasis cinnabar-lacquered timber shaft (卷杀檐柱, y=1.06..9.60)
     with authentic convex entasis taper, vertical stave seams, subtle surface erosion,
     and aged weathered lacquer cracking
  5. Upper necking moulding (柱头卷杀), beaded bronze reinforcement strap with rivets,
     and chamfered tenon capital seating block (y=9.52..10.00)

Usage:
  /Applications/Blender.app/Contents/MacOS/Blender -b --python tools/blender/lib/cli.py -- \
      palace/column_a --tex-size 2048 --samples 24 --preview --preview-base
"""

import math
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Matrix, Vector

# Allow direct execution OR invocation via tools/blender/lib/cli.py
BLENDER_TOOLS_DIR = Path(__file__).resolve().parents[2]
if str(BLENDER_TOOLS_DIR) not in sys.path:
    sys.path.insert(0, str(BLENDER_TOOLS_DIR))

from lib import bake, geo, materials  # noqa: E402

REPO_ROOT = BLENDER_TOOLS_DIR.parents[1]
DEFAULT_OUT_GLB = REPO_ROOT / "public" / "assets" / "palace" / "column_a.glb"


def _make_lotus_petal(name: str, z_base: float, r_inner: float, r_outer: float, height: float, width_ang: float, col, mat):
    """Sculpt one curved Tang lotus petal (覆莲瓣) with central ridge, upturned tip, and crisp bevelled flanks."""
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()

    # Parametric grid: u across petal width [-1,1], v along petal profile [0=top collar -> 1=bottom hem]
    nu, nv = 9, 10
    grid = []
    for iv in range(nv):
        v = iv / (nv - 1)
        # Outward curve (覆盆 belly) with gently upturned sculpted tip near bottom hem
        belly = math.sin(v * math.pi * 0.85)
        tip_curl = 0.025 * math.sin(max(0.0, (v - 0.72) / 0.28) * math.pi)
        r_mid = r_inner + (r_outer - r_inner) * (v ** 0.78) + 0.048 * belly + tip_curl
        z_mid = z_base + height * (1.0 - v)

        # Petal angular width narrows at top & tapers cleanly to pointed tip at bottom
        w_v = math.sin(max(0.05, min(0.98, v)) * math.pi * 0.92) ** 0.72
        row = []
        for iu in range(nu):
            u = -1.0 + 2.0 * (iu / (nu - 1))
            au = abs(u)
            ang = u * width_ang * 0.52 * w_v
            # Raised central spine ridge + pillowed convex petal lobes + tucked edges
            spine = 0.024 * math.exp(-((au / 0.22) ** 2)) * math.sin(v * math.pi)
            lobe = 0.022 * (1.0 - au * au) * math.sin(v * math.pi * 0.95)
            r = r_mid + spine + lobe - 0.028 * (au ** 3)
            z = z_mid - 0.012 * (au * au) * (1.0 - 0.5 * v)
            row.append(bm.verts.new((r * math.cos(ang), r * math.sin(ang), z)))
        grid.append(row)

    for iv in range(nv - 1):
        for iu in range(nu - 1):
            bm.faces.new((grid[iv][iu], grid[iv + 1][iu], grid[iv + 1][iu + 1], grid[iv][iu + 1]))

    # Give thickness by extruding inward slightly toward Z axis
    faces_orig = list(bm.faces)
    ret = bmesh.ops.extrude_face_region(bm, geom=faces_orig)
    ext_verts = [g for g in ret["geom"] if isinstance(g, bmesh.types.BMVert)]
    for vtx in ext_verts:
        rad = Vector((vtx.co.x, vtx.co.y, 0.0))
        if rad.length > 1e-4:
            vtx.co -= rad.normalized() * 0.045
            vtx.co.z -= 0.008

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    geo.link_object(obj, col)
    geo.assign_material(obj, mat)
    geo.add_subsurf(obj, levels=1, apply=True)
    geo.shade_smooth_auto(obj, 42.0)
    return obj


def _make_uv_sphere(name: str, radius: float, center: tuple[float, float, float], scale_xyz=(1.0, 1.0, 1.0), segs=16, rings=10, col=None, mat=None):
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=radius)
    sx, sy, sz = scale_xyz
    bmesh.ops.scale(bm, vec=Vector((sx, sy, sz)), verts=bm.verts)
    bmesh.ops.translate(bm, vec=Vector(center), verts=bm.verts)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    geo.link_object(obj, col)
    if mat is not None:
        geo.assign_material(obj, mat)
    geo.shade_smooth_auto(obj, 50.0)
    return obj


def build_highpoly(col):
    """Build all high-poly architectural components of Tang Imperial Palace Column `column_a`."""
    mat_marble = materials.white_marble(variant="carved", scale=1.15)
    mat_lacquer = materials.cinnabar_lacquer(variant="column", scale=1.0)
    mat_bronze = materials.bronze_patina(variant="burner", scale=1.4)
    mat_timber = materials.aged_timber(variant="dark", scale=1.2)

    parts = []

    # ------------------------------------------------------------------
    # 1. Square Chamfered Hanbaiyu Marble Plinth Slab (古镜方座, z=0.00..0.38)
    # ------------------------------------------------------------------
    # Lower foot slab (1.86 x 1.86 x 0.16)
    plinth_bot = geo.make_bevelled_box(
        "PlinthBot", (1.86, 1.86, 0.16), center=(0.0, 0.0, 0.08),
        bevel_width=0.028, bevel_segments=3, subdiv_cuts=4, collection=col, mat=mat_marble,
    )
    geo.chip_edges(plinth_bot, strength=0.016, scale=3.2, seed=1)
    parts.append(plinth_bot)

    # Recessed waist (束腰, 1.72 x 1.72 x 0.10, z=0.15..0.25) with vertical relief ribs
    plinth_waist = geo.make_bevelled_box(
        "PlinthWaist", (1.72, 1.72, 0.11), center=(0.0, 0.0, 0.205),
        bevel_width=0.015, bevel_segments=2, subdiv_cuts=3, collection=col, mat=mat_marble,
    )
    parts.append(plinth_waist)

    # 4 recessed waist corner/center carved marble studs (束腰间柱) on each face
    for side in range(4):
        ang = side * (math.pi * 0.5)
        rot = Matrix.Rotation(ang, 4, "Z")
        for u in (-0.58, 0.0, 0.58):
            p = rot @ Vector((u, 0.875, 0.205))
            stud = geo.make_bevelled_box(
                f"WaistStud_{side}_{u:.1f}", (0.14, 0.055, 0.115), center=(p.x, p.y, p.z),
                bevel_width=0.012, bevel_segments=2, collection=col, mat=mat_marble,
            )
            stud.rotation_euler = (0.0, 0.0, ang)
            geo.apply_transforms(stud)
            parts.append(stud)

    # Upper cornice slab (1.82 x 1.82 x 0.13, z=0.25..0.38) with carved chamfer & corner leaf scrolls
    plinth_top = geo.make_bevelled_box(
        "PlinthTop", (1.82, 1.82, 0.13), center=(0.0, 0.0, 0.315),
        bevel_width=0.032, bevel_segments=4, subdiv_cuts=4, collection=col, mat=mat_marble,
    )
    geo.chip_edges(plinth_top, strength=0.014, scale=3.6, seed=2)
    parts.append(plinth_top)

    # 4 carved corner leaf guards (角叶) gripping the upper slab corners
    corner_leaf = geo.make_bevelled_box(
        "CornerLeaf", (0.28, 0.28, 0.075), center=(0.74, 0.74, 0.395),
        bevel_width=0.025, bevel_segments=3, collection=col, mat=mat_marble,
    )
    corner_leaf.rotation_euler = (0.0, 0.0, math.radians(45.0))
    geo.apply_transforms(corner_leaf)
    parts.append(geo.radial_array(corner_leaf, count=4, axis="Z", merge=True))

    # ------------------------------------------------------------------
    # 2. Carved Tang Lotus-Drum Pedestal (覆盆莲瓣柱础, z=0.36..0.94)
    # ------------------------------------------------------------------
    drum_profile = [
        (0.89, 0.35),   # wide bevelled seating foot eliminates 90° concave bake slivers
        (0.88, 0.385),
        (0.85, 0.415),
        (0.82, 0.45),
        (0.79, 0.50),
        (0.75, 0.60),
        (0.69, 0.71),
        (0.63, 0.79),
        (0.60, 0.84),
        (0.635, 0.875),  # crisp carved torus lip (颈线)
        (0.60, 0.91),
        (0.575, 0.945),
    ]
    drum = geo.lathe_profile("LotusDrumCore", drum_profile, segments=64, collection=col, mat=mat_marble)
    geo.displace_procedural(drum, strength=0.006, scale=0.22, tex_type="CLOUDS", apply=True)
    parts.append(drum)

    # 16 sculpted overlapping Tang lotus petals wrapping the drum belly
    petal_main = _make_lotus_petal(
        "LotusPetalMain", z_base=0.41, r_inner=0.615, r_outer=0.815,
        height=0.42, width_ang=(2.0 * math.pi / 16.0) * 0.96, col=col, mat=mat_marble,
    )
    parts.append(geo.radial_array(petal_main, count=16, axis="Z", merge=True))

    # 16 secondary smaller interstitial petal tips peeking between the main petals (double-tier 莲瓣!)
    petal_sub = _make_lotus_petal(
        "LotusPetalSub", z_base=0.395, r_inner=0.66, r_outer=0.83,
        height=0.28, width_ang=(2.0 * math.pi / 16.0) * 0.68, col=col, mat=mat_marble,
    )
    petal_sub.rotation_euler = (0.0, 0.0, math.pi / 16.0)
    geo.apply_transforms(petal_sub)
    parts.append(geo.radial_array(petal_sub, count=16, axis="Z", merge=True))

    # 32 carved stone pearl beads (连珠纹) circling the upper drum collar at z=0.875
    pearl = _make_uv_sphere("PearlBead", radius=0.032, center=(0.625, 0.0, 0.875), scale_xyz=(0.75, 1.0, 0.9), col=col, mat=mat_marble)
    parts.append(geo.radial_array(pearl, count=32, axis="Z", merge=True))

    # ------------------------------------------------------------------
    # 3. Patinated Cast Bronze Damp-Collar Sleeve + Rivets (铜箍, z=0.92..1.14)
    # ------------------------------------------------------------------
    collar_profile = [
        (0.565, 0.92),
        (0.592, 0.935),  # lower beaded bronze lip
        (0.595, 0.955),
        (0.576, 0.975),
        (0.574, 1.085),
        (0.592, 1.105),  # upper beaded bronze lip
        (0.590, 1.125),
        (0.562, 1.142),
    ]
    collar = geo.lathe_profile("BronzeBaseCollar", collar_profile, segments=64, collection=col, mat=mat_bronze)
    parts.append(collar)

    rivet = _make_uv_sphere("BronzeRivet", radius=0.022, center=(0.582, 0.0, 1.03), scale_xyz=(0.65, 1.0, 1.0), segs=12, rings=8, col=col, mat=mat_bronze)
    parts.append(geo.radial_array(rivet, count=16, axis="Z", merge=True))

    # ------------------------------------------------------------------
    # 4. Tang Entasis Cinnabar-Lacquered Shaft (卷杀檐柱, z=1.10..9.56)
    # ------------------------------------------------------------------
    # Authentic Tang entasis: subtle convex swell up to 1/3 height, tapering gracefully near top
    z0, z1 = 1.10, 9.56
    r_base = 0.560
    r_mid = 0.568
    r_top = 0.495
    n_rings = 44
    shaft_pts = []
    for i in range(n_rings):
        t = i / (n_rings - 1)
        z = z0 + (z1 - z0) * t
        if t < 0.28:
            u = t / 0.28
            r = r_base + (r_mid - r_base) * math.sin(u * math.pi * 0.5)
        else:
            u = (t - 0.28) / 0.72
            # Smooth Tang 卷杀 cubic curve tapering more noticeably in upper third
            r = r_mid - (r_mid - r_top) * (u ** 1.55)
        # Subtle carved double astragal groove near lower & upper shaft ends
        if 0.025 < t < 0.036 or 0.955 < t < 0.968:
            r -= 0.012
        shaft_pts.append((r, z))

    shaft = geo.lathe_profile("ColumnShaft", shaft_pts, segments=64, cap_bottom=True, cap_top=True, collection=col, mat=mat_lacquer)

    # Add subtle sculptural vertical timber stave seams & hand-planed organic irregularities
    bm = bmesh.new()
    bm.from_mesh(shaft.data)
    for v in bm.verts:
        rad = math.hypot(v.co.x, v.co.y)
        if rad < 0.2:
            continue
        ang = math.atan2(v.co.y, v.co.x)
        # 12 subtle timber stave joinery flutes / shrinkage checks
        stave = abs(math.sin(ang * 6.0))
        groove = -0.0045 * (1.0 - min(1.0, stave / 0.07))
        # Very faint organic warp/hand-dressed wood undulation
        warp = 0.0035 * math.sin(v.co.z * 1.9 + ang * 2.0) * math.cos(v.co.z * 0.7 - ang * 3.0)
        scale_r = (rad + groove + warp) / rad
        v.co.x *= scale_r
        v.co.y *= scale_r
    bm.normal_update()
    bm.to_mesh(shaft.data)
    bm.free()
    shaft.data.update()
    geo.displace_procedural(shaft, strength=0.005, scale=0.32, tex_type="STUCCI", apply=True)
    parts.append(shaft)

    # ------------------------------------------------------------------
    # 5. Upper Necking Collar, Bronze Cap Strap & Capital Seating Block (z=9.50..10.00)
    # ------------------------------------------------------------------
    neck_profile = [
        (0.492, 9.48),
        (0.525, 9.52),   # astragal ring (柱头项圈)
        (0.528, 9.56),
        (0.502, 9.60),
        (0.505, 9.74),
        (0.535, 9.78),   # bronze reinforcing collar
        (0.538, 9.83),
        (0.490, 9.86),
    ]
    neck = geo.lathe_profile("TopBronzeCollar", neck_profile, segments=64, collection=col, mat=mat_bronze)
    parts.append(neck)

    top_rivet = _make_uv_sphere("TopRivet", radius=0.018, center=(0.514, 0.0, 9.67), scale_xyz=(0.65, 1.0, 1.0), segs=12, rings=8, col=col, mat=mat_bronze)
    parts.append(geo.radial_array(top_rivet, count=12, axis="Z", merge=True))

    # Dark aged timber cap block (普拍枋/栌斗 seat, z=9.84..10.00)
    cap_block = geo.make_bevelled_box(
        "CapitalSeatBlock", (1.16, 1.16, 0.16), center=(0.0, 0.0, 9.92),
        bevel_width=0.022, bevel_segments=3, collection=col, mat=mat_timber,
    )
    parts.append(cap_block)

    # Normalize strictly so min Z = 0.0, centered X/Y
    geo.normalize_asset(parts, center_xz=True, ground_y=True)
    return parts


def build_lowpoly(high_parts, col, target_tris: int = 3400):
    """
    Build a clean, tight-silhouette low-poly game mesh specifically shaped to capture
    the plinth chamfers, lotus drum curve, bronze collars, and entasis shaft cleanly
    with ZERO raycast misses during High->Low baking (~3,400 tris, 1 draw call).
    """
    # Clean square chamfered plinth base cage + smooth revolved body cage -> union/decimate
    # Using decimated high-poly ensures exact geometric conformity around lotus petals & corner leaves!
    low = geo.make_lowpoly_copy(
        high_parts,
        target_tris=target_tris,
        name="palace_column_a",
        weld_dist=0.002,
        smooth_angle_deg=44.0,
        collection=col,
    )
    geo.smart_uv_unwrap(low, angle_deg=64.0, island_margin=0.012, method="SMART")
    return low


def build(
    out_glb: Path = DEFAULT_OUT_GLB,
    tex_size: int = 2048,
    ao_samples: int = 16,
    target_tris: int = 3400,
    meshopt: bool = False,
    save_textures_dir: Path | None = None,
    device: str = "CPU",
):
    geo.reset_scene()
    col_hi = geo.new_collection("HighPoly")
    col_lo = geo.new_collection("LowPoly")

    print("[palace/column_a] Sculpting high-poly Tang imperial column...", flush=True)
    high_parts = build_highpoly(col_hi)
    hi_tris = sum(geo.mesh_tri_count(o) for o in high_parts)
    print(f"[palace/column_a] High-poly ready: {len(high_parts)} parts, {hi_tris:,} tris", flush=True)

    print(f"[palace/column_a] Generating UV-unwrapped low-poly (~{target_tris:,} tris)...", flush=True)
    low_obj = build_lowpoly(high_parts, col_lo, target_tris=target_tris)
    lo_tris = geo.mesh_tri_count(low_obj)
    print(f"[palace/column_a] Low-poly ready: {lo_tris:,} tris", flush=True)

    # Bake High -> Low (Normal OpenGL +Y, BaseColor, packed ORM)
    bake.bake_high_to_low(
        high_objs=high_parts,
        low_obj=low_obj,
        name="palace_column_a",
        tex_size=tex_size,
        ao_samples=ao_samples,
        normal_samples=4,
        data_samples=2,
        cage_extrusion=0.022,
        max_ray_distance=0.0,  # unlimited ray distance + automatic concave ray-miss inpainting
        margin=24,
        cavity_strength=0.35,
        save_textures_dir=save_textures_dir,
        device=device,
    )

    # Export clean GLB
    return bake.export_asset_glb([low_obj], out_path=out_glb, meshopt=meshopt)


if __name__ == "__main__":
    build()
