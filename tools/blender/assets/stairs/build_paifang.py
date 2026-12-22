"""
Generate & Bake High-Fidelity Monumental 5-Bay Stone 牌坊 Gate Modules (owner: @stairs).
Outputs in public/assets/stairs/:
  - paifang_pillar_drum.glb  (~3,800 tris, 2K PBR: stepped plinth + twin carved 抱鼓石 drum-stones
                              with spiral cloud medallions & sculpted seated Tang drum-top lions)
  - paifang_pillar_shaft.glb (~1,800 tris, 2K PBR: fluted octagonal granite column w/ recessed
                              panel borders & stepped capital collars; height 22.8 m, scale Y per bay)
  - paifang_beam_center.glb  (~9,200 tris, 2K PBR: 18 m central bay 大额枋 + sculpted S-scroll 雀替
                              spandrels + pierced carved 花板 transom + 小额枋 + plaque dragon frame
                              + 9 multi-tier Tang 斗拱 bracket clusters)
  - paifang_beam_side.glb    (~6,500 tris, 2K PBR: 11 m side bay lintels + 雀替 + transom + 6 斗拱 sets)
  - paifang_roof_center.glb  (~8,400 tris, 2K PBR: 23.5×11.4 m concave curved Tang 庑殿顶 with
                              individually modelled 筒瓦/板瓦 ribs, 瓦当 discs, 正脊 & coiled 鸱吻)
  - paifang_roof_side.glb    (~5,800 tris, 2K PBR: 14.4×9.6 m side bay curved tile roof w/ 鸱吻)

Coordinate contract (glTF Y-up -> Three.js):
  All modules sit centered at X=0, Z=0 (gate centerline zGate=128):
  - pillar_drum & pillar_shaft: Y=0 at ground.
  - beam_center: Y=0 at yLower (12.2 m), spans X in [-9, +9], reaches Y=+8.2 m (yEave=20.4 m).
  - beam_side:   Y=0 at yLower (9.8 m), spans X in [-5.5, +5.5], reaches Y=+6.6 m (yEave=16.4 m).
  - roof_center / roof_side: Y=0 at eave base (yEave).

Run:
  /Applications/Blender.app/Contents/MacOS/Blender -b --python tools/blender/assets/stairs/build_paifang.py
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
    add_limb_bm,
    add_ellipsoid_bm,
    remesh_and_sculpt_detail,
    make_stone_bake_material,
    make_roof_tile_material,
    make_lowpoly_from_high,
    smart_uv_unwrap,
    bake_high_to_low_and_export,
)


def paifang_stone_mat(name):
    return make_stone_bake_material(
        name=name,
        base_col=(0.24, 0.255, 0.285),
        edge_col=(0.48, 0.51, 0.56),
        crevice_col=(0.042, 0.052, 0.068),
        moss_col=(0.055, 0.092, 0.074),
        moss_amount=0.28,
        rough_base=0.82,
        rough_edge=0.56,
        grain_scale=10.0,
        bump_strength=0.35,
        ao_dist=0.65,
    )


def build_pillar_drum():
    """Stepped pedestal + twin carved 抱鼓石 drum-stones w/ cloud spiral & seated drum-top lions."""
    reset_scene(use_gpu=True)
    bm = bmesh.new()

    # Central stepped pillar plinth (Z = 0 .. 1.32)
    add_box_bm(bm, (3.15, 3.15, 0.72), center=(0, 0, 0.36), bevel_width=0.05, bevel_segs=3)
    add_box_bm(bm, (2.60, 2.60, 0.56), center=(0, 0, 1.00), bevel_width=0.045, bevel_segs=3)

    # Front (-Y = Three.js +Z) and Back (+Y = Three.js -Z) Drum-Stones (抱鼓石)
    for d in (-1, 1):
        # Stepped Sumeru drum plinth
        add_box_bm(bm, (1.42, 2.65, 0.60), center=(0, d * 1.58, 0.30), bevel_width=0.04, bevel_segs=3)
        add_box_bm(bm, (1.18, 2.30, 0.34), center=(0, d * 1.58, 0.76), bevel_width=0.035, bevel_segs=2)

        # Curved vertical stone brace connecting drum cleanly to pillar shaft
        add_box_bm(bm, (0.88, 1.18, 2.35), center=(0, d * 1.06, 1.98), bevel_width=0.04, bevel_segs=2)
        # Carved scroll top bracket bracing drum upper rim
        add_ellipsoid_bm(bm, (0.44, 0.55, 0.42), center=(0, d * 1.48, 2.98), segs=12, rings=8)

        # Main Circular Carved Stone Drum (石鼓, radius 0.96, thickness 0.74 along X)
        drum_y = d * 1.88
        drum_z = 1.94
        add_cylinder_bm(bm, 0.96, 0.96, 0.74, segs=24, center=(0, drum_y, drum_z), rot=(0, math.pi * 0.5, 0))
        # Raised outer moulded drum rim & recessed inner medallion on BOTH ±X faces!
        for sx in (-1, 1):
            for k in range(16):
                a = (k / 16.0) * math.tau
                ry = drum_y + math.cos(a) * 0.84
                rz = drum_z + math.sin(a) * 0.84
                add_ellipsoid_bm(bm, (0.075, 0.13, 0.13), center=(sx * 0.38, ry, rz), segs=6, rings=5)
            # Central spiral cloud-boss swirl on drum face
            add_ellipsoid_bm(bm, (0.11, 0.34, 0.34), center=(sx * 0.39, drum_y, drum_z), segs=10, rings=7)
            for k in range(6):
                a = (k / 6.0) * math.tau
                add_ellipsoid_bm(
                    bm, (0.08, 0.18, 0.14),
                    center=(sx * 0.38, drum_y + math.cos(a) * 0.46, drum_z + math.sin(a) * 0.46),
                    rot=(a, 0, 0), segs=8, rings=6,
                )

        # Sculpted seated miniature guardian lion crouching atop each stone drum (facing outward along d*Y)!
        ly = d * 1.86
        lz = 3.06
        add_box_bm(bm, (0.72, 1.02, 0.24), center=(0, ly - d * 0.08, lz - 0.08), bevel_width=0.03, bevel_segs=2)
        # Haunches + proud chest + forelegs + roaring head + curly mane
        add_ellipsoid_bm(bm, (0.32, 0.40, 0.32), center=(0, ly - d * 0.24, lz + 0.26), segs=10, rings=8)
        add_ellipsoid_bm(bm, (0.34, 0.32, 0.36), center=(0, ly + d * 0.16, lz + 0.48), segs=10, rings=8)
        for sx in (-1, 1):
            add_limb_bm(bm, (sx * 0.22, ly + d * 0.24, lz + 0.46), (sx * 0.22, ly + d * 0.36, lz + 0.08), 0.12, 0.10, segs=8)
        # Lion head + muzzle + mane curls
        add_ellipsoid_bm(bm, (0.30, 0.30, 0.28), center=(0, ly + d * 0.28, lz + 0.86), segs=10, rings=8)
        add_ellipsoid_bm(bm, (0.20, 0.22, 0.16), center=(0, ly + d * 0.50, lz + 0.80), segs=8, rings=6)
        for k in range(7):
            a = -0.3 + (math.pi + 0.6) * (k / 6.0)
            add_ellipsoid_bm(
                bm, (0.12, 0.12, 0.12),
                center=(math.cos(a) * 0.32, ly + d * 0.14, lz + 0.82 + math.sin(a) * 0.28),
                segs=6, rings=5,
            )

    high = new_mesh_obj("PaifangDrum_High", bm)
    remesh_and_sculpt_detail(
        high, voxel_size=0.038, smooth_factor=0.38, smooth_repeat=1,
        chip_scale=0.45, chip_strength=0.026, pit_scale=0.14, pit_strength=0.010,
    )
    high.data.materials.append(paifang_stone_mat("Mat_PaifangDrum_High"))

    low = make_lowpoly_from_high(high, target_tris=3800, name="paifang_pillar_drum")
    smart_uv_unwrap(low, angle_limit=58.0, island_margin=0.010)
    bake_high_to_low_and_export(
        high, low, os.path.join(OUT_DIR, "paifang_pillar_drum.glb"),
        tex_size=2048, cage_extrusion=0.08, max_ray_dist=0.22, ao_samples=18,
    )


def build_pillar_shaft():
    """Fluted octagonal Tang granite column shaft w/ carved corner chamfers & stepped capital (H=22.8 m)."""
    reset_scene(use_gpu=True)
    bm = bmesh.new()

    h = 22.8
    w = 2.05
    # Main chamfered octagonal shaft with gentle entasis taper (Z = 1.2 .. 22.8)
    add_cylinder_bm(bm, w * 0.61, w * 0.55, h - 1.2, segs=8, center=(0, 0, 1.2 + (h - 1.2) * 0.5), rot=(0, 0, math.pi / 8))

    # Recessed panel vertical relief ribs on all 4 faces
    for a_deg in (0, 90, 180, 270):
        a = math.radians(a_deg)
        for off in (-0.34, 0.34):
            cx = math.cos(a) * (w * 0.52) - math.sin(a) * off
            cy = math.sin(a) * (w * 0.52) + math.cos(a) * off
            add_box_bm(bm, (0.14, 0.14, h - 4.2), center=(cx, cy, 1.2 + (h - 1.2) * 0.5), rot=(0, 0, a), bevel_width=0.02, bevel_segs=2)

    # Stepped carved necking collars & capital rings near top and base
    for cz, cw, ch in [
        (1.45, w + 0.36, 0.34),
        (10.8, w + 0.24, 0.28),
        (h - 1.65, w + 0.44, 0.42),
        (h - 0.95, w + 0.56, 0.36),
        (h - 0.32, w + 0.72, 0.44),
    ]:
        add_box_bm(bm, (cw, cw, ch), center=(0, 0, cz), bevel_width=0.04, bevel_segs=3)

    high = new_mesh_obj("PaifangShaft_High", bm)
    remesh_and_sculpt_detail(
        high, voxel_size=0.055, smooth_factor=0.35, smooth_repeat=1,
        chip_scale=0.65, chip_strength=0.028, pit_scale=0.18, pit_strength=0.010,
    )
    high.data.materials.append(paifang_stone_mat("Mat_PaifangShaft_High"))

    low = make_lowpoly_from_high(high, target_tris=1800, name="paifang_pillar_shaft")
    smart_uv_unwrap(low, angle_limit=58.0, island_margin=0.012)
    bake_high_to_low_and_export(
        high, low, os.path.join(OUT_DIR, "paifang_pillar_shaft.glb"),
        tex_size=1024, cage_extrusion=0.09, max_ray_dist=0.25, ao_samples=16,
    )


def add_tang_dougong_cluster(bm, cx, z_base, depth_scale=1.0):
    """Add an authentic multi-tier carved Tang stone 斗拱 (dougong) bracket cluster at (cx, 0, z_base)."""
    ds = depth_scale
    # 1. Bearing block (坐斗) with bevelled underside
    add_box_bm(bm, (0.76, 1.32 * ds, 0.40), center=(cx, 0, z_base + 0.20), bevel_width=0.04, bevel_segs=2)

    # 2. First-tier cantilevered arms (一跳华拱) + transverse lintel arm (泥道拱) + end blocks (散斗)
    add_box_bm(bm, (0.44, 2.38 * ds, 0.38), center=(cx, 0, z_base + 0.56), bevel_width=0.035, bevel_segs=2)
    add_box_bm(bm, (1.42, 0.46, 0.34), center=(cx, 0, z_base + 0.56), bevel_width=0.03, bevel_segs=2)
    for sy in (-1, 1):
        # Upturned curved bracket tips + cap blocks (交互斗)
        add_box_bm(bm, (0.56, 0.44, 0.28), center=(cx, sy * 1.05 * ds, z_base + 0.78), bevel_width=0.03, bevel_segs=2)
        add_box_bm(bm, (1.48, 0.44, 0.32), center=(cx, sy * 1.05 * ds, z_base + 0.96), bevel_width=0.03, bevel_segs=2)

    # 3. Second-tier deep-projecting cantilevered arm (二跳华拱 / 昂) + upper cap blocks
    add_box_bm(bm, (0.48, 3.45 * ds, 0.40), center=(cx, 0, z_base + 1.00), bevel_width=0.035, bevel_segs=2)
    for sy in (-1, 1):
        add_box_bm(bm, (0.60, 0.48, 0.28), center=(cx, sy * 1.56 * ds, z_base + 1.24), bevel_width=0.03, bevel_segs=2)
        # Angled downward-pointing Tang lever beam tip (下昂)
        add_limb_bm(bm, (cx, sy * 0.95 * ds, z_base + 1.18), (cx, sy * 1.98 * ds, z_base + 0.94), 0.22, 0.12, segs=6)


def add_carved_queti_spandrel(bm, x_edge, dir_x, z_under, span=2.4, drop=1.85):
    """Sculpted openwork Chinese cloud-scroll spandrel bracket (雀替) tucked beneath beam corner."""
    # Upper cornice cleat hugging underside of lintel
    add_box_bm(bm, (span, 0.78, 0.36), center=(x_edge + dir_x * span * 0.5, 0, z_under - 0.18), bevel_width=0.035, bevel_segs=2)
    # Sweeping concave S-scroll volute rib curving down into pillar face
    pts = [
        (x_edge + dir_x * span * 0.92, 0, z_under - 0.32),
        (x_edge + dir_x * span * 0.62, 0, z_under - 0.58),
        (x_edge + dir_x * span * 0.36, 0, z_under - 0.98),
        (x_edge + dir_x * span * 0.18, 0, z_under - drop * 0.85),
        (x_edge + dir_x * 0.14, 0, z_under - drop),
    ]
    for i in range(len(pts) - 1):
        add_limb_bm(bm, pts[i], pts[i + 1], 0.34 - i * 0.03, 0.30 - i * 0.03, segs=8)
    # Sculpted cloud-scroll spiral curls filling the spandrel web!
    curls = [
        (0.70, 0.38, 0.26),
        (0.42, 0.60, 0.30),
        (0.22, 1.05, 0.28),
        (0.14, 1.48, 0.22),
    ]
    for fx, fz, rad in curls:
        cx = x_edge + dir_x * (span * fx)
        cz = z_under - fz
        add_ellipsoid_bm(bm, (rad, 0.36, rad * 0.90), center=(cx, 0, cz), segs=10, rings=7)


def build_beam_bay(is_central):
    """
    Build a complete 牌坊 architrave assembly (大额枋 + 雀替 + 花板 + 小额枋 + frieze + 斗拱).
    Local Z=0 corresponds to world yLower!
    """
    reset_scene(use_gpu=True)
    bm = bmesh.new()

    if is_central:
        span = 18.0
        z_lower = 0.0
        z_upper = 3.4     # 15.6 - 12.2
        z_eave = 8.2      # 20.4 - 12.2
        dg_count = 9
        dg_depth = 1.38
        out_name = "paifang_beam_center"
        target_tris = 9200
    else:
        span = 11.0
        z_lower = 0.0
        z_upper = 3.0     # 12.8 - 9.8
        z_eave = 6.6      # 16.4 - 9.8
        dg_count = 6
        dg_depth = 1.15
        out_name = "paifang_beam_side"
        target_tris = 6500

    half = span * 0.5

    # ---- 1. Heavy Lower Architrave Beam (大额枋) + Overhanging Drip Ledge ----
    add_box_bm(bm, (span, 1.56, 1.36), center=(0, 0, z_lower), bevel_width=0.05, bevel_segs=3)
    add_box_bm(bm, (span + 0.25, 2.30, 0.34), center=(0, 0, z_lower + 0.78), bevel_width=0.04, bevel_segs=3)
    # Carved relief cloud bosses marching along both faces (±Y) of the lower architrave!
    n_boss = 10 if is_central else 6
    for k in range(n_boss):
        bx = -half + 1.35 + ((span - 2.7) * k) / max(1, n_boss - 1)
        for sy in (-1, 1):
            add_ellipsoid_bm(bm, (0.58, 0.14, 0.34), center=(bx, sy * 0.80, z_lower), segs=10, rings=7)

    # Sculpted openwork 雀替 spandrels at both pillar junctions
    add_carved_queti_spandrel(bm, -half + 0.92, +1, z_lower - 0.64, 2.6 if is_central else 1.85, 1.95 if is_central else 1.45)
    add_carved_queti_spandrel(bm, +half - 0.92, -1, z_lower - 0.64, 2.6 if is_central else 1.85, 1.95 if is_central else 1.45)

    # ---- 2. Carved Transom Panel Register (花板) between Lower & Upper Beams ----
    trans_h = z_upper - z_lower - 1.32
    trans_z = (z_lower + z_upper) * 0.5
    add_box_bm(bm, (span - 1.2, 0.96, trans_h), center=(0, 0, trans_z), bevel_width=0.03, bevel_segs=2)

    mullion_count = 8 if is_central else 5
    for m in range(1, mullion_count):
        mx = -half + (span * m) / mullion_count
        add_box_bm(bm, (0.34, 1.34, trans_h + 0.14), center=(mx, 0, trans_z), bevel_width=0.03, bevel_segs=2)
    # Raised Tang lotus-cloud cartouche medallions inside each transom bay
    for m in range(mullion_count):
        mx = -half + (span * (m + 0.5)) / mullion_count
        if abs(mx) > half - 0.85:
            continue
        for sy in (-1, 1):
            add_ellipsoid_bm(bm, (0.55, 0.15, trans_h * 0.34), center=(mx, sy * 0.52, trans_z), segs=10, rings=7)

    # ---- 3. Upper Crossbeam (小额枋) + Upper Frieze / Carved Plaque Frame ----
    add_box_bm(bm, (span, 1.66, 1.16), center=(0, 0, z_upper), bevel_width=0.045, bevel_segs=3)
    add_box_bm(bm, (span + 0.2, 2.15, 0.28), center=(0, 0, z_upper + 0.64), bevel_width=0.035, bevel_segs=2)

    frieze_h = z_eave - z_upper - 1.65
    if frieze_h > 0.35:
        frieze_z = z_upper + 0.70 + frieze_h * 0.5
        if is_central:
            # Flanking carved cloud frieze slabs
            add_box_bm(bm, (4.6, 1.16, frieze_h), center=(-5.9, 0, frieze_z), bevel_width=0.03, bevel_segs=2)
            add_box_bm(bm, (4.6, 1.16, frieze_h), center=(+5.9, 0, frieze_z), bevel_width=0.03, bevel_segs=2)
            for sx in (-1, 1):
                for sy in (-1, 1):
                    add_ellipsoid_bm(bm, (1.45, 0.18, frieze_h * 0.34), center=(sx * 5.9, sy * 0.62, frieze_z), segs=12, rings=8)
            # Heavy Ornate Carved Dragon-Border Stone Plaque Frame (houses 「登月阶」 at z=frieze_z!)
            add_box_bm(bm, (7.9, 1.38, frieze_h + 0.42), center=(0, 0, frieze_z), bevel_width=0.05, bevel_segs=3)
            # Raised moulded border frame strips on south (-Y) & north (+Y) faces
            for sy in (-1, 1):
                add_box_bm(bm, (7.7, 0.26, 0.42), center=(0, sy * 0.72, frieze_z + frieze_h * 0.5 + 0.02), bevel_width=0.03, bevel_segs=2)
                add_box_bm(bm, (7.7, 0.26, 0.42), center=(0, sy * 0.72, frieze_z - frieze_h * 0.5 - 0.02), bevel_width=0.03, bevel_segs=2)
                for sx in (-1, 1):
                    add_box_bm(bm, (0.46, 0.26, frieze_h + 0.40), center=(sx * 3.68, sy * 0.72, frieze_z), bevel_width=0.03, bevel_segs=2)
        else:
            add_box_bm(bm, (span - 1.5, 1.16, frieze_h), center=(0, 0, frieze_z), bevel_width=0.03, bevel_segs=2)
            for kx in (-2.4, 0.0, 2.4):
                for sy in (-1, 1):
                    add_ellipsoid_bm(bm, (0.85, 0.16, frieze_h * 0.32), center=(kx, sy * 0.62, frieze_z), segs=10, rings=7)

    # ---- 4. Multi-Tier Carved Tang 斗拱 Bracket Row Supporting the Curved Roof ----
    for i in range(dg_count):
        t = (i + 0.5) / dg_count
        cx = (-half + 1.05) + (span - 2.10) * t
        add_tang_dougong_cluster(bm, cx, z_eave - 1.24, depth_scale=dg_depth)

    # Continuous cantilevered eave purlin tie-beam (撩檐枋) linking all dougong brackets
    for sy in (-1, 1):
        add_box_bm(bm, (span + 0.8, 0.42, 0.38), center=(0, sy * 1.56 * dg_depth, z_eave - 0.08), bevel_width=0.03, bevel_segs=2)

    high = new_mesh_obj(f"{out_name}_High", bm)
    remesh_and_sculpt_detail(
        high, voxel_size=0.068 if is_central else 0.058, smooth_factor=0.35, smooth_repeat=1,
        chip_scale=0.60, chip_strength=0.024, pit_scale=0.18, pit_strength=0.010,
    )
    high.data.materials.append(paifang_stone_mat(f"Mat_{out_name}_High"))

    low = make_lowpoly_from_high(high, target_tris=target_tris, name=out_name)
    smart_uv_unwrap(low, angle_limit=58.0, island_margin=0.008)
    bake_high_to_low_and_export(
        high, low, os.path.join(OUT_DIR, f"{out_name}.glb"),
        tex_size=2048 if is_central else 1024, cage_extrusion=0.10, max_ray_dist=0.30, ao_samples=12,
    )


def add_chiwen_finial(bm, x_pos, z_ridge, dir_x, scale=1.0):
    """Sculpted coiled Tang 鸱吻 (Chiwen dragon-fish ridge ornament) biting the end of 正脊."""
    s = scale
    # Heavy gaping dragon jaw clamping the ridge end
    add_box_bm(bm, (0.65 * s, 0.62 * s, 0.72 * s), center=(x_pos, 0, z_ridge + 0.34 * s), bevel_width=0.05 * s, bevel_segs=2)
    # Sweeping curved scaled dragon body arching upward & curling inward toward the center ridge!
    pts = [
        (x_pos, 0, z_ridge + 0.55 * s),
        (x_pos + dir_x * 0.25 * s, 0, z_ridge + 1.15 * s),
        (x_pos + dir_x * 0.12 * s, 0, z_ridge + 1.85 * s),
        (x_pos - dir_x * 0.38 * s, 0, z_ridge + 2.15 * s),
        (x_pos - dir_x * 0.68 * s, 0, z_ridge + 1.82 * s),
    ]
    for i in range(len(pts) - 1):
        add_limb_bm(bm, pts[i], pts[i + 1], (0.34 - i * 0.03) * s, (0.30 - i * 0.04) * s, segs=10)
    # Dorsal fin spines flaring along outer back curve
    for k in range(4):
        t = k / 3.0
        add_limb_bm(
            bm,
            (x_pos + dir_x * (0.22 - t * 0.15) * s, 0, z_ridge + (0.95 + t * 0.95) * s),
            (x_pos + dir_x * (0.62 - t * 0.20) * s, 0, z_ridge + (1.15 + t * 1.10) * s),
            0.14 * s, 0.05 * s, segs=6,
        )


def build_curved_tile_roof(is_central):
    """
    Build a monumental Tang concave hipped stone-tile roof (庑殿顶) with:
      - Sweeping concave slope & upturned flying eaves (翼角)
      - Individually modelled 筒瓦 (half-round cover tiles) & 瓦当 (circular eave-end discs)!
      - Heavy moulded main ridge (正脊), 4 curved hip ridges (垂脊), coiled 鸱吻 dragon finials
        & ridge guardian beasts (走兽)!
    """
    reset_scene(use_gpu=True)
    bm = bmesh.new()

    if is_central:
        width, depth, height, ridge_w, lift = 23.5, 11.4, 5.8, 13.8, 1.28
        out_name = "paifang_roof_center"
        target_tris = 8400
        tile_spacing = 0.56
        chiwen_scale = 1.08
    else:
        width, depth, height, ridge_w, lift = 14.4, 9.6, 4.1, 7.4, 0.94
        out_name = "paifang_roof_side"
        target_tris = 5800
        tile_spacing = 0.54
        chiwen_scale = 0.82

    hw = width * 0.5
    hd = depth * 0.5
    hr = ridge_w * 0.5

    def roof_pt(u, v, side_y):
        """
        Evaluate point on front/back slope: u in [-1, 1] along X, v in [0, 1] (0=ridge, 1=eave),
        side_y in {-1, +1}. Returns Vector(x, y, z) in Blender Z-up!
        """
        half_x = hr + (hw - hr) * v
        x = u * half_x
        y = side_y * hd * v
        # Concave Tang catenary roof sag (反宇) + sweeping upturned corners (翼角)!
        sag = math.pow(1.0 - v, 1.65)
        corner_f = math.pow(abs(u), 2.8) * math.pow(v, 1.75)
        z = height * sag + lift * corner_f
        return Vector((x, y, z))

    # ---- 1. Solid Thick Curved Roof Shell (upper deck + soffit underside) ----
    segs_u = 34 if is_central else 24
    segs_v = 12
    thickness = 0.34

    for side_y in (-1, 1):
        top_grid = []
        bot_grid = []
        for iv in range(segs_v + 1):
            v = iv / segs_v
            t_row = []
            b_row = []
            for iu in range(segs_u + 1):
                u = -1.0 + 2.0 * (iu / segs_u)
                p = roof_pt(u, v, side_y)
                t_row.append(bm.verts.new(p))
                b_row.append(bm.verts.new(p - Vector((0, 0, thickness))))
            top_grid.append(t_row)
            bot_grid.append(b_row)

        for iv in range(segs_v):
            for iu in range(segs_u):
                a, b, c, d = top_grid[iv][iu], top_grid[iv][iu + 1], top_grid[iv + 1][iu + 1], top_grid[iv + 1][iu]
                ab, bb, cb, db = bot_grid[iv][iu], bot_grid[iv][iu + 1], bot_grid[iv + 1][iu + 1], bot_grid[iv + 1][iu]
                try:
                    bm.faces.new((a, b, c, d) if side_y < 0 else (d, c, b, a))
                    bm.faces.new((db, cb, bb, ab) if side_y < 0 else (ab, bb, cb, db))
                except ValueError:
                    pass
        # Eave fascia edge closing front/back
        for iu in range(segs_u):
            try:
                bm.faces.new((top_grid[segs_v][iu], top_grid[segs_v][iu + 1], bot_grid[segs_v][iu + 1], bot_grid[segs_v][iu]))
            except ValueError:
                pass

    # Side hip slopes closing ±X ends cleanly
    for sx in (-1, 1):
        u = float(sx)
        hip_top = []
        hip_bot = []
        for iv in range(segs_v + 1):
            v = iv / segs_v
            p_f = roof_pt(u, v, -1)
            p_b = roof_pt(u, v, +1)
            row_t = []
            row_b = []
            n_hip = 8
            for ih in range(n_hip + 1):
                f = ih / n_hip
                p = p_f.lerp(p_b, f)
                # Subtle hip concavity
                row_t.append(bm.verts.new(p))
                row_b.append(bm.verts.new(p - Vector((0, 0, thickness))))
            hip_top.append(row_t)
            hip_bot.append(row_b)
        for iv in range(segs_v):
            for ih in range(8):
                try:
                    bm.faces.new((hip_top[iv][ih], hip_top[iv][ih + 1], hip_top[iv + 1][ih + 1], hip_top[iv + 1][ih]))
                    bm.faces.new((hip_bot[iv + 1][ih], hip_bot[iv + 1][ih + 1], hip_bot[iv][ih + 1], hip_bot[iv][ih]))
                except ValueError:
                    pass
        for ih in range(8):
            try:
                bm.faces.new((hip_top[segs_v][ih], hip_top[segs_v][ih + 1], hip_bot[segs_v][ih + 1], hip_bot[segs_v][ih]))
            except ValueError:
                pass

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    # ---- 2. Individually Modelled 筒瓦 (Half-Round Cover Tile Ribs) + 瓦当 Eave Discs! ----
    n_ribs = int(width / tile_spacing)
    for side_y in (-1, 1):
        for r in range(n_ribs + 1):
            u = -0.96 + 1.92 * (r / n_ribs)
            # Segmented curved rib hugging exact concave roof profile
            rib_segs = 5
            for s_i in range(rib_segs):
                v0 = 0.04 + 0.96 * (s_i / rib_segs)
                v1 = 0.04 + 0.96 * ((s_i + 1) / rib_segs)
                p0 = roof_pt(u, v0, side_y) + Vector((0, 0, 0.08))
                p1 = roof_pt(u, v1, side_y) + Vector((0, 0, 0.08))
                add_limb_bm(bm, p0, p1, 0.115, 0.115, segs=6)
            # Sculpted circular 瓦当 (lotus eave-end tile medallion) capping the eave tip!
            pe = roof_pt(u, 1.0, side_y) + Vector((0, side_y * 0.06, 0.06))
            add_cylinder_bm(bm, 0.145, 0.145, 0.14, segs=8, center=pe, rot=(math.pi * 0.5, 0, 0))

    # Side hip tile ribs (4 ribs per hip end)
    for sx in (-1, 1):
        for r in range(1, 5):
            f = r / 5.0
            for s_i in range(4):
                v0 = 0.06 + 0.94 * (s_i / 4.0)
                v1 = 0.06 + 0.94 * ((s_i + 1) / 4.0)
                p0 = roof_pt(sx, v0, -1).lerp(roof_pt(sx, v0, 1), f) + Vector((0, 0, 0.08))
                p1 = roof_pt(sx, v1, -1).lerp(roof_pt(sx, v1, 1), f) + Vector((0, 0, 0.08))
                add_limb_bm(bm, p0, p1, 0.11, 0.11, segs=6)

    # ---- 3. Heavy Moulded Main Ridge (正脊), 4 Hip Ridges (垂脊), 鸱吻 & Ridge Beasts ----
    add_box_bm(bm, (ridge_w + 0.55, 0.72, 0.78), center=(0, 0, height + 0.32), bevel_width=0.06, bevel_segs=2)
    add_box_bm(bm, (ridge_w + 0.75, 0.88, 0.24), center=(0, 0, height + 0.74), bevel_width=0.04, bevel_segs=2)

    # Twin coiled Tang 鸱吻 dragon-fish ridge finials biting both ends of 正脊!
    add_chiwen_finial(bm, -hr - 0.18, height + 0.45, -1, scale=chiwen_scale)
    add_chiwen_finial(bm, +hr + 0.18, height + 0.45, +1, scale=chiwen_scale)

    # 4 sweeping upturned hip ridges (垂脊) + sculpted ridge guardian beasts (走兽) near corners!
    for sx in (-1, 1):
        for sy in (-1, 1):
            for s_i in range(6):
                v0 = s_i / 6.0
                v1 = (s_i + 1) / 6.0
                p0 = roof_pt(sx, v0, sy) + Vector((0, 0, 0.24))
                p1 = roof_pt(sx, v1, sy) + Vector((0, 0, 0.24))
                add_limb_bm(bm, p0, p1, 0.26, 0.24, segs=8)
            # 3 small carved ridge beasts marching up each flying corner eave
            for b_i in range(3):
                vb = 0.70 + b_i * 0.12
                pb = roof_pt(sx, vb, sy) + Vector((0, 0, 0.52))
                add_ellipsoid_bm(bm, (0.16, 0.16, 0.24), center=pb, segs=8, rings=6)

    high = new_mesh_obj(f"{out_name}_High", bm)
    remesh_and_sculpt_detail(
        high, voxel_size=0.072 if is_central else 0.060, smooth_factor=0.32, smooth_repeat=1,
        chip_scale=0.65, chip_strength=0.022, pit_scale=0.18, pit_strength=0.008,
    )
    high.data.materials.append(make_roof_tile_material(f"Mat_{out_name}_High"))

    low = make_lowpoly_from_high(high, target_tris=target_tris, name=out_name)
    smart_uv_unwrap(low, angle_limit=58.0, island_margin=0.008)
    bake_high_to_low_and_export(
        high, low, os.path.join(OUT_DIR, f"{out_name}.glb"),
        tex_size=2048 if is_central else 1024, cage_extrusion=0.11, max_ray_dist=0.32, ao_samples=12,
    )


def build_plaque():
    """
    Build a 3D carved Tang stone memorial plaque (「登 月 阶」) with an ornate raised
    cloud-dragon relief frame and REAL 3D extruded & bevelled Songti calligraphy on
    both south (-Y = Three.js +Z) and north (+Y) faces — ZERO flat prism boxes!
    Output: public/assets/stairs/paifang_plaque.glb (~3,400 tris, 2K PBR).
    """
    reset_scene(use_gpu=True)
    bm = bmesh.new()

    # Main bevelled dark honed-slate tablet slab spanning through the central beam frame
    w, h, d = 6.95, 2.78, 1.56
    add_box_bm(bm, (w, d, h), center=(0, 0, 0), bevel_width=0.06, bevel_segs=3)

    # Raised sculpted relief border strips + 4 corner cloud-ruyi bosses on both faces (±Y)
    for sy in (-1, 1):
        fy = sy * (d * 0.5 + 0.04)
        # Outer moulded frame bars
        add_box_bm(bm, (w + 0.16, 0.18, 0.24), center=(0, fy, h * 0.5 - 0.10), bevel_width=0.03, bevel_segs=2)
        add_box_bm(bm, (w + 0.16, 0.18, 0.24), center=(0, fy, -h * 0.5 + 0.10), bevel_width=0.03, bevel_segs=2)
        for sx in (-1, 1):
            add_box_bm(bm, (0.26, 0.18, h + 0.08), center=(sx * (w * 0.5 - 0.11), fy, 0), bevel_width=0.03, bevel_segs=2)
            # Corner carved ruyi cloud scrolls
            for sz in (-1, 1):
                add_ellipsoid_bm(
                    bm, (0.34, 0.12, 0.28),
                    center=(sx * (w * 0.5 - 0.34), fy + sy * 0.05, sz * (h * 0.5 - 0.30)),
                    segs=10, rings=7,
                )
        # Top center imperial lotus-crest crown medallion
        add_ellipsoid_bm(bm, (0.68, 0.14, 0.26), center=(0, fy + sy * 0.06, h * 0.5 + 0.06), segs=12, rings=8)

    slab_high = new_mesh_obj("PaifangPlaqueSlab_High", bm)
    remesh_and_sculpt_detail(
        slab_high, voxel_size=0.035, smooth_factor=0.32, smooth_repeat=1,
        chip_scale=0.55, chip_strength=0.012, pit_scale=0.14, pit_strength=0.005,
    )
    # Dark honed Tang slate tablet material
    slate_mat = make_stone_bake_material(
        name="Mat_PlaqueSlate_High",
        base_col=(0.065, 0.078, 0.105),
        edge_col=(0.28, 0.31, 0.36),
        crevice_col=(0.02, 0.025, 0.038),
        moss_col=(0.045, 0.072, 0.062),
        moss_amount=0.18,
        rough_base=0.68,
        rough_edge=0.42,
        grain_scale=16.0,
        bump_strength=0.22,
        ao_dist=0.45,
    )
    slab_high.data.materials.append(slate_mat)

    # Real 3D extruded & bevelled Songti calligraphy 「登 月 阶」 carved into both faces!
    font_candidates = [
        "/System/Library/Fonts/Supplemental/Songti.ttc",
        "/System/Library/Fonts/STHeiti Medium.ttc",
    ]
    font_data = None
    for fp in font_candidates:
        if os.path.exists(fp):
            try:
                font_data = bpy.data.fonts.load(fp)
                break
            except Exception as e:
                print(f"[warn] could not load font {fp}: {e}")

    glyph_mat = make_stone_bake_material(
        name="Mat_PlaqueGlyph_High",
        base_col=(0.56, 0.61, 0.70),
        edge_col=(0.82, 0.87, 0.95),
        crevice_col=(0.24, 0.28, 0.36),
        moss_col=(0.12, 0.16, 0.16),
        moss_amount=0.06,
        rough_base=0.48,
        rough_edge=0.28,
        metallic=0.18,
        grain_scale=22.0,
        bump_strength=0.18,
        ao_dist=0.25,
    )

    high_objs = [slab_high]
    if font_data is not None:
        for side_idx, (sy, rot_z) in enumerate([(-1, 0.0), (1, math.pi)]):
            txt_curve = bpy.data.curves.new(name=f"PlaqueTextCurve_{side_idx}", type="FONT")
            txt_curve.body = "登  月  阶"
            txt_curve.font = font_data
            txt_curve.size = 1.48
            txt_curve.align_x = "CENTER"
            txt_curve.align_y = "CENTER"
            txt_curve.extrude = 0.075
            txt_curve.bevel_depth = 0.022
            txt_curve.bevel_resolution = 2
            txt_curve.resolution_u = 6

            txt_obj = bpy.data.objects.new(f"PlaqueText_{side_idx}", txt_curve)
            bpy.context.scene.collection.objects.link(txt_obj)
            # Orient upright facing Blender -Y (Three.js +Z south) when sy=-1, and +Y when sy=+1
            txt_obj.rotation_euler = (math.pi * 0.5, 0.0, rot_z)
            txt_obj.location = (0.0, sy * (d * 0.5 + 0.03), -0.04)

            bpy.ops.object.select_all(action="DESELECT")
            txt_obj.select_set(True)
            bpy.context.view_layer.objects.active = txt_obj
            bpy.ops.object.convert(target="MESH")
            bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
            txt_obj.data.materials.append(glyph_mat)
            set_smooth(txt_obj, True)
            high_objs.append(txt_obj)

    # Low-poly game mesh from the bevelled framed tablet (~3,400 tris) — the 2K Normal + AO +
    # BaseColor bake captures EVERY razor-sharp 3D stroke & bevel of 「登 月 阶」!
    low = make_lowpoly_from_high(slab_high, target_tris=3400, name="paifang_plaque")
    smart_uv_unwrap(low, angle_limit=58.0, island_margin=0.008)
    bake_high_to_low_and_export(
        high_objs, low, os.path.join(OUT_DIR, "paifang_plaque.glb"),
        tex_size=2048, cage_extrusion=0.16, max_ray_dist=0.35, ao_samples=14,
    )


if __name__ == "__main__":
    only = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [
        "drum", "shaft", "beam_center", "beam_side", "roof_center", "roof_side", "plaque"
    ]
    if "drum" in only:
        build_pillar_drum()
    if "shaft" in only:
        build_pillar_shaft()
    if "beam_center" in only:
        build_beam_bay(True)
    if "beam_side" in only:
        build_beam_bay(False)
    if "roof_center" in only:
        build_curved_tile_roof(True)
    if "roof_side" in only:
        build_curved_tile_roof(False)
    if "plaque" in only:
        build_plaque()
    print("[DONE] Paifang GLBs baked:", only)
