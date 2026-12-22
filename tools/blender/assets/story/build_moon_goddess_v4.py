"""
Moon Goddess V4 — Deterministic Solo-CPU Blender 5.2.1 Sculpt, PBR Bake & Export
================================================================================
Owner: @story (V4 Character Overhaul #160)

Outputs:
    public/assets/story/moon_goddess_v4.glb     (~25k tris, 1024px BaseColor + Normal + ORM + Emissive)
    renders/assets/story/moon_goddess_v4_front.png
    renders/assets/story/moon_goddess_v4_face.png
    renders/assets/story/moon_goddess_v4_back.png

Safety:
    - Exclusive OS flock via tools/blender/lib/lock.py (/tmp/moon_palace_blender.lock)
    - Cycles CPU ONLY (scene.cycles.device = 'CPU')
    - SCULPT_VOXEL_SIZE = 0.009 (>= 0.0085 16 GB M4 safety budget)

Coordinate Contract:
    - Modeled in Blender Z-up, feet at z = 0, face pointing -Y, pooling train toward +Y.
    - Classical 8-head Tang celestial proportion: head center at z = 3.24, graceful 15cm
      swan neck, shoulders at z = 2.91, high waist at z = 2.48, total crown crest ~3.74m.
    - Exported via orient_and_ground_for_three(..., flip_front_minus_y_to_minus_z=True)
      so Three.js Y-up has feet at y = 0, face pointing local -Z (world +Z via facing=Math.PI),
      and court train pooling local +Z (world -Z).
"""

import math
import os
import sys
import tempfile
import time

import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "..", "..", ".."))
BLENDER_DIR = os.path.join(REPO_ROOT, "tools", "blender")

for p in (SCRIPT_DIR, BLENDER_DIR):
    if p not in sys.path:
        sys.path.insert(0, p)

from lib.lock import blender_exclusive_lock
from _story_bake import (
    clear_scene,
    setup_cycles_metal,
    set_smooth_weighted,
    join_objects,
    decimate_to_target,
    smart_uv_unwrap,
    bake_pbr_to_material,
    orient_and_ground_for_three,
    export_glb,
)

SCULPT_VOXEL_SIZE = 0.009
TARGET_TRIS = 25200
BAKE_SIZE = 1024

HEAD_CENTER = (0.0, -0.042, 3.240)
HEAD_TILT_RAD = math.radians(-6.0)


# -----------------------------------------------------------------------------
# Procedural Rich PBR Materials (baked cleanly to 1024px BaseColor/Normal/ORM)
# -----------------------------------------------------------------------------

def _new_bsdf_mat(name):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (640, 0)
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (280, 0)
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    tex_coord = nt.nodes.new("ShaderNodeTexCoord")
    tex_coord.location = (-920, 0)
    return mat, nt, bsdf, tex_coord


def make_silk_material():
    """
    Pale celadon-silver Tang silk (unclipped linear <= 0.72 so folds & pleats read crisply):
    Height gradient, fine woven silk micro-bump, and silver cloud-scroll brocade hem border.
    """
    mat, nt, bsdf, tc = _new_bsdf_mat("V4_SilverCeladonSilk")

    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Object"], sep.inputs["Vector"])

    map_h = nt.nodes.new("ShaderNodeMapRange")
    map_h.inputs["From Min"].default_value = 0.0
    map_h.inputs["From Max"].default_value = 2.92
    nt.links.new(sep.outputs["Z"], map_h.inputs["Value"])

    noise_w = nt.nodes.new("ShaderNodeTexNoise")
    noise_w.inputs["Scale"].default_value = 44.0
    noise_w.inputs["Detail"].default_value = 6.0
    noise_w.inputs["Roughness"].default_value = 0.56
    nt.links.new(tc.outputs["Object"], noise_w.inputs["Vector"])

    wave_v = nt.nodes.new("ShaderNodeTexWave")
    wave_v.wave_type = "BANDS"
    wave_v.bands_direction = "X"
    wave_v.inputs["Scale"].default_value = 30.0
    wave_v.inputs["Distortion"].default_value = 2.0
    wave_v.inputs["Detail"].default_value = 3.0
    nt.links.new(tc.outputs["Object"], wave_v.inputs["Vector"])

    # Cool glacial celadon-silver hem -> luminous pale moon-silver bodice (strictly unclipped!)
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = (0.36, 0.48, 0.61, 1.0)
    e_mid = ramp.color_ramp.elements.new(0.45)
    e_mid.color = (0.49, 0.59, 0.71, 1.0)
    ramp.color_ramp.elements[1].position = 1.0
    ramp.color_ramp.elements[1].color = (0.61, 0.68, 0.77, 1.0)
    nt.links.new(map_h.outputs["Result"], ramp.inputs["Fac"])

    # Delicate silver brocade hem scroll band (z in 0.05..0.30)
    hem_lo = nt.nodes.new("ShaderNodeMapRange")
    hem_lo.inputs["From Min"].default_value = 0.03
    hem_lo.inputs["From Max"].default_value = 0.09
    nt.links.new(sep.outputs["Z"], hem_lo.inputs["Value"])

    hem_hi = nt.nodes.new("ShaderNodeMapRange")
    hem_hi.inputs["From Min"].default_value = 0.30
    hem_hi.inputs["From Max"].default_value = 0.16
    nt.links.new(sep.outputs["Z"], hem_hi.inputs["Value"])

    hem_band = nt.nodes.new("ShaderNodeMath")
    hem_band.operation = "MULTIPLY"
    nt.links.new(hem_lo.outputs["Result"], hem_band.inputs[0])
    nt.links.new(hem_hi.outputs["Result"], hem_band.inputs[1])

    brocade_pat = nt.nodes.new("ShaderNodeTexWave")
    brocade_pat.wave_type = "BANDS"
    brocade_pat.bands_direction = "DIAGONAL"
    brocade_pat.inputs["Scale"].default_value = 14.0
    brocade_pat.inputs["Distortion"].default_value = 5.5
    brocade_pat.inputs["Detail"].default_value = 4.0
    nt.links.new(tc.outputs["Object"], brocade_pat.inputs["Vector"])

    hem_mask = nt.nodes.new("ShaderNodeMath")
    hem_mask.operation = "MULTIPLY"
    nt.links.new(hem_band.outputs["Value"], hem_mask.inputs[0])
    nt.links.new(brocade_pat.outputs["Fac"], hem_mask.inputs[1])

    mix_weave = nt.nodes.new("ShaderNodeMix")
    mix_weave.data_type = "RGBA"
    mix_weave.inputs["Factor"].default_value = 0.10
    nt.links.new(ramp.outputs["Color"], mix_weave.inputs["A"])
    nt.links.new(noise_w.outputs["Color"], mix_weave.inputs["B"])

    mix_hem = nt.nodes.new("ShaderNodeMix")
    mix_hem.data_type = "RGBA"
    mix_hem.inputs["B"].default_value = (0.75, 0.82, 0.90, 1.0)
    nt.links.new(hem_mask.outputs["Value"], mix_hem.inputs["Factor"])
    nt.links.new(mix_weave.outputs["Result"], mix_hem.inputs["A"])
    nt.links.new(mix_hem.outputs["Result"], bsdf.inputs["Base Color"])

    rgh_map = nt.nodes.new("ShaderNodeMapRange")
    rgh_map.inputs["To Min"].default_value = 0.56
    rgh_map.inputs["To Max"].default_value = 0.68
    nt.links.new(noise_w.outputs["Fac"], rgh_map.inputs["Value"])
    nt.links.new(rgh_map.outputs["Result"], bsdf.inputs["Roughness"])

    met_mul = nt.nodes.new("ShaderNodeMath")
    met_mul.operation = "MULTIPLY"
    met_mul.inputs[1].default_value = 0.26
    nt.links.new(hem_mask.outputs["Value"], met_mul.inputs[0])
    nt.links.new(met_mul.outputs["Value"], bsdf.inputs["Metallic"])

    bump_mix = nt.nodes.new("ShaderNodeMath")
    bump_mix.operation = "MULTIPLY_ADD"
    bump_mix.inputs[1].default_value = 0.45
    nt.links.new(wave_v.outputs["Fac"], bump_mix.inputs[0])
    nt.links.new(noise_w.outputs["Fac"], bump_mix.inputs[2])

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.14
    bump.inputs["Distance"].default_value = 0.004
    nt.links.new(bump_mix.outputs["Value"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_indigo_brocade_material():
    """Deep nocturnal indigo-silver silk brocade for 交领 lapels, 云肩 trim & high-waist sash."""
    mat, nt, bsdf, tc = _new_bsdf_mat("V4_IndigoBrocade")

    wave = nt.nodes.new("ShaderNodeTexWave")
    wave.inputs["Scale"].default_value = 18.0
    wave.inputs["Distortion"].default_value = 4.2
    nt.links.new(tc.outputs["Object"], wave.inputs["Vector"])

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.22
    ramp.color_ramp.elements[0].color = (0.055, 0.095, 0.195, 1.0)
    ramp.color_ramp.elements[1].position = 0.82
    ramp.color_ramp.elements[1].color = (0.25, 0.38, 0.54, 1.0)
    nt.links.new(wave.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])

    bsdf.inputs["Roughness"].default_value = 0.52
    bsdf.inputs["Metallic"].default_value = 0.20

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.18
    bump.inputs["Distance"].default_value = 0.003
    nt.links.new(wave.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_skin_material():
    """Smooth matte-satin pale ivory-moon porcelain skin for neck, upper chest & hands."""
    mat, nt, bsdf, tc = _new_bsdf_mat("V4_IvoryJadeSkin")
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 28.0
    noise.inputs["Detail"].default_value = 4.0
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])

    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.inputs["A"].default_value = (0.64, 0.68, 0.75, 1.0)
    mix.inputs["B"].default_value = (0.58, 0.62, 0.70, 1.0)
    mul = nt.nodes.new("ShaderNodeMath")
    mul.operation = "MULTIPLY"
    mul.inputs[1].default_value = 0.14
    nt.links.new(noise.outputs["Fac"], mul.inputs[0])
    nt.links.new(mul.outputs["Value"], mix.inputs["Factor"])
    nt.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])

    bsdf.inputs["Roughness"].default_value = 0.64
    bsdf.inputs["Metallic"].default_value = 0.01
    return mat


def make_porcelain_face_material(head_center=HEAD_CENTER, head_tilt_rad=HEAD_TILT_RAD):
    """
    Razor-sharp procedural classical Tang porcelain portrait shader aligned 1:1 with
    the 3D sculpted orbital hollows, eyelids, nose bridge & cupid's-bow lips, backed by
    a dedicated ~350x470px UV portrait island inside the 1024x1024 atlas!
    """
    mat, nt, bsdf, tc = _new_bsdf_mat("V4_PorcelainFace")

    sub_c = nt.nodes.new("ShaderNodeVectorMath")
    sub_c.operation = "SUBTRACT"
    sub_c.inputs[1].default_value = head_center
    nt.links.new(tc.outputs["Object"], sub_c.inputs[0])

    rot_x = nt.nodes.new("ShaderNodeVectorRotate")
    rot_x.rotation_type = "X_AXIS"
    rot_x.inputs["Angle"].default_value = -head_tilt_rad
    nt.links.new(sub_c.outputs["Vector"], rot_x.inputs["Vector"])

    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(rot_x.outputs["Vector"], sep.inputs["Vector"])

    def m_op(op, a, b=None, clamp=False):
        n = nt.nodes.new("ShaderNodeMath")
        n.operation = op
        n.use_clamp = clamp
        if isinstance(a, (int, float)):
            n.inputs[0].default_value = float(a)
        else:
            nt.links.new(a, n.inputs[0])
        if b is not None:
            if isinstance(b, (int, float)):
                n.inputs[1].default_value = float(b)
            else:
                nt.links.new(b, n.inputs[1])
        return n.outputs["Value"]

    def m_smooth(val, fmin, fmax, tmin=0.0, tmax=1.0):
        n = nt.nodes.new("ShaderNodeMapRange")
        n.interpolation_type = "SMOOTHSTEP"
        n.clamp = True
        n.inputs["From Min"].default_value = fmin
        n.inputs["From Max"].default_value = fmax
        n.inputs["To Min"].default_value = tmin
        n.inputs["To Max"].default_value = tmax
        nt.links.new(val, n.inputs["Value"])
        return n.outputs["Result"]

    def m_mix_col(fac, col_a, col_b):
        n = nt.nodes.new("ShaderNodeMix")
        n.data_type = "RGBA"
        n.clamp_factor = True
        nt.links.new(fac, n.inputs["Factor"])
        if isinstance(col_a, tuple):
            n.inputs["A"].default_value = col_a
        else:
            nt.links.new(col_a, n.inputs["A"])
        if isinstance(col_b, tuple):
            n.inputs["B"].default_value = col_b
        else:
            nt.links.new(col_b, n.inputs["B"])
        return n.outputs["Result"]

    px = sep.outputs["X"]
    py = sep.outputs["Y"]
    pz = sep.outputs["Z"]
    ax = m_op("ABSOLUTE", px)

    front_mask = m_smooth(py, -0.055, -0.105, 0.0, 1.0)

    # Base luminous porcelain tone + delicate cheek peach-lavender contour & jaw/neck depth
    cheek_dx = m_op("DIVIDE", m_op("SUBTRACT", ax, 0.064), 0.044)
    cheek_dz = m_op("DIVIDE", m_op("ADD", pz, 0.034), 0.040)
    cheek_d = m_op("SQRT", m_op("ADD", m_op("MULTIPLY", cheek_dx, cheek_dx), m_op("MULTIPLY", cheek_dz, cheek_dz)))
    cheek_fac = m_op("MULTIPLY", m_smooth(cheek_d, 1.0, 0.0, 0.0, 0.24), front_mask)
    col = m_mix_col(cheek_fac, (0.65, 0.69, 0.76, 1.0), (0.64, 0.54, 0.62, 1.0))

    # Subtle cool chin/under-jaw sculpting contour
    jaw_fac = m_op("MULTIPLY", m_smooth(pz, -0.120, -0.195, 0.0, 0.26), front_mask)
    col = m_mix_col(jaw_fac, col, (0.42, 0.47, 0.58, 1.0))

    # 1) Soft cool-indigo orbital socket depth beneath brow arch
    orb_dx = m_op("DIVIDE", m_op("SUBTRACT", ax, 0.044), 0.032)
    orb_dz = m_op("DIVIDE", m_op("SUBTRACT", pz, 0.003), 0.022)
    orb_d = m_op("SQRT", m_op("ADD", m_op("MULTIPLY", orb_dx, orb_dx), m_op("MULTIPLY", orb_dz, orb_dz)))
    orb_fac = m_op("MULTIPLY", m_smooth(orb_d, 1.0, 0.18, 0.0, 0.30), front_mask)
    col = m_mix_col(orb_fac, col, (0.42, 0.48, 0.61, 1.0))

    # Subtle nose-bridge side shading so her classical bridge reads refined at 2.7m!
    ns_dx = m_op("DIVIDE", m_op("SUBTRACT", ax, 0.016), 0.010)
    ns_dz = m_op("DIVIDE", m_op("ADD", pz, 0.022), 0.034)
    ns_d = m_op("SQRT", m_op("ADD", m_op("MULTIPLY", ns_dx, ns_dx), m_op("MULTIPLY", ns_dz, ns_dz)))
    ns_fac = m_op("MULTIPLY", m_smooth(ns_d, 1.0, 0.18, 0.0, 0.22), front_mask)
    col = m_mix_col(ns_fac, col, (0.46, 0.52, 0.63, 1.0))

    # 2) Crisp classical Tang willow-leaf eyebrows (远山眉)
    bx = m_op("DIVIDE", m_op("SUBTRACT", ax, 0.046), 0.033)
    bx2 = m_op("MULTIPLY", bx, bx)
    brow_arch = m_op("SUBTRACT", m_op("ADD", 0.030, m_op("MULTIPLY", 0.0115, m_op("SUBTRACT", 1.0, bx2))), m_op("MULTIPLY", 0.0045, bx))
    brow_dist = m_op("ABSOLUTE", m_op("SUBTRACT", pz, brow_arch))
    brow_x_taper = m_smooth(m_op("ABSOLUTE", bx), 1.0, 0.20, 0.0, 1.0)
    brow_line = m_smooth(brow_dist, 0.0048, 0.0010, 0.0, 0.96)
    brow_fac = m_op("MULTIPLY", m_op("MULTIPLY", brow_line, brow_x_taper), front_mask)
    col = m_mix_col(brow_fac, col, (0.018, 0.028, 0.068, 1.0))

    # 3) Serene Tang phoenix-almond eyes (丹凤眼): crisp sclera + deep iris + upward-cant ink upper liner
    ex = m_op("DIVIDE", m_op("SUBTRACT", ax, 0.044), 0.025)
    ex2 = m_op("MULTIPLY", ex, ex)
    cant_z = m_op("MULTIPLY", 0.0032, ex)

    sc_dx = m_op("DIVIDE", m_op("SUBTRACT", ax, 0.044), 0.022)
    sc_dz = m_op("DIVIDE", m_op("SUBTRACT", m_op("ADD", pz, 0.004), cant_z), 0.0072)
    sc_d = m_op("SQRT", m_op("ADD", m_op("MULTIPLY", sc_dx, sc_dx), m_op("MULTIPLY", sc_dz, sc_dz)))
    sc_fac = m_op("MULTIPLY", m_smooth(sc_d, 1.0, 0.30, 0.0, 0.72), front_mask)
    col = m_mix_col(sc_fac, col, (0.80, 0.84, 0.90, 1.0))

    # Deep serene downcast midnight-indigo iris
    ir_dx = m_op("DIVIDE", m_op("SUBTRACT", ax, 0.044), 0.0108)
    ir_dz = m_op("DIVIDE", m_op("ADD", pz, 0.0048), 0.0078)
    ir_d = m_op("SQRT", m_op("ADD", m_op("MULTIPLY", ir_dx, ir_dx), m_op("MULTIPLY", ir_dz, ir_dz)))
    ir_fac = m_op("MULTIPLY", m_smooth(ir_d, 1.0, 0.22, 0.0, 0.98), front_mask)
    col = m_mix_col(ir_fac, col, (0.012, 0.022, 0.066, 1.0))

    # Crisp silver moonlight iris catchlight
    gl_dx = m_op("DIVIDE", m_op("SUBTRACT", ax, 0.040), 0.0034)
    gl_dz = m_op("DIVIDE", m_op("ADD", pz, 0.0020), 0.0030)
    gl_d = m_op("SQRT", m_op("ADD", m_op("MULTIPLY", gl_dx, gl_dx), m_op("MULTIPLY", gl_dz, gl_dz)))
    gl_fac = m_op("MULTIPLY", m_smooth(gl_d, 1.0, 0.15, 0.0, 0.92), front_mask)
    col = m_mix_col(gl_fac, col, (0.90, 0.95, 1.00, 1.0))

    # Crisp dark arched upper lash line with subtle phoenix-tail outer sweep
    lid_z = m_op("ADD", m_op("SUBTRACT", 0.0032, m_op("MULTIPLY", 0.0062, ex2)), cant_z)
    lid_dist = m_op("ABSOLUTE", m_op("SUBTRACT", pz, lid_z))
    lid_x_taper = m_smooth(m_op("ABSOLUTE", ex), 1.0, 0.16, 0.0, 1.0)
    lid_line = m_smooth(lid_dist, 0.0042, 0.0007, 0.0, 0.98)
    lid_fac = m_op("MULTIPLY", m_op("MULTIPLY", lid_line, lid_x_taper), front_mask)
    col = m_mix_col(lid_fac, col, (0.010, 0.015, 0.042, 1.0))

    # Delicate lower lash line shadow
    lo_z = m_op("ADD", m_op("ADD", -0.0112, m_op("MULTIPLY", 0.0038, ex2)), m_op("MULTIPLY", 0.0020, ex))
    lo_dist = m_op("ABSOLUTE", m_op("SUBTRACT", pz, lo_z))
    lo_fac = m_op("MULTIPLY", m_op("MULTIPLY", m_smooth(lo_dist, 0.0028, 0.0007, 0.0, 0.42), lid_x_taper), front_mask)
    col = m_mix_col(lo_fac, col, (0.16, 0.21, 0.34, 1.0))

    # 4) Sculpted coral-rose Tang petalled lips (点绛唇) + fine central parting line
    lx = m_op("DIVIDE", px, 0.025)
    lx2 = m_op("MULTIPLY", lx, lx)
    bow_dip = m_op("MULTIPLY", 0.0030, m_op("SUBTRACT", 1.0, m_smooth(ax, 0.0, 0.011, 0.0, 1.0)))
    lip_c = m_op("SUBTRACT", -0.084, bow_dip)
    lz = m_op("DIVIDE", m_op("SUBTRACT", pz, lip_c), 0.0108)
    lip_d = m_op("SQRT", m_op("ADD", lx2, m_op("MULTIPLY", lz, lz)))
    lip_fac = m_op("MULTIPLY", m_smooth(lip_d, 1.0, 0.22, 0.0, 0.88), front_mask)
    col = m_mix_col(lip_fac, col, (0.50, 0.22, 0.31, 1.0))

    part_d = m_op("ABSOLUTE", m_op("ADD", pz, 0.086))
    part_line = m_op("MULTIPLY", m_smooth(part_d, 0.0022, 0.0004, 0.0, 0.65), m_smooth(ax, 0.023, 0.006, 0.0, 1.0))
    col = m_mix_col(m_op("MULTIPLY", part_line, front_mask), col, (0.18, 0.07, 0.12, 1.0))

    # 5) Crisp azure-silver crescent lunar forehead mark (月牙花钿) at z = 0.060
    hd_r = m_op("SQRT", m_op("ADD", m_op("MULTIPLY", px, px), m_op("MULTIPLY", m_op("SUBTRACT", pz, 0.064), m_op("SUBTRACT", pz, 0.064))))
    hd_ring = m_smooth(m_op("ABSOLUTE", m_op("SUBTRACT", hd_r, 0.0125)), 0.0036, 0.0008, 0.0, 0.94)
    hd_bot = m_smooth(pz, 0.069, 0.059, 0.0, 1.0)
    hd_fac = m_op("MULTIPLY", m_op("MULTIPLY", hd_ring, hd_bot), front_mask)
    col = m_mix_col(hd_fac, col, (0.22, 0.62, 0.92, 1.0))

    nt.links.new(col, bsdf.inputs["Base Color"])
    # Matte moon-ivory porcelain overall; retain only a restrained satin response on iris/lips
    rgh = m_op(
        "SUBTRACT",
        0.68,
        m_op("MULTIPLY", 0.16, m_op("MAXIMUM", ir_fac, m_op("MULTIPLY", lip_fac, 0.55))),
        clamp=True,
    )
    nt.links.new(rgh, bsdf.inputs["Roughness"])
    bsdf.inputs["Metallic"].default_value = 0.01
    return mat


def make_hair_material():
    """Deep ink-obsidian silky Tang hair with fine longitudinal strand bump."""
    mat, nt, bsdf, tc = _new_bsdf_mat("V4_MatteObsidianHair")

    mapping = nt.nodes.new("ShaderNodeMapping")
    mapping.inputs["Scale"].default_value = (44.0, 44.0, 4.2)
    nt.links.new(tc.outputs["Object"], mapping.inputs["Vector"])

    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 1.6
    noise.inputs["Detail"].default_value = 6.0
    noise.inputs["Roughness"].default_value = 0.62
    nt.links.new(mapping.outputs["Vector"], noise.inputs["Vector"])

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.20
    ramp.color_ramp.elements[0].color = (0.007, 0.010, 0.022, 1.0)
    ramp.color_ramp.elements[1].position = 0.85
    ramp.color_ramp.elements[1].color = (0.024, 0.036, 0.068, 1.0)
    nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])

    rgh = nt.nodes.new("ShaderNodeMapRange")
    rgh.inputs["To Min"].default_value = 0.34
    rgh.inputs["To Max"].default_value = 0.52
    nt.links.new(noise.outputs["Fac"], rgh.inputs["Value"])
    nt.links.new(rgh.outputs["Result"], bsdf.inputs["Roughness"])
    bsdf.inputs["Metallic"].default_value = 0.08

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.24
    bump.inputs["Distance"].default_value = 0.004
    nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_silver_material():
    """Chased moon-silver filigree for upturned crescent tiara & phoenix hairpin finial."""
    mat, nt, bsdf, tc = _new_bsdf_mat("V4_ChasedMoonSilver")
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 55.0
    noise.inputs["Detail"].default_value = 5.0
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])

    bsdf.inputs["Base Color"].default_value = (0.68, 0.76, 0.86, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.30
    bsdf.inputs["Metallic"].default_value = 0.86

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.12
    bump.inputs["Distance"].default_value = 0.002
    nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_jade_material(glowing=False):
    """Carved archaic celadon jade for 玉簪, waist 禁步 pendants, tiara pearls & 月玦 token."""
    mat, nt, bsdf, tc = _new_bsdf_mat("V4_CeladonJadeGlow" if glowing else "V4_CeladonJade")
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 26.0
    noise.inputs["Detail"].default_value = 5.0
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.2
    ramp.color_ramp.elements[0].color = (0.16, 0.44, 0.42, 1.0)
    ramp.color_ramp.elements[1].position = 0.8
    ramp.color_ramp.elements[1].color = (0.40, 0.72, 0.66, 1.0)
    nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])

    bsdf.inputs["Roughness"].default_value = 0.26
    bsdf.inputs["Metallic"].default_value = 0.08
    if glowing:
        bsdf.inputs["Emission Color"].default_value = (0.18, 0.58, 0.54, 1.0)
        bsdf.inputs["Emission Strength"].default_value = 0.65
    return mat


# -----------------------------------------------------------------------------
# Geometry Helpers
# -----------------------------------------------------------------------------

def mesh_object(name, bm, mat):
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return obj


def uv_sphere(name, loc, scale, mat, u=28, v=18, rot=(0.0, 0.0, 0.0)):
    bm = bmesh.new()
    ret = bmesh.ops.create_uvsphere(bm, u_segments=u, v_segments=v, radius=1.0)
    bmesh.ops.scale(bm, vec=Vector(scale), verts=ret["verts"])
    if any(abs(r) > 1e-6 for r in rot):
        bmesh.ops.rotate(bm, cent=(0.0, 0.0, 0.0), matrix=Euler(rot, "XYZ").to_matrix(), verts=ret["verts"])
    bmesh.ops.translate(bm, vec=Vector(loc), verts=ret["verts"])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return mesh_object(name, bm, mat)


def tube_path(name, points, radii, mat, segments=14, squash_xy=(1.0, 1.0), cap=True):
    pts = [Vector(p) for p in points]
    bm = bmesh.new()
    rings = []
    prev_side = None

    for i, p in enumerate(pts):
        if i == 0:
            tan = (pts[1] - pts[0]).normalized()
        elif i == len(pts) - 1:
            tan = (pts[-1] - pts[-2]).normalized()
        else:
            tan = (pts[i + 1] - pts[i - 1]).normalized()

        ref = Vector((0.0, 0.0, 1.0)) if abs(tan.z) < 0.92 else Vector((1.0, 0.0, 0.0))
        side = tan.cross(ref).normalized()
        if prev_side is not None and side.dot(prev_side) < 0.0:
            side = -side
        prev_side = side
        bitan = tan.cross(side).normalized()

        rx = radii[i] * squash_xy[0]
        ry = radii[i] * squash_xy[1]
        ring = []
        for j in range(segments):
            a = math.tau * j / segments
            off = side * (math.cos(a) * rx) + bitan * (math.sin(a) * ry)
            ring.append(bm.verts.new(p + off))
        rings.append(ring)

    for i in range(len(rings) - 1):
        for j in range(segments):
            nj = (j + 1) % segments
            bm.faces.new((rings[i][j], rings[i][nj], rings[i + 1][nj], rings[i + 1][j]))

    if cap:
        bm.faces.new(rings[0][::-1])
        bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return mesh_object(name, bm, mat)


def eval_catmull_rom(ctrl, steps):
    pts = [Vector(c) for c in ctrl]
    n = len(pts)
    if n < 2:
        return pts
    ext = [pts[0] + (pts[0] - pts[1])] + pts + [pts[-1] + (pts[-1] - pts[-2])]
    out = []
    segs = n - 1
    for i in range(steps + 1):
        u = (i / float(steps)) * segs
        idx = min(segs - 1, int(u))
        t = u - idx
        p0, p1, p2, p3 = ext[idx], ext[idx + 1], ext[idx + 2], ext[idx + 3]
        t2 = t * t
        t3 = t2 * t
        val = 0.5 * (
            (2.0 * p1)
            + (-p0 + p2) * t
            + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t2
            + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t3
        )
        out.append(val)
    return out


# -----------------------------------------------------------------------------
# Hero Sculpture Groups (Separate UV Regions + Selective Decimation!)
# -----------------------------------------------------------------------------

def make_sculpted_head_and_neck(face_mat, skin_mat):
    """
    Classical 8-head Tang celestial portrait sculpture:
    Head center z = 3.240, chin ~3.05, graceful 15cm swan neck flowing seamlessly
    into sloped trapezius & sculpted collarbone décolletage at z = 2.91 (NO giraffe neck!).
    """
    bm = bmesh.new()
    ret = bmesh.ops.create_uvsphere(bm, u_segments=56, v_segments=42, radius=1.0)
    hx, hy, hz = HEAD_CENTER

    for v in ret["verts"]:
        x = v.co.x * 0.144
        y = v.co.y * 0.166
        z = v.co.z * 0.190

        # Graceful classical Tang oval-heart jawline (鹅蛋脸 — soft mandible fullness, never a pointy egg!)
        if z < 0.01:
            jt = min(1.0, (0.01 - z) / 0.196)
            x *= 1.0 - 0.29 * (jt ** 1.48)
            if y < 0.0:
                y *= 1.0 - 0.08 * (jt ** 1.7)
            chin_d = math.hypot(x / 0.042, (z + 0.162) / 0.036)
            if chin_d < 1.0 and y < -0.05:
                y -= 0.011 * ((1.0 - chin_d * chin_d) ** 1.4)

        if y > 0.0 and z > -0.03:
            y *= 1.05

        if y < -0.04:
            ax = abs(x)
            front_w = max(0.0, min(1.0, (-y - 0.04) / 0.08))

            brow_d = math.hypot((ax - 0.045) / 0.040, (z - 0.031) / 0.018)
            if brow_d < 1.0:
                y -= 0.0086 * (1.0 - brow_d * brow_d) * front_w

            orb_d = math.hypot((ax - 0.044) / 0.034, (z - 0.001) / 0.022)
            if orb_d < 1.0:
                y += 0.0135 * ((1.0 - orb_d * orb_d) ** 1.55) * front_w

            lid_d = math.hypot((ax - 0.044) / 0.024, (z + 0.002) / 0.012)
            if lid_d < 1.0:
                y -= 0.0076 * ((1.0 - lid_d * lid_d) ** 1.35) * front_w

            cheek_d = math.hypot((ax - 0.068) / 0.044, (z + 0.030) / 0.038)
            if cheek_d < 1.0:
                y -= 0.0090 * ((1.0 - cheek_d * cheek_d) ** 1.45) * front_w

            # Classical straight narrow Tang nose bridge + refined tip + subtle alar wings
            if -0.062 < z < 0.028 and ax < 0.024:
                nt = (0.028 - z) / 0.090
                nw = 0.0112 + 0.0102 * nt
                if ax < nw:
                    profile = math.cos((ax / nw) * math.pi * 0.5)
                    proj = (0.006 + 0.022 * math.sin(min(1.0, nt) * math.pi * 0.62)) * profile
                    y -= proj * front_w
            wing_d = math.hypot((ax - 0.014) / 0.011, (z + 0.052) / 0.009)
            if wing_d < 1.0:
                y -= 0.0058 * (1.0 - wing_d * wing_d) * front_w
            phil_d = math.hypot(x / 0.009, (z + 0.068) / 0.010)
            if phil_d < 1.0:
                y += 0.0040 * (1.0 - phil_d * phil_d) * front_w

            # Sculpted cupid's-bow upper & lower lips
            up_lip = math.hypot(x / 0.026, (z + 0.080 - 0.0025 * math.exp(-(x / 0.011) ** 2)) / 0.0080)
            if up_lip < 1.0:
                y -= 0.0088 * ((1.0 - up_lip * up_lip) ** 1.3) * front_w
            lo_lip = math.hypot(x / 0.023, (z + 0.090) / 0.0088)
            if lo_lip < 1.0:
                y -= 0.0092 * ((1.0 - lo_lip * lo_lip) ** 1.3) * front_w
            cleft_d = math.hypot(x / 0.024, (z + 0.108) / 0.012)
            if cleft_d < 1.0:
                y += 0.0048 * (1.0 - cleft_d * cleft_d) * front_w

        ct, st = math.cos(HEAD_TILT_RAD), math.sin(HEAD_TILT_RAD)
        ry = y * ct - z * st
        rz = y * st + z * ct
        v.co = Vector((x + hx, ry + hy, rz + hz))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    head_obj = mesh_object("V4_Sculpted_Head", bm, face_mat)

    # Seamless sculpted neck-to-trapezius-to-collarbone bust lathe with smooth organic SCM planes
    # built right into the continuous mesh (ZERO stray tube seams!)
    bm_nb = bmesh.new()
    nb_prof = [
        (2.825, 0.268, 0.175),  # tucked cleanly inside silk bodice / cloud collar
        (2.880, 0.242, 0.154),  # upper décolletage & sloped shoulder flare
        (2.930, 0.168, 0.112),  # graceful trapezius sweep & collarbone plane
        (2.972, 0.106, 0.086),  # base of neck
        (3.025, 0.083, 0.074),  # fuller anatomical mid-neck
        (3.080, 0.078, 0.071),  # graceful upper neck beneath jaw
        (3.140, 0.084, 0.076),  # tucked smoothly inside cranium base
    ]
    nb_rad = 40
    nb_rings = []
    for zc, rxc, ryc in nb_prof:
        ring = []
        cb_w = max(0.0, 1.0 - abs(zc - 2.925) / 0.036)
        scm_t = max(0.0, min(1.0, (zc - 2.950) / 0.150))
        scm_w = math.sin(scm_t * math.pi)
        # Diagonal V-angle of gentle SCM tendon sweeping inward toward suprasternal notch
        scm_ang = 0.24 + 0.52 * scm_t
        for ir in range(nb_rad):
            a = math.tau * ir / nb_rad
            ca, sa = math.cos(a), math.sin(a)
            notch = -0.008 * math.exp(-(ca / 0.22) ** 2) if sa < -0.5 else 0.0
            clav = 0.006 * math.sin(min(1.0, abs(ca)) * math.pi) if sa < -0.25 else 0.0
            front_ang = abs(math.atan2(ca, -sa)) if sa < 0.0 else 3.14
            scm = 0.0038 * math.exp(-((front_ang - scm_ang) / 0.26) ** 2) * scm_w
            y_off = -0.016 - 0.018 * max(0.0, (zc - 2.86) / 0.28)
            x = ca * (rxc + scm * 0.7)
            y = sa * (ryc + (notch + clav) * cb_w + scm) + y_off
            ring.append(bm_nb.verts.new((x, y, zc)))
        nb_rings.append(ring)
    for iz in range(len(nb_rings) - 1):
        for ir in range(nb_rad):
            nr = (ir + 1) % nb_rad
            bm_nb.faces.new((nb_rings[iz][ir], nb_rings[iz][nr], nb_rings[iz + 1][nr], nb_rings[iz + 1][ir]))
    bmesh.ops.recalc_face_normals(bm_nb, faces=bm_nb.faces)
    neck_bust_obj = mesh_object("V4_Neck_Bust", bm_nb, skin_mat)

    ears = []
    for side in (-1.0, 1.0):
        ears.append(uv_sphere(
            f"V4_Ear_{side}",
            (side * 0.140, -0.024, 3.225),
            (0.017, 0.024, 0.044),
            skin_mat,
            14,
            10,
            rot=(0.0, side * -0.18, side * 0.24),
        ))

    return head_obj, [neck_bust_obj] + ears


def make_flowing_wide_sleeve(name, spine_ctrl, r_profile, flare_drop, silk_mat, side_sign):
    """
    Build a true graceful flared-bell Tang 广袖 wide silk sleeve (NO flat paddle boards!):
    Smooth tubular upper sleeve that gracefully flares downward beneath the forearm into
    a sculpted, softly pleated bell-drape cuff!
    """
    steps = 22
    rad_segs = 28
    spine = eval_catmull_rom(spine_ctrl, steps)
    bm = bmesh.new()
    rings = []
    prev_side = None

    for i, p in enumerate(spine):
        u = i / float(steps)
        if i == 0:
            tan = (spine[1] - spine[0]).normalized()
        elif i == len(spine) - 1:
            tan = (spine[-1] - spine[-2]).normalized()
        else:
            tan = (spine[i + 1] - spine[i - 1]).normalized()

        ref = Vector((0.0, 0.0, 1.0)) if abs(tan.z) < 0.90 else Vector((1.0, 0.0, 0.0))
        side = tan.cross(ref).normalized()
        if prev_side is not None and side.dot(prev_side) < 0.0:
            side = -side
        prev_side = side
        # Compute a clean downward-pointing gravity vector orthogonal to tangent
        down = Vector((0.0, 0.0, -1.0))
        down_perp = down - tan * down.dot(tan)
        if down_perp.length < 0.15:
            down_perp = Vector((side_sign * 0.35, -0.92, 0.0)).normalized()
        else:
            down_perp.normalize()
        width_dir = tan.cross(down_perp).normalized()

        r_base = r_profile(u)
        drop = flare_drop(u)
        ring = []
        for j in range(rad_segs):
            a = math.tau * j / rad_segs
            ca = math.cos(a)
            sa = math.sin(a)  # sa > 0 points downward along gravity!
            pleat = math.sin(a * 8.0 + u * 3.0) * 0.012 * min(1.0, drop * 2.5)
            # Gravity drape stretches ONLY the lower silk lobe smoothly downward into a bell sleeve
            down_ext = r_base + (drop * (sa ** 1.45) if sa > 0.0 else 0.0)
            w_ext = r_base * (1.0 + 0.18 * (u ** 1.5)) + pleat
            off = width_dir * (ca * w_ext) + down_perp * (sa * down_ext + pleat * 0.6)
            ring.append(bm.verts.new(p + off))
        rings.append(ring)

    for i in range(len(rings) - 1):
        for j in range(rad_segs):
            nj = (j + 1) % rad_segs
            bm.faces.new((rings[i][j], rings[i][nj], rings[i + 1][nj], rings[i + 1][j]))

    # Softly recess inner cuff opening instead of a flat slab cap
    cuff_center = spine[-1] - (spine[-1] - spine[-2]).normalized() * 0.08 + Vector((0.0, 0.0, -flare_drop(1.0) * 0.35))
    cv = bm.verts.new(cuff_center)
    for j in range(rad_segs):
        nj = (j + 1) % rad_segs
        bm.faces.new((rings[-1][j], rings[-1][nj], cv))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return mesh_object(name, bm, silk_mat)


def make_gown_and_drape(silk_mat, brocade_mat, silver_mat, jade_mat, jade_glow_mat, skin_mat):
    """
    Proportion-aligned Tang 高腰襦裙 (shoulders z=2.91, bust z=2.70, high waist z=2.48)
    with deep radial pleats, 3.15m pooling court train, trimmed 云肩 shoulder cape,
    fluid flared-bell wide 广袖 sleeves, sculpted hands & glowing 月玦 crescent token!
    """
    gown_parts = []
    detail_parts = []

    # 1) Deeply pleated Tang column gown + 3.15m sweeping S-curve pooling court train
    bm = bmesh.new()
    radial = 92
    vertical = 76
    rings = []

    profile = [
        (0.00, 0.56, 0.46),
        (0.14, 0.51, 0.42),
        (0.48, 0.45, 0.38),
        (0.98, 0.41, 0.34),
        (1.52, 0.38, 0.30),
        (2.02, 0.34, 0.27),  # graceful hip curve
        (2.32, 0.265, 0.205),  # slender waist
        (2.48, 0.242, 0.188),  # cinched high-waist 齐胸 sash indentation
        (2.69, 0.292, 0.220),  # sculpted Tang bodice bust
        (2.84, 0.275, 0.198),  # upper chest
        (2.91, 0.205, 0.148),  # snug collar meeting sloped trapezius
    ]

    def sample_prof(z):
        for i in range(len(profile) - 1):
            z0, rx0, ry0 = profile[i]
            z1, rx1, ry1 = profile[i + 1]
            if z <= z1:
                t = (z - z0) / max(z1 - z0, 1e-6)
                t = t * t * (3.0 - 2.0 * t)
                return rx0 + (rx1 - rx0) * t, ry0 + (ry1 - ry0) * t
        return profile[-1][1], profile[-1][2]

    for iz in range(vertical):
        z = 2.91 * iz / (vertical - 1)
        rx, ry = sample_prof(z)
        sway_x = math.sin(min(1.0, z / 2.90) * math.pi) * 0.022 * math.sin((z / 2.90) * math.pi * 1.4)
        skirt_w = max(0.0, min(1.0, (2.48 - z) / 1.95))
        skirt_w = skirt_w * skirt_w * (3.0 - 2.0 * skirt_w)
        hem_w = max(0.0, 1.0 - z / 1.85) ** 1.65

        ring = []
        for ir in range(radial):
            a = math.tau * ir / radial
            ca, sa = math.cos(a), math.sin(a)
            pleat = (
                math.sin(a * 16.0 + z * 0.42) * 0.044
                + math.sin(a * 32.0 - z * 0.25) * 0.014
                + math.cos(a * 8.0 + z * 0.85) * 0.010
            ) * skirt_w
            x = ca * (rx + pleat) + sway_x
            y = sa * (ry + pleat)
            z_eff = z

            if sa > -0.10:
                rear = ((sa + 0.10) / 1.10) ** 1.55
                train = hem_w * rear
                y += train * 3.15
                x *= 1.0 + train * 1.05
                x -= (train ** 1.35) * 0.36
                if z < 0.34:
                    z_eff = max(0.010, z + math.sin(a * 12.0 + y * 2.5) * 0.030 * train)

            ring.append(bm.verts.new((x, y, z_eff)))
        rings.append(ring)

    for iz in range(vertical - 1):
        for ir in range(radial):
            nr = (ir + 1) % radial
            bm.faces.new((rings[iz][ir], rings[iz][nr], rings[iz + 1][nr], rings[iz + 1][ir]))

    center_bot = bm.verts.new((0.0, 0.28, 0.010))
    for ir in range(radial):
        nr = (ir + 1) % radial
        bm.faces.new((center_bot, rings[0][nr], rings[0][ir]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    gown_parts.append(mesh_object("V4_Tang_Gown", bm, silk_mat))

    # 2) Seamless scalloped Tang 云肩 (cloud-collar shoulder shawl) + brocade trim rim + noble stand-collar
    bm_cc = bmesh.new()
    cc_rad = 64
    cc_prof = [
        (2.966, 0.118, 0.094),  # refined noble Tang stand-collar hugging base of neck cleanly!
        (2.905, 0.258, 0.182),
        (2.790, 0.398, 0.268),
        (2.660, 0.436, 0.280),
        (2.548, 0.386, 0.254),
    ]
    cc_rings = []
    rim_pts = []
    neck_rim_pts = []
    for iz, (zc, rxc, ryc) in enumerate(cc_prof):
        ring = []
        edge_t = max(0.0, (iz - 2) / 2.0)
        for ir in range(cc_rad):
            a = math.tau * ir / cc_rad
            ca, sa = math.cos(a), math.sin(a)
            scallop = math.sin(a * 8.0) * 0.030 * edge_t
            z_dip = -abs(math.sin(a * 4.0)) * 0.052 * edge_t
            # Tuck back (+Y) slightly so waterfall hair drapes 100% cleanly OUTSIDE cloud collar!
            back_tuck = 0.84 if sa > 0.0 else 1.0
            x = ca * (rxc + scallop)
            y = sa * (ryc * back_tuck + scallop * 0.65) - 0.010
            pt = (x, y, zc + z_dip)
            ring.append(bm_cc.verts.new(pt))
            if iz == 0:
                neck_rim_pts.append(pt)
            if iz == len(cc_prof) - 1:
                rim_pts.append(pt)
        cc_rings.append(ring)
    for iz in range(len(cc_rings) - 1):
        for ir in range(cc_rad):
            nr = (ir + 1) % cc_rad
            bm_cc.faces.new((cc_rings[iz][ir], cc_rings[iz][nr], cc_rings[iz + 1][nr], cc_rings[iz + 1][ir]))
    bmesh.ops.recalc_face_normals(bm_cc, faces=bm_cc.faces)
    gown_parts.append(mesh_object("V4_Cloud_Collar", bm_cc, silk_mat))

    # Crisp embroidered rolled neckline rim (领缘) sealing neck-to-shawl seam cleanly!
    neck_rim_pts.append(neck_rim_pts[0])
    gown_parts.append(tube_path("V4_Neckline_CollarRim", neck_rim_pts, [0.015] * len(neck_rim_pts), brocade_mat, segments=10, cap=False))

    # Crisp indigo-silver brocade embroidery border tracing the scalloped 云肩 hem!
    rim_pts.append(rim_pts[0])
    gown_parts.append(tube_path("V4_CloudCollar_Trim", rim_pts, [0.011] * len(rim_pts), brocade_mat, segments=8, cap=False))

    # Layered upper brocade yoke band breaking up the wide pale shoulder expanse (z = 2.86..2.78)
    yoke_pts = []
    for ir in range(49):
        a = math.tau * ir / 48.0
        ca, sa = math.cos(a), math.sin(a)
        back_tuck = 0.84 if sa > 0.0 else 1.0
        # 4-lobe ruyi cloud-collar inner brocade piping sitting flush over upper 云肩
        lobe = 0.022 * abs(math.sin(a * 2.0))
        zx = 2.845 - lobe
        t_cc = max(0.0, min(1.0, (2.880 - zx) / (2.880 - 2.775)))
        rx_y = 0.285 + (0.405 - 0.285) * t_cc + 0.008
        ry_y = (0.198 + (0.272 - 0.198) * t_cc + 0.008) * back_tuck
        yoke_pts.append((ca * rx_y, sa * ry_y - 0.010, zx))
    gown_parts.append(tube_path("V4_CloudCollar_InnerYoke", yoke_pts, [0.013] * len(yoke_pts), brocade_mat, segments=8, cap=False))

    # Fine chased celadon lotus-petal edging distributed cleanly around the lower 云肩 perimeter
    for i in range(24):
        a = math.tau * i / 24.0
        ca, sa = math.cos(a), math.sin(a)
        back_tuck = 0.84 if sa > 0.0 else 1.0
        x = 0.392 * ca
        y = 0.256 * back_tuck * sa - 0.010
        z = 2.555 - 0.048 * abs(math.sin(a * 4.0))
        detail_parts.append(
            uv_sphere(
                f"V4_CloudCollar_LotusPetal_{i:02d}",
                (x, y, z),
                (0.026, 0.011, 0.040),
                jade_mat if i % 2 == 0 else brocade_mat,
                10,
                8,
                rot=(0.0, 0.0, a),
            )
        )

    # Three refined chased-silver & celadon Tang 璎珞 jewel strands draped strictly ON TOP of
    # the visible front cloud-collar surface (fine silver chain + alternating celadon/silver beads!)
    def cloud_collar_front_xy(zc, ca, sa):
        for idx in range(len(cc_prof) - 1):
            z0, rx0, ry0 = cc_prof[idx]
            z1, rx1, ry1 = cc_prof[idx + 1]
            if z1 <= zc <= z0:
                t = (z0 - zc) / max(z0 - z1, 1e-6)
                rx = rx0 + (rx1 - rx0) * t + 0.010
                ry = ry0 + (ry1 - ry0) * t + 0.012
                return ca * rx, sa * ry - 0.010
        return ca * 0.36, sa * 0.25 - 0.010

    for strand_idx, (z_top, sag, bead_count, span_rad) in enumerate((
        (2.932, 0.028, 11, 0.76 * math.pi),
        (2.894, 0.056, 13, 0.80 * math.pi),
        (2.852, 0.076, 15, 0.82 * math.pi),
    )):
        chain_pts = []
        for i in range(bead_count):
            u = i / float(bead_count - 1)
            a = -0.5 * math.pi + (u - 0.5) * span_rad  # front arc centered on -Y
            ca, sa = math.cos(a), math.sin(a)
            zc = z_top - sag * math.sin(u * math.pi)
            bx, by = cloud_collar_front_xy(zc, ca, sa)
            chain_pts.append((bx, by, zc))
            r_b = 0.0080 if (i % 3 == 0) else 0.0062
            detail_parts.append(
                uv_sphere(
                    f"V4_YingLuo_{strand_idx}_{i:02d}",
                    (bx, by, zc),
                    (r_b, r_b * 0.80, r_b),
                    jade_mat if (i % 2 == 0) else silver_mat,
                    8,
                    6,
                )
            )
        detail_parts.append(
            tube_path(
                f"V4_YingLuo_Chain_{strand_idx}",
                chain_pts,
                [0.0030] * len(chain_pts),
                silver_mat,
                segments=6,
                cap=False,
            )
        )

    # Central carved celadon-jade 璎珞 pendant & twin flanking drops resting cleanly on front chest silk
    px0, py0 = cloud_collar_front_xy(2.748, 0.0, -1.0)
    detail_parts.append(uv_sphere("V4_YingLuo_CentralJadeDrop", (px0, py0 - 0.005, 2.748), (0.018, 0.011, 0.028), jade_glow_mat, 12, 8))
    for side in (-1.0, 1.0):
        a_fl = -0.5 * math.pi + side * 0.24 * math.pi
        pxf, pyf = cloud_collar_front_xy(2.782, math.cos(a_fl), math.sin(a_fl))
        detail_parts.append(uv_sphere(f"V4_YingLuo_FlankDrop_{side}", (pxf, pyf - 0.004, 2.782), (0.011, 0.008, 0.020), jade_mat, 10, 8))

    # Crossed 交领 lapels + high-waist indigo brocade sash + cascading twin front 绶带 ribbons
    for side in (-1.0, 1.0):
        lapel_pts = eval_catmull_rom(
            [(side * 0.17, -0.105, 2.89), (side * 0.11, -0.215, 2.72), (-side * 0.04, -0.240, 2.56), (-side * 0.14, -0.220, 2.48)],
            12,
        )
        gown_parts.append(tube_path(f"V4_Lapel_{side}", lapel_pts, [0.020] * 13, brocade_mat, segments=10, squash_xy=(1.2, 0.55)))

    sash_pts = [(math.cos(math.tau * i / 36.0) * 0.252, math.sin(math.tau * i / 36.0) * 0.200, 2.475) for i in range(37)]
    gown_parts.append(tube_path("V4_HighWaist_Sash", sash_pts, [0.032] * len(sash_pts), brocade_mat, segments=10, squash_xy=(0.65, 1.35), cap=False))

    for side in (-1.0, 1.0):
        rib_pts = eval_catmull_rom(
            [(side * 0.055, -0.224, 2.45), (side * 0.075, -0.328, 1.82), (side * 0.095, -0.405, 1.08), (side * 0.118, -0.468, 0.28)],
            16,
        )
        rib_r = [0.024 + 0.012 * (i / 16.0) for i in range(17)]
        gown_parts.append(tube_path(f"V4_Front_SashRibbon_{side}", rib_pts, rib_r, brocade_mat, segments=10, squash_xy=(1.45, 0.28)))

    # Carved celadon-jade waist medallion & twin jade droplets (high-detail UV region)
    detail_parts.append(uv_sphere("V4_Waist_JadeMedallion", (0.0, -0.232, 2.40), (0.044, 0.016, 0.048), jade_mat, 18, 12))
    for side in (-1.0, 1.0):
        detail_parts.append(uv_sphere(f"V4_Waist_JadeDrop_{side}", (side * 0.092, -0.248, 2.28), (0.020, 0.012, 0.042), jade_mat, 14, 10))

    # 3) Fluid Flared-Bell Wide Tang 广袖 Sleeves (NO flat rectangular paddles!)
    #    - Anatomical Right Arm (-X Blender): gracefully raised near sternum cradling glowing 月玦 token
    r_sleeve = make_flowing_wide_sleeve(
        "V4_Right_BellSleeve",
        [(-0.27, 0.01, 2.80), (-0.43, -0.05, 2.55), (-0.36, -0.22, 2.43), (-0.22, -0.34, 2.59)],
        r_profile=lambda u: 0.082 + 0.036 * math.sin(u * math.pi * 0.85),
        flare_drop=lambda u: 0.02 + 0.42 * (u ** 1.35) * math.sin(min(1.0, u * 1.15) * math.pi * 0.72),
        silk_mat=silk_mat,
        side_sign=-1.0,
    )
    gown_parts.append(r_sleeve)

    #    - Anatomical Left Arm (+X Blender): poised gently downward with cascading soft bell silk sleeve
    l_sleeve = make_flowing_wide_sleeve(
        "V4_Left_BellSleeve",
        [(0.27, 0.01, 2.80), (0.43, -0.04, 2.52), (0.49, -0.14, 2.18), (0.46, -0.24, 1.88)],
        r_profile=lambda u: 0.082 + 0.055 * (u ** 1.15),
        flare_drop=lambda u: 0.02 + 0.36 * (u ** 1.45),
        silk_mat=silk_mat,
        side_sign=1.0,
    )
    gown_parts.append(l_sleeve)

    # 4) Sculpted Poised Hands & Glowing 月玦 Crescent Token (high-detail UV region!)
    r_wrist = eval_catmull_rom([(-0.23, -0.33, 2.58), (-0.18, -0.40, 2.65), (-0.15, -0.44, 2.69)], 8)
    detail_parts.append(tube_path("V4_Right_Wrist", r_wrist, [0.023 - 0.006 * (i / 8.0) for i in range(9)], skin_mat, segments=12))
    detail_parts.append(uv_sphere("V4_Right_Palm", (-0.145, -0.464, 2.712), (0.032, 0.015, 0.044), skin_mat, 16, 12, rot=(0.25, 0.15, -0.28)))
    thumb_pts = eval_catmull_rom([(-0.120, -0.464, 2.705), (-0.106, -0.492, 2.728), (-0.116, -0.512, 2.750)], 6)
    detail_parts.append(tube_path("V4_Right_Thumb", thumb_pts, [0.0068 - 0.0032 * (k / 6.0) for k in range(7)], skin_mat, segments=8))
    # 4 delicate curved lotus-mudra fingers cradling the base of the glowing 月玦 crescent cleanly
    for fi in range(4):
        fx = -0.160 + fi * 0.0105
        flen = [0.054, 0.066, 0.062, 0.048][fi]
        fpts = eval_catmull_rom(
            [(fx, -0.472, 2.734), (fx + 0.008, -0.500, 2.734 + flen * 0.58), (fx + 0.015, -0.508, 2.734 + flen)],
            6,
        )
        detail_parts.append(tube_path(f"V4_Right_Finger_{fi}", fpts, [0.0056 - 0.0028 * (k / 6.0) for k in range(7)], skin_mat, segments=8))

    # Glowing celadon-jade 月玦 crescent token poised lightly above her cradling fingertips!
    tok_pts = []
    for i in range(25):
        a = math.radians(135.0 + 270.0 * i / 24.0)
        tok_pts.append((-0.135 + math.cos(a) * 0.050, -0.525, 2.812 + math.sin(a) * 0.050))
    tok_r = [0.004 + 0.0085 * math.sin((i / 24.0) * math.pi) for i in range(25)]
    detail_parts.append(tube_path("V4_YueJue_Crescent_Token", tok_pts, tok_r, jade_glow_mat, segments=10))

    # Relaxed left hand emerging cleanly from lower wide bell sleeve
    l_wrist = eval_catmull_rom([(0.46, -0.23, 1.90), (0.47, -0.28, 1.81), (0.46, -0.31, 1.73)], 8)
    detail_parts.append(tube_path("V4_Left_Wrist", l_wrist, [0.030 - 0.008 * (i / 8.0) for i in range(9)], skin_mat, segments=12))
    detail_parts.append(uv_sphere("V4_Left_Palm", (0.458, -0.320, 1.705), (0.035, 0.018, 0.050), skin_mat, 14, 10, rot=(-0.2, 0.0, 0.25)))
    for fi in range(4):
        fx = 0.436 + fi * 0.014
        fpts = eval_catmull_rom([(fx, -0.326, 1.675), (fx - 0.004, -0.340, 1.632), (fx - 0.008, -0.344, 1.596)], 5)
        detail_parts.append(tube_path(f"V4_Left_Finger_{fi}", fpts, [0.0068 - 0.0032 * (k / 5.0) for k in range(6)], skin_mat, segments=7))

    return gown_parts, detail_parts


def make_tang_coiffure_and_crown(hair_mat, silver_mat, jade_mat, jade_glow_mat):
    """
    Graceful sculpted Tang hairline (NO boxy forehead step, NO headphone ear-muffs!),
    multi-strand 飞仙髻 chignon, seamless waterfall back hair emerging cleanly from crown,
    and intricate openwork silver filigree crescent tiara + carved celadon 玉簪 hairpin!
    """
    hair_parts = []
    crown_parts = []
    hx, hy, hz = HEAD_CENTER

    # 1) Sculpted cranial hair shell with smooth classical curved M-shaped Tang hairline (美人尖)
    bm_cap = bmesh.new()
    ret = bmesh.ops.create_uvsphere(bm_cap, u_segments=48, v_segments=32, radius=1.0)
    for v in ret["verts"]:
        # Keep only cranial dome + sides + back, smoothly curving back off the forehead & face!
        ux, uy, uz = v.co.x, v.co.y, v.co.z
        # Classical widow's-peak hairline curve (higher over temples, gentle dip at center brow)
        hairline_z = 0.44 - 0.06 * math.exp(-((ux * 4.2) ** 2)) + 0.14 * (abs(ux) ** 1.6)
        if uy < -0.18 and uz < hairline_z:
            # Smoothly push face-side vertices back behind the temples (zero hard square shelf!)
            blend = min(1.0, (hairline_z - uz) / 0.35) * min(1.0, (-0.18 - uy) / 0.55)
            uy = uy + blend * 0.72
            ux = ux * (1.0 + 0.12 * blend)
        x = ux * 0.158
        y = uy * 0.182
        z = uz * 0.205
        ct, st = math.cos(HEAD_TILT_RAD), math.sin(HEAD_TILT_RAD)
        ry = y * ct - z * st
        rz = y * st + z * ct
        v.co = Vector((x + hx, ry + hy + 0.012, rz + hz + 0.016))
    bmesh.ops.recalc_face_normals(bm_cap, faces=bm_cap.faces)
    hair_parts.append(mesh_object("V4_Hair_Cap", bm_cap, hair_mat))

    # Sleek curved temple waves (云鬓) + delicate cheek-framing wisps (鬓发)
    for side in (-1.0, 1.0):
        wave_pts = eval_catmull_rom(
            [
                (side * 0.025, -0.115, 3.375),
                (side * 0.125, -0.095, 3.335),
                (side * 0.162, -0.032, 3.220),
                (side * 0.160, 0.038, 3.040),
                (side * 0.168, 0.095, 2.820),
                (side * 0.175, 0.135, 2.580),
            ],
            18,
        )
        wave_r = [0.024, 0.032, 0.040, 0.044, 0.046, 0.046, 0.044, 0.040, 0.036, 0.033, 0.030, 0.028, 0.025, 0.022, 0.019, 0.016, 0.013, 0.010, 0.007]
        hair_parts.append(tube_path(f"V4_Temple_Wave_{side}", wave_pts, wave_r, hair_mat, segments=12, squash_xy=(0.72, 1.28)))

        # Slender classical Tang side-locks framing cheekbones & tapering gracefully down beside collar
        wisp_pts = eval_catmull_rom(
            [
                (side * 0.118, -0.104, 3.325),
                (side * 0.140, -0.088, 3.200),
                (side * 0.136, -0.068, 3.070),
                (side * 0.148, -0.046, 2.950),
                (side * 0.172, -0.026, 2.845),
            ],
            12,
        )
        wisp_r = [0.015 * (1.0 - 0.65 * (k / 12.0)) for k in range(13)]
        hair_parts.append(tube_path(f"V4_Cheek_Wisp_{side}", wisp_pts, wisp_r, hair_mat, segments=8, squash_xy=(0.65, 1.25)))

    # 2) Regal multi-strand sculptural 飞仙髻 chignon
    hair_parts.append(uv_sphere("V4_Chignon_Core", (0.0, 0.030, 3.485), (0.116, 0.110, 0.150), hair_mat, 24, 18, rot=(0.20, 0.0, 0.0)))
    hair_parts.append(uv_sphere("V4_Chignon_Crest", (0.014, 0.065, 3.625), (0.090, 0.086, 0.125), hair_mat, 22, 16, rot=(0.28, -0.16, 0.0)))

    for i in range(12):
        ang = -1.15 + 2.30 * (i / 11.0)
        s, c = math.sin(ang), math.cos(ang)
        strand_pts = eval_catmull_rom(
            [
                (s * 0.092, -0.025 + c * 0.04, 3.375),
                (s * 0.142, 0.028 + c * 0.05, 3.525 + 0.020 * c),
                (s * 0.112, 0.072 + c * 0.04, 3.685 + 0.030 * c),
                (s * 0.032, 0.085, 3.735 + 0.014 * c),
            ],
            12,
        )
        strand_r = [0.019 + 0.011 * math.sin((k / 12.0) * math.pi) for k in range(13)]
        hair_parts.append(tube_path(f"V4_Feixian_Strand_{i}", strand_pts, strand_r, hair_mat, segments=10, squash_xy=(1.2, 0.78)))

    # 3) Seamless Sculpted Waterfall Back Hair (drapes 100% cleanly OUTSIDE cloud collar with zero pokethrough!)
    bm_wh = bmesh.new()
    u_steps = 30
    v_steps = 20
    spine = eval_catmull_rom(
        [(0.0, 0.075, 3.38), (0.0, 0.195, 3.10), (0.0, 0.345, 2.72), (0.010, 0.415, 2.24), (0.020, 0.490, 1.74), (0.034, 0.595, 1.36)],
        u_steps,
    )
    top_grid, bot_grid = [], []
    for iu in range(u_steps + 1):
        u = iu / float(u_steps)
        center = spine[iu]
        # Narrow smoothly at u=0 inside the crown cap so back-head transition is 100% seamless!
        top_taper = min(1.0, u / 0.18)
        top_taper = top_taper * top_taper * (3.0 - 2.0 * top_taper)
        half_w = (0.095 + 0.075 * top_taper + math.sin(u * math.pi * 0.85) * 0.115) * (1.0 - (u ** 3.0) * 0.52)
        thick = (0.064 * (0.45 + 0.55 * top_taper) * (1.0 - u * 0.66))
        row_t, row_b = [], []
        for iv in range(v_steps + 1):
            v = iv / float(v_steps)
            s = (v - 0.5) * 2.0
            dome = math.sin(v * math.pi)
            # Sculpted multi-frequency longitudinal lock ridges catching crisp moonlit silk rim in OTS view!
            ripple = (
                math.sin(v * math.pi * 11.0 + u * 2.2) * 0.017 * dome
                + math.sin(v * math.pi * 19.0 - u * 2.6) * 0.006 * dome
            ) * top_taper
            x = center.x + s * half_w
            z_drop = center.z - (1.0 - dome) * 0.042 * u
            row_t.append(bm_wh.verts.new((x, center.y + dome * thick + ripple, z_drop)))
            row_b.append(bm_wh.verts.new((x, center.y - dome * thick * 0.35, z_drop)))
        top_grid.append(row_t)
        bot_grid.append(row_b)

    for iu in range(u_steps):
        for iv in range(v_steps):
            bm_wh.faces.new((top_grid[iu][iv], top_grid[iu][iv + 1], top_grid[iu + 1][iv + 1], top_grid[iu + 1][iv]))
            bm_wh.faces.new((bot_grid[iu][iv], bot_grid[iu + 1][iv], bot_grid[iu + 1][iv + 1], bot_grid[iu][iv + 1]))
    for iu in range(u_steps):
        bm_wh.faces.new((top_grid[iu][0], top_grid[iu + 1][0], bot_grid[iu + 1][0], bot_grid[iu][0]))
        bm_wh.faces.new((top_grid[iu][v_steps], bot_grid[iu][v_steps], bot_grid[iu + 1][v_steps], top_grid[iu + 1][v_steps]))
    for iv in range(v_steps):
        bm_wh.faces.new((top_grid[u_steps][iv], top_grid[u_steps][iv + 1], bot_grid[u_steps][iv + 1], bot_grid[u_steps][iv]))
    bmesh.ops.recalc_face_normals(bm_wh, faces=bm_wh.faces)
    hair_parts.append(mesh_object("V4_Waterfall_BackHair", bm_wh, hair_mat))

    # 4) Intricate Openwork Silver Filigree Crescent Tiara (新月凤冠) + Celadon Pearls + 玉簪 Hairpin
    c_out_pts, c_out_r = [], []
    for i in range(33):
        t = i / 32.0
        a = math.radians(155.0 + 230.0 * t)
        c_out_pts.append((math.cos(a) * 0.166, -0.145 + abs(math.cos(a)) * 0.042, 3.600 + math.sin(a) * 0.156))
        c_out_r.append(0.0052 + 0.0142 * math.sin(t * math.pi))
    crown_parts.append(tube_path("V4_Tiara_OuterCrescent", c_out_pts, c_out_r, silver_mat, segments=12))

    c_in_pts, c_in_r = [], []
    for i in range(25):
        t = i / 24.0
        a = math.radians(170.0 + 200.0 * t)
        c_in_pts.append((math.cos(a) * 0.130, -0.140 + abs(math.cos(a)) * 0.035, 3.608 + math.sin(a) * 0.120))
        c_in_r.append(0.0040 + 0.0054 * math.sin(t * math.pi))
    crown_parts.append(tube_path("V4_Tiara_InnerFiligree", c_in_pts, c_in_r, silver_mat, segments=10))

    for k in range(7):
        t = (k + 0.5) / 7.0
        a = math.radians(178.0 + 184.0 * t)
        px = math.cos(a) * 0.148
        py = -0.144 + abs(math.cos(a)) * 0.038
        pz = 3.604 + math.sin(a) * 0.138
        pr = 0.0112 + 0.0052 * math.sin(t * math.pi)
        crown_parts.append(uv_sphere(f"V4_Tiara_JadePearl_{k}", (px, py, pz), (pr, pr * 0.85, pr), jade_glow_mat if k == 3 else jade_mat, 14, 10))

    crown_parts.append(uv_sphere("V4_Tiara_CentralPearl", (0.0, -0.148, 3.550), (0.022, 0.018, 0.024), jade_glow_mat, 16, 12))
    for side in (-1.0, 1.0):
        curl_pts = eval_catmull_rom(
            [(side * 0.026, -0.148, 3.535), (side * 0.068, -0.142, 3.565), (side * 0.094, -0.130, 3.530)],
            8,
        )
        crown_parts.append(tube_path(f"V4_Tiara_CloudScroll_{side}", curl_pts, [0.0062] * 9, silver_mat, segments=8))

    pin_pts = eval_catmull_rom([(-0.232, 0.015, 3.450), (0.020, 0.048, 3.560), (0.252, 0.022, 3.660)], 12)
    pin_r = [0.0045 + 0.0062 * (k / 12.0) for k in range(13)]
    crown_parts.append(tube_path("V4_Jade_Hairpin", pin_pts, pin_r, jade_mat, segments=10))
    crown_parts.append(uv_sphere("V4_Pin_SilverFinial", (0.265, 0.018, 3.668), (0.031, 0.018, 0.025), silver_mat, 16, 12))
    crown_parts.append(uv_sphere("V4_Pin_JadeDrop", (0.272, 0.010, 3.605), (0.015, 0.013, 0.035), jade_glow_mat, 14, 10))

    pin2_pts = eval_catmull_rom([(0.162, 0.045, 3.485), (-0.06, 0.055, 3.575), (-0.228, 0.010, 3.630)], 10)
    crown_parts.append(tube_path("V4_Silver_PinAccent", pin2_pts, [0.0052] * 11, silver_mat, segments=8))
    crown_parts.append(uv_sphere("V4_Pin2_Pearl", (-0.235, 0.006, 3.635), (0.017, 0.015, 0.017), jade_mat, 12, 10))

    # Refine tiara & hairpin proportion (0.78x around crown pivot) so filigree frames her
    # sculpted face gracefully instead of overpowering the portrait silhouette!
    crown_pivot = Vector((0.0, -0.02, 3.56))
    crown_scale = 0.78
    for obj in crown_parts:
        for vert in obj.data.vertices:
            vert.co = crown_pivot + (vert.co - crown_pivot) * crown_scale
        obj.data.update()

    return hair_parts, crown_parts


# -----------------------------------------------------------------------------
# Hero-Weighted Non-Overlapping UV Atlas Packing (6x Face Texel Resolution!)
# -----------------------------------------------------------------------------

def pack_uv_box(obj, u_min, u_max, v_min, v_max):
    """Remap all existing UVs on `obj` cleanly into [u_min..u_max] x [v_min..v_max]."""
    uv_layer = obj.data.uv_layers.active
    if not uv_layer:
        return
    us = [d.uv.x for d in uv_layer.data]
    vs = [d.uv.y for d in uv_layer.data]
    if not us:
        return
    lo_u, hi_u = min(us), max(us)
    lo_v, hi_v = min(vs), max(vs)
    span_u = max(hi_u - lo_u, 1e-6)
    span_v = max(hi_v - lo_v, 1e-6)
    du = u_max - u_min
    dv = v_max - v_min
    for d in uv_layer.data:
        d.uv.x = u_min + ((d.uv.x - lo_u) / span_u) * du
        d.uv.y = v_min + ((d.uv.y - lo_v) / span_v) * dv


def unwrap_head_front_portrait(head_obj, u_min, u_max, v_min, v_max):
    """
    Assign crisp seamless spherical-front UV projection directly to V4_Sculpted_Head
    so her brows, eyes, nose, lips & 花钿 receive ~360x450 pixels of distortion-free detail!
    """
    mesh = head_obj.data
    if not mesh.uv_layers:
        mesh.uv_layers.new(name="UVMap")
    uv_layer = mesh.uv_layers.active
    hx, hy, hz = HEAD_CENTER
    ct, st = math.cos(-HEAD_TILT_RAD), math.sin(-HEAD_TILT_RAD)

    for poly in mesh.polygons:
        # Check whether this polygon crosses the back-of-head seam (+Y)
        loop_us = []
        for li in poly.loop_indices:
            v = mesh.vertices[mesh.loops[li].vertex_index].co
            dx, dy, dz = v.x - hx, v.y - hy, v.z - hz
            ry = dy * ct - dz * st
            rz = dy * st + dz * ct
            # Angle = 0 straight forward (-Y), +/- pi at rear (+Y)
            ang = math.atan2(dx, -ry)
            u_raw = 0.5 + ang / math.tau
            r_len = max(1e-5, math.sqrt(dx * dx + ry * ry + rz * rz))
            v_raw = 0.5 + math.asin(max(-1.0, min(1.0, rz / r_len))) / math.pi
            loop_us.append((li, u_raw, v_raw))

        # Unwrap seam-straddling rear polygons cleanly
        max_u = max(item[1] for item in loop_us)
        min_u = min(item[1] for item in loop_us)
        fix_seam = (max_u - min_u) > 0.5
        for li, u_raw, v_raw in loop_us:
            if fix_seam and u_raw < 0.25:
                u_raw += 1.0
            u_clamped = max(0.0, min(1.0, u_raw))
            uv_layer.data[li].uv = (
                u_min + u_clamped * (u_max - u_min),
                v_min + v_raw * (v_max - v_min),
            )


def build_goddess():
    clear_scene()
    setup_cycles_metal(samples=16, device="CPU")

    scene = bpy.context.scene
    scene["moon_goddess_v4"] = True
    scene["sculpt_voxel_size"] = SCULPT_VOXEL_SIZE
    scene["target_triangles"] = TARGET_TRIS

    silk_mat = make_silk_material()
    brocade_mat = make_indigo_brocade_material()
    skin_mat = make_skin_material()
    face_mat = make_porcelain_face_material()
    hair_mat = make_hair_material()
    silver_mat = make_silver_material()
    jade_mat = make_jade_material(glowing=False)
    jade_glow_mat = make_jade_material(glowing=True)

    head_obj, neck_ears = make_sculpted_head_and_neck(face_mat, skin_mat)
    gown_parts, hand_jade_parts = make_gown_and_drape(silk_mat, brocade_mat, silver_mat, jade_mat, jade_glow_mat, skin_mat)
    hair_parts, crown_parts = make_tang_coiffure_and_crown(hair_mat, silver_mat, jade_mat, jade_glow_mat)

    # Selective decimation so face/head & crown/hands keep maximum sculptural detail
    # while gown/sleeves/hair decimate smoothly to hit ~25,200 total tris!
    body_obj = join_objects(gown_parts + hair_parts, "V4_Body_Gown_Hair")
    detail_obj = join_objects(neck_ears + hand_jade_parts + crown_parts, "V4_Crown_Hands_Detail")

    head_tris = decimate_to_target(head_obj, 5000)
    detail_tris = decimate_to_target(detail_obj, 6200)
    body_tris = decimate_to_target(body_obj, TARGET_TRIS - head_tris - detail_tris)
    print(f"[moon_goddess_v4] Selective tris: head={head_tris:,}, detail={detail_tris:,}, body={body_tris:,}", flush=True)

    # Non-overlapping hero-weighted UV regions inside one 1024x1024 atlas:
    #   [0.01..0.35] x [0.52..0.99] -> Sculpted Porcelain Face & Head (~350x480px!)
    #   [0.01..0.35] x [0.01..0.49] -> Filigree Crown, Hairpin, Neck & Hands (~350x490px!)
    #   [0.37..0.99] x [0.01..0.99] -> Pleated Silk Gown, Sleeves, Sash & Hair (~635x1000px!)
    unwrap_head_front_portrait(head_obj, 0.010, 0.350, 0.520, 0.990)

    smart_uv_unwrap(detail_obj, angle_limit_deg=56.0, island_margin=0.012)
    pack_uv_box(detail_obj, 0.010, 0.350, 0.010, 0.490)

    smart_uv_unwrap(body_obj, angle_limit_deg=56.0, island_margin=0.008)
    pack_uv_box(body_obj, 0.370, 0.990, 0.010, 0.990)

    mesh_obj = join_objects([head_obj, detail_obj, body_obj], "MoonGoddessV4")
    mesh_obj["sculpt_voxel_size"] = SCULPT_VOXEL_SIZE
    mesh_obj["design"] = "Tang celestial contrapposto / high-waist ruqun / sculpted portrait"

    mesh_obj.data.calc_loop_triangles()
    tris = len(mesh_obj.data.loop_triangles)
    print(f"[moon_goddess_v4] Final merged mesh: {tris:,} tris", flush=True)
    if tris < 22000 or tris > 28000:
        raise RuntimeError(f"V4 triangle budget invalid: {tris:,}; expected 22,000–28,000")

    set_smooth_weighted(mesh_obj, angle_deg=44.0)

    tex_dir = tempfile.mkdtemp(prefix="story_moon_goddess_v4_")
    bake_pbr_to_material(
        mesh_obj,
        None,
        "MoonGoddessV4Mat",
        tex_dir,
        size=BAKE_SIZE,
        cage_extrusion=0.055,
        max_ray_distance=0.18,
        bake_emission=True,
        emission_strength=0.45,
        ao_samples=20,
    )

    return mesh_obj, tris


# -----------------------------------------------------------------------------
# Deterministic CPU Cycles Studio Previews (Z-up: front = -Y, back = +Y)
# -----------------------------------------------------------------------------

def look_at(obj, target):
    direction = Vector(target) - obj.location
    obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


def render_studio_previews(mesh_obj, preview_dir):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 24
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 3
    scene.cycles.diffuse_bounces = 2
    scene.cycles.glossy_bounces = 2
    scene.render.resolution_x = 768
    scene.render.resolution_y = 768
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.film_transparent = False
    scene.view_settings.view_transform = "AgX"

    if scene.world is None:
        scene.world = bpy.data.worlds.new("PreviewWorld")
    scene.world.use_nodes = True
    wnt = scene.world.node_tree
    bg = next((n for n in wnt.nodes if n.type == "BACKGROUND"), None)
    if bg:
        bg.inputs["Color"].default_value = (0.010, 0.016, 0.034, 1.0)
        bg.inputs["Strength"].default_value = 0.35

    floor_mat = bpy.data.materials.new("PreviewFloorMat")
    floor_mat.use_nodes = True
    f_bsdf = next(n for n in floor_mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    f_bsdf.inputs["Base Color"].default_value = (0.10, 0.14, 0.22, 1.0)
    f_bsdf.inputs["Roughness"].default_value = 0.65

    floor_mesh = bpy.data.meshes.new("PreviewFloorMesh")
    floor_mesh.from_pydata([(-6, -6, 0), (6, -6, 0), (6, 6, 0), (-6, 6, 0)], [], [(0, 1, 2, 3)])
    floor_mesh.update()
    floor = bpy.data.objects.new("PreviewFloor", floor_mesh)
    bpy.context.collection.objects.link(floor)
    floor.data.materials.append(floor_mat)

    lights = []
    for name, loc, energy, size, color in (
        ("Key",  (-3.2, -4.6, 5.2), 1100.0, 2.8, (0.76, 0.88, 1.00)),
        ("Fill", ( 3.8, -2.8, 3.2),  420.0, 3.6, (0.36, 0.50, 0.80)),
        ("Rim",  ( 1.2,  4.8, 4.6),  950.0, 2.4, (0.82, 0.92, 1.00)),
    ):
        ldata = bpy.data.lights.new(name, "AREA")
        ldata.energy = energy
        ldata.shape = "DISK"
        ldata.size = size
        ldata.color = color
        lobj = bpy.data.objects.new(name, ldata)
        bpy.context.collection.objects.link(lobj)
        lobj.location = Vector(loc)
        look_at(lobj, (0.0, 0.0, 2.2))
        lights.append(lobj)

    cam_data = bpy.data.cameras.new("StudioCamera")
    cam = bpy.data.objects.new("StudioCamera", cam_data)
    bpy.context.collection.objects.link(cam)
    scene.camera = cam

    shots = [
        ("moon_goddess_v4_front.png", (-0.85, -5.85, 2.05), (0.0, 0.0, 1.85), 52.0),
        ("moon_goddess_v4_face.png",  ( 1.05, -1.85, 3.30), (0.0, -0.05, 3.20), 62.0),
        ("moon_goddess_v4_back.png",  ( 2.65,  5.10, 2.55), (0.0, 0.10, 1.92), 48.0),
    ]
    for fname, cloc, ctgt, lens in shots:
        cam.location = Vector(cloc)
        cam.data.lens = lens
        look_at(cam, ctgt)
        scene.render.filepath = os.path.join(preview_dir, fname)
        bpy.ops.render.render(write_still=True)
        print(f"[preview] {scene.render.filepath}", flush=True)

    bpy.data.objects.remove(floor, do_unlink=True)
    bpy.data.objects.remove(cam, do_unlink=True)
    for lobj in lights:
        bpy.data.objects.remove(lobj, do_unlink=True)


def run():
    preview_dir = os.path.join(REPO_ROOT, "renders", "assets", "story")
    os.makedirs(preview_dir, exist_ok=True)

    with blender_exclusive_lock():
        started = time.time()
        mesh_obj, tris = build_goddess()

        render_studio_previews(mesh_obj, preview_dir)

        orient_and_ground_for_three(
            [mesh_obj],
            ground_z=True,
            flip_front_minus_y_to_minus_z=True,
        )

        out_path = os.path.join(REPO_ROOT, "public", "assets", "story", "moon_goddess_v4.glb")
        export_glb([mesh_obj], out_path)

        print(
            f"[moon_goddess_v4] complete: {tris:,} tris; {time.time() - started:.1f}s",
            flush=True,
        )


if __name__ == "__main__":
    run()
