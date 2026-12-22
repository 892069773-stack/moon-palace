"""
Generate & Bake Monumental 1-Minute Bronze & Granite Clock Assets (月漏 · 一刻漏, owner: @stairs).
Outputs in public/assets/stairs/:
  - clock_base.glb   (~3,600 tris, 2K PBR weathered carved granite: octagonal lotus pedestal,
                      stepped Sumeru collar, recessed dial basin w/ 12 cardinal relief bosses)
  - clock_frame.glb  (~8,500 tris, 2K PBR patinated ancient cast bronze w/ per-pixel Metallic
                      verdigris recesses & burnished edges: 4 curved dragon-scroll bronze pillars,
                      calibrated 60-tick celestial dial ring w/ 12 shichen bosses, ornate 8-sided
                      upturned bronze lotus canopy & flaming pearl finial)
  - clock_gimbal.glb (~3,200 tris, 1K PBR patinated cast bronze: pivoting hourglass cradle caps,
                      fluted bronze rods & sculpted waist dragon-clasp collar; castShadow=false)

Coordinate contract (glTF Y-up -> Three.js):
  - clock_base & clock_frame: origin at ground center (Y=0); dial ring & gimbal axle at Y=4.45 m,
    dial radius R=2.62 m (matching src/zones/stairs/clock.js exact animation!).
  - clock_gimbal: centered at (0, 0, 0), mounted inside rotating gimbal group at Y=4.45 m,
    caps at Y=±2.38 m.

Run:
  /Applications/Blender.app/Contents/MacOS/Blender -b --python tools/blender/assets/stairs/build_clock.py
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
    add_box_bm,
    add_cylinder_bm,
    add_lathe_bm,
    add_limb_bm,
    add_ellipsoid_bm,
    remesh_and_sculpt_detail,
    make_stone_bake_material,
    make_bronze_patina_material,
    make_lowpoly_from_high,
    smart_uv_unwrap,
    bake_high_to_low_and_export,
)

PIVOT_Z = 4.45
DIAL_R = 2.62


def add_torus_bm(bm, major_r, minor_r, maj_segs=32, min_segs=10, center=(0, 0, 0), rot=(0, 0, 0)):
    """Add a clean torus ring into bm."""
    tmp = bmesh.new()
    rings = []
    for i in range(maj_segs):
        phi = (i / maj_segs) * math.tau
        cp, sp = math.cos(phi), math.sin(phi)
        ring = []
        for j in range(min_segs):
            th = (j / min_segs) * math.tau
            r = major_r + minor_r * math.cos(th)
            x = r * cp
            y = r * sp
            z = minor_r * math.sin(th)
            ring.append(tmp.verts.new((x, y, z)))
        rings.append(ring)
    for i in range(maj_segs):
        ni = (i + 1) % maj_segs
        for j in range(min_segs):
            nj = (j + 1) % min_segs
            try:
                tmp.faces.new((rings[i][j], rings[ni][j], rings[ni][nj], rings[i][nj]))
            except ValueError:
                pass
    bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)
    rot_m = Euler(rot, "XYZ").to_matrix().to_4x4()
    mat = Matrix.Translation(Vector(center)) @ rot_m
    bmesh.ops.transform(tmp, matrix=mat, verts=tmp.verts)
    vert_map = {v.index: bm.verts.new(v.co) for v in tmp.verts}
    for f in tmp.faces:
        try:
            bm.faces.new([vert_map[v.index] for v in f.verts])
        except ValueError:
            pass
    tmp.free()


def build_clock_base():
    """Carved octagonal lotus granite pedestal & calibrated catch basin (Z = 0 .. 1.28 m)."""
    reset_scene(use_gpu=True)
    bm = bmesh.new()

    # Stepped octagonal granite plinth tiers
    add_cylinder_bm(bm, 3.22, 3.00, 0.44, segs=8, center=(0, 0, 0.22), rot=(0, 0, math.pi / 8))
    add_cylinder_bm(bm, 2.72, 2.52, 0.48, segs=8, center=(0, 0, 0.68), rot=(0, 0, math.pi / 8))
    add_cylinder_bm(bm, 2.28, 2.38, 0.22, segs=16, center=(0, 0, 1.02))

    # Ring of 16 carved lotus petals (仰莲瓣) wrapping the octagonal waist!
    for k in range(16):
        a = (k / 16.0) * math.tau
        px, py = math.cos(a) * 2.54, math.sin(a) * 2.54
        add_ellipsoid_bm(bm, (0.24, 0.36, 0.28), center=(px, py, 0.76), rot=(0, -0.32, a), segs=8, rings=6)

    # Raised sculpted dial basin rim + 12 engraved cardinal stone bosses
    add_torus_bm(bm, 2.18, 0.22, maj_segs=32, min_segs=10, center=(0, 0, 1.15))
    add_cylinder_bm(bm, 2.12, 2.12, 0.18, segs=24, center=(0, 0, 1.02))
    for k in range(12):
        a = (k / 12.0) * math.tau
        add_ellipsoid_bm(bm, (0.14, 0.14, 0.11), center=(math.cos(a) * 2.18, math.sin(a) * 2.18, 1.33), segs=8, rings=6)

    # 4 corner stone socket pads anchoring the 4 bronze legs
    for i in range(4):
        a = (i / 4.0) * math.tau + math.pi * 0.25
        add_box_bm(bm, (0.64, 0.64, 0.26), center=(math.cos(a) * 1.96, math.sin(a) * 1.96, 1.18), rot=(0, 0, a), bevel_width=0.04, bevel_segs=2)

    high = new_mesh_obj("ClockBase_High", bm)
    remesh_and_sculpt_detail(
        high, voxel_size=0.036, smooth_factor=0.38, smooth_repeat=1,
        chip_scale=0.42, chip_strength=0.022, pit_scale=0.14, pit_strength=0.008,
    )
    high.data.materials.append(make_stone_bake_material(
        name="Mat_ClockBase_High",
        base_col=(0.24, 0.255, 0.285),
        edge_col=(0.48, 0.51, 0.56),
        crevice_col=(0.04, 0.05, 0.068),
        moss_col=(0.055, 0.095, 0.075),
        moss_amount=0.30,
        rough_base=0.82,
        rough_edge=0.56,
        grain_scale=14.0,
        bump_strength=0.34,
        ao_dist=0.52,
    ))

    low = make_lowpoly_from_high(high, target_tris=3600, name="clock_base")
    smart_uv_unwrap(low, angle_limit=58.0, island_margin=0.010)
    bake_high_to_low_and_export(
        high, low, os.path.join(OUT_DIR, "clock_base.glb"),
        tex_size=1024, cage_extrusion=0.07, max_ray_dist=0.20, ao_samples=12,
    )


def build_clock_frame():
    """Ornate cast-bronze 4-pillar frame, 60-tick celestial dial ring & upturned lotus canopy."""
    reset_scene(use_gpu=True)
    bm = bmesh.new()

    # ---- 1. Four Curved Cast-Bronze Dragon-Scroll Pillars (Z = 1.15 .. 7.55) ----
    for i in range(4):
        a = (i / 4.0) * math.tau + math.pi * 0.25
        ca, sa = math.cos(a), math.sin(a)
        pts = [
            Vector((ca * 1.96, sa * 1.96, 1.16)),
            Vector((ca * 2.26, sa * 2.26, 2.25)),
            Vector((ca * 2.40, sa * 2.40, 3.45)),
            Vector((ca * 2.40, sa * 2.40, 5.45)),
            Vector((ca * 2.22, sa * 2.22, 6.65)),
            Vector((ca * 1.88, sa * 1.88, 7.55)),
        ]
        for k in range(len(pts) - 1):
            r0 = 0.21 if k == 0 else 0.155
            r1 = 0.145 if k == len(pts) - 2 else 0.155
            add_limb_bm(bm, pts[k], pts[k + 1], r0, r1, segs=12)

        # Cast bronze lotus collar rings & claw-foot base on each pillar
        add_lathe_bm(bm, [(0.28, 1.15), (0.32, 1.28), (0.24, 1.44), (0.19, 1.54)], segs=14, center=(ca * 1.96, sa * 1.96, 0))
        for z_col, r_rad in [(2.95, 2.36), (4.45, 2.40), (5.95, 2.34), (7.38, 1.94)]:
            add_torus_bm(bm, 0.21, 0.06, maj_segs=16, min_segs=8, center=(ca * r_rad, sa * r_rad, z_col))

        # Sculpted bronze dragon-scroll knee brackets flaring at top & bottom of pillar
        add_ellipsoid_bm(bm, (0.24, 0.24, 0.36), center=(ca * 2.22, sa * 2.22, 1.65), segs=10, rings=7)
        add_ellipsoid_bm(bm, (0.22, 0.22, 0.32), center=(ca * 2.12, sa * 2.12, 7.18), segs=10, rings=7)

    # Lower & upper horizontal cast-bronze tie rings bracing all 4 pillars
    add_torus_bm(bm, 2.38, 0.085, maj_segs=36, min_segs=8, center=(0, 0, 2.95))
    add_torus_bm(bm, 2.34, 0.085, maj_segs=36, min_segs=8, center=(0, 0, 5.95))

    # ---- 2. Horizontal Pivot Axle Hubs at Z = PIVOT_Z (4.45 m) ----
    for s in (-1, 1):
        add_limb_bm(bm, (s * 2.42, 0, PIVOT_Z), (s * 1.62, 0, PIVOT_Z), 0.15, 0.13, segs=12)
        add_torus_bm(bm, 0.24, 0.08, maj_segs=16, min_segs=8, center=(s * 2.34, 0, PIVOT_Z), rot=(0, math.pi * 0.5, 0))
        add_ellipsoid_bm(bm, (0.18, 0.28, 0.28), center=(s * 2.52, 0, PIVOT_Z), segs=10, rings=7)

    # ---- 3. Vertical South-Facing Calibrated 60-Second Celestial Bronze Dial Ring ----
    # Note: In Blender Z-up, vertical XZ plane (rot X = pi/2) maps directly to Three.js XY plane!
    add_torus_bm(bm, DIAL_R, 0.12, maj_segs=64, min_segs=10, center=(0, 0, PIVOT_Z), rot=(math.pi * 0.5, 0, 0))
    add_torus_bm(bm, DIAL_R + 0.19, 0.055, maj_segs=64, min_segs=8, center=(0, 0, PIVOT_Z), rot=(math.pi * 0.5, 0, 0))

    # 60 calibrated ticks: 12 ornate Shichen (5-sec) ruyi/diamond bosses + 48 crisp second notches!
    for sec in range(60):
        a = (sec / 60.0) * math.tau
        sx = math.sin(a)
        sz = math.cos(a)
        is_major = (sec % 5 == 0)
        if is_major:
            r_mid = DIAL_R + 0.24
            add_box_bm(
                bm, (0.11, 0.16, 0.42),
                center=(sx * r_mid, 0, PIVOT_Z + sz * r_mid),
                rot=(0, a, 0), bevel_width=0.025, bevel_segs=2,
            )
            # Decorative spherical bronze boss crowning each 5-second marker
            r_tip = DIAL_R + 0.48
            add_ellipsoid_bm(bm, (0.11, 0.11, 0.11), center=(sx * r_tip, 0, PIVOT_Z + sz * r_tip), segs=8, rings=6)
        else:
            r_mid = DIAL_R + 0.14
            add_box_bm(
                bm, (0.055, 0.12, 0.20),
                center=(sx * r_mid, 0, PIVOT_Z + sz * r_mid),
                rot=(0, a, 0), bevel_width=0.01, bevel_segs=1,
            )

    # ---- 4. Ornate 8-Sided Upturned Tang Bronze Lotus Canopy (Z = 7.55 .. 9.05) ----
    add_torus_bm(bm, 1.92, 0.15, maj_segs=32, min_segs=10, center=(0, 0, 7.55))
    # Sweeping concave octagonal bronze roof skirt with upturned corner eaves
    canopy_prof = [
        (2.38, 7.66), (2.22, 7.56), (1.82, 7.72), (1.30, 7.98),
        (0.75, 8.28), (0.32, 8.54), (0.04, 8.66),
    ]
    add_lathe_bm(bm, canopy_prof, segs=8, rot=(0, 0, math.pi / 8))
    # 8 sweeping corner ridge ribs + upturned eave dragon-hooks + hanging corner bronze wind-bells!
    for k in range(8):
        a = (k / 8.0) * math.tau + math.pi / 8
        ca, sa = math.cos(a), math.sin(a)
        add_limb_bm(bm, (ca * 0.24, sa * 0.24, 8.60), (ca * 1.48, sa * 1.48, 7.90), 0.08, 0.10, segs=8)
        add_limb_bm(bm, (ca * 1.48, sa * 1.48, 7.90), (ca * 2.46, sa * 2.46, 7.76), 0.10, 0.075, segs=8)
        # Tiny upturned eave horn + hanging bronze bell under each corner
        add_limb_bm(bm, (ca * 2.38, sa * 2.38, 7.72), (ca * 2.58, sa * 2.58, 7.94), 0.07, 0.03, segs=6)
        add_cylinder_bm(bm, 0.10, 0.06, 0.22, segs=8, center=(ca * 2.28, sa * 2.28, 7.46))

    # Sculpted flaming lotus-bud pearl finial (宝顶, Z = 8.55 .. 9.35)
    finial_prof = [
        (0.01, 8.52), (0.46, 8.58), (0.34, 8.68), (0.42, 8.80),
        (0.24, 8.94), (0.30, 9.08), (0.16, 9.24), (0.01, 9.40),
    ]
    add_lathe_bm(bm, finial_prof, segs=16)

    high = new_mesh_obj("ClockFrame_High", bm)
    remesh_and_sculpt_detail(
        high, voxel_size=0.036, smooth_factor=0.35, smooth_repeat=1,
        chip_scale=0.32, chip_strength=0.010, pit_scale=0.10, pit_strength=0.005,
    )
    high.data.materials.append(make_bronze_patina_material("Mat_ClockFrame_High"))

    low = make_lowpoly_from_high(high, target_tris=8500, name="clock_frame")
    smart_uv_unwrap(low, angle_limit=58.0, island_margin=0.008)
    bake_high_to_low_and_export(
        high, low, os.path.join(OUT_DIR, "clock_frame.glb"),
        tex_size=2048, cage_extrusion=0.06, max_ray_dist=0.18, ao_samples=18,
    )


def build_clock_gimbal():
    """Ornate pivoting cast-bronze hourglass cradle rings, fluted rods & waist dragon-clasp."""
    reset_scene(use_gpu=True)
    bm = bmesh.new()

    # Ornate stepped octagonal lotus caps at Z = +2.38 and Z = -2.38
    for sz in (-1, 1):
        add_cylinder_bm(bm, 1.58, 1.54, 0.22, segs=16, center=(0, 0, sz * 2.38))
        add_torus_bm(bm, 1.56, 0.08, maj_segs=28, min_segs=8, center=(0, 0, sz * 2.28))
        # Ring of 12 decorative bronze stud bosses around cap rim
        for k in range(12):
            a = (k / 12.0) * math.tau
            add_ellipsoid_bm(bm, (0.09, 0.09, 0.09), center=(math.cos(a) * 1.58, math.sin(a) * 1.58, sz * 2.40), segs=6, rings=5)

    # 4 fluted bronze tension columns with decorative spiral collars
    for i in range(4):
        a = (i / 4.0) * math.tau
        px, py = math.cos(a) * 1.48, math.sin(a) * 1.48
        add_limb_bm(bm, (px, py, -2.36), (px, py, 2.36), 0.072, 0.072, segs=10)
        for cz in (-1.5, 0.0, 1.5):
            add_torus_bm(bm, 0.11, 0.04, maj_segs=12, min_segs=6, center=(px, py, cz))

    # Sculpted double-ring waist dragon-clasp collar (Z = 0) + pivot axle sockets along ±X
    add_torus_bm(bm, 0.36, 0.09, maj_segs=24, min_segs=8, center=(0, 0, 0))
    for sz in (-1, 1):
        add_torus_bm(bm, 0.42, 0.055, maj_segs=24, min_segs=8, center=(0, 0, sz * 0.14))
    for sx in (-1, 1):
        add_limb_bm(bm, (sx * 0.38, 0, 0), (sx * 1.62, 0, 0), 0.09, 0.11, segs=10)
        add_torus_bm(bm, 0.16, 0.05, maj_segs=12, min_segs=6, center=(sx * 1.50, 0, 0), rot=(0, math.pi * 0.5, 0))

    high = new_mesh_obj("ClockGimbal_High", bm)
    remesh_and_sculpt_detail(
        high, voxel_size=0.028, smooth_factor=0.35, smooth_repeat=1,
        chip_scale=0.28, chip_strength=0.008, pit_scale=0.08, pit_strength=0.004,
    )
    high.data.materials.append(make_bronze_patina_material("Mat_ClockGimbal_High"))

    low = make_lowpoly_from_high(high, target_tris=3200, name="clock_gimbal")
    smart_uv_unwrap(low, angle_limit=58.0, island_margin=0.010)
    bake_high_to_low_and_export(
        high, low, os.path.join(OUT_DIR, "clock_gimbal.glb"),
        tex_size=1024, cage_extrusion=0.05, max_ray_dist=0.14, ao_samples=16,
    )


if __name__ == "__main__":
    only = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else ["base", "frame", "gimbal"]
    if "base" in only:
        build_clock_base()
    if "frame" in only:
        build_clock_frame()
    if "gimbal" in only:
        build_clock_gimbal()
    print("[DONE] Clock GLBs baked:", only)
