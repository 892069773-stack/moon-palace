# ============================================================================
#  tools/blender/assets/palace/_palace_bake.py
#  Shared Blender 5.2.1 Metal high->low baking, procedural Tang/Nara PBR
#  materials, ORM (R=AO, G=Roughness, B=Metal) packing, and glTF 2.0 GLB
#  exporter for 广寒宫 (palace) V2 assets.
# ============================================================================
import os
import math
import bpy
import bmesh
import numpy as np
from mathutils import Vector, Matrix, Euler

PROJECT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "..", ".."))
ASSET_OUT_DIR = os.path.join(PROJECT_ROOT, "public", "assets", "palace")


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    # Enable Metal GPU on Apple Silicon for ultra-fast baking
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"
    prefs.refresh_devices()
    has_gpu = False
    for d in prefs.devices:
        if d.type == "METAL":
            d.use = True
            has_gpu = True
        else:
            d.use = False
    scene.cycles.device = "GPU" if has_gpu else "CPU"
    scene.cycles.samples = 16
    scene.cycles.use_denoising = False
    scene.cycles.max_bounces = 2
    scene.cycles.diffuse_bounces = 1
    scene.cycles.glossy_bounces = 1
    scene.world = bpy.data.worlds.new("BakeWorld")
    scene.world.use_nodes = True
    bg = scene.world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (1.0, 1.0, 1.0, 1.0)
        bg.inputs[1].default_value = 1.0
    return scene


def set_active(obj):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj


def apply_all_modifiers(obj):
    set_active(obj)
    for mod in list(obj.modifiers):
        try:
            bpy.ops.object.modifier_apply(modifier=mod.name)
        except Exception as e:
            print(f"[warn] modifier {mod.name} failed on {obj.name}: {e}")


def join_objects(objs, name="Joined"):
    objs = [o for o in objs if o is not None]
    if not objs:
        return None
    for o in objs:
        apply_all_modifiers(o)
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    res = bpy.context.view_layer.objects.active
    res.name = name
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return res


def shade_auto_smooth(obj, angle_deg=38.0):
    mesh = obj.data
    n = len(mesh.polygons)
    if n > 0:
        mesh.polygons.foreach_set("use_smooth", [True] * n)
    # Use EdgeSplit or WeightedNormal? Clean flat/smooth via edge sharpness or smooth shading
    mesh.update()


def add_stone_displacement(obj, strength=0.018, scale=0.45, levels=1, name="StoneDisplace"):
    if levels > 0:
        sub = obj.modifiers.new(name + "_sub", "SUBSURF")
        sub.subdivision_type = "SIMPLE"
        sub.levels = levels
        sub.render_levels = levels
    tex = bpy.data.textures.new(name + "_tex", type="MUSGRAVE" if hasattr(bpy.types, "MusgraveTexture") else "CLOUDS")
    tex.noise_scale = scale
    if hasattr(tex, "noise_depth"):
        tex.noise_depth = 4
    disp = obj.modifiers.new(name, "DISPLACE")
    disp.texture = tex
    disp.texture_coords = "GLOBAL"
    disp.strength = strength
    disp.mid_level = 0.5


def make_bevel(obj, width=0.018, segments=2):
    bev = obj.modifiers.new("Bevel", "BEVEL")
    bev.width = width
    bev.segments = segments
    bev.limit_method = "ANGLE"
    bev.angle_limit = math.radians(28.0)
    bev.harden_normals = False
    return bev


# ----------------------------------------------------------------------------
#  PROCEDURAL BLENDER HIGH-POLY MATERIALS (for rich BaseColor & Roughness bake)
# ----------------------------------------------------------------------------
def make_hanbaiyu_marble_mat(name="HP_HanbaiyuMarble", warm_vein=False):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tc = nt.nodes.new("ShaderNodeTexCoord")
    # Macro cloud marble veining
    n1 = nt.nodes.new("ShaderNodeTexNoise")
    n1.inputs["Scale"].default_value = 1.6
    n1.inputs["Detail"].default_value = 8.0
    n1.inputs["Roughness"].default_value = 0.62
    n1.inputs["Distortion"].default_value = 1.15
    nt.links.new(tc.outputs["Object"], n1.inputs["Vector"])

    # Fine mineral grain & weathering pores
    n2 = nt.nodes.new("ShaderNodeTexNoise")
    n2.inputs["Scale"].default_value = 16.0
    n2.inputs["Detail"].default_value = 10.0
    n2.inputs["Roughness"].default_value = 0.72
    nt.links.new(tc.outputs["Object"], n2.inputs["Vector"])

    # Delicate marble veins via Wave texture distorted by noise
    wave = nt.nodes.new("ShaderNodeTexWave")
    wave.wave_type = "BANDS"
    wave.bands_direction = "DIAGONAL"
    wave.inputs["Scale"].default_value = 0.85
    wave.inputs["Distortion"].default_value = 7.5
    wave.inputs["Detail"].default_value = 6.0
    nt.links.new(tc.outputs["Object"], wave.inputs["Vector"])

    # Subtle stone color: luminous pale cool Hanbaiyu (#dde5ef -> #edf2f8) with subtle grey-blue veins
    # (Crevice AO is baked cleanly in the dedicated AO pass & blended in numpy — 25x faster than shader AO!)
    ramp_v = nt.nodes.new("ShaderNodeValToRGB")
    ramp_v.color_ramp.elements[0].position = 0.15
    ramp_v.color_ramp.elements[0].color = (0.46, 0.52, 0.60, 1.0)
    ramp_v.color_ramp.elements[1].position = 0.72
    ramp_v.color_ramp.elements[1].color = (0.80, 0.84, 0.89, 1.0)
    nt.links.new(wave.outputs["Fac"], ramp_v.inputs["Fac"])

    mix_grain = nt.nodes.new("ShaderNodeMix")
    mix_grain.data_type = "RGBA"
    mix_grain.blend_type = "MIX"
    mix_grain.inputs["Factor"].default_value = 0.32
    nt.links.new(ramp_v.outputs["Color"], mix_grain.inputs[6])
    ramp_g = nt.nodes.new("ShaderNodeValToRGB")
    ramp_g.color_ramp.elements[0].position = 0.25
    ramp_g.color_ramp.elements[0].color = (0.58, 0.64, 0.72, 1.0)
    ramp_g.color_ramp.elements[1].position = 0.80
    ramp_g.color_ramp.elements[1].color = (0.88, 0.91, 0.95, 1.0)
    nt.links.new(n1.outputs["Fac"], ramp_g.inputs["Fac"])
    nt.links.new(ramp_g.outputs["Color"], mix_grain.inputs[7])
    nt.links.new(mix_grain.outputs[2], bsdf.inputs["Base Color"])

    # Roughness: polished worn stone highlights (0.36) -> matte chiseled stone crevices (0.76)
    r_ramp = nt.nodes.new("ShaderNodeValToRGB")
    r_ramp.color_ramp.elements[0].position = 0.2
    r_ramp.color_ramp.elements[0].color = (0.36, 0.36, 0.36, 1.0)
    r_ramp.color_ramp.elements[1].position = 0.82
    r_ramp.color_ramp.elements[1].color = (0.76, 0.76, 0.76, 1.0)
    nt.links.new(n2.outputs["Fac"], r_ramp.inputs["Fac"])
    nt.links.new(r_ramp.outputs["Color"], bsdf.inputs["Roughness"])
    bsdf.inputs["Metallic"].default_value = 0.03

    # Fine chiseled stone micro-bump (baked into the Tangent Normal map!)
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.26
    bump.inputs["Distance"].default_value = 0.015
    nt.links.new(n2.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    return mat


def make_cinnabar_lacquer_mat(name="HP_CinnabarLacquer"):
    """Dusty weathered Tang cinnabar timber (#5e3434) with vertical grain & micro-cracks."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (4.5, 4.5, 0.55) # vertical wood grain along Z
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])

    grain = nt.nodes.new("ShaderNodeTexNoise")
    grain.inputs["Scale"].default_value = 6.0
    grain.inputs["Detail"].default_value = 10.0
    grain.inputs["Roughness"].default_value = 0.68
    nt.links.new(mp.outputs["Vector"], grain.inputs["Vector"])

    cracks = nt.nodes.new("ShaderNodeTexVoronoi")
    cracks.feature = "DISTANCE_TO_EDGE"
    cracks.inputs["Scale"].default_value = 9.0
    nt.links.new(mp.outputs["Vector"], cracks.inputs["Vector"])

    # Dusty faded cinnabar color range
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.22
    ramp.color_ramp.elements[0].color = (0.11, 0.040, 0.044, 1.0) # deep weathered lacquer
    ramp.color_ramp.elements[1].position = 0.78
    ramp.color_ramp.elements[1].color = (0.24, 0.115, 0.118, 1.0) # dusty chalky cinnabar
    nt.links.new(grain.outputs["Fac"], ramp.inputs["Fac"])

    # Darken fine lacquer cracks
    cr_ramp = nt.nodes.new("ShaderNodeValToRGB")
    cr_ramp.color_ramp.elements[0].position = 0.02
    cr_ramp.color_ramp.elements[0].color = (0.35, 0.30, 0.32, 1.0)
    cr_ramp.color_ramp.elements[1].position = 0.10
    cr_ramp.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
    nt.links.new(cracks.outputs["Distance"], cr_ramp.inputs["Fac"])

    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.blend_type = "MULTIPLY"
    mix.inputs["Factor"].default_value = 0.85
    nt.links.new(ramp.outputs["Color"], mix.inputs[6])
    nt.links.new(cr_ramp.outputs["Color"], mix.inputs[7])
    nt.links.new(mix.outputs[2], bsdf.inputs["Base Color"])

    r_ramp = nt.nodes.new("ShaderNodeValToRGB")
    r_ramp.color_ramp.elements[0].color = (0.58, 0.58, 0.58, 1.0)
    r_ramp.color_ramp.elements[1].color = (0.86, 0.86, 0.86, 1.0)
    nt.links.new(grain.outputs["Fac"], r_ramp.inputs["Fac"])
    nt.links.new(r_ramp.outputs["Color"], bsdf.inputs["Roughness"])
    bsdf.inputs["Metallic"].default_value = 0.02

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.32
    bump.inputs["Distance"].default_value = 0.012
    nt.links.new(cracks.outputs["Distance"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_qinglv_dougong_mat(name="HP_QingLvPolychrome"):
    """Muted Tang 青绿彩画 (mineral azurite/malachite teal-green + antique-gold beveled edges)."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tc = nt.nodes.new("ShaderNodeTexCoord")
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 5.5
    noise.inputs["Detail"].default_value = 8.0
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])

    # Pointiness/bevel curvature highlights -> thin desaturated antique gold edge lines!
    geom = nt.nodes.new("ShaderNodeNewGeometry")
    edge_ramp = nt.nodes.new("ShaderNodeValToRGB")
    edge_ramp.color_ramp.elements[0].position = 0.515
    edge_ramp.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
    edge_ramp.color_ramp.elements[1].position = 0.565
    edge_ramp.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
    nt.links.new(geom.outputs["Pointiness"], edge_ramp.inputs["Fac"])

    # Base mineral teal-green variation
    teal_ramp = nt.nodes.new("ShaderNodeValToRGB")
    teal_ramp.color_ramp.elements[0].position = 0.25
    teal_ramp.color_ramp.elements[0].color = (0.035, 0.095, 0.115, 1.0) # deep azurite teal
    teal_ramp.color_ramp.elements[1].position = 0.78
    teal_ramp.color_ramp.elements[1].color = (0.075, 0.175, 0.165, 1.0) # dusty malachite green
    nt.links.new(noise.outputs["Fac"], teal_ramp.inputs["Fac"])

    # Mix thin faded antique gold (#9e8f66 -> linear ~0.34, 0.28, 0.13) onto beveled ridges!
    mix_gold = nt.nodes.new("ShaderNodeMix")
    mix_gold.data_type = "RGBA"
    mix_gold.blend_type = "MIX"
    nt.links.new(edge_ramp.outputs["Color"], mix_gold.inputs["Factor"])
    nt.links.new(teal_ramp.outputs["Color"], mix_gold.inputs[6])
    mix_gold.inputs[7].default_value = (0.36, 0.30, 0.15, 1.0)
    nt.links.new(mix_gold.outputs[2], bsdf.inputs["Base Color"])

    # Roughness: dusty mineral pigment (0.68-0.84), slightly smoother on gold edge lines
    r_mix = nt.nodes.new("ShaderNodeMix")
    r_mix.data_type = "FLOAT"
    nt.links.new(edge_ramp.outputs["Color"], r_mix.inputs["Factor"])
    r_mix.inputs[2].default_value = 0.76
    r_mix.inputs[3].default_value = 0.42
    nt.links.new(r_mix.outputs[0], bsdf.inputs["Roughness"])

    m_mix = nt.nodes.new("ShaderNodeMix")
    m_mix.data_type = "FLOAT"
    nt.links.new(edge_ramp.outputs["Color"], m_mix.inputs["Factor"])
    m_mix.inputs[2].default_value = 0.03
    m_mix.inputs[3].default_value = 0.48
    nt.links.new(m_mix.outputs[0], bsdf.inputs["Metallic"])

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.18
    bump.inputs["Distance"].default_value = 0.008
    nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_glazed_tile_mat(name="HP_GlazedTile"):
    """Blue-black imperial ceramic glaze (#1a2030) with subtle mineral glaze ripples & frost edge."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tc = nt.nodes.new("ShaderNodeTexCoord")
    n1 = nt.nodes.new("ShaderNodeTexNoise")
    n1.inputs["Scale"].default_value = 6.0
    n1.inputs["Detail"].default_value = 7.0
    nt.links.new(tc.outputs["Object"], n1.inputs["Vector"])

    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.25
    ramp.color_ramp.elements[0].color = (0.018, 0.026, 0.052, 1.0)
    ramp.color_ramp.elements[1].position = 0.80
    ramp.color_ramp.elements[1].color = (0.055, 0.082, 0.145, 1.0)
    nt.links.new(n1.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])

    r_ramp = nt.nodes.new("ShaderNodeValToRGB")
    r_ramp.color_ramp.elements[0].color = (0.30, 0.30, 0.30, 1.0)
    r_ramp.color_ramp.elements[1].color = (0.58, 0.58, 0.58, 1.0)
    nt.links.new(n1.outputs["Fac"], r_ramp.inputs["Fac"])
    nt.links.new(r_ramp.outputs["Color"], bsdf.inputs["Roughness"])
    bsdf.inputs["Metallic"].default_value = 0.14

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.14
    bump.inputs["Distance"].default_value = 0.006
    nt.links.new(n1.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_aged_bronze_mat(name="HP_AgedBronze"):
    """Cold moonlit weathered Tang bronze with verdigris recesses."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tc = nt.nodes.new("ShaderNodeTexCoord")
    n1 = nt.nodes.new("ShaderNodeTexNoise")
    n1.inputs["Scale"].default_value = 8.0
    n1.inputs["Detail"].default_value = 8.0
    nt.links.new(tc.outputs["Object"], n1.inputs["Vector"])

    # Patina mottling driven by noise (AO crevices applied in numpy post-bake!)
    mix_col = nt.nodes.new("ShaderNodeMix")
    mix_col.data_type = "RGBA"
    nt.links.new(n1.outputs["Fac"], mix_col.inputs["Factor"])
    mix_col.inputs[6].default_value = (0.10, 0.18, 0.17, 1.0) # verdigris patina
    mix_col.inputs[7].default_value = (0.21, 0.25, 0.30, 1.0) # cold tarnished bronze
    nt.links.new(mix_col.outputs[2], bsdf.inputs["Base Color"])

    r_mix = nt.nodes.new("ShaderNodeMix")
    r_mix.data_type = "FLOAT"
    nt.links.new(n1.outputs["Fac"], r_mix.inputs["Factor"])
    r_mix.inputs[2].default_value = 0.68
    r_mix.inputs[3].default_value = 0.34
    nt.links.new(r_mix.outputs[0], bsdf.inputs["Roughness"])

    m_mix = nt.nodes.new("ShaderNodeMix")
    m_mix.data_type = "FLOAT"
    nt.links.new(n1.outputs["Fac"], m_mix.inputs["Factor"])
    m_mix.inputs[2].default_value = 0.32
    m_mix.inputs[3].default_value = 0.82
    nt.links.new(m_mix.outputs[0], bsdf.inputs["Metallic"])

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.16
    bump.inputs["Distance"].default_value = 0.005
    nt.links.new(n1.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


# ----------------------------------------------------------------------------
#  HIGH -> LOW DECIMATE, SMART UV, CYCLES BAKE (NORMAL + ORM + BASECOLOR), GLB
# ----------------------------------------------------------------------------
def _create_gltf_ao_group():
    """Create the official Blender glTF Material Output node group for Occlusion."""
    name = "glTF Material Output"
    if name in bpy.data.node_groups:
        return bpy.data.node_groups[name]
    ng = bpy.data.node_groups.new(name, "ShaderNodeTree")
    ng.interface.new_socket(name="Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
    return ng


def _bake_pass(scene, hp_obj, lp_obj, img, bake_type, pass_filter=None, cage_extrusion=0.14, max_ray_dist=0.35):
    """Run one Cycles Selected-to-Active bake into `img`."""
    # Ensure LP material has an active Image Texture node pointing to `img`
    lp_mat = lp_obj.data.materials[0]
    nt = lp_mat.node_tree
    tex_node = nt.nodes.get("_BakeTarget")
    if tex_node is None:
        tex_node = nt.nodes.new("ShaderNodeTexImage")
        tex_node.name = "_BakeTarget"
    tex_node.image = img
    for n in nt.nodes:
        n.select = False
    tex_node.select = True
    nt.nodes.active = tex_node

    bpy.ops.object.select_all(action="DESELECT")
    hp_obj.hide_render = False
    hp_obj.hide_viewport = False
    lp_obj.hide_render = False
    lp_obj.hide_viewport = False
    hp_obj.select_set(True)
    lp_obj.select_set(True)
    bpy.context.view_layer.objects.active = lp_obj

    scene.render.bake.use_selected_to_active = True
    scene.render.bake.cage_extrusion = cage_extrusion
    scene.render.bake.max_ray_distance = max_ray_dist
    scene.render.bake.margin = 8
    scene.render.bake.use_clear = True
    scene.render.bake.normal_space = "TANGENT"
    # OpenGL tangent normal (+X, +Y, +Z) for Three.js / glTF 2.0!
    scene.render.bake.normal_r = "POS_X"
    scene.render.bake.normal_g = "POS_Y"
    scene.render.bake.normal_b = "POS_Z"

    if pass_filter is not None:
        bpy.ops.object.bake(type=bake_type, pass_filter=pass_filter)
    else:
        bpy.ops.object.bake(type=bake_type)


def _bake_socket_via_emit(scene, hp_obj, lp_obj, img, socket_name, default_val, cage_extrusion, max_ray_dist):
    """Temporarily pipe HP Principled BSDF socket into Emission for exact, ultra-fast metallic+dielectric baking."""
    mat = hp_obj.data.materials[0]
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    out = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL")
    orig_links = [(l.from_socket, l.to_socket) for l in out.inputs["Surface"].links]
    for l in list(out.inputs["Surface"].links):
        nt.links.remove(l)
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Strength"].default_value = 1.0
    inp = bsdf.inputs.get(socket_name)
    if inp is not None and inp.is_linked:
        nt.links.new(inp.links[0].from_socket, em.inputs["Color"])
    else:
        v = inp.default_value if inp is not None else default_val
        if isinstance(v, (int, float)):
            em.inputs["Color"].default_value = (v, v, v, 1.0)
        else:
            em.inputs["Color"].default_value = tuple(v)
    nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
    try:
        _bake_pass(scene, hp_obj, lp_obj, img, "EMIT", cage_extrusion=cage_extrusion, max_ray_dist=max_ray_dist)
    finally:
        for l in list(out.inputs["Surface"].links):
            nt.links.remove(l)
        nt.nodes.remove(em)
        for src, dst in orig_links:
            nt.links.new(src, dst)


def _img_to_np(img):
    w, h = img.size
    arr = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(arr)
    return arr.reshape((h, w, 4))


def _np_to_img(img, arr):
    img.pixels.foreach_set(arr.astype(np.float32).ravel())
    img.update()


def bake_and_export_asset(
    hp_obj,
    asset_name,
    target_tris=2800,
    tex_size=1024,
    cage_extrusion=0.14,
    max_ray_dist=0.40,
    lp_obj_override=None,
    metallic_const=None,
    material_tag="marble",
    extra_unbaked_objs=None,
):
    """
    Given a high-poly object `hp_obj` (already shaded with procedural Blender material):
      1. Builds low-poly mesh (via Decimate or `lp_obj_override`), smart UV unwraps it.
      2. Bakes High -> Low:
         - BaseColor (EMIT-routed -> exact for both metals & dielectrics!)
         - Tangent Normal (+Y OpenGL)
         - Roughness & Metallic (EMIT-routed)
         - Ambient Occlusion (AO)
         - Packs R=AO, G=Roughness, B=Metallic into one glTF ORM image!
      3. Wires a clean PBR glTF Principled BSDF + `glTF Material Output` Occlusion on LP.
      4. Exports GLB (Draco off, embedded PNGs) to `public/assets/palace/<asset_name>.glb`.
    """
    os.makedirs(ASSET_OUT_DIR, exist_ok=True)
    scene = bpy.context.scene

    apply_all_modifiers(hp_obj)
    hp_tris = sum(len(p.vertices) - 2 for p in hp_obj.data.polygons)
    print(f"\n[{asset_name}] HP tris: {hp_tris:,} -> target LP: {target_tris:,} | bake {tex_size}px", flush=True)

    # 1. Create or use Low-Poly mesh
    if lp_obj_override is not None:
        lp_obj = lp_obj_override
        apply_all_modifiers(lp_obj)
    else:
        lp_obj = hp_obj.copy()
        lp_obj.data = hp_obj.data.copy()
        lp_obj.name = f"{asset_name}_LP"
        bpy.context.collection.objects.link(lp_obj)
        if hp_tris > target_tris * 1.15:
            dec = lp_obj.modifiers.new("Decimate", "DECIMATE")
            dec.decimate_type = "COLLAPSE"
            dec.ratio = max(0.015, min(0.95, target_tris / max(hp_tris, 1)))
            dec.use_collapse_triangulate = True
            apply_all_modifiers(lp_obj)

    shade_auto_smooth(lp_obj)

    # Smart UV Project cleanly on LP
    set_active(lp_obj)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(62.0), island_margin=0.015, area_weight=0.0, correct_aspect=True)
    bpy.ops.object.mode_set(mode="OBJECT")

    lp_tris = sum(len(p.vertices) - 2 for p in lp_obj.data.polygons)
    print(f"[{asset_name}] LP actual tris: {lp_tris:,}", flush=True)

    # Assign fresh temporary bake material on LP
    lp_mat = bpy.data.materials.new(f"palace_{material_tag}_{asset_name}")
    lp_mat.use_nodes = True
    lp_obj.data.materials.clear()
    lp_obj.data.materials.append(lp_mat)

    # 2. Create bake target images
    img_col = bpy.data.images.new(f"{asset_name}_basecolor", tex_size, tex_size, alpha=False)
    img_col.colorspace_settings.name = "sRGB"

    img_nrm = bpy.data.images.new(f"{asset_name}_normal", tex_size, tex_size, alpha=False)
    img_nrm.colorspace_settings.name = "Non-Color"

    img_ao = bpy.data.images.new(f"{asset_name}_ao_tmp", tex_size, tex_size, alpha=False)
    img_ao.colorspace_settings.name = "Non-Color"

    img_rgh = bpy.data.images.new(f"{asset_name}_rgh_tmp", tex_size, tex_size, alpha=False)
    img_rgh.colorspace_settings.name = "Non-Color"

    img_met = None
    if metallic_const is None:
        img_met = bpy.data.images.new(f"{asset_name}_met_tmp", tex_size, tex_size, alpha=False)
        img_met.colorspace_settings.name = "Non-Color"

    # Run fast Cycles Metal High->Low bakes (EMIT-routed Color/Rough/Metal + Normal + AO!)
    scene.cycles.samples = 2
    _bake_socket_via_emit(scene, hp_obj, lp_obj, img_col, "Base Color", (0.7, 0.7, 0.7, 1.0), cage_extrusion, max_ray_dist)
    _bake_pass(scene, hp_obj, lp_obj, img_nrm, "NORMAL", cage_extrusion=cage_extrusion, max_ray_dist=max_ray_dist)
    _bake_socket_via_emit(scene, hp_obj, lp_obj, img_rgh, "Roughness", 0.6, cage_extrusion, max_ray_dist)
    if img_met is not None:
        _bake_socket_via_emit(scene, hp_obj, lp_obj, img_met, "Metallic", 0.04, cage_extrusion, max_ray_dist)
    scene.cycles.samples = 8
    _bake_pass(scene, hp_obj, lp_obj, img_ao, "AO", cage_extrusion=cage_extrusion, max_ray_dist=max_ray_dist)

    # 3. Pack ORM image (R=AO, G=Roughness, B=Metallic) & gently tint BaseColor crevices in numpy!
    ao_arr = _img_to_np(img_ao)[:, :, 0]
    rgh_arr = _img_to_np(img_rgh)[:, :, 0]
    col_arr = _img_to_np(img_col)
    ao_packed = np.clip(np.power(np.clip(ao_arr, 0.0, 1.0), 1.35), 0.16, 1.0)
    crevice_mul = 0.65 + 0.35 * ao_packed
    col_arr[:, :, :3] = np.clip(col_arr[:, :, :3] * crevice_mul[:, :, None], 0.0, 1.0)
    _np_to_img(img_col, col_arr)
    rgh_packed = np.clip(rgh_arr, 0.22, 0.96)

    if metallic_const is not None:
        met_packed = np.full_like(rgh_packed, float(metallic_const))
    else:
        met_packed = np.clip(_img_to_np(img_met)[:, :, 0], 0.0, 1.0)
        bpy.data.images.remove(img_met)

    orm_rgba = np.stack([ao_packed, rgh_packed, met_packed, np.ones_like(ao_packed)], axis=-1)
    img_orm = bpy.data.images.new(f"{asset_name}_orm", tex_size, tex_size, alpha=False)
    img_orm.colorspace_settings.name = "Non-Color"
    _np_to_img(img_orm, orm_rgba)

    # Pack images cleanly into memory as PNG so glTF exporter embeds crisp textures
    for im in (img_col, img_nrm, img_orm):
        im.pack()

    # 4. Wire final glTF-ready Principled BSDF material on LP!
    nt = lp_mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    # BaseColor
    n_col = nt.nodes.new("ShaderNodeTexImage")
    n_col.image = img_col
    nt.links.new(n_col.outputs["Color"], bsdf.inputs["Base Color"])

    # Normal Map (+Y OpenGL)
    n_nrm = nt.nodes.new("ShaderNodeTexImage")
    n_nrm.image = img_nrm
    nrm_map = nt.nodes.new("ShaderNodeNormalMap")
    nrm_map.inputs["Strength"].default_value = 1.0
    nt.links.new(n_nrm.outputs["Color"], nrm_map.inputs["Color"])
    nt.links.new(nrm_map.outputs["Normal"], bsdf.inputs["Normal"])

    # Packed ORM -> Separate Color -> G: Roughness, B: Metallic, R: glTF Occlusion!
    n_orm = nt.nodes.new("ShaderNodeTexImage")
    n_orm.image = img_orm
    sep = nt.nodes.new("ShaderNodeSeparateColor")
    nt.links.new(n_orm.outputs["Color"], sep.inputs["Color"])
    nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
    nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])

    gltf_ao = nt.nodes.new("ShaderNodeGroup")
    gltf_ao.node_tree = _create_gltf_ao_group()
    nt.links.new(sep.outputs["Red"], gltf_ao.inputs["Occlusion"])

    # Remove temp un-packed bake images
    bpy.data.images.remove(img_ao)
    bpy.data.images.remove(img_rgh)

    # 5. Export ONLY lp_obj (+ any optional extra_unbaked_objs like emissive screen sub-mesh)
    bpy.ops.object.select_all(action="DESELECT")
    lp_obj.select_set(True)
    export_objs = [lp_obj]
    if extra_unbaked_objs:
        for eo in extra_unbaked_objs:
            eo.select_set(True)
            export_objs.append(eo)
    bpy.context.view_layer.objects.active = lp_obj

    out_path = os.path.join(ASSET_OUT_DIR, f"{asset_name}.glb")
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_tangents=False,
        export_materials="EXPORT",
        export_image_format="AUTO",
        export_draco_mesh_compression_enable=False,
    )
    kb = os.path.getsize(out_path) / 1024.0
    print(f"[{asset_name}] EXPORTED -> {out_path} ({kb:.1f} KB, {lp_tris:,} tris)")
    return out_path
