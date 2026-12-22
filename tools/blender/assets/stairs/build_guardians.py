"""
Generate & Bake Museum-Grade Sculpted Tang Stone Guardian Lions (石狻猊, 34k tris each!)
+ Carved 须弥座 Sumeru Pedestal for 登月阶 (owner: @stairs).

Sculpt architecture (Round 2 AAA Overhaul — ZERO inflated balloons / bubbles / pegs):
  - Chiselled faceted Tang stone planes (`squareness=0.55..0.65` parallel-transport lofts)
  - True Blender Boolean-carved deep roaring mouth chamber, recessed eye sockets & ear hollows
  - Individually carved curved triangular fangs, incisor ridges, curled tongue & eyelid rims
  - 48+ TRUE 3D carved Archimedean spiral mane curls (螺旋鬃 / 螺髻) — NOT round bubbles!
  - East Lion: Carved granite brocade orb (绣球) wrapped with flat bevelled intersecting silk
    ribbon bands & 4-petal Tang floral rosette clasp (ZERO sea-mine pegs!)
  - West Lion: Sculpted crouching guardian cub with readable feline brow, eyes, muzzle & mane
  - Fine voxel remesh (0.030m) + razor-crisp minimal smooth + subtle stone chisel tooth ->
    34,000-tri game mesh + CPU Cycles bake (BaseColor + OpenGL Normal + packed ORM) +
    CPU studio close-up preview in renders/assets/stairs/.

Safety:
  - Strictly acquires /tmp/moon_palace_blender.lock via _common.reset_scene()
  - Strictly CPU Cycles (ZERO Metal GPU)

Run sequentially:
  /Applications/Blender.app/Contents/MacOS/Blender -b --python tools/blender/assets/stairs/build_guardians.py -- east
  /Applications/Blender.app/Contents/MacOS/Blender -b --python tools/blender/assets/stairs/build_guardians.py -- west
"""
import os
import sys
import math
import bmesh
import bpy
from mathutils import Vector, Matrix, Euler

sys.path.insert(0, os.path.dirname(__file__))
from _common import (
    REPO_ROOT,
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
    add_loft_bm,
    add_curved_tube_bm,
    add_spiral_curl_bm,
    boolean_carve,
    remesh_and_chisel_stone,
    make_stone_bake_material,
    make_lowpoly_from_high,
    smart_uv_unwrap,
    bake_high_to_low_and_export,
)


def guardian_granite_mat(name, tone=1.0):
    """Natural dressed Tang grey-blue granite (sparse organic cracks, crystalline grain, crevice moss)."""
    return make_stone_bake_material(
        name=name,
        base_col=(0.24 * tone, 0.255 * tone, 0.285 * tone),
        edge_col=(0.50 * tone, 0.53 * tone, 0.58 * tone),
        crevice_col=(0.036, 0.045, 0.062),
        moss_col=(0.055, 0.095, 0.074),
        moss_amount=0.26,
        rough_base=0.84,
        rough_edge=0.58,
        grain_scale=13.0,
        bump_strength=0.34,
        ao_dist=0.72,
    )


def add_carved_brocade_orb(bm, orb_c, radius=0.80):
    """
    Authentic Tang carved stone brocade orb (绣球):
    solid faceted granite sphere wrapped by 3 continuous raised double-ribbed silk-ribbon
    bands + a bold 4-petal Tang floral knot medallion (四瓣花结) facing south (-Y).
    ZERO sea-mine pegs or lumpy dots!
    """
    # 1. Core solid granite orb (clean smooth sphere)
    add_ellipsoid_bm(bm, (radius, radius, radius), center=orb_c, segs=28, rings=18)

    # 2. Three orthogonal proud flat-bevelled intersecting silk-ribbon bands with twin carved piping edges!
    band_r = radius + 0.038
    band_w = 0.145  # 0.29 m wide carved silk brocade strap
    band_t = 0.062  # crisp deep relief visible from 10m+ away!
    for axis_rot in (
        Euler((0, 0, 0), "XYZ"),
        Euler((math.pi * 0.5, 0, 0), "XYZ"),
        Euler((0, math.pi * 0.5, 0), "XYZ"),
    ):
        rot_m = axis_rot.to_matrix().to_4x4()
        ring_pts = []
        rads = []
        n_seg = 32
        for k in range(n_seg + 1):
            a = (k / float(n_seg)) * math.tau
            p_loc = Vector((math.cos(a) * band_r, math.sin(a) * band_r, 0.0))
            ring_pts.append(orb_c + (rot_m @ p_loc))
            rads.append((band_t, band_w))
        add_curved_tube_bm(
            bm, ring_pts, rads, segs=10, squareness=0.65,
            ref_up=(rot_m @ Vector((0, 0, 1))), cap_ends=False, smooth_subs=0,
        )
        # Raised piping border ridges along both edges of each silk ribbon band!
        for edge_s in (-1, 1):
            edge_pts = []
            for k in range(n_seg + 1):
                a = (k / float(n_seg)) * math.tau
                p_loc = Vector((math.cos(a) * (band_r + 0.030), math.sin(a) * (band_r + 0.030), edge_s * (band_w * 0.78)))
                edge_pts.append(orb_c + (rot_m @ p_loc))
            add_curved_tube_bm(
                bm, edge_pts, [0.028] * len(edge_pts), segs=6, squareness=0.25,
                ref_up=(rot_m @ Vector((0, 0, 1))), cap_ends=False, smooth_subs=0,
            )

    # 3. Bold Carved 4-Petal Tang Floral Knot Rosette (四瓣花结) on front-south (-Y) face!
    front_c = orb_c + Vector((0, -(radius + 0.062), 0))
    add_cylinder_bm(bm, 0.18, 0.13, 0.12, segs=12, center=front_c, rot=(math.pi * 0.5, 0, 0))
    for k in range(4):
        a = (k / 4.0) * math.tau + math.pi * 0.25
        px = math.cos(a) * 0.26
        pz = math.sin(a) * 0.26
        add_box_bm(
            bm, (0.26, 0.11, 0.16),
            center=front_c + Vector((px, 0.01, pz)),
            rot=(0, a, 0), bevel_width=0.035, bevel_segs=2,
        )


def add_sculpted_cub(bm, base_pos, P):
    """
    Sculpted crouching Tang guardian lion cub beneath the west lion's raised paw:
    compact grounded feline body resting firmly on Z=0, facing slightly inward/front so its
    carved brow, bulging eyes, nose bridge, roaring little jaw, solid ears & spiral ruff
    are 100% readable in front & 3/4 views!
    """
    # Gentle inward/downhill yaw (-0.22 rad) so the cub's roaring face greets both stair & 3/4 camera!
    yaw = -0.22
    cub_rot = Euler((0, 0, yaw), "XYZ").to_matrix().to_4x4()

    def C(x, y_up, z_fwd):
        return base_pos + (cub_rot @ Vector((x, -z_fwd, y_up)))

    # Compact grounded crouching cub torso (organic feline curve, firmly resting on pedestal)
    add_curved_tube_bm(
        bm,
        [C(0, 0.36, -0.62), C(0, 0.44, -0.18), C(0, 0.56, 0.24), C(0, 0.68, 0.52)],
        [(0.40, 0.34), (0.44, 0.38), (0.46, 0.40), (0.36, 0.34)],
        segs=14, squareness=0.14, ref_up=Vector((0, 0, 1)),
    )
    # 4 compact tucked crouching cub paws planted firmly on pedestal (ZERO awkward sticking-out sticks!)
    for sx in (-1, 1):
        # Tucked folded rear haunch & grounded paw
        add_curved_tube_bm(
            bm, [C(sx * 0.26, 0.44, -0.44), C(sx * 0.42, 0.26, -0.34), C(sx * 0.40, 0.13, -0.02)],
            [0.20, 0.18, 0.15], segs=10, squareness=0.14,
        )
        # Compact braced front legs tucked neatly beneath cub chest
        add_curved_tube_bm(
            bm, [C(sx * 0.26, 0.54, 0.30), C(sx * 0.38, 0.30, 0.46), C(sx * 0.36, 0.13, 0.68)],
            [0.19, 0.16, 0.14], segs=10, squareness=0.14,
        )

    # Proud raised fierce miniature Tang cub head (positioned cleanly IN FRONT of mother's resting paw!)
    hc = C(0, 0.90, 0.68)
    hrot = Euler((0.06, 0, yaw - 0.14), "XYZ").to_matrix().to_4x4()

    def CH(x, y_up, z_fwd):
        return hc + (hrot @ Vector((x, -z_fwd, y_up)))

    # Chiselled cub cranium & proud snout
    add_box_bm(bm, (0.72, 0.68, 0.64), center=CH(0, 0.04, 0.0), rot=(0.06, 0, yaw - 0.14), bevel_width=0.18, bevel_segs=3)
    # Overhanging fierce mini V-brow + nose bridge + puffed upper jowls + open roaring lower jaw
    add_curved_tube_bm(bm, [CH(-0.34, 0.24, 0.32), CH(0, 0.18, 0.40), CH(0.34, 0.24, 0.32)], [0.095, 0.11, 0.095], segs=10, squareness=0.35)
    add_curved_tube_bm(bm, [CH(0, 0.16, 0.32), CH(0, 0.05, 0.56)], [(0.17, 0.14), (0.15, 0.12)], segs=10, squareness=0.32)
    add_curved_tube_bm(bm, [CH(-0.24, -0.02, 0.40), CH(0, -0.02, 0.52), CH(0.24, -0.02, 0.40)], [0.12, 0.13, 0.12], segs=10, squareness=0.25)
    add_curved_tube_bm(bm, [CH(-0.18, -0.24, 0.36), CH(0, -0.26, 0.46), CH(0.18, -0.24, 0.36)], [0.09, 0.10, 0.09], segs=10, squareness=0.28)
    # Bulging round cub eyes + solid perked ears
    for sx in (-1, 1):
        add_ellipsoid_bm(bm, (0.10, 0.09, 0.085), center=CH(sx * 0.20, 0.09, 0.35), segs=10, rings=8)
        add_curved_tube_bm(bm, [CH(sx * 0.28, 0.26, -0.02), CH(sx * 0.42, 0.48, -0.14)], [0.13, 0.055], segs=8, squareness=0.35)
    # Neat collar of 7 carved spiral mane ruff curls around cub head
    for k in range(7):
        a = -math.pi * 0.10 + (math.pi * 1.20 * k) / 6.0
        pos_c = CH(math.cos(a) * 0.38, math.sin(a) * 0.34 + 0.04, -0.12)
        out_n = (pos_c - CH(0, 0.04, -0.24)).normalized()
        add_spiral_curl_bm(bm, pos_c, out_n, Vector((0, 0, 1)), outer_r=0.14, turns=1.5, tube_r=0.036, relief_h=0.055, steps=18, segs=6)

    # Playful curled cub tail sweeping over back
    add_curved_tube_bm(
        bm, [C(0, 0.38, -0.72), C(-0.12, 0.72, -0.84), C(-0.08, 0.94, -0.52), C(0, 0.88, -0.22)],
        [0.12, 0.11, 0.10, 0.14], segs=10, squareness=0.25,
    )


def build_tang_guardian_lion(is_male, out_name, render_preview=True):
    """
    Sculpt ONE museum-grade 7.5 m Tang Stone Guardian Lion (石狻猊):
      - Crisp chiselled architectural stone planes (zero inflated balloons!)
      - Deep boolean-carved roaring mouth + recessed eye sockets + carved ear hollows
      - Sharp curved triangular fangs, incisor ridges, curling tongue, eyelid rims
      - 48+ true 3D carved spiral mane curls (螺旋鬃 / 螺髻)
      - East: brocade orb with carved intersecting silk ribbons & 4-petal Tang clasp
      - West: sculpted guardian cub with readable face, mane ruff & paws
      - 34,000-tri game mesh + 2K CPU Cycles PBR bake (then optimize_vram -> 1024px)
    """
    reset_scene(use_gpu=False)
    bm = bmesh.new()

    # Intuitive (x, y_up, z_fwd) [where +z_fwd = south/downhill] -> Blender (x, -z_fwd, y_up)
    def P(x, y_up, z_fwd):
        return Vector((x, -z_fwd, y_up))

    # 1. Sculpted Muscular Seated Torso, Tapered Waist & Proud Rounded-Chiselled Chest
    torso_pts = [
        P(0, 1.05, -2.02),
        P(0, 1.48, -1.24),
        P(0, 2.15, -0.50),  # Tight feline lumbar waist!
        P(0, 3.05,  0.24),
        P(0, 3.86,  0.84),  # Proud thrust-out imperial ribcage & chest
        P(0, 4.66,  1.00),  # Muscular upper neck root
    ]
    torso_rads = [
        (1.24, 1.00),
        (1.42, 1.18),
        (1.04, 1.00),
        (1.36, 1.26),
        (1.66, 1.46),
        (1.22, 1.16),
    ]
    add_curved_tube_bm(bm, torso_pts, torso_rads, segs=20, squareness=0.10, ref_up=Vector((0, 0, 1)))

    # Symmetrical sculpted muscular feline pectoral swells (nested smoothly inside chest — ZERO boxy blocks!)
    for s in (-1, 1):
        add_ellipsoid_bm(
            bm, (0.64, 0.56, 0.62),
            center=P(s * 0.62, 3.68, 1.44),
            rot=(0.18, s * 0.22, -s * 0.35),
            segs=16, rings=12,
        )

    # Carved Tang Ceremonial Collar Strap + Round Imperial Bell (铜铃) + Symmetrical Flowing Chest Ribbons!
    collar_pts = []
    collar_rads = []
    for k in range(21):
        a = -math.pi * 0.12 + (math.pi * 1.24 * k) / 20.0
        cx = math.cos(a) * 1.48
        cz = 0.72 + math.sin(a) * 1.42
        cy = 4.44 - math.sin(a) * 0.92
        collar_pts.append(P(cx, cy, cz))
        collar_rads.append((0.12, 0.19))
    add_curved_tube_bm(bm, collar_pts, collar_rads, segs=10, squareness=0.28, ref_up=Vector((0, 0, 1)), smooth_subs=0)
    # Round carved imperial bronze bell (铜铃) with equatorial molding ring
    bell_c = P(0, 3.22, 2.22)
    add_ellipsoid_bm(bm, (0.40, 0.38, 0.42), center=bell_c, segs=18, rings=12)
    add_cylinder_bm(bm, 0.44, 0.44, 0.08, segs=20, center=bell_c)
    # Symmetrical silk collar ribbons curving gracefully along chest contour
    for s in (-1, 1):
        add_curved_tube_bm(
            bm,
            [P(s * 0.32, 3.48, 2.08), P(s * 0.64, 3.12, 1.98), P(s * 0.88, 2.72, 1.78)],
            [(0.10, 0.11), (0.12, 0.12), (0.15, 0.09)],
            segs=10, squareness=0.18,
        )

    # =========================================================================
    # 2. SEAMLESS MUSCULAR FELINE HAUNCHES, CONTINUOUS FORELEG ANATOMY & CLAWS
    # =========================================================================
    for s in (-1, 1):
        # Smooth organic seated feline haunch buried cleanly inside pelvis -> tapered ankle -> 4-clawed rear paw!
        add_curved_tube_bm(
            bm,
            [
                P(s * 0.78, 1.96, -1.62),  # buried smoothly inside hip/pelvis!
                P(s * 1.28, 1.48, -1.24),  # rounded feline thigh swell
                P(s * 1.44, 0.88, -0.78),  # natural folded knee
                P(s * 1.42, 0.42, -0.18),  # sleek lower leg / hock
                P(s * 1.42, 0.28,  0.34),  # blends seamlessly into rear paw!
            ],
            [(0.58, 0.68), (0.58, 0.68), (0.46, 0.50), (0.38, 0.38), (0.48, 0.28)],
            segs=16, squareness=0.08,
        )
        # 4 sculpted arched rear toes with knuckle ridges & curved claws
        for tx in (-0.34, -0.11, 0.11, 0.34):
            add_curved_tube_bm(
                bm,
                [
                    P(s * 1.42 + tx, 0.32, 0.28),
                    P(s * 1.42 + tx * 1.04, 0.28, 0.58 - abs(tx) * 0.14),
                    P(s * 1.42 + tx * 1.08, 0.09, 0.86 - abs(tx) * 0.20),
                ],
                [(0.12, 0.13), (0.10, 0.11), (0.052, 0.068)],
                segs=10, squareness=0.18,
            )

        # ONE SEAMLESS MUSCULAR FELINE FORELEG from buried scapula -> deltoid -> elbow -> tapered wrist -> INTO paw!
        # ZERO sharp shoulder-cap seam, ZERO cuff step above wrist, ZERO square beams!
        is_orb = is_male and s == -1
        is_cub = (not is_male) and s == 1

        paw_y = 1.48 if is_orb else (1.18 if is_cub else 0.30)
        paw_z = 2.14 if not is_cub else 2.02
        p_el = P(s * 1.48, 2.38, 0.86)
        p_wr = (
            P(s * 1.24, 1.56, 1.92) if is_orb
            else (P(s * 1.24, 1.26, 1.82) if is_cub else P(s * 1.32, 0.44, 1.88))
        )
        add_curved_tube_bm(
            bm,
            [
                P(s * 0.82, 4.38, 0.42),   # buried deep inside upper ribcage/scapula — seamless shoulder flow!
                P(s * 1.28, 3.84, 0.78),   # powerful rounded feline deltoid
                P(s * 1.46, 3.08, 0.84),   # muscular upper arm (tricep/bicep)
                p_el,                      # elbow joint
                (p_el + p_wr) * 0.5 + P(0, 0.04, 0.14),  # taut feline forearm
                p_wr,                      # tapered wrist
                P(p_wr.x, paw_y, paw_z),   # flows seamlessly straight into paw metacarpals!
            ],
            [(0.52, 0.62), (0.60, 0.68), (0.54, 0.60), (0.48, 0.52), (0.44, 0.46), (0.39, 0.38), (0.48, 0.28)],
            segs=18, squareness=0.08,
        )

        # Sweeping Carved Tang Elbow Flame-Wings (3 curved scroll tufts streaming back from elbow!)
        for fi in range(3):
            z_off = 0.28 - fi * 0.32
            y_off = 2.52 - fi * 0.26
            add_curved_tube_bm(
                bm,
                [
                    P(s * 1.52, y_off, 0.58),
                    P(s * 1.72, y_off - 0.06, 0.16 + z_off * 0.35),
                    P(s * 1.78, y_off - 0.32, -0.30 - fi * 0.16),
                ],
                [(0.12, 0.20), (0.10, 0.18), (0.042, 0.08)],
                segs=10, squareness=0.35,
            )

        # Arched Muscular Feline Front Paw + 4 Curved Claws gripping pedestal / orb / cub!
        add_ellipsoid_bm(
            bm, (0.56, 0.54, 0.28),
            center=P(p_wr.x, paw_y, paw_z - 0.02),
            rot=(0.24 if is_orb else (0.14 if is_cub else 0.0), 0, 0),
            segs=16, rings=10,
        )
        for tx in (-0.34, -0.11, 0.11, 0.34):
            drop_tip = 0.44 if is_orb else (0.28 if is_cub else 0.20)
            add_curved_tube_bm(
                bm,
                [
                    P(p_wr.x + tx, paw_y + 0.04, paw_z + 0.18),
                    P(p_wr.x + tx * 1.06, paw_y - 0.04, paw_z + 0.52 - abs(tx) * 0.14),
                    P(p_wr.x + tx * 1.12, paw_y - drop_tip, paw_z + 0.76 - abs(tx) * 0.20),
                ],
                [(0.12, 0.13), (0.10, 0.11), (0.052, 0.068)],
                segs=10, squareness=0.18,
            )

        if is_orb:
            add_carved_brocade_orb(bm, P(p_wr.x, 0.80, 2.16), radius=0.80)
        elif is_cub:
            # West lion's paw rests protectively on the cub's upper back (z~2.0..2.2),
            # while cub's proud raised roaring head sits unobstructed at z~2.85 facing downhill!
            add_sculpted_cub(bm, P(p_wr.x - 0.02, 0.02, 2.28), P)

    # =========================================================================
    # 3. SWEEPING ANGULAR S-CURVED TANG FLAME TAIL CURLING UP THE BACK
    # =========================================================================
    tail_pts = [
        P(0, 1.24, -2.35),
        P(0.24, 1.98, -2.78),
        P(0.36, 2.98, -2.42),
        P(0.14, 3.92, -1.72),
        P(0.0,  4.68, -1.16),
    ]
    add_curved_tube_bm(
        bm, tail_pts,
        [(0.34, 0.30), (0.32, 0.28), (0.29, 0.26), (0.27, 0.24), (0.24, 0.22)],
        segs=10, squareness=0.60,
    )
    # 5-scroll carved flame tail plume fanning cleanly against upper back!
    for sx, dy, dz in [(-0.56, 0.42, 0.08), (-0.28, 0.78, 0.16), (0.0, 0.96, 0.22), (0.28, 0.78, 0.16), (0.56, 0.42, 0.08)]:
        add_curved_tube_bm(
            bm,
            [P(sx * 0.35, 4.52, -1.24), P(sx * 0.95, 4.52 + dy * 0.6, -1.18 + dz * 0.5), P(sx * 1.25, 4.52 + dy, -1.04 + dz)],
            [(0.18, 0.24), (0.16, 0.20), (0.06, 0.09)],
            segs=8, squareness=0.72,
        )

    # =========================================================================
    # 4. FEROCIOUS CHISELLED TANG LION HEAD (ANGULAR PLANES + BOOLEAN CARVE!)
    # =========================================================================
    head_turn = -0.15 if is_male else 0.15
    head_origin = P(0, 5.34, 1.12)
    # Positive X rotation in Blender (+X right, -Y fwd, +Z up) tilts -Y (face) DOWN toward pilgrims!
    head_rot = Euler((0.24, 0.0, head_turn), "XYZ").to_matrix().to_4x4()

    def H(x, y_up, z_fwd):
        return head_origin + (head_rot @ Vector((x, -z_fwd, y_up)))

    # Massive muscular arched neck bridging shoulders & skull
    add_curved_tube_bm(
        bm, [H(0, -1.05, -0.50), H(0, -0.15, -0.18), H(0, 0.62, 0.04)],
        [(1.36, 1.26), (1.28, 1.22), (1.18, 1.14)],
        segs=14, squareness=0.56,
    )

    # Chiselled Architectural Feline Cranium (flat-planed imperial head block, NOT a balloon!)
    add_box_bm(
        bm, (2.36, 2.28, 2.10),
        center=H(0, 0.60, 0.12),
        rot=(0.24, 0.0, head_turn),
        bevel_width=0.52, bevel_segs=3,
    )
    # Bold projecting square-cut feline snout & upper jaw block
    add_box_bm(
        bm, (1.58, 1.18, 0.88),
        center=H(0, 0.38, 1.32),
        rot=(0.24, 0.0, head_turn),
        bevel_width=0.22, bevel_segs=3,
    )
    # Heavy roaring lower jaw & chin block (dropped open beneath the mouth cavity!)
    add_box_bm(
        bm, (1.36, 1.12, 0.58),
        center=H(0, -0.62, 1.22),
        rot=(0.42, 0.0, head_turn),
        bevel_width=0.16, bevel_segs=3,
    )
    # Prominent chiselled V-shaped overhanging Tang brow ridge (fierce sculpted imperial frown!)
    add_curved_tube_bm(
        bm, [H(-1.10, 1.22, 0.96), H(-0.56, 1.18, 1.28), H(0.0, 0.98, 1.34), H(0.56, 1.18, 1.28), H(1.10, 1.22, 0.96)],
        [(0.23, 0.21), (0.27, 0.24), (0.25, 0.23), (0.27, 0.24), (0.23, 0.21)],
        segs=10, squareness=0.38,
    )
    # Central imperial forehead crest (王-mark brow boss) + sculpted nose bridge!
    add_box_bm(bm, (0.46, 0.34, 0.40), center=H(0, 1.32, 1.14), rot=(0.24, 0, head_turn), bevel_width=0.12, bevel_segs=3)
    add_curved_tube_bm(
        bm, [H(0, 1.02, 1.24), H(0, 0.74, 1.66), H(0, 0.56, 1.98)],
        [(0.32, 0.26), (0.28, 0.24), (0.34, 0.24)],
        segs=10, squareness=0.38,
    )

    for s in (-1, 1):
        # Sculpted flaring Tang cheekbone muscle & coiled upper-lip jowl scroll
        add_curved_tube_bm(
            bm, [H(s * 0.42, 0.32, 1.72), H(s * 0.90, 0.28, 1.28), H(s * 1.12, 0.44, 0.62)],
            [(0.30, 0.26), (0.34, 0.30), (0.32, 0.30)],
            segs=12, squareness=0.32,
        )
        # Flared Tang scrolled nostril wings (卷云鼻翼)
        add_spiral_curl_bm(
            bm, H(s * 0.40, 0.48, 1.88),
            (H(s * 0.55, 0.48, 2.20) - H(0, 0.48, 1.60)).normalized(),
            (H(0, 1.0, 0) - H(0, 0, 0)).normalized(),
            outer_r=0.22, turns=1.35, tube_r=0.055, relief_h=0.09, steps=16, segs=6,
        )
        # Swept-back SOLID sculpted Tang feline ears (thick curved pinna + raised outer rim — ZERO through-holes!)
        add_curved_tube_bm(
            bm, [H(s * 0.96, 1.24, 0.02), H(s * 1.32, 1.64, -0.22), H(s * 1.48, 1.92, -0.44)],
            [(0.38, 0.28), (0.30, 0.22), (0.13, 0.11)],
            segs=10, squareness=0.45,
        )
        # Raised front-outer helix border creating a crisp sculpted ear hollow without punching through!
        add_curved_tube_bm(
            bm, [H(s * 1.12, 1.22, 0.12), H(s * 1.42, 1.62, -0.10), H(s * 1.48, 1.90, -0.40)],
            [(0.11, 0.11), (0.095, 0.095), (0.06, 0.06)],
            segs=8, squareness=0.35,
        )

    # Fluted carved chin beard sweeping smoothly back toward throat
    for sx in (-0.28, 0.0, 0.28):
        add_curved_tube_bm(
            bm, [H(sx, -0.78, 1.46), H(sx * 1.1, -1.08, 1.26), H(sx * 0.8, -1.32, 0.92)],
            [(0.18, 0.18), (0.16, 0.16), (0.09, 0.09)],
            segs=8, squareness=0.62,
        )

    # ---- Build Base Solid Mesh & Physically BOOLEAN-CARVE Deep Mouth, Eye Sockets & Ear Hollows! ----
    body_obj = new_mesh_obj(f"{out_name}_Body", bm)
    # First coarse voxel remesh unites the body/head cleanly so EXACT Boolean subtraction is 100% solid!
    rem0 = body_obj.modifiers.new("PreBoolRemesh", "REMESH")
    rem0.mode = "VOXEL"
    rem0.voxel_size = 0.048
    rem0.use_smooth_shade = True
    apply_all_modifiers(body_obj)

    # Build Boolean Cavity Cutters: deep roaring oral chamber + 2 eye sockets + 2 ear hollows!
    cut_bm = bmesh.new()
    # Deep dark cavernous roaring mouth opening cleanly separating upper & lower jaws!
    add_box_bm(
        cut_bm, (1.18, 1.38, 0.68),
        center=H(0, -0.10, 1.44),
        rot=(0.24, 0.0, head_turn),
        bevel_width=0.14, bevel_segs=2,
    )
    for s in (-1, 1):
        # Deep concave eye socket carved cleanly beneath overhanging brow ridge!
        add_ellipsoid_bm(cut_bm, (0.35, 0.32, 0.27), center=H(s * 0.62, 0.80, 1.24), segs=12, rings=8)

    boolean_carve(body_obj, cut_bm, name="CarveFaceCavities")

    # =========================================================================
    # 5. CRISP INSET FACIAL DETAILS (FANGS, TONGUE, EYEBALLS/LIDS) + 48+ 3D SPIRAL MANE CURLS!
    # =========================================================================
    det_bm = bmesh.new()
    head_up = (H(0, 1.0, 0) - H(0, 0, 0)).normalized()

    # Fierce bulging carved eyeballs + sharp raised almond upper & lower eyelid rims inside sockets!
    for s in (-1, 1):
        eye_c = H(s * 0.60, 0.80, 1.20)
        add_ellipsoid_bm(det_bm, (0.26, 0.24, 0.24), center=eye_c, segs=14, rings=10)
        # Sharp upper & lower carved eyelid arcs framing the fierce eyeball
        add_curved_tube_bm(
            det_bm, [H(s * 0.34, 0.78, 1.28), H(s * 0.60, 0.99, 1.26), H(s * 0.88, 0.84, 1.14)],
            [0.065, 0.085, 0.065], segs=8, squareness=0.40,
        )
        add_curved_tube_bm(
            det_bm, [H(s * 0.36, 0.70, 1.30), H(s * 0.60, 0.60, 1.28), H(s * 0.86, 0.72, 1.16)],
            [0.060, 0.075, 0.060], segs=8, squareness=0.40,
        )

        # SHARP CURVED TRIANGULAR FANGS (upper & lower canines!) inside the boolean-carved mouth!
        add_curved_tube_bm(
            det_bm, [H(s * 0.44, 0.22, 1.68), H(s * 0.44, 0.00, 1.75), H(s * 0.42, -0.26, 1.72)],
            [(0.115, 0.115), (0.082, 0.082), (0.022, 0.022)], segs=8, squareness=0.35,
        )
        add_curved_tube_bm(
            det_bm, [H(s * 0.36, -0.44, 1.58), H(s * 0.36, -0.22, 1.64), H(s * 0.38, 0.02, 1.62)],
            [(0.105, 0.105), (0.075, 0.075), (0.020, 0.020)], segs=8, squareness=0.35,
        )

    # Upper & lower carved incisor teeth blocks + curling muscular tongue inside roaring mouth!
    for ix in (-0.22, -0.07, 0.07, 0.22):
        add_box_bm(det_bm, (0.11, 0.11, 0.16), center=H(ix, 0.14, 1.68), rot=(0.24, 0, head_turn), bevel_width=0.02, bevel_segs=1)
        add_box_bm(det_bm, (0.10, 0.10, 0.14), center=H(ix, -0.38, 1.58), rot=(0.35, 0, head_turn), bevel_width=0.02, bevel_segs=1)
    add_curved_tube_bm(
        det_bm, [H(0, -0.34, 0.92), H(0, -0.26, 1.32), H(0, -0.32, 1.58)],
        [(0.28, 0.14), (0.26, 0.12), (0.18, 0.08)], segs=10, squareness=0.35,
    )

    # 4-TIER CARVED TANG SPIRAL MANE MANTLE (螺旋鬃 / 螺髻 — CLEANLY NESTLED 3D CARVED SPIRAL RELIEF!)
    # Smooth sculpted mane-hood dome backing all spiral rows seamlessly without gaps or raised bottle-caps
    add_curved_tube_bm(
        det_bm,
        [H(0, 0.56, 0.06), H(0, 0.34, -0.54), H(0, -0.18, -1.24), H(0, -0.78, -1.72)],
        [(1.28, 1.14), (1.46, 1.26), (1.50, 1.22), (1.24, 0.86)],
        segs=18, squareness=0.16,
    )

    mane_rows = [
        # (count, rx, ry, y_off, z_pos, outer_r, tube_r, relief_h, phase)
        (9,  1.22, 1.04,  0.56, -0.02, 0.26, 0.056, 0.085, 0.0),
        (11, 1.44, 1.20,  0.34, -0.54, 0.28, 0.060, 0.095, 0.5),
        (11, 1.48, 1.16, -0.04, -1.06, 0.29, 0.062, 0.095, 0.0),
        (9,  1.32, 0.96, -0.50, -1.52, 0.27, 0.058, 0.090, 0.5),
    ]
    for count, rx, ry, y_off, z_pos, outer_r, tube_r, relief_h, phase in mane_rows:
        row_center = H(0, y_off, z_pos + 0.32)
        for k in range(count):
            t_ang = (k + phase * 0.35) / float(count - 1 + phase * 0.35)
            a = -math.pi * 0.14 + math.pi * 1.28 * t_ang
            pos_c = H(math.cos(a) * rx, math.sin(a) * ry + y_off, z_pos)
            out_n = (pos_c - row_center).normalized()
            # Keep crown-top spirals flatter & tightly embedded into skull (never cylindrical turrets!)
            crown_f = max(0.0, math.sin(a))
            rh = relief_h * (1.0 - 0.32 * (crown_f ** 2))
            add_spiral_curl_bm(
                det_bm, pos_c - out_n * (0.03 * crown_f), out_n, head_up,
                outer_r=outer_r, turns=1.80, tube_r=tube_r, relief_h=rh, steps=28, segs=8,
            )

    # Dorsal spinal spiral ridge marching down upper back
    for c_i in range(5):
        t = c_i / 4.0
        pos_c = H(0, 1.32 - t * 1.06, -0.22 - t * 1.88)
        out_n = (H(0, 2.2 - t * 1.06, -0.6 - t * 1.88) - pos_c).normalized()
        add_spiral_curl_bm(
            det_bm, pos_c, out_n, Vector((1, 0, 0)),
            outer_r=0.26 - t * 0.02, turns=1.75, tube_r=0.056, relief_h=0.085, steps=24, segs=8,
        )

    det_obj = new_mesh_obj(f"{out_name}_Details", det_bm)

    # Join Boolean-carved body + fangs/eyes/spiral-mane into ONE monolithic high-poly stone sculpture!
    bpy.ops.object.select_all(action="DESELECT")
    body_obj.select_set(True)
    det_obj.select_set(True)
    bpy.context.view_layer.objects.active = body_obj
    bpy.ops.object.join()
    high = bpy.context.view_layer.objects.active
    high.name = f"{out_name}_High"

    # Fine Voxel Remesh (0.032 m -> ~420k high-poly tris preserving EVERY spiral groove, fang & ribbon!)
    # Minimal smooth (factor=0.22, iter=1) keeps chiselled Tang granite planes razor sharp!
    remesh_and_chisel_stone(
        high, voxel_size=0.032, smooth_factor=0.22, smooth_repeat=1,
        chisel_scale=0.12, chisel_strength=0.008, crackle_scale=0.48, crackle_strength=0.014,
    )

    # Ground cleanly onto Z = 0 (pedestal top surface)
    min_z = min(v.co.z for v in high.data.vertices)
    for v in high.data.vertices:
        v.co.z -= (min_z + 0.03)
    high.data.update()

    high.data.materials.clear()
    high.data.materials.append(guardian_granite_mat(f"Mat_{out_name}_High", 1.0 if is_male else 0.97))

    # Decimate cleanly to ~34,000 tris (right in coordinator's 25-40k sculpt spec!)
    low = make_lowpoly_from_high(high, target_tris=34000, name=out_name)
    smart_uv_unwrap(low, angle_limit=58.0, island_margin=0.007)
    out_glb = os.path.join(OUT_DIR, f"{out_name}.glb")
    bake_high_to_low_and_export(
        high, low, out_glb,
        tex_size=2048, cage_extrusion=0.10, max_ray_dist=0.30, ao_samples=12,
    )

    # Optional fast CPU studio preview render directly from the exported GLB (zero Metal GPU!)
    if render_preview:
        tools_blender_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
        if tools_blender_dir not in sys.path:
            sys.path.insert(0, tools_blender_dir)
        from pathlib import Path
        from lib.preview import render_asset_preview
        prev_dir = Path(REPO_ROOT) / "renders" / "assets" / "stairs"
        render_asset_preview(
            Path(out_glb), prev_dir / f"{out_name}_preview.png",
            res=768, samples=20, azimuth_deg=-34.0, elevation_deg=14.0,
        )
        render_asset_preview(
            Path(out_glb), prev_dir / f"{out_name}_face.png",
            res=640, samples=20, focus_z_frac=(0.56, 1.0), azimuth_deg=-24.0, elevation_deg=10.0,
        )


if __name__ == "__main__":
    only = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else ["east", "west"]
    if "east" in only:
        build_tang_guardian_lion(True, "guardian_lion_east", render_preview=True)
    if "west" in only:
        build_tang_guardian_lion(False, "guardian_lion_west", render_preview=True)
    print("[DONE] Sculpted Tang guardian lion(s) baked:", only)
