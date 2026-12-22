# ============================================================================
#  tools/blender/assets/plaza/build_balustrade.py
#  Generates High->Low baked carved Hanbaiyu white-marble cliff balustrades:
#    1) public/assets/plaza/balustrade_post.glb (~2.2k tris, 1K Normal/ORM/Base)
#       Carved lotus 望柱 post with bevelled plinth, panelled shaft & 3D double-lotus finial
#    2) public/assets/plaza/balustrade_bay.glb  (~3.2k tris, 1K Normal/ORM/Base)
#       6m unit bay (normalized to 1.0m length along X for exact bay scaling) with
#       moulded 地袱 curb, recessed cloud-scroll carved 华板 relief panel, pierced
#       宝瓶 vase balusters, and bevelled rounded 寻杖 handrail!
#    3) public/assets/plaza/balustrade_pier.glb (~3.8k tris, 1K Normal/ORM/Base)
#       Monumental 3.8m stair-arrival terminal 望柱 pillar with carved cloud collar
#       & 3D double-lotus flame-bud finial!
#  Run: /Applications/Blender.app/Contents/MacOS/Blender -b --python tools/blender/assets/plaza/build_balustrade.py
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


def build_post():
    reset_scene()
    m = mat_carved_marble("BalPostMarble")
    parts = []

    # Stepped bevelled base plinth (z = 0..0.28)
    parts.append(make_box("Plinth1", 0.66, 0.66, 0.14, 0, 0, 0.07, m, 0.020))
    parts.append(make_box("Plinth2", 0.54, 0.54, 0.14, 0, 0, 0.21, m, 0.018))
    # Main chamfered square shaft (z = 0.28..1.26) with carved corner framing strips
    parts.append(make_box("ShaftCore", 0.36, 0.36, 0.98, 0, 0, 0.77, m, 0.016))
    for sx in (-0.18, 0.18):
        for sy in (-0.18, 0.18):
            parts.append(make_box(f"ShaftEdge_{sx}_{sy}", 0.08, 0.08, 0.94, sx, sy, 0.77, m, 0.012))
    # Moulded square abacus collar (z = 1.26..1.38)
    parts.append(make_box("Abacus", 0.54, 0.54, 0.12, 0, 0, 1.32, m, 0.020))

    # Carved 3D Double-Lotus Finial (覆莲 + 仰莲 + 莲蕾宝珠, z = 1.38..1.84)
    lotus_prof = [
        (0.02, 0.00), (0.24, 0.03), (0.27, 0.09), (0.18, 0.15),
        (0.29, 0.22), (0.25, 0.27), (0.15, 0.30), (0.19, 0.37),
        (0.16, 0.44), (0.08, 0.50), (0.015, 0.55)
    ]
    parts.append(make_lathe("LotusCore", lotus_prof, 16, m, 0, 0, 1.36))
    # 8 sculpted upward lotus petal lobes encircling the finial bowl
    for i in range(8):
        a = (i / 8.0) * math.tau
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0)
        bmesh.ops.scale(bm, verts=bm.verts, vec=(0.065, 0.095, 0.135))
        m_rot = Matrix.Rotation(a, 4, "Z") @ Matrix.Translation((0.22, 0, 1.56)) @ Matrix.Rotation(0.28, 4, "Y")
        bmesh.ops.transform(bm, matrix=m_rot, verts=bm.verts)
        parts.append(make_obj(f"Petal_{i}", bm, m))

    high = join_objects(parts, "BalPostHigh")
    sub = high.modifiers.new("Sub", "SUBSURF"); sub.subdivision_type = "SIMPLE"; sub.levels = 1
    add_stone_displace(high, strength=0.010, scale=0.35, name="PostChip", depth=2)
    apply_all_modifiers(high)

    low = make_decimated_low(high, target_tris=2200, name="plaza_balustrade_post")
    bake_and_export_glb(high, low, "balustrade_post", tex_size=1024, cage_ext=0.09, ray_dist=0.22)


def build_bay():
    """Author a 5.6 m architectural balustrade bay (scaled to exact bay length in Three.js),
    with moulded 地袱 curb, carved cloud-medallion 华板 panel, pierced 宝瓶 vase balusters,
    and bevelled rounded 寻杖 handrail!"""
    reset_scene()
    m = mat_carved_marble("BalBayMarble")
    L = 5.6  # canonical bay span along X (-L/2 .. +L/2)
    parts = []

    # 1. Moulded bottom stone sill (地袱, z = 0..0.24)
    parts.append(make_box("CurbBot", L, 0.48, 0.14, 0, 0, 0.07, m, 0.020))
    parts.append(make_box("CurbTop", L, 0.36, 0.10, 0, 0, 0.19, m, 0.018))

    # 2. Lower rail & recessed carved relief panel (华板, z = 0.24..0.90)
    parts.append(make_box("LowRail", L, 0.28, 0.11, 0, 0, 0.295, m, 0.016))
    parts.append(make_box("PanelCore", L - 0.06, 0.12, 0.50, 0, 0, 0.60, m, 0.012))

    # Twin recessed carved relief frame bays with sculpted cloud-scroll medallions (卷云纹) on BOTH faces!
    for bx in (-L * 0.25, L * 0.25):
        bw = L * 0.44
        for side_y in (-0.075, 0.075):
            # Carved perimeter molding frame
            parts.append(make_box(f"FrmT_{bx}_{side_y}", bw, 0.05, 0.055, bx, side_y, 0.80, m, 0.010))
            parts.append(make_box(f"FrmB_{bx}_{side_y}", bw, 0.05, 0.055, bx, side_y, 0.40, m, 0.010))
            parts.append(make_box(f"FrmL_{bx}_{side_y}", 0.055, 0.05, 0.42, bx - bw * 0.48, side_y, 0.60, m, 0.010))
            parts.append(make_box(f"FrmR_{bx}_{side_y}", 0.055, 0.05, 0.42, bx + bw * 0.48, side_y, 0.60, m, 0.010))
            # Sculpted central auspicious cloud-ruyi relief medallion (如意云头)
            for ox, oz, rx, rz in [
                (0.0, 0.03, 0.26, 0.13),
                (-0.34, -0.02, 0.20, 0.095),
                ( 0.34, -0.02, 0.20, 0.095),
                (-0.62, -0.05, 0.15, 0.075),
                ( 0.62, -0.05, 0.15, 0.075),
            ]:
                bm = bmesh.new()
                bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0)
                bmesh.ops.scale(bm, verts=bm.verts, vec=(rx, 0.042, rz))
                bmesh.ops.translate(bm, verts=bm.verts, vec=(bx + ox, side_y * 1.08, 0.60 + oz))
                parts.append(make_obj(f"Cloud_{bx}_{side_y}_{ox}", bm, m))

    # Central dividing stile between the two relief panels
    parts.append(make_box("MidStile", 0.18, 0.22, 0.56, 0, 0, 0.60, m, 0.014))

    # 3. Upper waist rail (z = 0.88..0.98) + 6 pierced carved 宝瓶 (vase-shaped) gallery balusters!
    parts.append(make_box("MidRail", L, 0.28, 0.11, 0, 0, 0.90, m, 0.016))
    vase_prof = [
        (0.085, 0.00), (0.065, 0.04), (0.105, 0.11),
        (0.095, 0.17), (0.055, 0.22), (0.085, 0.27)
    ]
    for i in range(6):
        vx = -L * 0.40 + (i / 5.0) * (L * 0.80)
        parts.append(make_lathe(f"Vase_{i}", vase_prof, 10, m, vx, 0, 0.95))

    # 4. Rounded bevelled top handrail (寻杖, z = 1.18..1.34)
    parts.append(make_box("HandrailBase", L, 0.28, 0.08, 0, 0, 1.21, m, 0.015))
    parts.append(make_box("HandrailCap", L, 0.36, 0.12, 0, 0, 1.29, m, 0.032))

    high = join_objects(parts, "BalBayHigh")
    sub = high.modifiers.new("Sub", "SUBSURF"); sub.subdivision_type = "SIMPLE"; sub.levels = 1
    add_stone_displace(high, strength=0.010, scale=0.45, name="BayChip", depth=2)
    apply_all_modifiers(high)

    # Normalize length along X to 1.0m? No: keep canonical 5.6m (Three.js divides bayLen/5.6) so UV aspect stays 1:1!
    low = make_decimated_low(high, target_tris=3400, name="plaza_balustrade_bay")
    bake_and_export_glb(high, low, "balustrade_bay", tex_size=1024, cage_ext=0.09, ray_dist=0.24)


def build_pier():
    """Monumental 3.9m stair-arrival terminal pillar (望柱) with Sumeru plinth, octagonal carved
    shaft, pierced cloud-scroll collar, and sculpted 3D double-lotus pearl finial!"""
    reset_scene()
    m = mat_carved_marble("BalPierMarble")
    parts = []
    parts.append(make_box("PBase1", 1.44, 1.44, 0.34, 0, 0, 0.17, m, 0.030))
    parts.append(make_box("PBase2", 1.16, 1.16, 0.28, 0, 0, 0.48, m, 0.026))
    parts.append(make_box("PWaist", 0.94, 0.94, 0.26, 0, 0, 0.75, m, 0.022))
    parts.append(make_box("PCapLow", 1.08, 1.08, 0.16, 0, 0, 0.96, m, 0.022))

    # Tapered octagonal stone shaft with mid-ring & upper cloud-finial collar
    shaft_prof = [
        (0.45, 0.00), (0.43, 0.12), (0.40, 0.95), (0.46, 1.02),
        (0.46, 1.14), (0.39, 1.20), (0.36, 2.02), (0.44, 2.12),
    ]
    parts.append(make_lathe("PierShaft", shaft_prof, 8, m, 0, 0, 1.02))
    parts.append(make_box("PierAbacus", 0.98, 0.98, 0.20, 0, 0, 3.16, m, 0.026))

    # Monumental double-lotus finial
    fin_prof = [
        (0.02, 0.00), (0.42, 0.06), (0.46, 0.16), (0.30, 0.26),
        (0.48, 0.38), (0.42, 0.46), (0.24, 0.52), (0.30, 0.64),
        (0.26, 0.76), (0.14, 0.88), (0.02, 0.96)
    ]
    parts.append(make_lathe("PierLotus", fin_prof, 16, m, 0, 0, 3.24))
    for i in range(8):
        a = (i / 8.0) * math.tau
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0)
        bmesh.ops.scale(bm, verts=bm.verts, vec=(0.11, 0.16, 0.22))
        m_rot = Matrix.Rotation(a, 4, "Z") @ Matrix.Translation((0.36, 0, 3.58)) @ Matrix.Rotation(0.30, 4, "Y")
        bmesh.ops.transform(bm, matrix=m_rot, verts=bm.verts)
        parts.append(make_obj(f"PPetal_{i}", bm, m))

    high = join_objects(parts, "BalPierHigh")
    sub = high.modifiers.new("Sub", "SUBSURF"); sub.subdivision_type = "SIMPLE"; sub.levels = 1
    add_stone_displace(high, strength=0.015, scale=0.45, name="PierChip", depth=2)
    apply_all_modifiers(high)

    low = make_decimated_low(high, target_tris=3600, name="plaza_balustrade_pier")
    bake_and_export_glb(high, low, "balustrade_pier", tex_size=1024, cage_ext=0.12, ray_dist=0.30)


if __name__ == "__main__":
    build_post()
    build_bay()
    build_pier()
