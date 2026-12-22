"""
Generate & Bake High-Fidelity Carved Tang Balustrade Assets for 登月阶 (owner: @stairs).
Outputs in public/assets/stairs/:
  - balustrade_post.glb          (~3,200 tris, 2K PBR: Sumeru plinth, fluted octagonal shaft,
                                  double-ring sculpted 覆莲+仰莲 lotus petals & lotus-bud finial)
  - balustrade_post_broken.glb   (~1,200 tris, 1K PBR: jagged fractured lotus post stump)
  - balustrade_panel.glb         (~3,000 tris, 2K PBR: flat 4.50 m carved landing bay w/ 华板 cloud
                                  relief medallions & lathe-turned 宝瓶 balusters)
  - balustrade_panel_sloped.glb  (~3,200 tris, 2K PBR: sheared 5.083 m flight bay at exact stair slope)

Coordinate contract (glTF Y-up -> Three.js):
  Posts: origin at bottom center (Y=0), height ~2.96 m.
  Panels: centered at X=0, Z in [-bayRun/2, +bayRun/2], bottom sill at Y=0;
          sloped panel rises along Three.js -Z (Blender +Y) by exact tanSlope = 0.6/0.915!

Run:
  /Applications/Blender.app/Contents/MacOS/Blender -b --python tools/blender/assets/stairs/build_balustrades.py
"""
import os
import sys
import math
import bmesh
import bpy
from mathutils import Vector, Matrix, Euler

sys.path.insert(0, os.path.dirname(__file__))
from _common import (
    OUT_DIR,
    reset_scene,
    new_mesh_obj,
    set_smooth,
    apply_all_modifiers,
    add_box_bm,
    add_cylinder_bm,
    add_lathe_bm,
    add_ellipsoid_bm,
    remesh_and_sculpt_detail,
    make_stone_bake_material,
    make_lowpoly_from_high,
    smart_uv_unwrap,
    bake_high_to_low_and_export,
)

TAN_SLOPE = 0.6 / 0.915  # Exact flight slope matching src/zones/stairs/profile.js


def carved_granite_mat(name):
    return make_stone_bake_material(
        name=name,
        base_col=(0.24, 0.255, 0.285),
        edge_col=(0.48, 0.51, 0.56),
        crevice_col=(0.045, 0.055, 0.072),
        moss_col=(0.06, 0.10, 0.08),
        moss_amount=0.26,
        rough_base=0.82,
        rough_edge=0.58,
        grain_scale=18.0,
        bump_strength=0.34,
        ao_dist=0.42,
    )


def build_lotus_post():
    reset_scene(use_gpu=True)
    bm = bmesh.new()

    # 1. Stepped Sumeru Plinth Base (Z = 0.00 .. 0.44)
    add_box_bm(bm, (0.98, 0.98, 0.20), center=(0, 0, 0.10), bevel_width=0.025, bevel_segs=3)
    add_box_bm(bm, (0.86, 0.86, 0.10), center=(0, 0, 0.25), bevel_width=0.02, bevel_segs=2)
    add_box_bm(bm, (0.76, 0.76, 0.12), center=(0, 0, 0.36), bevel_width=0.02, bevel_segs=2)

    # 2. Octagonal Column Shaft with Carved Corner Chamfers & Moulded Collars (Z = 0.42 .. 1.98)
    add_cylinder_bm(bm, 0.36, 0.33, 1.56, segs=8, center=(0, 0, 1.20), rot=(0, 0, math.pi / 8))
    # Decorative recessed relief trim bands on all 4 cardinal faces
    for a_deg in (0, 90, 180, 270):
        a = math.radians(a_deg)
        cx, cy = math.cos(a) * 0.32, math.sin(a) * 0.32
        add_box_bm(bm, (0.06, 0.22, 1.18), center=(cx, cy, 1.20), rot=(0, 0, a), bevel_width=0.012, bevel_segs=2)
    # Lower & upper carved shaft necking rings
    add_lathe_bm(bm, [(0.34, 0.42), (0.40, 0.47), (0.37, 0.53), (0.34, 0.56)], segs=16)
    add_lathe_bm(bm, [(0.32, 1.88), (0.38, 1.93), (0.41, 1.98), (0.36, 2.02)], segs=16)

    # 3. Carved Square Abacus Cap (Z = 2.00 .. 2.12)
    add_box_bm(bm, (0.84, 0.84, 0.12), center=(0, 0, 2.06), bevel_width=0.02, bevel_segs=2)

    # 4. Sculpted Double-Lotus Core & Bud Finial (覆莲 + 仰莲 + 莲蕾宝珠, Z = 2.12 .. 2.98)
    lotus_core = [
        (0.01, 2.10), (0.36, 2.13), (0.40, 2.20), (0.26, 2.29),
        (0.38, 2.40), (0.34, 2.50), (0.24, 2.58), (0.29, 2.69),
        (0.22, 2.80), (0.11, 2.90), (0.01, 2.98),
    ]
    add_lathe_bm(bm, lotus_core, segs=24)

    # Individually sculpted lower inverted lotus petals (覆莲, 8 petals)
    for k in range(8):
        a = (k / 8.0) * math.tau
        px, py = math.cos(a) * 0.36, math.sin(a) * 0.36
        add_ellipsoid_bm(bm, (0.08, 0.14, 0.14), center=(px, py, 2.19), rot=(0, 0.35, a), segs=10, rings=8)

    # Individually sculpted upper blooming lotus petals (仰莲, 2 staggered rings of 8 petals!)
    for ring_idx, (r_rad, z_pos, tilt, ph) in enumerate([(0.39, 2.40, -0.32, 0.0), (0.31, 2.52, -0.22, math.pi / 8)]):
        for k in range(8):
            a = (k / 8.0) * math.tau + ph
            px, py = math.cos(a) * r_rad, math.sin(a) * r_rad
            add_ellipsoid_bm(bm, (0.075, 0.13, 0.17), center=(px, py, z_pos), rot=(0, tilt, a), segs=10, rings=8)

    # Fluted bud ribs climbing the lotus finial
    for k in range(6):
        a = (k / 6.0) * math.tau
        px, py = math.cos(a) * 0.22, math.sin(a) * 0.22
        add_ellipsoid_bm(bm, (0.055, 0.065, 0.18), center=(px, py, 2.72), rot=(0, -0.28, a), segs=8, rings=6)

    high = new_mesh_obj("BalustradePost_High", bm)
    remesh_and_sculpt_detail(
        high, voxel_size=0.018, smooth_factor=0.45, smooth_repeat=2,
        chip_scale=0.22, chip_strength=0.014, pit_scale=0.08, pit_strength=0.006,
    )
    high.data.materials.append(carved_granite_mat("Mat_LotusPost_High"))

    low = make_lowpoly_from_high(high, target_tris=3200, name="balustrade_post")
    smart_uv_unwrap(low, angle_limit=60.0, island_margin=0.012)
    bake_high_to_low_and_export(
        high, low, os.path.join(OUT_DIR, "balustrade_post.glb"),
        tex_size=1024, cage_extrusion=0.05, max_ray_dist=0.16, ao_samples=12,
    )


def build_broken_post():
    reset_scene(use_gpu=True)
    bm = bmesh.new()
    add_box_bm(bm, (0.98, 0.98, 0.20), center=(0, 0, 0.10), bevel_width=0.025, bevel_segs=3)
    add_box_bm(bm, (0.86, 0.86, 0.10), center=(0, 0, 0.25), bevel_width=0.02, bevel_segs=2)
    add_box_bm(bm, (0.76, 0.76, 0.12), center=(0, 0, 0.36), bevel_width=0.02, bevel_segs=2)
    add_cylinder_bm(bm, 0.36, 0.35, 0.72, segs=8, center=(0, 0, 0.76), rot=(0, 0, math.pi / 8))
    add_lathe_bm(bm, [(0.34, 0.42), (0.40, 0.47), (0.37, 0.53), (0.34, 0.56)], segs=16)

    high = new_mesh_obj("BalustradeBroken_High", bm)
    remesh_and_sculpt_detail(
        high, voxel_size=0.018, smooth_factor=0.35, smooth_repeat=1,
        chip_scale=0.20, chip_strength=0.020, pit_scale=0.08, pit_strength=0.008,
    )
    # Jagged diagonal stone break across the top of the sheared shaft
    for v in high.data.vertices:
        if v.co.z > 0.72:
            plane_z = 0.88 + v.co.x * 0.42 + v.co.y * 0.35 + math.sin(v.co.x * 16.0) * 0.055 + math.cos(v.co.y * 19.0) * 0.045
            if v.co.z > plane_z:
                v.co.z = plane_z
    high.data.update()
    set_smooth(high, True)
    high.data.materials.append(carved_granite_mat("Mat_BrokenPost_High"))

    low = make_lowpoly_from_high(high, target_tris=1150, name="balustrade_post_broken")
    smart_uv_unwrap(low, angle_limit=60.0, island_margin=0.015)
    bake_high_to_low_and_export(
        high, low, os.path.join(OUT_DIR, "balustrade_post_broken.glb"),
        tex_size=1024, cage_extrusion=0.05, max_ray_dist=0.16, ao_samples=16,
    )


def build_balustrade_panel(bay_run, tan_slope, out_name):
    """Build a carved Chinese stone balustrade panel (地栿 + 华板 cloud relief + 宝瓶 balusters + 寻杖)."""
    reset_scene(use_gpu=True)
    bm = bmesh.new()
    span = bay_run - 0.62  # Clears adjacent lotus post shafts

    # Blender Y runs along stair Z (Blender +Y = Three.js -Z uphill!)
    # 1. Moulded Base Sill Beam (地栿)
    add_box_bm(bm, (0.58, span, 0.24), center=(0, 0, 0.14), bevel_width=0.025, bevel_segs=3)
    add_box_bm(bm, (0.46, span, 0.12), center=(0, 0, 0.31), bevel_width=0.018, bevel_segs=2)

    # 2. Recessed Carved Waist Panel (华板) framed into 3 decorative Tang cartouche bays!
    add_box_bm(bm, (0.22, span, 0.76), center=(0, 0, 0.74), bevel_width=0.015, bevel_segs=2)
    # Lower & upper waist border rails (下枋 / 腰枋)
    add_box_bm(bm, (0.38, span, 0.13), center=(0, 0, 0.39), bevel_width=0.02, bevel_segs=2)
    add_box_bm(bm, (0.40, span, 0.15), center=(0, 0, 1.14), bevel_width=0.02, bevel_segs=2)

    # 3 carved relief cartouche frames + raised cloud-ruyi bosses on BOTH sides (±X)
    n_panels = 3
    sub_w = (span - 0.24) / n_panels
    for k in range(n_panels):
        py = -span * 0.5 + 0.12 + (k + 0.5) * sub_w
        # Vertical mullion divider stile
        if k > 0:
            add_box_bm(bm, (0.34, 0.14, 0.74), center=(0, py - sub_w * 0.5, 0.76), bevel_width=0.015, bevel_segs=2)
        # Sculpted double-sided cloud-scroll / ruyi medallion relief inside each bay
        for sx in (-1, 1):
            bx = sx * 0.13
            # Outer framed border trim
            add_box_bm(bm, (0.06, sub_w * 0.78, 0.07), center=(bx, py, 0.99), bevel_width=0.01, bevel_segs=2)
            add_box_bm(bm, (0.06, sub_w * 0.78, 0.07), center=(bx, py, 0.53), bevel_width=0.01, bevel_segs=2)
            # Central carved lotus/ruyi boss + flanking scrolling cloud lobes
            add_ellipsoid_bm(bm, (0.055, 0.18, 0.14), center=(bx + sx * 0.015, py, 0.76), segs=10, rings=8)
            for sy in (-1, 1):
                add_ellipsoid_bm(bm, (0.045, 0.15, 0.10), center=(bx + sx * 0.01, py + sy * sub_w * 0.24, 0.76), segs=8, rings=6)

    # 3. Pierced Upper Gallery with Sculpted 宝瓶 (Vase-Profile) Balusters (Z = 1.20 .. 1.66)
    n_bal = 5
    vase_prof = [
        (0.01, 1.18), (0.12, 1.20), (0.09, 1.26), (0.135, 1.36),
        (0.145, 1.44), (0.085, 1.54), (0.115, 1.61), (0.12, 1.66), (0.01, 1.68),
    ]
    for b in range(n_bal):
        by = -span * 0.42 + (span * 0.84 * b) / (n_bal - 1)
        add_lathe_bm(bm, vase_prof, segs=12, center=(0, by, 0))

    # 4. Moulded Rounded Top Handrail (寻杖, Z = 1.66 .. 1.96)
    add_box_bm(bm, (0.50, span + 0.12, 0.18), center=(0, 0, 1.73), bevel_width=0.03, bevel_segs=3)
    # Rounded ridge top rail
    add_cylinder_bm(bm, 0.17, 0.17, span + 0.12, segs=12, center=(0, 0, 1.85), rot=(math.pi * 0.5, 0, 0))

    # Shear vertically along Blender +Y (= Three.js -Z uphill!) so balusters stay plumb vertical!
    if abs(tan_slope) > 1e-5:
        for v in bm.verts:
            v.co.z += v.co.y * tan_slope

    high = new_mesh_obj(f"{out_name}_High", bm)
    remesh_and_sculpt_detail(
        high, voxel_size=0.024, smooth_factor=0.4, smooth_repeat=1,
        chip_scale=0.30, chip_strength=0.014, pit_scale=0.10, pit_strength=0.006,
    )
    high.data.materials.append(carved_granite_mat(f"Mat_{out_name}_High"))

    target = 3200 if abs(tan_slope) > 1e-5 else 2900
    low = make_lowpoly_from_high(high, target_tris=target, name=out_name)
    smart_uv_unwrap(low, angle_limit=60.0, island_margin=0.012)
    bake_high_to_low_and_export(
        high, low, os.path.join(OUT_DIR, f"{out_name}.glb"),
        tex_size=1024, cage_extrusion=0.06, max_ray_dist=0.18, ao_samples=12,
    )


if __name__ == "__main__":
    build_lotus_post()
    build_broken_post()
    build_balustrade_panel(4.5, 0.0, "balustrade_panel")
    build_balustrade_panel(91.5 / 18.0, TAN_SLOPE, "balustrade_panel_sloped")
    print("[DONE] All balustrade GLBs baked!")
