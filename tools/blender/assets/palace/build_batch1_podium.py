# ============================================================================
#  tools/blender/assets/palace/build_batch1_podium.py
#  Batch 1 V2 Hero Podium Assets for 广寒宫 (sculpted high-poly in Blender 5.2
#  with bevels, 3D lotus petals, relief carvings & stone erosion -> baked
#  2K/1K Normal + ORM + BaseColor GLBs in public/assets/palace/):
#    1. sumeru_wall.glb       (6.0×5.0 m sculpted 须弥座 wall bay w/ double lotus & 壶门 relief)
#    2. balustrade_panel.glb  (3.0×1.5 m carved marble 栏板 + 寻杖 + 地栿 w/ cloud-lotus relief)
#    3. wangzhu_post.glb      (0.56×2.15 m carved 望柱 post w/ 12-petal lotus & cloud-pearl head)
#    4. chishou.glb           (0.65×0.72×1.85 m sculpted Tang dragon-head waterspout 螭首)
#    5. yulu_dragon.glb       (9.4×22.6 m monumental 3D high-relief carved dragon ramp 丹陛御路)
# ============================================================================
import os
import sys
import math
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

sys.path.insert(0, os.path.dirname(__file__))
from _palace_bake import (
    reset_scene,
    join_objects,
    make_bevel,
    add_stone_displacement,
    make_hanbaiyu_marble_mat,
    bake_and_export_asset,
)


def add_box(name, size, loc=(0, 0, 0), rot=(0, 0, 0), bevel=0.018):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    o.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel > 0:
        make_bevel(o, width=bevel, segments=2)
    return o


def add_cyl(name, r1, r2, depth, verts=16, loc=(0, 0, 0), rot=(0, 0, 0), bevel=0.0):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r1, radius2=r2, depth=depth, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    if bevel > 0:
        make_bevel(o, width=bevel, segments=2)
    return o


def add_sphere(name, radius, segs=16, rings=10, loc=(0, 0, 0), scale=(1, 1, 1), rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segs, ring_count=rings, radius=radius, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    o.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return o


def add_curve_tube(name, pts, radius=0.08, bevel_res=3, res_u=8, taper_end=False, cyclic=False):
    curve = bpy.data.curves.new(name + "_crv", "CURVE")
    curve.dimensions = "3D"
    curve.resolution_u = res_u
    curve.bevel_depth = radius
    curve.bevel_resolution = bevel_res
    curve.use_fill_caps = True
    sp = curve.splines.new("POLY")
    sp.use_cyclic_u = cyclic
    sp.points.add(len(pts) - 1)
    for i, p in enumerate(pts):
        x, y, z = p[0], p[1], p[2]
        r = p[3] if len(p) > 3 else 1.0
        if taper_end:
            t = i / max(1, len(pts) - 1)
            r *= (0.35 + 0.65 * math.sin(t * math.pi))
        sp.points[i].co = (x, y, z, 1.0)
        sp.points[i].radius = r
    obj = bpy.data.objects.new(name, curve)
    bpy.context.collection.objects.link(obj)
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.convert(target="MESH")
    return bpy.context.active_object


def add_lotus_petal(name, w, h, d, loc=(0, 0, 0), rot=(0, 0, 0), invert=False):
    """Sculpted convex Chinese carved stone lotus petal (仰莲 / 覆莲) with central ridge."""
    o = add_sphere(name, 1.0, segs=10, rings=8, loc=(0, 0, 0), scale=(w * 0.5, d * 0.5, h * 0.5))
    mesh = o.data
    for v in mesh.vertices:
        # Taper tip to graceful pointed lotus crest
        t = max(0.0, min(1.0, (v.co.z / (h * 0.5) + 1.0) * 0.5))  # 0 at bottom, 1 at top
        if invert:
            t = 1.0 - t
        pinch = max(0.08, max(0.0, math.sin(t * math.pi * 0.85)) ** 0.72)
        v.co.x *= pinch
        # Flatten back (+Y), bulge front (-Y) with subtle medial spine
        if v.co.y > 0:
            v.co.y *= 0.25
        else:
            spine = 1.0 + 0.18 * max(0.0, 1.0 - abs(v.co.x) / max(w * 0.35, 0.01))
            v.co.y *= spine
    mesh.update()
    o.location = loc
    o.rotation_euler = rot
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    return o


# ============================================================================
#  1. SUMERU PODIUM WALL BAY (sumeru_wall.glb)
#     6.0 m wide (X ∈ [-3,3]), 5.0 m tall (Z ∈ [0,5]), carved front faces -Y (= Three +Z)
# ============================================================================
def build_sumeru_wall():
    reset_scene()
    parts = []
    W = 6.0
    D = 1.6  # back slab depth (y ∈ [0, +1.6], front relief protrudes into -Y!)

    # Core stone backing wall
    parts.append(add_box("core", (W, D, 5.0), (0, D * 0.5, 2.5), bevel=0.02))

    # 1. Lower base plinth (圭角, z=0..0.75) stepped forward -Y
    parts.append(add_box("guijiao", (W, 0.55, 0.75), (0, -0.24, 0.375), bevel=0.035))
    # Ashlar block joint notch mid-plinth
    parts.append(add_box("guijiao_cap", (W, 0.42, 0.22), (0, -0.18, 0.84), bevel=0.025))

    # 2. Lower carved upturned lotus molding (下枭 / 仰莲, z=0.92..1.48)
    parts.append(add_box("xiaxiao_band", (W, 0.30, 0.52), (0, -0.12, 1.20), bevel=0.03))
    n_petals = 12
    for i in range(n_petals):
        px = -W * 0.5 + (i + 0.5) * (W / n_petals)
        parts.append(add_lotus_petal(f"low_petal_{i}", 0.46, 0.54, 0.24, loc=(px, -0.24, 1.20), invert=False))

    # 3. Recessed Sumeru waist (束腰, z=1.48..3.52) with flanked pilasters & 壶门 cloud cartouche!
    # Vertical side & center framing pilasters (间柱)
    for px in (-2.75, 0.0, 2.75):
        parts.append(add_box(f"pil_{px}", (0.52, 0.34, 2.08), (px, -0.12, 2.50), bevel=0.028))
        # Subtle recessed vertical groove bead on pilaster front
        parts.append(add_box(f"pil_bead_{px}", (0.18, 0.14, 1.72), (px, -0.28, 2.50), bevel=0.02))

    # Two deeply framed carved 壶门 (Humen auspicious niche) panels left & right of center pilaster!
    for cx in (-1.375, 1.375):
        # Stepped outer frame bars (top, bottom, left, right)
        parts.append(add_box("fr_top", (2.10, 0.22, 0.16), (cx, -0.10, 3.36), bevel=0.02))
        parts.append(add_box("fr_bot", (2.10, 0.22, 0.16), (cx, -0.10, 1.64), bevel=0.02))
        parts.append(add_box("fr_l",   (0.16, 0.22, 1.60), (cx - 0.97, -0.10, 2.50), bevel=0.02))
        parts.append(add_box("fr_r",   (0.16, 0.22, 1.60), (cx + 0.97, -0.10, 2.50), bevel=0.02))

        # Sculpted central lotus medallion & ruyi cloud scrolls inside the recessed waist panel!
        parts.append(add_sphere("med_core", 0.24, 12, 8, loc=(cx, -0.06, 2.50), scale=(1.0, 0.45, 1.0)))
        for k in range(8):
            a = k * math.pi / 4.0
            rx = cx + math.cos(a) * 0.34
            rz = 2.50 + math.sin(a) * 0.30
            parts.append(add_sphere(f"med_p_{k}", 0.16, 8, 6, loc=(rx, -0.05, rz), scale=(1.1, 0.38, 0.62), rot=(0, a, 0)))

        # Flanking carved ruyi cloud spiral curves
        for sgn in (-1, 1):
            pts = []
            for s in range(11):
                t = s / 10.0
                ang = t * math.pi * 1.75
                rad = 0.26 * (1.0 - 0.48 * t)
                pts.append((cx + sgn * (0.64 + math.cos(ang) * rad), -0.06, 2.50 + math.sin(ang) * rad * 1.3, 0.95 - 0.35 * t))
            parts.append(add_curve_tube(f"scroll_{cx}_{sgn}", pts, radius=0.058, bevel_res=2, res_u=4))

    # 4. Upper inverted lotus molding (上枭 / 覆莲, z=3.52..4.15)
    parts.append(add_box("shangxiao", (W, 0.36, 0.56), (0, -0.16, 3.84), bevel=0.03))
    for i in range(n_petals):
        px = -W * 0.5 + (i + 0.5) * (W / n_petals)
        parts.append(add_lotus_petal(f"up_petal_{i}", 0.46, 0.56, 0.26, loc=(px, -0.32, 3.84), invert=True))

    # 5. Overhanging beveled imperial cornice ledge (上枋, z=4.15..5.0)
    parts.append(add_box("cornice_mid", (W, 0.56, 0.32), (0, -0.26, 4.32), bevel=0.03))
    parts.append(add_box("cornice_top", (W, 0.78, 0.54), (0, -0.36, 4.73), bevel=0.04))

    hp = join_objects(parts, "sumeru_wall_HP")
    add_stone_displacement(hp, strength=0.016, scale=0.38, levels=0, name="MarbleWeather")
    mat = make_hanbaiyu_marble_mat("HP_SumeruMarble")
    hp.data.materials.clear()
    hp.data.materials.append(mat)

    bake_and_export_asset(hp, "sumeru_wall", target_tris=1800, tex_size=2048, cage_extrusion=0.16, max_ray_dist=0.45, material_tag="marble")


# ============================================================================
#  2. CARVED WHITE-MARBLE BALUSTRADE PANEL (balustrade_panel.glb)
#     3.0 m span (X ∈ [-1.5,1.5]), height 1.52 m (Z ∈ [0, 1.52])
# ============================================================================
def build_balustrade_panel():
    reset_scene()
    parts = []
    L = 3.0

    # Bottom molded stone curb (地栿, z=0..0.26)
    parts.append(add_box("difu", (L, 0.48, 0.24), (0, 0, 0.12), bevel=0.025))
    parts.append(add_box("difu_step", (L, 0.34, 0.10), (0, 0, 0.27), bevel=0.018))

    # Carved lower pierced bottle-baluster band (净瓶 / 华板, z=0.30..0.60)
    parts.append(add_box("mid_rail", (L, 0.26, 0.12), (0, 0, 0.62), bevel=0.02))
    for i in range(5):
        px = -1.1 + i * 0.55
        parts.append(add_sphere(f"vase_{i}", 0.12, 10, 8, loc=(px, 0, 0.45), scale=(0.85, 0.72, 1.35)))
        parts.append(add_cyl(f"vase_neck_{i}", 0.055, 0.075, 0.16, 10, loc=(px, 0, 0.50)))

    # Main carved relief panel (栏板, z=0.66..1.34) with double-sided sunken border & ruyi cloud-lotus medallion!
    parts.append(add_box("panel_slab", (L - 0.14, 0.14, 0.66), (0, 0, 1.00), bevel=0.012))
    # Raised outer carved panel frame moldings
    parts.append(add_box("pf_top", (L - 0.10, 0.24, 0.10), (0, 0, 1.30), bevel=0.018))
    parts.append(add_box("pf_bot", (L - 0.10, 0.24, 0.10), (0, 0, 0.70), bevel=0.018))
    for sgn in (-1, 1):
        parts.append(add_box(f"pf_s_{sgn}", (0.14, 0.24, 0.64), (sgn * (L * 0.5 - 0.12), 0, 1.00), bevel=0.018))

    # Double-sided carved central lotus rosette & sweeping cloud-scroll relief
    for side_y in (-0.075, 0.075):
        parts.append(add_sphere(f"rosette_c_{side_y}", 0.13, 10, 8, loc=(0, side_y, 1.00), scale=(1.0, 0.42, 1.0)))
        for k in range(8):
            a = k * math.pi / 4.0
            parts.append(add_sphere(f"rosette_p_{side_y}_{k}", 0.10, 8, 6,
                                    loc=(math.cos(a) * 0.20, side_y, 1.00 + math.sin(a) * 0.17),
                                    scale=(1.1, 0.35, 0.58), rot=(0, a, 0)))
        for sgn in (-1, 1):
            pts = []
            for s in range(11):
                t = s / 10.0
                ang = t * math.pi * 1.9
                r = 0.22 * (1.0 - 0.5 * t)
                pts.append((sgn * (0.68 + math.cos(ang) * r * 1.5), side_y, 1.00 + math.sin(ang) * r, 0.9 - 0.35 * t))
            parts.append(add_curve_tube(f"bscroll_{side_y}_{sgn}", pts, radius=0.042, bevel_res=2, res_u=4))

    # Rounded beveled top imperial handrail (寻杖, z=1.36..1.52)
    parts.append(add_box("xunzhang_neck", (L, 0.22, 0.08), (0, 0, 1.38), bevel=0.015))
    parts.append(add_box("xunzhang_top", (L, 0.36, 0.14), (0, 0, 1.46), bevel=0.045))

    hp = join_objects(parts, "balustrade_panel_HP")
    add_stone_displacement(hp, strength=0.008, scale=0.35, levels=0)
    mat = make_hanbaiyu_marble_mat("HP_BalPanelMarble")
    hp.data.materials.clear()
    hp.data.materials.append(mat)

    bake_and_export_asset(hp, "balustrade_panel", target_tris=1200, tex_size=1024, cage_extrusion=0.10, max_ray_dist=0.30, material_tag="marble")


# ============================================================================
#  3. CARVED MARBLE BALUSTRADE POST (wangzhu_post.glb)
#     0.56×0.56×2.15 m (Z ∈ [0, 2.15]) w/ 12-petal blooming lotus & cloud-pearl finial
# ============================================================================
def build_wangzhu_post():
    reset_scene()
    parts = []

    # Stepped beveled square plinth base
    parts.append(add_box("base1", (0.56, 0.56, 0.22), (0, 0, 0.11), bevel=0.025))
    parts.append(add_box("base2", (0.46, 0.46, 0.14), (0, 0, 0.28), bevel=0.02))

    # Main square shaft with beveled corners & carved recessed vertical flute moldings
    parts.append(add_box("shaft", (0.38, 0.38, 1.18), (0, 0, 0.93), bevel=0.032))
    for sgn_x, sgn_y in ((-1, 0), (1, 0), (0, -1), (0, 1)):
        sx = 0.24 if sgn_x == 0 else 0.05
        sy = 0.24 if sgn_y == 0 else 0.05
        parts.append(add_box(f"flute_{sgn_x}_{sgn_y}", (sx, sy, 0.92), (sgn_x * 0.19, sgn_y * 0.19, 0.93), bevel=0.012))

    # Square carved capital collar (柱头座)
    parts.append(add_box("cap_collar", (0.46, 0.46, 0.12), (0, 0, 1.56), bevel=0.022))

    # 12-petal sculpted blooming lotus collar (仰莲座)
    for i in range(12):
        a = (i / 12.0) * math.pi * 2.0
        parts.append(add_lotus_petal(f"p_lotus_{i}", 0.16, 0.26, 0.14,
                                     loc=(math.cos(a) * 0.17, math.sin(a) * 0.17, 1.72),
                                     rot=(0, 0, a + math.pi * 0.5), invert=False))

    # Cloud-dragon carved pearl finial (云龙望柱头, z=1.74..2.15)
    parts.append(add_sphere("finial_body", 0.21, 16, 12, loc=(0, 0, 1.88), scale=(1.0, 1.0, 1.18)))
    parts.append(add_cyl("finial_tip", 0.12, 0.015, 0.24, 12, loc=(0, 0, 2.04)))
    # Swirling carved cloud ridge wrapping finial
    pts = []
    for k in range(20):
        t = k / 19.0
        ang = t * math.pi * 3.0
        r = 0.215 * math.sin(0.2 + t * 2.4)
        pts.append((math.cos(ang) * r, math.sin(ang) * r, 1.72 + t * 0.34, 0.95 - 0.45 * t))
    parts.append(add_curve_tube("finial_cloud", pts, radius=0.036, bevel_res=2, res_u=4))

    hp = join_objects(parts, "wangzhu_post_HP")
    add_stone_displacement(hp, strength=0.006, scale=0.25, levels=0)
    mat = make_hanbaiyu_marble_mat("HP_WangzhuMarble")
    hp.data.materials.clear()
    hp.data.materials.append(mat)

    bake_and_export_asset(hp, "wangzhu_post", target_tris=900, tex_size=1024, cage_extrusion=0.08, max_ray_dist=0.22, material_tag="marble")


# ============================================================================
#  4. SCULPTED MARBLE DRAGON-HEAD WATERSPOUT (chishou.glb)
#     Projects outward along Blender -Y (= Three +Z), length ~1.85 m
# ============================================================================
def build_chishou():
    reset_scene()
    parts = []

    # Wall-embedded stone mounting collar + water trough body (y: 0 -> -1.15)
    parts.append(add_box("mount", (0.62, 0.30, 0.62), (0, -0.10, 0.0), bevel=0.025))
    parts.append(add_box("neck_base", (0.48, 1.15, 0.44), (0, -0.62, -0.02), bevel=0.04))
    # Carved water trough cheek walls along top of neck
    for sgn in (-1, 1):
        parts.append(add_box(f"trough_{sgn}", (0.11, 1.12, 0.16), (sgn * 0.18, -0.64, 0.22), bevel=0.02))

    # Layered carved neck scales along flanks
    for row in range(4):
        py = -0.34 - row * 0.22
        for sgn in (-1, 1):
            parts.append(add_sphere(f"nscale_{row}_{sgn}", 0.14, 8, 6,
                                    loc=(sgn * 0.23, py, 0.02), scale=(0.45, 1.0, 0.72)))

    # Fierce Tang Dragon Head (y: -1.10 -> -1.85)
    # Upper cranium & broad snout
    parts.append(add_sphere("cranium", 0.32, 14, 10, loc=(0, -1.26, 0.14), scale=(0.95, 1.18, 0.82)))
    parts.append(add_sphere("snout", 0.26, 14, 10, loc=(0, -1.58, 0.08), scale=(0.98, 1.12, 0.62)))
    # Flared dragon nostrils & curled upper lip
    for sgn in (-1, 1):
        parts.append(add_sphere(f"nostril_{sgn}", 0.11, 10, 8, loc=(sgn * 0.15, -1.72, 0.15), scale=(0.9, 1.0, 0.85)))
        # Heavy carved Tang brow ridges + glaring eyeball
        parts.append(add_sphere(f"brow_{sgn}", 0.13, 10, 8, loc=(sgn * 0.22, -1.36, 0.28), scale=(0.9, 1.2, 0.65), rot=(0.2, 0, sgn * 0.3)))
        parts.append(add_sphere(f"eye_{sgn}", 0.075, 10, 8, loc=(sgn * 0.24, -1.38, 0.18)))
        # Fangs
        parts.append(add_cyl(f"fang_up_{sgn}", 0.04, 0.008, 0.15, 8, loc=(sgn * 0.15, -1.66, -0.06), rot=(math.pi, 0, 0)))

    # Open lower jaw & projecting water-tongue spout
    parts.append(add_sphere("lower_jaw", 0.23, 12, 8, loc=(0, -1.48, -0.18), scale=(0.88, 1.25, 0.45), rot=(-0.22, 0, 0)))
    parts.append(add_box("tongue_spout", (0.18, 0.42, 0.07), (0, -1.62, -0.09), rot=(-0.20, 0, 0), bevel=0.015))

    # Swept curved twin dragon horns + carved cheek mane curls!
    for sgn in (-1, 1):
        horn_pts = [
            (sgn * 0.16, -1.20, 0.30, 1.0),
            (sgn * 0.24, -0.96, 0.44, 0.82),
            (sgn * 0.28, -0.68, 0.50, 0.58),
            (sgn * 0.22, -0.44, 0.46, 0.25),
        ]
        parts.append(add_curve_tube(f"horn_{sgn}", horn_pts, radius=0.068, bevel_res=3, res_u=5))
        mane_pts = [
            (sgn * 0.26, -1.24, 0.06, 0.9),
            (sgn * 0.34, -1.04, -0.04, 0.8),
            (sgn * 0.32, -0.82, 0.10, 0.55),
            (sgn * 0.28, -0.64, -0.02, 0.3),
        ]
        parts.append(add_curve_tube(f"mane_{sgn}", mane_pts, radius=0.062, bevel_res=2, res_u=4))

    hp = join_objects(parts, "chishou_HP")
    add_stone_displacement(hp, strength=0.008, scale=0.22, levels=0)
    mat = make_hanbaiyu_marble_mat("HP_ChishouMarble")
    hp.data.materials.clear()
    hp.data.materials.append(mat)

    bake_and_export_asset(hp, "chishou", target_tris=1100, tex_size=1024, cage_extrusion=0.10, max_ray_dist=0.28, material_tag="marble")


# ============================================================================
#  5. MONUMENTAL 3D CARVED IMPERIAL DRAGON RAMP (yulu_dragon.glb)
#     9.4 m wide (X ∈ [-4.7, 4.7]), 22.6 m sloped length (Y ∈ [-11.3, +11.3]),
#     thickness Z ∈ [-0.32, +0.32] + real 3D carved relief rising to Z = +0.72!
#     Top (+Y in Blender = -Z in Three.js) holds flaming moon orb & horned dragon head;
#     Bottom (-Y in Blender = +Z in Three.js) holds layered 海水江崖 waves & triple peaks!
# ============================================================================
def build_yulu_dragon():
    reset_scene()
    parts = []
    W = 9.4
    L = 22.6
    hw = W * 0.5
    hl = L * 0.5
    z_top = 0.32

    # Base monumental white-marble monolith slab
    parts.append(add_box("slab_base", (W, L, 0.64), (0, 0, 0), bevel=0.05))

    # Double-stepped beveled border frame (外框 & 内回纹框)
    bw = 0.62
    for sgn in (-1, 1):
        parts.append(add_box(f"bord_lr_{sgn}", (bw, L, 0.24), (sgn * (hw - bw * 0.5), 0, z_top + 0.10), bevel=0.035))
        parts.append(add_box(f"bord_tb_{sgn}", (W, bw, 0.24), (0, sgn * (hl - bw * 0.5), z_top + 0.10), bevel=0.035))
        # Inner fine fillet molding
        parts.append(add_box(f"inner_lr_{sgn}", (0.18, L - 1.3, 0.16), (sgn * (hw - bw - 0.18), 0, z_top + 0.06), bevel=0.02))
        parts.append(add_box(f"inner_tb_{sgn}", (W - 1.3, 0.18, 0.16), (0, sgn * (hl - bw - 0.18), z_top + 0.06), bevel=0.02))

    # Carved geometric key-fret (回纹) lugs rhythmically lining both side borders!
    for y_i in range(-10, 11):
        py = y_i * 1.02
        for sgn in (-1, 1):
            parts.append(add_box(f"fret_{y_i}_{sgn}", (0.30, 0.42, 0.10), (sgn * (hw - bw * 0.5), py, z_top + 0.24), bevel=0.015))

    # ---- A. BOTTOM: LAYERED 3D 海水江崖 SURGING SEA WAVES & TRIPLE SACRED PEAKS (y: -10.4 .. -6.0) ----
    for row in range(5):
        py = -9.9 + row * 0.66
        offset = (row % 2) * 0.58
        for k in range(-3, 4):
            px = k * 1.16 + offset
            if abs(px) > hw - 1.05:
                continue
            parts.append(add_sphere(f"wave_{row}_{k}", 0.58, 12, 8,
                                    loc=(px, py, z_top + 0.06 + row * 0.012),
                                    scale=(1.05, 0.78, 0.26)))
    # Triple rounded sculpted cliff-peaks (三山五岳) rising boldly out of the waves!
    peak_defs = [
        (0.0, -6.9, 1.15, 1.85, 0.40),
        (-1.65, -7.5, 0.92, 1.35, 0.32),
        (1.65, -7.5, 0.92, 1.35, 0.32),
    ]
    for idx, (px, py, sx, sy, sz) in enumerate(peak_defs):
        parts.append(add_sphere(f"peak_{idx}", 1.0, 14, 10, loc=(px, py, z_top + 0.05), scale=(sx, sy, sz)))
        # Chiseled vertical cliff facet ribs on peaks
        for dx in (-0.35, 0.0, 0.35):
            parts.append(add_sphere(f"peak_r_{idx}_{dx}", 0.34, 10, 8, loc=(px + dx * sx, py - 0.2, z_top + 0.18), scale=(0.55, sy * 0.55, sz * 0.72)))

    # ---- B. TOP: AUTHENTIC CARVED TANG FLAMING PEARL MEDALLION (宝珠 / 戏珠, y = +8.45) ----
    # Concentric carved halo ring + domed moon-jade pearl + 3 graceful upward S-scrolled flame tongues (NO spider legs!)
    moon_y = 8.45
    parts.append(add_sphere("moon_pearl", 0.68, 20, 12, loc=(0, moon_y, z_top + 0.14), scale=(1.0, 1.0, 0.38)))
    bpy.ops.mesh.primitive_torus_add(major_radius=0.86, minor_radius=0.095, major_segments=28, minor_segments=8, location=(0, moon_y, z_top + 0.14))
    halo_t = bpy.context.active_object
    halo_t.name = "moon_pearl_halo"
    halo_t.scale = (1.0, 1.0, 0.62)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    parts.append(halo_t)
    # 3 classic upward-billowing Tang cloud-flame scrolls rising gracefully toward the top border (+Y)
    flame_defs = [
        [(0.0, moon_y + 0.80, z_top + 0.18, 1.0), (-0.18, moon_y + 1.28, z_top + 0.16, 0.78), (0.12, moon_y + 1.74, z_top + 0.13, 0.45), (0.0, moon_y + 2.02, z_top + 0.09, 0.18)],
        [(-0.74, moon_y + 0.35, z_top + 0.16, 0.9), (-1.20, moon_y + 0.86, z_top + 0.15, 0.72), (-0.82, moon_y + 1.48, z_top + 0.12, 0.45), (-0.42, moon_y + 1.78, z_top + 0.09, 0.20)],
        [( 0.74, moon_y + 0.35, z_top + 0.16, 0.9), ( 1.20, moon_y + 0.86, z_top + 0.15, 0.72), ( 0.82, moon_y + 1.48, z_top + 0.12, 0.45), ( 0.42, moon_y + 1.78, z_top + 0.09, 0.20)],
    ]
    for fi, fpts in enumerate(flame_defs):
        parts.append(add_curve_tube(f"mflame_s_{fi}", fpts, radius=0.14, bevel_res=3, res_u=5))
    # Symmetrical ruyi cloud scrolls cupping the bottom of the pearl
    for sgn in (-1, 1):
        cpts = [
            (sgn * 0.45, moon_y - 0.74, z_top + 0.15, 0.85),
            (sgn * 1.15, moon_y - 0.58, z_top + 0.15, 0.95),
            (sgn * 1.65, moon_y - 0.10, z_top + 0.14, 0.72),
            (sgn * 1.45, moon_y + 0.42, z_top + 0.12, 0.45),
        ]
        parts.append(add_curve_tube(f"mcloud_{sgn}", cpts, radius=0.14, bevel_res=3, res_u=5))

    # ---- C. HERO SCULPTED 3D COILED ASCENDING IMPERIAL DRAGON (y: -6.0 -> +6.4) ----
    dragon_pts = []
    n_seg = 48
    for i in range(n_seg + 1):
        t = i / n_seg
        py = -6.0 + t * 12.4
        px = math.sin(t * math.pi * 3.0) * (2.25 * (1.0 - 0.16 * t))
        rad_mul = 0.38 + 0.74 * math.sin(min(1.0, t * 1.15) * math.pi * 0.85)
        pz = z_top + 0.18 + 0.11 * math.cos(t * math.pi * 6.0)
        dragon_pts.append((px, py, pz, rad_mul))
    parts.append(add_curve_tube("dragon_body", dragon_pts, radius=0.50, bevel_res=4, res_u=6))

    # Sculpted overlapping scale-collar plates & serrated dorsal ridge fins marching along the dragon spine!
    for i in range(2, n_seg - 1):
        p0 = Vector(dragon_pts[i][:3])
        p1 = Vector(dragon_pts[i + 1][:3])
        ang = math.atan2(p1.y - p0.y, p1.x - p0.x)
        r_m = dragon_pts[i][3]
        parts.append(add_sphere(f"drib_{i}", 0.54 * r_m, 10, 6,
                                loc=(p0.x, p0.y, p0.z + 0.04 * r_m),
                                scale=(0.24, 1.06, 0.62), rot=(0, 0, ang)))
        if i % 2 == 0:
            parts.append(add_sphere(f"dfin_{i}", 0.34 * r_m, 8, 6,
                                    loc=(p0.x, p0.y, p0.z + 0.24 * r_m),
                                    scale=(0.55, 0.22, 0.78), rot=(0, 0, ang)))

    # Sculpted Horned Tang Imperial Dragon Head roaring upward toward the moon pearl (y ≈ +6.45)!
    hx, hy = 0.0, 6.45
    parts.append(add_sphere("d_head", 0.90, 16, 12, loc=(hx, hy, z_top + 0.25), scale=(1.08, 0.92, 0.48)))
    parts.append(add_sphere("d_snout", 0.64, 14, 10, loc=(hx, hy + 0.68, z_top + 0.24), scale=(1.12, 0.76, 0.42)))
    parts.append(add_sphere("d_nose", 0.34, 10, 8, loc=(hx, hy + 0.96, z_top + 0.34), scale=(1.25, 0.68, 0.55)))
    for sgn in (-1, 1):
        parts.append(add_sphere(f"d_brow_{sgn}", 0.32, 10, 8, loc=(hx + sgn * 0.48, hy + 0.18, z_top + 0.44), scale=(1.1, 0.6, 0.55), rot=(0, 0, -sgn * 0.35)))
        parts.append(add_sphere(f"d_eye_{sgn}", 0.19, 10, 8, loc=(hx + sgn * 0.46, hy + 0.32, z_top + 0.42), scale=(1.0, 1.15, 0.65)))
        parts.append(add_sphere(f"d_mane_{sgn}", 0.46, 10, 8, loc=(hx + sgn * 0.92, hy - 0.18, z_top + 0.22), scale=(1.15, 0.75, 0.45), rot=(0, 0, sgn * 0.4)))
        ant = [
            (hx + sgn * 0.42, hy - 0.15, z_top + 0.34, 1.0),
            (hx + sgn * 1.18, hy - 0.65, z_top + 0.28, 0.78),
            (hx + sgn * 1.88, hy - 0.35, z_top + 0.22, 0.52),
            (hx + sgn * 2.38, hy + 0.12, z_top + 0.18, 0.22),
        ]
        parts.append(add_curve_tube(f"d_antler_{sgn}", ant, radius=0.16, bevel_res=3, res_u=5))
        wh = [
            (hx + sgn * 0.52, hy + 0.74, z_top + 0.28, 0.9),
            (hx + sgn * 1.52, hy + 0.88, z_top + 0.22, 0.65),
            (hx + sgn * 2.35, hy + 0.38, z_top + 0.16, 0.32),
        ]
        parts.append(add_curve_tube(f"d_whisk_{sgn}", wh, radius=0.11, bevel_res=2, res_u=5))

    # Four muscular dragon legs & 5-clawed imperial talons!
    limbs = [
        (-1.45, 4.1, -1), (1.55, 3.3, 1),
        (-1.60, -1.4, -1), (1.65, -2.5, 1),
    ]
    for idx, (lx, ly, sgn) in enumerate(limbs):
        leg_pts = [
            (lx - sgn * 0.85, ly - 0.35, z_top + 0.22, 1.0),
            (lx, ly + 0.15, z_top + 0.26, 0.82),
            (lx + sgn * 0.95, ly + 0.32, z_top + 0.22, 0.65),
        ]
        parts.append(add_curve_tube(f"d_leg_{idx}", leg_pts, radius=0.26, bevel_res=3, res_u=4))
        cx, cy = lx + sgn * 1.02, ly + 0.35
        for f in range(-2, 3):
            fa = (0 if sgn > 0 else math.pi) + f * 0.34
            cpts = [
                (cx, cy, z_top + 0.22, 0.9),
                (cx + math.cos(fa) * 0.62, cy + math.sin(fa) * 0.62, z_top + 0.16, 0.35),
            ]
            parts.append(add_curve_tube(f"d_claw_{idx}_{f}", cpts, radius=0.095, bevel_res=2, res_u=3))

    # ---- D. SWIRLING 3D 祥云 (AUSPICIOUS CLOUD SCROLLS) ACROSS THE FIELD ----
    cloud_spots = [
        (-2.75, 7.2, 0.95), (2.75, 7.0, 0.95),
        (-2.90, 2.2, 1.05), (2.85, 0.8, 1.05),
        (-2.85, -3.9, 1.0), (2.85, -4.6, 1.0),
        (0.0, 1.6, 0.80), (0.0, -4.2, 0.82),
    ]
    for idx, (cx, cy, sc) in enumerate(cloud_spots):
        pts = []
        for s in range(13):
            t = s / 12.0
            ang = t * math.pi * 2.1 + idx * 0.7
            r = 0.85 * sc * (1.0 - 0.55 * t)
            pts.append((cx + math.cos(ang) * r, cy + math.sin(ang) * r, z_top + 0.16, 1.0 - 0.45 * t))
        parts.append(add_curve_tube(f"cloud_{idx}", pts, radius=0.17 * sc, bevel_res=3, res_u=5))

    hp = join_objects(parts, "yulu_dragon_HP")
    add_stone_displacement(hp, strength=0.015, scale=0.45, levels=0)
    mat = make_hanbaiyu_marble_mat("HP_YuluMarble")
    hp.data.materials.clear()
    hp.data.materials.append(mat)

    bake_and_export_asset(hp, "yulu_dragon", target_tris=9200, tex_size=2048, cage_extrusion=0.28, max_ray_dist=0.75, material_tag="marble")


if __name__ == "__main__":
    targets = set(sys.argv[sys.argv.index("--") + 1:]) if "--" in sys.argv else {"all"}
    if "all" in targets or "sumeru_wall" in targets:
        build_sumeru_wall()
    if "all" in targets or "balustrade_panel" in targets:
        build_balustrade_panel()
    if "all" in targets or "wangzhu_post" in targets:
        build_wangzhu_post()
    if "all" in targets or "chishou" in targets:
        build_chishou()
    if "all" in targets or "yulu_dragon" in targets:
        build_yulu_dragon()
    print("\n=== BATCH 1 PODIUM ASSETS COMPLETE ===")
