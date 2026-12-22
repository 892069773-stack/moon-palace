#!/usr/bin/env python3
# ============================================================================
#  tools/blender/assets/city/build_landmarks.py
#  Batch 3 — Monumental Covered Canal Bridge & Gate/Watchtower for 晦城 (V2)
#    1. bridge_covered.glb  (2048px, ~5.5k tris — 石拱木廊桥, exact groundYAt arch!)
#    2. gate_tower.glb      (2048px, ~6.0k tris — 敌台城楼, battered ashlar bastion + double-eave hall!)
#
#  Run:
#    /Applications/Blender.app/Contents/MacOS/Blender -b \
#      --python tools/blender/assets/city/build_landmarks.py -- --preview
# ============================================================================
import argparse
import math
import sys
from pathlib import Path

from mathutils import Vector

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
# 1. ARCHED COVERED CANAL BRIDGE (石拱木廊桥)
#    Canonical span = 27.4m along Blender Y (glTF Z), width = 14.0m along X
#    Deck arch exact match: z_deck(t) = 0.15 + sin(t * pi) * 2.65
# ============================================================================
def build_bridge_covered(tex_size=2048, ao_samples=20, preview=False):
    reset_scene()
    mats = build_city_materials()

    SPAN = 27.4
    W = 14.0
    ARCH_RISE = 2.65
    ROOF_EAVE_Z = 7.25

    def deck_z(t: float) -> float:
        return 0.15 + math.sin(t * math.pi) * ARCH_RISE

    def deck_slope(t: float) -> float:
        # dz / dy (since y = (t - 0.5) * SPAN)
        return math.cos(t * math.pi) * (ARCH_RISE * math.pi / SPAN)

    def make_masonry(high: bool):
        ab = ArchBuilder(mats)
        bev = 0.03 if high else 0.0

        # Massive battered stone canal bank abutments tucked FLUSH beneath bridge entry deck (top at z=0.14)!
        for sy in (-1, 1):
            ab.box(W + 1.4, 3.2, 1.35, loc=(0, sy * (SPAN * 0.5 - 1.2), -0.54), mat="stone", bevel=bev)
            # Carved stone bank-entry corner bollards (望柱) flanking the open roadway!
            for sx in (-1, 1):
                ab.box(0.76, 0.76, 1.48, loc=(sx * (W * 0.5 - 0.36), sy * (SPAN * 0.5 - 0.25), 0.76), mat="stone", bevel=bev)
                if high:
                    ab.lathe([(0.30, 0.0), (0.36, 0.14), (0.26, 0.28), (0.08, 0.40)], segs=8, loc=(sx * (W * 0.5 - 0.36), sy * (SPAN * 0.5 - 0.25), 1.50), mat="stone")

        # Stepped arched stone roadway deck + chiselled stone voussoir arch ring (拱券石)!
        n_segs = 18 if high else 12
        dy = SPAN / n_segs
        for i in range(n_segs):
            t = (i + 0.5) / n_segs
            ly = (t - 0.5) * SPAN
            dz = deck_z(t)
            ang = math.atan(deck_slope(t))
            # Roadway stone deck slab
            ab.box(W - 0.4, dy + 0.18, 0.62, loc=(0, ly, dz - 0.28), rot=(ang, 0, 0), mat="stone", bevel=bev * 0.7)
            # Side granite parapet coping curbs & solid spandrel walls down toward water
            for sx in (-1, 1):
                px = sx * (W * 0.5 - 0.36)
                ab.box(0.72, dy + 0.14, 1.05, loc=(px, ly, dz + 0.48), rot=(ang, 0, 0), mat="stone", bevel=bev * 0.8)
                # Arch voussoir keystone blocks projecting proudly along both outer bridge flanks!
                if high:
                    is_key = abs(t - 0.5) < 0.06
                    vh = 0.88 if is_key else 0.72
                    ab.box(0.45, dy * 0.94, vh, loc=(sx * (W * 0.5 + 0.08), ly, dz - 0.55), rot=(ang, 0, 0), mat="stone", bevel=0.025)
                # Spandrel wall infill near the banks (t < 0.26 or t > 0.74)
                if t < 0.26 or t > 0.74:
                    sp_h = max(0.4, dz + 0.6)
                    ab.box(0.85, dy + 0.12, sp_h, loc=(sx * (W * 0.5 - 0.42), ly, dz - 0.5 * sp_h), mat="stone")
        return ab.to_object(f"br_masonry_{'H' if high else 'L'}")

    def make_gallery(high: bool):
        ab = ArchBuilder(mats)
        bev = 0.018 if high else 0.0
        # 6 pairs of colonnaded timber gallery posts rising from the arched stone parapet to horizontal eaves!
        n_cols = 6
        col_x = W * 0.5 - 0.65
        for i in range(n_cols):
            f = (i + 0.5) / n_cols
            ly = (f - 0.5) * (SPAN - 3.6)
            dz = deck_z(f)
            ch = ROOF_EAVE_Z - dz
            for sx in (-1, 1):
                px = sx * col_x
                ab.stone_drum_base((px, ly, dz), r=0.22, h=0.34, high=high)
                ab.cylinder(0.21, 0.19, ch - 0.34, segs=12 if high else 8, loc=(px, ly, dz + 0.34 + 0.5 * (ch - 0.34)), mat="lacquer")
                # Transverse tie-beam overhead spanning across roadway
                if sx == 1:
                    ab.box(W - 0.9, 0.32, 0.34, loc=(0, ly, ROOF_EAVE_Z - 0.22), mat="timber", bevel=bev)
                    # Carved 雀替 brackets supporting overhead cross-beam
                    ab.queti_bracket((-col_x + 0.20, ly, ROOF_EAVE_Z - 0.44), rot_z=0.0, scale=1.05, mat="lacquer", high=high)
                    ab.queti_bracket(( col_x - 0.20, ly, ROOF_EAVE_Z - 0.44), rot_z=math.pi, scale=1.05, mat="lacquer", high=high)
                # Corbelled exterior eave 斗拱 brackets along outer flanks!
                ab.corbel_dougong((px + sx * 0.18, ly, ROOF_EAVE_Z - 0.42), rot_z=(math.pi * 0.5 if sx > 0 else -math.pi * 0.5), scale=0.92, mat="lacquer", high=high)
                # Longitudinal 雀替 brackets between gallery columns
                if i < n_cols - 1:
                    ab.queti_bracket((px, ly + 0.20, ROOF_EAVE_Z - 0.42), rot_z=math.pi * 0.5, scale=0.90, mat="lacquer", high=high)
                if i > 0:
                    ab.queti_bracket((px, ly - 0.20, ROOF_EAVE_Z - 0.42), rot_z=-math.pi * 0.5, scale=0.90, mat="lacquer", high=high)

        # Heavy longitudinal eave architraves (额枋) + decorative openwork upper lattice frieze!
        for sx in (-1, 1):
            px = sx * col_x
            ab.box(0.34, SPAN + 1.0, 0.36, loc=(px, 0, ROOF_EAVE_Z - 0.16), mat="timber", bevel=bev)
            ab.box(0.42, SPAN + 1.2, 0.16, loc=(px, 0, ROOF_EAVE_Z + 0.06), mat="lacquer", bevel=bev)
            # Decorative wooden seat bench (美人靠) tucked inside gallery parapet
            ab.box(0.55, SPAN - 3.0, 0.12, loc=(px - sx * 0.28, 0, 1.95), mat="timber", bevel=bev)
        return ab.to_object(f"br_gallery_{'H' if high else 'L'}")

    def make_roof(high: bool):
        ab = ArchBuilder(mats)
        # Note: ArchBuilder.curved_roof builds ridge along X; bridge span runs along Y -> build then rotate Z +90°!
        ab.curved_roof(
            width=SPAN + 4.4,
            depth=W + 3.4,
            ridge_h=3.65,
            z_base=ROOF_EAVE_Z - 0.08,
            style="hip",
            corner_lift=1.12,
            curve_power=1.66,
            nx=12,
            ny=8,
            thick=0.22,
            high=high,
            tile_pitch=0.34,
        )
        obj = ab.to_object(f"br_roof_{'H' if high else 'L'}")
        obj.rotation_euler = (0.0, 0.0, math.pi * 0.5)
        from _city_kit import lib_geo
        lib_geo.apply_transforms(obj)
        return obj

    low_mesh = bake_groups_to_single_mesh(
        asset_name="bridge_covered",
        groups=[
            ("masonry", make_masonry(True), make_masonry(False)),
            ("gallery", make_gallery(True), make_gallery(False)),
            ("roof", make_roof(True), make_roof(False)),
        ],
        tex_size=tex_size, ao_samples=ao_samples,
        cage_extrusion=0.24, max_ray_distance=0.60, bake_emissive=False, normal_strength=1.20,
    )
    export_city_glb([low_mesh], "bridge_covered", preview=preview)


# ============================================================================
# 2. MONUMENTAL GATE / WATCHTOWER (敌台城楼 — 20.0m x 20.0m x 30.8m H)
# ============================================================================
def build_gate_tower(tex_size=2048, ao_samples=20, preview=False):
    reset_scene()
    mats = build_city_materials()

    BW = 20.0
    BH = 14.5  # battered ashlar bastion height
    H1_W, H1_H = 15.2, 6.6
    H2_W, H2_H = 11.4, 4.6

    def make_bastion(high: bool):
        ab = ArchBuilder(mats)
        bev = 0.06 if high else 0.0
        # Stepped battered ashlar stone bastion base (recedes cleanly with height!)
        ab.box(BW + 1.2, BW + 1.2, 3.2, loc=(0, 0, 1.6), mat="stone", bevel=bev)
        ab.box(BW + 0.4, BW + 0.4, 5.8, loc=(0, 0, 6.1), mat="stone", bevel=bev)
        ab.box(BW - 0.3, BW - 0.3, 5.5, loc=(0, 0, 11.75), mat="stone", bevel=bev)
        # Projecting bevelled stone cornice belt + crenellated parapet & merlons (垛口)!
        ab.box(BW + 0.5, BW + 0.5, 0.55, loc=(0, 0, BH - 0.2), mat="stone", bevel=bev)

        p_off = BW * 0.5 - 0.45
        for s_ang in (0, math.pi * 0.5, math.pi, -math.pi * 0.5):
            px = math.sin(s_ang) * p_off
            py = -math.cos(s_ang) * p_off
            # Continuous parapet breastwork
            ab.box(BW, 0.85, 1.15, loc=(px, py, BH + 0.58), rot=(0, 0, s_ang), mat="stone", bevel=bev * 0.6)
            # 6 distinct crenellated merlons (垛口) per face!
            for m in range(6):
                mx = -BW * 0.42 + m * (BW * 0.84 / 5.0)
                rx = mx * math.cos(s_ang) - (-p_off) * math.sin(s_ang)
                ry = mx * math.sin(s_ang) + (-p_off) * math.cos(s_ang)
                ab.box(1.75, 0.88, 1.05, loc=(rx, ry, BH + 1.65), rot=(0, 0, s_ang), mat="stone", bevel=bev * 0.5)
        return ab.to_object(f"gt_bastion_{'H' if high else 'L'}")

    def make_halls(high: bool):
        ab = ArchBuilder(mats)
        bev = 0.025 if high else 0.0
        z1 = BH + 0.1
        z2 = z1 + H1_H + 1.2

        # Tier 1 & Tier 2 colonnaded timber halls with lattice windows, balconies & corbel eaves!
        for z0, hw, hh, is_upper in [(z1, H1_W, H1_H, False), (z2, H2_W, H2_H, True)]:
            cw = hw - 2.2
            ab.box(cw, cw, hh, loc=(0, 0, z0 + hh * 0.5), mat="plaster", bevel=bev)
            half = hw * 0.5
            for s_ang in (0, math.pi * 0.5, math.pi, -math.pi * 0.5):
                # 5 perimeter lacquer columns along each face
                for f in (-0.48, -0.24, 0.0, 0.24, 0.48):
                    lx = f * hw
                    ly = -half
                    px = lx * math.cos(s_ang) - ly * math.sin(s_ang)
                    py = lx * math.sin(s_ang) + ly * math.cos(s_ang)
                    ab.cylinder(0.24, 0.21, hh, segs=10 if high else 6, loc=(px, py, z0 + hh * 0.5), mat="lacquer")
                    ab.corbel_dougong((px, py, z0 + hh - 0.42), rot_z=s_ang, scale=0.95, mat="lacquer", high=high)
                # Eave beam
                bx = math.sin(s_ang) * half
                by = -math.cos(s_ang) * half
                ab.box(hw + 0.4, 0.38, 0.42, loc=(bx, by, z0 + hh - 0.20), rot=(0, 0, s_ang), mat="timber", bevel=bev)
                # Carved wooden gallery railing around upper tier
                if is_upper:
                    ab.balustrade_run(hw - 0.3, 1.05, loc=(bx, by, z0 + 0.15), rot_z=s_ang, mat="lacquer", high=high)
                # Recessed warm lattice windows / shutter doors on core wall
                wx = math.sin(s_ang) * (cw * 0.5 + 0.05)
                wy = -math.cos(s_ang) * (cw * 0.5 + 0.05)
                ab.lattice_window(cw * 0.30, hh * 0.48, loc=(wx, wy, z0 + hh * 0.52), rot_z=s_ang, mat_frame="shutter", mat_paper="window_warm", high=high)
                for off_s in (-cw * 0.30, cw * 0.30):
                    ox = off_s * math.cos(s_ang) + wx
                    oy = off_s * math.sin(s_ang) + wy
                    ab.lattice_window(cw * 0.22, hh * 0.44, loc=(ox, oy, z0 + hh * 0.52), rot_z=s_ang, mat_frame="shutter", mat_paper="window_dark", high=high)
        return ab.to_object(f"gt_halls_{'H' if high else 'L'}")

    def make_roof(idx, width, ridge_h, z_base, lift, high: bool):
        ab = ArchBuilder(mats)
        ab.curved_roof(
            width=width, depth=width, ridge_h=ridge_h, z_base=z_base,
            style="hip", corner_lift=lift, curve_power=1.68,
            nx=8, ny=8, thick=0.26,
            high=high, tile_pitch=0.40, gable_walls=False,
        )
        return ab.to_object(f"gt_roof{idx}_{'H' if high else 'L'}")

    z1_top = BH + 0.1 + H1_H
    z2_top = z1_top + 1.2 + H2_H

    low_mesh = bake_groups_to_single_mesh(
        asset_name="gate_tower",
        groups=[
            ("bastion", make_bastion(True), make_bastion(False)),
            ("halls", make_halls(True), make_halls(False)),
            ("roof1", make_roof(1, 21.8, 2.8, z1_top - 0.3, 1.45, True), make_roof(1, 21.8, 2.8, z1_top - 0.3, 1.45, False)),
            ("roof2", make_roof(2, 17.8, 5.2, z2_top - 0.2, 1.65, True), make_roof(2, 17.8, 5.2, z2_top - 0.2, 1.65, False)),
        ],
        tex_size=tex_size, ao_samples=ao_samples,
        cage_extrusion=0.28, max_ray_distance=0.65, bake_emissive=True, normal_strength=1.20,
    )
    export_city_glb([low_mesh], "gate_tower", preview=preview)


def main():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    p = argparse.ArgumentParser(description="Build Batch 3 Covered Bridge & Gate Tower GLBs.")
    p.add_argument("--only", nargs="*", default=None)
    p.add_argument("--preview", action="store_true")
    p.add_argument("--fast", action="store_true")
    args = p.parse_args(argv)

    ao_s = 12 if args.fast else 20
    builders = {
        "bridge_covered": lambda: build_bridge_covered(tex_size=2048, ao_samples=ao_s, preview=args.preview),
        "gate_tower": lambda: build_gate_tower(tex_size=2048, ao_samples=ao_s, preview=args.preview),
    }
    targets = args.only if args.only else list(builders.keys())
    for name in targets:
        print(f"\n>>> Building Batch 3 City Asset: {name}", flush=True)
        builders[name]()


if __name__ == "__main__":
    main()
