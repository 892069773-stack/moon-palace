# ============================================================================
#  tools/blender/assets/palace/build_batch3_roof_interior.py
#  Batch 3 V2 Roof Sculptures & Moon God Sanctuary Interior Assets (R5-P0-01 + R5-P1-03):
#    1. chiwen.glb          (hero Tang sculpted 鸱吻 dragon-fish ridge finial)
#    2. ridge_beast.glb     (sculpted crouching Tang 脊兽 guardian beast on tile saddle)
#    3. wadang_tile.glb     (sculpted glazed 筒瓦 barrel end + lotus 瓦当 + scalloped 滴水)
#    4. wind_bell.glb       (sculpted Tang bronze 风铎 eave bell + chain + lotus leaf)
#    5. zaojing_ceiling.glb (imperial stepped octagonal coffered 藻井 dome above Moon God!)
#    6. throne_screen.glb   (deep carved 5-panel imperial lacquer 屏风 behind Moon God!)
#    7. bronze_censer.glb   (sculpted 饕餮/博山炉 bronze tripod censer for terrace & hall!)
# ============================================================================
import os
import sys
import math
import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(__file__))
from _palace_bake import (
    reset_scene,
    set_active,
    join_objects,
    make_bevel,
    add_stone_displacement,
    make_glazed_tile_mat,
    make_aged_bronze_mat,
    make_qinglv_dougong_mat,
    make_cinnabar_lacquer_mat,
    bake_and_export_asset,
)


def add_box(name, size, loc=(0, 0, 0), rot=(0, 0, 0), bevel=0.015):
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


def add_torus(name, maj_r, min_r, maj_seg=22, min_seg=8, loc=(0, 0, 0), rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_torus_add(
        major_radius=maj_r, minor_radius=min_r,
        major_segments=maj_seg, minor_segments=min_seg,
        location=loc, rotation=rot,
    )
    o = bpy.context.active_object
    o.name = name
    return o


def add_curve_tube(name, pts, radius=0.08, bevel_res=3, res_u=6):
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


# ============================================================================
#  1. HERO TANG CHIWEN RIDGE FINIAL (chiwen.glb) — Height ≈ 4.2 m, base at Z=0
#     Sweeping curved Tang 鸱吻 dragon-fish tail curving inward along +X!
# ============================================================================
def build_chiwen():
    reset_scene()
    parts = []

    # Ridge saddle base clamping over main ridge
    parts.append(add_box("saddle", (1.65, 1.05, 0.58), (0.15, 0, 0.29), bevel=0.045))

    # Sweeping muscular S-curve dragon-fish body soaring from Z=0.4 up to Z=4.15 and curling inward!
    spine_pts = [
        (-0.20, 0, 0.55, 1.05),
        ( 0.45, 0, 0.92, 1.12),
        ( 0.92, 0, 1.65, 1.02),
        ( 1.04, 0, 2.55, 0.92),
        ( 0.80, 0, 3.45, 0.78),
        ( 0.28, 0, 4.02, 0.62),
        (-0.36, 0, 4.08, 0.48),
        (-0.74, 0, 3.62, 0.34),
        (-0.55, 0, 3.16, 0.24),
    ]
    parts.append(add_curve_tube("chiwen_body", spine_pts, radius=0.46, bevel_res=4, res_u=6))

    # Carved layered scales & sweeping fan dorsal tail spines along the outer arc!
    for i in range(1, len(spine_pts) - 1):
        px, _, pz, rm = spine_pts[i]
        nxt = spine_pts[i + 1]
        ang = math.atan2(nxt[2] - pz, nxt[0] - px)
        # Flank sculpted ribs
        for sy in (-1, 1):
            parts.append(add_sphere(f"c_scale_{i}_{sy}", 0.36 * rm, 10, 6,
                                    loc=(px, sy * 0.34 * rm, pz),
                                    scale=(0.95, 0.42, 0.55), rot=(0, -ang, 0)))
        # Dramatic serrated outer dorsal crest spines (背鳍) silhouetted against the moon!
        nx = math.sin(ang) * (0.58 * rm)
        nz = -math.cos(ang) * (0.58 * rm)
        parts.append(add_sphere(f"c_fin_{i}", 0.34 * rm, 8, 6,
                                loc=(px + nx, 0, pz + nz),
                                scale=(1.45, 0.26, 0.55), rot=(0, -ang + 0.35, 0)))

    # Fierce Dragon Head at base biting the ridge (-X facing inward toward ridge center!)
    parts.append(add_sphere("c_head", 0.56, 14, 10, loc=(-0.22, 0, 0.88), scale=(1.15, 0.92, 0.85)))
    parts.append(add_sphere("c_snout", 0.40, 12, 8, loc=(-0.72, 0, 0.82), scale=(1.05, 0.86, 0.65)))
    parts.append(add_sphere("c_jaw", 0.34, 12, 8, loc=(-0.58, 0, 0.42), scale=(1.1, 0.80, 0.42)))
    for sy in (-1, 1):
        parts.append(add_sphere(f"c_eye_{sy}", 0.14, 10, 8, loc=(-0.38, sy * 0.42, 1.12)))
        parts.append(add_sphere(f"c_brow_{sy}", 0.20, 10, 8, loc=(-0.30, sy * 0.44, 1.28), scale=(1.2, 0.5, 0.6)))
        # Swept curved horn & jaw fang
        hpts = [(-0.15, sy * 0.28, 1.32, 0.9), (0.28, sy * 0.38, 1.85, 0.6), (0.55, sy * 0.30, 2.35, 0.25)]
        parts.append(add_curve_tube(f"c_horn_{sy}", hpts, radius=0.10, bevel_res=2, res_u=4))
        parts.append(add_cyl(f"c_fang_{sy}", 0.06, 0.01, 0.28, 8, loc=(-0.78, sy * 0.24, 0.62), rot=(math.pi, 0, 0)))

    # Ornate sword-hilt crest (剑把) rising behind neck
    parts.append(add_box("sword_hilt", (0.26, 0.22, 1.05), (-0.15, 0, 2.05), rot=(0, 0.25, 0), bevel=0.03))
    parts.append(add_sphere("sword_pommel", 0.22, 10, 8, loc=(-0.30, 0, 2.58), scale=(1.2, 0.7, 0.8)))

    hp = join_objects(parts, "chiwen_HP")
    mat = make_glazed_tile_mat("HP_ChiwenGlaze")
    hp.data.materials.clear()
    hp.data.materials.append(mat)
    bake_and_export_asset(hp, "chiwen", target_tris=4200, tex_size=1024, cage_extrusion=0.14, max_ray_dist=0.40, metallic_const=0.16, material_tag="roof")


# ============================================================================
#  2. SCULPTED IMPERIAL RIDGE BEAST (ridge_beast.glb) — Faces Blender -Y (= Three +Z)
# ============================================================================
def build_ridge_beast():
    reset_scene()
    parts = []

    # Curved glazed tile saddle base (z=0..0.24)
    parts.append(add_box("rb_saddle", (0.52, 0.72, 0.22), (0, 0, 0.11), bevel=0.03))

    # Crouching mythical guardian dragon-lion (狻猊 / 嘲风) leaning eagerly forward (-Y!)
    parts.append(add_sphere("rb_haunch", 0.24, 12, 8, loc=(0, 0.14, 0.38), scale=(0.86, 1.05, 0.92)))
    parts.append(add_sphere("rb_chest", 0.23, 12, 8, loc=(0, -0.10, 0.56), scale=(0.92, 0.95, 1.05)))
    # Front planted legs & rear crouching legs
    for sx in (-1, 1):
        parts.append(add_cyl(f"rb_fl_{sx}", 0.065, 0.08, 0.36, 10, loc=(sx * 0.15, -0.18, 0.36), rot=(0.15, 0, 0)))
        parts.append(add_sphere(f"rb_fp_{sx}", 0.085, 8, 6, loc=(sx * 0.15, -0.22, 0.22), scale=(1.0, 1.25, 0.6)))
        parts.append(add_sphere(f"rb_rl_{sx}", 0.14, 8, 6, loc=(sx * 0.17, 0.16, 0.28), scale=(0.65, 1.2, 0.85)))

    # Proud arched neck, ferocious horned beast head & curled Tang mane
    parts.append(add_sphere("rb_head", 0.20, 12, 10, loc=(0, -0.14, 0.86), scale=(0.92, 1.05, 0.90)))
    parts.append(add_sphere("rb_snout", 0.13, 10, 8, loc=(0, -0.30, 0.82), scale=(0.95, 0.95, 0.72)))
    for sx in (-1, 1):
        parts.append(add_sphere(f"rb_eye_{sx}", 0.055, 8, 6, loc=(sx * 0.13, -0.22, 0.92)))
        parts.append(add_curve_tube(f"rb_horn_{sx}", [(sx * 0.08, -0.08, 1.00, 1.0), (sx * 0.14, 0.08, 1.18, 0.35)], radius=0.042, bevel_res=2, res_u=3))
    # Curled dorsal crest & sweeping upward S-tail behind!
    tail_pts = [(0, 0.26, 0.42, 0.9), (0, 0.38, 0.65, 0.8), (0, 0.28, 0.94, 0.6), (0, 0.38, 1.06, 0.25)]
    parts.append(add_curve_tube("rb_tail", tail_pts, radius=0.068, bevel_res=2, res_u=4))

    hp = join_objects(parts, "ridge_beast_HP")
    mat = make_glazed_tile_mat("HP_BeastGlaze")
    hp.data.materials.clear()
    hp.data.materials.append(mat)
    bake_and_export_asset(hp, "ridge_beast", target_tris=1800, tex_size=1024, cage_extrusion=0.08, max_ray_dist=0.22, metallic_const=0.16, material_tag="roof")


# ============================================================================
#  3. SCULPTED GLAZED 筒瓦 + 瓦当 + 滴水 EAVE TILE MODULE (wadang_tile.glb)
#     Faces Blender -Y (= Three +Z outward from eave!), extends back along +Y ~1.1 m
# ============================================================================
def build_wadang_tile():
    reset_scene()
    parts = []

    # Curved barrel-tile cap extending back up the roof slope (+Y)
    cyl = add_cyl("barrel_cap", 0.23, 0.22, 1.15, verts=14, loc=(0, 0.54, 0.08), rot=(math.pi * 0.5, 0, 0))
    # Flatten bottom half so it rests cleanly as a semi-cylindrical 筒瓦
    for v in cyl.data.vertices:
        if v.co.z < -0.06:
            v.co.z = -0.06
    cyl.data.update()
    parts.append(cyl)

    # Raised overlapping tile collar lip mid-barrel
    parts.append(add_torus("barrel_lap", 0.225, 0.025, 14, 6, loc=(0, 0.62, 0.08), rot=(math.pi * 0.5, 0, 0)))

    # Sculpted circular 瓦当 (Wadang lotus medallion face at y = -0.04, facing -Y!)
    parts.append(add_cyl("wadang_disc", 0.25, 0.25, 0.09, verts=18, loc=(0, -0.04, 0.08), rot=(math.pi * 0.5, 0, 0), bevel=0.015))
    parts.append(add_torus("wadang_rim", 0.22, 0.028, 18, 6, loc=(0, -0.08, 0.08), rot=(math.pi * 0.5, 0, 0)))
    parts.append(add_sphere("wadang_boss", 0.075, 10, 8, loc=(0, -0.09, 0.08), scale=(1.0, 0.55, 1.0)))
    # 8 carved lotus petals around central boss
    for k in range(8):
        a = k * math.pi / 4.0
        parts.append(add_sphere(f"wd_p_{k}", 0.055, 8, 6,
                                loc=(math.cos(a) * 0.135, -0.085, 0.08 + math.sin(a) * 0.135),
                                scale=(1.1, 0.45, 0.62), rot=(0, a, 0)))

    # Scalloped cloud-carved 滴水 (Dishui triangular drip-tile lip hanging below the pan!)
    parts.append(add_box("dishui_top", (0.58, 0.08, 0.12), (0, -0.02, -0.10), bevel=0.015))
    parts.append(add_sphere("dishui_lip", 0.22, 10, 8, loc=(0, -0.03, -0.22), scale=(1.15, 0.24, 0.85)))
    parts.append(add_sphere("dishui_tip", 0.10, 8, 6, loc=(0, -0.04, -0.34), scale=(0.8, 0.35, 0.8)))

    hp = join_objects(parts, "wadang_tile_HP")
    mat = make_glazed_tile_mat("HP_WadangGlaze")
    hp.data.materials.clear()
    hp.data.materials.append(mat)
    bake_and_export_asset(hp, "wadang_tile", target_tris=460, tex_size=512, cage_extrusion=0.06, max_ray_dist=0.18, metallic_const=0.16, material_tag="roof")


# ============================================================================
#  4. SCULPTED TANG BRONZE WIND BELL (wind_bell.glb)
#     Pivot at TOP suspension hook Z = 0, hangs down to Z = -2.25 m!
# ============================================================================
def build_wind_bell():
    reset_scene()
    parts = []

    # Suspension iron/bronze chain links (z = 0 -> -0.64)
    for i in range(5):
        parts.append(add_torus(f"chain_{i}", 0.065, 0.018, 12, 6,
                               loc=(0, 0, -0.06 - i * 0.115),
                               rot=(math.pi * 0.5, 0, (i % 2) * math.pi * 0.5)))

    # Sculpted twin-dragon crown loop (钟钮)
    parts.append(add_torus("bell_loop", 0.10, 0.028, 14, 6, loc=(0, 0, -0.64), rot=(math.pi * 0.5, 0, 0)))

    # Fluted hexagonal/octagonal Tang temple bronze bell body (风铎, z = -0.66 -> -1.48)
    parts.append(add_cyl("bell_top", 0.24, 0.15, 0.16, verts=8, loc=(0, 0, -0.74), bevel=0.015))
    parts.append(add_cyl("bell_mid", 0.32, 0.24, 0.42, verts=8, loc=(0, 0, -1.03), bevel=0.015))
    parts.append(add_cyl("bell_skirt", 0.40, 0.32, 0.26, verts=8, loc=(0, 0, -1.37), bevel=0.02))
    # Raised cast bronze relief bands & stud bosses (乳钉)
    parts.append(add_torus("bell_band1", 0.25, 0.022, 16, 6, loc=(0, 0, -0.84)))
    parts.append(add_torus("bell_band2", 0.34, 0.026, 16, 6, loc=(0, 0, -1.24)))
    for i in range(8):
        a = (i / 8.0) * math.pi * 2.0
        parts.append(add_sphere(f"b_stud_{i}", 0.032, 8, 6, loc=(math.cos(a) * 0.28, math.sin(a) * 0.28, -1.04)))

    # Clapper rod & sculpted pierced lotus/cloud wind-catcher leaf (风舌, z = -1.48 -> -2.25)
    parts.append(add_cyl("clapper_rod", 0.024, 0.024, 0.48, verts=8, loc=(0, 0, -1.62)))
    parts.append(add_sphere("clapper_ball", 0.075, 10, 8, loc=(0, 0, -1.46)))
    # Carved cloud-leaf silhouette
    parts.append(add_sphere("wind_leaf", 0.24, 12, 8, loc=(0, 0, -2.02), scale=(0.95, 0.15, 1.38)))
    parts.append(add_torus("leaf_rim", 0.18, 0.025, 14, 6, loc=(0, 0, -2.02), rot=(math.pi * 0.5, 0, 0)))

    hp = join_objects(parts, "wind_bell_HP")
    mat = make_aged_bronze_mat("HP_WindBellBronze")
    hp.data.materials.clear()
    hp.data.materials.append(mat)
    bake_and_export_asset(hp, "wind_bell", target_tris=1200, tex_size=512, cage_extrusion=0.06, max_ray_dist=0.16, metallic_const=0.72, material_tag="bronze")


# ============================================================================
#  5. IMPERIAL COFFERED 藻井 DOME CEILING (zaojing_ceiling.glb — R5-P1-03!)
#     18×18 m stepped square -> octagonal -> circular recessed cupola above Moon God!
#     Outer ceiling rim at Z = 0, recessed dome rises UP to Z = +4.2 m (viewed from below!)
# ============================================================================
def build_zaojing_ceiling():
    reset_scene()
    parts = []
    S = 18.0

    # Tier 1: Outer square carved coffered ceiling grid framing the central well (18×18 m, Z=0..0.9)
    # 4 heavy beveled perimeter beams + 4 inner well beams forming 8 surrounding sunken coffers!
    for sgn in (-1, 1):
        parts.append(add_box(f"sq_out_x_{sgn}", (S, 1.0, 0.85), (0, sgn * 8.5, 0.42), bevel=0.06))
        parts.append(add_box(f"sq_out_y_{sgn}", (1.0, S, 0.85), (sgn * 8.5, 0, 0.42), bevel=0.06))
        parts.append(add_box(f"sq_in_x_{sgn}",  (S - 1.0, 0.85, 0.95), (0, sgn * 4.8, 0.55), bevel=0.05))
        parts.append(add_box(f"sq_in_y_{sgn}",  (0.85, S - 1.0, 0.95), (sgn * 4.8, 0, 0.55), bevel=0.05))
    # Continuous light-tight dark coffer ceiling backing + spandrel corner plates (ZERO sky/light leaks!)
    parts.append(add_box("ceil_roof", (S + 1.4, S + 1.4, 0.42), (0, 0, 4.30), bevel=0.02))
    # Continuous light-tight vertical well enclosure cylinder around octagonal tiers so zero slivers ever leak!
    parts.append(add_cyl("well_seal", 5.6, 4.9, 3.6, verts=8, loc=(0, 0, 2.55), rot=(0, 0, math.pi / 8.0)))
    for sx in (-6.65, 0.0, 6.65):
        for sy in (-6.65, 0.0, 6.65):
            if sx == 0.0 and sy == 0.0:
                continue
            parts.append(add_box(f"coffer_top_{sx}_{sy}", (4.4, 4.4, 0.32), (sx, sy, 0.98), bevel=0.02))
            # Carved lotus boss & stepped molding in the center of each surrounding ceiling coffer!
            parts.append(add_torus(f"coffer_ring_{sx}_{sy}", 0.92, 0.09, 16, 6, loc=(sx, sy, 0.80)))
            parts.append(add_sphere(f"coffer_boss_{sx}_{sy}", 0.58, 12, 8, loc=(sx, sy, 0.78), scale=(1.0, 1.0, 0.36)))

    # Tier 2: Rotated 45° inner square transition beams (抹角梁) + solid carved corner spandrel slabs (Z=0.95..1.95)
    for i in range(4):
        a = i * math.pi * 0.5 + math.pi * 0.25
        px, py = math.cos(a) * 4.7, math.sin(a) * 4.7
        parts.append(add_box(f"oct_beam_{i}", (5.2, 0.82, 0.90), (px, py, 1.45), rot=(0, 0, a + math.pi * 0.5), bevel=0.05))
        # Solid spandrel plate sealing corner triangle behind oct_beam
        parts.append(add_box(f"oct_spandrel_{i}", (4.2, 2.6, 0.34), (math.cos(a) * 5.6, math.sin(a) * 5.6, 1.85), rot=(0, 0, a + math.pi * 0.5), bevel=0.02))

    # Tier 3: Stepped Octagonal Carved Well + 16 Mini-Dougong Cantilever Brackets (Z=1.8..3.3)!
    for tier_i, (rad, z_base, h_tier) in enumerate(((4.5, 1.85, 0.72), (3.85, 2.55, 0.72))):
        for k in range(8):
            a = (k / 8.0) * math.pi * 2.0 + math.pi / 8.0
            px, py = math.cos(a) * rad, math.sin(a) * rad
            side_len = 2.0 * rad * math.tan(math.pi / 8.0) + 0.3
            parts.append(add_box(f"well_{tier_i}_{k}", (side_len, 0.55, h_tier), (px, py, z_base + h_tier * 0.5),
                                 rot=(0, 0, a + math.pi * 0.5), bevel=0.04))
            # Miniature bracket corbels projecting inward beneath each octagonal tier!
            for sub in (-0.32, 0.0, 0.32):
                tx = -math.sin(a) * sub * side_len
                ty =  math.cos(a) * sub * side_len
                parts.append(add_box(f"corb_{tier_i}_{k}_{sub}", (0.36, 0.65, 0.36),
                                     (px * 0.90 + tx, py * 0.90 + ty, z_base + 0.16),
                                     rot=(0, 0, a + math.pi * 0.5), bevel=0.025))

    # Tier 4: Circular Carved Lunar Cupola & Central Suspended Coiled-Dragon/Lotus Medallion (Z=3.2..4.2)!
    parts.append(add_torus("cupola_ring1", 3.35, 0.24, 28, 10, loc=(0, 0, 3.32)))
    parts.append(add_torus("cupola_ring2", 2.55, 0.18, 24, 8, loc=(0, 0, 3.72)))
    # 16 radiating carved dome ribs converging to the central moon orb (明镜 / 宝珠)
    for k in range(16):
        a = (k / 16.0) * math.pi * 2.0
        parts.append(add_box(f"dome_rib_{k}", (2.4, 0.18, 0.22),
                             (math.cos(a) * 1.95, math.sin(a) * 1.95, 3.82),
                             rot=(0, 0.28, a), bevel=0.02))
    # Central downward-carved lotus cupola boss & coiled relief ring directly overhead of the Moon God!
    parts.append(add_sphere("center_orb", 0.92, 16, 12, loc=(0, 0, 3.92), scale=(1.0, 1.0, 0.58)))
    parts.append(add_torus("center_dragon_ring", 1.55, 0.18, 24, 8, loc=(0, 0, 3.90)))

    hp = join_objects(parts, "zaojing_ceiling_HP")
    mat = make_qinglv_dougong_mat("HP_ZaojingPolychrome")
    hp.data.materials.clear()
    hp.data.materials.append(mat)
    bake_and_export_asset(hp, "zaojing_ceiling", target_tris=5600, tex_size=2048, cage_extrusion=0.18, max_ray_dist=0.50, material_tag="dougong")


# ============================================================================
#  6. CARVED 5-PANEL IMPERIAL THRONE SCREEN (throne_screen.glb — R5-P1-03!)
#     Span ≈ 16 m, height ≈ 12 m, base at Z = 0, carved front faces Blender -Y (= Three +Z!)
# ============================================================================
def build_throne_screen():
    reset_scene()
    parts = []

    # Exact hinge-continuous 5-panel concave folding screen embracing the Moon God throne (-Y = Three +Z)!
    panel_specs = [
        (-6.55, -1.07, 3.0, 9.6,  0.38),
        (-3.58, -0.26, 3.2, 10.8, 0.16),
        ( 0.00,  0.00, 4.0, 12.0, 0.00),
        ( 3.58, -0.26, 3.2, 10.8, -0.16),
        ( 6.55, -1.07, 3.0, 9.6,  -0.38),
    ]

    for idx, (px, py, pw, ph, rz) in enumerate(panel_specs):
        ca, sa = math.cos(rz), math.sin(rz)
        def loc_p(lx, ly, lz):
            return (px + ca * lx - sa * ly, py + sa * lx + ca * ly, lz)

        # Stepped carved timber base plinth (屏座)
        parts.append(add_box(f"ts_base_{idx}", (pw + 0.16, 0.88, 0.85), loc_p(0, 0, 0.425), rot=(0, 0, rz), bevel=0.04))
        # Core recessed dark lacquer screen panel
        parts.append(add_box(f"ts_slab_{idx}", (pw - 0.36, 0.24, ph - 1.2), loc_p(0, 0.04, 0.85 + (ph - 1.2) * 0.5), rot=(0, 0, rz), bevel=0.02))

        # Deep beveled vertical framing stiles & cross rails projecting forward (-Y!)
        for sgn in (-1, 1):
            parts.append(add_box(f"ts_stile_{idx}_{sgn}", (0.28, 0.44, ph - 0.6), loc_p(sgn * (pw * 0.5 - 0.14), -0.02, 0.85 + (ph - 0.6) * 0.5), rot=(0, 0, rz), bevel=0.03))
        for rail_z in (1.0, 2.8, ph - 1.2, ph - 0.15):
            parts.append(add_box(f"ts_rail_{idx}_{rail_z:.1f}", (pw, 0.44, 0.28), loc_p(0, -0.02, rail_z), rot=(0, 0, rz), bevel=0.03))

        # Sculpted imperial cloud-crest crown rail (雕花帽头) atop each panel!
        parts.append(add_sphere(f"ts_crown_{idx}", 0.55, 12, 8, loc=loc_p(0, -0.06, ph + 0.28), scale=(pw * 0.32, 0.32, 0.65), rot=(0, 0, rz)))

        # Sculpted 3D cloud-scroll & lunar-wave reliefs on front face (-Y) of every wing panel!
        for row_z in (4.2, 6.2, 8.0):
            if row_z > ph - 1.8:
                continue
            pts = []
            for s in range(9):
                t = s / 8.0
                ang = t * math.pi * 1.8 + idx
                r = 0.68 * (1.0 - 0.5 * t)
                pts.append(loc_p((t - 0.5) * (pw * 0.55) + math.cos(ang) * r * 0.4, -0.14, row_z + math.sin(ang) * r))
            parts.append(add_curve_tube(f"ts_cloud_{idx}_{row_z:.0f}", pts, radius=0.095, bevel_res=2, res_u=4))

        # Center grand panel: monumental carved full-moon & coiled clouds halo behind Moon God!
        if idx == 2:
            parts.append(add_torus("ts_moon_ring1", 1.82, 0.11, 28, 8, loc=(0, -0.16, 7.6), rot=(math.pi * 0.5, 0, 0)))
            parts.append(add_torus("ts_moon_ring2", 1.48, 0.065, 24, 6, loc=(0, -0.15, 7.6), rot=(math.pi * 0.5, 0, 0)))
            # Flanking rising cloud tendrils embracing the lunar ring
            for sgn in (-1, 1):
                cpts = [
                    (sgn * 1.45, -0.16, 4.6, 0.8),
                    (sgn * 1.72, -0.18, 6.2, 1.0),
                    (sgn * 1.50, -0.18, 7.8, 0.9),
                    (sgn * 0.95, -0.16, 9.4, 0.5),
                ]
                parts.append(add_curve_tube(f"ts_tendril_{sgn}", cpts, radius=0.11, bevel_res=2, res_u=5))

    hp = join_objects(parts, "throne_screen_HP")
    mat = make_qinglv_dougong_mat("HP_ThroneScreenLacquer")
    hp.data.materials.clear()
    hp.data.materials.append(mat)
    bake_and_export_asset(hp, "throne_screen", target_tris=5200, tex_size=2048, cage_extrusion=0.16, max_ray_dist=0.45, material_tag="dougong")


# ============================================================================
#  7. SCULPTED ARCHAIC BRONZE TRIPOD CENSER (bronze_censer.glb — R5-P1-03 + Fore-Terrace!)
#     Height ≈ 5.6 m (scalable for interior braziers or grand fore-terrace cauldrons), base Z = 0
# ============================================================================
def build_bronze_censer():
    reset_scene()
    parts = []

    # Carved octagonal stepped pedestal base (z = 0 -> 1.15)
    parts.append(add_cyl("ped_bot", 2.15, 2.05, 0.36, verts=8, loc=(0, 0, 0.18), rot=(0, 0, math.pi / 8), bevel=0.035))
    parts.append(add_cyl("ped_waist", 1.78, 1.78, 0.44, verts=8, loc=(0, 0, 0.56), rot=(0, 0, math.pi / 8), bevel=0.025))
    parts.append(add_cyl("ped_top", 2.02, 1.92, 0.36, verts=8, loc=(0, 0, 0.96), rot=(0, 0, math.pi / 8), bevel=0.035))

    # Three heavy archaic cast-bronze tripod pillar legs (柱足) w/ sculpted beast-knee bosses!
    for i in range(3):
        a = (i / 3.0) * math.pi * 2.0 + math.pi / 6.0
        lx, ly = math.cos(a) * 1.05, math.sin(a) * 1.05
        parts.append(add_cyl(f"leg_foot_{i}", 0.32, 0.24, 0.42, verts=12, loc=(lx, ly, 1.32)))
        parts.append(add_cyl(f"leg_shaft_{i}", 0.22, 0.28, 0.95, verts=12, loc=(lx * 0.94, ly * 0.94, 1.92)))
        # Sculpted bronze beast mask (饕餮膝) at upper leg joint
        parts.append(add_sphere(f"leg_mask_{i}", 0.34, 10, 8, loc=(lx * 1.02, ly * 1.02, 2.38), scale=(0.95, 0.95, 0.85)))

    # Deep bulbous bronze Ding cauldron belly (鼎腹, z = 2.15 -> 3.85) w/ relief Taotie ribs & flanges!
    parts.append(add_sphere("belly", 1.56, 24, 14, loc=(0, 0, 3.02), scale=(1.0, 1.0, 0.62)))
    parts.append(add_torus("belly_lip", 1.54, 0.14, 24, 10, loc=(0, 0, 3.76)))
    parts.append(add_torus("belly_band", 1.58, 0.08, 24, 8, loc=(0, 0, 3.12)))
    # 6 vertical archaic cast-bronze notched flanges (扉棱) around cauldron belly!
    for i in range(6):
        a = (i / 6.0) * math.pi * 2.0
        parts.append(add_box(f"flange_{i}", (0.12, 0.34, 1.15), (math.cos(a) * 1.58, math.sin(a) * 1.58, 3.08),
                             rot=(0, 0, a + math.pi * 0.5), bevel=0.02))

    # Twin monumental pierced imperial upright handles (立耳, z = 3.70 -> 4.75)
    for sgn in (-1, 1):
        parts.append(add_box(f"ear_out_{sgn}", (0.26, 0.68, 1.10), (sgn * 1.58, 0, 4.22), bevel=0.03))
        parts.append(add_torus(f"ear_arch_{sgn}", 0.38, 0.10, 14, 6, loc=(sgn * 1.58, 0, 4.55), rot=(0, math.pi * 0.5, 0)))

    # Sculpted pierced sacred mountain-peak Boshanlu lid (博山炉盖, z = 3.82 -> 5.65)!
    parts.append(add_cyl("lid_base", 1.32, 1.05, 0.42, verts=18, loc=(0, 0, 4.02), bevel=0.03))
    for k in range(8):
        a = (k / 8.0) * math.pi * 2.0
        parts.append(add_sphere(f"lid_peak_{k}", 0.38, 10, 8, loc=(math.cos(a) * 0.72, math.sin(a) * 0.72, 4.42), scale=(0.85, 0.85, 1.35)))
    parts.append(add_sphere("lid_summit", 0.52, 12, 10, loc=(0, 0, 4.92), scale=(0.85, 0.85, 1.38)))
    # Sculpted phoenix/moon finial atop the Boshan lid
    parts.append(add_sphere("lid_finial", 0.24, 10, 8, loc=(0, 0, 5.56), scale=(0.85, 0.85, 1.25)))

    hp = join_objects(parts, "bronze_censer_HP")
    mat = make_aged_bronze_mat("HP_CenserBronze")
    hp.data.materials.clear()
    hp.data.materials.append(mat)
    bake_and_export_asset(hp, "bronze_censer", target_tris=3200, tex_size=1024, cage_extrusion=0.12, max_ray_dist=0.35, metallic_const=0.72, material_tag="bronze")


if __name__ == "__main__":
    targets = set(sys.argv[sys.argv.index("--") + 1:]) if "--" in sys.argv else {"all"}
    if "all" in targets or "chiwen" in targets:
        build_chiwen()
    if "all" in targets or "ridge_beast" in targets:
        build_ridge_beast()
    if "all" in targets or "wadang_tile" in targets:
        build_wadang_tile()
    if "all" in targets or "wind_bell" in targets:
        build_wind_bell()
    if "all" in targets or "zaojing_ceiling" in targets:
        build_zaojing_ceiling()
    if "all" in targets or "throne_screen" in targets:
        build_throne_screen()
    if "all" in targets or "bronze_censer" in targets:
        build_bronze_censer()
    print("\n=== BATCH 3 ROOF & INTERIOR ASSETS COMPLETE ===")
