"""
Moon Goddess V5 — Museum-Grade Deterministic Solo-CPU Blender 5.2.1 Sculpt & PBR Bake
=====================================================================================
Owner: @story (Round V7 — guided by waveI1a_goddess_v5_sculpt.md)

Outputs:
    public/assets/story/moon_goddess_v5.glb     (~31.5k tris, <= 5.5 MB, 1.72m height,
                                                 single 1024px BaseColor + Normal + ORM + Emissive)
    renders/assets/story/moon_goddess_v5_front.png
    renders/assets/story/moon_goddess_v5_face.png
    renders/assets/story/moon_goddess_v5_back.png

Safety & Hardware Contract (16 GB M4):
    - Exclusive OS flock via tools/blender/lib/lock.py (/tmp/moon_palace_blender.lock)
    - Cycles CPU ONLY (scene.cycles.device = 'CPU')
    - SCULPT_VOXEL_SIZE = 0.0085 (>= 0.0085 budget)
    - Exported at exact 1.72 m scale (`V5_EXPORT_SCALE = 1.72 / 3.74`) BEFORE baking so
      1024px atlas texel density and bake cages operate on the final geometry.
    - Feet at Three.js y = 0, face pointing Three.js -Z (`flip_front_minus_y_to_minus_z=True`).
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

SCULPT_VOXEL_SIZE = 0.0085
TARGET_TRIS = 34400
BAKE_SIZE = 1024

V5_EXPORT_SCALE = 1.72 / 3.74  # 0.4598930481
V5_MIN_TRIS = 26000
V5_MAX_TRIS = 36000

ASSET_TAG = "v5"
ASSET_NAME = "MoonGoddessV5"

# Modeling-space head reference (pre-export-scale; scaled by V5_EXPORT_SCALE before bake/export)
HEAD_CENTER = (0.0, -0.042, 3.240)
HEAD_TILT_RAD = math.radians(-6.0)


# -----------------------------------------------------------------------------
# Head Transform Helper (exact match to HEAD_TILT_RAD so 3D relief sits flush!)
# -----------------------------------------------------------------------------

def head_pt(lx, ly, lz):
    """Transform local head-frame coords (face -Y, up +Z) by HEAD_TILT_RAD around HEAD_CENTER."""
    ct, st = math.cos(HEAD_TILT_RAD), math.sin(HEAD_TILT_RAD)
    ry = ly * ct - lz * st
    rz = ly * st + lz * ct
    return (HEAD_CENTER[0] + lx, HEAD_CENTER[1] + ry, HEAD_CENTER[2] + rz)


# -----------------------------------------------------------------------------
# Procedural PBR Source Materials (baked into ONE 1024px PBR atlas!)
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


def make_v5_silk_material():
    """
    Luminous pale celadon-moonlight Tang ice-silk (unclipped linear <= 0.78):
    Subtle height gradation, woven silk micro-bump, and silver cloud-scroll hem brocade.
    """
    mat, nt, bsdf, tc = _new_bsdf_mat("V5_Ice_Silk")

    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Object"], sep.inputs["Vector"])

    # Height range in final 1.72m baked object space (0.0 .. 1.34m bodice)
    map_h = nt.nodes.new("ShaderNodeMapRange")
    map_h.inputs["From Min"].default_value = 0.0
    map_h.inputs["From Max"].default_value = 2.92 * V5_EXPORT_SCALE
    nt.links.new(sep.outputs["Z"], map_h.inputs["Value"])

    noise_w = nt.nodes.new("ShaderNodeTexNoise")
    noise_w.inputs["Scale"].default_value = 88.0
    noise_w.inputs["Detail"].default_value = 5.0
    noise_w.inputs["Roughness"].default_value = 0.52
    nt.links.new(tc.outputs["Object"], noise_w.inputs["Vector"])

    wave_v = nt.nodes.new("ShaderNodeTexWave")
    wave_v.wave_type = "BANDS"
    wave_v.bands_direction = "X"
    wave_v.inputs["Scale"].default_value = 58.0
    wave_v.inputs["Distortion"].default_value = 4.0
    wave_v.inputs["Detail"].default_value = 4.0
    nt.links.new(tc.outputs["Object"], wave_v.inputs["Vector"])

    # Refined glacial celadon-silver skirt -> luminous ivory-ice silk bodice
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = (0.44, 0.56, 0.67, 1.0)
    e_mid = ramp.color_ramp.elements.new(0.45)
    e_mid.color = (0.56, 0.66, 0.74, 1.0)
    ramp.color_ramp.elements[1].position = 1.0
    ramp.color_ramp.elements[1].color = (0.67, 0.74, 0.80, 1.0)
    nt.links.new(map_h.outputs["Result"], ramp.inputs["Fac"])

    hem_lo = nt.nodes.new("ShaderNodeMapRange")
    hem_lo.inputs["From Min"].default_value = 0.03 * V5_EXPORT_SCALE
    hem_lo.inputs["From Max"].default_value = 0.09 * V5_EXPORT_SCALE
    nt.links.new(sep.outputs["Z"], hem_lo.inputs["Value"])

    hem_hi = nt.nodes.new("ShaderNodeMapRange")
    hem_hi.inputs["From Min"].default_value = 0.30 * V5_EXPORT_SCALE
    hem_hi.inputs["From Max"].default_value = 0.16 * V5_EXPORT_SCALE
    nt.links.new(sep.outputs["Z"], hem_hi.inputs["Value"])

    hem_band = nt.nodes.new("ShaderNodeMath")
    hem_band.operation = "MULTIPLY"
    nt.links.new(hem_lo.outputs["Result"], hem_band.inputs[0])
    nt.links.new(hem_hi.outputs["Result"], hem_band.inputs[1])

    brocade_pat = nt.nodes.new("ShaderNodeTexWave")
    brocade_pat.wave_type = "BANDS"
    brocade_pat.bands_direction = "DIAGONAL"
    brocade_pat.inputs["Scale"].default_value = 28.0
    brocade_pat.inputs["Distortion"].default_value = 5.0
    brocade_pat.inputs["Detail"].default_value = 4.0
    nt.links.new(tc.outputs["Object"], brocade_pat.inputs["Vector"])

    hem_mask = nt.nodes.new("ShaderNodeMath")
    hem_mask.operation = "MULTIPLY"
    nt.links.new(hem_band.outputs["Value"], hem_mask.inputs[0])
    nt.links.new(brocade_pat.outputs["Fac"], hem_mask.inputs[1])

    mix_weave = nt.nodes.new("ShaderNodeMix")
    mix_weave.data_type = "RGBA"
    mix_weave.inputs["Factor"].default_value = 0.08
    nt.links.new(ramp.outputs["Color"], mix_weave.inputs["A"])
    nt.links.new(noise_w.outputs["Color"], mix_weave.inputs["B"])

    mix_hem = nt.nodes.new("ShaderNodeMix")
    mix_hem.data_type = "RGBA"
    mix_hem.inputs["B"].default_value = (0.78, 0.85, 0.92, 1.0)
    nt.links.new(hem_mask.outputs["Value"], mix_hem.inputs["Factor"])
    nt.links.new(mix_weave.outputs["Result"], mix_hem.inputs["A"])
    nt.links.new(mix_hem.outputs["Result"], bsdf.inputs["Base Color"])

    rgh_map = nt.nodes.new("ShaderNodeMapRange")
    rgh_map.inputs["To Min"].default_value = 0.43
    rgh_map.inputs["To Max"].default_value = 0.56
    nt.links.new(noise_w.outputs["Fac"], rgh_map.inputs["Value"])
    nt.links.new(rgh_map.outputs["Result"], bsdf.inputs["Roughness"])

    met_add = nt.nodes.new("ShaderNodeMath")
    met_add.operation = "MULTIPLY_ADD"
    met_add.inputs[1].default_value = 0.22
    met_add.inputs[2].default_value = 0.06
    nt.links.new(hem_mask.outputs["Value"], met_add.inputs[0])
    nt.links.new(met_add.outputs["Value"], bsdf.inputs["Metallic"])

    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.38

    bump_mix = nt.nodes.new("ShaderNodeMath")
    bump_mix.operation = "MULTIPLY_ADD"
    bump_mix.inputs[1].default_value = 0.45
    nt.links.new(wave_v.outputs["Fac"], bump_mix.inputs[0])
    nt.links.new(noise_w.outputs["Fac"], bump_mix.inputs[2])

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.16
    bump.inputs["Distance"].default_value = 0.0015
    nt.links.new(bump_mix.outputs["Value"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_indigo_brocade_material():
    """Deep nocturnal indigo-silver silk brocade for 交领 lapels, 云肩 trim & high-waist sash."""
    mat, nt, bsdf, tc = _new_bsdf_mat("V5_IndigoBrocade")

    wave = nt.nodes.new("ShaderNodeTexWave")
    wave.inputs["Scale"].default_value = 38.0
    wave.inputs["Distortion"].default_value = 4.2
    nt.links.new(tc.outputs["Object"], wave.inputs["Vector"])

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.22
    ramp.color_ramp.elements[0].color = (0.055, 0.095, 0.195, 1.0)
    ramp.color_ramp.elements[1].position = 0.82
    ramp.color_ramp.elements[1].color = (0.26, 0.40, 0.56, 1.0)
    nt.links.new(wave.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])

    bsdf.inputs["Roughness"].default_value = 0.48
    bsdf.inputs["Metallic"].default_value = 0.22

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.18
    bump.inputs["Distance"].default_value = 0.0015
    nt.links.new(wave.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_v5_porcelain_material():
    """Warm-neutral Song/Tang moon-ivory porcelain for neck, hands, eyelids & nose relief."""
    mat, nt, bsdf, tc = _new_bsdf_mat("V5_Porcelain_Skin")
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 62.0
    noise.inputs["Detail"].default_value = 3.0
    noise.inputs["Roughness"].default_value = 0.42
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])

    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.inputs["A"].default_value = (0.72, 0.70, 0.73, 1.0)
    mix.inputs["B"].default_value = (0.68, 0.65, 0.70, 1.0)
    mul = nt.nodes.new("ShaderNodeMath")
    mul.operation = "MULTIPLY"
    mul.inputs[1].default_value = 0.12
    nt.links.new(noise.outputs["Fac"], mul.inputs[0])
    nt.links.new(mul.outputs["Value"], mix.inputs["Factor"])
    nt.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])

    bsdf.inputs["Roughness"].default_value = 0.58
    bsdf.inputs["Metallic"].default_value = 0.0
    if "Subsurface Weight" in bsdf.inputs:
        bsdf.inputs["Subsurface Weight"].default_value = 0.035
    if "Subsurface Radius" in bsdf.inputs:
        bsdf.inputs["Subsurface Radius"].default_value = (1.0, 0.45, 0.35)

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.055
    bump.inputs["Distance"].default_value = 0.0007
    nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_v5_porcelain_face_material():
    """
    Warm-neutral Song/Tang moon-ivory facial porcelain with subtle cheek blush,
    soft orbital/nose-side contour, and fine skin micro-grain (calibrated for final
    1.72m baked object coords!). Eyes, brows, eyeliner, lips & 花钿 are now physical
    3D relief geometry with dedicated materials baked cleanly into the single atlas!
    """
    mat, nt, bsdf, tc = _new_bsdf_mat("V5_Porcelain_Face")
    s = V5_EXPORT_SCALE
    scaled_center = (HEAD_CENTER[0] * s, HEAD_CENTER[1] * s, HEAD_CENTER[2] * s)

    sub_c = nt.nodes.new("ShaderNodeVectorMath")
    sub_c.operation = "SUBTRACT"
    sub_c.inputs[1].default_value = scaled_center
    nt.links.new(tc.outputs["Object"], sub_c.inputs[0])

    rot_x = nt.nodes.new("ShaderNodeVectorRotate")
    rot_x.rotation_type = "X_AXIS"
    rot_x.inputs["Angle"].default_value = -HEAD_TILT_RAD
    nt.links.new(sub_c.outputs["Vector"], rot_x.inputs["Vector"])

    # Normalize back to unscaled head units so contour distances stay exact
    inv_s = nt.nodes.new("ShaderNodeVectorMath")
    inv_s.operation = "SCALE"
    inv_s.inputs["Scale"].default_value = 1.0 / s
    nt.links.new(rot_x.outputs["Vector"], inv_s.inputs[0])

    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(inv_s.outputs["Vector"], sep.inputs["Vector"])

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

    # Warm-neutral moon-ivory porcelain base + delicate rosy-peach cheekbone blush
    cheek_dx = m_op("DIVIDE", m_op("SUBTRACT", ax, 0.062), 0.044)
    cheek_dz = m_op("DIVIDE", m_op("ADD", pz, 0.032), 0.040)
    cheek_d = m_op("SQRT", m_op("ADD", m_op("MULTIPLY", cheek_dx, cheek_dx), m_op("MULTIPLY", cheek_dz, cheek_dz)))
    cheek_fac = m_op("MULTIPLY", m_smooth(cheek_d, 1.0, 0.0, 0.0, 0.24), front_mask)
    col = m_mix_col(cheek_fac, (0.73, 0.71, 0.74, 1.0), (0.72, 0.56, 0.60, 1.0))

    # Subtle jaw/under-chin sculptural depth
    jaw_fac = m_op("MULTIPLY", m_smooth(pz, -0.118, -0.192, 0.0, 0.24), front_mask)
    col = m_mix_col(jaw_fac, col, (0.48, 0.50, 0.58, 1.0))

    # Soft cool-lavender orbital hollow shade beneath sculpted brow arch
    orb_dx = m_op("DIVIDE", m_op("SUBTRACT", ax, 0.044), 0.032)
    orb_dz = m_op("DIVIDE", m_op("SUBTRACT", pz, 0.004), 0.022)
    orb_d = m_op("SQRT", m_op("ADD", m_op("MULTIPLY", orb_dx, orb_dx), m_op("MULTIPLY", orb_dz, orb_dz)))
    orb_fac = m_op("MULTIPLY", m_smooth(orb_d, 1.0, 0.18, 0.0, 0.28), front_mask)
    col = m_mix_col(orb_fac, col, (0.48, 0.51, 0.62, 1.0))

    # Subtle nose-bridge lateral contour
    ns_dx = m_op("DIVIDE", m_op("SUBTRACT", ax, 0.016), 0.010)
    ns_dz = m_op("DIVIDE", m_op("ADD", pz, 0.020), 0.034)
    ns_d = m_op("SQRT", m_op("ADD", m_op("MULTIPLY", ns_dx, ns_dx), m_op("MULTIPLY", ns_dz, ns_dz)))
    ns_fac = m_op("MULTIPLY", m_smooth(ns_d, 1.0, 0.18, 0.0, 0.22), front_mask)
    col = m_mix_col(ns_fac, col, (0.52, 0.54, 0.63, 1.0))

    nt.links.new(col, bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.58
    bsdf.inputs["Metallic"].default_value = 0.0
    if "Subsurface Weight" in bsdf.inputs:
        bsdf.inputs["Subsurface Weight"].default_value = 0.035
    if "Subsurface Radius" in bsdf.inputs:
        bsdf.inputs["Subsurface Radius"].default_value = (1.0, 0.45, 0.35)

    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 62.0
    noise.inputs["Detail"].default_value = 3.0
    noise.inputs["Roughness"].default_value = 0.42
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.055
    bump.inputs["Distance"].default_value = 0.0007
    nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_sclera_material():
    """Luminous porcelain-white eye sclera with delicate satin sheen."""
    mat, _, bsdf, _ = _new_bsdf_mat("V5_EyeSclera")
    bsdf.inputs["Base Color"].default_value = (0.84, 0.86, 0.90, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.22
    bsdf.inputs["Metallic"].default_value = 0.0
    return mat


def make_iris_material():
    """Deep serene downcast midnight-indigo iris."""
    mat, _, bsdf, _ = _new_bsdf_mat("V5_EyeIris")
    bsdf.inputs["Base Color"].default_value = (0.015, 0.028, 0.072, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.14
    bsdf.inputs["Metallic"].default_value = 0.04
    return mat


def make_catchlight_material():
    """Tiny moonlit corneal catchlight pinpoint."""
    mat, _, bsdf, _ = _new_bsdf_mat("V5_EyeCatchlight")
    bsdf.inputs["Base Color"].default_value = (0.94, 0.97, 1.00, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.08
    bsdf.inputs["Metallic"].default_value = 0.0
    bsdf.inputs["Emission Color"].default_value = (0.85, 0.93, 1.00, 1.0)
    bsdf.inputs["Emission Strength"].default_value = 0.35
    return mat


def make_lip_material():
    """Classical Tang muted coral-rose porcelain petal lips (点绛唇)."""
    mat, _, bsdf, _ = _new_bsdf_mat("V5_RoseLip")
    bsdf.inputs["Base Color"].default_value = (0.56, 0.24, 0.32, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.36
    bsdf.inputs["Metallic"].default_value = 0.0
    return mat


def make_huadian_material():
    """Azure-celadon crescent forehead mark (月牙花钿)."""
    mat, _, bsdf, _ = _new_bsdf_mat("V5_AzureHuadian")
    bsdf.inputs["Base Color"].default_value = (0.20, 0.62, 0.90, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.26
    bsdf.inputs["Metallic"].default_value = 0.12
    bsdf.inputs["Emission Color"].default_value = (0.18, 0.56, 0.85, 1.0)
    bsdf.inputs["Emission Strength"].default_value = 0.32
    return mat


def make_hair_material():
    """Deep ink-obsidian silky Tang hair with fine longitudinal strand bump."""
    mat, nt, bsdf, tc = _new_bsdf_mat("V5_MatteObsidianHair")

    mapping = nt.nodes.new("ShaderNodeMapping")
    mapping.inputs["Scale"].default_value = (82.0, 82.0, 9.0)
    nt.links.new(tc.outputs["Object"], mapping.inputs["Vector"])

    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 1.8
    noise.inputs["Detail"].default_value = 6.0
    noise.inputs["Roughness"].default_value = 0.60
    nt.links.new(mapping.outputs["Vector"], noise.inputs["Vector"])

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.20
    ramp.color_ramp.elements[0].color = (0.008, 0.011, 0.024, 1.0)
    ramp.color_ramp.elements[1].position = 0.85
    ramp.color_ramp.elements[1].color = (0.028, 0.042, 0.078, 1.0)
    nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])

    rgh = nt.nodes.new("ShaderNodeMapRange")
    rgh.inputs["To Min"].default_value = 0.32
    rgh.inputs["To Max"].default_value = 0.48
    nt.links.new(noise.outputs["Fac"], rgh.inputs["Value"])
    nt.links.new(rgh.outputs["Result"], bsdf.inputs["Roughness"])
    bsdf.inputs["Metallic"].default_value = 0.08

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.24
    bump.inputs["Distance"].default_value = 0.002
    nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_silver_material():
    """Chased moon-silver filigree for upturned crescent tiara, 璎珞 chains & hairpin finial."""
    mat, nt, bsdf, tc = _new_bsdf_mat("V5_ChasedMoonSilver")
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 110.0
    noise.inputs["Detail"].default_value = 5.0
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])

    bsdf.inputs["Base Color"].default_value = (0.72, 0.80, 0.89, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.26
    bsdf.inputs["Metallic"].default_value = 0.86

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.12
    bump.inputs["Distance"].default_value = 0.001
    nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_jade_material(glowing=False):
    """Carved archaic celadon jade for 玉簪, waist 禁步 pendants, tiara pearls & 月玦 token."""
    mat, nt, bsdf, tc = _new_bsdf_mat("V5_CeladonJadeGlow" if glowing else "V5_CeladonJade")
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 52.0
    noise.inputs["Detail"].default_value = 5.0
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.2
    ramp.color_ramp.elements[0].color = (0.18, 0.48, 0.45, 1.0)
    ramp.color_ramp.elements[1].position = 0.8
    ramp.color_ramp.elements[1].color = (0.44, 0.76, 0.70, 1.0)
    nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])

    bsdf.inputs["Roughness"].default_value = 0.24
    bsdf.inputs["Metallic"].default_value = 0.08
    if glowing:
        bsdf.inputs["Emission Color"].default_value = (0.20, 0.62, 0.58, 1.0)
        bsdf.inputs["Emission Strength"].default_value = 0.62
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


def uv_sphere(name, loc, scale, mat, u=24, v=16, rot=(0.0, 0.0, 0.0)):
    bm = bmesh.new()
    ret = bmesh.ops.create_uvsphere(bm, u_segments=u, v_segments=v, radius=1.0)
    bmesh.ops.scale(bm, vec=Vector(scale), verts=ret["verts"])
    if any(abs(r) > 1e-6 for r in rot):
        bmesh.ops.rotate(bm, cent=(0.0, 0.0, 0.0), matrix=Euler(rot, "XYZ").to_matrix(), verts=ret["verts"])
    bmesh.ops.translate(bm, vec=Vector(loc), verts=ret["verts"])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return mesh_object(name, bm, mat)


def mesh_uv_sphere(name, loc, scale, mat, u=20, v=14, rot=(0.0, 0.0, 0.0)):
    return uv_sphere(name, loc, scale, mat, u=u, v=v, rot=rot)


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


def tube_path(name, points, radii, mat, segments=12, squash_xy=(1.0, 1.0), cap=True):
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


def add_curve_detail(parts, name, points, radius, mat, segments=8, squash_xy=(1.0, 1.0)):
    pts = eval_catmull_rom(points, max(4, len(points) * 3))
    parts.append(tube_path(name, pts, [radius] * len(pts), mat, segments=segments, squash_xy=squash_xy, cap=True))


def add_tapered_curve_detail(parts, name, points, r0, r1, mat, segments=8, squash_xy=(1.0, 1.0)):
    pts = eval_catmull_rom(points, max(4, len(points) * 3))
    radii = [r0 + (r1 - r0) * (i / max(1, len(pts) - 1)) for i in range(len(pts))]
    parts.append(tube_path(name, pts, radii, mat, segments=segments, squash_xy=squash_xy, cap=True))


def add_bell_taper_curve(parts, name, points, r_edge, r_mid, mat, segments=8, squash_xy=(1.0, 1.0)):
    """Tapered curve thickest in the middle and delicate at both ends (ideal for eyelids & lips)."""
    pts = eval_catmull_rom(points, max(6, len(points) * 3))
    n = max(1, len(pts) - 1)
    radii = [r_edge + (r_mid - r_edge) * math.sin(math.pi * (i / n)) for i in range(len(pts))]
    parts.append(tube_path(name, pts, radii, mat, segments=segments, squash_xy=squash_xy, cap=True))


def add_flat_ribbon(parts, name, points, width, thickness, mat):
    """Genuine slender opaque silk ribbon tapering gracefully toward both tips."""
    pts = eval_catmull_rom(points, max(12, len(points) * 4))
    n = max(1, len(pts) - 1)
    radii = [width * (0.52 + 0.48 * math.sin(math.pi * (i / n))) for i in range(len(pts))]
    parts.append(
        tube_path(
            name,
            pts,
            radii,
            mat,
            segments=10,
            squash_xy=(1.0, thickness / max(width, 1e-5)),
            cap=True,
        )
    )


def apply_object_scale(objects, scale):
    for obj in objects:
        obj.scale = (scale, scale, scale)
        bpy.context.view_layer.objects.active = obj
        obj.select_set(True)
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        obj.select_set(False)


def set_final_object_metadata(obj):
    obj["asset"] = "moon_goddess_v5"
    obj["design"] = (
        "Tang Song porcelain celestial goddess; sculpted 3D eyes/brows/nose/lips; "
        "fei-xian loops & 18 flowing locks; five-finger lotus hand; celadon yuejue; pibo silk"
    )
    obj["front_axis"] = "-Y_Blend_To_-Z_Three"
    obj["feet_z"] = 0.0
    obj["height_m"] = 1.72


# -----------------------------------------------------------------------------
# 1. V5 Sculpted Classical Tang/Song Porcelain Head, 3D Facial Relief & Neck
# -----------------------------------------------------------------------------

def build_head_and_face(face_mat, skin_mat, hair_mat, sclera_mat, iris_mat, catch_mat, lip_mat, huadian_mat):
    """
    Classical Tang/Song porcelain portrait sculpture with physical 3D facial relief
    (almond sclera + dark iris + catchlight, upper/lower sculpted eyelids, crisp ink
    phoenix eyeliner, sculpted willow brows, straight nose bridge + alae + nostrils,
    Cupid's-bow rose lips, and 3D azure crescent 花钿) — ALL transformed strictly by
    head_pt() so every detail sits 100% flush on the tilted porcelain head!
    """
    bm = bmesh.new()
    ret = bmesh.ops.create_uvsphere(bm, u_segments=56, v_segments=42, radius=1.0)

    for v in ret["verts"]:
        x = v.co.x * 0.144
        y = v.co.y * 0.166
        z = v.co.z * 0.190

        # Classical Tang oval-heart jawline (soft mandible fullness, graceful chin)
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

            # Subtle orbital socket recession so 3D sclera & eyelids nestle cleanly!
            brow_d = math.hypot((ax - 0.045) / 0.040, (z - 0.032) / 0.018)
            if brow_d < 1.0:
                y -= 0.0082 * (1.0 - brow_d * brow_d) * front_w

            orb_d = math.hypot((ax - 0.044) / 0.033, (z - 0.000) / 0.022)
            if orb_d < 1.0:
                y += 0.0165 * ((1.0 - orb_d * orb_d) ** 1.45) * front_w

            cheek_d = math.hypot((ax - 0.068) / 0.045, (z + 0.030) / 0.038)
            if cheek_d < 1.0:
                y -= 0.0095 * ((1.0 - cheek_d * cheek_d) ** 1.45) * front_w

            # Base nasal mound supporting the crisp 3D nose bridge & tip
            if -0.062 < z < 0.028 and ax < 0.024:
                nt = (0.028 - z) / 0.090
                nw = 0.012 + 0.010 * nt
                if ax < nw:
                    profile = math.cos((ax / nw) * math.pi * 0.5)
                    proj = (0.005 + 0.018 * math.sin(min(1.0, nt) * math.pi * 0.62)) * profile
                    y -= proj * front_w

            phil_d = math.hypot(x / 0.009, (z + 0.068) / 0.010)
            if phil_d < 1.0:
                y += 0.0042 * (1.0 - phil_d * phil_d) * front_w

            # Subtle lip support mound + mentolabial chin cleft
            lip_mound = math.hypot(x / 0.030, (z + 0.085) / 0.018)
            if lip_mound < 1.0:
                y -= 0.0065 * ((1.0 - lip_mound * lip_mound) ** 1.4) * front_w
            cleft_d = math.hypot(x / 0.024, (z + 0.108) / 0.012)
            if cleft_d < 1.0:
                y += 0.0050 * (1.0 - cleft_d * cleft_d) * front_w

        v.co = Vector(head_pt(x, y, z))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    head_base = mesh_object("V5_Porcelain_Head", bm, face_mat)

    relief_parts = []
    tilt_euler = (HEAD_TILT_RAD, 0.0, 0.0)

    # Helper to compute exact base-ellipsoid front surface Y at local (lx, lz)
    def face_surf_y(lx, lz):
        r2 = (lx / 0.144) ** 2 + (lz / 0.190) ** 2
        return -0.166 * math.sqrt(max(0.05, 1.0 - r2))

    # ------------------------------------------------------------------
    # 1) Sculpted 3D Phoenix Eyes (sclera, dark iris, catchlight, lids, liner, willow brows)
    # ------------------------------------------------------------------
    for side in (-1.0, 1.0):
        ex = side * 0.044
        ey_base = face_surf_y(ex, -0.001)  # ~ -0.158

        # Almond porcelain-white sclera nestled cleanly inside orbital socket
        relief_parts.append(
            mesh_uv_sphere(
                f"V5_EyeSclera_{'L' if side < 0 else 'R'}",
                head_pt(ex, ey_base + 0.010, -0.001),
                (0.0205, 0.0120, 0.0092),
                sclera_mat,
                u=16,
                v=10,
                rot=tilt_euler,
            )
        )

        # Serene downcast midnight-indigo iris flush on sclera front
        relief_parts.append(
            mesh_uv_sphere(
                f"V5_EyeIris_{'L' if side < 0 else 'R'}",
                head_pt(ex, ey_base - 0.0008, -0.0020),
                (0.0094, 0.0034, 0.0080),
                iris_mat,
                u=14,
                v=8,
                rot=tilt_euler,
            )
        )

        # Crisp moonlit corneal catchlight
        relief_parts.append(
            mesh_uv_sphere(
                f"V5_EyeCatchlight_{'L' if side < 0 else 'R'}",
                head_pt(ex - side * 0.0026, ey_base - 0.0036, 0.0014),
                (0.0022, 0.0012, 0.0022),
                catch_mat,
                u=8,
                v=6,
                rot=tilt_euler,
            )
        )

        # Sculpted upper almond eyelid (skin relief hugging sclera cleanly!)
        upper_lid = [
            head_pt(side * 0.023, face_surf_y(0.023, -0.002) + 0.005, -0.0015),
            head_pt(side * 0.037, face_surf_y(0.037,  0.006) - 0.0015, 0.0068),
            head_pt(side * 0.051, face_surf_y(0.051,  0.007) - 0.0010, 0.0072),
            head_pt(side * 0.065, face_surf_y(0.065,  0.003) + 0.004,  0.0038),
        ]
        add_bell_taper_curve(
            relief_parts,
            f"V5_UpperEyelid_{'L' if side < 0 else 'R'}",
            upper_lid,
            0.0020,
            0.0038,
            skin_mat,
            segments=8,
            squash_xy=(1.25, 0.58),
        )

        # Fine dark ink-obsidian upper lash liner with delicate upturned phoenix flick
        liner = [
            head_pt(side * 0.023, face_surf_y(0.023, -0.002) + 0.003, -0.0025),
            head_pt(side * 0.037, face_surf_y(0.037,  0.004) - 0.0035, 0.0046),
            head_pt(side * 0.052, face_surf_y(0.052,  0.005) - 0.0028, 0.0054),
            head_pt(side * 0.067, face_surf_y(0.067,  0.004) + 0.0015, 0.0048),
            head_pt(side * 0.072, face_surf_y(0.072,  0.007) + 0.0035, 0.0075),
        ]
        add_bell_taper_curve(
            relief_parts,
            f"V5_UpperLiner_{'L' if side < 0 else 'R'}",
            liner,
            0.0010,
            0.0024,
            hair_mat,
            segments=6,
            squash_xy=(1.15, 0.52),
        )

        # Delicate lower eyelid skin fold
        lower_lid = [
            head_pt(side * 0.025, face_surf_y(0.025, -0.006) + 0.004, -0.0055),
            head_pt(side * 0.042, face_surf_y(0.042, -0.009) + 0.000, -0.0092),
            head_pt(side * 0.058, face_surf_y(0.058, -0.007) + 0.002, -0.0070),
            head_pt(side * 0.066, face_surf_y(0.066, -0.003) + 0.005, -0.0025),
        ]
        add_bell_taper_curve(
            relief_parts,
            f"V5_LowerEyelid_{'L' if side < 0 else 'R'}",
            lower_lid,
            0.0012,
            0.0024,
            skin_mat,
            segments=7,
            squash_xy=(1.2, 0.48),
        )

        # Graceful classical Tang willow-leaf eyebrows (远山眉) sitting 100% flush on brow ridge!
        brow_pts = [
            head_pt(side * 0.019, face_surf_y(0.019, 0.028) - 0.0035, 0.0285),
            head_pt(side * 0.039, face_surf_y(0.039, 0.039) - 0.0068, 0.0395),
            head_pt(side * 0.058, face_surf_y(0.058, 0.041) - 0.0062, 0.0405),
            head_pt(side * 0.075, face_surf_y(0.075, 0.033) - 0.0025, 0.0335),
        ]
        add_bell_taper_curve(
            relief_parts,
            f"V5_WillowBrow_{'L' if side < 0 else 'R'}",
            brow_pts,
            0.0010,
            0.0032,
            hair_mat,
            segments=7,
            squash_xy=(1.25, 0.45),
        )

    # ------------------------------------------------------------------
    # 2) Classical Straight Tang Nose Bridge, Rounded Tip, Alae & Nostrils
    # ------------------------------------------------------------------
    add_tapered_curve_detail(
        relief_parts,
        "V5_Straight_Nose_Bridge",
        [
            head_pt(0.0, face_surf_y(0.0,  0.028) - 0.002,  0.028),
            head_pt(0.0, face_surf_y(0.0,  0.002) - 0.011,  0.002),
            head_pt(0.0, face_surf_y(0.0, -0.028) - 0.020, -0.028),
            head_pt(0.0, face_surf_y(0.0, -0.052) - 0.026, -0.052),
        ],
        0.0092,
        0.0086,
        skin_mat,
        segments=10,
        squash_xy=(0.74, 0.85),
    )

    tip_y = face_surf_y(0.0, -0.055) - 0.026
    relief_parts.append(
        mesh_uv_sphere(
            "V5_Rounded_Nose_Tip",
            head_pt(0.0, tip_y, -0.055),
            (0.0128, 0.0112, 0.0108),
            skin_mat,
            u=16,
            v=10,
            rot=tilt_euler,
        )
    )

    for side in (-1.0, 1.0):
        relief_parts.append(
            mesh_uv_sphere(
                f"V5_Nasal_Ala_{'L' if side < 0 else 'R'}",
                head_pt(side * 0.0135, tip_y + 0.0075, -0.056),
                (0.0068, 0.0065, 0.0056),
                skin_mat,
                u=10,
                v=8,
                rot=tilt_euler,
            )
        )
        relief_parts.append(
            mesh_uv_sphere(
                f"V5_Nostril_{'L' if side < 0 else 'R'}",
                head_pt(side * 0.0082, tip_y + 0.0052, -0.0612),
                (0.0040, 0.0028, 0.0018),
                hair_mat,
                u=8,
                v=6,
                rot=tilt_euler,
            )
        )

    # ------------------------------------------------------------------
    # 3) Sculpted Cupid's-Bow Coral-Rose Tang Petal Lips (点绛唇)
    # ------------------------------------------------------------------
    ly_lip = face_surf_y(0.0, -0.084) - 0.0095  # ~ -0.1585 (flush on mouth mound!)
    upper_lip = [
        head_pt(-0.024, face_surf_y(0.024, -0.084) - 0.002, -0.0845),
        head_pt(-0.011, ly_lip - 0.0012, -0.0802),
        head_pt( 0.000, ly_lip - 0.0018, -0.0830),
        head_pt( 0.011, ly_lip - 0.0012, -0.0802),
        head_pt( 0.024, face_surf_y(0.024, -0.084) - 0.002, -0.0845),
    ]
    add_bell_taper_curve(
        relief_parts,
        "V5_Bow_Upper_Lip",
        upper_lip,
        0.0018,
        0.0050,
        lip_mat,
        segments=8,
        squash_xy=(1.12, 0.62),
    )

    lower_lip = [
        head_pt(-0.020, face_surf_y(0.020, -0.090) - 0.002, -0.0890),
        head_pt(-0.009, ly_lip - 0.0015, -0.0928),
        head_pt( 0.000, ly_lip - 0.0022, -0.0938),
        head_pt( 0.009, ly_lip - 0.0015, -0.0928),
        head_pt( 0.020, face_surf_y(0.020, -0.090) - 0.002, -0.0890),
    ]
    add_bell_taper_curve(
        relief_parts,
        "V5_Rose_Lower_Lip",
        lower_lip,
        0.0018,
        0.0056,
        lip_mat,
        segments=8,
        squash_xy=(1.15, 0.65),
    )

    # Delicate dark mouth parting seam nested between sculpted lips
    add_bell_taper_curve(
        relief_parts,
        "V5_Mouth_Parting",
        [
            head_pt(-0.022, face_surf_y(0.022, -0.086) - 0.0025, -0.0860),
            head_pt( 0.000, ly_lip - 0.0020, -0.0870),
            head_pt( 0.022, face_surf_y(0.022, -0.086) - 0.0025, -0.0860),
        ],
        0.0006,
        0.0016,
        hair_mat,
        segments=6,
    )

    # ------------------------------------------------------------------
    # 4) Physical 3D Azure-Celadon Lunar Forehead Mark (月牙花钿)
    # ------------------------------------------------------------------
    hd_pts = []
    for k in range(13):
        t = k / 12.0
        a = math.radians(170.0 + 200.0 * t)
        lx = math.cos(a) * 0.0115
        lz = 0.066 + math.sin(a) * 0.0100
        ly = face_surf_y(lx, lz) - 0.0018
        hd_pts.append(head_pt(lx, ly, lz))
    add_bell_taper_curve(
        relief_parts,
        "V5_Forehead_Huadian",
        hd_pts,
        0.0008,
        0.0022,
        huadian_mat,
        segments=6,
        squash_xy=(1.15, 0.45),
    )

    # ------------------------------------------------------------------
    # 5) Seamless Sculpted Anatomical Neck-to-Collarbone Bust & Ears
    # ------------------------------------------------------------------
    bm_nb = bmesh.new()
    nb_prof = [
        (2.825, 0.215, 0.140),
        (2.880, 0.195, 0.124),
        (2.930, 0.138, 0.094),
        (2.972, 0.104, 0.084),
        (3.025, 0.083, 0.074),
        (3.080, 0.078, 0.071),
        (3.140, 0.084, 0.076),
    ]
    nb_rad = 40
    nb_rings = []
    for zc, rxc, ryc in nb_prof:
        ring = []
        cb_w = max(0.0, 1.0 - abs(zc - 2.925) / 0.036)
        scm_t = max(0.0, min(1.0, (zc - 2.950) / 0.150))
        scm_w = math.sin(scm_t * math.pi)
        scm_ang = 0.24 + 0.52 * scm_t
        for ir in range(nb_rad):
            a = math.tau * ir / nb_rad
            ca, sa = math.cos(a), math.sin(a)
            notch = -0.008 * math.exp(-(ca / 0.22) ** 2) if sa < -0.5 else 0.0
            clav = 0.006 * math.sin(min(1.0, abs(ca)) * math.pi) if sa < -0.25 else 0.0
            front_ang = abs(math.atan2(ca, -sa)) if sa < 0.0 else 3.14
            scm = 0.0038 * math.exp(-((front_ang - scm_ang) / 0.26) ** 2) * scm_w
            y_off = -0.016 - 0.018 * max(0.0, (zc - 2.86) / 0.28)
            ring.append(bm_nb.verts.new((ca * (rxc + scm * 0.7), sa * (ryc + (notch + clav) * cb_w + scm) + y_off, zc)))
        nb_rings.append(ring)
    for iz in range(len(nb_rings) - 1):
        for ir in range(nb_rad):
            nr = (ir + 1) % nb_rad
            bm_nb.faces.new((nb_rings[iz][ir], nb_rings[iz][nr], nb_rings[iz + 1][nr], nb_rings[iz + 1][ir]))
    bmesh.ops.recalc_face_normals(bm_nb, faces=bm_nb.faces)
    neck_bust_obj = mesh_object("V5_Neck_Bust", bm_nb, skin_mat)

    ears = []
    for side in (-1.0, 1.0):
        ears.append(
            uv_sphere(
                f"V5_Ear_{'L' if side < 0 else 'R'}",
                (side * 0.140, -0.024, 3.225),
                (0.017, 0.024, 0.044),
                skin_mat,
                14,
                10,
                rot=(0.0, side * -0.18, side * 0.24),
            )
        )

    return [head_base] + relief_parts, [neck_bust_obj] + ears


# -----------------------------------------------------------------------------
# 2. Flowing Tang 高腰襦裙 Gown, Layered 云肩, Chased 璎珞 & Wide Bell Sleeves
# -----------------------------------------------------------------------------

def make_flowing_wide_sleeve(name, spine_ctrl, r_profile, flare_drop, silk_mat, side_sign):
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
            ca, sa = math.cos(a), math.sin(a)
            pleat = math.sin(a * 8.0 + u * 3.0) * 0.012 * min(1.0, drop * 2.5)
            down_ext = r_base + (drop * (sa ** 1.45) if sa > 0.0 else 0.0)
            w_ext = r_base * (1.0 + 0.18 * (u ** 1.5)) + pleat
            off = width_dir * (ca * w_ext) + down_perp * (sa * down_ext + pleat * 0.6)
            ring.append(bm.verts.new(p + off))
        rings.append(ring)

    for i in range(len(rings) - 1):
        for j in range(rad_segs):
            nj = (j + 1) % rad_segs
            bm.faces.new((rings[i][j], rings[i][nj], rings[i + 1][nj], rings[i + 1][j]))

    cuff_center = spine[-1] - (spine[-1] - spine[-2]).normalized() * 0.08 + Vector((0.0, 0.0, -flare_drop(1.0) * 0.35))
    cv = bm.verts.new(cuff_center)
    for j in range(rad_segs):
        nj = (j + 1) % rad_segs
        bm.faces.new((rings[-1][j], rings[-1][nj], cv))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return mesh_object(name, bm, silk_mat)


def make_gown_and_drape(silk_mat, brocade_mat, silver_mat, jade_mat, jade_glow_mat, skin_mat):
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
        (2.02, 0.34, 0.27),
        (2.32, 0.265, 0.205),
        (2.48, 0.242, 0.188),
        (2.69, 0.292, 0.220),
        (2.84, 0.275, 0.198),
        (2.91, 0.205, 0.148),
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
    gown_parts.append(mesh_object("V5_Tang_Gown", bm, silk_mat))

    # 2) Seamless scalloped Tang 云肩 + stand-collar + brocade yoke + chased silver/jade 璎珞
    bm_cc = bmesh.new()
    cc_rad = 64
    cc_prof = [
        (2.966, 0.118, 0.094),
        (2.905, 0.258, 0.182),
        (2.790, 0.398, 0.268),
        (2.660, 0.436, 0.280),
        (2.548, 0.386, 0.254),
    ]
    cc_rings, rim_pts, neck_rim_pts = [], [], []
    for iz, (zc, rxc, ryc) in enumerate(cc_prof):
        ring = []
        edge_t = max(0.0, (iz - 2) / 2.0)
        for ir in range(cc_rad):
            a = math.tau * ir / cc_rad
            ca, sa = math.cos(a), math.sin(a)
            scallop = math.sin(a * 8.0) * 0.030 * edge_t
            z_dip = -abs(math.sin(a * 4.0)) * 0.052 * edge_t
            back_tuck = 0.84 if sa > 0.0 else 1.0
            pt = (ca * (rxc + scallop), sa * (ryc * back_tuck + scallop * 0.65) - 0.010, zc + z_dip)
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
    gown_parts.append(mesh_object("V5_Cloud_Collar", bm_cc, silk_mat))

    neck_rim_pts.append(neck_rim_pts[0])
    gown_parts.append(tube_path("V5_Neckline_CollarRim", neck_rim_pts, [0.015] * len(neck_rim_pts), brocade_mat, segments=10, cap=False))

    rim_pts.append(rim_pts[0])
    gown_parts.append(tube_path("V5_CloudCollar_Trim", rim_pts, [0.011] * len(rim_pts), brocade_mat, segments=8, cap=False))

    yoke_pts = []
    for ir in range(49):
        a = math.tau * ir / 48.0
        ca, sa = math.cos(a), math.sin(a)
        back_tuck = 0.84 if sa > 0.0 else 1.0
        lobe = 0.022 * abs(math.sin(a * 2.0))
        zx = 2.845 - lobe
        t_cc = max(0.0, min(1.0, (2.905 - zx) / (2.905 - 2.790)))
        rx_y = 0.258 + (0.398 - 0.258) * t_cc + 0.008
        ry_y = (0.182 + (0.268 - 0.182) * t_cc + 0.008) * back_tuck
        yoke_pts.append((ca * rx_y, sa * ry_y - 0.010, zx))
    gown_parts.append(tube_path("V5_CloudCollar_InnerYoke", yoke_pts, [0.013] * len(yoke_pts), brocade_mat, segments=8, cap=False))

    for i in range(24):
        a = math.tau * i / 24.0
        ca, sa = math.cos(a), math.sin(a)
        back_tuck = 0.84 if sa > 0.0 else 1.0
        detail_parts.append(
            uv_sphere(
                f"V5_CloudCollar_LotusPetal_{i:02d}",
                (0.390 * ca, 0.255 * back_tuck * sa - 0.010, 2.556 - 0.048 * abs(math.sin(a * 4.0))),
                (0.025, 0.011, 0.038),
                jade_mat if i % 2 == 0 else brocade_mat,
                10,
                8,
                rot=(0.0, 0.0, a),
            )
        )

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
            a = -0.5 * math.pi + (u - 0.5) * span_rad
            ca, sa = math.cos(a), math.sin(a)
            zc = z_top - sag * math.sin(u * math.pi)
            bx, by = cloud_collar_front_xy(zc, ca, sa)
            chain_pts.append((bx, by, zc))
            r_b = 0.0080 if (i % 3 == 0) else 0.0062
            detail_parts.append(
                uv_sphere(
                    f"V5_YingLuo_{strand_idx}_{i:02d}",
                    (bx, by, zc),
                    (r_b, r_b * 0.80, r_b),
                    jade_mat if (i % 2 == 0) else silver_mat,
                    8,
                    6,
                )
            )
        detail_parts.append(tube_path(f"V5_YingLuo_Chain_{strand_idx}", chain_pts, [0.0030] * len(chain_pts), silver_mat, segments=6, cap=False))

    px0, py0 = cloud_collar_front_xy(2.748, 0.0, -1.0)
    detail_parts.append(uv_sphere("V5_YingLuo_CentralJadeDrop", (px0, py0 - 0.005, 2.748), (0.018, 0.011, 0.028), jade_glow_mat, 12, 8))
    for side in (-1.0, 1.0):
        a_fl = -0.5 * math.pi + side * 0.24 * math.pi
        pxf, pyf = cloud_collar_front_xy(2.782, math.cos(a_fl), math.sin(a_fl))
        detail_parts.append(uv_sphere(f"V5_YingLuo_FlankDrop_{side}", (pxf, pyf - 0.004, 2.782), (0.011, 0.008, 0.020), jade_mat, 10, 8))

    # Crossed 交领 lapels + high-waist sash + cascading front ribbons + jade waist medallion
    for side in (-1.0, 1.0):
        lapel_pts = eval_catmull_rom(
            [(side * 0.17, -0.105, 2.89), (side * 0.11, -0.215, 2.72), (-side * 0.04, -0.240, 2.56), (-side * 0.14, -0.220, 2.48)],
            12,
        )
        gown_parts.append(tube_path(f"V5_Lapel_{side}", lapel_pts, [0.020] * 13, brocade_mat, segments=10, squash_xy=(1.2, 0.55)))

    sash_pts = [(math.cos(math.tau * i / 36.0) * 0.252, math.sin(math.tau * i / 36.0) * 0.200, 2.475) for i in range(37)]
    gown_parts.append(tube_path("V5_HighWaist_Sash", sash_pts, [0.032] * len(sash_pts), brocade_mat, segments=10, squash_xy=(0.65, 1.35), cap=False))

    for side in (-1.0, 1.0):
        rib_pts = eval_catmull_rom(
            [(side * 0.055, -0.224, 2.45), (side * 0.075, -0.328, 1.82), (side * 0.095, -0.405, 1.08), (side * 0.118, -0.468, 0.28)],
            16,
        )
        rib_r = [0.024 + 0.012 * (i / 16.0) for i in range(17)]
        gown_parts.append(tube_path(f"V5_Front_SashRibbon_{side}", rib_pts, rib_r, brocade_mat, segments=10, squash_xy=(1.45, 0.28)))

    detail_parts.append(uv_sphere("V5_Waist_JadeMedallion", (0.0, -0.232, 2.40), (0.044, 0.016, 0.048), jade_mat, 18, 12))
    for side in (-1.0, 1.0):
        detail_parts.append(uv_sphere(f"V5_Waist_JadeDrop_{side}", (side * 0.092, -0.248, 2.28), (0.020, 0.012, 0.042), jade_mat, 14, 10))

    # 3) Wide Flared-Bell Tang 广袖 Sleeves
    gown_parts.append(
        make_flowing_wide_sleeve(
            "V5_Right_BellSleeve",
            [(-0.27, 0.01, 2.80), (-0.43, -0.05, 2.55), (-0.36, -0.22, 2.43), (-0.22, -0.34, 2.59)],
            r_profile=lambda u: 0.082 + 0.036 * math.sin(u * math.pi * 0.85),
            flare_drop=lambda u: 0.02 + 0.42 * (u ** 1.35) * math.sin(min(1.0, u * 1.15) * math.pi * 0.72),
            silk_mat=silk_mat,
            side_sign=-1.0,
        )
    )
    gown_parts.append(
        make_flowing_wide_sleeve(
            "V5_Left_BellSleeve",
            [(0.27, 0.01, 2.80), (0.43, -0.04, 2.52), (0.49, -0.14, 2.18), (0.46, -0.24, 1.88)],
            r_profile=lambda u: 0.082 + 0.055 * (u ** 1.15),
            flare_drop=lambda u: 0.02 + 0.36 * (u ** 1.45),
            silk_mat=silk_mat,
            side_sign=1.0,
        )
    )

    # Relaxed left hand (raised 5-finger lotus right hand is built by build_lotus_hand_and_pibo!)
    l_wrist = eval_catmull_rom([(0.46, -0.23, 1.90), (0.47, -0.28, 1.81), (0.46, -0.31, 1.73)], 8)
    detail_parts.append(tube_path("V5_Left_Wrist", l_wrist, [0.026 - 0.007 * (i / 8.0) for i in range(9)], skin_mat, segments=10))
    detail_parts.append(uv_sphere("V5_Left_Palm", (0.458, -0.320, 1.705), (0.032, 0.016, 0.048), skin_mat, 14, 10, rot=(-0.2, 0.0, 0.25)))
    for fi in range(4):
        fx = 0.438 + fi * 0.013
        fpts = eval_catmull_rom([(fx, -0.326, 1.675), (fx - 0.004, -0.340, 1.632), (fx - 0.008, -0.344, 1.596)], 5)
        detail_parts.append(tube_path(f"V5_Left_Finger_{fi}", fpts, [0.0062 - 0.0030 * (k / 5.0) for k in range(6)], skin_mat, segments=7))

    return gown_parts, detail_parts


# -----------------------------------------------------------------------------
# 3. V5 Multi-Strand Flowing Tang Coiffure (飞仙髻 + 18 Individual Flowing Locks)
#    + Openwork Chased Silver Crescent Tiara & Jade Hairpin
# -----------------------------------------------------------------------------

def build_hair(hair_mat, silver_mat, jade_mat, jade_glow_mat):
    parts = []
    crown = []
    hx, hy, hz = HEAD_CENTER

    # 1) Thin cranial hair base shell with soft oval widow's-peak Tang hairline (NO boxy shelf!)
    bm = bmesh.new()
    ret = bmesh.ops.create_uvsphere(bm, u_segments=48, v_segments=32, radius=1.0)
    for v in ret["verts"]:
        ux, uy, uz = v.co.x, v.co.y, v.co.z
        # Soft oval Tang arch curving gently DOWN toward temples + subtle widow's peak at center
        hairline_z = 0.43 - 0.055 * math.exp(-((ux * 4.5) ** 2)) - 0.14 * (abs(ux) ** 1.7)
        if uy < -0.14 and uz < hairline_z:
            blend = min(1.0, (hairline_z - uz) / 0.32) * min(1.0, (-0.14 - uy) / 0.52)
            uy = uy + blend * 0.72
            ux = ux * (1.0 + 0.10 * blend)
        x = ux * 0.158
        y = uy * 0.181
        z = uz * 0.205
        ct, st = math.cos(HEAD_TILT_RAD), math.sin(HEAD_TILT_RAD)
        ry = y * ct - z * st
        rz = y * st + z * ct
        v.co = Vector((x + hx, ry + hy + 0.012, rz + hz + 0.016))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    parts.append(mesh_object("V5_Hair_CranialBase", bm, hair_mat))

    # 2) Regal Tang high chignon + sleekly nestled 飞仙髻 (Fei-Xian flying-immortal hair coils)
    #    Keep chignon/loops in high-res crown_hair list so decimation never pinches a bun triangle!
    chignon_parts = []
    chignon_parts.append(mesh_uv_sphere("V5_Crown_Core", (0.0, 0.036, 3.490), (0.112, 0.102, 0.142), hair_mat, u=24, v=18, rot=(0.20, 0.0, 0.0)))
    chignon_parts.append(mesh_uv_sphere("V5_Crown_Crest", (0.008, 0.064, 3.624), (0.088, 0.082, 0.118), hair_mat, u=24, v=18, rot=(0.25, -0.12, 0.0)))

    for side in (-1.0, 1.0):
        loop_points = []
        for i in range(25):
            t = i / 24.0
            a = math.pi * (1.08 - 1.92 * t)
            x = side * (0.044 + 0.084 * math.cos(a))
            y = 0.036 + 0.022 * math.sin(a)
            z = 3.442 + 0.142 * math.sin(a) + 0.036 * t
            loop_points.append((x, y, z))
        radii = [0.020 + 0.012 * math.sin(math.pi * i / 24.0) for i in range(25)]
        chignon_parts.append(
            tube_path(
                f"V5_FeiXian_Loop_{'L' if side < 0 else 'R'}",
                loop_points,
                radii,
                hair_mat,
                segments=12,
                squash_xy=(1.22, 0.76),
            )
        )

    # 3) Sleek temple waves (云鬓) + delicate cheek-framing wisps (鬓发)
    for side in (-1.0, 1.0):
        wave_pts = eval_catmull_rom(
            [
                (side * 0.028, -0.110, 3.376),
                (side * 0.128, -0.090, 3.332),
                (side * 0.162, -0.028, 3.215),
                (side * 0.162,  0.046, 3.040),
                (side * 0.175,  0.118, 2.830),
                (side * 0.190,  0.175, 2.580),
            ],
            16,
        )
        wave_r = [0.022 + 0.020 * math.sin(math.pi * (k / 16.0) ** 0.7) * (1.0 - 0.62 * (k / 16.0)) for k in range(17)]
        parts.append(tube_path(f"V5_Temple_Wave_{'L' if side < 0 else 'R'}", wave_pts, wave_r, hair_mat, segments=10, squash_xy=(0.74, 1.24)))

        add_tapered_curve_detail(
            parts,
            f"V5_Temple_Lock_{'L' if side < 0 else 'R'}",
            [
                (side * 0.116, -0.102, 3.335),
                (side * 0.143, -0.092, 3.210),
                (side * 0.145, -0.070, 3.080),
                (side * 0.152, -0.042, 2.965),
                (side * 0.172, -0.015, 2.865),
            ],
            0.0135,
            0.0024,
            hair_mat,
            segments=8,
            squash_xy=(0.68, 1.20),
        )

    # 4) Lush Multi-Strand Flowing Back Hair: sculpted inner dark-silk underlayer core
    #    (eliminates sparse spaghetti gaps in OTS view!) overlaid by 18 individual sculpted
    #    flowing locks with layered lengths, natural wave sway & feathered tapered tips!
    bm_ul = bmesh.new()
    ul_u, ul_v = 20, 14
    ul_spine = eval_catmull_rom(
        [(0.0, 0.075, 3.42), (0.0, 0.195, 3.12), (0.0, 0.325, 2.72), (0.006, 0.395, 2.24), (0.014, 0.465, 1.78), (0.022, 0.525, 1.54)],
        ul_u,
    )
    ul_t, ul_b = [], []
    for iu in range(ul_u + 1):
        u = iu / float(ul_u)
        c = ul_spine[iu]
        tt = min(1.0, u / 0.16)
        tt = tt * tt * (3.0 - 2.0 * tt)
        hw = (0.075 + 0.070 * tt + math.sin(u * math.pi * 0.82) * 0.082) * (1.0 - (u ** 2.6) * 0.62)
        th = 0.038 * (0.45 + 0.55 * tt) * (1.0 - u * 0.70)
        rt, rb = [], []
        for iv in range(ul_v + 1):
            v = iv / float(ul_v)
            s = (v - 0.5) * 2.0
            dome = math.sin(v * math.pi)
            x = c.x + s * hw
            z_d = c.z - (1.0 - dome) * 0.035 * u
            rt.append(bm_ul.verts.new((x, c.y + dome * th, z_d)))
            rb.append(bm_ul.verts.new((x, c.y - dome * th * 0.35, z_d)))
        ul_t.append(rt)
        ul_b.append(rb)
    for iu in range(ul_u):
        for iv in range(ul_v):
            bm_ul.faces.new((ul_t[iu][iv], ul_t[iu][iv + 1], ul_t[iu + 1][iv + 1], ul_t[iu + 1][iv]))
            bm_ul.faces.new((ul_b[iu][iv], ul_b[iu + 1][iv], ul_b[iu + 1][iv + 1], ul_b[iu][iv + 1]))
    for iu in range(ul_u):
        bm_ul.faces.new((ul_t[iu][0], ul_t[iu + 1][0], ul_b[iu + 1][0], ul_b[iu][0]))
        bm_ul.faces.new((ul_t[iu][ul_v], ul_b[iu][ul_v], ul_b[iu + 1][ul_v], ul_t[iu + 1][ul_v]))
    for iv in range(ul_v):
        bm_ul.faces.new((ul_t[ul_u][iv], ul_t[ul_u][iv + 1], ul_b[ul_u][iv + 1], ul_b[ul_u][iv]))
    bmesh.ops.recalc_face_normals(bm_ul, faces=bm_ul.faces)
    parts.append(mesh_object("V5_Hair_InnerUnderlayer", bm_ul, hair_mat))

    lock_configs = [
        # (x_root, x_mid, x_tip, y_mid_off, y_tip_off, end_z, r0, r1, phase)
        # Inner core cascade (6 long locks forming rich central volume down to thighs)
        (-0.022, -0.032, -0.048, 0.038, 0.042, 1.32, 0.046, 0.008,  0.2),
        ( 0.022,  0.036,  0.056, 0.042, 0.046, 1.36, 0.046, 0.008, -0.3),
        (-0.068, -0.102, -0.125, 0.028, 0.034, 1.46, 0.044, 0.007,  0.7),
        ( 0.068,  0.108,  0.132, 0.030, 0.036, 1.42, 0.044, 0.007, -0.6),
        (-0.112, -0.168, -0.202, 0.014, 0.022, 1.62, 0.040, 0.006,  1.2),
        ( 0.112,  0.174,  0.210, 0.016, 0.024, 1.58, 0.040, 0.006, -1.1),
        # Outer layered locks sweeping cleanly around shoulders & framing silhouette in OTS view
        (-0.145, -0.230, -0.265, -0.005, 0.005, 1.84, 0.036, 0.005,  1.7),
        ( 0.145,  0.236,  0.272, -0.004, 0.008, 1.80, 0.036, 0.005, -1.5),
        (-0.165, -0.275, -0.305, -0.028, -0.015, 2.08, 0.032, 0.0045,  2.1),
        ( 0.165,  0.280,  0.312, -0.025, -0.012, 2.04, 0.032, 0.0045, -2.0),
        # Upper sculpted surface highlight strands catching crisp moonlit silk rim!
        ( 0.000,  0.006,  0.018, 0.064, 0.062, 1.44, 0.036, 0.006,  0.0),
        (-0.052, -0.074, -0.088, 0.056, 0.055, 1.54, 0.034, 0.0055, 0.9),
        ( 0.052,  0.080,  0.098, 0.058, 0.056, 1.50, 0.034, 0.0055,-0.8),
        (-0.104, -0.150, -0.175, 0.044, 0.045, 1.72, 0.030, 0.005,  1.4),
        ( 0.104,  0.156,  0.184, 0.046, 0.046, 1.68, 0.030, 0.005, -1.3),
        (-0.142, -0.212, -0.242, 0.024, 0.028, 1.94, 0.026, 0.0045, 2.3),
        ( 0.142,  0.218,  0.250, 0.026, 0.030, 1.90, 0.026, 0.0045,-2.2),
        # Subtle mid-length swaying side wisps
        (-0.172, -0.268, -0.285, -0.052, -0.038, 2.32, 0.024, 0.004, 2.6),
    ]

    for idx, (xr, xm, xt, ym_off, yt_off, end_z, r0, r1, ph) in enumerate(lock_configs):
        z_span = 3.43 - end_z
        z1 = 3.43 - z_span * 0.22
        z2 = 3.43 - z_span * 0.52
        z3 = 3.43 - z_span * 0.80
        sway1 = math.sin(ph) * 0.022
        sway2 = math.cos(ph) * 0.028
        pts = [
            (xr * 0.45, 0.060 + max(0.0, ym_off * 0.18), 3.45),
            (xr * 1.02, 0.212 + ym_off * 0.55, z1),
            (xm + sway1, 0.345 + ym_off, z2),
            (xt - sway2, 0.435 + yt_off, z3),
            (xt + sway1 * 0.6, 0.525 + yt_off, end_z),
        ]
        add_tapered_curve_detail(
            parts,
            f"V5_Hair_Lock_{idx:02d}",
            pts,
            r0,
            r1,
            hair_mat,
            segments=9,
            squash_xy=(1.42, 0.68),
        )

    # 5) Openwork Chased Moon-Silver Crescent Tiara + Celadon Pearls + Asymmetric Jade 玉簪 Hairpin
    c_out_pts, c_out_r = [], []
    for i in range(33):
        t = i / 32.0
        a = math.radians(155.0 + 230.0 * t)
        c_out_pts.append((math.cos(a) * 0.160, -0.145 + abs(math.cos(a)) * 0.040, 3.590 + math.sin(a) * 0.150))
        c_out_r.append(0.0048 + 0.0125 * math.sin(t * math.pi))
    crown.append(tube_path("V5_Silver_Crescent_Tiara", c_out_pts, c_out_r, silver_mat, segments=12))

    c_in_pts, c_in_r = [], []
    for i in range(25):
        t = i / 24.0
        a = math.radians(170.0 + 200.0 * t)
        c_in_pts.append((math.cos(a) * 0.126, -0.140 + abs(math.cos(a)) * 0.034, 3.598 + math.sin(a) * 0.116))
        c_in_r.append(0.0038 + 0.0048 * math.sin(t * math.pi))
    crown.append(tube_path("V5_Tiara_InnerFiligree", c_in_pts, c_in_r, silver_mat, segments=10))

    for k in range(7):
        t = (k + 0.5) / 7.0
        a = math.radians(178.0 + 184.0 * t)
        pr = 0.0105 + 0.0048 * math.sin(t * math.pi)
        crown.append(
            uv_sphere(
                f"V5_Tiara_JadePearl_{k}",
                (math.cos(a) * 0.143, -0.144 + abs(math.cos(a)) * 0.037, 3.594 + math.sin(a) * 0.133),
                (pr, pr * 0.84, pr),
                jade_glow_mat if k == 3 else jade_mat,
                12,
                8,
            )
        )

    crown.append(uv_sphere("V5_Tiara_CentralPearl", (0.0, -0.148, 3.542), (0.020, 0.016, 0.022), jade_glow_mat, 14, 10))
    for side in (-1.0, 1.0):
        curl_pts = eval_catmull_rom(
            [(side * 0.024, -0.148, 3.528), (side * 0.064, -0.142, 3.556), (side * 0.090, -0.130, 3.524)],
            8,
        )
        crown.append(tube_path(f"V5_Tiara_CloudScroll_{side}", curl_pts, [0.0056] * 9, silver_mat, segments=8))

    # Asymmetric carved celadon-jade 玉簪 hairpin & chased silver finial
    pin_pts = eval_catmull_rom([(-0.228, 0.015, 3.450), (0.020, 0.048, 3.558), (0.248, 0.022, 3.658)], 12)
    pin_r = [0.0042 + 0.0058 * (k / 12.0) for k in range(13)]
    crown.append(tube_path("V5_Jade_Hairpin", pin_pts, pin_r, jade_mat, segments=10))
    crown.append(uv_sphere("V5_Pin_SilverFinial", (0.260, 0.018, 3.666), (0.028, 0.017, 0.024), silver_mat, 14, 10))
    crown.append(uv_sphere("V5_Pin_JadeDrop", (0.267, 0.010, 3.606), (0.014, 0.012, 0.032), jade_glow_mat, 12, 8))

    pin2_pts = eval_catmull_rom([(0.160, 0.045, 3.485), (-0.06, 0.055, 3.572), (-0.224, 0.010, 3.628)], 10)
    crown.append(tube_path("V5_Silver_PinAccent", pin2_pts, [0.0048] * 11, silver_mat, segments=8))
    crown.append(uv_sphere("V5_Pin2_Pearl", (-0.231, 0.006, 3.633), (0.016, 0.014, 0.016), jade_mat, 10, 8))

    # Scale crown cleanly around crown pivot (0.79x graceful Tang proportion!)
    crown_pivot = Vector((0.0, -0.02, 3.56))
    for obj in crown:
        for vert in obj.data.vertices:
            vert.co = crown_pivot + (vert.co - crown_pivot) * 0.79
        obj.data.update()

    return parts, crown + chignon_parts


# -----------------------------------------------------------------------------
# 4. Five-Finger Sculpted Lotus Hand + Knuckles + Glowing 月玦 + Sculpted 披帛
# -----------------------------------------------------------------------------

def build_lotus_hand_and_pibo(skin_mat, silk_mat, jade_glow_mat):
    hand_parts = []
    pibo_parts = []

    wrist = [
        (-0.23, -0.33, 2.58),
        (-0.19, -0.39, 2.65),
        (-0.15, -0.44, 2.70),
    ]
    add_tapered_curve_detail(hand_parts, "V5_Raised_Wrist", wrist, 0.022, 0.015, skin_mat, segments=10)

    hand_parts.append(
        mesh_uv_sphere(
            "V5_Raised_Palm",
            (-0.145, -0.464, 2.712),
            (0.032, 0.015, 0.044),
            skin_mat,
            u=16,
            v=12,
            rot=(0.25, 0.15, -0.28),
        )
    )

    digit_specs = [
        ("Thumb", [(-0.122, -0.464, 2.705), (-0.110, -0.490, 2.728), (-0.118, -0.506, 2.748)]),
        ("Index", [(-0.161, -0.472, 2.734), (-0.156, -0.496, 2.768), (-0.149, -0.504, 2.796)]),
        ("Middle", [(-0.151, -0.473, 2.737), (-0.146, -0.500, 2.776), (-0.139, -0.506, 2.808)]),
        ("Ring", [(-0.141, -0.473, 2.735), (-0.135, -0.496, 2.770), (-0.128, -0.500, 2.796)]),
        ("Little", [(-0.131, -0.469, 2.729), (-0.122, -0.489, 2.756), (-0.116, -0.490, 2.778)]),
    ]
    for name, ctrl in digit_specs:
        add_tapered_curve_detail(
            hand_parts,
            f"V5_Raised_{name}",
            ctrl,
            0.0064,
            0.0022,
            skin_mat,
            segments=8,
            squash_xy=(0.85, 0.72),
        )

    for i, p in enumerate(((-0.159, -0.486, 2.755), (-0.148, -0.488, 2.765), (-0.137, -0.485, 2.758))):
        hand_parts.append(mesh_uv_sphere(f"V5_Raised_Knuckle_{i}", p, (0.0058, 0.0040, 0.0068), skin_mat, u=8, v=6))

    # Glowing celadon 月玦 crescent token poised lightly above her 5 lotus fingertips
    crescent = []
    for i in range(25):
        a = math.radians(135.0 + 270.0 * i / 24.0)
        crescent.append((-0.135 + math.cos(a) * 0.050, -0.525, 2.812 + math.sin(a) * 0.050))
    hand_parts.append(
        tube_path(
            "V5_Luminous_YueJue",
            crescent,
            [0.004 + 0.0085 * math.sin(math.pi * i / 24.0) for i in range(25)],
            jade_glow_mat,
            segments=10,
        )
    )

    # Dual sculpted S-curved opaque silk 披帛 ribbons draping cleanly behind her shoulders & sleeves
    add_flat_ribbon(
        pibo_parts,
        "V5_Pibo_Left",
        [
            (-0.28, 0.04, 2.82),
            (-0.54, 0.14, 2.68),
            (-0.70, 0.32, 2.40),
            (-0.56, 0.48, 2.06),
            (-0.28, 0.56, 1.78),
            (-0.10, 0.48, 1.48),
        ],
        width=0.054,
        thickness=0.011,
        mat=silk_mat,
    )
    add_flat_ribbon(
        pibo_parts,
        "V5_Pibo_Right",
        [
            (0.28, 0.04, 2.82),
            (0.54, 0.14, 2.66),
            (0.70, 0.32, 2.40),
            (0.58, 0.50, 2.10),
            (0.32, 0.58, 1.84),
            (0.12, 0.50, 1.56),
        ],
        width=0.054,
        thickness=0.011,
        mat=silk_mat,
    )
    return hand_parts, pibo_parts


# -----------------------------------------------------------------------------
# Hero-Weighted Non-Overlapping Single 1024px UV Atlas Packing
# -----------------------------------------------------------------------------

def pack_uv_box(obj, u_min, u_max, v_min, v_max):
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


# -----------------------------------------------------------------------------
# Build & Solo CPU Bake Pipeline (1.72m exact scale BEFORE baking!)
# -----------------------------------------------------------------------------

def build_goddess():
    clear_scene()
    setup_cycles_metal(samples=16, device="CPU")

    scene = bpy.context.scene
    scene.cycles.device = "CPU"
    scene["moon_goddess_v5"] = True
    scene["sculpt_voxel_size"] = SCULPT_VOXEL_SIZE
    scene["target_triangles"] = TARGET_TRIS
    scene["export_scale"] = V5_EXPORT_SCALE

    silk_mat = make_v5_silk_material()
    brocade_mat = make_indigo_brocade_material()
    skin_mat = make_v5_porcelain_material()
    face_mat = make_v5_porcelain_face_material()
    sclera_mat = make_sclera_material()
    iris_mat = make_iris_material()
    catch_mat = make_catchlight_material()
    lip_mat = make_lip_material()
    huadian_mat = make_huadian_material()
    hair_mat = make_hair_material()
    silver_mat = make_silver_material()
    jade_mat = make_jade_material(glowing=False)
    jade_glow_mat = make_jade_material(glowing=True)

    head_parts, neck_ears = build_head_and_face(
        face_mat, skin_mat, hair_mat, sclera_mat, iris_mat, catch_mat, lip_mat, huadian_mat
    )
    gown_parts, gown_detail_parts = make_gown_and_drape(
        silk_mat, brocade_mat, silver_mat, jade_mat, jade_glow_mat, skin_mat
    )
    hair_parts, crown_parts = build_hair(hair_mat, silver_mat, jade_mat, jade_glow_mat)
    hand_parts, pibo_parts = build_lotus_hand_and_pibo(skin_mat, silk_mat, jade_glow_mat)

    # Group into 3 hero-weighted clusters BEFORE selective decimation & UV packing
    # so 3D eyelids/irises/lips/fingers/tiara keep maximum sculptural resolution!
    head_obj = join_objects(head_parts, "V5_Head_Face_Relief")
    detail_obj = join_objects(neck_ears + gown_detail_parts + hand_parts + crown_parts, "V5_Crown_Hands_Detail")
    body_obj = join_objects(gown_parts + hair_parts + pibo_parts, "V5_Body_Gown_Hair_Pibo")

    # Apply exact 1.72 m world export scale BEFORE triangle counting, UV unwrap & Cycles bake!
    apply_object_scale([head_obj, detail_obj, body_obj], V5_EXPORT_SCALE)

    head_tris = decimate_to_target(head_obj, 7600)
    detail_tris = decimate_to_target(detail_obj, 9600)
    body_tris = decimate_to_target(body_obj, TARGET_TRIS - head_tris - detail_tris)
    print(
        f"[moon_goddess_v5] Selective tris: head={head_tris:,}, detail={detail_tris:,}, body={body_tris:,}",
        flush=True,
    )

    # Hero-weighted non-overlapping UV regions inside ONE 1024x1024 atlas:
    #   [0.01..0.38] x [0.50..0.99] -> Sculpted Head + 3D Eyes/Brows/Nose/Lips (~380x500px!)
    #   [0.01..0.38] x [0.01..0.48] -> Crown, Hairpin, Lotus Hand, 璎珞 & Neck (~380x480px!)
    #   [0.40..0.99] x [0.01..0.99] -> Gown, Sleeves, 18 Hair Locks & 披帛 (~605x1000px!)
    smart_uv_unwrap(head_obj, angle_limit_deg=54.0, island_margin=0.010)
    pack_uv_box(head_obj, 0.010, 0.380, 0.500, 0.990)

    smart_uv_unwrap(detail_obj, angle_limit_deg=54.0, island_margin=0.010)
    pack_uv_box(detail_obj, 0.010, 0.380, 0.010, 0.480)

    smart_uv_unwrap(body_obj, angle_limit_deg=54.0, island_margin=0.008)
    pack_uv_box(body_obj, 0.400, 0.990, 0.010, 0.990)

    mesh_obj = join_objects([head_obj, detail_obj, body_obj], ASSET_NAME)
    set_final_object_metadata(mesh_obj)

    mesh_obj.data.calc_loop_triangles()
    tris = len(mesh_obj.data.loop_triangles)
    print(f"[moon_goddess_v5] final triangles: {tris:,}", flush=True)
    if tris < V5_MIN_TRIS or tris > V5_MAX_TRIS:
        raise RuntimeError(f"V5 triangle budget invalid: {tris:,}; expected {V5_MIN_TRIS:,}–{V5_MAX_TRIS:,}")

    set_smooth_weighted(mesh_obj, angle_deg=42.0)

    tex_dir = tempfile.mkdtemp(prefix="story_moon_goddess_v5_")
    bake_pbr_to_material(
        mesh_obj,
        None,
        "MoonGoddessV5Mat",
        tex_dir,
        size=BAKE_SIZE,
        cage_extrusion=0.025,
        max_ray_distance=0.055,
        bake_emission=True,
        emission_strength=0.45,
        ao_samples=24,
    )

    return mesh_obj, tris


# -----------------------------------------------------------------------------
# Deterministic CPU Cycles Studio Previews (Z-up, 1.72m scale: front = -Y)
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
        scene.world = bpy.data.worlds.new("PreviewWorldV5")
    scene.world.use_nodes = True
    bg = next((n for n in scene.world.node_tree.nodes if n.type == "BACKGROUND"), None)
    if bg:
        bg.inputs["Color"].default_value = (0.010, 0.016, 0.034, 1.0)
        bg.inputs["Strength"].default_value = 0.35

    floor_mat = bpy.data.materials.new("PreviewFloorMatV5")
    floor_mat.use_nodes = True
    f_bsdf = next(n for n in floor_mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    f_bsdf.inputs["Base Color"].default_value = (0.10, 0.14, 0.22, 1.0)
    f_bsdf.inputs["Roughness"].default_value = 0.65

    floor_mesh = bpy.data.meshes.new("PreviewFloorMeshV5")
    floor_mesh.from_pydata([(-3, -3, 0), (3, -3, 0), (3, 3, 0), (-3, 3, 0)], [], [(0, 1, 2, 3)])
    floor_mesh.update()
    floor = bpy.data.objects.new("PreviewFloorV5", floor_mesh)
    bpy.context.collection.objects.link(floor)
    floor.data.materials.append(floor_mat)

    s = V5_EXPORT_SCALE
    lights = []
    for name, loc, energy, size, color in (
        ("Key",  (-3.2 * s, -4.6 * s, 5.2 * s), 260.0, 1.4, (0.78, 0.88, 1.00)),
        ("Fill", ( 3.8 * s, -2.8 * s, 3.2 * s),  95.0, 1.8, (0.40, 0.52, 0.78)),
        ("Rim",  ( 1.2 * s,  4.8 * s, 4.6 * s), 240.0, 1.2, (0.82, 0.92, 1.00)),
    ):
        ldata = bpy.data.lights.new(name, "AREA")
        ldata.energy = energy
        ldata.shape = "DISK"
        ldata.size = size
        ldata.color = color
        lobj = bpy.data.objects.new(name, ldata)
        bpy.context.collection.objects.link(lobj)
        lobj.location = Vector(loc)
        look_at(lobj, (0.0, 0.0, 2.2 * s))
        lights.append(lobj)

    cam_data = bpy.data.cameras.new("StudioCameraV5")
    cam = bpy.data.objects.new("StudioCameraV5", cam_data)
    bpy.context.collection.objects.link(cam)
    scene.camera = cam

    shots = [
        ("moon_goddess_v5_front.png", (-0.85 * s, -5.85 * s, 2.05 * s), (0.0, 0.0, 1.85 * s), 52.0),
        ("moon_goddess_v5_face.png",  ( 0.95 * s, -1.75 * s, 3.28 * s), (0.0, -0.05 * s, 3.18 * s), 64.0),
        ("moon_goddess_v5_back.png",  ( 2.65 * s,  5.10 * s, 2.55 * s), (0.0, 0.10 * s, 1.92 * s), 48.0),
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

        # Print exact Three-ready bounds verification
        zs = [(mesh_obj.matrix_world @ Vector(c)).z for c in mesh_obj.bound_box]
        print(
            f"[moon_goddess_v5] grounded Z bounds: min={min(zs):.4f}m, max={max(zs):.4f}m (height={max(zs) - min(zs):.4f}m)",
            flush=True,
        )

        out_path = os.path.join(REPO_ROOT, "public", "assets", "story", "moon_goddess_v5.glb")
        os.makedirs(os.path.dirname(out_path), exist_ok=True)
        export_glb([mesh_obj], out_path)

        file_size_mb = os.path.getsize(out_path) / (1024.0 * 1024.0)
        if file_size_mb > 5.5:
            raise RuntimeError(f"moon_goddess_v5.glb is {file_size_mb:.2f} MB; max allowed is 5.50 MB")

        print(
            f"[moon_goddess_v5] complete: {tris:,} tris, {file_size_mb:.2f} MB, {time.time() - started:.1f}s",
            flush=True,
        )


if __name__ == "__main__":
    run()
