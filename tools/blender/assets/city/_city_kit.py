# ============================================================================
#  tools/blender/assets/city/_city_kit.py
#  Shared V2 Blender 5.2 LTS sculpting, PBR materials, Metal-GPU Exploded
#  High->Low Cycles baking (BaseColor, OpenGL +Y Normal, glTF ORM, Emissive),
#  and GLB export toolkit for 晦城 (Lower City).
#
#  Coordinate convention:
#    Blender Z-up; base sits at Z = 0.0 (exports to glTF Y = 0.0).
#    Street-facing front is Blender -Y (exports to glTF +Z, matching layout.js!).
# ============================================================================
import math
import os
import sys
import time
from pathlib import Path

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector, noise

REPO_ROOT = Path(__file__).resolve().parents[4]
BLENDER_TOOLS_DIR = REPO_ROOT / "tools" / "blender"
if str(BLENDER_TOOLS_DIR) not in sys.path:
    sys.path.insert(0, str(BLENDER_TOOLS_DIR))

from lib import bake as lib_bake  # noqa: E402
from lib import geo as lib_geo  # noqa: E402
from lib import lock as lib_lock  # noqa: E402
from lib import materials as lib_mats  # noqa: E402
from lib import preview as lib_preview  # noqa: E402

PUBLIC_CITY_DIR = REPO_ROOT / "public" / "assets" / "city"
PREVIEW_DIR = REPO_ROOT / "renders" / "assets" / "city"
PUBLIC_CITY_DIR.mkdir(parents=True, exist_ok=True)
PREVIEW_DIR.mkdir(parents=True, exist_ok=True)


def reset_scene():
    lib_lock.acquire_process_blender_lock()
    lib_geo.reset_scene()
    lib_bake.configure_bake_cycles(samples=16, device="CPU")
    return bpy.context.scene


# ----------------------------------------------------------------------------
# City PBR Material Library (extends shared lib.materials with city-specific
# weathered lacquer, dark granite ashlar, oiled window paper, banner cloth,
# burlap, glazed wine jar ceramic, hammered iron, and dark city roof tiles!)
# ----------------------------------------------------------------------------
def _new_mat(name: str):
    if name in bpy.data.materials:
        m = bpy.data.materials[name]
    else:
        m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    geom = nt.nodes.new("ShaderNodeNewGeometry")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    return m, nt, bsdf, geom, tc


def _add_noise_mix(nt, coord, scale, detail, roughness, hex_a, hex_b, distortion=0.0):
    n = nt.nodes.new("ShaderNodeTexNoise")
    n.inputs["Scale"].default_value = scale
    n.inputs["Detail"].default_value = detail
    n.inputs["Roughness"].default_value = roughness
    n.inputs["Distortion"].default_value = distortion
    nt.links.new(coord, n.inputs["Vector"])

    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.inputs["A"].default_value = lib_mats.hex_rgba(hex_a)
    mix.inputs["B"].default_value = lib_mats.hex_rgba(hex_b)
    nt.links.new(n.outputs["Fac"], mix.inputs["Factor"])
    return n, mix


def build_city_materials():
    """Returns dict of high-detail procedural Cycles materials for 晦城."""
    mats = {}

    # Shared library bases (already have cavity/edge-wear, micro-bump, realistic roughness!)
    mats["roof_tile"] = lib_mats.glazed_tile(variant="city", name="City_RoofTile", scale=1.15)
    mats["timber"] = lib_mats.aged_timber(variant="weathered", name="City_TimberDark", scale=1.1)
    mats["timber_weathered"] = lib_mats.aged_timber(variant="weathered", name="City_TimberWeathered", scale=1.2)
    mats["shutter"] = lib_mats.aged_timber(variant="shutter", name="City_ShutterWood", scale=1.35)
    mats["lacquer"] = lib_mats.cinnabar_lacquer(variant="column", name="City_CinnabarLacquer", scale=1.1)
    mats["bronze"] = lib_mats.bronze_patina(variant="bell", name="City_BronzePatina", scale=1.2)

    # Roof ridge ceramic (slightly brighter pale slate-indigo edge wear so ridges read in moonlight!)
    m, nt, bsdf, geom, tc = _new_mat("City_RoofRidge")
    n1, mix1 = _add_noise_mix(nt, tc.outputs["Object"], 5.5, 8.0, 0.65, "#1d2433", "#38445c", 0.15)
    col_f, _, _ = lib_mats._add_cavity_and_edge_wear(
        nt, geom, mix1.outputs["Result"],
        wear_color=lib_mats.hex_rgba("#5d6c87"),
        crevice_color=lib_mats.hex_rgba("#0d111a"),
        wear_strength=0.35, crevice_strength=0.45, ao_dist=0.18,
    )
    nt.links.new(col_f, bsdf.inputs["Base Color"])
    rmap = nt.nodes.new("ShaderNodeMapRange")
    rmap.inputs["To Min"].default_value = 0.44
    rmap.inputs["To Max"].default_value = 0.76
    nt.links.new(n1.outputs["Fac"], rmap.inputs["Value"])
    nt.links.new(rmap.outputs["Result"], bsdf.inputs["Roughness"])
    bsdf.inputs["Metallic"].default_value = 0.05
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.28
    bump.inputs["Distance"].default_value = 0.014
    nt.links.new(n1.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    mats["roof_ridge"] = m

    # Weathered ancient dark lime plaster (斑驳烟熏老灰墙 — legible under night moonlight & lantern bounce!)
    m, nt, bsdf, geom, tc = _new_mat("City_Plaster")
    n1, mix1 = _add_noise_mix(nt, tc.outputs["Object"], 2.4, 9.0, 0.70, "#5c6270", "#8e95a6", 0.25)
    # Damp darkening near base (Z < 1.2m)
    sep_xyz = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Object"], sep_xyz.inputs["Vector"])
    damp_ramp = nt.nodes.new("ShaderNodeMapRange")
    damp_ramp.inputs["From Min"].default_value = 0.0
    damp_ramp.inputs["From Max"].default_value = 1.8
    damp_ramp.inputs["To Min"].default_value = 0.45
    damp_ramp.inputs["To Max"].default_value = 0.0
    nt.links.new(sep_xyz.outputs["Z"], damp_ramp.inputs["Value"])
    mix_d = nt.nodes.new("ShaderNodeMix")
    mix_d.data_type = "RGBA"
    mix_d.inputs["B"].default_value = lib_mats.hex_rgba("#2b303c")
    nt.links.new(damp_ramp.outputs["Result"], mix_d.inputs["Factor"])
    nt.links.new(mix1.outputs["Result"], mix_d.inputs["A"])
    col_f, _, _ = lib_mats._add_cavity_and_edge_wear(
        nt, geom, mix_d.outputs["Result"],
        wear_color=lib_mats.hex_rgba("#a8b0c0"),
        crevice_color=lib_mats.hex_rgba("#242934"),
        wear_strength=0.22, crevice_strength=0.45, ao_dist=0.26,
    )
    nt.links.new(col_f, bsdf.inputs["Base Color"])
    rmap = nt.nodes.new("ShaderNodeMapRange")
    rmap.inputs["To Min"].default_value = 0.76
    rmap.inputs["To Max"].default_value = 0.95
    nt.links.new(n1.outputs["Fac"], rmap.inputs["Value"])
    nt.links.new(rmap.outputs["Result"], bsdf.inputs["Roughness"])
    bsdf.inputs["Metallic"].default_value = 0.0
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.36
    bump.inputs["Distance"].default_value = 0.016
    nt.links.new(n1.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    mats["plaster"] = m

    # Chiselled blue-grey granite ashlar masonry (青石条石 / 城墙砖 — true 3D X+Y vs Z coursing so VERTICAL walls have crisp ashlar stone blocks!)
    m, nt, bsdf, geom, tc = _new_mat("City_StoneAshlar")
    # Map (X + Y, Z) into 2D Brick texture so BOTH X-facing and Y-facing vertical bastion/plinth walls get true horizontal courses!
    sep_st = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Object"], sep_st.inputs["Vector"])
    add_xy = nt.nodes.new("ShaderNodeMath")
    add_xy.operation = "ADD"
    nt.links.new(sep_st.outputs["X"], add_xy.inputs[0])
    nt.links.new(sep_st.outputs["Y"], add_xy.inputs[1])
    comb_st = nt.nodes.new("ShaderNodeCombineXYZ")
    nt.links.new(add_xy.outputs["Value"], comb_st.inputs["X"])
    nt.links.new(sep_st.outputs["Z"], comb_st.inputs["Y"])
    comb_st.inputs["Z"].default_value = 0.0

    brick = nt.nodes.new("ShaderNodeTexBrick")
    brick.inputs["Scale"].default_value = 1.45
    brick.inputs["Brick Width"].default_value = 0.85
    brick.inputs["Row Height"].default_value = 0.36
    brick.inputs["Mortar Size"].default_value = 0.028
    brick.inputs["Mortar Smooth"].default_value = 0.28
    brick.inputs["Color1"].default_value = lib_mats.hex_rgba("#4a5263")
    brick.inputs["Color2"].default_value = lib_mats.hex_rgba("#6e788c")
    brick.inputs["Mortar"].default_value = lib_mats.hex_rgba("#161a24")
    nt.links.new(comb_st.outputs["Vector"], brick.inputs["Vector"])

    n_grain, _ = _add_noise_mix(nt, tc.outputs["Object"], 16.0, 9.0, 0.74, "#282d38", "#8a94a8", 0.1)
    mix_g = nt.nodes.new("ShaderNodeMix")
    mix_g.data_type = "RGBA"
    mix_g.blend_type = "OVERLAY"
    mix_g.inputs["Factor"].default_value = 0.28
    nt.links.new(brick.outputs["Color"], mix_g.inputs["A"])
    nt.links.new(n_grain.outputs["Fac"], mix_g.inputs["B"])
    col_f, _, _ = lib_mats._add_cavity_and_edge_wear(
        nt, geom, mix_g.outputs["Result"],
        wear_color=lib_mats.hex_rgba("#9ca6b8"),
        crevice_color=lib_mats.hex_rgba("#181c24"),
        wear_strength=0.38, crevice_strength=0.48, ao_dist=0.22,
    )
    nt.links.new(col_f, bsdf.inputs["Base Color"])
    rmap = nt.nodes.new("ShaderNodeMapRange")
    rmap.inputs["To Min"].default_value = 0.68
    rmap.inputs["To Max"].default_value = 0.94
    nt.links.new(n_grain.outputs["Fac"], rmap.inputs["Value"])
    nt.links.new(rmap.outputs["Result"], bsdf.inputs["Roughness"])
    bsdf.inputs["Metallic"].default_value = 0.02
    comb = nt.nodes.new("ShaderNodeMath")
    comb.operation = "MULTIPLY_ADD"
    comb.inputs[1].default_value = 0.85
    nt.links.new(brick.outputs["Fac"], comb.inputs[0])
    nt.links.new(n_grain.outputs["Fac"], comb.inputs[2])
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.62
    bump.inputs["Distance"].default_value = 0.022
    nt.links.new(comb.outputs["Value"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    mats["stone"] = m

    # Hammered wrought iron (铁箍 / 吊钩 / 车轮铁瓦)
    m, nt, bsdf, geom, tc = _new_mat("City_Iron")
    n1, mix1 = _add_noise_mix(nt, tc.outputs["Object"], 18.0, 9.0, 0.72, "#22252b", "#4c515c", 0.2)
    col_f, _, _ = lib_mats._add_cavity_and_edge_wear(
        nt, geom, mix1.outputs["Result"],
        wear_color=lib_mats.hex_rgba("#7d828c"),
        crevice_color=lib_mats.hex_rgba("#121316"),
        wear_strength=0.45, crevice_strength=0.45, ao_dist=0.10,
    )
    nt.links.new(col_f, bsdf.inputs["Base Color"])
    bsdf.inputs["Metallic"].default_value = 0.86
    rmap = nt.nodes.new("ShaderNodeMapRange")
    rmap.inputs["To Min"].default_value = 0.34
    rmap.inputs["To Max"].default_value = 0.66
    nt.links.new(n1.outputs["Fac"], rmap.inputs["Value"])
    nt.links.new(rmap.outputs["Result"], bsdf.inputs["Roughness"])
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.28
    bump.inputs["Distance"].default_value = 0.008
    nt.links.new(n1.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    mats["iron"] = m

    # Warm oil-lamp paper window screen (窗纸微光)
    m, nt, bsdf, geom, tc = _new_mat("City_WindowWarm")
    n1, mix1 = _add_noise_mix(nt, tc.outputs["Object"], 6.5, 6.0, 0.62, "#d66d18", "#ffb852", 0.15)
    nt.links.new(mix1.outputs["Result"], bsdf.inputs["Base Color"])
    nt.links.new(mix1.outputs["Result"], bsdf.inputs["Emission Color"])
    bsdf.inputs["Emission Strength"].default_value = 2.4
    bsdf.inputs["Roughness"].default_value = 0.84
    mats["window_warm"] = m

    # Dim unlit window screen (暗窗纸)
    m, nt, bsdf, geom, tc = _new_mat("City_WindowDark")
    n1, mix1 = _add_noise_mix(nt, tc.outputs["Object"], 6.0, 5.0, 0.6, "#161a24", "#28303f", 0.1)
    nt.links.new(mix1.outputs["Result"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.88
    mats["window_dark"] = m

    # Glowing oiled paper lantern core (灯笼暖芯)
    m, nt, bsdf, geom, tc = _new_mat("City_LanternPaper")
    n1, mix1 = _add_noise_mix(nt, tc.outputs["Object"], 10.0, 6.0, 0.65, "#d65e14", "#ffad42", 0.2)
    nt.links.new(mix1.outputs["Result"], bsdf.inputs["Base Color"])
    nt.links.new(mix1.outputs["Result"], bsdf.inputs["Emission Color"])
    bsdf.inputs["Emission Strength"].default_value = 1.35
    bsdf.inputs["Roughness"].default_value = 0.78
    mats["lantern_paper"] = m

    # Silk tassel / crimson cord (红穗)
    m, nt, bsdf, geom, tc = _new_mat("City_CrimsonSilk")
    n1, mix1 = _add_noise_mix(nt, tc.outputs["Object"], 22.0, 7.0, 0.7, "#4d1414", "#8a2622", 0.2)
    nt.links.new(mix1.outputs["Result"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.82
    mats["crimson"] = m

    # Weathered dark crimson-gold shop banner fabric with woven threads & gold border stripe
    m, nt, bsdf, geom, tc = _new_mat("City_BannerCloth")
    n1, mix1 = _add_noise_mix(nt, tc.outputs["Object"], 16.0, 8.0, 0.72, "#4a1714", "#802b22", 0.25)
    # Gold border & brush-stroke medallions via wave/noise
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Object"], sep.inputs["Vector"])
    abs_x = nt.nodes.new("ShaderNodeMath")
    abs_x.operation = "ABSOLUTE"
    nt.links.new(sep.outputs["X"], abs_x.inputs[0])
    border_r = nt.nodes.new("ShaderNodeMapRange")
    border_r.inputs["From Min"].default_value = 0.34
    border_r.inputs["From Max"].default_value = 0.39
    border_r.inputs["To Min"].default_value = 0.0
    border_r.inputs["To Max"].default_value = 0.82
    nt.links.new(abs_x.outputs["Value"], border_r.inputs["Value"])
    mix_gold = nt.nodes.new("ShaderNodeMix")
    mix_gold.data_type = "RGBA"
    mix_gold.inputs["B"].default_value = lib_mats.hex_rgba("#bfa05a")
    nt.links.new(border_r.outputs["Result"], mix_gold.inputs["Factor"])
    nt.links.new(mix1.outputs["Result"], mix_gold.inputs["A"])
    col_f, _, _ = lib_mats._add_cavity_and_edge_wear(
        nt, geom, mix_gold.outputs["Result"],
        wear_color=lib_mats.hex_rgba("#a8654c"),
        crevice_color=lib_mats.hex_rgba("#240b0a"),
        wear_strength=0.22, crevice_strength=0.45, ao_dist=0.14,
    )
    nt.links.new(col_f, bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.90
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.32
    bump.inputs["Distance"].default_value = 0.008
    nt.links.new(n1.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    mats["banner_cloth"] = m

    # Gold-ink plaque background (黑漆金字匾额)
    m, nt, bsdf, geom, tc = _new_mat("City_PlaqueGold")
    n1, mix1 = _add_noise_mix(nt, tc.outputs["Object"], 12.0, 6.0, 0.65, "#7d683c", "#bda262", 0.2)
    nt.links.new(mix1.outputs["Result"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.42
    bsdf.inputs["Metallic"].default_value = 0.65
    mats["gold"] = m

    # Coarse burlap hemp sack (粗麻袋)
    m, nt, bsdf, geom, tc = _new_mat("City_Burlap")
    n1, mix1 = _add_noise_mix(nt, tc.outputs["Object"], 26.0, 10.0, 0.80, "#524130", "#826b50", 0.15)
    col_f, _, _ = lib_mats._add_cavity_and_edge_wear(
        nt, geom, mix1.outputs["Result"],
        wear_color=lib_mats.hex_rgba("#9c8668"),
        crevice_color=lib_mats.hex_rgba("#261d14"),
        wear_strength=0.20, crevice_strength=0.48, ao_dist=0.14,
    )
    nt.links.new(col_f, bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.94
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.52
    bump.inputs["Distance"].default_value = 0.012
    nt.links.new(n1.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    mats["burlap"] = m

    # Dark brown glazed ceramic wine jar (酱釉酒坛)
    m, nt, bsdf, geom, tc = _new_mat("City_CeramicJar")
    n1, mix1 = _add_noise_mix(nt, tc.outputs["Object"], 8.0, 6.0, 0.62, "#2e1c14", "#593523", 0.15)
    col_f, _, _ = lib_mats._add_cavity_and_edge_wear(
        nt, geom, mix1.outputs["Result"],
        wear_color=lib_mats.hex_rgba("#7a5038"),
        crevice_color=lib_mats.hex_rgba("#170d08"),
        wear_strength=0.22, crevice_strength=0.38, ao_dist=0.12,
    )
    nt.links.new(col_f, bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.32
    bsdf.inputs["Metallic"].default_value = 0.06
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.16
    bump.inputs["Distance"].default_value = 0.006
    nt.links.new(n1.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    mats["ceramic"] = m

    return mats


# ----------------------------------------------------------------------------
# BMesh Architectural Sculptor (supports multi-group exploded baking!)
# ----------------------------------------------------------------------------
class ArchBuilder:
    """High-craft BMesh architectural sculptor with clean material tagging."""

    def __init__(self, mat_dict: dict):
        self.mat_list = list(mat_dict.values())
        self.mat_idx = {m.name: i for i, m in enumerate(self.mat_list)}
        self.mat_dict = mat_dict
        self.bm = bmesh.new()

    def _mi(self, mat):
        if isinstance(mat, str):
            mat = self.mat_dict[mat]
        return self.mat_idx[mat.name]

    def _tag_faces(self, faces, mat, smooth=False):
        mi = self._mi(mat)
        for f in faces:
            if f.is_valid:
                f.material_index = mi
                f.smooth = smooth

    def box(self, sx, sy, sz, loc=(0, 0, 0), rot=(0, 0, 0), mat="timber", bevel=0.0, segs=2, smooth=None):
        m = Matrix.Translation(loc) @ Euler(rot, "XYZ").to_matrix().to_4x4() @ Matrix.Diagonal((sx, sy, sz, 1.0))
        ret = bmesh.ops.create_cube(self.bm, size=1.0, matrix=m)
        verts = ret["verts"]
        faces = list({f for v in verts for f in v.link_faces})
        if bevel > 0.0:
            edges = list({e for f in faces for e in f.edges})
            bev = bmesh.ops.bevel(
                self.bm,
                geom=edges,
                offset=bevel,
                segments=segs,
                profile=0.5,
                affect="EDGES",
                clamp_overlap=True,
            )
            faces = list({f for f in faces if f.is_valid} | set(bev.get("faces", [])))
        sm = (bevel > 0.0 and segs >= 2) if smooth is None else smooth
        self._tag_faces(faces, mat, smooth=sm)
        return faces

    def cylinder(self, r1, r2, depth, segs=12, loc=(0, 0, 0), rot=(0, 0, 0), mat="timber", smooth=True, cap=True):
        m = Matrix.Translation(loc) @ Euler(rot, "XYZ").to_matrix().to_4x4()
        ret = bmesh.ops.create_cone(
            self.bm,
            cap_ends=cap,
            cap_tris=False,
            segments=segs,
            radius1=r1,
            radius2=r2,
            depth=depth,
            matrix=m,
        )
        verts = ret["verts"]
        faces = list({f for v in verts for f in v.link_faces})
        self._tag_faces(faces, mat, smooth=smooth)
        return faces

    def lathe(self, points_rz, segs=16, loc=(0, 0, 0), rot=(0, 0, 0), mat="stone", smooth=True, cap_bot=True, cap_top=True):
        """Revolves a (radius, z) profile around local Z and transforms to (loc, rot)."""
        xf = Matrix.Translation(loc) @ Euler(rot, "XYZ").to_matrix().to_4x4()
        rings = []
        for r, z in points_rz:
            rr = max(1e-4, float(r))
            ring = []
            for s in range(segs):
                a = 2.0 * math.pi * s / segs
                p = xf @ Vector((rr * math.cos(a), rr * math.sin(a), float(z)))
                ring.append(self.bm.verts.new(p))
            rings.append(ring)

        faces = []
        for i in range(len(rings) - 1):
            r0, r1 = rings[i], rings[i + 1]
            for s in range(segs):
                sn = (s + 1) % segs
                faces.append(self.bm.faces.new((r0[s], r0[sn], r1[sn], r1[s])))
        if cap_bot and rings and points_rz[0][0] > 1e-3:
            c = self.bm.verts.new(xf @ Vector((0, 0, float(points_rz[0][1]))))
            for s in range(segs):
                sn = (s + 1) % segs
                faces.append(self.bm.faces.new((rings[0][sn], rings[0][s], c)))
        if cap_top and rings and points_rz[-1][0] > 1e-3:
            c = self.bm.verts.new(xf @ Vector((0, 0, float(points_rz[-1][1]))))
            for s in range(segs):
                sn = (s + 1) % segs
                faces.append(self.bm.faces.new((rings[-1][s], rings[-1][sn], c)))
        self._tag_faces(faces, mat, smooth=smooth)
        return faces

    def stone_drum_base(self, loc, r=0.22, h=0.34, high=True):
        """Carved Tang/Song stone column pedestal (柱础: bevelled plinth + lotus-drum moulding)."""
        x, y, z = loc
        if high:
            self.box(r * 2.55, r * 2.55, h * 0.42, loc=(x, y, z + h * 0.21), mat="stone", bevel=0.025, segs=2)
            prof = [
                (r * 1.18, h * 0.40),
                (r * 1.24, h * 0.56),
                (r * 1.16, h * 0.78),
                (r * 0.96, h * 0.94),
                (r * 0.88, h * 1.00),
            ]
            self.lathe(prof, segs=14, loc=(x, y, z), mat="stone", smooth=True)
        else:
            self.box(r * 2.5, r * 2.5, h * 0.45, loc=(x, y, z + h * 0.225), mat="stone")
            self.cylinder(r * 1.15, r * 0.92, h * 0.58, segs=8, loc=(x, y, z + h * 0.71), mat="stone")

    def queti_bracket(self, loc, rot_z=0.0, scale=1.0, mat="lacquer", high=True):
        """Carved stepped Chinese 雀替 (queti) decorative knee-bracket under beam-column junctions."""
        x, y, z = loc
        steps = 4 if high else 2
        for k in range(steps):
            t = k / max(1, steps - 1)
            w = (0.62 - t * 0.36) * scale
            h = (0.14 + t * 0.05) * scale
            dx = (w * 0.5) * math.cos(rot_z)
            dy = (w * 0.5) * math.sin(rot_z)
            self.box(
                w, 0.12 * scale, h,
                loc=(x + dx, y + dy, z - k * 0.115 * scale),
                rot=(0, 0, rot_z),
                mat=mat,
                bevel=0.018 * scale if high else 0.0,
                segs=2 if high else 1,
            )

    def corbel_dougong(self, loc, rot_z=0.0, scale=1.0, mat="lacquer", high=True):
        """Simplified vernacular 斗拱 / 挑檐 corbel bracket stack under eaves."""
        x, y, z = loc
        m_r = Euler((0, 0, rot_z), "XYZ").to_matrix().to_4x4()

        def p(lx, ly, lz, sx, sy, sz):
            pos = Vector((x, y, z)) + (m_r @ Vector((lx * scale, ly * scale, lz * scale)))
            self.box(sx * scale, sy * scale, sz * scale, loc=pos, rot=(0, 0, rot_z), mat=mat, bevel=0.014 * scale if high else 0.0, segs=2 if high else 1)

        # Bearing block (斗)
        p(0, 0, 0.0, 0.24, 0.24, 0.14)
        # Cross bracket arms (华拱 & 泥道拱)
        p(0, -0.06, 0.13, 0.68, 0.15, 0.14)
        p(0, -0.14, 0.13, 0.15, 0.54, 0.14)
        if high:
            # Upper small bearing blocks (散斗)
            for sx_o in (-0.28, 0.0, 0.28):
                p(sx_o, -0.06, 0.24, 0.14, 0.16, 0.10)
            p(0, -0.34, 0.24, 0.16, 0.16, 0.10)
            # Upper protruding beam (撩檐枋)
            p(0, -0.22, 0.34, 0.74, 0.20, 0.13)

    def lattice_window(self, w, h, loc, rot_z=0.0, mat_frame="shutter", mat_paper="window_warm", high=True):
        """Deeply recessed Chinese lattice window (窗棂) with carved frame, sill & 3D mullions."""
        cx, cy, cz = loc
        m_rot = Euler((0, 0, rot_z), "XYZ").to_matrix().to_4x4()

        def place(lx, ly, lz, sx, sy, sz, mat, bev=0.0):
            p = Vector((cx, cy, cz)) + (m_rot @ Vector((lx, ly, lz)))
            self.box(sx, sy, sz, loc=p, rot=(0, 0, rot_z), mat=mat, bevel=bev, segs=2 if bev > 0 else 1)

        # Recessed paper pane (set 0.09m deeper inside wall bay so AO shadows frame deeply!)
        place(0, 0.08, 0, w - 0.10, 0.04, h - 0.10, mat_paper)
        bev = 0.015 if high else 0.0
        # Outer timber frame + overhanging carved sill
        place(0, -0.01,  h * 0.5 - 0.05, w + 0.06, 0.18, 0.10, mat_frame, bev)
        place(0, -0.04, -h * 0.5 + 0.05, w + 0.18, 0.24, 0.11, mat_frame, bev)
        place(-w * 0.5 + 0.05, -0.01, 0, 0.10, 0.18, h, mat_frame, bev)
        place( w * 0.5 - 0.05, -0.01, 0, 0.10, 0.18, h, mat_frame, bev)
        # Carved mullions (直棂 & 横棂)
        n_v = max(3, int(w / 0.28)) if high else 2
        n_h = max(2, int(h / 0.38)) if high else 2
        if high:
            for i in range(1, n_v):
                lx = -w * 0.5 + w * (i / n_v)
                place(lx, 0.03, 0, 0.036, 0.07, h - 0.14, mat_frame, 0.005)
            for j in range(1, n_h):
                lz = -h * 0.5 + h * (j / n_h)
                place(0, 0.03, lz, w - 0.14, 0.07, 0.036, mat_frame, 0.005)
        else:
            # Low-poly keeps central cross bars for crisp silhouette; fine lattice bakes into normal+AO!
            place(0, 0.03, 0, 0.05, 0.06, h - 0.14, mat_frame)
            place(0, 0.03, 0, w - 0.14, 0.06, 0.05, mat_frame)

    def folding_shutter_door(self, w, h, loc, rot_z=0.0, panels=4, mat_frame="shutter", mat_paper="window_warm", high=True):
        """Authentic Tang/Song shopfront folding lattice doors (格子门: skirt panel + carved upper lattice)."""
        cx, cy, cz = loc
        m_rot = Euler((0, 0, rot_z), "XYZ").to_matrix().to_4x4()
        pw = w / panels

        def place(lx, ly, lz, sx, sy, sz, mat, bev=0.0):
            p = Vector((cx, cy, cz)) + (m_rot @ Vector((lx, ly, lz)))
            self.box(sx, sy, sz, loc=p, rot=(0, 0, rot_z), mat=mat, bevel=bev, segs=2 if bev > 0 else 1)

        # Outer threshold & lintel
        bev = 0.016 if high else 0.0
        place(0, -0.02, h - 0.06, w + 0.14, 0.22, 0.12, "timber", bev)
        place(0, -0.02, 0.06, w + 0.14, 0.24, 0.12, "stone", bev)

        skirt_h = h * 0.36
        upper_h = h - skirt_h - 0.14
        for ip in range(panels):
            px = -w * 0.5 + (ip + 0.5) * pw
            # Solid recessed lower wainscot skirt panel (裙板) with raised bevelled inner panel
            place(px, 0.05, skirt_h * 0.5 + 0.06, pw - 0.05, 0.08, skirt_h - 0.06, mat_frame, bev * 0.7)
            if high:
                place(px, 0.01, skirt_h * 0.5 + 0.06, pw - 0.18, 0.05, skirt_h - 0.22, "lacquer", 0.012)
            # Upper lattice paper transom
            uy = skirt_h + upper_h * 0.5 + 0.06
            place(px, 0.07, uy, pw - 0.10, 0.04, upper_h - 0.08, mat_paper)
            # Vertical leaf stiles
            for sx_o in (-pw * 0.5 + 0.045, pw * 0.5 - 0.045):
                place(px + sx_o, 0.02, h * 0.5, 0.075, 0.11, h - 0.12, mat_frame, bev * 0.6)
            # Mid rail
            place(px, 0.02, skirt_h + 0.07, pw - 0.04, 0.11, 0.08, mat_frame, bev * 0.6)
            if high:
                # Fine upper lattice bars (格心)
                for k in range(1, 3):
                    place(px - pw * 0.5 + pw * (k / 3.0), 0.03, uy, 0.028, 0.055, upper_h - 0.10, mat_frame, 0.004)
                for k in range(1, 5):
                    place(px, 0.03, skirt_h + 0.08 + upper_h * (k / 5.0), pw - 0.12, 0.055, 0.028, mat_frame, 0.004)

    def balustrade_run(self, length, h, loc, rot_z=0.0, mat="lacquer", high=True):
        """Carved Chinese wooden balcony railing (美人靠 / 寻杖栏杆) with lotus-cap posts & carved balusters."""
        cx, cy, cz = loc
        m_rot = Euler((0, 0, rot_z), "XYZ").to_matrix().to_4x4()

        def place(lx, ly, lz, sx, sy, sz, m=mat, bev=0.0):
            p = Vector((cx, cy, cz)) + (m_rot @ Vector((lx, ly, lz)))
            self.box(sx, sy, sz, loc=p, rot=(0, 0, rot_z), mat=m, bevel=bev, segs=2 if bev > 0 else 1)

        bev = 0.012 if high else 0.0
        place(0, 0, h, length + 0.06, 0.12, 0.08, mat, bev)
        place(0, 0, h * 0.48, length, 0.07, 0.06, mat, bev)
        place(0, 0, 0.07, length, 0.11, 0.09, "timber", bev)
        step = 0.34 if high else 0.72
        n = max(3, int(length / step))
        for i in range(n + 1):
            lx = -length * 0.5 + length * (i / n)
            is_post = (i == 0 or i == n or (high and i % 4 == 0) or (not high and i % 2 == 0))
            bw = 0.105 if is_post else 0.048
            bh = h + (0.16 if is_post else 0.0)
            place(lx, 0, bh * 0.5, bw, bw, bh, mat, bev if is_post else 0.0)
            if is_post and high:
                # Carved lotus-bud finial on corner/major posts
                p_fin = Vector((cx, cy, cz)) + (m_rot @ Vector((lx, 0, bh)))
                self.lathe([(0.06, 0.0), (0.075, 0.05), (0.05, 0.11), (0.015, 0.16)], segs=8, loc=p_fin, mat="lacquer")

    def curved_roof(
        self,
        width,
        depth,
        ridge_h,
        z_base,
        style="hip",
        corner_lift=0.45,
        curve_power=1.65,
        nx=14,
        ny=10,
        thick=0.14,
        high=True,
        tile_pitch=0.30,
        center=(0.0, 0.0),
        mat_tile="roof_tile",
        mat_ridge="roof_ridge",
        mat_timber="timber",
        mat_plaster="plaster",
        gable_walls=True,
    ):
        """
        Authentic concave curved Chinese roof (gable 悬山 or hip 庑殿/歇山):
        - High-poly adds sculpted 3D cylindrical 筒瓦 barrel tile rows, circular 瓦当 eave medallions,
          bevelled 正脊/垂脊 carved ridge beams + 鸱吻 finials, and exposed eave rafters (椽子)!
        - Low-poly keeps the exact concave swoop, upturned corners, soffit thickness, and ridge silhouette
          so high->low Cycles baking projects crisp 3D tile ribs & crevice AO onto the low-poly roof!
        """
        cx, cy = center
        hw = width * 0.5
        hd = depth * 0.5
        ridge_hx = max(0.08, hw - hd * 0.58) if style == "hip" else hw

        def eval_pt(u, v):
            ax, ay = abs(u), abs(v)
            x = u * hw
            y = v * hd
            if style == "hip":
                tx = max(0.0, (abs(x) - ridge_hx) / max(0.01, hw - ridge_hx))
                t = max(tx, ay)
            else:
                t = ay
            z = z_base + ridge_h * pow(max(0.0, 1.0 - t), curve_power)
            c_x = max(0.0, (ax - 0.50) / 0.50)
            c_y = max(0.0, (ay - 0.50) / 0.50)
            corner = pow(c_x * c_y, 1.25)
            z += corner * corner_lift
            flare = corner * (0.045 * min(width, depth))
            x += math.copysign(flare, u) if u != 0 else 0.0
            y += math.copysign(flare, v) if v != 0 else 0.0
            return Vector((cx + x, cy + y, z))

        top_grid, bot_grid = [], []
        for iy in range(ny + 1):
            v = (iy / ny) * 2.0 - 1.0
            rt, rb = [], []
            for ix in range(nx + 1):
                u = (ix / nx) * 2.0 - 1.0
                p = eval_pt(u, v)
                rt.append(self.bm.verts.new(p))
                rb.append(self.bm.verts.new(p - Vector((0, 0, thick))))
            top_grid.append(rt)
            bot_grid.append(rb)

        tile_faces, soffit_faces = [], []
        for iy in range(ny):
            for ix in range(nx):
                tile_faces.append(self.bm.faces.new((top_grid[iy][ix], top_grid[iy][ix + 1], top_grid[iy + 1][ix + 1], top_grid[iy + 1][ix])))
                soffit_faces.append(self.bm.faces.new((bot_grid[iy][ix], bot_grid[iy + 1][ix], bot_grid[iy + 1][ix + 1], bot_grid[iy][ix + 1])))
        for ix in range(nx):
            soffit_faces.append(self.bm.faces.new((top_grid[0][ix], bot_grid[0][ix], bot_grid[0][ix + 1], top_grid[0][ix + 1])))
            soffit_faces.append(self.bm.faces.new((top_grid[ny][ix], top_grid[ny][ix + 1], bot_grid[ny][ix + 1], bot_grid[ny][ix])))
        for iy in range(ny):
            soffit_faces.append(self.bm.faces.new((top_grid[iy][0], top_grid[iy + 1][0], bot_grid[iy + 1][0], bot_grid[iy][0])))
            soffit_faces.append(self.bm.faces.new((top_grid[iy][nx], bot_grid[iy][nx], bot_grid[iy + 1][nx], top_grid[iy + 1][nx])))

        self._tag_faces(tile_faces, mat_tile, smooth=True)
        self._tag_faces(soffit_faces, mat_timber, smooth=False)

        # Main ridge beam (正脊) + sculpted curved 鸱吻 dragon-tail finials
        ridge_len = ridge_hx * 2.0 + 0.18
        rw = max(0.18, min(0.44, ridge_h * 0.13))
        self.box(ridge_len, rw * 0.84, rw * 1.10, loc=(cx, cy, z_base + ridge_h + rw * 0.42), mat=mat_ridge, bevel=0.03 if high else 0.0)
        if high:
            # Stepped ridge cap moulding
            self.box(ridge_len + 0.10, rw * 1.06, rw * 0.30, loc=(cx, cy, z_base + ridge_h + rw * 0.98), mat=mat_ridge, bevel=0.02)
        for s in (-1, 1):
            fx = cx + s * (ridge_hx - rw * 0.15)
            fz = z_base + ridge_h + rw * 0.85
            # Curved 3-tier 鸱吻 silhouette curling gracefully inward over the ridge!
            self.box(rw * 1.05, rw * 0.84, rw * 1.25, loc=(fx, cy, fz + rw * 0.35), rot=(0, -s * 0.10, 0), mat=mat_ridge, bevel=0.025 if high else 0.0)
            self.box(rw * 0.82, rw * 0.72, rw * 0.95, loc=(fx - s * rw * 0.12, cy, fz + rw * 1.22), rot=(0, s * 0.22, 0), mat=mat_ridge, bevel=0.02 if high else 0.0)
            self.box(rw * 0.55, rw * 0.58, rw * 0.62, loc=(fx - s * rw * 0.36, cy, fz + rw * 1.72), rot=(0, s * 0.55, 0), mat=mat_ridge, bevel=0.015 if high else 0.0)

        # Diagonal hip ridges (垂脊) / Gable bargeboards cleanly following roof surface!
        for sx in (-1, 1):
            for sy in (-1, 1):
                segs_r = 6
                u_start = sx * (1.0 if style == "gable" else (ridge_hx / hw))
                for k in range(segs_r):
                    t0, t1 = k / segs_r, (k + 1) / segs_r
                    u0 = u_start + (sx - u_start) * t0
                    u1 = u_start + (sx - u_start) * t1
                    qa = eval_pt(u0, sy * t0) + Vector((0, 0, 0.06))
                    qb = eval_pt(u1, sy * t1) + Vector((0, 0, 0.06))
                    dv = qb - qa
                    if dv.length < 0.02:
                        continue
                    quat = Vector((1, 0, 0)).rotation_difference(dv.normalized())
                    self.box(dv.length + 0.04, rw * 0.52, rw * 0.58, loc=(qa + qb) * 0.5, rot=quat.to_euler(), mat=mat_ridge, bevel=0.015 if high else 0.0)

        # Gable end fill triangles
        if style == "gable" and gable_walls:
            for s in (-1, 1):
                gx = cx + s * (hw * 0.84)
                v0 = self.bm.verts.new((gx, cy - hd * 0.80, z_base - 0.06))
                v1 = self.bm.verts.new((gx, cy + hd * 0.80, z_base - 0.06))
                v2 = self.bm.verts.new((gx, cy, z_base + ridge_h * 0.95))
                f = self.bm.faces.new((v0, v1, v2) if s > 0 else (v1, v0, v2))
                self._tag_faces([f], mat_plaster, smooth=False)

        # High-Poly REAL 3D Barrel Tiles (筒瓦) + Cross-Course Tile Laps + Circular 瓦当 Eave Medallions + Rafters!
        if high:
            # Front/back main slopes (running along Y); skip steep hip corners where side slopes take over!
            n_cols = max(10, int(width / tile_pitch))
            slope_steps = 8
            for ic in range(n_cols + 1):
                u = (ic / n_cols) * 2.0 - 1.0
                for sy in (-1, 1):
                    v_start = 0.0
                    if style == "hip":
                        # Only lay front/back slope tiles inside the trapezoidal front/back hip face (|x| <= ridge_hx + |y|*(hw-ridge_hx)/hd)
                        tx_lim = max(0.0, (abs(u * hw) - ridge_hx) / max(0.01, hw - ridge_hx))
                        v_start = min(0.95, tx_lim)
                    if v_start >= 0.94:
                        continue
                    for k in range(slope_steps):
                        f0 = v_start + (1.0 - v_start) * (k / slope_steps)
                        f1 = v_start + (1.0 - v_start) * ((k + 1) / slope_steps)
                        pa = eval_pt(u, sy * f0) + Vector((0, 0, 0.042))
                        pb = eval_pt(u, sy * f1) + Vector((0, 0, 0.042))
                        dv = pb - pa
                        if dv.length < 0.02:
                            continue
                        quat = Vector((0, 0, 1)).rotation_difference(dv.normalized())
                        self.cylinder(0.056, 0.072, dv.length + 0.02, segs=6, loc=(pa + pb) * 0.5, rot=quat.to_euler(), mat=mat_tile, smooth=True)
                    pe = eval_pt(u, sy) + Vector((0, sy * 0.04, 0.015))
                    self.cylinder(0.078, 0.078, 0.06, segs=8, loc=pe, rot=(math.pi * 0.5, 0, 0), mat=mat_ridge, smooth=True)

            # Side triangular hip slopes (running cleanly outward along ±X!) for hipped roofs
            if style == "hip":
                n_srows = max(8, int(depth / tile_pitch))
                for ir in range(n_srows + 1):
                    v = (ir / n_srows) * 2.0 - 1.0
                    u_start = (ridge_hx + abs(v) * (hw - ridge_hx)) / hw
                    if u_start >= 0.95:
                        continue
                    for sx in (-1, 1):
                        for k in range(slope_steps):
                            f0 = u_start + (1.0 - u_start) * (k / slope_steps)
                            f1 = u_start + (1.0 - u_start) * ((k + 1) / slope_steps)
                            pa = eval_pt(sx * f0, v) + Vector((0, 0, 0.042))
                            pb = eval_pt(sx * f1, v) + Vector((0, 0, 0.042))
                            dv = pb - pa
                            if dv.length < 0.02:
                                continue
                            quat = Vector((0, 0, 1)).rotation_difference(dv.normalized())
                            self.cylinder(0.056, 0.072, dv.length + 0.02, segs=6, loc=(pa + pb) * 0.5, rot=quat.to_euler(), mat=mat_tile, smooth=True)
                        pe = eval_pt(sx, v) + Vector((sx * 0.04, 0, 0.015))
                        self.cylinder(0.078, 0.078, 0.06, segs=8, loc=pe, rot=(0, math.pi * 0.5, 0), mat=mat_ridge, smooth=True)

            # Exposed overhanging timber rafters (椽子) along front & rear eaves
            n_raf = max(10, int(width / 0.46))
            for ir in range(n_raf + 1):
                u = (ir / n_raf) * 2.0 - 1.0
                if abs(u) > 0.94:
                    continue
                for sy in (-1, 1):
                    p_in = eval_pt(u, sy * 0.62) - Vector((0, 0, thick + 0.08))
                    p_out = eval_pt(u, sy * 0.98) - Vector((0, 0, thick + 0.06))
                    dv = p_out - p_in
                    quat = Vector((1, 0, 0)).rotation_difference(dv.normalized())
                    self.box(dv.length, 0.075, 0.085, loc=(p_in + p_out) * 0.5, rot=quat.to_euler(), mat=mat_timber, bevel=0.01)

    def to_object(self, name: str, collection=None):
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        mesh = bpy.data.meshes.new(name)
        self.bm.to_mesh(mesh)
        self.bm.free()
        obj = bpy.data.objects.new(name, mesh)
        col = collection or bpy.context.scene.collection
        col.objects.link(obj)
        for m in self.mat_list:
            obj.data.materials.append(m)
        lib_geo.shade_smooth_auto(obj, 42.0)
        return obj


# ----------------------------------------------------------------------------
# Metal-GPU Exploded High->Low PBR Baker (AO un-exploded for true contact AO;
# Normal / BaseColor / Roughness / Metallic / Cavity / Emissive exploded per
# part so zero cross-hit ray artifacts ever happen!)
# ----------------------------------------------------------------------------
def _run_bake(high_objs, low_obj, bake_type, img, samples, cage_ext, ray_dist, margin):
    scene = bpy.context.scene
    scene.cycles.samples = samples
    lib_bake._prep_target_material(low_obj, img)
    lib_geo.ensure_object_mode()
    bpy.ops.object.select_all(action="DESELECT")
    for h in high_objs:
        h.hide_viewport = False
        h.hide_render = False
        h.select_set(True)
    low_obj.hide_viewport = False
    low_obj.hide_render = False
    low_obj.select_set(True)
    bpy.context.view_layer.objects.active = low_obj

    bpy.ops.object.bake(
        type=bake_type,
        use_selected_to_active=True,
        cage_extrusion=cage_ext,
        max_ray_distance=ray_dist,
        margin=margin,
        margin_type="EXTEND",
        normal_space="TANGENT",
        normal_r="POS_X",
        normal_g="POS_Y",
        normal_b="POS_Z",
        use_clear=True,
    )


def bake_groups_to_single_mesh(
    asset_name: str,
    groups: list[tuple[str, object, object]],
    tex_size: int = 2048,
    ao_samples: int = 24,
    normal_samples: int = 8,
    data_samples: int = 4,
    cage_extrusion: float = 0.22,
    max_ray_distance: float = 0.55,
    margin: int = 14,
    cavity_strength: float = 0.35,
    bake_emissive: bool = False,
    normal_strength: float = 1.0,
    explode_step: float = 42.0,
    material_name: str | None = None,
    smooth_angle: float = 42.0,
):
    """
    `groups` is a list of `(tag, high_obj, low_obj)` pairs.
    1. UV-unwraps ALL low_objs together into one shared non-overlapping [0,1] UV atlas!
    2. Bakes AO with all parts IN PLACE -> authentic deep contact AO between eaves, walls,
       columns, plinths, and shutters!
    3. Explodes each `(high_i, low_i)` pair along +Z by `i * explode_step`, joins the exploded
       low copy & high copies temporarily, and bakes Normal, BaseColor, Roughness, Metallic,
       Cavity, and optional Emissive with ZERO cross-ray bleeding!
    4. Joins the un-exploded low_objs into ONE clean mesh with the glTF-ready PBR material!
    """
    t0 = time.time()
    lib_bake.configure_bake_cycles(samples=ao_samples, device="CPU")

    high_objs = [h for _, h, _ in groups]
    low_objs = [l for _, _, l in groups]

    # Step 1: Multi-object unified Smart UV Project so every low_obj owns clean [0,1] atlas space!
    lib_geo.ensure_object_mode()
    for lo in low_objs:
        if not lo.data.uv_layers:
            lo.data.uv_layers.new(name="UVMap")
        lo.data.uv_layers.active_index = 0
    bpy.ops.object.select_all(action="DESELECT")
    for lo in low_objs:
        lo.select_set(True)
    bpy.context.view_layer.objects.active = low_objs[0]
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(
        angle_limit=math.radians(66.0),
        island_margin=0.012,
        area_weight=0.0,
        correct_aspect=True,
        scale_to_bounds=True,
    )
    bpy.ops.object.mode_set(mode="OBJECT")

    # Step 2: Create joined un-exploded low mesh (for AO & final export) AND exploded low copy (for ray-clean passes)
    def make_joined_copy(objs, offsets, name):
        dups = []
        for idx, o in enumerate(objs):
            d = o.copy()
            d.data = o.data.copy()
            bpy.context.scene.collection.objects.link(d)
            if offsets is not None and offsets[idx] != 0.0:
                d.location.z += offsets[idx]
            lib_geo.apply_transforms(d)
            dups.append(d)
        return lib_geo.join_objects(dups, name=name)

    low_inplace = make_joined_copy(low_objs, None, f"{asset_name}_Low")
    low_inplace.data.materials.clear()

    offsets = [idx * explode_step for idx in range(len(groups))]
    low_exploded = make_joined_copy(low_objs, offsets, f"{asset_name}_LowExploded")
    low_exploded.data.materials.clear()

    # Create exploded high copies for ray-clean non-AO passes
    high_exploded = []
    for idx, h in enumerate(high_objs):
        dh = h.copy()
        dh.data = h.data.copy()
        bpy.context.scene.collection.objects.link(dh)
        dh.location.z += offsets[idx]
        lib_geo.apply_transforms(dh)
        high_exploded.append(dh)

    # Bake images
    img_nrm = lib_bake._new_bake_image(f"{asset_name}_normal", tex_size, is_data=True)
    img_bc = lib_bake._new_bake_image(f"{asset_name}_basecolor", tex_size, is_data=False)
    img_ao = lib_bake._new_bake_image(f"{asset_name}_ao_tmp", tex_size, is_data=True)
    img_rough = lib_bake._new_bake_image(f"{asset_name}_rough_tmp", tex_size, is_data=True)
    img_metal = lib_bake._new_bake_image(f"{asset_name}_metal_tmp", tex_size, is_data=True)
    img_cav = lib_bake._new_bake_image(f"{asset_name}_cav_tmp", tex_size, is_data=True)
    img_emi = lib_bake._new_bake_image(f"{asset_name}_emissive", tex_size, is_data=False) if bake_emissive else None

    # Pass A: Un-exploded AO (captures true architectural overhang & contact shadows!)
    print(f"[city-bake] {asset_name}: AO in-place ({tex_size}px, {ao_samples} spp)...", flush=True)
    _run_bake(high_objs, low_inplace, "AO", img_ao, ao_samples, cage_extrusion, max_ray_distance, margin)

    # Pass B: Exploded Normal (zero ray bleed!)
    print(f"[city-bake] {asset_name}: Normal exploded ({tex_size}px, {normal_samples} spp)...", flush=True)
    _run_bake(high_exploded, low_exploded, "NORMAL", img_nrm, normal_samples, cage_extrusion, max_ray_distance, margin)

    # Pass C: Exploded BaseColor via EMIT (accurate for both metals & dielectrics!)
    print(f"[city-bake] {asset_name}: BaseColor ({tex_size}px)...", flush=True)
    rest = lib_bake._override_materials_to_emit_socket(high_exploded, "Base Color", 0.5)
    try:
        _run_bake(high_exploded, low_exploded, "EMIT", img_bc, data_samples, cage_extrusion, max_ray_distance, margin)
    finally:
        lib_bake._restore_materials(rest)

    # Pass D: Exploded Roughness via EMIT
    print(f"[city-bake] {asset_name}: Roughness ({tex_size}px)...", flush=True)
    rest = lib_bake._override_materials_to_emit_socket(high_exploded, "Roughness", 0.72)
    try:
        _run_bake(high_exploded, low_exploded, "EMIT", img_rough, data_samples, cage_extrusion, max_ray_distance, margin)
    finally:
        lib_bake._restore_materials(rest)

    # Pass E: Exploded Metallic via EMIT
    print(f"[city-bake] {asset_name}: Metallic ({tex_size}px)...", flush=True)
    rest = lib_bake._override_materials_to_emit_socket(high_exploded, "Metallic", 0.0)
    try:
        _run_bake(high_exploded, low_exploded, "EMIT", img_metal, data_samples, cage_extrusion, max_ray_distance, margin)
    finally:
        lib_bake._restore_materials(rest)

    # Pass F: Exploded Cavity (Pointiness)
    if cavity_strength > 0.0:
        print(f"[city-bake] {asset_name}: Cavity ({tex_size}px)...", flush=True)
        rest = lib_bake._override_materials_to_cavity_emit(high_exploded)
        try:
            _run_bake(high_exploded, low_exploded, "EMIT", img_cav, data_samples, cage_extrusion, max_ray_distance, margin)
        finally:
            lib_bake._restore_materials(rest)

    # Pass G: Optional Emissive
    has_emissive = False
    if bake_emissive and img_emi is not None:
        print(f"[city-bake] {asset_name}: Emissive ({tex_size}px)...", flush=True)
        _run_bake(high_exploded, low_exploded, "EMIT", img_emi, data_samples, cage_extrusion, max_ray_distance, margin)
        e_arr = np.empty(tex_size * tex_size * 4, dtype=np.float32)
        img_emi.pixels.foreach_get(e_arr)
        if float(e_arr.max()) > 0.02:
            has_emissive = True
        else:
            bpy.data.images.remove(img_emi)
            img_emi = None

    # Pack ORM via NumPy
    n_px = tex_size * tex_size
    ao_arr = np.empty(n_px * 4, dtype=np.float32)
    r_arr = np.empty(n_px * 4, dtype=np.float32)
    m_arr = np.empty(n_px * 4, dtype=np.float32)
    img_ao.pixels.foreach_get(ao_arr)
    img_rough.pixels.foreach_get(r_arr)
    img_metal.pixels.foreach_get(m_arr)

    ao_ch = np.power(np.clip(ao_arr[0::4], 0.0, 1.0), 1.25)
    if cavity_strength > 0.0:
        cav_arr = np.empty(n_px * 4, dtype=np.float32)
        img_cav.pixels.foreach_get(cav_arr)
        cav_ch = 1.0 - cavity_strength + cavity_strength * cav_arr[0::4]
        ao_ch = np.clip(ao_ch * cav_ch, 0.10, 1.0)

    orm_arr = np.ones(n_px * 4, dtype=np.float32)
    orm_arr[0::4] = np.clip(ao_ch, 0.10, 1.0)
    orm_arr[1::4] = np.clip(r_arr[0::4], 0.22, 0.98)
    orm_arr[2::4] = np.clip(m_arr[0::4], 0.0, 1.0)
    orm_arr[3::4] = 1.0

    img_orm = lib_bake._new_bake_image(f"{asset_name}_orm", tex_size, is_data=True)
    img_orm.pixels.foreach_set(orm_arr)

    for im in [img_bc, img_nrm, img_orm] + ([img_emi] if has_emissive and img_emi else []):
        im.file_format = "PNG"
        im.pack()

    # Cleanup temp images & exploded objects
    for tmp in (img_ao, img_rough, img_metal, img_cav):
        bpy.data.images.remove(tmp)
    bpy.data.objects.remove(low_exploded, do_unlink=True)
    for dh in high_exploded:
        bpy.data.objects.remove(dh, do_unlink=True)
    if "__V2BakeTargetTemp__" in bpy.data.materials:
        bpy.data.materials.remove(bpy.data.materials["__V2BakeTargetTemp__"])

    # Wire glTF-ready PBR material (+ optional Emissive)
    final_mat = lib_bake.build_baked_pbr_material(
        material_name or f"City_{asset_name}_Mat",
        img_bc,
        img_nrm,
        img_orm,
        normal_strength=normal_strength,
    )
    if has_emissive and img_emi is not None:
        nt = final_mat.node_tree
        bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
        tex_em = nt.nodes.new("ShaderNodeTexImage")
        tex_em.image = img_emi
        tex_em.location = (-440, -600)
        nt.links.new(tex_em.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = 1.0

    low_inplace.data.materials.clear()
    low_inplace.data.materials.append(final_mat)
    # Triangulate n-gons (>4 verts) so glTF 2.0 computes 100% clean Mikktspace tangents with ZERO warnings!
    bm_t = bmesh.new()
    bm_t.from_mesh(low_inplace.data)
    ngons = [f for f in bm_t.faces if len(f.verts) > 4]
    if ngons:
        bmesh.ops.triangulate(bm_t, faces=ngons)
    bm_t.to_mesh(low_inplace.data)
    bm_t.free()
    low_inplace.data.update()

    lib_geo.recalc_normals(low_inplace)
    lib_geo.shade_smooth_auto(low_inplace, smooth_angle)

    print(
        f"[city-bake] {asset_name}: baked ({tex_size}px, {lib_geo.mesh_tri_count(low_inplace):,} tris, "
        f"emissive={has_emissive}) in {time.time() - t0:.1f}s",
        flush=True,
    )
    return low_inplace


def export_city_glb(objs, asset_name: str, preview: bool = False):
    out_path = PUBLIC_CITY_DIR / f"{asset_name}.glb"
    lib_bake.export_asset_glb(objs, out_path, meshopt=False, jpeg_basecolor=False)
    if preview:
        lib_preview.render_asset_preview(
            out_path,
            PREVIEW_DIR / f"{asset_name}.png",
            res=1024,
            samples=32,
            azimuth_deg=26.0,
            elevation_deg=14.0,
            fov_deg=36.0,
        )
    return out_path
