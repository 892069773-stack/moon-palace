# ============================================================================
#  tools/blender/assets/palace/build_batch2_portico.py
#  Batch 2 V2 Portico & Architecture Hero Assets for 广寒宫 (targeting 100%-px
#  close-up fidelity at [16,257,-646]->[6,258,-674] & ?view=palace):
#    1. plinth_lotus.glb     (carved 16-petal 覆盆莲瓣 marble column base 柱础)
#    2. column_cinnabar.glb  (entasis dusty cinnabar column w/ cracked lacquer & bronze collar)
#    3. dougong_set.glb      (museum-grade 五铺作 Tang 斗拱 w/ 卷杀, 批竹下昂, 斗耳, 青绿彩画)
#    4. dougong_corner.glb   (45° 转角铺作 corner bracket cluster w/ diagonal 角昂)
#    5. lattice_door.glb     (deep 3D mortise-and-tenon 隔扇门/直棂窗 + carved 裙板 + paper submesh)
#    6. plaque_frame.glb     (carved dragon-cloud imperial plaque frame + 3D beveled 宮寒廣)
# ============================================================================
import os
import sys
import math
import bpy
import bmesh
from mathutils import Vector, Matrix

sys.path.insert(0, os.path.dirname(__file__))
from _palace_bake import (
    reset_scene,
    set_active,
    join_objects,
    make_bevel,
    add_stone_displacement,
    make_hanbaiyu_marble_mat,
    make_cinnabar_lacquer_mat,
    make_qinglv_dougong_mat,
    make_aged_bronze_mat,
    bake_and_export_asset,
)


def add_box(name, size, loc=(0, 0, 0), rot=(0, 0, 0), bevel=0.016):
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


def add_sphere(name, radius, segs=14, rings=10, loc=(0, 0, 0), scale=(1, 1, 1), rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segs, ring_count=rings, radius=radius, location=loc, rotation=rot)
    o = bpy.context.active_object
    o.name = name
    o.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return o


def add_torus(name, maj_r, min_r, maj_seg=24, min_seg=10, loc=(0, 0, 0), rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_torus_add(
        major_radius=maj_r, minor_radius=min_r,
        major_segments=maj_seg, minor_segments=min_seg,
        location=loc, rotation=rot,
    )
    o = bpy.context.active_object
    o.name = name
    return o


def add_curve_tube(name, pts, radius=0.05, bevel_res=2, res_u=5):
    curve = bpy.data.curves.new(name + "_crv", "CURVE")
    curve.dimensions = "3D"
    curve.resolution_u = res_u
    curve.bevel_depth = radius
    curve.bevel_resolution = bevel_res
    curve.use_fill_caps = True
    sp = curve.splines.new("POLY")
    sp.points.add(len(pts) - 1)
    for i, p in enumerate(pts):
        sp.points[i].co = (p[0], p[1], p[2], 1.0)
        sp.points[i].radius = p[3] if len(p) > 3 else 1.0
    obj = bpy.data.objects.new(name, curve)
    bpy.context.collection.objects.link(obj)
    set_active(obj)
    bpy.ops.object.convert(target="MESH")
    return bpy.context.active_object


def add_extruded_poly(name, pts_2d, depth, loc=(0, 0, 0), rot=(0, 0, 0), bevel=0.014):
    """Build a solid extruded 2D polygon centered in thickness along local Z, then move/rotate."""
    curve = bpy.data.curves.new(name + "_poly", "CURVE")
    curve.dimensions = "2D"
    curve.fill_mode = "BOTH"
    curve.extrude = depth * 0.5
    if bevel > 0:
        curve.bevel_depth = bevel
        curve.bevel_resolution = 2
    sp = curve.splines.new("POLY")
    sp.use_cyclic_u = True
    sp.points.add(len(pts_2d) - 1)
    for i, (x, y) in enumerate(pts_2d):
        sp.points[i].co = (x, y, 0.0, 1.0)
    obj = bpy.data.objects.new(name, curve)
    bpy.context.collection.objects.link(obj)
    set_active(obj)
    bpy.ops.object.convert(target="MESH")
    o = bpy.context.active_object
    o.name = name
    o.location = loc
    o.rotation_euler = rot
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    return o


# ============================================================================
#  1. CARVED WHITE-MARBLE LOTUS COLUMN BASE (plinth_lotus.glb)
#     Normalized unit height Z ∈ [0, 1.0], footprint ~1.6×1.6 m (scaled per column diameter!)
# ============================================================================
def build_plinth_lotus():
    reset_scene()
    parts = []

    # Stepped beveled square stone plinth (方趺, z=0..0.38) w/ recessed Sumeru waist channel
    parts.append(add_box("sq_bot", (1.64, 1.64, 0.16), (0, 0, 0.08), bevel=0.025))
    parts.append(add_box("sq_waist", (1.50, 1.50, 0.12), (0, 0, 0.21), bevel=0.016))
    parts.append(add_box("sq_top", (1.60, 1.60, 0.12), (0, 0, 0.32), bevel=0.024))

    # Four sculpted corner 如意 (ruyi cloud-ear) corner bosses on the square stone deck!
    for sx in (-1, 1):
        for sy in (-1, 1):
            parts.append(add_sphere(f"corner_ruyi_{sx}_{sy}", 0.14, 10, 8,
                                    loc=(sx * 0.63, sy * 0.63, 0.40), scale=(1.1, 1.1, 0.52)))

    # Octagonal chamfered stone collar (z=0.38..0.52)
    parts.append(add_cyl("oct_collar", 0.78, 0.72, 0.16, verts=8, loc=(0, 0, 0.44), rot=(0, 0, math.pi / 8), bevel=0.018))

    # Sculpted inverted lotus drum core (覆盆, z=0.48..0.92)
    parts.append(add_cyl("drum_low", 0.71, 0.65, 0.24, verts=24, loc=(0, 0, 0.60)))
    parts.append(add_cyl("drum_up", 0.65, 0.54, 0.24, verts=24, loc=(0, 0, 0.82)))

    # 16 individually sculpted overlapping 覆盆莲瓣 (carved double-tiered inverted lotus petals!)
    for i in range(16):
        a = (i / 16.0) * math.pi * 2.0
        px = math.cos(a) * 0.65
        py = math.sin(a) * 0.65
        petal = add_sphere(f"lotus_p_{i}", 1.0, 10, 8, scale=(0.14, 0.09, 0.24))
        for v in petal.data.vertices:
            # Pointed downward tip, raised central lotus rib
            t = max(0.0, min(1.0, (v.co.z / 0.24 + 1.0) * 0.5))
            v.co.x *= max(0.18, math.sin(t * math.pi * 0.88) ** 0.65)
            v.co.y *= (1.0 + 0.25 * max(0.0, 1.0 - abs(v.co.x) / 0.10))
        petal.data.update()
        petal.location = (px, py, 0.68)
        petal.rotation_euler = (-0.28, 0.0, a - math.pi * 0.5)
        set_active(petal)
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        parts.append(petal)

    # Secondary smaller offset lotus tips peeking between outer petals
    for i in range(16):
        a = ((i + 0.5) / 16.0) * math.pi * 2.0
        parts.append(add_sphere(f"lotus_sub_{i}", 0.09, 8, 6,
                                loc=(math.cos(a) * 0.69, math.sin(a) * 0.69, 0.53),
                                scale=(1.0, 0.85, 1.2), rot=(0, 0, a)))

    # Carved beaded ring (连珠纹) & flat circular stone seat (柱櫍, z=0.88..1.00)
    parts.append(add_torus("bead_ring", 0.56, 0.036, 24, 8, loc=(0, 0, 0.88)))
    parts.append(add_cyl("seat_ring", 0.55, 0.52, 0.12, verts=24, loc=(0, 0, 0.94), bevel=0.015))

    hp = join_objects(parts, "plinth_lotus_HP")
    add_stone_displacement(hp, strength=0.008, scale=0.30, levels=0)
    mat = make_hanbaiyu_marble_mat("HP_PlinthMarble")
    hp.data.materials.clear()
    hp.data.materials.append(mat)

    bake_and_export_asset(hp, "plinth_lotus", target_tris=2600, tex_size=1024, cage_extrusion=0.08, max_ray_dist=0.25, material_tag="marble")


# ============================================================================
#  2. LACQUERED ENTASIS TANG COLUMN (column_cinnabar.glb)
#     Normalized unit height Z ∈ [0, 1.0], diameter 1.0 (radius 0.5 -> scaled by (diam, height, diam))
#     Includes subtle entasis taper (卷杀), weathered vertical timber grain & cracked cinnabar,
#     and carved decorative base/neck bronze-lacquer bands!
# ============================================================================
def build_column_cinnabar():
    reset_scene()
    parts = []

    # High-poly multi-segment entasis shaft (Z ∈ [0, 1.0], radius ~0.50 -> 0.515 -> 0.445)
    segs_r = 28
    segs_z = 24
    bm = bmesh.new()
    rings = []
    for j in range(segs_z + 1):
        t = j / segs_z
        # Authentic Tang entasis (卷杀): subtle swell at 25% height, gentle taper at top
        if t < 0.25:
            r = 0.50 + 0.016 * math.sin((t / 0.25) * math.pi * 0.5)
        else:
            u = (t - 0.25) / 0.75
            r = 0.516 - 0.072 * (u ** 1.45)
        ring = []
        for i in range(segs_r):
            a = (i / segs_r) * math.pi * 2.0
            # Subtle hand-planed organic timber fluting (micro-variation)
            flute = 1.0 + 0.004 * math.sin(a * 14.0) * math.sin(t * math.pi)
            ring.append(bm.verts.new((math.cos(a) * r * flute, math.sin(a) * r * flute, t)))
        rings.append(ring)

    for j in range(segs_z):
        for i in range(segs_r):
            ni = (i + 1) % segs_r
            bm.faces.new((rings[j][i], rings[j][ni], rings[j + 1][ni], rings[j + 1][i]))
    # Cap top & bottom
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    mesh = bpy.data.meshes.new("col_shaft_m")
    bm.to_mesh(mesh)
    bm.free()
    shaft = bpy.data.objects.new("col_shaft", mesh)
    bpy.context.collection.objects.link(shaft)
    parts.append(shaft)

    # Molded protective base collar ring (柱脚箍) & upper capital astragal necking rings (柱头箍)
    parts.append(add_torus("base_collar", 0.506, 0.018, 28, 8, loc=(0, 0, 0.018)))
    parts.append(add_torus("base_collar2", 0.508, 0.011, 28, 8, loc=(0, 0, 0.048)))
    parts.append(add_torus("neck_ring1", 0.452, 0.016, 28, 8, loc=(0, 0, 0.945)))
    parts.append(add_torus("neck_ring2", 0.448, 0.012, 28, 8, loc=(0, 0, 0.975)))

    hp = join_objects(parts, "column_cinnabar_HP")
    add_stone_displacement(hp, strength=0.006, scale=0.18, levels=0, name="WoodGrain")
    mat = make_cinnabar_lacquer_mat("HP_ColumnCinnabar")
    hp.data.materials.clear()
    hp.data.materials.append(mat)

    bake_and_export_asset(hp, "column_cinnabar", target_tris=1400, tex_size=1024, cage_extrusion=0.04, max_ray_dist=0.14, metallic_const=0.04, material_tag="lacquer")


# ============================================================================
#  3 & 4. MUSEUM-GRADE TANG DOUGONG BRACKET SETS (dougong_set.glb & dougong_corner.glb)
#         Authentic 五铺作单抄单下昂 with:
#           • Curved beveled 卷杀 boat-belly 栱 arms + recessed 拱眼 relief grooves
#           • Slotted 斗耳 + curved concave 斗欹 + 斗平 on EVERY 栌斗/散斗/齐心斗/交互斗
#           • Sharp beveled 批竹下昂 cantilevered lever beak + scrolled 耍头 nose
#           • Baked 青绿彩画 (mineral teal-green + antique-gold beveled edges + crevice AO!)
#         Local origin at bottom-center of 栌斗 (Z=0); projects OUTWARD along Blender -Y (= Three +Z)!
# ============================================================================
def _make_tang_dou(name, w, h, loc=(0, 0, 0)):
    """Authentic 3-part Tang 斗 (flared concave 斗欹 waist + beveled 斗平 + cross-slotted 斗耳!)."""
    objs = []
    px, py, pz = loc
    ear_h = h * 0.42
    waist_h = h * 0.46
    base_h = h * 0.12

    # Base pad (斗平)
    objs.append(add_box(name + "_base", (w * 0.62, w * 0.62, base_h), (px, py, pz + base_h * 0.5), bevel=0.01))
    # Concave beveled waist (斗欹)
    objs.append(add_cyl(name + "_waist", w * 0.44, w * 0.68, waist_h, verts=4,
                        loc=(px, py, pz + base_h + waist_h * 0.5), rot=(0, 0, math.pi / 4.0), bevel=0.015))
    # Four corner 斗耳 (slotted mortise ears leaving real cross-channels for 栱 arms!)
    ear_w = w * 0.34
    off = w * 0.31
    ez = pz + base_h + waist_h + ear_h * 0.5
    for sx in (-1, 1):
        for sy in (-1, 1):
            objs.append(add_box(f"{name}_ear_{sx}_{sy}", (ear_w, ear_w, ear_h), (px + sx * off, py + sy * off, ez), bevel=0.012))
    # Solid inner bridge connecting ears below slot depth
    objs.append(add_box(name + "_core", (w * 0.92, w * 0.92, ear_h * 0.38), (px, py, pz + base_h + waist_h + ear_h * 0.19), bevel=0.01))
    return objs


def _make_tang_gong(name, length, height, thick, loc=(0, 0, 0), rot_z=0.0):
    """Curved Tang 卷杀 boat-shaped 栱 arm with beveled upturned ends & carved arch relief."""
    hl = length * 0.5
    # 10-point smooth Tang 卷杀 (Juansha) curve profile in XY, extruded along thickness -> rotated upright!
    pts = [
        (-hl, height),
        (hl, height),
        (hl, height * 0.68),
        (hl * 0.92, height * 0.38),
        (hl * 0.76, height * 0.14),
        (hl * 0.52, 0.0),
        (-hl * 0.52, 0.0),
        (-hl * 0.76, height * 0.14),
        (-hl * 0.92, height * 0.38),
        (-hl, height * 0.68),
    ]
    # Extrude in local Z (thickness), then rotate +90° around X so 2D Y becomes Blender +Z (UP!)
    arm = add_extruded_poly(name, pts, thick, loc=loc, rot=(math.pi * 0.5, 0.0, rot_z), bevel=0.018)
    # Recessed decorative horizontal relief ridge (拱眼彩画框) along both faces
    r_w = length * 0.56
    r_h = height * 0.34
    rx, ry, rz = loc
    ox = -math.sin(rot_z) * (thick * 0.5 + 0.012)
    oy =  math.cos(rot_z) * (thick * 0.5 + 0.012)
    b1 = add_box(name + "_rib1", (r_w, 0.032, r_h), (rx + ox, ry + oy, rz + height * 0.58), rot=(0, 0, rot_z), bevel=0.008)
    b2 = add_box(name + "_rib2", (r_w, 0.032, r_h), (rx - ox, ry - oy, rz + height * 0.58), rot=(0, 0, rot_z), bevel=0.008)
    return [arm, b1, b2]


def _make_tang_ang(name, length, height, thick, drop_z, loc=(0, 0, 0), rot_z=0.0):
    """Authentic sloping Tang 批竹下昂 (pointed split-bamboo cantilever lever projecting along Blender -Y!)."""
    back = -length * 0.34
    front = length * 0.66
    # Profile in XY where +X is forward -> we rotate so +X points along Blender -Y (rot_z - pi/2)!
    pts = [
        (back, height * 0.55),
        (front - height * 0.65, height * 0.55 - drop_z),
        (front, -height * 0.45 - drop_z),                  # sharp pointed chisel beak (批竹昂嘴)
        (front - height * 1.15, -height * 0.45 - drop_z + 0.14),
        (back, -height * 0.45),
    ]
    ang = add_extruded_poly(name, pts, thick, loc=loc, rot=(math.pi * 0.5, 0.0, rot_z - math.pi * 0.5), bevel=0.018)
    return [ang]


def _collect_straight_dougong_parts(prefix="dg", rot_z=0.0):
    """Build one complete Tang 五铺作 bracket cluster projecting outward along Blender -Y (rotated by rot_z)."""
    parts = []
    rz_mat = Matrix.Rotation(rot_z, 4, "Z")

    def xform(x, y, z):
        v = rz_mat @ Vector((x, y, z))
        return (v.x, v.y, v.z)

    # 1. Monumental 栌斗 (Ludou, z=0..0.54)
    parts += _make_tang_dou(f"{prefix}_ludou", 0.98, 0.54, xform(0, 0, 0))

    # 2. First Jump (一跳): longitudinal curved 泥道拱 (X) + outward curved 华拱 (-Y!)
    parts += _make_tang_gong(f"{prefix}_nidao", 2.10, 0.38, 0.34, xform(0, 0, 0.48), rot_z)
    parts += _make_tang_gong(f"{prefix}_huagong1", 1.80, 0.40, 0.34, xform(0, -0.26, 0.48), rot_z + math.pi * 0.5)
    # 散斗 & 交互斗 on 1st jump
    parts += _make_tang_dou(f"{prefix}_sd1L", 0.36, 0.26, xform(-0.86, 0, 0.84))
    parts += _make_tang_dou(f"{prefix}_sd1R", 0.36, 0.26, xform(0.86, 0, 0.84))
    parts += _make_tang_dou(f"{prefix}_jhd1", 0.44, 0.28, xform(0, -0.94, 0.84))

    # 3. Second Jump (二跳): wider 慢拱 + cross-arm 瓜子拱 + 2nd outward 华拱 (-Y)
    parts += _make_tang_gong(f"{prefix}_mangong", 2.76, 0.38, 0.32, xform(0, 0, 1.06), rot_z)
    parts += _make_tang_gong(f"{prefix}_guazi1", 1.82, 0.36, 0.30, xform(0, -0.94, 1.08), rot_z)
    parts += _make_tang_gong(f"{prefix}_huagong2", 2.26, 0.40, 0.32, xform(0, -0.74, 1.08), rot_z + math.pi * 0.5)
    # 散斗 & 齐心斗 on 2nd jump
    parts += _make_tang_dou(f"{prefix}_sd2L", 0.35, 0.24, xform(-1.18, 0, 1.42))
    parts += _make_tang_dou(f"{prefix}_qxd2", 0.35, 0.24, xform(0, 0, 1.42))
    parts += _make_tang_dou(f"{prefix}_sd2R", 0.35, 0.24, xform(1.18, 0, 1.42))
    parts += _make_tang_dou(f"{prefix}_sd2fL", 0.35, 0.24, xform(-0.74, -0.94, 1.42))
    parts += _make_tang_dou(f"{prefix}_sd2fR", 0.35, 0.24, xform(0.74, -0.94, 1.42))
    parts += _make_tang_dou(f"{prefix}_jhd2", 0.42, 0.26, xform(0, -1.68, 1.44))

    # 4. Third Tier: Dramatic sloping Tang 批竹下昂 cantilever + scrolled 耍头 + outer 令拱 + 替木!
    parts += _make_tang_ang(f"{prefix}_ang", 3.30, 0.38, 0.30, 0.78, xform(0, -0.58, 1.88), rot_z)
    # Carved scrolled 耍头 (curved timber nose perched above the ang!)
    parts += _make_tang_gong(f"{prefix}_shuatou", 1.50, 0.32, 0.26, xform(0, -1.35, 1.72), rot_z + math.pi * 0.5)
    parts += _make_tang_gong(f"{prefix}_ling1", 2.58, 0.36, 0.30, xform(0, -0.94, 1.62), rot_z)
    parts += _make_tang_gong(f"{prefix}_ling2", 2.22, 0.36, 0.30, xform(0, -1.68, 1.64), rot_z)
    # Top 散斗 + 齐心斗 + bolster 替木 supporting eave purlin
    parts += _make_tang_dou(f"{prefix}_sd3L", 0.35, 0.24, xform(-0.92, -1.68, 1.96))
    parts += _make_tang_dou(f"{prefix}_qxd3", 0.35, 0.24, xform(0, -1.68, 1.96))
    parts += _make_tang_dou(f"{prefix}_sd3R", 0.35, 0.24, xform(0.92, -1.68, 1.96))
    parts.append(add_box(f"{prefix}_timu", (2.52, 0.36, 0.24), xform(0, -1.68, 2.28), rot=(0, 0, rot_z), bevel=0.02))
    return parts


def build_dougong_set():
    reset_scene()
    parts = _collect_straight_dougong_parts("dg", rot_z=0.0)
    hp = join_objects(parts, "dougong_set_HP")
    mat = make_qinglv_dougong_mat("HP_DougongQingLv")
    hp.data.materials.clear()
    hp.data.materials.append(mat)
    bake_and_export_asset(hp, "dougong_set", target_tris=5200, tex_size=1024, cage_extrusion=0.08, max_ray_dist=0.25, material_tag="dougong")


def build_dougong_corner():
    reset_scene()
    # Orthogonal south (-Y) & east (+X -> rot_z = +pi/2) clusters + 45° diagonal 角昂 (+X,-Y -> rot_z = +pi/4)!
    parts = _collect_straight_dougong_parts("dgc_s", rot_z=0.0)
    parts += _collect_straight_dougong_parts("dgc_e", rot_z=math.pi * 0.5)
    # Diagonal 45° corner curved 华拱 + dramatic twin protruding 角昂 beaks!
    diag = math.pi * 0.25
    parts += _make_tang_gong("dgc_diag_hg", 2.65, 0.40, 0.34, (0.68, -0.68, 0.96), diag + math.pi * 0.5)
    parts += _make_tang_ang("dgc_diag_ang1", 4.15, 0.40, 0.32, 0.96, (0.38, -0.38, 1.92), diag)
    parts += _make_tang_ang("dgc_diag_ang2", 3.60, 0.34, 0.28, 0.78, (0.58, -0.58, 1.56), diag)
    parts += _make_tang_dou("dgc_diag_dou", 0.46, 0.28, (1.28, -1.28, 1.32))

    hp = join_objects(parts, "dougong_corner_HP")
    mat = make_qinglv_dougong_mat("HP_DougongCornerQingLv")
    hp.data.materials.clear()
    hp.data.materials.append(mat)
    bake_and_export_asset(hp, "dougong_corner", target_tris=7200, tex_size=1024, cage_extrusion=0.08, max_ray_dist=0.25, material_tag="dougong")


# ============================================================================
#  5. DEEP 3D MORTISE-AND-TENON TANG LATTICE DOOR BAY (lattice_door.glb)
#     Normalized unit width X ∈ [-0.5, +0.5] (1.0 m), height Z ∈ [0, 1.0] (1.0 m)
#     so it scales cleanly to ANY bay width & column height across the palace!
#     Actually better: author at true architectural bay scale 4.0 m × 8.0 m (2-leaf 隔扇门)
#     with real 3D carved stiles, vertical 直棂 mullions, 3D 菱花 diamond upper fretwork,
#     deeply molded 裙板 carved waist panels, bronze studs, AND a separate translucent
#     silver-white rice-paper backing pane (separate unbaked material slot `palace_shoji_paper`)!
# ============================================================================
def build_lattice_door():
    reset_scene()
    W = 4.0
    H = 8.0
    hw = W * 0.5
    D = 0.22
    parts = []

    # Outer monumental door surround frame
    parts.append(add_box("fr_top", (W, D + 0.08, 0.26), (0, 0, H - 0.13), bevel=0.018))
    parts.append(add_box("fr_bot", (W, D + 0.08, 0.24), (0, 0, 0.12), bevel=0.018))
    for sgn in (-1, 1):
        parts.append(add_box(f"fr_side_{sgn}", (0.20, D + 0.06, H), (sgn * (hw - 0.10), 0, H * 0.5), bevel=0.018))

    # Build TWO symmetrical palace door leaves (隔扇) inside the bay!
    leaf_w = (W - 0.40) * 0.5  # 1.80 m each
    waist_z = H * 0.30         # 2.40 m solid carved 裙板 lower kick-panel
    trans_z = H * 0.80         # 6.40 m upper 菱花 diamond transom

    for leaf_i, lx in enumerate((-leaf_w * 0.5 - 0.02, leaf_w * 0.5 + 0.02)):
        lhw = leaf_w * 0.5 - 0.03
        # Vertical stiles (边梃) & horizontal rails (抹头)
        for sgn in (-1, 1):
            parts.append(add_box(f"stile_{leaf_i}_{sgn}", (0.14, D, H - 0.44), (lx + sgn * (lhw - 0.07), 0, H * 0.5), bevel=0.015))
        for rz, rh in ((0.30, 0.16), (waist_z - 0.08, 0.18), (waist_z + 0.22, 0.14), (trans_z, 0.16), (H - 0.32, 0.16)):
            parts.append(add_box(f"rail_{leaf_i}_{rz:.2f}", (leaf_w - 0.06, D, rh), (lx, 0, rz), bevel=0.014))

        # 1. Lower deeply carved 裙板 (solid wood waist panel, z=0.38..waist_z-0.16)
        panel_h = waist_z - 0.52
        panel_cz = 0.38 + panel_h * 0.5
        parts.append(add_box(f"qunban_{leaf_i}", (leaf_w - 0.28, 0.10, panel_h), (lx, 0, panel_cz), bevel=0.01))
        # Double-sided carved recessed molding border & central ruyi cloud-medallion relief!
        for sy in (-0.065, 0.065):
            # Inner carved bevel frame
            parts.append(add_box(f"qf_t_{leaf_i}_{sy}", (leaf_w - 0.46, 0.05, 0.09), (lx, sy, panel_cz + panel_h * 0.36), bevel=0.01))
            parts.append(add_box(f"qf_b_{leaf_i}_{sy}", (leaf_w - 0.46, 0.05, 0.09), (lx, sy, panel_cz - panel_h * 0.36), bevel=0.01))
            for sx in (-1, 1):
                parts.append(add_box(f"qf_s_{leaf_i}_{sy}_{sx}", (0.09, 0.05, panel_h * 0.78), (lx + sx * (lhw - 0.26), sy, panel_cz), bevel=0.01))
            # Carved central cloud-lotus medallion + bronze door ring boss
            parts.append(add_sphere(f"qmed_{leaf_i}_{sy}", 0.24, 12, 8, loc=(lx, sy, panel_cz), scale=(1.1, 0.26, 1.35)))
            parts.append(add_torus(f"qring_{leaf_i}_{sy}", 0.11, 0.022, 14, 6, loc=(lx + (0.45 if leaf_i == 0 else -0.45), sy * 1.4, waist_z - 0.10), rot=(math.pi * 0.5, 0, 0)))

        # 2. Middle Tang 涤环板 / 直棂窗 (deep 3D mortise-and-tenon vertical mullions + horizontal cross-bars!)
        mull_bot = waist_z + 0.28
        mull_top = trans_z - 0.08
        mull_h = mull_top - mull_bot
        mull_cz = (mull_bot + mull_top) * 0.5
        n_v = 6
        inner_w = leaf_w - 0.34
        for vi in range(1, n_v):
            vx = lx - inner_w * 0.5 + (vi / n_v) * inner_w
            parts.append(add_box(f"vmul_{leaf_i}_{vi}", (0.055, D * 0.72, mull_h), (vx, 0, mull_cz), bevel=0.009))
        n_h = 6
        for hi in range(1, n_h):
            hz = mull_bot + (hi / n_h) * mull_h
            parts.append(add_box(f"hmul_{leaf_i}_{hi}", (inner_w, D * 0.58, 0.048), (lx, 0, hz), bevel=0.008))

        # 3. Upper 菱花格心 (3D carved diagonal diamond lattice fretwork in transom, z=trans_z+0.08..H-0.38!)
        tr_bot = trans_z + 0.08
        tr_top = H - 0.38
        tr_h = tr_top - tr_bot
        tr_cz = (tr_bot + tr_top) * 0.5
        n_d = 4
        cell_w = inner_w / n_d
        diag_len = math.hypot(cell_w * 0.5, tr_h * 0.5)
        diag_ang = math.atan2(tr_h * 0.5, cell_w * 0.5)
        for di in range(n_d):
            dcx = lx - inner_w * 0.5 + (di + 0.5) * cell_w
            for sx in (-1, 1):
                for sz in (-1, 1):
                    # 4 struts forming one 3D carved diamond per transom cell
                    parts.append(add_box(
                        f"dia_{leaf_i}_{di}_{sx}_{sz}",
                        (diag_len, D * 0.62, 0.048),
                        (dcx + sx * cell_w * 0.25, 0, tr_cz + sz * tr_h * 0.25),
                        rot=(0, sx * sz * diag_ang, 0),
                        bevel=0.007,
                    ))

    hp = join_objects(parts, "lattice_door_HP")
    mat = make_cinnabar_lacquer_mat("HP_DoorLacquer")
    hp.data.materials.clear()
    hp.data.materials.append(mat)

    # Separate translucent glowing rice-paper pane sub-mesh (clean UV 0..1, unbaked so palace.js applies shojiGlow!)
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, 0.015, (waist_z + 0.25 + H - 0.30) * 0.5))
    paper = bpy.context.active_object
    paper.name = "shoji_paper"
    paper.scale = (W - 0.44, 0.025, H - waist_z - 0.55)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    pmat = bpy.data.materials.new("palace_shoji_paper")
    pmat.use_nodes = True
    bsdf = pmat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (0.76, 0.80, 0.86, 1.0)
        bsdf.inputs["Roughness"].default_value = 0.68
        if "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = (0.81, 0.86, 1.0, 1.0)
            bsdf.inputs["Emission Strength"].default_value = 0.28
    paper.data.materials.clear()
    paper.data.materials.append(pmat)

    bake_and_export_asset(
        hp, "lattice_door",
        target_tris=4600, tex_size=1024,
        cage_extrusion=0.06, max_ray_dist=0.18,
        metallic_const=0.06, material_tag="lacquer",
        extra_unbaked_objs=[paper],
    )


# ============================================================================
#  6. CARVED IMPERIAL PLAQUE FRAME (plaque_frame.glb) — 9.8×4.8 m carved dragon-cloud
#     frame with corner clasps & recessed lacquer tablet backing (front calligraphy plane
#     stays razor-sharp in palace.js or rides directly inside the sculpted 3D frame!)
# ============================================================================
def build_plaque_frame():
    reset_scene()
    W, H, D = 9.8, 4.8, 0.48
    hw, hh = W * 0.5, H * 0.5
    parts = []

    # Solid recessed backing board
    parts.append(add_box("board", (W - 0.4, D * 0.6, H - 0.4), (0, 0.08, 0), bevel=0.02))

    # Deep stepped beveled outer carved frame (龙纹匾框) projecting forward (-Y = Three +Z!)
    fw = 0.44
    parts.append(add_box("top_bar", (W + 0.16, D, fw), (0, -0.04, hh - fw * 0.5), bevel=0.045))
    parts.append(add_box("bot_bar", (W + 0.16, D, fw), (0, -0.04, -hh + fw * 0.5), bevel=0.045))
    for sgn in (-1, 1):
        parts.append(add_box(f"side_{sgn}", (fw, D, H), (sgn * (hw - fw * 0.5), -0.04, 0), bevel=0.045))
        # Inner stepped gilt fillet molding
        parts.append(add_box(f"fil_s_{sgn}", (0.14, 0.22, H - 0.82), (sgn * (hw - fw - 0.08), -0.14, 0), bevel=0.02))
    parts.append(add_box("fil_t", (W - 0.82, 0.22, 0.14), (0, -0.14, hh - fw - 0.08), bevel=0.02))
    parts.append(add_box("fil_b", (W - 0.82, 0.22, 0.14), (0, -0.14, -hh + fw + 0.08), bevel=0.02))

    # Carved cloud-scroll medallions along the 4 frame edges + 4 corner dragon-cloud clasps!
    for sx in (-1, 1):
        for sz in (-1, 1):
            parts.append(add_box(f"clasp_{sx}_{sz}", (0.68, 0.56, 0.68), (sx * (hw - 0.24), -0.08, sz * (hh - 0.24)), bevel=0.05))
            parts.append(add_sphere(f"cboss_{sx}_{sz}", 0.18, 10, 8, loc=(sx * (hw - 0.24), -0.34, sz * (hh - 0.24)), scale=(1.1, 0.45, 1.1)))
    for i in range(-4, 5):
        px = i * 0.96
        for sz in (-1, 1):
            pts = [
                (px - 0.34, -0.28, sz * (hh - 0.22), 0.7),
                (px,        -0.31, sz * (hh - 0.14), 1.0),
                (px + 0.34, -0.28, sz * (hh - 0.26), 0.7),
            ]
            parts.append(add_curve_tube(f"pcloud_{i}_{sz}", pts, radius=0.075, bevel_res=2, res_u=4))

    # Top imperial finial crest (龙头匾额顶)
    parts.append(add_sphere("crest_c", 0.56, 14, 10, loc=(0, -0.12, hh + 0.16), scale=(1.6, 0.55, 0.78)))
    for sgn in (-1, 1):
        parts.append(add_sphere(f"crest_w_{sgn}", 0.38, 12, 8, loc=(sgn * 0.95, -0.12, hh + 0.04), scale=(1.5, 0.5, 0.55), rot=(0, sgn * 0.25, 0)))

    hp = join_objects(parts, "plaque_frame_HP")
    mat = make_qinglv_dougong_mat("HP_PlaqueFrame")
    hp.data.materials.clear()
    hp.data.materials.append(mat)

    bake_and_export_asset(hp, "plaque_frame", target_tris=2600, tex_size=1024, cage_extrusion=0.10, max_ray_dist=0.30, material_tag="dougong")


if __name__ == "__main__":
    targets = set(sys.argv[sys.argv.index("--") + 1:]) if "--" in sys.argv else {"all"}
    if "all" in targets or "plinth_lotus" in targets:
        build_plinth_lotus()
    if "all" in targets or "column_cinnabar" in targets:
        build_column_cinnabar()
    if "all" in targets or "dougong_set" in targets:
        build_dougong_set()
    if "all" in targets or "dougong_corner" in targets:
        build_dougong_corner()
    if "all" in targets or "lattice_door" in targets:
        build_lattice_door()
    if "all" in targets or "plaque_frame" in targets:
        build_plaque_frame()
    print("\n=== BATCH 2 PORTICO ASSETS COMPLETE ===")
