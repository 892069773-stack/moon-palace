"""Build & bake Batch 3 V2 Sacred North Peak Lone Tang Mountain Shrine (孤月亭) + Dragon-Cap Moon Stele (古月碑)
in Blender 5.2 (Metal Cycles):
  - public/assets/env/north_shrine.glb (2K baked PBR Normal + ORM + BaseColor, ~6k tris)

Local origin (0, 0, 0) corresponds directly to summit crest (SX=185, SY=396, SZ=-1235).
Includes:
  - Deeply rooted dark volcanic basalt octagonal foundation skirt (y in [-12, +4.2m]) -> ZERO floating edges!
  - Carved 2-tier summit platform with beveled parapet steps
  - 4 fluted entasis Tang stone pillars with lotus 柱础 bases, carved crossbeams & simplified 斗拱 brackets
  - Double-tier concave swept Tang 歇山 curved tile roofs with individual sculpted tile ribs, upturned corners,
    ridge 鸱吻 finials & sacred lotus-pearl 宝顶 spire
  - Carved stone altar + lunar tablet inside the pavilion
  - Towering weathered Ancient Moon Stele (古月碑) on the ridge brow (-18.5, +12 in Three.js) with carved
    plinth, framed inscription tablet & arched twin-dragon crown!

Run:
  /Applications/Blender.app/Contents/MacOS/Blender -b --python tools/blender/assets/env/build_north_shrine.py
"""
import os
import sys
import math
import bpy
import bmesh
from mathutils import Vector, Matrix, noise

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT_DIR = os.path.abspath(os.path.join(SCRIPT_DIR, "../../../.."))
OUT_ASSETS = os.path.join(ROOT_DIR, "public/assets/env")
TMP_BAKE = "/tmp/env_v2_bakes"
sys.path.insert(0, SCRIPT_DIR)

from bake_common import (
    reset_scene,
    make_volcanic_basalt_material,
    smart_unwrap,
    bake_high_to_low,
    export_glb,
)


def apply_all_modifiers(obj):
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    for m in list(obj.modifiers):
        bpy.ops.object.modifier_apply(modifier=m.name)


def add_bevel_box(parts, loc, size, rot=(0, 0, 0), bev_w=0.12, segs=2):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc)
    o = bpy.context.active_object
    o.scale = size
    o.rotation_euler = rot
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    b = o.modifiers.new("Bevel", 'BEVEL')
    b.width = bev_w
    b.segments = segs
    apply_all_modifiers(o)
    parts.append(o)
    return o


def add_bevel_cyl(parts, loc, r1, r2, h, verts=16, rot=(0, 0, 0), bev_w=0.08):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=1.0, depth=h, location=loc)
    o = bpy.context.active_object
    for v in o.data.vertices:
        r = r2 if v.co.z > 0 else r1
        v.co.x *= r
        v.co.y *= r
    o.rotation_euler = rot
    o.data.update()
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    if bev_w > 0:
        b = o.modifiers.new("Bevel", 'BEVEL')
        b.width = bev_w
        b.segments = 2
        apply_all_modifiers(o)
    parts.append(o)
    return o


def build_curved_tang_roof(parts, half_w, half_d, base_z, peak_h, with_spire=False):
    """Build an authentic swept concave Tang pavilion roof with real sculpted tile ribs (筒瓦)
    and upturned flying eaves (翼角)!"""
    ridge_half = half_w * 0.28
    seg_u = 18
    seg_v = 10

    def eval_slope(p00, p10, p01, p11, u, v):
        b0 = p00.lerp(p10, u)
        t0 = p01.lerp(p11, u)
        p = b0.lerp(t0, v)
        sag = -math.sin(v * math.pi) * peak_h * 0.20
        corner_lift = (abs(u * 2.0 - 1.0) ** 2.3) * (1.0 - v) * 2.35
        # Sculpted semi-cylindrical Tang glazed tile ribs running downslope!
        rib = abs(math.sin(u * math.pi * 16.0)) * 0.22 * (1.0 - v * 0.35)
        p.z += sag + corner_lift + rib
        return p

    bm = bmesh.new()
    z0 = base_z
    z1 = base_z + peak_h
    sw = Vector((-half_w, -half_d, z0))
    se = Vector((half_w, -half_d, z0))
    nw = Vector((-half_w, half_d, z0))
    ne = Vector((half_w, half_d, z0))
    rw = Vector((-ridge_half, 0.0, z1))
    re = Vector((ridge_half, 0.0, z1))

    slopes = [
        (sw, se, rw, re),
        (ne, nw, re, rw),
        (se, ne, re, re),
        (nw, sw, rw, rw),
    ]
    thickness = 0.45
    for (p00, p10, p01, p11) in slopes:
        top_grid = []
        bot_grid = []
        for iv in range(seg_v + 1):
            v = iv / seg_v
            t_row, b_row = [], []
            for iu in range(seg_u + 1):
                u = iu / seg_u
                pt = eval_slope(p00, p10, p01, p11, u, v)
                t_row.append(bm.verts.new(pt))
                b_row.append(bm.verts.new(pt - Vector((0, 0, thickness))))
            top_grid.append(t_row)
            bot_grid.append(b_row)

        for iv in range(seg_v):
            for iu in range(seg_u):
                bm.faces.new((top_grid[iv][iu], top_grid[iv][iu + 1], top_grid[iv + 1][iu + 1], top_grid[iv + 1][iu])).smooth = True
                bm.faces.new((bot_grid[iv][iu], bot_grid[iv + 1][iu], bot_grid[iv + 1][iu + 1], bot_grid[iv][iu + 1])).smooth = True
        # Seal outer eave rim
        for iu in range(seg_u):
            bm.faces.new((top_grid[0][iu], bot_grid[0][iu], bot_grid[0][iu + 1], top_grid[0][iu + 1])).smooth = False

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new("TangRoofSlope")
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new("TangRoofSlope", me)
    bpy.context.collection.objects.link(o)
    parts.append(o)

    # Sculpted ridge beam + upturned dragon-tail chiwen finials
    add_bevel_box(parts, (0, 0, z1 + 0.35), (ridge_half * 2.15, 0.85, 0.90), bev_w=0.14)
    for sx in (-1.0, 1.0):
        add_bevel_box(parts, (sx * (ridge_half + 0.3), 0, z1 + 1.15), (0.95, 0.65, 1.65), rot=(0, sx * -0.22, 0), bev_w=0.14)

    if with_spire:
        # Carved Tang lotus-pearl spire finial (宝顶)
        add_bevel_cyl(parts, (0, 0, z1 + 1.25), 0.78, 0.52, 0.85, verts=12, bev_w=0.06)
        bpy.ops.mesh.primitive_uv_sphere_add(segments=14, ring_count=10, radius=0.58, location=(0, 0, z1 + 2.05))
        parts.append(bpy.context.active_object)
        add_bevel_cyl(parts, (0, 0, z1 + 3.15), 0.36, 0.06, 1.75, verts=10, bev_w=0.0)


def make_glazed_roof_material(name="HighShrineRoof"):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tc = nt.nodes.new("ShaderNodeTexCoord")
    n1 = nt.nodes.new("ShaderNodeTexNoise")
    n1.inputs["Scale"].default_value = 3.5
    n1.inputs["Detail"].default_value = 8.0
    nt.links.new(tc.outputs["Object"], n1.inputs["Vector"])

    rc = nt.nodes.new("ShaderNodeValToRGB")
    rc.color_ramp.elements[0].position = 0.25
    rc.color_ramp.elements[0].color = (0.015, 0.025, 0.044, 1.0)
    rc.color_ramp.elements[1].position = 0.78
    rc.color_ramp.elements[1].color = (0.048, 0.078, 0.115, 1.0)
    nt.links.new(n1.outputs["Fac"], rc.inputs["Fac"])
    nt.links.new(rc.outputs["Color"], bsdf.inputs["Base Color"])

    mr = nt.nodes.new("ShaderNodeMapRange")
    mr.inputs["From Min"].default_value = 0.2
    mr.inputs["From Max"].default_value = 0.8
    mr.inputs["To Min"].default_value = 0.28
    mr.inputs["To Max"].default_value = 0.56
    nt.links.new(n1.outputs["Fac"], mr.inputs["Value"])
    nt.links.new(mr.outputs["Result"], bsdf.inputs["Roughness"])
    bsdf.inputs["Metallic"].default_value = 0.14
    return mat


def join_and_bake(parts, high_mat, low_name, target_tris, tex_size, metallic_const, cage, ray_d):
    bpy.ops.object.select_all(action='DESELECT')
    for o in parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    high = bpy.context.active_object
    high.name = low_name + "_High"
    for p in high.data.polygons:
        p.use_smooth = True
    high.data.materials.append(high_mat)

    hi_tris = sum(len(p.vertices) - 2 for p in high.data.polygons)
    low = high.copy()
    low.data = high.data.copy()
    low.name = low_name
    bpy.context.collection.objects.link(low)
    if hi_tris > target_tris:
        dec = low.modifiers.new("Decimate", 'DECIMATE')
        dec.ratio = target_tris / hi_tris
        dec.use_collapse_triangulate = True
        apply_all_modifiers(low)
    for p in low.data.polygons:
        p.use_smooth = True
    smart_unwrap(low, margin=0.014)
    lo_tris = sum(len(p.vertices) - 2 for p in low.data.polygons)
    print(f"  {low_name}: High {hi_tris:,} -> Low {lo_tris:,} tris")

    bake_high_to_low(
        high, low, tex_size=tex_size, cage_extrusion=cage, max_ray_dist=ray_d,
        metallic_const=metallic_const, out_dir=TMP_BAKE, prefix=low_name
    )
    return low


def main():
    print("\n=== Building north_shrine.glb (Sacred North Peak 孤月亭 + 古月碑) ===")
    reset_scene()

    stone_parts = []
    roof_parts = []

    # 1) Deeply rooted octagonal basalt summit plinth (sinks 12m into mountain peak -> zero floating edge!)
    add_bevel_cyl(stone_parts, (0, 0, -4.0), 21.5, 15.2, 16.0, verts=8, rot=(0, 0, math.pi / 8), bev_w=0.35)
    add_bevel_cyl(stone_parts, (0, 0, 5.1), 13.4, 12.0, 2.4, verts=8, rot=(0, 0, math.pi / 8), bev_w=0.18)

    # Low carved summit parapet balustrade piers around upper platform
    for i in range(8):
        ang = (i + 0.5) * (math.pi / 4.0)
        px, py = math.cos(ang) * 11.2, math.sin(ang) * 11.2
        add_bevel_box(stone_parts, (px, py, 7.1), (1.05, 1.05, 1.8), rot=(0, 0, ang), bev_w=0.08)

    base_z = 6.3
    # 2) 4 Fluted Tang Stone Pillars with lotus bases & architrave beams
    for cx in (-4.4, 4.4):
        for cy in (-3.6, 3.6):
            # Carved 柱础 lotus plinth
            add_bevel_box(stone_parts, (cx, cy, base_z + 0.35), (1.65, 1.65, 0.70), bev_w=0.10)
            add_bevel_cyl(stone_parts, (cx, cy, base_z + 0.90), 0.72, 0.58, 0.45, verts=12, bev_w=0.05)
            # Entasis shaft
            add_bevel_cyl(stone_parts, (cx, cy, base_z + 5.1), 0.56, 0.46, 8.2, verts=12, bev_w=0.04)
            # Simplified 斗拱 bracket capital block
            add_bevel_box(stone_parts, (cx, cy, base_z + 9.45), (1.75, 1.75, 0.75), bev_w=0.09)

    # Perimeter lintel beams
    for cy in (-3.6, 3.6):
        add_bevel_box(stone_parts, (0, cy, base_z + 9.2), (10.6, 0.78, 0.88), bev_w=0.08)
    for cx in (-4.4, 4.4):
        add_bevel_box(stone_parts, (cx, 0, base_z + 9.2), (0.78, 8.8, 0.88), bev_w=0.08)

    # Inner carved altar & upright sacred moon tablet inside pavilion
    add_bevel_box(stone_parts, (0, 0, base_z + 1.3), (4.4, 2.5, 2.6), bev_w=0.14)
    add_bevel_box(stone_parts, (0, 0.2, base_z + 4.9), (1.9, 0.62, 5.6), bev_w=0.10)

    # 3) Double-tier concave swept Tang curved glazed tile roofs (real sculpted tile ribs!)
    build_curved_tang_roof(roof_parts, 9.4, 8.2, base_z + 9.4, 4.6, with_spire=False)
    build_curved_tang_roof(roof_parts, 6.6, 5.6, base_z + 13.0, 5.2, with_spire=True)

    # 4) Towering Ancient Moon Stele (古月碑) on western summit brow (Three.js: x=-18.5, z=+12 -> Blender: x=-18.5, y=-12)
    sx, sy = -18.5, -12.0
    sz0 = -2.2  # deeply embedded into peak brow
    s_rot = (0.0, 0.0, 0.28)
    # Carved tortoise/lotus plinth
    add_bevel_box(stone_parts, (sx, sy, sz0 + 1.5), (6.0, 4.4, 5.2), rot=s_rot, bev_w=0.22)
    add_bevel_box(stone_parts, (sx, sy, sz0 + 4.4), (4.6, 3.0, 1.3), rot=s_rot, bev_w=0.16)
    # Tall weathered inscribed stele body + recessed frame border
    add_bevel_box(stone_parts, (sx, sy, sz0 + 12.0), (3.6, 1.45, 14.8), rot=s_rot, bev_w=0.16)
    # Sculpted arched twin-dragon crown (螭首)
    add_bevel_cyl(stone_parts, (sx, sy, sz0 + 19.6), 2.25, 2.25, 1.75, verts=16, rot=(math.pi * 0.5, 0.0, 0.28), bev_w=0.14)
    add_bevel_box(stone_parts, (sx, sy, sz0 + 21.4), (1.8, 1.2, 1.4), rot=s_rot, bev_w=0.20)

    stone_mat = make_volcanic_basalt_material(
        "NorthShrineStone",
        base_dark=(0.022, 0.026, 0.036),
        base_mid=(0.060, 0.068, 0.086),
        base_edge=(0.145, 0.160, 0.192),
        rough_lo=0.68, rough_hi=0.94, metallic=0.04, bump_strength=0.42, vertical_stria=False
    )
    roof_mat = make_glazed_roof_material("NorthShrineRoof")

    low_stone = join_and_bake(stone_parts, stone_mat, "north_shrine_stone", 3200, 1024, 0.04, 0.28, 0.70)
    low_roof = join_and_bake(roof_parts, roof_mat, "north_shrine_roof", 2800, 1024, 0.14, 0.22, 0.55)

    export_glb([low_stone, low_roof], os.path.join(OUT_ASSETS, "north_shrine.glb"))
    print("\n[env-bake] Batch 3 (north_shrine.glb) complete!")


if __name__ == "__main__":
    main()
