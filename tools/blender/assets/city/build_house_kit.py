#!/usr/bin/env python3
# ============================================================================
#  tools/blender/assets/city/build_house_kit.py
#  Batch 2 — Traditional Tang/Song City House & Pavilion Kit for 晦城 (V2)
#    1. house_courtyard.glb   (2048px, ~3.4k tris — 单层硬山民居)
#    2. house_twostorey.glb   (2048px, ~4.6k tris — 二层重檐楼)
#    3. house_alley.glb       (2048px, ~3.2k tris — 窄巷重屋)
#    4. house_compound.glb    (2048px, ~4.6k tris — 四合院正房)
#    5. pavilion_tower.glb    (2048px, ~5.6k tris — 三层飞檐阁)
#
#  Run:
#    /Applications/Blender.app/Contents/MacOS/Blender -b \
#      --python tools/blender/assets/city/build_house_kit.py -- --preview
# ============================================================================
import argparse
import math
import sys
from pathlib import Path

THIS_DIR = Path(__file__).resolve().parent
if str(THIS_DIR) not in sys.path:
    sys.path.insert(0, str(THIS_DIR))

from _city_kit import (  # noqa: E402
    ArchBuilder,
    bake_groups_to_single_mesh,
    build_city_materials,
    export_city_glb,
    reset_scene,
)


# ============================================================================
# 1. COURTYARD HOUSE (单层硬山民居 — 8.6m W x 8.0m D x 5.8m H)
# ============================================================================
def build_house_courtyard(tex_size=2048, ao_samples=20, preview=False):
    reset_scene()
    mats = build_city_materials()
    W, D, H = 8.6, 8.0, 5.8
    z_pl = 0.44
    z_ev = 3.75
    y_col = -3.45
    y_wall = -2.75
    y_back = 3.35

    def make_plinth(high: bool):
        ab = ArchBuilder(mats)
        bev = 0.03 if high else 0.0
        ab.box(W, D * 0.94, 0.24, loc=(0, 0.0, 0.12), mat="stone", bevel=bev)
        ab.box(W - 0.18, D * 0.88, 0.22, loc=(0, 0.0, 0.33), mat="stone", bevel=bev * 0.8)
        # Front stone entry steps
        ab.box(2.3, 0.85, 0.20, loc=(0, y_col - 0.36, 0.10), mat="stone", bevel=bev)
        ab.box(2.1, 0.50, 0.20, loc=(0, y_col - 0.22, 0.28), mat="stone", bevel=bev)
        for cx in (-3.75, -1.35, 1.35, 3.75):
            ab.stone_drum_base((cx, y_col, z_pl), r=0.18, h=0.28, high=high)
        return ab.to_object(f"cy_plinth_{'H' if high else 'L'}")

    def make_walls(high: bool):
        ab = ArchBuilder(mats)
        bev = 0.018 if high else 0.0
        w_h = z_ev - z_pl
        d_core = y_back - y_wall
        cy_core = 0.5 * (y_back + y_wall)
        ab.box(W - 0.55, d_core, w_h, loc=(0, cy_core, z_pl + w_h * 0.5), mat="plaster", bevel=bev)
        # Lower stone wainscot & timber structural posts on sides
        for sx in (-1, 1):
            wx = sx * ((W - 0.55) * 0.5)
            ab.box(0.24, d_core + 0.08, 0.72, loc=(wx, cy_core, z_pl + 0.36), mat="stone", bevel=bev)
            for py in (y_wall + 0.12, 0.3, y_back - 0.12):
                ab.box(0.22, 0.22, w_h, loc=(wx, py, z_pl + w_h * 0.5), mat="timber", bevel=bev)
            ab.box(0.24, d_core + 0.10, 0.22, loc=(wx, cy_core, z_ev - 0.12), mat="timber", bevel=bev)
        # Front central folding lattice door + flanking carved lattice windows
        ab.folding_shutter_door(2.25, 2.75, loc=(0, y_wall - 0.04, z_pl), panels=4, mat_frame="shutter", mat_paper="window_warm", high=high)
        ab.lattice_window(1.85, 1.32, loc=(-2.55, y_wall - 0.04, z_pl + 1.65), mat_frame="shutter", mat_paper="window_dark", high=high)
        ab.lattice_window(1.85, 1.32, loc=( 2.55, y_wall - 0.04, z_pl + 1.65), mat_frame="shutter", mat_paper="window_warm", high=high)
        # Rear window
        ab.lattice_window(1.65, 1.15, loc=(0, y_back + 0.04, z_pl + 1.68), rot_z=math.pi, mat_frame="shutter", mat_paper="window_dark", high=high)
        return ab.to_object(f"cy_walls_{'H' if high else 'L'}")

    def make_veranda(high: bool):
        ab = ArchBuilder(mats)
        bev = 0.016 if high else 0.0
        col_z0 = z_pl + 0.28
        col_h = z_ev - col_z0
        for cx in (-3.75, -1.35, 1.35, 3.75):
            ab.cylinder(0.16, 0.145, col_h, segs=12 if high else 8, loc=(cx, y_col, col_z0 + col_h * 0.5), mat="lacquer")
            ab.box(0.20, abs(y_wall - y_col) + 0.2, 0.24, loc=(cx, 0.5 * (y_col + y_wall), z_ev - 0.14), mat="timber", bevel=bev)
        ab.box(W - 0.3, 0.26, 0.28, loc=(0, y_col, z_ev - 0.14), mat="timber", bevel=bev)
        for cx, dirs in [(-3.75, [0.0]), (-1.35, [0.0, math.pi]), (1.35, [0.0, math.pi]), (3.75, [math.pi])]:
            for rz in dirs:
                ab.queti_bracket((cx + (0.14 if rz == 0 else -0.14), y_col, z_ev - 0.30), rot_z=rz, scale=0.80, mat="lacquer", high=high)
        # Flanking waist-high veranda balustrades (leaving center doorway open)
        ab.balustrade_run(2.15, 0.86, loc=(-2.55, y_col, z_pl), mat="lacquer", high=high)
        ab.balustrade_run(2.15, 0.86, loc=( 2.55, y_col, z_pl), mat="lacquer", high=high)
        return ab.to_object(f"cy_veranda_{'H' if high else 'L'}")

    def make_roof(high: bool):
        ab = ArchBuilder(mats)
        ab.curved_roof(
            width=W + 1.55, depth=D + 1.95, ridge_h=2.05, z_base=z_ev,
            style="gable", corner_lift=0.40, curve_power=1.60,
            nx=8, ny=6, thick=0.14,
            high=high, tile_pitch=0.30, center=(0.0, 0.0),
        )
        return ab.to_object(f"cy_roof_{'H' if high else 'L'}")

    low_mesh = bake_groups_to_single_mesh(
        asset_name="house_courtyard",
        groups=[
            ("plinth", make_plinth(True), make_plinth(False)),
            ("walls", make_walls(True), make_walls(False)),
            ("veranda", make_veranda(True), make_veranda(False)),
            ("roof", make_roof(True), make_roof(False)),
        ],
        tex_size=tex_size, ao_samples=ao_samples,
        cage_extrusion=0.18, max_ray_distance=0.48, bake_emissive=True, normal_strength=1.15,
    )
    export_city_glb([low_mesh], "house_courtyard", preview=preview)


# ============================================================================
# 2. TWO-STOREY DOUBLE-EAVE HOUSE (二层重檐楼 — 9.2m W x 8.8m D x 9.6m H)
# ============================================================================
def build_house_twostorey(tex_size=2048, ao_samples=20, preview=False):
    reset_scene()
    mats = build_city_materials()
    W, D, H = 9.2, 8.8, 9.6
    z_pl = 0.42
    z_f2 = 4.35
    z_ev = 7.10

    def make_plinth(high: bool):
        ab = ArchBuilder(mats)
        bev = 0.03 if high else 0.0
        ab.box(W, D * 0.94, 0.42, loc=(0, 0, 0.21), mat="stone", bevel=bev)
        return ab.to_object(f"ts_plinth_{'H' if high else 'L'}")

    def make_walls(high: bool):
        ab = ArchBuilder(mats)
        bev = 0.018 if high else 0.0
        # 1st floor body + 2nd floor recessed timber-framed hall
        ab.box(W - 0.65, D - 1.05, z_f2 - z_pl, loc=(0, 0, z_pl + 0.5 * (z_f2 - z_pl)), mat="plaster", bevel=bev)
        ab.box(W - 1.35, D - 1.75, z_ev - z_f2, loc=(0, 0, z_f2 + 0.5 * (z_ev - z_f2)), mat="plaster", bevel=bev)

        y1 = -(D - 1.05) * 0.5
        y2 = -(D - 1.75) * 0.5
        # Structural corner & bay timber pilasters on both storeys
        for sx in (-1, 1):
            for sy in (-1, 1):
                ab.box(0.24, 0.24, z_f2 - z_pl, loc=(sx * (W * 0.5 - 0.34), sy * abs(y1), z_pl + 0.5 * (z_f2 - z_pl)), mat="timber", bevel=bev)
                ab.box(0.22, 0.22, z_ev - z_f2, loc=(sx * (W * 0.5 - 0.70), sy * abs(y2), z_f2 + 0.5 * (z_ev - z_f2)), mat="timber", bevel=bev)
        # Ground shutters & windows front/back
        ab.folding_shutter_door(2.4, 2.95, loc=(0, y1 - 0.04, z_pl), panels=4, mat_frame="shutter", mat_paper="window_warm", high=high)
        ab.lattice_window(1.9, 1.35, loc=(-2.7, y1 - 0.04, z_pl + 1.85), mat_frame="shutter", mat_paper="window_dark", high=high)
        ab.lattice_window(1.9, 1.35, loc=( 2.7, y1 - 0.04, z_pl + 1.85), mat_frame="shutter", mat_paper="window_warm", high=high)
        # 2nd-floor windows all 4 faces
        w2z = z_f2 + 1.48
        ab.lattice_window(2.1, 1.32, loc=( 0.0, y2 - 0.04, w2z), mat_frame="shutter", mat_paper="window_warm", high=high)
        ab.lattice_window(1.6, 1.25, loc=(-2.35, y2 - 0.04, w2z), mat_frame="shutter", mat_paper="window_dark", high=high)
        ab.lattice_window(1.6, 1.25, loc=( 2.35, y2 - 0.04, w2z), mat_frame="shutter", mat_paper="window_warm", high=high)
        ab.lattice_window(2.0, 1.25, loc=( 0.0, -y2 + 0.04, w2z), rot_z=math.pi, mat_frame="shutter", mat_paper="window_dark", high=high)
        return ab.to_object(f"ts_walls_{'H' if high else 'L'}")

    def make_balcony(high: bool):
        ab = ArchBuilder(mats)
        y2 = -(D - 1.75) * 0.5
        # Wraparound 2nd-floor carved wooden balcony (美人靠) + corbelled eave brackets!
        ab.balustrade_run(W - 1.15, 0.90, loc=(0, y2 - 0.48, z_f2 + 0.25), mat="lacquer", high=high)
        ab.balustrade_run(W - 1.15, 0.90, loc=(0, -y2 + 0.48, z_f2 + 0.25), rot_z=math.pi, mat="lacquer", high=high)
        for cx in (-3.2, -1.1, 1.1, 3.2):
            ab.corbel_dougong((cx, y2 - 0.14, z_ev - 0.36), rot_z=0.0, scale=0.80, mat="lacquer", high=high)
            ab.corbel_dougong((cx, -y2 + 0.14, z_ev - 0.36), rot_z=math.pi, scale=0.80, mat="lacquer", high=high)
        return ab.to_object(f"ts_balcony_{'H' if high else 'L'}")

    def make_lower_eave(high: bool):
        ab = ArchBuilder(mats)
        ab.curved_roof(
            width=W + 1.25, depth=D + 1.25, ridge_h=1.15, z_base=z_f2 - 0.32,
            style="hip", corner_lift=0.38, curve_power=1.55,
            nx=8, ny=6, thick=0.12,
            high=high, tile_pitch=0.32, gable_walls=False,
        )
        return ab.to_object(f"ts_lowroof_{'H' if high else 'L'}")

    def make_upper_roof(high: bool):
        ab = ArchBuilder(mats)
        ab.curved_roof(
            width=W + 1.45, depth=D + 1.20, ridge_h=2.55, z_base=z_ev,
            style="hip", corner_lift=0.62, curve_power=1.65,
            nx=8, ny=6, thick=0.15,
            high=high, tile_pitch=0.30,
        )
        return ab.to_object(f"ts_toproof_{'H' if high else 'L'}")

    low_mesh = bake_groups_to_single_mesh(
        asset_name="house_twostorey",
        groups=[
            ("plinth", make_plinth(True), make_plinth(False)),
            ("walls", make_walls(True), make_walls(False)),
            ("balcony", make_balcony(True), make_balcony(False)),
            ("lowroof", make_lower_eave(True), make_lower_eave(False)),
            ("toproof", make_upper_roof(True), make_upper_roof(False)),
        ],
        tex_size=tex_size, ao_samples=ao_samples,
        cage_extrusion=0.18, max_ray_distance=0.48, bake_emissive=True, normal_strength=1.15,
    )
    export_city_glb([low_mesh], "house_twostorey", preview=preview)


# ============================================================================
# 3. NARROW ALLEY ROW-HOUSE (窄巷重屋 — 8.2m W x 7.8m D x 7.6m H, wide eaves!)
# ============================================================================
def build_house_alley(tex_size=2048, ao_samples=20, preview=False):
    reset_scene()
    mats = build_city_materials()
    W, D, H = 8.2, 7.8, 7.6
    z_pl = 0.36
    z_mid = 3.25
    z_ev = 5.30

    def make_body(high: bool):
        ab = ArchBuilder(mats)
        bev = 0.02 if high else 0.0
        # Chiselled granite plinth + dark timber planked lower storey + plaster upper storey
        ab.box(W, D * 0.88, z_pl, loc=(0, 0, z_pl * 0.5), mat="stone", bevel=bev)
        ab.box(W - 0.38, D * 0.84, z_mid - z_pl, loc=(0, 0, z_pl + 0.5 * (z_mid - z_pl)), mat="timber_weathered", bevel=bev)
        ab.box(W - 0.34, D * 0.86, z_ev - z_mid, loc=(0, 0, z_mid + 0.5 * (z_ev - z_mid)), mat="plaster", bevel=bev)

        yf = -D * 0.43
        # Heavy horizontal belt beam + cantilevered upper eave knee-braces
        ab.box(W - 0.1, D * 0.90, 0.24, loc=(0, 0, z_mid), mat="timber", bevel=bev)
        ab.box(W - 0.1, D * 0.90, 0.26, loc=(0, 0, z_ev - 0.14), mat="timber", bevel=bev)
        for px in (-3.85, -1.3, 1.3, 3.85):
            ab.box(0.20, 0.22, z_ev - z_pl, loc=(px, yf, z_pl + 0.5 * (z_ev - z_pl)), mat="timber", bevel=bev)
            ab.queti_bracket((px, yf - 0.14, z_ev - 0.30), rot_z=-math.pi * 0.5, scale=0.85, mat="lacquer", high=high)
            ab.queti_bracket((px, -yf + 0.14, z_ev - 0.30), rot_z=math.pi * 0.5, scale=0.85, mat="lacquer", high=high)

        # Ground shutter door + narrow side window; upper alley-watching lattice windows
        ab.folding_shutter_door(2.2, 2.55, loc=(-0.8, yf - 0.04, z_pl), panels=3, mat_frame="shutter", mat_paper="window_dark", high=high)
        ab.lattice_window(1.6, 1.15, loc=(2.3, yf - 0.04, z_pl + 1.55), mat_frame="shutter", mat_paper="window_warm", high=high)
        ab.lattice_window(2.0, 1.25, loc=(-2.0, yf - 0.05, z_mid + 1.08), mat_frame="shutter", mat_paper="window_warm", high=high)
        ab.lattice_window(2.0, 1.25, loc=( 2.0, yf - 0.05, z_mid + 1.08), mat_frame="shutter", mat_paper="window_dark", high=high)
        ab.lattice_window(2.0, 1.20, loc=( 0.0, -yf + 0.05, z_mid + 1.08), rot_z=math.pi, mat_frame="shutter", mat_paper="window_warm", high=high)
        return ab.to_object(f"al_body_{'H' if high else 'L'}")

    def make_roof(high: bool):
        ab = ArchBuilder(mats)
        # Signature extra-deep overhanging eaves sheltering narrow hutong alleys from moonlight!
        ab.curved_roof(
            width=W + 1.10, depth=D + 3.05, ridge_h=2.30, z_base=z_ev,
            style="gable", corner_lift=0.44, curve_power=1.60,
            nx=8, ny=6, thick=0.14,
            high=high, tile_pitch=0.30,
        )
        return ab.to_object(f"al_roof_{'H' if high else 'L'}")

    low_mesh = bake_groups_to_single_mesh(
        asset_name="house_alley",
        groups=[
            ("body", make_body(True), make_body(False)),
            ("roof", make_roof(True), make_roof(False)),
        ],
        tex_size=tex_size, ao_samples=ao_samples,
        cage_extrusion=0.18, max_ray_distance=0.48, bake_emissive=True, normal_strength=1.15,
    )
    export_city_glb([low_mesh], "house_alley", preview=preview)


# ============================================================================
# 4. COURTYARD COMPOUND HALL (四合院大宅正房 — 11.4m W x 10.2m D x 7.8m H)
# ============================================================================
def build_house_compound(tex_size=2048, ao_samples=20, preview=False):
    reset_scene()
    mats = build_city_materials()
    W, D, H = 11.4, 10.2, 7.8
    z_pl = 0.68
    z_ev = 4.95
    y_col = -4.25
    y_wall = -3.15
    y_back = 3.85

    def make_plinth(high: bool):
        ab = ArchBuilder(mats)
        bev = 0.032 if high else 0.0
        ab.box(W, D * 0.90, 0.36, loc=(0, -0.1, 0.18), mat="stone", bevel=bev)
        ab.box(W - 0.35, D * 0.84, 0.34, loc=(0, -0.1, 0.51), mat="stone", bevel=bev * 0.8)
        # Grand 3-step central granite terrace stair with bevelled cheek blocks (垂带)
        for k in range(3):
            ab.box(3.2, 0.42, 0.22, loc=(0, y_col - 0.35 - k * 0.36, 0.56 - k * 0.22), mat="stone", bevel=bev * 0.7)
        for sx in (-1, 1):
            ab.box(0.32, 1.45, 0.66, loc=(sx * 1.74, y_col - 0.65, 0.33), mat="stone", bevel=bev)
        for cx in (-4.85, -1.75, 1.75, 4.85):
            ab.stone_drum_base((cx, y_col, z_pl), r=0.22, h=0.34, high=high)
        return ab.to_object(f"cp_plinth_{'H' if high else 'L'}")

    def make_walls(high: bool):
        ab = ArchBuilder(mats)
        bev = 0.02 if high else 0.0
        w_h = z_ev - z_pl
        d_core = y_back - y_wall
        cy_core = 0.5 * (y_back + y_wall)
        ab.box(W - 1.1, d_core, w_h, loc=(0, cy_core, z_pl + w_h * 0.5), mat="plaster", bevel=bev)
        # Flanking courtyard wing walls projecting forward with tiled wall caps!
        for sx in (-1, 1):
            ab.box(0.55, 3.8, 2.75, loc=(sx * (W * 0.47), y_col - 1.65, 1.38), mat="plaster", bevel=bev)
            ab.box(0.62, 3.88, 0.55, loc=(sx * (W * 0.47), y_col - 1.65, 0.28), mat="stone", bevel=bev)
            ab.box(0.86, 4.05, 0.24, loc=(sx * (W * 0.47), y_col - 1.65, 2.82), mat="roof_tile", bevel=bev)
        # Front 3 bays of carved 格子门 & lattice windows
        ab.folding_shutter_door(3.1, 3.45, loc=(0, y_wall - 0.04, z_pl), panels=4, mat_frame="shutter", mat_paper="window_warm", high=high)
        ab.lattice_window(2.45, 1.55, loc=(-3.25, y_wall - 0.04, z_pl + 2.05), mat_frame="shutter", mat_paper="window_warm", high=high)
        ab.lattice_window(2.45, 1.55, loc=( 3.25, y_wall - 0.04, z_pl + 2.05), mat_frame="shutter", mat_paper="window_dark", high=high)
        return ab.to_object(f"cp_walls_{'H' if high else 'L'}")

    def make_veranda(high: bool):
        ab = ArchBuilder(mats)
        bev = 0.018 if high else 0.0
        c_z0 = z_pl + 0.34
        c_h = z_ev - c_z0
        for cx in (-4.85, -1.75, 1.75, 4.85):
            ab.cylinder(0.20, 0.18, c_h, segs=14 if high else 8, loc=(cx, y_col, c_z0 + c_h * 0.5), mat="lacquer")
            ab.corbel_dougong((cx, y_col - 0.08, z_ev - 0.38), rot_z=0.0, scale=0.92, mat="lacquer", high=high)
            ab.box(0.24, abs(y_wall - y_col) + 0.2, 0.28, loc=(cx, 0.5 * (y_col + y_wall), z_ev - 0.14), mat="timber", bevel=bev)
        ab.box(W - 0.8, 0.30, 0.32, loc=(0, y_col, z_ev - 0.16), mat="timber", bevel=bev)
        for cx, dirs in [(-4.85, [0.0]), (-1.75, [0.0, math.pi]), (1.75, [0.0, math.pi]), (4.85, [math.pi])]:
            for rz in dirs:
                ab.queti_bracket((cx + (0.18 if rz == 0 else -0.18), y_col, z_ev - 0.36), rot_z=rz, scale=0.95, mat="lacquer", high=high)
        return ab.to_object(f"cp_veranda_{'H' if high else 'L'}")

    def make_roof(high: bool):
        ab = ArchBuilder(mats)
        ab.curved_roof(
            width=W + 2.6, depth=D + 2.1, ridge_h=2.95, z_base=z_ev,
            style="hip", corner_lift=0.78, curve_power=1.68,
            nx=8, ny=6, thick=0.16,
            high=high, tile_pitch=0.31, center=(0.0, -0.15),
        )
        return ab.to_object(f"cp_roof_{'H' if high else 'L'}")

    low_mesh = bake_groups_to_single_mesh(
        asset_name="house_compound",
        groups=[
            ("plinth", make_plinth(True), make_plinth(False)),
            ("walls", make_walls(True), make_walls(False)),
            ("veranda", make_veranda(True), make_veranda(False)),
            ("roof", make_roof(True), make_roof(False)),
        ],
        tex_size=tex_size, ao_samples=ao_samples,
        cage_extrusion=0.20, max_ray_distance=0.52, bake_emissive=True, normal_strength=1.15,
    )
    export_city_glb([low_mesh], "house_compound", preview=preview)


# ============================================================================
# 5. 3-STOREY WOODEN PAVILION TOWER (三层飞檐阁 — 11.5m x 11.5m x 21.0m H)
# ============================================================================
def build_pavilion_tower(tex_size=2048, ao_samples=20, preview=False):
    reset_scene()
    mats = build_city_materials()
    W = 11.5
    # 3 tiers: ground podium + 3 colonnaded storeys + 3 curved upturned roofs + bronze spire!
    z_p0 = 1.65
    t1_z0, t1_h, t1_w = z_p0, 5.4, 9.2
    t2_z0, t2_h, t2_w = t1_z0 + t1_h + 0.5, 4.7, 7.6
    t3_z0, t3_h, t3_w = t2_z0 + t2_h + 0.45, 4.1, 6.0

    def make_podium(high: bool):
        ab = ArchBuilder(mats)
        bev = 0.04 if high else 0.0
        ab.box(W, W, 0.90, loc=(0, 0, 0.45), mat="stone", bevel=bev)
        ab.box(W - 0.7, W - 0.7, 0.80, loc=(0, 0, 1.25), mat="stone", bevel=bev)
        # 4-sided stone stairs approaching podium
        for s_ang in (0, math.pi * 0.5, math.pi, -math.pi * 0.5):
            cx = math.sin(s_ang) * (W * 0.5 + 0.55)
            cy = -math.cos(s_ang) * (W * 0.5 + 0.55)
            ab.box(3.2, 1.2, 0.90, loc=(cx, cy, 0.45), rot=(0, 0, s_ang), mat="stone", bevel=bev)
        return ab.to_object(f"tw_podium_{'H' if high else 'L'}")

    def make_storeys(high: bool):
        ab = ArchBuilder(mats)
        bev = 0.02 if high else 0.0
        tiers = [
            (t1_z0, t1_h, t1_w, True),
            (t2_z0, t2_h, t2_w, True),
            (t3_z0, t3_h, t3_w, False),
        ]
        for z0, th, tw, has_bal in tiers:
            # Core plaster + timber hall
            cw = tw - 1.4
            ab.box(cw, cw, th, loc=(0, 0, z0 + th * 0.5), mat="plaster", bevel=bev)
            # 4-sided colonnade columns + lintels + lattice windows/doors + carved balcony railing!
            half = tw * 0.5
            for s_ang in (0, math.pi * 0.5, math.pi, -math.pi * 0.5):
                # 4 columns along each face
                for f in (-0.48, -0.18, 0.18, 0.48):
                    lx = f * tw
                    ly = -half
                    px = lx * math.cos(s_ang) - ly * math.sin(s_ang)
                    py = lx * math.sin(s_ang) + ly * math.cos(s_ang)
                    ab.cylinder(0.18, 0.16, th, segs=10 if high else 6, loc=(px, py, z0 + th * 0.5), mat="lacquer")
                # Eave beam + corbel brackets on each face
                bx = math.sin(s_ang) * half
                by = -math.cos(s_ang) * half
                ab.box(tw + 0.2, 0.28, 0.30, loc=(bx, by, z0 + th - 0.15), rot=(0, 0, s_ang), mat="timber", bevel=bev)
                # Warm lattice windows on core wall
                wx = math.sin(s_ang) * (cw * 0.5 + 0.04)
                wy = -math.cos(s_ang) * (cw * 0.5 + 0.04)
                ab.lattice_window(cw * 0.56, th * 0.52, loc=(wx, wy, z0 + th * 0.52), rot_z=s_ang, mat_frame="shutter", mat_paper="window_warm", high=high)
                if has_bal and z0 > z_p0 + 0.1:
                    ab.balustrade_run(tw - 0.4, 0.92, loc=(bx, by, z0 + 0.1), rot_z=s_ang, mat="lacquer", high=high)
        # Bronze finial spire (宝顶) atop 3rd roof!
        z_top = t3_z0 + t3_h + 3.85
        spire_prof = [
            (0.48, 0.0), (0.36, 0.32), (0.44, 0.60), (0.28, 0.95),
            (0.32, 1.30), (0.18, 1.75), (0.22, 2.05), (0.09, 2.65), (0.02, 3.15),
        ]
        ab.lathe(spire_prof, segs=12 if high else 8, loc=(0, 0, z_top), mat="bronze", smooth=True)
        return ab.to_object(f"tw_storeys_{'H' if high else 'L'}")

    def make_roof_tier(idx, width, ridge_h, z_base, lift, high: bool):
        ab = ArchBuilder(mats)
        ab.curved_roof(
            width=width, depth=width, ridge_h=ridge_h, z_base=z_base,
            style="hip", corner_lift=lift, curve_power=1.68,
            nx=8, ny=8, thick=0.16,
            high=high, tile_pitch=0.34, gable_walls=False,
        )
        return ab.to_object(f"tw_roof{idx}_{'H' if high else 'L'}")

    low_mesh = bake_groups_to_single_mesh(
        asset_name="pavilion_tower",
        groups=[
            ("podium", make_podium(True), make_podium(False)),
            ("storeys", make_storeys(True), make_storeys(False)),
            ("roof1", make_roof_tier(1, 13.4, 1.75, t1_z0 + t1_h - 0.2, 0.85, True), make_roof_tier(1, 13.4, 1.75, t1_z0 + t1_h - 0.2, 0.85, False)),
            ("roof2", make_roof_tier(2, 11.4, 1.65, t2_z0 + t2_h - 0.2, 0.80, True), make_roof_tier(2, 11.4, 1.65, t2_z0 + t2_h - 0.2, 0.80, False)),
            ("roof3", make_roof_tier(3, 10.2, 3.85, t3_z0 + t3_h - 0.1, 1.05, True), make_roof_tier(3, 10.2, 3.85, t3_z0 + t3_h - 0.1, 1.05, False)),
        ],
        tex_size=tex_size, ao_samples=ao_samples,
        cage_extrusion=0.22, max_ray_distance=0.55, bake_emissive=True, normal_strength=1.15,
    )
    export_city_glb([low_mesh], "pavilion_tower", preview=preview)


def main():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    p = argparse.ArgumentParser(description="Build Batch 2 Traditional House & Pavilion Kit GLBs.")
    p.add_argument("--only", nargs="*", default=None)
    p.add_argument("--preview", action="store_true")
    p.add_argument("--fast", action="store_true")
    args = p.parse_args(argv)

    ao_s = 12 if args.fast else 20
    builders = {
        "house_courtyard": lambda: build_house_courtyard(tex_size=2048, ao_samples=ao_s, preview=args.preview),
        "house_twostorey": lambda: build_house_twostorey(tex_size=2048, ao_samples=ao_s, preview=args.preview),
        "house_alley": lambda: build_house_alley(tex_size=2048, ao_samples=ao_s, preview=args.preview),
        "house_compound": lambda: build_house_compound(tex_size=2048, ao_samples=ao_s, preview=args.preview),
        "pavilion_tower": lambda: build_pavilion_tower(tex_size=2048, ao_samples=ao_s, preview=args.preview),
    }
    targets = args.only if args.only else list(builders.keys())
    for name in targets:
        print(f"\n>>> Building Batch 2 City Asset: {name}", flush=True)
        builders[name]()


if __name__ == "__main__":
    main()
