#!/usr/bin/env python3
# ============================================================================
#  tools/blender/assets/city/build_street_hero.py
#  Batch 1 — Hero Street Architecture & Props for 晦城 (Lower City V2)
#    1. shopfront.glb        (2048px, ~5.5k tris — 2-storey colonnaded 骑楼商铺)
#    2. lantern_hanging.glb  (1024px, ~1.9k tris — carved hexagonal 宫灯, 2 sub-meshes)
#    3. banner_shop.glb      (1024px, ~1.4k tris — swallowtail 酒旗 + iron pole)
#    4. wooden_cart.glb      (1024px, ~2.6k tris — spoked handcart + burlap sacks)
#    5. barrel_cluster.glb   (1024px, ~2.1k tris — iron-hooped barrels + crate + jars)
#
#  Run:
#    /Applications/Blender.app/Contents/MacOS/Blender -b \
#      --python tools/blender/assets/city/build_street_hero.py -- --preview
# ============================================================================
import argparse
import math
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector, noise

THIS_DIR = Path(__file__).resolve().parent
if str(THIS_DIR) not in sys.path:
    sys.path.insert(0, str(THIS_DIR))

from _city_kit import (  # noqa: E402
    ArchBuilder,
    bake_groups_to_single_mesh,
    build_city_materials,
    export_city_glb,
    lib_geo,
    reset_scene,
)


# ============================================================================
# 1. HERO SHOPFRONT (骑楼商铺 — 10.0m W x 11.0m D x 9.6m H; -Y = street front)
# ============================================================================
def build_shopfront(tex_size=2048, ao_samples=24, preview=False):
    reset_scene()
    mats = build_city_materials()

    # Dimensions matching buildings.js protos.shop (scaled by b.w/10, b.h/9.6, b.d/11)
    W, D, H = 10.0, 11.0, 9.6
    # Street front is -Y (glTF +Z)
    y_col = -4.62       # colonnade pillar line
    y_gfront = -3.15    # recessed ground shopfront shutter line
    y_ufront = -4.32    # overhanging 2nd-floor timber wall line
    y_back = 4.75       # rear masonry wall
    z_plinth = 0.42     # stepped granite plinth top
    z_f2 = 4.58         # 2nd floor deck height
    z_eave = 7.22       # main roof eave height

    def make_plinth(high: bool):
        ab = ArchBuilder(mats)
        bev = 0.032 if high else 0.0
        # Two-step chiselled ashlar stone plinth
        ab.box(W, D * 0.94, 0.24, loc=(0, 0.15, 0.12), mat="stone", bevel=bev, segs=2)
        ab.box(W - 0.18, D * 0.90, 0.20, loc=(0, 0.15, 0.32), mat="stone", bevel=bev * 0.8, segs=2)
        # Carved ashlar curb blocks along street edge
        if high:
            for ix in range(-4, 5):
                ab.box(1.06, 0.48, 0.26, loc=(ix * 1.09, y_col - 0.28, 0.13), mat="stone", bevel=0.025, segs=2)
        # 4 Tang carved lotus-drum stone column bases (柱础)
        for cx in (-4.42, -1.52, 1.52, 4.42):
            ab.stone_drum_base((cx, y_col, z_plinth), r=0.22, h=0.34, high=high)
        return ab.to_object(f"shop_plinth_{'H' if high else 'L'}")

    def make_walls(high: bool):
        ab = ArchBuilder(mats)
        bev = 0.02 if high else 0.0
        # Ground-floor core masonry/plaster volume (recessed behind arcade)
        g_depth = y_back - y_gfront
        g_cy = 0.5 * (y_back + y_gfront)
        ab.box(W - 0.35, g_depth, z_f2 - z_plinth, loc=(0, g_cy, z_plinth + 0.5 * (z_f2 - z_plinth)), mat="plaster", bevel=bev)
        # 2nd-floor timber-framed plaster volume (projects forward over arcade!)
        u_depth = y_back - y_ufront
        u_cy = 0.5 * (y_back + y_ufront)
        u_h = z_eave - z_f2
        ab.box(W - 0.32, u_depth, u_h, loc=(0, u_cy, z_f2 + u_h * 0.5), mat="plaster", bevel=bev)

        # Exposed exterior timber framing posts & horizontal tie-beams on side/front/rear walls
        for sx in (-1, 1):
            wx = sx * (W * 0.5 - 0.14)
            # Corner & mid structural timber posts
            for py in (y_gfront + 0.12, 0.6, y_back - 0.12):
                ab.box(0.24, 0.24, z_eave - z_plinth, loc=(wx, py, z_plinth + 0.5 * (z_eave - z_plinth)), mat="timber", bevel=bev)
            # Horizontal timber belt beams
            ab.box(0.26, g_depth + 0.1, 0.24, loc=(wx, g_cy, z_f2), mat="timber", bevel=bev)
            ab.box(0.26, u_depth + 0.1, 0.26, loc=(wx, u_cy, z_eave - 0.12), mat="timber", bevel=bev)
            # Lower stone wainscot skirting along sides
            ab.box(0.28, g_depth + 0.12, 0.72, loc=(wx, g_cy, z_plinth + 0.36), mat="stone", bevel=bev)

        # Ground-floor front: 3 bays of deeply recessed Tang folding lattice doors (格子门)!
        door_h = 3.55
        ab.folding_shutter_door(2.65, door_h, loc=(-2.96, y_gfront - 0.04, z_plinth), panels=4, mat_frame="shutter", mat_paper="window_warm", high=high)
        ab.folding_shutter_door(2.75, door_h, loc=( 0.00, y_gfront - 0.04, z_plinth), panels=4, mat_frame="shutter", mat_paper="window_warm", high=high)
        ab.folding_shutter_door(2.65, door_h, loc=( 2.96, y_gfront - 0.04, z_plinth), panels=4, mat_frame="shutter", mat_paper="window_dark", high=high)
        # Upper wooden transom beam over ground shutters
        ab.box(W - 0.2, 0.26, 0.34, loc=(0, y_gfront - 0.06, z_plinth + door_h + 0.24), mat="timber", bevel=bev)

        # 2nd-floor front: 3 recessed carved lattice windows (直棂窗) + timber pilasters!
        win_z = z_f2 + 1.48
        ab.lattice_window(2.25, 1.42, loc=(-3.05, y_ufront - 0.04, win_z), mat_frame="shutter", mat_paper="window_dark", high=high)
        ab.lattice_window(2.45, 1.48, loc=( 0.00, y_ufront - 0.04, win_z), mat_frame="shutter", mat_paper="window_warm", high=high)
        ab.lattice_window(2.25, 1.42, loc=( 3.05, y_ufront - 0.04, win_z), mat_frame="shutter", mat_paper="window_warm", high=high)
        for px in (-4.42, -1.52, 1.52, 4.42):
            ab.box(0.24, 0.22, u_h, loc=(px, y_ufront - 0.04, z_f2 + u_h * 0.5), mat="timber", bevel=bev)
        # Top eave wall plate beam (额枋)
        ab.box(W, 0.28, 0.30, loc=(0, y_ufront - 0.06, z_eave - 0.18), mat="lacquer", bevel=bev)

        # Rear windows (so buildings seen from behind/above also look authentically architectural!)
        ab.lattice_window(1.85, 1.25, loc=(-2.2, y_back + 0.04, win_z), rot_z=math.pi, mat_frame="shutter", mat_paper="window_dark", high=high)
        ab.lattice_window(1.85, 1.25, loc=( 2.2, y_back + 0.04, win_z), rot_z=math.pi, mat_frame="shutter", mat_paper="window_warm", high=high)
        return ab.to_object(f"shop_walls_{'H' if high else 'L'}")

    def make_colonnade(high: bool):
        ab = ArchBuilder(mats)
        bev = 0.018 if high else 0.0
        col_xs = (-4.42, -1.52, 1.52, 4.42)
        col_z0 = z_plinth + 0.34
        col_h = z_f2 - col_z0

        # 4 tapered timber arcade columns + capitals + transverse arcade ceiling beams
        for cx in col_xs:
            ab.cylinder(0.20, 0.175, col_h, segs=14 if high else 8, loc=(cx, y_col, col_z0 + col_h * 0.5), mat="lacquer", smooth=True)
            # Carved wooden capital pad (栌斗)
            ab.box(0.46, 0.46, 0.16, loc=(cx, y_col, z_f2 - 0.08), mat="timber", bevel=bev)
            # Cross-beam tying arcade column back into ground wall
            ab.box(0.24, abs(y_gfront - y_col) + 0.4, 0.28, loc=(cx, 0.5 * (y_col + y_gfront), z_f2 - 0.12), mat="timber", bevel=bev)

        # Heavy arcade lintel beam (额枋) + upper frieze (平板枋)
        ab.box(W - 0.05, 0.32, 0.34, loc=(0, y_col, z_f2 - 0.16), mat="timber", bevel=bev)
        ab.box(W + 0.06, 0.42, 0.14, loc=(0, y_col, z_f2 + 0.04), mat="lacquer", bevel=bev)

        # Carved 雀替 (queti) decorative knee brackets flanking each bay!
        for cx, dirs in [(-4.42, [0.0]), (-1.52, [0.0, math.pi]), (1.52, [0.0, math.pi]), (4.42, [math.pi])]:
            for rz in dirs:
                ab.queti_bracket((cx + (0.18 if rz == 0.0 else -0.18), y_col, z_f2 - 0.36), rot_z=rz, scale=0.95, mat="lacquer", high=high)

        # Central carved horizontal shop signboard plaque (匾额) angled gently toward street pedestrians!
        plq_z = z_f2 - 0.52
        plq_y = y_col - 0.26
        ab.box(2.55, 0.10, 0.86, loc=(0, plq_y, plq_z), rot=(0.14, 0, 0), mat="timber", bevel=bev)
        ab.box(2.26, 0.08, 0.64, loc=(0, plq_y - 0.04, plq_z), rot=(0.14, 0, 0), mat="lacquer", bevel=bev * 0.6)
        if high:
            # Raised carved gold seal/calligraphy relief glyphs on plaque
            for gx in (-0.66, -0.22, 0.22, 0.66):
                ab.box(0.24, 0.04, 0.36, loc=(gx, plq_y - 0.085, plq_z), rot=(0.14, 0, 0), mat="gold", bevel=0.008)
                ab.box(0.32, 0.045, 0.08, loc=(gx, plq_y - 0.09, plq_z + 0.10), rot=(0.14, 0, 0), mat="gold", bevel=0.006)
                ab.box(0.28, 0.045, 0.08, loc=(gx, plq_y - 0.09, plq_z - 0.10), rot=(0.14, 0, 0), mat="gold", bevel=0.006)

        # Cantilevered 2nd-floor balcony deck + exposed corbel floor joists (挑梁) + carved wooden balustrade (美人靠)!
        bal_y = y_ufront - 0.62
        ab.box(W - 0.16, 1.32, 0.18, loc=(0, y_ufront - 0.44, z_f2 + 0.16), mat="timber", bevel=bev)
        if high:
            for ix in range(-4, 5):
                ab.box(0.14, 1.38, 0.18, loc=(ix * 1.12, y_ufront - 0.48, z_f2 + 0.02), mat="timber", bevel=0.012)
        ab.balustrade_run(W - 0.32, 0.96, loc=(0, bal_y - 0.42, z_f2 + 0.22), mat="lacquer", high=high)
        for sx in (-1, 1):
            ab.balustrade_run(1.12, 0.96, loc=(sx * (W * 0.5 - 0.18), y_ufront - 0.48, z_f2 + 0.22), rot_z=math.pi * 0.5, mat="lacquer", high=high)

        # Corbel 斗拱 eave brackets tucked beneath the main roof front eave!
        for cx in (-4.2, -2.1, 0.0, 2.1, 4.2):
            ab.corbel_dougong((cx, y_ufront - 0.18, z_eave - 0.42), rot_z=0.0, scale=0.88, mat="lacquer", high=high)

        return ab.to_object(f"shop_colonnade_{'H' if high else 'L'}")

    def make_awning(high: bool):
        ab = ArchBuilder(mats)
        # Pitched overhanging black-tile lower shop awning (挑檐雨棚) extending from arcade toward street
        aw_w = W + 0.42
        aw_d = 2.18
        aw_tilt = 0.27  # slopes downward toward street (-Y)
        aw_y = y_col - 0.95
        aw_z = z_f2 - 0.26
        ab.box(aw_w, aw_d, 0.12, loc=(0, aw_y, aw_z), rot=(aw_tilt, 0, 0), mat="roof_tile", bevel=0.015 if high else 0.0)
        # Fascia edge board
        front_y = aw_y - math.cos(aw_tilt) * (aw_d * 0.5)
        front_z = aw_z - math.sin(aw_tilt) * (aw_d * 0.5)
        ab.box(aw_w + 0.06, 0.10, 0.18, loc=(0, front_y, front_z - 0.04), mat="timber", bevel=0.012 if high else 0.0)

        # Diagonal timber knee struts bracing the awning to the arcade columns
        for cx in (-4.42, -1.52, 1.52, 4.42):
            ab.box(0.14, 1.38, 0.14, loc=(cx, y_col - 0.58, z_f2 - 0.85), rot=(-0.62, 0, 0), mat="timber", bevel=0.012 if high else 0.0)

        if high:
            # Sculpted 3D barrel tiles + 瓦当 discs along the pitched shop awning!
            n_t = 32
            for i in range(n_t + 1):
                tx = -aw_w * 0.48 + aw_w * 0.96 * (i / n_t)
                ab.cylinder(0.052, 0.060, aw_d + 0.04, segs=6, loc=(tx, aw_y, aw_z + 0.075), rot=(math.pi * 0.5 + aw_tilt, 0, 0), mat="roof_tile", smooth=True)
                ab.cylinder(0.068, 0.068, 0.05, segs=8, loc=(tx, front_y - 0.02, front_z + 0.05), rot=(math.pi * 0.5, 0, 0), mat="roof_ridge", smooth=True)
            # Exposed rafters underneath awning
            for i in range(17):
                rx = -aw_w * 0.47 + aw_w * 0.94 * (i / 16.0)
                ab.box(0.07, aw_d - 0.12, 0.08, loc=(rx, aw_y, aw_z - 0.09), rot=(aw_tilt, 0, 0), mat="timber")
        return ab.to_object(f"shop_awning_{'H' if high else 'L'}")

    def make_roof(high: bool):
        ab = ArchBuilder(mats)
        ab.curved_roof(
            width=W + 1.55,
            depth=D + 1.85,
            ridge_h=2.55,
            z_base=z_eave,
            style="gable",
            corner_lift=0.52,
            curve_power=1.62,
            nx=10,
            ny=8,
            thick=0.16,
            high=high,
            tile_pitch=0.29,
            center=(0.0, 0.15),
        )
        return ab.to_object(f"shop_roof_{'H' if high else 'L'}")

    groups = [
        ("plinth", make_plinth(True), make_plinth(False)),
        ("walls", make_walls(True), make_walls(False)),
        ("colonnade", make_colonnade(True), make_colonnade(False)),
        ("awning", make_awning(True), make_awning(False)),
        ("roof", make_roof(True), make_roof(False)),
    ]

    low_mesh = bake_groups_to_single_mesh(
        asset_name="shopfront",
        groups=groups,
        tex_size=tex_size,
        ao_samples=ao_samples,
        cage_extrusion=0.20,
        max_ray_distance=0.52,
        bake_emissive=True,
        normal_strength=1.15,
    )
    export_city_glb([low_mesh], "shopfront", preview=preview)


# ============================================================================
# 2. CARVED HEXAGONAL HANGING LANTERN (六角宫灯 — 2 sub-meshes: frame + paper!)
# ============================================================================
def build_lantern_hanging(tex_size=1024, ao_samples=20, preview=False):
    reset_scene()
    mats = build_city_materials()

    def make_frame(high: bool):
        ab = ArchBuilder(mats)
        bev = 0.008 if high else 0.0

        # Wrought-iron hanging hook & linked chain above lantern (z = 0.58 .. 1.16)
        ab.cylinder(0.018, 0.022, 0.14, segs=8, loc=(0, 0, 0.62), mat="iron")
        n_links = 5 if high else 3
        for k in range(n_links):
            lz = 0.70 + k * 0.088
            rz = (math.pi * 0.5) if (k % 2 == 1) else 0.0
            if high:
                # Forged oblong chain link from 4 bevelled bars
                for sx in (-0.024, 0.024):
                    p = Euler((0, 0, rz)).to_matrix() @ Vector((sx, 0, 0))
                    ab.cylinder(0.010, 0.010, 0.085, segs=6, loc=(p.x, p.y, lz), mat="iron")
                for sz in (-0.040, 0.040):
                    ab.cylinder(0.010, 0.010, 0.056, segs=6, loc=(0, 0, lz + sz), rot=(0, math.pi * 0.5, rz), mat="iron")
            else:
                ab.cylinder(0.018, 0.018, 0.44, segs=6, loc=(0, 0, 0.88), mat="iron")
                break
        # Top iron ceiling ring
        ab.lathe([(0.04, 0.0), (0.055, 0.02), (0.04, 0.04)], segs=10, loc=(0, 0, 1.12), mat="iron")

        # Flared hexagonal carved wooden roof crown (六角灯盖) with 6 upturned corner eaves!
        crown_prof = [
            (0.42, 0.36),
            (0.47, 0.40),
            (0.32, 0.49),
            (0.18, 0.56),
            (0.09, 0.61),
            (0.04, 0.64),
        ]
        ab.lathe(crown_prof, segs=6, loc=(0, 0, 0.0), mat="lacquer", smooth=False)
        # 6 upturned wooden corner dragon-scroll eaves radiating from hexagonal crown
        for s in range(6):
            ang = s * math.pi / 3.0
            cx, cy = math.cos(ang), math.sin(ang)
            ab.box(0.22, 0.042, 0.055, loc=(cx * 0.44, cy * 0.44, 0.425), rot=(0, -0.42, ang), mat="lacquer", bevel=bev)
            if high:
                ab.box(0.09, 0.036, 0.085, loc=(cx * 0.54, cy * 0.54, 0.48), rot=(0, -0.68, ang), mat="gold", bevel=0.005)

        # Hexagonal upper & lower carved lattice collars + 6 corner wooden struts
        ab.lathe([(0.34, 0.31), (0.37, 0.36), (0.35, 0.39)], segs=6, loc=(0, 0, 0), mat="timber", smooth=False)
        ab.lathe([(0.30, -0.44), (0.36, -0.39), (0.34, -0.34)], segs=6, loc=(0, 0, 0), mat="timber", smooth=False)

        for s in range(6):
            ang = s * math.pi / 3.0
            ang_next = (s + 1) * math.pi / 3.0
            p0 = Vector((math.cos(ang) * 0.345, math.sin(ang) * 0.345, 0))
            p1 = Vector((math.cos(ang_next) * 0.345, math.sin(ang_next) * 0.345, 0))
            mid = (p0 + p1) * 0.5
            side_ang = math.atan2(p1.y - p0.y, p1.x - p0.x)
            # Corner carved strut with slight bulge
            ab.box(0.048, 0.048, 0.78, loc=(p0.x, p0.y, -0.02), rot=(0, 0, ang), mat="lacquer", bevel=bev)
            # Top & bottom pierced horizontal crossbars on each hexagonal face
            ab.box(0.35, 0.034, 0.048, loc=(mid.x, mid.y, 0.28), rot=(0, 0, side_ang), mat="lacquer", bevel=bev)
            ab.box(0.35, 0.034, 0.048, loc=(mid.x, mid.y, -0.31), rot=(0, 0, side_ang), mat="lacquer", bevel=bev)
            if high:
                # Corner mini-scroll fretwork inside upper & lower corners of each window bay
                for hz in (0.21, -0.24):
                    ab.box(0.32, 0.024, 0.024, loc=(mid.x, mid.y, hz), rot=(0, 0, side_ang), mat="gold", bevel=0.004)
                # Decorative bottom corner pendant drop
                ab.cylinder(0.022, 0.008, 0.11, segs=6, loc=(p0.x * 1.04, p0.y * 1.04, -0.47), mat="gold")

        # Turned bottom finial + crimson silk knot & flowing tassel (z = -0.44 .. -0.92)
        tassel_prof = [
            (0.012, -0.92),
            (0.058, -0.84),
            (0.046, -0.68),
            (0.022, -0.61),
            (0.045, -0.56),
            (0.024, -0.51),
            (0.14,  -0.44),
        ]
        ab.lathe(tassel_prof, segs=12 if high else 8, loc=(0, 0, 0), mat="crimson", smooth=True)
        return ab.to_object(f"lantern_frame_{'H' if high else 'L'}")

    def make_paper(high: bool):
        ab = ArchBuilder(mats)
        # Slightly convex hexagonal glowing oiled-paper core tucked neatly inside the carved wooden ribs!
        prof = [
            (0.28, -0.36),
            (0.325, -0.22),
            (0.348,  0.00),
            (0.330,  0.22),
            (0.295,  0.34),
        ]
        ab.lathe(prof, segs=6, loc=(0, 0, 0), mat="lantern_paper", smooth=False)
        if high:
            # Fine horizontal bamboo stiffening ribs inside the oiled paper!
            for rz in (-0.20, -0.07, 0.07, 0.20):
                rr = 0.346 - abs(rz) * 0.08
                ab.lathe([(rr, rz - 0.009), (rr + 0.012, rz), (rr, rz + 0.009)], segs=6, loc=(0, 0, 0), mat="timber", smooth=False)
        return ab.to_object(f"lantern_paper_{'H' if high else 'L'}")

    # Bake frame & paper separately so runtime can flicker `lantern_paper` independently!
    frame_low = bake_groups_to_single_mesh(
        asset_name="lantern_frame",
        groups=[("frame", make_frame(True), make_frame(False))],
        tex_size=tex_size,
        ao_samples=ao_samples,
        cage_extrusion=0.08,
        max_ray_distance=0.20,
        bake_emissive=False,
        normal_strength=1.1,
        material_name="City_LanternFrame_Mat",
    )
    frame_low.name = "lantern_frame"

    paper_low = bake_groups_to_single_mesh(
        asset_name="lantern_paper",
        groups=[("paper", make_paper(True), make_paper(False))],
        tex_size=512,
        ao_samples=12,
        cage_extrusion=0.05,
        max_ray_distance=0.14,
        bake_emissive=True,
        normal_strength=1.0,
        material_name="City_LanternPaper_Mat",
    )
    paper_low.name = "lantern_paper"

    export_city_glb([frame_low, paper_low], "lantern_hanging", preview=preview)


# ============================================================================
# 3. WEATHERED SHOP BANNER (斜挑酒旗 / 药幡 — origin at wall bracket (0,0,0))
# ============================================================================
def build_banner_shop(tex_size=1024, ao_samples=20, preview=False):
    reset_scene()
    mats = build_city_materials()

    def make_pole(high: bool):
        ab = ArchBuilder(mats)
        bev = 0.01 if high else 0.0
        # Wrought-iron wall mount bracket plate + collar
        ab.box(0.08, 0.24, 0.42, loc=(-0.72, 0, -0.32), mat="iron", bevel=bev)
        if high:
            for bz in (-0.18, -0.46):
                ab.cylinder(0.022, 0.022, 0.11, segs=8, loc=(-0.72, 0, bz), rot=(0, math.pi * 0.5, 0), mat="iron")
        # Diagonal weathered timber projecting pole (from wall at x=-0.72, z=-0.35 out to x=+0.85, z=+0.34)
        ab.cylinder(0.044, 0.032, 1.82, segs=12 if high else 8, loc=(0.06, 0, 0.02), rot=(0, 1.16, 0), mat="timber", smooth=True)
        # Iron collar rings & brass finial tip
        ab.cylinder(0.054, 0.054, 0.12, segs=10, loc=(-0.48, 0, -0.22), rot=(0, 1.16, 0), mat="iron")
        ab.lathe([(0.032, 0.0), (0.055, 0.04), (0.038, 0.09), (0.012, 0.14)], segs=10, loc=(0.89, 0, 0.37), rot=(0, 1.16, 0), mat="bronze")
        # Horizontal crossbar hanging cloth at z = 0.04, x ∈ [-0.46, +0.46]
        ab.cylinder(0.026, 0.026, 1.16, segs=10 if high else 6, loc=(0.0, 0, 0.04), rot=(0, math.pi * 0.5, 0), mat="lacquer")
        # Lower weighted wooden hem bar at z = -2.42
        ab.cylinder(0.024, 0.024, 1.06, segs=10 if high else 6, loc=(0.0, 0.03, -2.42), rot=(0, math.pi * 0.5, 0), mat="lacquer")
        return ab.to_object(f"banner_pole_{'H' if high else 'L'}")

    def make_cloth(high: bool):
        ab = ArchBuilder(mats)
        nx = 12 if high else 5
        nz = 24 if high else 10
        bw = 0.96
        bh = 2.46
        thick = 0.018

        # Draped multi-fold swallowtail vertical banner mesh
        front, back = [], []
        for iz in range(nz + 1):
            v = iz / nz  # 0 at top crossbar (z=0.02), 1 at bottom hem (z=-2.44)
            z = 0.02 - v * bh
            rf, rb = [], []
            for ix in range(nx + 1):
                u = (ix / nx) * 2.0 - 1.0  # -1..+1
                x = u * (bw * 0.5)
                # Natural hanging drape + multi-frequency wind ripples!
                sway_y = (
                    0.065 * math.sin(v * math.pi * 2.2) * v
                    + 0.028 * math.sin(u * math.pi * 2.5 + v * 4.5) * (0.3 + 0.7 * v)
                    + (0.012 * math.cos(u * math.pi * 5.0 + v * 9.0) * v if high else 0.0)
                )
                # Slight inward pinch at middle
                x *= 1.0 - 0.04 * math.sin(v * math.pi)
                rf.append(ab.bm.verts.new((x, sway_y - thick * 0.5, z)))
                rb.append(ab.bm.verts.new((x, sway_y + thick * 0.5, z)))
            front.append(rf)
            back.append(rb)

        faces = []
        for iz in range(nz):
            for ix in range(nx):
                faces.append(ab.bm.faces.new((front[iz][ix], front[iz][ix + 1], front[iz + 1][ix + 1], front[iz + 1][ix])))
                faces.append(ab.bm.faces.new((back[iz][ix], back[iz + 1][ix], back[iz + 1][ix + 1], back[iz][ix + 1])))
        # Stitch outer border
        for ix in range(nx):
            faces.append(ab.bm.faces.new((front[0][ix], back[0][ix], back[0][ix + 1], front[0][ix + 1])))
            faces.append(ab.bm.faces.new((front[nz][ix], front[nz][ix + 1], back[nz][ix + 1], back[nz][ix])))
        for iz in range(nz):
            faces.append(ab.bm.faces.new((front[iz][0], front[iz + 1][0], back[iz + 1][0], back[iz][0])))
            faces.append(ab.bm.faces.new((front[iz][nx], back[iz][nx], back[iz + 1][nx], front[iz + 1][nx])))
        ab._tag_faces(faces, "banner_cloth", smooth=True)

        # Hanging swallowtail streamers / tassels beneath the weighted bottom roller bar!
        for tx in (-0.36, -0.12, 0.12, 0.36):
            ab.box(0.14, 0.022, 0.38, loc=(tx, 0.03, -2.62), rot=(0.06, 0, 0), mat="crimson", bevel=0.005 if high else 0.0)
        return ab.to_object(f"banner_cloth_{'H' if high else 'L'}")

    low_mesh = bake_groups_to_single_mesh(
        asset_name="banner_shop",
        groups=[
            ("pole", make_pole(True), make_pole(False)),
            ("cloth", make_cloth(True), make_cloth(False)),
        ],
        tex_size=tex_size,
        ao_samples=ao_samples,
        cage_extrusion=0.08,
        max_ray_distance=0.22,
        bake_emissive=False,
        normal_strength=1.1,
    )
    export_city_glb([low_mesh], "banner_shop", preview=preview)


# ============================================================================
# 4. SPOKED WOODEN HANDCART + BURLAP GRAIN SACKS (双轮木板车 + 麻袋)
# ============================================================================
def build_wooden_cart(tex_size=1024, ao_samples=20, preview=False):
    reset_scene()
    mats = build_city_materials()

    wheel_r = 0.45
    axle_z = wheel_r
    track_half = 0.62

    def make_wheels(high: bool):
        ab = ArchBuilder(mats)
        for sx in (-1, 1):
            wx = sx * track_half
            # Turned wooden wheel hub + iron axle band & linchpin
            ab.lathe(
                [(0.06, -0.14), (0.11, -0.09), (0.12, 0.0), (0.11, 0.09), (0.06, 0.14)],
                segs=14 if high else 8,
                loc=(wx, 0.12, axle_z),
                rot=(0, math.pi * 0.5, 0),
                mat="timber",
            )
            ab.cylinder(0.045, 0.045, 0.34, segs=8, loc=(wx, 0.12, axle_z), rot=(0, math.pi * 0.5, 0), mat="iron")

            # Segmented wooden felloe rim + hammered iron outer tire band!
            n_seg = 24 if high else 14
            for i in range(n_seg):
                a0 = 2.0 * math.pi * i / n_seg
                a1 = 2.0 * math.pi * (i + 1) / n_seg
                am = 0.5 * (a0 + a1)
                seg_l = 2.0 * wheel_r * math.sin(math.pi / n_seg) + 0.015
                py = 0.12 + math.cos(am) * (wheel_r - 0.042)
                pz = axle_z + math.sin(am) * (wheel_r - 0.042)
                ab.box(0.068, seg_l, 0.072, loc=(wx, py, pz), rot=(am + math.pi * 0.5, 0, 0), mat="timber_weathered", bevel=0.006 if high else 0.0)
                # Iron outer tire rim
                py_i = 0.12 + math.cos(am) * (wheel_r - 0.004)
                pz_i = axle_z + math.sin(am) * (wheel_r - 0.004)
                ab.box(0.074, seg_l + 0.006, 0.018, loc=(wx, py_i, pz_i), rot=(am + math.pi * 0.5, 0, 0), mat="iron")

            # 12 tapered wooden spokes
            n_sp = 12 if high else 8
            for k in range(n_sp):
                a = 2.0 * math.pi * k / n_sp
                mid_r = 0.24
                ab.cylinder(
                    0.024, 0.017, wheel_r - 0.12,
                    segs=6,
                    loc=(wx, 0.12 + math.cos(a) * mid_r, axle_z + math.sin(a) * mid_r),
                    rot=(a - math.pi * 0.5, 0, 0),
                    mat="timber",
                )
        # Heavy wooden axle beam
        ab.box(track_half * 2.0 + 0.14, 0.11, 0.11, loc=(0, 0.12, axle_z), mat="timber", bevel=0.012 if high else 0.0)
        return ab.to_object(f"cart_wheels_{'H' if high else 'L'}")

    def make_chassis(high: bool):
        ab = ArchBuilder(mats)
        bev = 0.012 if high else 0.0
        bed_z = axle_z + 0.14
        bed_w = 1.06
        bed_l = 1.62
        tilt = 0.09  # cart rests slightly tilted forward onto its front legs!

        # Main longitudinal timber chassis rails extending forward as pulling shafts!
        for sx in (-1, 1):
            ab.box(0.09, 2.55, 0.095, loc=(sx * 0.44, -0.34, bed_z - 0.04), rot=(tilt, 0, 0), mat="timber", bevel=bev)
            # Rear upright & side stake rails
            for sy in (-0.52, -0.05, 0.42, 0.84):
                z_s = bed_z + 0.24 - sy * math.sin(tilt)
                ab.box(0.065, 0.065, 0.48, loc=(sx * 0.49, sy, z_s), rot=(tilt, 0, 0), mat="timber_weathered", bevel=bev * 0.6)
            # Horizontal side slats
            for hz in (0.18, 0.38):
                ab.box(0.038, bed_l, 0.10, loc=(sx * 0.51, 0.16, bed_z + hz), rot=(tilt, 0, 0), mat="timber_weathered", bevel=bev * 0.5)

        # Front cross-bar handle + two grounded wooden resting legs (touching Z = 0!)
        ab.box(0.98, 0.075, 0.075, loc=(0, -1.48, bed_z - 0.14), mat="timber", bevel=bev)
        for sx in (-1, 1):
            ab.box(0.075, 0.085, 0.46, loc=(sx * 0.44, -0.78, 0.23), mat="timber", bevel=bev)
        # Rear backboard
        ab.box(bed_w, 0.05, 0.46, loc=(0, 0.94, bed_z + 0.28), rot=(tilt, 0, 0), mat="timber_weathered", bevel=bev)

        # Individual recessed wooden bed planks (7 planks for crisp AO seams!)
        n_planks = 7 if high else 4
        pw = (bed_w - 0.08) / n_planks
        for ip in range(n_planks):
            px = -bed_w * 0.5 + 0.04 + (ip + 0.5) * pw
            ab.box(pw - 0.015, bed_l, 0.045, loc=(px, 0.16, bed_z + 0.02 + (ip % 2) * 0.004), rot=(tilt, 0, 0), mat="timber_weathered", bevel=0.006 if high else 0.0)
        return ab.to_object(f"cart_chassis_{'H' if high else 'L'}")

    def make_cargo(high: bool):
        # 3 organically sculpted plump burlap grain sacks piled inside cart bed!
        sacks_spec = [
            ((-0.20, 0.36, 0.78), (0.30, 0.44, 0.19), (0.12, 0.08, 0.18), 11),
            (( 0.22, 0.32, 0.77), (0.29, 0.42, 0.18), (0.08, -0.10, -0.22), 23),
            (( 0.00, 0.08, 0.96), (0.34, 0.40, 0.18), (0.18, 0.12, 0.55), 37),
        ]
        objs = []
        for idx, (loc, rad, rot, seed) in enumerate(sacks_spec):
            mesh = bpy.data.meshes.new(f"sack_{idx}_{'H' if high else 'L'}")
            bm = bmesh.new()
            subd = 3 if high else 2
            bmesh.ops.create_icosphere(bm, subdivisions=subd, radius=1.0)
            off = Vector((seed * 2.1, seed * 1.7, seed * 0.9))
            for v in bm.verts:
                p = v.co.copy()
                # Flatten bottom slightly, pinch corners like tied burlap sack ears
                if p.z < 0:
                    p.z *= 0.78
                pinch = 1.0 + 0.18 * (abs(p.x * p.y))
                p.x *= rad[0] * pinch
                p.y *= rad[1] * pinch
                p.z *= rad[2]
                if high:
                    # Organic cloth folds & grain lumps
                    n1 = noise.noise(p * 5.2 + off)
                    n2 = noise.noise(p * 11.5 + off * 2.0)
                    p += v.co.normalized() * (0.028 * n1 + 0.010 * n2)
                v.co = p
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            bm.to_mesh(mesh)
            bm.free()
            o = bpy.data.objects.new(mesh.name, mesh)
            o.location = Vector(loc)
            o.rotation_euler = Euler(rot, "XYZ")
            bpy.context.scene.collection.objects.link(o)
            lib_geo.assign_material(o, mats["burlap"])
            lib_geo.shade_smooth_auto(o, 65.0)
            objs.append(o)

        # Add small wooden supply keg tucked in front of sacks
        ab = ArchBuilder(mats)
        keg_prof = [(0.16, 0.0), (0.19, 0.12), (0.20, 0.24), (0.19, 0.36), (0.16, 0.48)]
        ab.lathe(keg_prof, segs=14 if high else 8, loc=(-0.18, -0.34, 0.62), rot=(0.09, 0, 0), mat="timber")
        for hz in (0.10, 0.38):
            ab.cylinder(0.196, 0.196, 0.035, segs=14 if high else 8, loc=(-0.18, -0.34, 0.62 + hz), rot=(0.09, 0, 0), mat="iron")
        objs.append(ab.to_object(f"cart_keg_{'H' if high else 'L'}"))
        return lib_geo.join_objects(objs, name=f"cart_cargo_{'H' if high else 'L'}")

    low_mesh = bake_groups_to_single_mesh(
        asset_name="wooden_cart",
        groups=[
            ("wheels", make_wheels(True), make_wheels(False)),
            ("chassis", make_chassis(True), make_chassis(False)),
            ("cargo", make_cargo(True), make_cargo(False)),
        ],
        tex_size=tex_size,
        ao_samples=ao_samples,
        cage_extrusion=0.09,
        max_ray_distance=0.26,
        bake_emissive=False,
        normal_strength=1.15,
    )
    lib_geo.normalize_asset([low_mesh], center_xz=True, ground_y=True)
    export_city_glb([low_mesh], "wooden_cart", preview=preview)


# ============================================================================
# 5. STREET BARREL, CRATE & WINE JAR CLUSTER (木桶 + 木箱 + 酱釉酒坛)
# ============================================================================
def build_barrel_cluster(tex_size=1024, ao_samples=20, preview=False):
    reset_scene()
    mats = build_city_materials()

    def make_barrels(high: bool):
        ab = ArchBuilder(mats)
        # Two stave-built wooden water barrels with hammered iron hoops & recessed lids
        specs = [
            ((-0.34, -0.18, 0.0), 0.33, 0.92),
            (( 0.36, -0.32, 0.0), 0.28, 0.78),
        ]
        for (bx, by, bz), r, h in specs:
            if high:
                # 18 distinct bevelled staves around the bulged barrel belly!
                n_st = 18
                for s in range(n_st):
                    ang = 2.0 * math.pi * s / n_st
                    # Lower + middle + upper stave segments for authentic bulge
                    for k, (z0, z1, r0, r1) in enumerate([
                        (0.0, h * 0.33, r * 0.88, r * 1.00),
                        (h * 0.33, h * 0.67, r * 1.00, r * 1.00),
                        (h * 0.67, h, r * 1.00, r * 0.88),
                    ]):
                        rm = 0.5 * (r0 + r1)
                        zm = 0.5 * (z0 + z1)
                        tilt = math.atan2(r1 - r0, z1 - z0)
                        w_st = 2.0 * math.pi * rm / n_st - 0.008
                        ab.box(
                            0.042, w_st, (z1 - z0) + 0.01,
                            loc=(bx + math.cos(ang) * rm, by + math.sin(ang) * rm, bz + zm),
                            rot=(0, -tilt, ang),
                            mat="timber_weathered",
                            bevel=0.005,
                        )
                # Recessed lid + handle cleat
                ab.cylinder(r * 0.86, r * 0.86, 0.04, segs=18, loc=(bx, by, bz + h - 0.06), mat="timber")
                ab.box(r * 1.4, 0.08, 0.04, loc=(bx, by, bz + h - 0.02), mat="timber", bevel=0.006)
            else:
                prof = [
                    (r * 0.88, 0.0),
                    (r * 1.00, h * 0.34),
                    (r * 1.00, h * 0.66),
                    (r * 0.88, h),
                ]
                ab.lathe(prof, segs=14, loc=(bx, by, bz), mat="timber_weathered")

            # 4 hammered iron hoops with slight radius matching bulge
            for hf, hr in [(0.12, 0.94), (0.34, 1.02), (0.66, 1.02), (0.88, 0.94)]:
                ab.cylinder(r * hr, r * hr, 0.048, segs=18 if high else 14, loc=(bx, by, bz + h * hf), mat="iron")
        return ab.to_object(f"cluster_barrels_{'H' if high else 'L'}")

    def make_crate(high: bool):
        ab = ArchBuilder(mats)
        bev = 0.012 if high else 0.0
        cx, cy, cz = (0.28, 0.34, 0.0)
        cw, cd, ch = 0.78, 0.64, 0.58
        rot_z = -0.24
        m_r = Euler((0, 0, rot_z), "XYZ").to_matrix().to_4x4()

        def place(lx, ly, lz, sx, sy, sz, mat="timber_weathered", rx=0, ry=0):
            p = Vector((cx, cy, cz)) + (m_r @ Vector((lx, ly, lz)))
            ab.box(sx, sy, sz, loc=p, rot=(rx, ry, rot_z), mat=mat, bevel=bev)

        # Inner recessed crate core box
        place(0, 0, ch * 0.5, cw - 0.06, cd - 0.06, ch - 0.06, "timber")
        # Outer corner framing battens
        for sx in (-1, 1):
            for sy in (-1, 1):
                place(sx * (cw * 0.5 - 0.035), sy * (cd * 0.5 - 0.035), ch * 0.5, 0.075, 0.075, ch, "timber_weathered")
        # Top & bottom rim rails
        for sz in (0.04, ch - 0.04):
            for sy in (-1, 1):
                place(0, sy * (cd * 0.5 - 0.03), sz, cw, 0.065, 0.08, "timber_weathered")
            for sx in (-1, 1):
                place(sx * (cw * 0.5 - 0.03), 0, sz, 0.065, cd, 0.08, "timber_weathered")
        if high:
            # Raised side horizontal slats + diagonal X-brace planks
            for iz in (0.18, 0.30, 0.42):
                for sy in (-1, 1):
                    place(0, sy * (cd * 0.5 - 0.015), iz, cw - 0.10, 0.035, 0.09, "timber_weathered")
            for sy in (-1, 1):
                place(0, sy * (cd * 0.5 + 0.005), ch * 0.5, cw * 0.92, 0.032, 0.075, "timber", ry=0.58)
            # Top lid planks
            for iy in (-0.21, 0.0, 0.21):
                place(0, iy, ch + 0.015, cw + 0.02, 0.18, 0.032, "timber_weathered")
        return ab.to_object(f"cluster_crate_{'H' if high else 'L'}")

    def make_jars(high: bool):
        ab = ArchBuilder(mats)
        # 2 dark glazed Tang ceramic wine jars (酱釉酒坛) with red-cloth tied tops!
        jars = [
            ((-0.36, 0.36, 0.0), 1.0),
            (( 0.24, 0.30, 0.59), 0.72),  # smaller wine jar sitting right on top of the crate!
        ]
        for (jx, jy, jz), sc in jars:
            prof = [
                (0.14 * sc, 0.00 * sc),
                (0.24 * sc, 0.18 * sc),
                (0.27 * sc, 0.34 * sc),
                (0.23 * sc, 0.48 * sc),
                (0.13 * sc, 0.58 * sc),
                (0.11 * sc, 0.64 * sc),
                (0.14 * sc, 0.68 * sc),
                (0.12 * sc, 0.70 * sc),
            ]
            ab.lathe(prof, segs=18 if high else 12, loc=(jx, jy, jz), mat="ceramic", smooth=True)
            # Red cloth wine seal draped over mouth + hemp cord ring!
            seal_prof = [
                (0.145 * sc, 0.61 * sc),
                (0.128 * sc, 0.65 * sc),
                (0.148 * sc, 0.69 * sc),
                (0.08 * sc,  0.72 * sc),
                (0.01 * sc,  0.73 * sc),
            ]
            ab.lathe(seal_prof, segs=14 if high else 10, loc=(jx, jy, jz), mat="crimson", smooth=True)
            if high:
                # Hemp tying cord ring around jar neck
                ab.lathe([(0.132 * sc, 0.625 * sc), (0.144 * sc, 0.64 * sc), (0.132 * sc, 0.655 * sc)], segs=14, loc=(jx, jy, jz), mat="burlap", smooth=True)
        return ab.to_object(f"cluster_jars_{'H' if high else 'L'}")

    low_mesh = bake_groups_to_single_mesh(
        asset_name="barrel_cluster",
        groups=[
            ("barrels", make_barrels(True), make_barrels(False)),
            ("crate", make_crate(True), make_crate(False)),
            ("jars", make_jars(True), make_jars(False)),
        ],
        tex_size=tex_size,
        ao_samples=ao_samples,
        cage_extrusion=0.07,
        max_ray_distance=0.22,
        bake_emissive=False,
        normal_strength=1.15,
    )
    lib_geo.normalize_asset([low_mesh], center_xz=True, ground_y=True)
    export_city_glb([low_mesh], "barrel_cluster", preview=preview)


def main():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    p = argparse.ArgumentParser(description="Build Batch 1 Street Hero GLBs for Lower City V2.")
    p.add_argument("--only", nargs="*", default=None, help="Subset: shopfront lantern_hanging banner_shop wooden_cart barrel_cluster")
    p.add_argument("--preview", action="store_true", help="Render 1024px Cycles close-up previews")
    p.add_argument("--fast", action="store_true", help="Lower samples for quick test")
    args = p.parse_args(argv)

    ao_s = 12 if args.fast else 24
    builders = {
        "shopfront": lambda: build_shopfront(tex_size=2048, ao_samples=ao_s, preview=args.preview),
        "lantern_hanging": lambda: build_lantern_hanging(tex_size=1024, ao_samples=ao_s, preview=args.preview),
        "banner_shop": lambda: build_banner_shop(tex_size=1024, ao_samples=ao_s, preview=args.preview),
        "wooden_cart": lambda: build_wooden_cart(tex_size=1024, ao_samples=ao_s, preview=args.preview),
        "barrel_cluster": lambda: build_barrel_cluster(tex_size=1024, ao_samples=ao_s, preview=args.preview),
    }
    targets = args.only if args.only else list(builders.keys())
    for name in targets:
        print(f"\n>>> Building Batch 1 City Asset: {name}", flush=True)
        builders[name]()


if __name__ == "__main__":
    main()
