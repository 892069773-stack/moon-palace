# ============================================================================
#  tools/blender/assets/plaza/build_pool_coping.py
#  Generates High->Low baked carved Hanbaiyu white-marble 月池 (Moon Pool) coping:
#    1) public/assets/plaza/pool_coping_straight.glb (~1.8k tris, 1K Normal/ORM/Base)
#       Canonical 8.0m modular stepped marble coping along X (water side = +Y in
#       Blender / -Z in Three.js; plaza side = -Y in Blender / +Z in Three.js),
#       with bevelled stone block joints every 2m, overhanging waterline shadow lip,
#       carved cloud-wave (云水纹) relief frieze, and subtle stone erosion!
#    2) public/assets/plaza/pool_coping_corner.glb (~2.6k tris, 1K Normal/ORM/Base)
#       Sculpted chamfer-corner marble pier with bevelled Sumeru plinth, recessed
#       cloud-medallion shaft, and 3D double-lotus bud finial capping all 8 pool corners!
#  Run: /Applications/Blender.app/Contents/MacOS/Blender -b --python tools/blender/assets/plaza/build_pool_coping.py
# ============================================================================
import os
import sys
import math
import bpy
import bmesh
from mathutils import Vector, Matrix

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _plaza_bake import (
    reset_scene,
    add_bevel,
    add_stone_displace,
    apply_all_modifiers,
    join_objects,
    set_smooth_weighted,
    mat_carved_marble,
    make_decimated_low,
    bake_and_export_glb,
)


def make_obj(name, bm, mat):
    mesh = bpy.data.meshes.new(name)
    bm.normal_update(); bm.to_mesh(mesh); bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    set_smooth_weighted(obj)
    return obj


def make_box(name, sx, sy, sz, cx, cy, cz, mat, bevel_w=0.018):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, verts=bm.verts, vec=(sx, sy, sz))
    bmesh.ops.translate(bm, verts=bm.verts, vec=(cx, cy, cz))
    ob = make_obj(name, bm, mat)
    if bevel_w > 0:
        add_bevel(ob, width=bevel_w, segments=2, angle_deg=28.0)
    return ob


def make_lathe(name, profile, segs, mat, cx=0, cy=0, z0=0):
    bm = bmesh.new()
    rings = []
    for r, zh in profile:
        row = []
        for i in range(segs):
            a = (i / segs) * math.tau
            row.append(bm.verts.new((cx + math.cos(a) * r, cy + math.sin(a) * r, z0 + zh)))
        rings.append(row)
    for k in range(len(rings) - 1):
        for i in range(segs):
            ni = (i + 1) % segs
            bm.faces.new((rings[k][i], rings[k][ni], rings[k + 1][ni], rings[k + 1][i]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return make_obj(name, bm, mat)


def build_straight_coping():
    """Canonical 8.0m carved white-marble pool coping block along X.
    Blender +Y -> Three.js -Z (inner water side); Blender -Y -> Three.js +Z (outer plaza side).
    """
    reset_scene()
    m = mat_carved_marble("PoolCopingMarble")
    L = 8.0
    parts = []

    # 4 individually bevelled 2.0m masonry courses along the 8.0m span so stone joints catch moonlight!
    n_blocks = 4
    blk_l = L / n_blocks
    joint = 0.022
    for i in range(n_blocks):
        cx = -L * 0.5 + (i + 0.5) * blk_l
        bl = blk_l - joint

        # 1) Lower outer plaza apron step (z = 0.00..0.15, y = -2.18..0.00)
        parts.append(make_box(f"Apron_{i}", bl, 2.18, 0.15, cx, -1.09, 0.075, m, 0.022))

        # 2) Inner water basin submerged riser curb (z = -0.20..0.15, y = -0.35..0.02)
        parts.append(make_box(f"WaterWall_{i}", bl, 0.37, 0.35, cx, -0.165, -0.025, m, 0.016))

        # 3) Main carved coping slab overhanging water by 0.18m (z = 0.15..0.32, y = -1.42..+0.18)
        parts.append(make_box(f"MainCoping_{i}", bl, 1.60, 0.17, cx, -0.62, 0.235, m, 0.024))

        # 4) Upper bevelled crown lip with subtle inner drip-groove (z = 0.32..0.40, y = -1.16..-0.04)
        parts.append(make_box(f"CrownLip_{i}", bl, 1.12, 0.08, cx, -0.60, 0.36, m, 0.020))

        # 5) Carved outer cloud-scroll relief bosses (云水纹) along main coping front face (y = -1.43)
        for ox in (-0.52, 0.0, 0.52):
            bm = bmesh.new()
            bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0)
            bmesh.ops.scale(bm, verts=bm.verts, vec=(0.20, 0.036, 0.048))
            bmesh.ops.translate(bm, verts=bm.verts, vec=(cx + ox, -1.425, 0.235))
            parts.append(make_obj(f"OuterCloud_{i}_{ox}", bm, m))

        # 6) Subtle carved inner waterline wave bosses facing the reflecting pool (y = +0.185)
        for ox in (-0.48, 0.48):
            bm = bmesh.new()
            bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0)
            bmesh.ops.scale(bm, verts=bm.verts, vec=(0.22, 0.032, 0.042))
            bmesh.ops.translate(bm, verts=bm.verts, vec=(cx + ox, 0.185, 0.24))
            parts.append(make_obj(f"InnerWave_{i}_{ox}", bm, m))

    high = join_objects(parts, "PoolCopingStraightHigh")
    sub = high.modifiers.new("Sub", "SUBSURF")
    sub.subdivision_type = "SIMPLE"
    sub.levels = 1
    add_stone_displace(high, strength=0.010, scale=0.55, name="CopingChip", depth=2)
    apply_all_modifiers(high)

    low = make_decimated_low(high, target_tris=2000, name="plaza_pool_coping_straight")
    bake_and_export_glb(high, low, "pool_coping_straight", tex_size=1024, cage_ext=0.09, ray_dist=0.22)


def build_corner_boss():
    """Sculpted white-marble octagonal-chamfer corner pier & double-lotus finial capping each pool corner."""
    reset_scene()
    m = mat_carved_marble("PoolCornerMarble")
    parts = []

    # Stepped bevelled marble pedestal base (z = 0..0.46) with wide apron pad sealing miter corner cleanly!
    parts.append(make_box("CApron", 2.05, 2.05, 0.155, 0, -0.25, 0.0775, m, 0.024))
    parts.append(make_box("CBase1", 1.38, 1.38, 0.18, 0, 0, 0.16, m, 0.026))
    parts.append(make_box("CBase2", 1.08, 1.08, 0.24, 0, 0, 0.32, m, 0.022))
    parts.append(make_box("CCollar", 0.88, 0.88, 0.10, 0, 0, 0.48, m, 0.018))

    # Recessed carved cloud medallions on all 4 vertical faces of CBase2
    for s in (-1, 1):
        for axis in (0, 1):
            bm = bmesh.new()
            bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0)
            if axis == 0:
                bmesh.ops.scale(bm, verts=bm.verts, vec=(0.045, 0.26, 0.075))
                bmesh.ops.translate(bm, verts=bm.verts, vec=(s * 0.535, 0, 0.30))
            else:
                bmesh.ops.scale(bm, verts=bm.verts, vec=(0.26, 0.045, 0.075))
                bmesh.ops.translate(bm, verts=bm.verts, vec=(0, s * 0.535, 0.30))
            parts.append(make_obj(f"CMed_{axis}_{s}", bm, m))

    # Sculpted double-lotus bowl + lotus pearl bud finial (z = 0.50..1.04)
    lotus_prof = [
        (0.02, 0.00), (0.38, 0.04), (0.42, 0.12), (0.28, 0.20),
        (0.40, 0.30), (0.34, 0.36), (0.20, 0.42), (0.24, 0.50),
        (0.18, 0.58), (0.08, 0.65), (0.01, 0.69),
    ]
    parts.append(make_lathe("CLotusCore", lotus_prof, 16, m, 0, 0, 0.50))
    for i in range(8):
        a = (i / 8.0) * math.tau
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0)
        bmesh.ops.scale(bm, verts=bm.verts, vec=(0.095, 0.14, 0.17))
        m_rot = Matrix.Rotation(a, 4, "Z") @ Matrix.Translation((0.32, 0, 0.72)) @ Matrix.Rotation(0.32, 4, "Y")
        bmesh.ops.transform(bm, matrix=m_rot, verts=bm.verts)
        parts.append(make_obj(f"CPetal_{i}", bm, m))

    high = join_objects(parts, "PoolCornerHigh")
    sub = high.modifiers.new("Sub", "SUBSURF")
    sub.subdivision_type = "SIMPLE"
    sub.levels = 1
    add_stone_displace(high, strength=0.010, scale=0.35, name="CornerChip", depth=2)
    apply_all_modifiers(high)

    low = make_decimated_low(high, target_tris=2400, name="plaza_pool_coping_corner")
    bake_and_export_glb(high, low, "pool_coping_corner", tex_size=1024, cage_ext=0.09, ray_dist=0.22)


if __name__ == "__main__":
    build_straight_coping()
    build_corner_boss()
