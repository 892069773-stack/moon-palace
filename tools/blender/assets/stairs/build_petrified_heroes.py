"""
Generate & Bake 5 Museum-Grade Pompeii-Cast Sculpted Petrified Climber GLBs (owner: @stairs).
Outputs in public/assets/stairs/:
  - petrified_hero_0.glb  (~14,000 tris, 2K->1K PBR: THE LAST ONE — collapsed forward onto
                           step 400 / Moon Plaza edge, gaunt clavicles/scapulae/ribcage under
                           clinging Tang tunic, recessed anguished face, tendons/knuckles & 5
                           splayed fingers pressing onto the summit slab!)
  - petrified_hero_1.glb  (~10,500 tris, 1K PBR: CLAWING UPWARD — hooded half-kneeling pilgrim
                           clawing both splayed hands high onto next tread, heavy gravity cloak)
  - petrified_hero_2.glb  (~10,500 tris, 1K PBR: KNEELING SUPPLICANT — arms flung skyward in
                           agony, RIGHT HAND BROKEN OFF at a jagged crystalline stone wrist stump!)
  - petrified_hero_3.glb  (~13,500 tris, 1K PBR: MOTHER LIFTING CHILD — kneeling Tang mother
                           with flowing gravity shawl lifting an anatomically sculpted reaching child)
  - petrified_hero_4.glb  (~10,500 tris, 1K PBR: CRAWLING FORWARD — prone climber dragging uphill
                           on elbows & splayed clawed fingers, heavy gravity robe draping steps)

Sculpt architecture (Pompeii-Cast Realism — ZERO skirts, bead-belts, ball-joints or open sockets):
  - Continuous watertight parallel-transport body & limb lofts (`add_curved_tube_bm`) from hip
    through knee/calf/ankle/heel/toes and shoulder through elbow/wrist/metacarpals/3-phalanx fingers
  - Readable skeletal/muscular landmarks: clavicles, SCM neck tendons, ribcage/scapulae/spine
    under wet-drapery clinging fabric, patellae, knuckles & dorsal hand tendons
  - True Blender Boolean-carved concave eye sockets & open gasping mouth cavities
  - Continuous thickened gravity-draped Tang cloth shells (`add_solid_cloth_shell_bm`) with
    deep catenary ridges & valleys pooling naturally with gravity
  - Fine voxel remesh (0.0095-0.011m) + minimal smooth -> 10.5-14k tris + CPU Cycles PBR bake

Safety:
  - Strictly acquires /tmp/moon_palace_blender.lock via _common.reset_scene()
  - Strictly CPU Cycles (ZERO Metal GPU)

Run sequentially:
  /Applications/Blender.app/Contents/MacOS/Blender -b --python tools/blender/assets/stairs/build_petrified_heroes.py -- 0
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
    add_ellipsoid_bm,
    add_loft_bm,
    add_curved_tube_bm,
    add_solid_cloth_shell_bm,
    boolean_carve,
    remesh_and_chisel_stone,
    make_stone_bake_material,
    make_lowpoly_from_high,
    smart_uv_unwrap,
    bake_high_to_low_and_export,
)

DEG = math.pi / 180.0


def pompei_stone_mat(name, tone=1.0, v3_detail=False):
    """Weathered Pompeii ash-limestone / pale Tang granite with sparse cracks & crevice lichen."""
    return make_stone_bake_material(
        name=name,
        base_col=(0.29 * tone, 0.305 * tone, 0.335 * tone),
        edge_col=(0.58 * tone, 0.61 * tone, 0.66 * tone) if v3_detail else (0.56 * tone, 0.59 * tone, 0.64 * tone),
        crevice_col=(0.032, 0.040, 0.054) if v3_detail else (0.042, 0.052, 0.068),
        moss_col=(0.062, 0.105, 0.082),
        moss_amount=0.26 if v3_detail else 0.30,
        rough_base=0.87 if v3_detail else 0.86,
        rough_edge=0.56 if v3_detail else 0.60,
        grain_scale=34.0 if v3_detail else 24.0,
        bump_strength=0.44 if v3_detail else 0.36,
        ao_dist=0.24 if v3_detail else 0.28,
    )


def add_local_ellipsoid_bm(bm, frame_m, local_center, local_radii, segs=12, rings=8):
    """Add an ellipsoid aligned strictly in `frame_m`'s local Three.js axes (zero world-axis skew!)."""
    tmp = bmesh.new()
    bmesh.ops.create_uvsphere(tmp, u_segments=segs, v_segments=rings, radius=1.0)
    cx, cy, cz = local_center
    rx, ry, rz = local_radii
    for v in tmp.verts:
        v.co = xpt(frame_m, cx + v.co.x * rx, cy + v.co.y * ry, cz + v.co.z * rz)
    bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)
    vmap = {v.index: bm.verts.new(v.co) for v in tmp.verts}
    for f in tmp.faces:
        try:
            bm.faces.new([vmap[v.index] for v in f.verts])
        except ValueError:
            pass
    tmp.free()


def P3(x, y_up, z_three):
    """Convert Three.js local (x, y_up, z_three) [-Z = uphill] -> Blender (x, -z_three, y_up)."""
    return Vector((x, -z_three, y_up))


def make_xf(pos_three, rot_deg=(0, 0, 0), parent=None):
    """Build 4x4 transform matrix in Three.js local FK rig space."""
    rot_m = Euler((rot_deg[0] * DEG, rot_deg[1] * DEG, rot_deg[2] * DEG), "XYZ").to_matrix().to_4x4()
    m = Matrix.Translation(Vector(pos_three)) @ rot_m
    if parent is not None:
        m = parent @ m
    return m


def xpt(m, x=0.0, y=0.0, z=0.0):
    v = m @ Vector((x, y, z))
    return P3(v.x, v.y, v.z)


def add_anatomical_hand(bm, wrist_m, side, s, splayed=True, v3_detail=False):
    """
    Sculpt an expressive Pompeii-cast stone hand with bony wrist, dorsal extensor tendons,
    defined knuckle ridge, and 5 CLEARLY SEPARATED splayed 3-phalanx curved clawing fingers!
    100% solid watertight tubes — ZERO ball joints, ZERO mitten fusion!
    """
    # Sculpted tapered palm & metacarpal arch
    palm_pts = [
        xpt(wrist_m, 0,  0.008 * s, 0.0),
        xpt(wrist_m, 0, -0.044 * s, -0.004 * s),
        xpt(wrist_m, 0, -0.088 * s, -0.010 * s),
    ]
    add_curved_tube_bm(
        bm, palm_pts,
        [(0.032 * s, 0.022 * s), (0.048 * s, 0.018 * s), (0.052 * s, 0.016 * s)],
        segs=12 if v3_detail else 10, squareness=0.28,
    )
    if v3_detail:
        # Bony ulnar wrist head + muscular thenar/hypothenar palm pads (identical envelope!)
        add_local_ellipsoid_bm(bm, wrist_m, (0.026 * side * s, 0.006 * s, 0.014 * s), (0.013 * s, 0.014 * s, 0.011 * s), segs=10, rings=7)
        add_local_ellipsoid_bm(bm, wrist_m, (-0.024 * side * s, -0.042 * s, -0.014 * s), (0.022 * s, 0.032 * s, 0.016 * s), segs=10, rings=7)

    # 4 dorsal metacarpal tendons + knuckles + widely separated THICKENED classical stone fingers
    # (diameter >= 2.4cm pre-remesh, fingertip >= 2.0cm so ZERO thorny needle-spikes ever form!)
    finger_specs = [
        # (x_off, len1, len2, len3, curl1, curl2, curl3, r_base)
        (-0.044, 0.046, 0.032, 0.024, 0.010, 0.024, 0.040, 0.0132),  # index
        (-0.015, 0.052, 0.036, 0.026, 0.011, 0.026, 0.044, 0.0138),  # middle
        ( 0.015, 0.048, 0.033, 0.024, 0.010, 0.024, 0.040, 0.0130),  # ring
        ( 0.043, 0.038, 0.026, 0.020, 0.008, 0.020, 0.034, 0.0120),  # pinky
    ]
    for fx, l1, l2, l3, c1, c2, c3, rb in finger_specs:
        sp = (1.55 if splayed else 0.65) * fx * side
        p_tend = xpt(wrist_m, fx * side * 0.72 * s, -0.022 * s, 0.011 * s)
        p_knuc = xpt(wrist_m, fx * side * s, -0.086 * s, 0.002 * s)
        p_p1 = xpt(wrist_m, (fx * side + sp * 0.28) * s, -(0.086 + l1) * s, -c1 * s)
        p_p2 = xpt(wrist_m, (fx * side + sp * 0.50) * s, -(0.086 + l1 + l2 * 0.90) * s, -c2 * s)
        p_tip = xpt(wrist_m, (fx * side + sp * 0.68) * s, -(0.086 + l1 + l2 * 0.90 + l3 * 0.75) * s, -c3 * s)

        add_curved_tube_bm(
            bm, [p_tend, p_knuc, p_p1, p_p2, p_tip],
            [rb * 0.80 * s, rb * (1.20 if v3_detail else 1.12) * s, rb * 1.02 * s, rb * 0.94 * s, rb * 0.80 * s],
            segs=10 if v3_detail else 8, squareness=0.18 if v3_detail else 0.14,
        )
        if v3_detail:
            # Crisp straining dorsal extensor tendon cord from wrist to MCP knuckle + PIP joint ridge
            add_curved_tube_bm(
                bm,
                [xpt(wrist_m, fx * side * 0.45 * s, -0.005 * s, 0.018 * s),
                 xpt(wrist_m, fx * side * 0.82 * s, -0.048 * s, 0.018 * s),
                 xpt(wrist_m, fx * side * s, -0.085 * s, 0.014 * s)],
                [0.0062 * s, 0.0068 * s, 0.0092 * s],
                segs=7, squareness=0.22,
            )
            add_local_ellipsoid_bm(bm, wrist_m, ((fx * side + sp * 0.28) * s, -(0.086 + l1) * s, (-c1 + 0.004) * s), (rb * 1.05 * s, rb * 0.85 * s, rb * 0.95 * s), segs=8, rings=6)

    # Opposed muscular stone thumb (thickened, never needle-thin!)
    t_pts = [
        xpt(wrist_m, -0.034 * side * s, -0.016 * s, -0.006 * s),
        xpt(wrist_m, -0.068 * side * s, -0.052 * s, -0.016 * s),
        xpt(wrist_m, -0.092 * side * s, -0.088 * s, -0.032 * s),
        xpt(wrist_m, -0.102 * side * s, -0.116 * s, -0.048 * s),
    ]
    add_curved_tube_bm(
        bm, t_pts,
        [0.0165 * s, 0.0148 * s, 0.0132 * s, 0.0112 * s],
        segs=10 if v3_detail else 8, squareness=0.16 if v3_detail else 0.14,
    )


def add_anatomical_head_and_cutters(bm, cut_bm, head_m, neck_m, chest_m, s, hair_style="topknot", v3_detail=False):
    """
    Sculpt an anatomically haunting Pompeii-cast head with varied historical Tang silhouettes
    (`topknot`, `tousled`, `chignon`, `shawl_back`, `hood`) — NEVER 5 identical egg-hoods!
    """
    # 1. Cranium + facial skull + jaw taper (continuous loft, NOT an egg!)
    skull_pts = [
        xpt(head_m, 0, -0.095 * s, -0.042 * s),  # chin / mandible base
        xpt(head_m, 0, -0.040 * s, -0.022 * s),  # jaw / lower cheeks
        xpt(head_m, 0,  0.020 * s,  0.002 * s),  # cheekbones / mid-skull
        xpt(head_m, 0,  0.088 * s,  0.008 * s if v3_detail else 0.016 * s),  # fuller classical forehead dome
        xpt(head_m, 0,  0.145 * s,  0.016 * s if v3_detail else 0.020 * s),  # crown top
    ]
    skull_rads = [
        (0.044 * s, 0.046 * s),
        (0.072 * s, 0.084 * s if v3_detail else 0.086 * s),
        (0.084 * s if v3_detail else 0.086 * s, 0.098 * s if v3_detail else 0.104 * s),
        (0.084 * s, 0.098 * s if v3_detail else 0.102 * s),
        (0.056 * s, 0.068 * s),
    ]
    add_curved_tube_bm(bm, skull_pts, skull_rads, segs=16 if v3_detail else 14, squareness=0.18)

    # Prominent supraorbital brow ridge, sharp nasal bridge, sculpted eyelids, cheekbones & parted lips!
    # Classical Pompeii weathered-stone realism — ZERO bowling-ball drill holes, ZERO visor shelf!
    if v3_detail:
        # Flush anatomical supraorbital brow arch tapering smoothly into forehead & temples
        add_curved_tube_bm(
            bm,
            [xpt(head_m, -0.058 * s, 0.038 * s, -0.072 * s),
             xpt(head_m, -0.028 * s, 0.044 * s, -0.091 * s),
             xpt(head_m,  0.000 * s, 0.041 * s, -0.093 * s),
             xpt(head_m,  0.028 * s, 0.044 * s, -0.091 * s),
             xpt(head_m,  0.058 * s, 0.038 * s, -0.072 * s)],
            [0.012 * s, 0.014 * s, 0.014 * s, 0.014 * s, 0.012 * s], segs=9, squareness=0.24,
        )
        # Refined classical Tang straight nasal bridge & sculpted tip
        add_curved_tube_bm(
            bm,
            [xpt(head_m, 0, 0.040 * s, -0.092 * s), xpt(head_m, 0, 0.000 * s, -0.114 * s), xpt(head_m, 0, -0.015 * s, -0.094 * s)],
            [0.013 * s, 0.011 * s, 0.013 * s], segs=8, squareness=0.28,
        )
        # Crisp sculpted upper & lower parted stone lips framing the carved open-mouth shadow!
        add_curved_tube_bm(
            bm,
            [xpt(head_m, -0.025 * s, -0.036 * s, -0.084 * s), xpt(head_m, 0, -0.032 * s, -0.098 * s), xpt(head_m, 0.025 * s, -0.036 * s, -0.084 * s)],
            [0.0075 * s, 0.0095 * s, 0.0075 * s], segs=8, squareness=0.22,
        )
        add_curved_tube_bm(
            bm,
            [xpt(head_m, -0.023 * s, -0.055 * s, -0.082 * s), xpt(head_m, 0, -0.057 * s, -0.096 * s), xpt(head_m, 0.023 * s, -0.055 * s, -0.082 * s)],
            [0.008 * s, 0.010 * s, 0.008 * s], segs=8, squareness=0.22,
        )
        add_local_ellipsoid_bm(bm, head_m, (0, -0.080 * s, -0.082 * s), (0.027 * s, 0.022 * s, 0.022 * s), segs=10, rings=8)
    else:
        add_curved_tube_bm(
            bm,
            [xpt(head_m, -0.064 * s, 0.044 * s, -0.082 * s), xpt(head_m, 0, 0.040 * s, -0.094 * s), xpt(head_m, 0.064 * s, 0.044 * s, -0.082 * s)],
            [0.017 * s, 0.021 * s, 0.017 * s], segs=8, squareness=0.30,
        )
        # Classical straight nasal bridge & subtle nostrils
        add_curved_tube_bm(
            bm,
            [xpt(head_m, 0, 0.040 * s, -0.092 * s), xpt(head_m, 0, 0.002 * s, -0.114 * s), xpt(head_m, 0, -0.014 * s, -0.098 * s)],
            [0.015 * s, 0.013 * s, 0.015 * s], segs=8, squareness=0.28,
        )
        # Sculpted parted stone lips & defined chin (tragic silent Pompeii breath — NOT a dark O-hole!)
        add_curved_tube_bm(
            bm,
            [xpt(head_m, -0.026 * s, -0.036 * s, -0.090 * s), xpt(head_m, 0, -0.032 * s, -0.100 * s), xpt(head_m, 0.026 * s, -0.036 * s, -0.090 * s)],
            [0.008 * s, 0.010 * s, 0.008 * s], segs=7, squareness=0.22,
        )
        add_curved_tube_bm(
            bm,
            [xpt(head_m, -0.024 * s, -0.056 * s, -0.088 * s), xpt(head_m, 0, -0.058 * s, -0.097 * s), xpt(head_m, 0.024 * s, -0.056 * s, -0.088 * s)],
            [0.009 * s, 0.011 * s, 0.009 * s], segs=7, squareness=0.22,
        )
        add_ellipsoid_bm(bm, (0.028 * s, 0.026 * s, 0.024 * s), center=xpt(head_m, 0, -0.082 * s, -0.082 * s), segs=10, rings=8)

    # Prominent cheekbones, subtle closed/weathered stone eyelids & tense SCM neck tendons!
    for sx in (-1, 1):
        if v3_detail:
            # V3 Pompeii Classical Carving: crisp almond orbital eye-socket hollows tucked cleanly under the brow
            # (100% separated left/right, readable depth in front 3/4, ZERO cheek dimples, ZERO bowling-ball holes!)
            add_local_ellipsoid_bm(
                cut_bm, head_m,
                (sx * 0.031 * s, 0.018 * s, -0.096 * s),
                (0.020 * s, 0.012 * s, 0.019 * s),
                segs=12, rings=8,
            )
            # Subtle nasal alar wing framing nostril bridge
            add_local_ellipsoid_bm(bm, head_m, (sx * 0.013 * s, -0.010 * s, -0.098 * s), (0.009 * s, 0.007 * s, 0.009 * s), segs=8, rings=6)
            # Refined flush zygomatic cheekbone & clean classical jawline
            add_curved_tube_bm(
                bm,
                [xpt(head_m, sx * 0.026 * s, -0.004 * s, -0.086 * s),
                 xpt(head_m, sx * 0.058 * s,  0.004 * s, -0.058 * s),
                 xpt(head_m, sx * 0.068 * s, -0.048 * s, -0.018 * s)],
                [0.016 * s, 0.019 * s, 0.017 * s], segs=10, squareness=0.18,
            )
        else:
            # Weathered closed eyelids nestled naturally in the shadowed orbital recess under the brow
            add_ellipsoid_bm(bm, (0.019 * s, 0.015 * s, 0.012 * s), center=xpt(head_m, sx * 0.032 * s, 0.018 * s, -0.086 * s), segs=8, rings=6)
            # Zygomatic cheekbone & jawline contour
            add_curved_tube_bm(
                bm,
                [xpt(head_m, sx * 0.026 * s, -0.004 * s, -0.092 * s), xpt(head_m, sx * 0.064 * s, 0.006 * s, -0.064 * s), xpt(head_m, sx * 0.072 * s, -0.048 * s, -0.020 * s)],
                [0.021 * s, 0.024 * s, 0.021 * s], segs=8, squareness=0.20,
            )
        # Sculpted sternocleidomastoid (SCM) neck tendon straining from behind ear to sternum!
        add_curved_tube_bm(
            bm,
            [xpt(head_m, sx * 0.056 * s, -0.015 * s, 0.024 * s), xpt(neck_m, sx * 0.040 * s, 0.01 * s, -0.036 * s), xpt(chest_m, sx * 0.022 * s, 0.115 * s, -0.082 * s)],
            [0.018 * s, 0.021 * s, 0.017 * s], segs=9 if v3_detail else 7, squareness=0.20 if v3_detail else 0.18,
        )

    if v3_detail:
        # Carved narrow anguished open-mouth shadow recess strictly between the parted lips (no throat hole!)
        add_local_ellipsoid_bm(
            cut_bm, head_m,
            (0.0, -0.045 * s, -0.095 * s),
            (0.019 * s, 0.009 * s, 0.020 * s),
            segs=12, rings=8,
        )

    # Sculpted ears on bare-headed pilgrims so side/back silhouettes read unmistakably human!
    if hair_style != "hood":
        for sx in (-1, 1):
            add_ellipsoid_bm(bm, (0.016 * s, 0.022 * s, 0.034 * s), center=xpt(head_m, sx * 0.084 * s, 0.008 * s, 0.012 * s), segs=8, rings=6)

    if hair_style == "hood":
        # Seamless deep Tang pilgrim cowl hood (used ONLY on crawling hero_4 — not cloned across all 5!)
        nu, nv = 17, 9
        grid = []
        for iv in range(nv):
            v = iv / float(nv - 1)
            row = []
            for iu in range(nu):
                u = -1.0 + 2.0 * (iu / float(nu - 1))
                ang = u * math.pi * 0.72
                rad_x = (0.114 + 0.022 * math.sin(v * math.pi)) * s
                rad_y = (0.128 + 0.014 * math.sin(v * math.pi)) * s
                fold = math.cos(u * math.pi * 3.0) * 0.010 * s * math.sin(v * math.pi)
                lx = math.sin(ang) * (rad_x + fold)
                ly = 0.028 * s + math.cos(ang) * (rad_y + fold) - (v ** 1.4) * 0.16 * s
                lz = -0.078 * s + v * 0.21 * s + abs(u) * 0.022 * s
                p_head = xpt(head_m, lx, ly, lz)
                if v > 0.42:
                    t_sh = (v - 0.42) / 0.58
                    w_sh = t_sh * t_sh * (3.0 - 2.0 * t_sh)
                    col_x = math.sin(u * math.pi * 0.62) * 0.19 * s
                    col_y = 0.06 * s - t_sh * 0.10 * s
                    col_z = 0.08 * s * math.cos(u * math.pi * 0.62) - 0.02 * s * (1.0 - math.cos(u * math.pi * 0.62))
                    p_sh = xpt(chest_m, col_x, col_y, col_z)
                    p_head = p_head.lerp(p_sh, w_sh)
                row.append(p_head)
            grid.append(row)
        add_solid_cloth_shell_bm(bm, grid, thickness=max(0.026, 0.030 * s))
        cowl_pts = []
        for k in range(17):
            a = (k / 16.0) * math.tau
            cowl_pts.append(xpt(chest_m, math.cos(a) * 0.165 * s, 0.065 * s - math.sin(a) * 0.035 * s, math.sin(a) * 0.115 * s))
        add_curved_tube_bm(bm, cowl_pts, [(0.034 * s, 0.042 * s)] * len(cowl_pts), segs=8, squareness=0.20, cap_ends=False, smooth_subs=0)
    elif hair_style == "shawl_back":
        # Bare anguished upturned head with draped cloth cowl fallen back around neck & clavicles!
        add_curved_tube_bm(
            bm,
            [xpt(head_m, 0, 0.04 * s, 0.045 * s), xpt(head_m, 0, 0.10 * s, 0.055 * s)],
            [(0.088 * s, 0.095 * s), (0.072 * s, 0.078 * s)],
            segs=12, squareness=0.12,
        )
        # Sculpted fallen-back cowl collar pooling naturally behind nape & over collarbones
        shawl_pts = []
        for k in range(17):
            a = (k / 16.0) * math.tau
            shawl_pts.append(xpt(chest_m, math.cos(a) * 0.185 * s, 0.055 * s - math.sin(a) * 0.045 * s, math.sin(a) * 0.125 * s + 0.02 * s))
        add_curved_tube_bm(bm, shawl_pts, [(0.042 * s, 0.052 * s)] * len(shawl_pts), segs=10, squareness=0.22, cap_ends=False, smooth_subs=0)
    elif hair_style == "chignon":
        # Sculpted Tang high chignon hair bun (高髻) + smooth swept hair mass (for Mother!)
        add_ellipsoid_bm(bm, (0.092 * s, 0.102 * s, 0.094 * s), center=xpt(head_m, 0, 0.068 * s, 0.030 * s), segs=12, rings=8)
        add_curved_tube_bm(
            bm,
            [xpt(head_m, 0, 0.115 * s, 0.032 * s), xpt(head_m, 0, 0.175 * s, 0.048 * s), xpt(head_m, 0, 0.215 * s, 0.038 * s)],
            [(0.054 * s, 0.056 * s), (0.062 * s, 0.062 * s), (0.036 * s, 0.038 * s)],
            segs=12, squareness=0.14,
        )
    elif hair_style == "tousled":
        # Bare wind-swept Tang pilgrim hair streaming back from temples & nape
        add_ellipsoid_bm(bm, (0.090 * s, 0.100 * s, 0.092 * s), center=xpt(head_m, 0, 0.062 * s, 0.028 * s), segs=12, rings=8)
        for sx in (-0.045, 0.0, 0.045):
            add_curved_tube_bm(
                bm,
                [xpt(head_m, sx * s, 0.08 * s, 0.06 * s), xpt(head_m, sx * 1.1 * s, 0.00 * s, 0.11 * s), xpt(neck_m, sx * 0.9 * s, -0.02 * s, 0.10 * s)],
                [0.032 * s, 0.028 * s, 0.018 * s], segs=8, squareness=0.16,
            )
    else:
        # 'topknot': Historical Tang bound male scholar/pilgrim topknot (发髻) & hairband
        add_ellipsoid_bm(bm, (0.088 * s, 0.098 * s, 0.090 * s), center=xpt(head_m, 0, 0.064 * s, 0.026 * s), segs=12, rings=8)
        add_curved_tube_bm(
            bm,
            [xpt(head_m, 0, 0.120 * s, 0.028 * s), xpt(head_m, 0, 0.168 * s, 0.042 * s), xpt(head_m, 0, 0.192 * s, 0.052 * s)],
            [(0.044 * s, 0.046 * s), (0.048 * s, 0.048 * s), (0.030 * s, 0.032 * s)],
            segs=12 if v3_detail else 10, squareness=0.14,
        )
        if v3_detail:
            # Sculpted swept Tang hair strands gathered cleanly from forehead/temples into bound topknot
            # + subtle cloth hair-tie collar & restrained stone hairpin bar (strictly inside head envelope!)
            for ang_deg in (-62, -38, -16, 0, 16, 38, 62):
                a = math.radians(ang_deg)
                p0 = xpt(head_m, math.sin(a) * 0.076 * s, 0.074 * s - abs(math.sin(a)) * 0.026 * s, -math.cos(a) * 0.074 * s + 0.012 * s)
                p1 = xpt(head_m, math.sin(a) * 0.078 * s, 0.118 * s - abs(math.sin(a)) * 0.016 * s, 0.008 * s + abs(math.sin(a)) * 0.020 * s)
                p2 = xpt(head_m, math.sin(a) * 0.030 * s, 0.144 * s, 0.036 * s)
                add_curved_tube_bm(bm, [p0, p1, p2], [0.011 * s, 0.013 * s, 0.010 * s], segs=6, squareness=0.18)
            # Swept nape hair locks along back of skull
            for sx in (-0.046, -0.022, 0.0, 0.022, 0.046):
                add_curved_tube_bm(
                    bm,
                    [xpt(head_m, sx * s, 0.132 * s, 0.052 * s),
                     xpt(head_m, sx * 1.15 * s, 0.052 * s, 0.098 * s),
                     xpt(head_m, sx * 0.95 * s, -0.026 * s, 0.088 * s)],
                    [0.012 * s, 0.015 * s, 0.011 * s], segs=6, squareness=0.18,
                )
            # Bound hair-tie band around base of topknot + restrained Tang horizontal wooden/stone pin
            tie_pts = [
                xpt(head_m, math.cos(k / 12.0 * math.tau) * 0.046 * s, 0.148 * s, 0.036 * s + math.sin(k / 12.0 * math.tau) * 0.046 * s)
                for k in range(13)
            ]
            add_curved_tube_bm(bm, tie_pts, [(0.009 * s, 0.009 * s)] * len(tie_pts), segs=6, squareness=0.25, cap_ends=False, smooth_subs=0)
            add_curved_tube_bm(
                bm,
                [xpt(head_m, -0.068 * s, 0.158 * s, 0.042 * s), xpt(head_m, 0.068 * s, 0.158 * s, 0.042 * s)],
                [0.008 * s, 0.008 * s], segs=6, squareness=0.20,
            )


def add_closed_tube_shell_bm(bm, ring_grid, thickness=0.028):
    """
    Build a 100% SEAMLESS CLOSED-360° open-hem double-walled cloth shell from `ring_grid[nv][nu]`
    (periodic in `u`! ZERO vertical overlap seam, ZERO vertical abdomen fin, ZERO pinholes!).
    """
    nv = len(ring_grid)
    nu = len(ring_grid[0])
    outer_pts = []
    inner_pts = []
    for iv in range(nv):
        c = sum(ring_grid[iv], Vector((0, 0, 0))) / float(nu)
        o_row, i_row = [], []
        for iu in range(nu):
            p = ring_grid[iv][iu]
            rn = (p - c)
            if rn.length < 1e-5:
                rn = Vector((1, 0, 0))
            rn.normalize()
            o_row.append(p + rn * (thickness * 0.5))
            i_row.append(p - rn * (thickness * 0.5))
        outer_pts.append(o_row)
        inner_pts.append(i_row)

    tmp = bmesh.new()
    vo = [[tmp.verts.new(p) for p in row] for row in outer_pts]
    vi = [[tmp.verts.new(p) for p in row] for row in inner_pts]
    for iv in range(nv - 1):
        for iu in range(nu):
            niu = (iu + 1) % nu
            try:
                tmp.faces.new((vo[iv][iu], vo[iv][niu], vo[iv + 1][niu], vo[iv + 1][iu]))
            except ValueError:
                pass
            try:
                tmp.faces.new((vi[iv][iu], vi[iv + 1][iu], vi[iv + 1][niu], vi[iv][niu]))
            except ValueError:
                pass
    # Stitch top tuck edge (iv = 0) and bottom sculpted hem (iv = nv - 1) watertight!
    for iu in range(nu):
        niu = (iu + 1) % nu
        try:
            tmp.faces.new((vo[0][iu], vi[0][iu], vi[0][niu], vo[0][niu]))
        except ValueError:
            pass
        try:
            tmp.faces.new((vo[nv - 1][iu], vo[nv - 1][niu], vi[nv - 1][niu], vi[nv - 1][iu]))
        except ValueError:
            pass
    bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)
    vmap = {v.index: bm.verts.new(v.co) for v in tmp.verts}
    for f in tmp.faces:
        try:
            bm.faces.new([vmap[v.index] for v in f.verts])
        except ValueError:
            pass
    tmp.free()


def add_clinging_tunic_drape(bm, chest_m, spine_m, pelvis_m, l_hip_m, r_hip_m, l_knee_m, r_knee_m,
                             l_ank_m, r_ank_m, s, robe_to_floor=True, v3_detail=False):
    """
    Sculpt ONE continuous, SEAMLESS 360° Pompeii wet-drapery Tang robe flowing organically from
    ribcage/waist over hips, thighs & knees all the way down to the grounded shins/ankles/floor —
    ZERO vertical abdomen fin, ZERO surfboard back-cape, ZERO truncated mid-thigh bell-skirt!
    """
    p_l_knee = xpt(l_knee_m)
    p_r_knee = xpt(r_knee_m)
    p_l_ank = xpt(l_ank_m)
    p_r_ank = xpt(r_ank_m)
    p_pelv = xpt(pelvis_m)
    p_sp = xpt(spine_m)
    p_ch = xpt(chest_m)
    knee_mid = (p_l_knee + p_r_knee) * 0.5
    ank_mid = (p_l_ank + p_r_ank) * 0.5
    # Ground plane Z defined by lowest actual knee or ankle!
    ground_z = min(p_l_knee.z, p_r_knee.z, p_l_ank.z, p_r_ank.z) - 0.02 * s
    # Target lower hem center: flows past knees down toward shins/ground!
    hem_mid = knee_mid.lerp(ank_mid, 0.55) if robe_to_floor else knee_mid.lerp(ank_mid, 0.28 if v3_detail else 0.32)
    if robe_to_floor:
        hem_mid = Vector((hem_mid.x, hem_mid.y, max(ground_z, hem_mid.z - 0.14 * s)))

    nv, nu = (18, 36) if v3_detail else (11, 24)
    ring_grid = []
    for iv in range(nv):
        v = iv / float(nv - 1)
        if v < 0.22:
            t = v / 0.22
            c = p_ch.lerp(p_sp, 0.45 + 0.55 * t)
            # Smoothly buried inside ribcage core -> ZERO abrupt waist shelf!
            rx = (0.115 + 0.032 * t) * s
            rz = (0.095 + 0.028 * t) * s
        elif v < 0.45:
            t = (v - 0.22) / 0.23
            c = p_sp.lerp(p_pelv, t)
            rx = (0.147 + 0.024 * t) * s
            rz = (0.123 + 0.022 * t) * s
        elif v < 0.76:
            t = (v - 0.45) / 0.31
            c = p_pelv.lerp(knee_mid, t)
            knee_spread = (p_r_knee - p_l_knee).length * 0.5
            rx = max(0.171 * s, 0.171 * s + (knee_spread + (0.044 if v3_detail else 0.062) * s - 0.171 * s) * (t ** 0.85))
            rz = (0.145 + (0.030 if v3_detail else 0.048) * (t ** 0.9)) * s
        else:
            t = (v - 0.76) / 0.24
            c = knee_mid.lerp(hem_mid, t)
            knee_spread = (p_r_knee - p_l_knee).length * 0.5
            base_rx = max(0.171 * s, knee_spread + (0.044 if v3_detail else 0.062) * s)
            if v3_detail and not robe_to_floor:
                # Taper clinging wet-drapery hem snugly around thighs/knees (eliminates open hollow pipe cavity!)
                rx = base_rx * (1.0 - 0.34 * t)
                rz = (0.165 * (1.0 - 0.36 * t)) * s
            else:
                # Soft graceful floor-pooling flare around grounded shins/knees (NOT a bell-tube cut-off!)
                rx = base_rx + (0.085 if robe_to_floor else 0.028) * s * t
                rz = (0.193 + (0.095 if robe_to_floor else 0.025) * t) * s

        # Local frame along robe spine
        if iv < nv - 1:
            vn = (iv + 1) / float(nv - 1)
            if vn < 0.22:
                c_next = p_ch.lerp(p_sp, 0.45 + 0.55 * (vn / 0.22))
            elif vn < 0.45:
                c_next = p_sp.lerp(p_pelv, (vn - 0.22) / 0.23)
            elif vn < 0.76:
                c_next = p_pelv.lerp(knee_mid, (vn - 0.45) / 0.31)
            else:
                c_next = knee_mid.lerp(hem_mid, (vn - 0.76) / 0.24)
            ax = c_next - c
        else:
            ax = hem_mid - knee_mid
        if ax.length < 1e-4:
            ax = Vector((0, 0, -1))
        ax.normalize()
        r_vec = (xpt(pelvis_m, 1, 0, 0) - p_pelv)
        r_vec = r_vec - ax * r_vec.dot(ax)
        if r_vec.length < 1e-4:
            r_vec = Vector((1, 0, 0))
        r_vec.normalize()
        f_vec = ax.cross(r_vec).normalized()

        row = []
        for iu in range(nu):
            # Strictly periodic 0..2pi (ZERO overlapping seam -> ZERO vertical abdomen fin!)
            a = (iu / float(nu)) * math.tau
            if v3_detail:
                # Deep multi-scale classical Pompeii wet-drapery catenary tension pleats!
                w1 = math.sin(a * 4.0 + v * 3.6 + 0.35)
                w2 = math.cos(a * 7.0 - v * 4.8 + 0.9)
                w3 = math.sin(a * 11.0 + v * 6.2)
                ridge = (abs(w1) * 0.022 - 0.008 + w2 * 0.013 + w3 * 0.0065) * s * (0.12 + 0.88 * (v ** 0.95))
                fold = ridge
                hem_shift = ax * ((math.sin(a * 3.0 + 0.6) * 0.042 + math.cos(a * 5.0) * 0.020) * s * (v ** 2.2))
            else:
                # Organic diagonal wet-drapery tension folds wrapping around hips & thighs!
                w1 = math.sin(a * 3.0 + v * 2.4 + 0.4)
                w2 = math.cos(a * 5.0 - v * 3.1)
                w3 = math.sin(a * 2.0 + 0.9)
                fold = (w1 * 0.020 + w2 * 0.011 + w3 * 0.012) * s * (0.06 + 0.94 * (v ** 1.1))
                hem_shift = ax * ((math.sin(a * 2.0 + 0.6) * 0.036 + math.cos(a * 3.0) * 0.018) * s * (v ** 2.4))
            pt = c + r_vec * (math.cos(a) * (rx + fold)) + f_vec * (math.sin(a) * (rz + fold)) + hem_shift
            # Clamp cleanly to ground plane when floor-pooling so knees/hem rest solidly on the tread!
            if robe_to_floor and v > 0.65 and pt.z < ground_z:
                pt.z = ground_z + 0.004 * abs(math.sin(a * 3.0))
            row.append(pt)
        ring_grid.append(row)

    if v3_detail and not robe_to_floor:
        # 100% SOLID WATERTIGHT Pompeii wet-drapery Tang robe loft (ZERO hollow pipe cave, ZERO hem bake ray-misses!)
        add_loft_bm(bm, ring_grid, cap_start=True, cap_end=True)
    else:
        add_closed_tube_shell_bm(bm, ring_grid, thickness=max(0.024, (0.022 if v3_detail else 0.026) * s))

    # Sculpted draped cloth waist sash (ZERO bead spheres, ZERO sharp shelf!)
    sash_pts = []
    for k in range(21 if v3_detail else 17):
        a = (k / float(20 if v3_detail else 16)) * math.tau
        sash_pts.append(xpt(spine_m, math.cos(a) * 0.146 * s, -0.044 * s + math.sin(a * 2.0) * 0.012 * s, math.sin(a) * 0.122 * s))
    add_curved_tube_bm(bm, sash_pts, [(0.015 * s, 0.026 * s)] * len(sash_pts), segs=8 if v3_detail else 6, squareness=0.38, cap_ends=False, smooth_subs=0)
    if v3_detail:
        # Secondary diagonal cloth fold tucking into the waist sash (authentic Tang tunic drapery!)
        sash2 = [
            xpt(spine_m, math.cos(k / 20.0 * math.tau) * 0.152 * s, -0.068 * s + math.cos(k / 20.0 * math.tau * 3.0) * 0.010 * s, math.sin(k / 20.0 * math.tau) * 0.128 * s)
            for k in range(21)
        ]
        add_curved_tube_bm(bm, sash2, [(0.011 * s, 0.020 * s)] * len(sash2), segs=7, squareness=0.35, cap_ends=False, smooth_subs=0)


def build_pompeii_figure(bm, cut_bm, spec):
    """Build one complete anatomically sculpted Pompeii-cast human pilgrim into (bm, cut_bm)."""
    s = spec.get("scale", 1.0)
    v3_detail = bool(spec.get("v3Detail", False))
    pelvis_m = make_xf(spec.get("pelvis", (0, 0.56, 0)), spec.get("pelvisRot", (0, 0, 0)))
    spine_m = make_xf((0, 0.21 * s, 0), spec.get("spine", (0, 0, 0)), pelvis_m)
    chest_m = make_xf((0, 0.23 * s, 0), spec.get("chest", (0, 0, 0)), spine_m)
    neck_m = make_xf((0, 0.14 * s, 0), spec.get("neck", (0, 0, 0)), chest_m)
    head_m = make_xf((0, 0.12 * s, 0), spec.get("head", (0, 0, 0)), neck_m)

    # 1. Continuous Anatomical Torso Loft (pelvis -> lumbar -> ribcage -> broad chest -> neck -> skull!)
    torso_pts = [
        xpt(pelvis_m, 0, -0.05 * s, 0),
        xpt(pelvis_m, 0,  0.06 * s, 0),
        xpt(spine_m,  0,  0.00 * s, 0),
        xpt(chest_m,  0, -0.04 * s, 0),
        xpt(chest_m,  0,  0.08 * s, 0),
        xpt(neck_m,   0,  0.00 * s, 0),
        xpt(head_m,   0, -0.02 * s, 0),
    ]
    torso_rads = [
        (0.142 * s, 0.112 * s),
        (0.148 * s, 0.118 * s),
        (0.128 * s, 0.105 * s),
        (0.158 * s, 0.122 * s),
        (0.172 * s, 0.115 * s),
        (0.068 * s, 0.066 * s),
        (0.058 * s, 0.058 * s),
    ]
    add_curved_tube_bm(bm, torso_pts, torso_rads, segs=20 if v3_detail else 16, squareness=0.22)

    # Readable skeletal landmarks: CLAVICLES (collarbones), SCAPULAE (shoulder blades) & RIBCAGE ARCH!
    p_lsh = xpt(chest_m, -0.20 * s, 0.045 * s, 0)
    p_rsh = xpt(chest_m, +0.20 * s, 0.045 * s, 0)
    for side in (-1, 1):
        # Prominent clavicle ridge arching from sternum notch to shoulder tip
        add_curved_tube_bm(
            bm,
            [xpt(chest_m, side * 0.02 * s, 0.095 * s, -0.096 * s), xpt(chest_m, side * 0.11 * s, 0.088 * s, -0.082 * s), xpt(chest_m, side * 0.195 * s, 0.068 * s, -0.015 * s)],
            [0.020 * s, 0.024 * s, 0.026 * s], segs=10 if v3_detail else 8, squareness=0.25,
        )
        # Sculpted pectoral / ribcage contour under clinging Tang crossover lapel
        add_curved_tube_bm(
            bm,
            [xpt(chest_m, side * 0.03 * s, 0.02 * s, -0.105 * s), xpt(chest_m, side * 0.11 * s, 0.01 * s, -0.102 * s), xpt(chest_m, side * 0.175 * s, 0.03 * s, -0.045 * s)],
            [0.038 * s, 0.044 * s, 0.036 * s], segs=10 if v3_detail else 8, squareness=0.20,
        )
        if v3_detail:
            # V3 Anatomical Flat Scapula Ridge + Trapezius + Latissimus & Ribcage Tension (ZERO egg-knobs on upper back!)
            # Upper trapezius sweep from occiput/nape cleanly to acromion shoulder tip
            add_curved_tube_bm(
                bm,
                [xpt(neck_m, side * 0.026 * s, 0.02 * s, 0.048 * s),
                 xpt(chest_m, side * 0.088 * s, 0.092 * s, 0.045 * s),
                 xpt(chest_m, side * 0.178 * s, 0.062 * s, 0.010 * s)],
                [0.026 * s, 0.034 * s, 0.032 * s], segs=10, squareness=0.16,
            )
            # Subtle flat triangular scapular spine ridge & medial blade flush against the ribcage!
            add_curved_tube_bm(
                bm,
                [xpt(chest_m, side * 0.054 * s, 0.056 * s, 0.096 * s),
                 xpt(chest_m, side * 0.118 * s, 0.052 * s, 0.084 * s),
                 xpt(chest_m, side * 0.172 * s, 0.048 * s, 0.036 * s)],
                [(0.014 * s, 0.010 * s), (0.018 * s, 0.012 * s), (0.016 * s, 0.012 * s)], segs=8, squareness=0.28,
            )
            add_curved_tube_bm(
                bm,
                [xpt(chest_m, side * 0.052 * s, 0.052 * s, 0.096 * s),
                 xpt(chest_m, side * 0.072 * s, -0.024 * s, 0.094 * s),
                 xpt(chest_m, side * 0.118 * s, -0.048 * s, 0.082 * s)],
                [(0.014 * s, 0.010 * s), (0.016 * s, 0.010 * s), (0.018 * s, 0.012 * s)], segs=8, squareness=0.22,
            )
            # Strained latissimus + erector spinae framing a crisp central thoracic spinal furrow
            add_curved_tube_bm(
                bm,
                [xpt(chest_m, side * 0.038 * s, 0.062 * s, 0.094 * s),
                 xpt(spine_m, side * 0.036 * s, 0.018 * s, 0.092 * s),
                 xpt(pelvis_m, side * 0.042 * s, 0.042 * s, 0.086 * s)],
                [(0.030 * s, 0.024 * s), (0.028 * s, 0.022 * s), (0.034 * s, 0.026 * s)], segs=10, squareness=0.14,
            )
            # Subtle lateral ribcage arches visible beneath gaunt flank
            for r_off in (-0.025, -0.065):
                add_curved_tube_bm(
                    bm,
                    [xpt(chest_m, side * 0.145 * s, r_off * s, 0.025 * s),
                     xpt(chest_m, side * 0.135 * s, (r_off - 0.015) * s, -0.048 * s),
                     xpt(chest_m, side * 0.068 * s, (r_off - 0.024) * s, -0.096 * s)],
                    [0.014 * s, 0.015 * s, 0.012 * s], segs=7, squareness=0.18,
                )
        else:
            # Subtle anatomically blended shoulder blade (scapula) & erector spinae back muscles
            # (smoothly integrated into back ribcage — NEVER protruding sausage hooks!)
            add_ellipsoid_bm(
                bm, (0.052 * s, 0.068 * s, 0.028 * s),
                center=xpt(chest_m, side * 0.088 * s, 0.018 * s, 0.090 * s),
                rot=(0.0, side * 0.18, 0.0),
                segs=10, rings=8,
            )
            add_curved_tube_bm(
                bm,
                [xpt(chest_m, side * 0.042 * s, 0.06 * s, 0.092 * s), xpt(spine_m, side * 0.038 * s, 0.02 * s, 0.086 * s), xpt(pelvis_m, side * 0.044 * s, 0.04 * s, 0.082 * s)],
                [0.034 * s, 0.032 * s, 0.036 * s], segs=8, squareness=0.14,
            )

    if v3_detail:
        # Subtle straining C7 / thoracic vertebral spine bumps down the center back furrow
        for vy in (0.092, 0.048, 0.004, -0.042):
            add_local_ellipsoid_bm(bm, chest_m, (0.0, vy * s, 0.096 * s), (0.011 * s, 0.014 * s, 0.012 * s), segs=8, rings=6)

    # Folded Tang crossover collar lapel (交领右衽) tucked cleanly flush across chest (ZERO protruding abdomen fin!)
    add_curved_tube_bm(
        bm,
        [xpt(chest_m, -0.078 * s, 0.098 * s, -0.076 * s), xpt(chest_m, 0.01 * s, 0.015 * s, -0.106 * s), xpt(spine_m, 0.065 * s, 0.025 * s, -0.094 * s)],
        [(0.014 * s, 0.020 * s), (0.015 * s, 0.020 * s), (0.012 * s, 0.018 * s)], segs=7, squareness=0.45,
    )
    add_curved_tube_bm(
        bm,
        [xpt(chest_m, +0.078 * s, 0.098 * s, -0.076 * s), xpt(chest_m, -0.01 * s, 0.025 * s, -0.102 * s)],
        [(0.014 * s, 0.020 * s), (0.013 * s, 0.018 * s)], segs=7, squareness=0.45,
    )

    # 2. Anatomical Head & Varied Tang Hair / Cowl Silhouette
    add_anatomical_head_and_cutters(bm, cut_bm, head_m, neck_m, chest_m, s, hair_style=spec.get("hair", "topknot"), v3_detail=v3_detail)

    # 3. Continuous Anatomical Arms (shoulder -> bicep -> elbow -> forearm -> wrist -> hand/broken stump!)
    broken_hand = spec.get("brokenHand")  # None | 'l' | 'r'
    for side, tag, sh_k, el_k in [(-1, "l", "lShoulder", "lElbow"), (1, "r", "rShoulder", "rElbow")]:
        sh_m = make_xf((side * 0.205 * s, 0.042 * s, 0), spec.get(sh_k, (30, 0, side * 12)), chest_m)
        el_m = make_xf((0, -0.295 * s, 0), spec.get(el_k, (22, 0, 0)), sh_m)
        wr_m = make_xf((0, -0.270 * s, 0), (0, 0, 0), el_m)

        is_broken = (broken_hand == tag)
        # ONE continuous arm tube (NO ball joints, NO open sockets!)
        arm_pts = [
            xpt(chest_m, side * 0.145 * s, 0.048 * s, 0),
            xpt(sh_m, 0, -0.02 * s, 0),
            xpt(sh_m, 0, -0.15 * s, 0),
            xpt(el_m, 0,  0.00 * s, 0),
            xpt(el_m, 0, -0.12 * s, 0),
            xpt(wr_m, 0,  0.02 * s if is_broken else 0.0, 0),
        ]
        arm_rads = [
            (0.068 * s, 0.066 * s),
            (0.066 * s, 0.064 * s),
            (0.056 * s, 0.054 * s),
            (0.048 * s, 0.046 * s),
            (0.046 * s, 0.042 * s),
            (0.030 * s, 0.026 * s),
        ]
        add_curved_tube_bm(bm, arm_pts, arm_rads, segs=14 if v3_detail else 12, squareness=0.16)
        if v3_detail:
            # Strained deltoid cap + taut brachioradialis/extensor forearm muscle contour
            add_local_ellipsoid_bm(bm, sh_m, (side * 0.016 * s, -0.042 * s, 0.008 * s), (0.054 * s, 0.072 * s, 0.052 * s), segs=10, rings=8)
            add_curved_tube_bm(
                bm,
                [xpt(el_m, side * 0.012 * s, 0.015 * s, 0.020 * s),
                 xpt(el_m, side * 0.016 * s, -0.095 * s, 0.024 * s),
                 xpt(wr_m, side * 0.008 * s, 0.035 * s, 0.014 * s)],
                [0.024 * s, 0.028 * s, 0.015 * s], segs=8, squareness=0.18,
            )

        # Fitted clinging Tang upper-arm tunic sleeve hugging the upper arm cleanly (ZERO bat-wing loop!)
        if spec.get("sleeves", True):
            p_s0 = xpt(sh_m, 0, -0.02 * s, 0)
            p_e0 = xpt(el_m, 0, -0.02 * s, 0)
            p_m0 = (p_s0 + p_e0) * 0.5
            drape_g = Vector((0, 0, -0.034 * s))
            add_curved_tube_bm(
                bm, [p_s0, p_m0 + drape_g * 0.85, p_e0 + drape_g * 0.65, xpt(el_m, 0, -0.06 * s, 0)],
                [(0.066 * s, 0.062 * s), (0.068 * s, 0.058 * s), (0.058 * s, 0.050 * s), (0.046 * s, 0.042 * s)],
                segs=10, squareness=0.18,
            )

        if is_broken:
            # ONE clean non-overlapping tilted box cutter creating a crisp jagged diagonal stone fracture
            # right above the right wrist (#124: "one broken-off hand"!) — ZERO overlapping cutter risk!
            cut_pos = xpt(wr_m, 0, -0.042 * s, 0)
            add_box_bm(cut_bm, (0.16 * s, 0.16 * s, 0.12 * s), center=cut_pos, rot=(0.55, -0.45, 0.30))
        else:
            add_anatomical_hand(bm, wr_m, side, s, splayed=spec.get("splayedHands", True), v3_detail=v3_detail)

        if tag == "l":
            l_wr_m = wr_m
        else:
            r_wr_m = wr_m

    # 4. Continuous Anatomical Legs (hip -> thigh -> patella -> calf -> SOLID ankle -> heel -> toes!)
    leg_mats = {}
    for side, tag, hip_k, knee_k in [(-1, "l", "lHip", "lKnee"), (1, "r", "rHip", "rKnee")]:
        hip_m = make_xf((side * 0.108 * s, -0.03 * s, 0), spec.get(hip_k, (72, 0, side * 8)), pelvis_m)
        knee_m = make_xf((0, -0.40 * s, 0), spec.get(knee_k, (-98, 0, 0)), hip_m)
        ank_m = make_xf((0, -0.39 * s, 0), (0, 0, 0), knee_m)
        leg_mats[tag] = (hip_m, knee_m, ank_m)

        # Natural anatomical foot angle: toes point downward/trailing when prone, or forward when kneeling
        toe_z = -0.145 * s if not spec.get("trailingFeet", False) else -0.065 * s
        toe_y = -0.048 * s if not spec.get("trailingFeet", False) else -0.135 * s
        leg_pts = [
            xpt(pelvis_m, side * 0.095 * s, 0.0, 0.0),
            xpt(hip_m, 0, -0.14 * s, 0),
            xpt(hip_m, 0, -0.30 * s, 0),
            xpt(knee_m, 0, 0.00 * s, -0.015 * s),   # sculpted patella prominence
            xpt(knee_m, 0, -0.15 * s, 0.018 * s),   # gastrocnemius calf fullness
            xpt(knee_m, 0, -0.30 * s, 0.004 * s),
            xpt(ank_m,  0,  0.00 * s, 0.010 * s),   # solid bony ankle & heel transition
            xpt(ank_m,  0, toe_y * 0.55, toe_z * 0.45),
            xpt(ank_m,  0, toe_y, toe_z),           # sculpted toes gripping/trailing step
        ]
        leg_rads = [
            (0.094 * s, 0.092 * s),
            (0.088 * s, 0.088 * s),
            (0.072 * s, 0.074 * s),
            (0.062 * s, 0.064 * s),
            (0.062 * s, 0.068 * s),
            (0.045 * s, 0.046 * s),
            (0.042 * s, 0.048 * s),
            (0.044 * s, 0.036 * s),
            (0.040 * s, 0.024 * s),
        ]
        add_curved_tube_bm(bm, leg_pts, leg_rads, segs=12, squareness=0.14)

    # 5. Seamless 360° Clinging Tang Robe Drapery reaching ALL THE WAY down to grounded knees/shins/floor!
    #    ZERO surfboard back-capes, ZERO vertical abdomen fins, ZERO truncated mid-thigh bell-skirts!
    if spec.get("robeDrape", True):
        add_clinging_tunic_drape(
            bm, chest_m, spine_m, pelvis_m,
            leg_mats["l"][0], leg_mats["r"][0], leg_mats["l"][1], leg_mats["r"][1],
            leg_mats["l"][2], leg_mats["r"][2], s,
            robe_to_floor=spec.get("robeToFloor", True),
            v3_detail=v3_detail,
        )

    return {
        "l_palm_three": (l_wr_m @ Vector((0, -0.055 * s, 0))),
        "r_palm_three": (r_wr_m @ Vector((0, -0.055 * s, 0))),
        "chest_three": (chest_m @ Vector((0, 0, 0))),
    }


def bake_pompeii_hero(out_name, specs, target_tris, tex_size=2048, voxel_size=0.0095, tone=1.0,
                      preview_az=148.0, preview_el=18.0, back_preview=False, face_preview=False, render_preview=True):
    reset_scene(use_gpu=False)
    v3_detail = any(bool(sp.get("v3Detail", False)) for sp in specs)
    bm = bmesh.new()
    cut_bm = bmesh.new()
    prev_anchors = None
    for sp in specs:
        # Support dynamic hand-grip lock for multi-figure casts (e.g. Mother firmly cradling Child!)
        if sp.get("attachToPrevHands") and prev_anchors is not None:
            l_p = prev_anchors["l_palm_three"]
            r_p = prev_anchors["r_palm_three"]
            grip_mid = (l_p + r_p) * 0.5
            cs = sp.get("scale", 0.56)
            # Child chest sits at pelvis.y + 0.40*cs, so place child pelvis directly below mother's palms
            # so mother's hands grip firmly around the child's lower ribcage / waist with 100% contact!
            sp = dict(sp)
            sp["pelvis"] = (grip_mid.x, grip_mid.y - 0.24 * cs, grip_mid.z - 0.03 * cs)
        prev_anchors = build_pompeii_figure(bm, cut_bm, sp)

    high = new_mesh_obj(f"{out_name}_High", bm)
    # First coarse unite remesh so Boolean carving of eye sockets, gasping mouth & broken wrist is 100% crisp!
    rem0 = high.modifiers.new("PreBoolRemesh", "REMESH")
    rem0.mode = "VOXEL"
    rem0.voxel_size = voxel_size * (1.28 if v3_detail else 1.40)
    rem0.use_smooth_shade = True
    apply_all_modifiers(high)

    if len(cut_bm.verts) > 0:
        boolean_carve(high, cut_bm, name="CarvePompeiiFeatures")
    else:
        cut_bm.free()

    if len(high.data.vertices) < 4000:
        raise RuntimeError(f"{out_name}: mesh collapsed after boolean ({len(high.data.vertices)} verts)!")

    # Final fine Pompeii stone sculpt voxel remesh + subtle ash-granite pitting & chipped edges!
    remesh_and_chisel_stone(
        high, voxel_size=voxel_size, smooth_factor=0.18 if v3_detail else 0.20, smooth_repeat=1,
        chisel_scale=0.048 if v3_detail else 0.055, chisel_strength=0.0026 if v3_detail else 0.0030,
        crackle_scale=0.19 if v3_detail else 0.22, crackle_strength=0.0046 if v3_detail else 0.0052,
    )

    # Ground cleanly onto Blender Z = 0 (Three.js Y = 0)
    min_z = min(v.co.z for v in high.data.vertices)
    for v in high.data.vertices:
        v.co.z -= min_z
    high.data.update()

    # Log exact glTF Y-up bounding envelope (x_gltf = x, y_gltf = z, z_gltf = -y)
    xs = [v.co.x for v in high.data.vertices]
    ys = [v.co.y for v in high.data.vertices]
    zs = [v.co.z for v in high.data.vertices]
    print(
        f"[BOUNDS] {out_name} (glTF Y-up): "
        f"min=[{min(xs):.4f}, {min(zs):.4f}, {-max(ys):.4f}] "
        f"max=[{max(xs):.4f}, {max(zs):.4f}, {-min(ys):.4f}] "
        f"high_verts={len(high.data.vertices):,}"
    )

    high.data.materials.clear()
    high.data.materials.append(pompei_stone_mat(f"Mat_{out_name}_High", tone, v3_detail=v3_detail))

    low = make_lowpoly_from_high(high, target_tris=target_tris, name=out_name)
    smart_uv_unwrap(low, angle_limit=58.0, island_margin=0.008)
    out_glb = os.path.join(OUT_DIR, f"{out_name}.glb")
    bake_high_to_low_and_export(
        high, low, out_glb,
        tex_size=tex_size, cage_extrusion=0.042 if v3_detail else 0.045, max_ray_dist=0.14,
        ao_samples=12, cavity_strength=0.38 if v3_detail else 0.30,
    )

    if render_preview:
        tools_blender_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
        if tools_blender_dir not in sys.path:
            sys.path.insert(0, tools_blender_dir)
        from pathlib import Path
        from lib.preview import render_asset_preview
        prev_dir = Path(REPO_ROOT) / "renders" / "assets" / "stairs"
        # Front-3/4 preview (facing climbers' faces, chests, hands & broken wrist / child embrace!)
        render_asset_preview(
            Path(out_glb), prev_dir / f"{out_name}_preview.png",
            res=720 if v3_detail else 680, samples=20 if v3_detail else 18, azimuth_deg=preview_az, elevation_deg=preview_el,
        )
        if back_preview:
            render_asset_preview(
                Path(out_glb), prev_dir / f"{out_name}_back.png",
                res=680 if v3_detail else 600, samples=18 if v3_detail else 16, azimuth_deg=preview_az - 145.0, elevation_deg=preview_el + 4.0,
            )
        if face_preview:
            # Close front-uphill facial 3/4 view looking straight into Hero 0's carved eyes, nose, lips & hair!
            render_asset_preview(
                Path(out_glb), prev_dir / f"{out_name}_face.png",
                res=720, samples=20, azimuth_deg=168.0, elevation_deg=14.0,
            )


def build_all():
    # Accept both legacy positional form (`-- 0`) and requested form (`-- --only 0`).
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    if "--only" in args:
        only_i = args.index("--only")
        if only_i + 1 >= len(args):
            raise SystemExit("ERROR: --only requires a hero index (0-4)")
        only = [args[only_i + 1]]
    elif args:
        only = args
    else:
        only = ["0", "1", "2", "3", "4"]

    invalid = [value for value in only if value not in {"0", "1", "2", "3", "4"}]
    if invalid:
        raise SystemExit(f"ERROR: invalid hero index(es): {', '.join(invalid)}")

    # HERO 0 V3: THE LAST ONE (Summit Hero at Step 400 — 28,000 tris, 1024px PBR!)
    # Museum-grade Pompeii cast: Boolean-carved orbital eye sockets, parted anguished lips & jugular hollow,
    # swept Tang hair strands + bound topknot, anatomically flat scapulae + thoracic spine furrow + clavicles,
    # strained deltoids/forearms/dorsal hand tendons & 5 splayed fingers, deep Pompeii wet-drapery Tang robe!
    # Preserves EXACT pose & glTF bounding envelope so cu_last_one_front & stairsMid_4k stay 100% locked!
    if "0" in only:
        bake_pompeii_hero("petrified_hero_0", [{
            "scale": 1.14,
            "v3Detail": True,
            "pelvis": (0, 0.28, 0.56),
            "pelvisRot": (-70, 0, 4),
            "spine": (-4, 0, 0),
            "chest": (18, -6, 0),
            "head": (52, -8, 0),
            "lShoulder": (164, 0, 12),
            "lElbow": (8, 0, 0),
            "rShoulder": (74, 0, -34),
            "rElbow": (58, 0, 0),
            "lHip": (16, 0, 12),
            "lKnee": (-24, 0, 0),
            "rHip": (48, 0, -16),
            "rKnee": (-86, 0, 0),
            "trailingFeet": True,
            "splayedHands": True,
            "hair": "topknot",
            "robeDrape": True,
            "robeToFloor": False,
            "sleeves": True,
        }], target_tris=28000, tex_size=1024, voxel_size=0.0068, tone=1.05, preview_az=132.0, preview_el=24.0, back_preview=True, face_preview=True)

    # HERO 1: ASYMMETRIC CLAWING CLIMBER (Foreground Hero — 10,500 tris, 1K PBR)
    # Bare tousled head tilted uphill, ONE arm lunging high uphill & ONE hand bracing lower step
    # (dynamic asymmetric climbing silhouette — NOT another hooded V-arm clone!), grounded floor-length tunic!
    if "1" in only:
        bake_pompeii_hero("petrified_hero_1", [{
            "scale": 1.0,
            "pelvis": (0, 0.50, 0.14),
            "pelvisRot": (-44, 0, 5),
            "spine": (-8, 6, 0),
            "chest": (14, -8, 0),
            "head": (44, -10, 0),
            "lShoulder": (158, 0, 16),
            "lElbow": (14, 0, 0),
            "rShoulder": (66, 0, -26),
            "rElbow": (52, 0, 0),
            "lHip": (84, 0, 12),
            "lKnee": (-102, 0, 0),
            "rHip": (44, 0, -12),
            "rKnee": (-88, 0, 0),
            "splayedHands": True,
            "hair": "tousled",
            "robeDrape": True,
            "robeToFloor": True,
            "sleeves": True,
        }], target_tris=10500, tex_size=1024, voxel_size=0.0095, tone=1.00, preview_az=144.0, preview_el=18.0, back_preview=True)

    # HERO 2: KNEELING SUPPLICANT — WITH ONE BROKEN-OFF HAND (#124!) (10,500 tris, 1K PBR)
    # Bare upturned face with fallen-back shawl cowl collar, kneeling solidly on floor-pooling robe
    # (ZERO surfboard cape, ZERO vertical abdomen fin!), right forearm snapped diagonally above wrist!
    if "2" in only:
        bake_pompeii_hero("petrified_hero_2", [{
            "scale": 1.0,
            "pelvis": (0, 0.54, 0),
            "pelvisRot": (4, 0, 0),
            "spine": (8, 0, 0),
            "chest": (12, 0, 0),
            "head": (48, 0, 0),
            "lShoulder": (152, 0, 28),
            "lElbow": (16, 0, 0),
            "rShoulder": (146, 0, -30),
            "rElbow": (18, 0, 0),
            "lHip": (84, 0, 14),
            "lKnee": (-120, 0, 0),
            "rHip": (80, 0, -14),
            "rKnee": (-116, 0, 0),
            "brokenHand": "r",
            "splayedHands": True,
            "hair": "shawl_back",
            "robeDrape": True,
            "robeToFloor": True,
            "sleeves": True,
        }], target_tris=10500, tex_size=1024, voxel_size=0.0095, tone=0.98, preview_az=148.0, preview_el=16.0, back_preview=True)

    # HERO 3: MOTHER LIFTING CHILD (Emotional 2-Figure Pompeii Cast — 13,500 tris, 1K PBR)
    # Bare head w/ Tang high chignon bun, full floor-pooling draped Tang skirt (ZERO back-cape board,
    # ZERO abdomen fin!), both hands locked firmly around reaching child's ribcage/waist!
    if "3" in only:
        bake_pompeii_hero("petrified_hero_3", [
            {
                "scale": 1.0,
                "pelvis": (0, 0.54, 0),
                "pelvisRot": (-4, 0, 0),
                "spine": (6, 0, 0),
                "chest": (10, 0, 0),
                "head": (44, 0, 0),
                "lShoulder": (128, 0, 10),
                "lElbow": (24, 0, 24),
                "rShoulder": (128, 0, -10),
                "rElbow": (24, 0, -24),
                "lHip": (84, 0, 16),
                "lKnee": (-122, 0, 0),
                "rHip": (78, 0, -16),
                "rKnee": (-116, 0, 0),
                "splayedHands": False,
                "hair": "chignon",
                "robeDrape": True,
                "robeToFloor": True,
                "sleeves": True,
            },
            {
                "attachToPrevHands": True,
                "scale": 0.58,
                "pelvisRot": (-8, 0, 0),
                "spine": (4, 0, 0),
                "chest": (12, 0, 0),
                "head": (36, 0, 0),
                "lShoulder": (152, 0, 32),
                "lElbow": (16, 0, 0),
                "rShoulder": (154, 0, -32),
                "rElbow": (16, 0, 0),
                "lHip": (44, 0, 16),
                "lKnee": (-64, 0, 0),
                "rHip": (30, 0, -14),
                "rKnee": (-52, 0, 0),
                "splayedHands": True,
                "hair": "topknot",
                "robeDrape": True,
                "robeToFloor": False,
                "sleeves": False,
            },
        ], target_tris=13500, tex_size=1024, voxel_size=0.0095, tone=1.02, preview_az=146.0, preview_el=14.0, back_preview=True)

    # HERO 4: COLLAPSED / CRAWLING HOODED PILGRIM (Prone Pompeii Hero — 10,500 tris, 1K PBR)
    # ONLY hooded cast out of 5; low horizontal crawl hugging the steps, full trailing robe & legs
    # grounded cleanly onto the tread (ZERO mid-thigh bell cut-off, ZERO flat back-board!)
    if "4" in only:
        bake_pompeii_hero("petrified_hero_4", [{
            "scale": 1.0,
            "pelvis": (0, 0.34, 0.34),
            "pelvisRot": (-70, 0, -5),
            "spine": (-6, -6, 0),
            "chest": (14, 6, 0),
            "head": (40, 16, 0),
            "lShoulder": (150, 0, 18),
            "lElbow": (18, 0, 0),
            "rShoulder": (74, 0, -38),
            "rElbow": (64, 0, 0),
            "lHip": (64, 0, 16),
            "lKnee": (-96, 0, 0),
            "rHip": (40, 0, -16),
            "rKnee": (-82, 0, 0),
            "trailingFeet": True,
            "splayedHands": True,
            "hair": "hood",
            "robeDrape": True,
            "robeToFloor": True,
            "sleeves": True,
        }], target_tris=10500, tex_size=1024, voxel_size=0.0095, tone=0.96, preview_az=136.0, preview_el=22.0, back_preview=True)

    print("[DONE] Pompeii-cast petrified hero GLBs baked:", only)


if __name__ == "__main__":
    build_all()
