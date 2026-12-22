#!/usr/bin/env python3
"""
Cinematic Poster Cycles Renderer — 广寒 · 月下宫殿
==================================================
Imports the live Three.js scene GLB (`exports/scene.glb`) and sidecar metadata
(`exports/scene.meta.json`), rebuilds physically-based Cycles shaders from material
tags, builds a sky-locked giant procedural moon disc + moon Sun lamp + volumetric
height-fog / god-ray domain, configures Apple Silicon Metal GPU + OpenImageDenoise
+ AgX cold moonlight grade + compositor bloom, and renders poster stills.

Usage (headless Blender 5.2.1 LTS):
  # Fast 720p verification renders
  /Applications/Blender.app/Contents/MacOS/Blender -b --python tools/blender/render_poster.py -- \
      --views hero,stairsMid --res 1280x720 --samples 48

  # Full 4K poster renders
  /Applications/Blender.app/Contents/MacOS/Blender -b --python tools/blender/render_poster.py -- \
      --views hero,stairsMid --res 3840x2160 --samples 192
"""

import argparse
import atexit
import fcntl
import json
import math
import os
import sys
import time
from pathlib import Path

import bpy
from mathutils import Euler, Vector

REPO_ROOT = Path(__file__).resolve().parents[2]
BLENDER_LOCK_PATH = "/tmp/moon_palace_blender.lock"
_LOCK_FD = None


def acquire_blender_lock():
    """Ensure at most 1 headless Blender instance runs at any time (16 GB Mac safety)."""
    global _LOCK_FD
    if _LOCK_FD is not None:
        return
    fd = os.open(BLENDER_LOCK_PATH, os.O_CREAT | os.O_RDWR, 0o666)
    try:
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except BlockingIOError:
        print(f"[render_poster] Waiting for {BLENDER_LOCK_PATH} ...", flush=True)
        fcntl.flock(fd, fcntl.LOCK_EX)
    os.ftruncate(fd, 0)
    os.write(fd, f"{os.getpid()}\n".encode("ascii"))
    os.fsync(fd)
    _LOCK_FD = fd

    def _release():
        global _LOCK_FD
        if _LOCK_FD is not None:
            try:
                fcntl.flock(_LOCK_FD, fcntl.LOCK_UN)
                os.close(_LOCK_FD)
            except OSError:
                pass
            _LOCK_FD = None

    atexit.register(_release)

# Built-in poster camera presets (overrides meta views for dedicated 4K poster framing
# without touching src/config/world.js runtime cameras)
EXTRA_POSTER_VIEWS = {
    "plazaTele": {
        "pos": [0, 250, -310],
        "target": [0, 300, -690],
        "fov": 28,
    },
    # Climber-anchored low dramatic 4K poster camera (#188 / #201 live-verified cand_a6):
    # frames Pompeii Hero 0 ("The Last One") unclipped gripping the Moon Plaza marble lip in the
    # lower-right foreground while all 400 steps, 6 Tang lions, 5-bay 牌坊, glowing 晦城 lantern
    # avenues & moonlit nocturnal sky plunge down the left/center frame!
    "stairsMid": {
        "pos": [-0.6, 242.4, -302.4],
        "target": [-42.0, 148.0, -55.0],
        "fov": 52,
    },
    "street": {
        "pos": [8, 3, 300],
        "target": [0, 3, 200],
        "fov": 70,
    },
    # V7 Hero Palace 3/4 architectural portrait: 3-tier carved Hanbaiyu podium + dragon ramp +
    # dusty cinnabar colonnade + 青绿彩画 斗拱 + double-eave glazed ceramic roof + colossal moon!
    "palace": {
        "pos": [78, 272, -588],
        "target": [0, 282, -694],
        "fov": 50,
    },
    # V7 Hero Moon Goddess V5 intimate 3/4 cinema portrait with physical f/2.2 shallow bokeh DoF!
    "goddess": {
        "pos": [1.55, 259.10, -637.30],
        "target": [0.00, 258.96, -640.02],
        "fov": 35,
        "dof_fstop": 2.2,
        "dof_blades": 7,
    },
}


# ---------------------------------------------------------------------------
# Color & Coordinate Helpers
# ---------------------------------------------------------------------------

def srgb_to_linear_channel(c: float) -> float:
    c = max(0.0, min(1.0, float(c)))
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_to_linear_rgb(hex_str: str, fallback=(0.5, 0.5, 0.5)) -> tuple[float, float, float]:
    if not hex_str or not isinstance(hex_str, str):
        return fallback
    h = hex_str.strip().lstrip("#")
    if len(h) != 6:
        return fallback
    try:
        r = srgb_to_linear_channel(int(h[0:2], 16) / 255.0)
        g = srgb_to_linear_channel(int(h[2:4], 16) / 255.0)
        b = srgb_to_linear_channel(int(h[4:6], 16) / 255.0)
        return (r, g, b)
    except ValueError:
        return fallback


def hex_to_linear_rgba(hex_str: str, alpha: float = 1.0, fallback=(0.5, 0.5, 0.5)) -> tuple[float, float, float, float]:
    r, g, b = hex_to_linear_rgb(hex_str, fallback)
    return (r, g, b, alpha)


def three_to_blender(vec) -> Vector:
    """Convert Three.js / glTF Y-up (X right, Y up, -Z north) -> Blender Z-up (X right, +Y north, Z up)."""
    return Vector((float(vec[0]), -float(vec[2]), float(vec[1])))


def parse_res(res_str: str) -> tuple[int, int]:
    parts = res_str.lower().replace("*", "x").split("x")
    if len(parts) != 2:
        raise ValueError(f"Invalid --res '{res_str}', expected WxH (e.g. 3840x2160).")
    return int(parts[0]), int(parts[1])


def set_input(node, name: str, value, socket_type: str | None = None):
    """Safely set a node input socket, optionally matching socket type (Blender 5.2 has duplicate names)."""
    for inp in node.inputs:
        if inp.name == name and (socket_type is None or inp.type == socket_type):
            inp.default_value = value
            return inp
    return None


def get_input(node, name: str, socket_type: str | None = None):
    for inp in node.inputs:
        if inp.name == name and (socket_type is None or inp.type == socket_type):
            return inp
    return None


# ---------------------------------------------------------------------------
# Cycles / Metal / Color Management / Compositor Setup
# ---------------------------------------------------------------------------

def configure_cycles(scene, width: int, height: int, samples: int, device: str, exposure: float, look: str):
    scene.render.engine = "CYCLES"
    scene.render.resolution_x = width
    scene.render.resolution_y = height
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.color_depth = "8"
    scene.render.film_transparent = False

    # Configure Metal GPU on Apple Silicon
    use_gpu = device.upper() == "GPU"
    if use_gpu:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        prefs.compute_device_type = "METAL"
        prefs.get_devices()
        gpu_found = False
        for d in prefs.devices:
            if d.type == "METAL":
                d.use = True
                gpu_found = True
            else:
                # Pure Metal GPU is typically faster & cleaner than hybrid CPU+GPU on M-series
                d.use = False
        if gpu_found:
            scene.cycles.device = "GPU"
            print("[render_poster] Cycles device: METAL GPU")
        else:
            scene.cycles.device = "CPU"
            print("[render_poster] No Metal GPU found; falling back to CPU")
    else:
        scene.cycles.device = "CPU"
        print("[render_poster] Cycles device: CPU")

    c = scene.cycles
    c.samples = samples
    c.use_adaptive_sampling = True
    c.adaptive_threshold = 0.03 if samples <= 64 else 0.015
    c.use_denoising = True
    c.denoiser = "OPENIMAGEDENOISE"
    c.denoising_input_passes = "RGB_ALBEDO_NORMAL"
    c.denoising_prefilter = "ACCURATE"
    if use_gpu and hasattr(c, "denoising_use_gpu"):
        c.denoising_use_gpu = True

    # Balanced bounce budget (fast single-scatter volume + crisp reflections + firefly clamp)
    c.max_bounces = 6
    c.diffuse_bounces = 3
    c.glossy_bounces = 3
    c.transmission_bounces = 4
    c.volume_bounces = 0
    c.transparent_max_bounces = 8
    c.sample_clamp_direct = 18.0
    c.sample_clamp_indirect = 6.0
    # Architectural/mountain-scale vista (~4000m): large metric volume step rate keeps fog fast & layered
    c.volume_step_rate = 8.0
    c.volume_max_steps = 96
    if hasattr(c, "volume_biased"):
        c.volume_biased = True

    # AgX cold filmic color management
    vs = scene.view_settings
    vs.view_transform = "AgX"
    try:
        vs.look = look
    except Exception:
        vs.look = "AgX - Medium High Contrast"
    vs.exposure = exposure
    vs.gamma = 1.0


def setup_compositor(scene, glare_strength: float = 0.20):
    """Blender 5.2 compositor: subtle silver Fog Glow + desaturated silver-grey filmic moonlight grade
    (deep cool-black shadows, near-neutral #e8eeff highlights, preserving warm amber city lanterns).
    """
    ng = bpy.data.node_groups.new("MoonPalaceCompositor", "CompositorNodeTree")
    ng.interface.new_socket(name="Image", in_out="OUTPUT", socket_type="NodeSocketColor")
    scene.compositing_node_group = ng

    nodes = ng.nodes
    links = ng.links

    rl = nodes.new("CompositorNodeRLayers")
    rl.location = (-540, 0)

    # Subtle crisp Fog Glow for moon + lanterns (neutral silver tint, no electric blue wash)
    glare = nodes.new("CompositorNodeGlare")
    glare.location = (-220, 0)
    set_input(glare, "Type", "Fog Glow")
    set_input(glare, "Quality", "High")
    set_input(glare, "Threshold", 1.35)
    set_input(glare, "Smoothness", 0.30)
    set_input(glare, "Strength", glare_strength)
    set_input(glare, "Size", 0.72)
    set_input(glare, "Tint", (0.96, 0.98, 1.0, 1.0))

    # Desaturated silver-grey moonlight grade: cool tint ONLY in deep blacks, neutral silver mids/highlights
    cb = nodes.new("CompositorNodeColorBalance")
    cb.location = (100, 0)
    set_input(cb, "Type", "Lift/Gamma/Gain")
    set_input(cb, "Factor", 0.70)
    set_input(cb, "Lift", (0.925, 0.945, 0.985, 1.0), socket_type="RGBA")
    set_input(cb, "Gamma", (0.988, 0.994, 1.004, 1.0), socket_type="RGBA")
    set_input(cb, "Gain", (1.00, 1.00, 1.008, 1.0), socket_type="RGBA")

    out = nodes.new("NodeGroupOutput")
    out.location = (420, 0)

    links.new(rl.outputs["Image"], glare.inputs["Image"])
    links.new(glare.outputs["Image"], cb.inputs["Image"])
    links.new(cb.outputs["Image"], out.inputs["Image"])
    return {"glare": glare, "cb": cb}


# ---------------------------------------------------------------------------
# Material Rebuilder (Physically Based Procedural Cycles Shaders from Tags)
# ---------------------------------------------------------------------------

def extract_existing_base_image(mat):
    """If the imported GLB material has a baked/authored Base Color image texture, preserve it.
    Traces strictly from Principled BSDF 'Base Color' so ORM/NormalMap inputs are NEVER grabbed!"""
    if not mat or not mat.node_tree:
        return None
    for node in mat.node_tree.nodes:
        if node.type == "BSDF_PRINCIPLED":
            img = _trace_image_from_socket(node.inputs.get("Base Color"))
            if img is not None:
                return img
    return None


def extract_existing_emissive_image(mat):
    """If the imported GLB material has an authored Emissive image texture (e.g. city windows), preserve it."""
    if not mat or not mat.node_tree:
        return None
    for node in mat.node_tree.nodes:
        if node.type == "BSDF_PRINCIPLED":
            img = _trace_image_from_socket(node.inputs.get("Emission Color"))
            if img is not None:
                return img
    return None


def _trace_image_from_socket(socket, depth: int = 0):
    """Walk upstream through Mix/SeparateColor/NormalMap/Math nodes to find an imported TEX_IMAGE."""
    if not socket or not socket.is_linked or depth > 5:
        return None
    for link in socket.links:
        src = link.from_node
        if src.type == "TEX_IMAGE" and src.image is not None:
            return src.image
        for inp in src.inputs:
            img = _trace_image_from_socket(inp, depth + 1)
            if img is not None:
                return img
    return None


def extract_existing_normal_image(mat):
    """Preserve baked tangent-space Normal Map from V2 GLB assets."""
    if not mat or not mat.node_tree:
        return None
    for node in mat.node_tree.nodes:
        if node.type == "NORMAL_MAP":
            img = _trace_image_from_socket(node.inputs.get("Color"))
            if img is not None:
                return img
    for node in mat.node_tree.nodes:
        if node.type == "BSDF_PRINCIPLED":
            img = _trace_image_from_socket(node.inputs.get("Normal"))
            if img is not None:
                return img
    return None


def extract_existing_orm_images(mat):
    """Preserve baked ORM / Roughness / Metallic / Occlusion images from V2 GLB assets."""
    out = {"rough": None, "metal": None, "ao": None}
    if not mat or not mat.node_tree:
        return out
    for node in mat.node_tree.nodes:
        if node.type == "BSDF_PRINCIPLED":
            out["rough"] = _trace_image_from_socket(node.inputs.get("Roughness"))
            out["metal"] = _trace_image_from_socket(node.inputs.get("Metallic"))
        elif node.type == "GROUP" and node.node_tree and "gltf" in node.node_tree.name.lower():
            out["ao"] = _trace_image_from_socket(node.inputs.get("Occlusion"))
    return out


def make_noncolor_tex_node(nt, image, location=(-760, -420)):
    """Create a TEX_IMAGE node guaranteed to sample in Non-Color space (Normal / ORM)."""
    try:
        image.colorspace_settings.name = "Non-Color"
    except Exception:
        pass
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = image
    tex.location = location
    return tex


def apply_baked_ao(nt, color_out, ao_img, strength: float = 0.50):
    """Multiply baked glTF Occlusion (ORM Red channel) into Base Color for crisp carved crevices."""
    if ao_img is None or strength <= 0.0:
        return color_out
    ao_tex = make_noncolor_tex_node(nt, ao_img, location=(-640, 520))
    sep = nt.nodes.new("ShaderNodeSeparateColor")
    sep.location = (-400, 520)
    nt.links.new(ao_tex.outputs["Color"], sep.inputs["Color"])

    mix_ao = nt.nodes.new("ShaderNodeMix")
    mix_ao.data_type = "RGBA"
    mix_ao.blend_type = "MULTIPLY"
    mix_ao.inputs["Factor"].default_value = strength
    mix_ao.location = (-80, 420)
    nt.links.new(color_out, mix_ao.inputs["A"])
    nt.links.new(sep.outputs["Red"], mix_ao.inputs["B"])
    return mix_ao.outputs["Result"]


def wire_normal_chain(nt, preserved_norm_img, norm_strength: float, proc_bump_node, bsdf):
    """Wire V2 baked tangent-space normal map (optionally layered under a subtle procedural bump)."""
    if preserved_norm_img is not None:
        ntex = make_noncolor_tex_node(nt, preserved_norm_img, location=(-560, -440))
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nmap.space = "TANGENT"
        nmap.inputs["Strength"].default_value = norm_strength
        nmap.location = (-300, -440)
        nt.links.new(ntex.outputs["Color"], nmap.inputs["Color"])
        if proc_bump_node is not None:
            nt.links.new(nmap.outputs["Normal"], proc_bump_node.inputs["Normal"])
            nt.links.new(proc_bump_node.outputs["Normal"], bsdf.inputs["Normal"])
        else:
            nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    elif proc_bump_node is not None:
        nt.links.new(proc_bump_node.outputs["Normal"], bsdf.inputs["Normal"])


def parse_tag_from_mat(mat_name: str, meta_materials: dict) -> tuple[str, str, dict]:
    # Strip Blender .001 deduplication suffix when checking sidecar
    base_name = mat_name.split(".")[0] if "." in mat_name and mat_name.rsplit(".", 1)[1].isdigit() else mat_name
    info = meta_materials.get(mat_name) or meta_materials.get(base_name) or {}
    if info.get("tag"):
        return info["tag"], info.get("subtag", info.get("zone", "")), info

    if base_name.startswith("MP__"):
        parts = base_name.split("__")
        if len(parts) >= 3:
            return parts[1], parts[2], info
    return "stone", "", info


def add_base_color_chain(
    nt,
    base_rgba,
    preserved_img,
    use_vcol: bool,
    ao_strength: float = 0.0,
    ao_dist: float = 1.0,
    ao_only_local: bool = True,
):
    """Build a base-color source node output combining preserved texture, vertex colors,
    and optional local-only Cycles AO (fast on GPU; sculpts folds/poses on petrified statues).
    """
    nodes = nt.nodes
    links = nt.links

    tex_node = None
    if preserved_img is not None:
        tex_node = nodes.new("ShaderNodeTexImage")
        tex_node.image = preserved_img
        tex_node.location = (-900, 320)
        mix_tint = nodes.new("ShaderNodeMix")
        mix_tint.data_type = "RGBA"
        mix_tint.blend_type = "MULTIPLY"
        mix_tint.inputs["Factor"].default_value = 0.65
        mix_tint.inputs["B"].default_value = base_rgba
        mix_tint.location = (-680, 320)
        links.new(tex_node.outputs["Color"], mix_tint.inputs["A"])
        color_out = mix_tint.outputs["Result"]
    else:
        rgb = nodes.new("ShaderNodeRGB")
        rgb.outputs[0].default_value = base_rgba
        rgb.location = (-720, 320)
        color_out = rgb.outputs[0]

    if use_vcol:
        vcol = nodes.new("ShaderNodeVertexColor")
        vcol.location = (-720, 120)
        mix_vc = nodes.new("ShaderNodeMix")
        mix_vc.data_type = "RGBA"
        mix_vc.blend_type = "MULTIPLY"
        mix_vc.inputs["Factor"].default_value = 0.85
        mix_vc.location = (-520, 260)
        links.new(color_out, mix_vc.inputs["A"])
        links.new(vcol.outputs["Color"], mix_vc.inputs["B"])
        color_out = mix_vc.outputs["Result"]

    if ao_strength > 0.0:
        ao = nodes.new("ShaderNodeAmbientOcclusion")
        ao.samples = 4
        ao.only_local = ao_only_local
        ao.inputs["Distance"].default_value = ao_dist
        ao.location = (-520, 500)

        ao_ramp = nodes.new("ShaderNodeValToRGB")
        ao_ramp.color_ramp.elements[0].position = 0.12
        ao_ramp.color_ramp.elements[0].color = (0.28, 0.30, 0.36, 1.0)
        ao_ramp.color_ramp.elements[1].position = 0.92
        ao_ramp.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
        ao_ramp.location = (-320, 500)
        links.new(ao.outputs["AO"], ao_ramp.inputs["Fac"])

        mix_ao = nodes.new("ShaderNodeMix")
        mix_ao.data_type = "RGBA"
        mix_ao.blend_type = "MULTIPLY"
        mix_ao.inputs["Factor"].default_value = ao_strength
        mix_ao.location = (-120, 380)
        links.new(color_out, mix_ao.inputs["A"])
        links.new(ao_ramp.outputs["Color"], mix_ao.inputs["B"])
        color_out = mix_ao.outputs["Result"]

    return color_out, tex_node


def rebuild_material(mat, tag: str, subtag: str, info: dict, palette: dict, handles: dict | None = None):
    """Rebuild a material's Cycles shader node tree according to its semantic tag and subtag,
    preserving V2 Blender-baked Normal + ORM (AO/Roughness/Metallic) + BaseColor/Emissive maps."""
    preserved_img = extract_existing_base_image(mat)
    preserved_em_img = extract_existing_emissive_image(mat)
    preserved_norm_img = extract_existing_normal_image(mat)
    orm_imgs = extract_existing_orm_images(mat)
    preserved_rough_img = orm_imgs["rough"]
    preserved_metal_img = orm_imgs["metal"]
    preserved_ao_img = orm_imgs["ao"] or (preserved_rough_img if info.get("hasAoMap") else None)
    use_vcol = bool(info.get("vertexColors", False))
    orig_hex = info.get("color")
    em_hex = info.get("emissive")
    opacity = float(info.get("opacity", 1.0))
    is_transparent = bool(info.get("transparent", False)) or opacity < 0.96

    nt = mat.node_tree
    nodes = nt.nodes
    links = nt.links
    nodes.clear()

    out = nodes.new("ShaderNodeOutputMaterial")
    out.location = (520, 0)

    # World-space geometry coordinates so procedural stone/marble/tiles have uniform metric scale across all meshes
    geom = nodes.new("ShaderNodeNewGeometry")
    geom.location = (-1180, -140)

    # ------------------------------------------------------------------
    # 1. LANTERN COLD / LANTERN WARM / DEITY AURA / PALACE SCREENS
    # ------------------------------------------------------------------
    if tag in ("lanternCold", "lanternWarm"):
        is_warm = tag == "lanternWarm"
        default_hex = palette.get("warmFlame", "#ff9a4a") if is_warm else palette.get("coldFlame", "#bfe3ff")
        # If shader fallback used neutral placeholder #7c8492, always restore true cold/warm lantern hue
        is_placeholder_em = (not em_hex) or em_hex.lower() in ("#000000", "#7c8492")
        is_placeholder_col = (not orig_hex) or orig_hex.lower() == "#7c8492"
        if not is_placeholder_em:
            glow_hex = em_hex
        elif not is_placeholder_col:
            glow_hex = orig_hex
        else:
            glow_hex = default_hex
        glow_rgba = hex_to_linear_rgba(glow_hex, 1.0)

        # Ethereal translucent deity aura / floating ribbons (exclude from Light Tree)
        if subtag == "deityAura" or (info.get("zone") == "deities" and is_transparent and opacity < 0.88):
            if hasattr(mat.cycles, "emission_sampling"):
                mat.cycles.emission_sampling = "NONE"
            transp = nodes.new("ShaderNodeBsdfTransparent")
            transp.location = (-40, 120)
            em = nodes.new("ShaderNodeEmission")
            em.inputs["Color"].default_value = glow_rgba
            em.inputs["Strength"].default_value = 2.6
            em.location = (-40, -60)

            lw = nodes.new("ShaderNodeLayerWeight")
            lw.inputs["Blend"].default_value = 0.45
            lw.location = (-320, 220)
            mult = nodes.new("ShaderNodeMath")
            mult.operation = "MULTIPLY"
            mult.inputs[1].default_value = max(0.10, min(0.65, opacity * 0.85))
            mult.location = (-120, 220)
            links.new(lw.outputs["Facing"], mult.inputs[0])

            mix_sh = nodes.new("ShaderNodeMixShader")
            mix_sh.location = (240, 40)
            links.new(mult.outputs["Value"], mix_sh.inputs["Fac"])
            links.new(transp.outputs["BSDF"], mix_sh.inputs[1])
            links.new(em.outputs["Emission"], mix_sh.inputs[2])
            links.new(mix_sh.outputs["Shader"], out.inputs["Surface"])
            return

        bsdf = nodes.new("ShaderNodeBsdfPrincipled")
        bsdf.location = (180, 0)
        bsdf.inputs["Base Color"].default_value = glow_rgba
        bsdf.inputs["Emission Color"].default_value = glow_rgba

        if subtag == "palaceScreen":
            if hasattr(mat.cycles, "emission_sampling"):
                mat.cycles.emission_sampling = "NONE"
            # Faint cold silver-white paper screens (#cfdcff) preserving dark wooden lattice mullions
            screen_rgba = hex_to_linear_rgba("#cfdcff", 1.0)
            if preserved_img is not None:
                base_tex = nodes.new("ShaderNodeTexImage")
                base_tex.image = preserved_img
                base_tex.location = (-440, 180)
                mix_base = nodes.new("ShaderNodeMix")
                mix_base.data_type = "RGBA"
                mix_base.blend_type = "MULTIPLY"
                mix_base.inputs["Factor"].default_value = 1.0
                mix_base.inputs["B"].default_value = hex_to_linear_rgba("#4c5668", 1.0)
                mix_base.location = (-160, 180)
                links.new(base_tex.outputs["Color"], mix_base.inputs["A"])
                links.new(mix_base.outputs["Result"], bsdf.inputs["Base Color"])
            else:
                bsdf.inputs["Base Color"].default_value = hex_to_linear_rgba("#4c5668", 1.0)
            bsdf.inputs["Roughness"].default_value = 0.68
            bsdf.inputs["Specular IOR Level"].default_value = 0.25
            em_source_img = preserved_em_img or preserved_img
            if em_source_img is not None:
                em_tex = nodes.new("ShaderNodeTexImage")
                em_tex.image = em_source_img
                em_tex.location = (-440, -140)
                mix_sc = nodes.new("ShaderNodeMix")
                mix_sc.data_type = "RGBA"
                mix_sc.blend_type = "MULTIPLY"
                mix_sc.inputs["Factor"].default_value = 1.0
                mix_sc.inputs["B"].default_value = screen_rgba
                mix_sc.location = (-160, -140)
                links.new(em_tex.outputs["Color"], mix_sc.inputs["A"])
                links.new(mix_sc.outputs["Result"], bsdf.inputs["Emission Color"])
            else:
                bsdf.inputs["Emission Color"].default_value = screen_rgba
            bsdf.inputs["Emission Strength"].default_value = 0.42
        elif subtag == "osmanthusBlossom":
            if hasattr(mat.cycles, "emission_sampling"):
                mat.cycles.emission_sampling = "NONE"
            bsdf.inputs["Roughness"].default_value = 0.50
            bsdf.inputs["Emission Strength"].default_value = 1.6
            if preserved_img is not None:
                tex = nodes.new("ShaderNodeTexImage")
                tex.image = preserved_img
                tex.location = (-360, 120)
                links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
                links.new(tex.outputs["Color"], bsdf.inputs["Emission Color"])
                links.new(tex.outputs["Alpha"], bsdf.inputs["Alpha"])
        elif info.get("zone") == "deities":
            if hasattr(mat.cycles, "emission_sampling"):
                mat.cycles.emission_sampling = "NONE"
            bsdf.inputs["Metallic"].default_value = float(info.get("metalness", 0.5))
            bsdf.inputs["Roughness"].default_value = float(info.get("roughness", 0.25))
            bsdf.inputs["Emission Strength"].default_value = 2.2
        elif is_warm:
            if subtag == "cityShoji":
                # Cozy candlelit warm oiled-paper shopfront interior behind partially open wooden shutters
                if hasattr(mat.cycles, "emission_sampling"):
                    mat.cycles.emission_sampling = "NONE"
                shoji_rgba = hex_to_linear_rgba("#ff983a", 1.0)
                bsdf.inputs["Base Color"].default_value = hex_to_linear_rgba("#52321a", 1.0)
                bsdf.inputs["Emission Color"].default_value = shoji_rgba
                bsdf.inputs["Roughness"].default_value = 0.65
                bsdf.inputs["Emission Strength"].default_value = 3.2
                if handles is not None:
                    handles["city_windows"].append((bsdf, 3.2))
            else:
                # City / bearer warm amber paper lantern — warm pool illuminating valley mist & wet puddles!
                amber_rgba = hex_to_linear_rgba("#ff9234", 1.0)
                bsdf.inputs["Base Color"].default_value = amber_rgba
                bsdf.inputs["Emission Color"].default_value = amber_rgba
                warm_strength = 14.0 if subtag == "bearerLantern" else 18.0
                bsdf.inputs["Roughness"].default_value = 0.42
                bsdf.inputs["Emission Strength"].default_value = warm_strength
                if handles is not None:
                    handles["warm_lanterns"].append((bsdf, warm_strength, subtag))
        else:
            # Plaza cold moon-fire lanterns — crisp iconic twin glowing rows (no blown-out bars)
            bsdf.inputs["Roughness"].default_value = 0.25
            bsdf.inputs["Emission Strength"].default_value = 13.5

        links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
        return

    # ------------------------------------------------------------------
    # 1b. CRYSTAL / GLASS (Hourglass bulbs) & FROZEN ICE CASCADE
    # ------------------------------------------------------------------
    if subtag == "glass":
        bsdf = nodes.new("ShaderNodeBsdfPrincipled")
        bsdf.location = (180, 0)
        bsdf.inputs["Base Color"].default_value = (0.82, 0.90, 1.0, 1.0)
        bsdf.inputs["Roughness"].default_value = 0.06
        bsdf.inputs["IOR"].default_value = 1.48
        bsdf.inputs["Transmission Weight"].default_value = 0.92
        bsdf.inputs["Alpha"].default_value = 0.45
        links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
        return

    if subtag == "iceCascade":
        bsdf = nodes.new("ShaderNodeBsdfPrincipled")
        bsdf.location = (180, 0)
        bsdf.inputs["Base Color"].default_value = hex_to_linear_rgba("#92aec8", 1.0)
        bsdf.inputs["Roughness"].default_value = 0.16
        bsdf.inputs["Coat Weight"].default_value = 0.70
        bsdf.inputs["Coat Roughness"].default_value = 0.08
        bsdf.inputs["Subsurface Weight"].default_value = 0.28
        bsdf.inputs["Subsurface Scale"].default_value = 0.25
        bsdf.inputs["Subsurface Radius"].default_value = (0.65, 0.85, 1.0)
        ice_noise = nodes.new("ShaderNodeTexNoise")
        ice_noise.inputs["Scale"].default_value = 0.18
        ice_noise.inputs["Detail"].default_value = 6.0
        ice_noise.location = (-480, -180)
        links.new(geom.outputs["Position"], ice_noise.inputs["Vector"])
        bump = nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = 0.28
        bump.inputs["Distance"].default_value = 0.20
        bump.location = (-120, -180)
        links.new(ice_noise.outputs["Fac"], bump.inputs["Height"])
        links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
        links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
        return

    # ------------------------------------------------------------------
    # 2. WATER (Mirror-still reflecting pool 月池 / city canals)
    # ------------------------------------------------------------------
    if subtag == "water":
        bsdf = nodes.new("ShaderNodeBsdfPrincipled")
        bsdf.location = (180, 0)
        bsdf.inputs["Base Color"].default_value = (0.004, 0.009, 0.018, 1.0)
        bsdf.inputs["Roughness"].default_value = 0.018
        bsdf.inputs["IOR"].default_value = 1.333
        bsdf.inputs["Specular IOR Level"].default_value = 0.65
        bsdf.inputs["Coat Weight"].default_value = 0.4
        bsdf.inputs["Coat Roughness"].default_value = 0.01

        noise = nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = 0.85
        noise.inputs["Detail"].default_value = 4.0
        noise.inputs["Roughness"].default_value = 0.45
        noise.location = (-520, -240)
        links.new(geom.outputs["Position"], noise.inputs["Vector"])

        bump = nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = 0.025
        bump.inputs["Distance"].default_value = 0.04
        bump.location = (-160, -240)
        links.new(noise.outputs["Fac"], bump.inputs["Height"])
        links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
        links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
        return

    # ------------------------------------------------------------------
    # 3. MARBLE (Palace 须弥座 triple podium, balustrades, dragon ramp — SSS!)
    # ------------------------------------------------------------------
    if tag == "marble":
        bsdf = nodes.new("ShaderNodeBsdfPrincipled")
        bsdf.location = (200, 0)
        is_clean_hanbaiyu = subtag == "cleanHanbaiyu"
        base_rgba = hex_to_linear_rgba(
            "#eaeef5" if is_clean_hanbaiyu else (orig_hex or palette.get("jadeWhite", "#e6ebf0")),
            1.0,
        )
        if subtag == "throne":
            # Moon God dark jade-stone throne keeps its darker hue
            base_rgba = hex_to_linear_rgba(orig_hex or "#3b4458", 1.0)

        col_out, _ = add_base_color_chain(
            nt,
            base_rgba,
            None if is_clean_hanbaiyu else preserved_img,
            use_vcol,
            ao_strength=0.0 if preserved_ao_img is not None else 0.22,
            ao_dist=1.8,
        )
        if preserved_ao_img is not None:
            col_out = apply_baked_ao(nt, col_out, preserved_ao_img, strength=0.42 if is_clean_hanbaiyu else 0.48)

        # Delicate cold silver-grey marble veining
        wave = nodes.new("ShaderNodeTexWave")
        wave.wave_type = "BANDS"
        wave.bands_direction = "DIAGONAL"
        wave.inputs["Scale"].default_value = 0.16
        wave.inputs["Distortion"].default_value = 7.5
        wave.inputs["Detail"].default_value = 5.0
        wave.inputs["Detail Roughness"].default_value = 0.6
        wave.location = (-780, -80)
        links.new(geom.outputs["Position"], wave.inputs["Vector"])

        vein_ramp = nodes.new("ShaderNodeValToRGB")
        vein_ramp.color_ramp.elements[0].position = 0.42
        vein_ramp.color_ramp.elements[0].color = (0.80, 0.84, 0.90, 1.0)
        vein_ramp.color_ramp.elements[1].position = 0.78
        vein_ramp.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
        vein_ramp.location = (-520, -80)
        links.new(wave.outputs["Fac"], vein_ramp.inputs["Fac"])

        mix_vein = nodes.new("ShaderNodeMix")
        mix_vein.data_type = "RGBA"
        mix_vein.blend_type = "MULTIPLY"
        mix_vein.inputs["Factor"].default_value = 0.34
        mix_vein.location = (-120, 260)
        links.new(col_out, mix_vein.inputs["A"])
        links.new(vein_ramp.outputs["Color"], mix_vein.inputs["B"])

        # Roughness variation (polished carved white marble catches silver sheen)
        r_map = nodes.new("ShaderNodeMapRange")
        r_map.inputs["From Min"].default_value = 0.0
        r_map.inputs["From Max"].default_value = 1.0
        r_map.inputs["To Min"].default_value = 0.24
        r_map.inputs["To Max"].default_value = 0.46
        r_map.location = (-220, -140)
        links.new(wave.outputs["Fac"], r_map.inputs["Value"])

        bump = nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = 0.04 if preserved_norm_img is not None else 0.07
        bump.inputs["Distance"].default_value = 0.04
        bump.location = (-120, -320)
        links.new(wave.outputs["Fac"], bump.inputs["Height"])

        links.new(mix_vein.outputs["Result"], bsdf.inputs["Base Color"])
        links.new(r_map.outputs["Result"], bsdf.inputs["Roughness"])
        wire_normal_chain(nt, preserved_norm_img, 0.95, bump, bsdf)

        # Real Cycles Subsurface Scattering (cool moonlight penetrates jade-marble edges)
        bsdf.inputs["Subsurface Weight"].default_value = 0.20 if subtag != "throne" else 0.08
        bsdf.inputs["Subsurface Scale"].default_value = 0.08
        bsdf.inputs["Subsurface Radius"].default_value = (0.72, 0.86, 1.0)
        bsdf.inputs["Coat Weight"].default_value = 0.20
        bsdf.inputs["Coat Roughness"].default_value = 0.16
        links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
        return

    # ------------------------------------------------------------------
    # 4. ROOF (Palace blue-black glazed tiles vs City dark slate/timber)
    # ------------------------------------------------------------------
    if tag == "roof":
        bsdf = nodes.new("ShaderNodeBsdfPrincipled")
        bsdf.location = (200, 0)
        is_palace_roof = subtag == "palaceRoof" or info.get("zone") == "palace"
        is_foliage = subtag == "foliage"

        default_hex = palette.get("roofTile", "#161c28") if is_palace_roof else "#131720"
        # Palace roof tiles may carry a white multiplier for their CanvasTexture — tint down to blue-black glazed tile!
        effective_hex = default_hex if (is_palace_roof and (not orig_hex or orig_hex.lower() in ("#ffffff", "#f0f0f0"))) else (orig_hex or default_hex)
        base_rgba = hex_to_linear_rgba(effective_hex, 1.0)
        col_out, tex_node = add_base_color_chain(nt, base_rgba, preserved_img, use_vcol)

        noise = nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = 0.18 if is_palace_roof else 0.28
        noise.inputs["Detail"].default_value = 6.0
        noise.inputs["Roughness"].default_value = 0.62
        noise.location = (-780, -140)
        links.new(geom.outputs["Position"], noise.inputs["Vector"])

        if is_palace_roof:
            # Corrugated cylindrical glazed tile flutes catching silver lunar specular!
            wave = nodes.new("ShaderNodeTexWave")
            wave.wave_type = "BANDS"
            wave.bands_direction = "X"
            wave.inputs["Scale"].default_value = 1.6
            wave.inputs["Distortion"].default_value = 0.35
            wave.inputs["Detail"].default_value = 2.0
            wave.location = (-780, -340)
            links.new(geom.outputs["Position"], wave.inputs["Vector"])

            # Broad, restrained glazed ceramic response (plazaTele V6):
            # preserve individual tile ribs without a continuous white stripe,
            # and calm the low side-corridor eave strip strictly on plazaTele.
            r_map = nodes.new("ShaderNodeMapRange")
            r_map.clamp = True
            r_map.inputs["From Min"].default_value = 0.0
            r_map.inputs["From Max"].default_value = 1.0
            r_map.inputs["To Min"].default_value = 0.15
            r_map.inputs["To Max"].default_value = 0.34
            r_map.location = (-240, -120)
            links.new(noise.outputs["Fac"], r_map.inputs["Value"])

            # Side-corridor lower eave mask (|X| > 78 m and Z_bl < 258 m) — active only on plazaTele
            sep_roof = nodes.new("ShaderNodeSeparateXYZ")
            sep_roof.location = (-780, -560)
            links.new(geom.outputs["Position"], sep_roof.inputs["Vector"])

            abs_rx = nodes.new("ShaderNodeMath")
            abs_rx.operation = "ABSOLUTE"
            abs_rx.location = (-580, -520)
            links.new(sep_roof.outputs["X"], abs_rx.inputs[0])

            rx_mask = nodes.new("ShaderNodeMapRange")
            rx_mask.clamp = True
            rx_mask.interpolation_type = "SMOOTHSTEP"
            rx_mask.inputs["From Min"].default_value = 72.0
            rx_mask.inputs["From Max"].default_value = 92.0
            rx_mask.inputs["To Min"].default_value = 0.0
            rx_mask.inputs["To Max"].default_value = 1.0
            rx_mask.location = (-400, -520)
            links.new(abs_rx.outputs["Value"], rx_mask.inputs["Value"])

            rz_mask = nodes.new("ShaderNodeMapRange")
            rz_mask.clamp = True
            rz_mask.interpolation_type = "SMOOTHSTEP"
            rz_mask.inputs["From Min"].default_value = 256.0
            rz_mask.inputs["From Max"].default_value = 264.0
            rz_mask.inputs["To Min"].default_value = 1.0
            rz_mask.inputs["To Max"].default_value = 0.0
            rz_mask.location = (-400, -700)
            links.new(sep_roof.outputs["Z"], rz_mask.inputs["Value"])

            corr_geo = nodes.new("ShaderNodeMath")
            corr_geo.operation = "MULTIPLY"
            corr_geo.location = (-200, -600)
            links.new(rx_mask.outputs["Result"], corr_geo.inputs[0])
            links.new(rz_mask.outputs["Result"], corr_geo.inputs[1])

            corr_enable = nodes.new("ShaderNodeValue")
            corr_enable.outputs[0].default_value = 0.0
            corr_enable.location = (-200, -760)

            corr_mask = nodes.new("ShaderNodeMath")
            corr_mask.operation = "MULTIPLY"
            corr_mask.location = (-20, -640)
            links.new(corr_geo.outputs["Value"], corr_mask.inputs[0])
            links.new(corr_enable.outputs[0], corr_mask.inputs[1])

            # Calm roughness on low side-corridor eaves up to 0.72 when corr_enable=1
            r_corr_delta = nodes.new("ShaderNodeMath")
            r_corr_delta.operation = "SUBTRACT"
            r_corr_delta.inputs[0].default_value = 0.72
            r_corr_delta.location = (-20, -480)
            links.new(r_map.outputs["Result"], r_corr_delta.inputs[1])

            r_final = nodes.new("ShaderNodeMath")
            r_final.operation = "MULTIPLY_ADD"
            r_final.location = (100, -480)
            links.new(corr_mask.outputs["Value"], r_final.inputs[0])
            links.new(r_corr_delta.outputs["Value"], r_final.inputs[1])
            links.new(r_map.outputs["Result"], r_final.inputs[2])

            coat_base_val = nodes.new("ShaderNodeValue")
            coat_base_val.outputs[0].default_value = 0.52
            coat_base_val.location = (-20, -860)

            coat_corr_inv = nodes.new("ShaderNodeMath")
            coat_corr_inv.operation = "SUBTRACT"
            coat_corr_inv.inputs[0].default_value = 1.0
            coat_corr_inv.location = (100, -760)
            links.new(corr_mask.outputs["Value"], coat_corr_inv.inputs[1])

            coat_final = nodes.new("ShaderNodeMath")
            coat_final.operation = "MULTIPLY"
            coat_final.location = (100, -860)
            links.new(coat_base_val.outputs[0], coat_final.inputs[0])
            links.new(coat_corr_inv.outputs["Value"], coat_final.inputs[1])

            bump = nodes.new("ShaderNodeBump")
            bump.inputs["Strength"].default_value = 0.12 if preserved_norm_img is not None else 0.28
            bump.inputs["Distance"].default_value = 0.08
            bump.location = (-120, -320)
            links.new(wave.outputs["Fac"], bump.inputs["Height"])

            bsdf.inputs["Specular IOR Level"].default_value = 0.62
            bsdf.inputs["Coat Roughness"].default_value = 0.14
            links.new(coat_final.outputs["Value"], bsdf.inputs["Coat Weight"])
            links.new(r_final.outputs["Value"], bsdf.inputs["Roughness"])
            wire_normal_chain(nt, preserved_norm_img, 0.90, bump, bsdf)

            if handles is not None:
                handles["palace_roofs"].append(
                    (bsdf, r_map, bump, preserved_norm_img is not None, coat_base_val, corr_enable)
                )
        elif is_foliage:
            bsdf.inputs["Roughness"].default_value = 0.72
            bsdf.inputs["Subsurface Weight"].default_value = 0.08
            bsdf.inputs["Subsurface Scale"].default_value = 0.04
            if preserved_norm_img is not None:
                wire_normal_chain(nt, preserved_norm_img, 0.75, None, bsdf)
            if tex_node is not None and (is_transparent or float(info.get("alphaTest", 0.0)) > 0.0):
                links.new(tex_node.outputs["Alpha"], bsdf.inputs["Alpha"])
        else:
            # City dark slate roofs & weathered timber
            r_map = nodes.new("ShaderNodeMapRange")
            r_map.inputs["To Min"].default_value = 0.46
            r_map.inputs["To Max"].default_value = 0.82
            r_map.location = (-240, -120)
            links.new(noise.outputs["Fac"], r_map.inputs["Value"])

            bump = nodes.new("ShaderNodeBump")
            bump.inputs["Strength"].default_value = 0.10 if preserved_norm_img is not None else 0.22
            bump.inputs["Distance"].default_value = 0.10
            bump.location = (-120, -320)
            links.new(noise.outputs["Fac"], bump.inputs["Height"])

            bsdf.inputs["Coat Weight"].default_value = 0.12
            bsdf.inputs["Coat Roughness"].default_value = 0.38
            links.new(r_map.outputs["Result"], bsdf.inputs["Roughness"])
            wire_normal_chain(nt, preserved_norm_img, 0.85, bump, bsdf)

        if preserved_ao_img is not None and not is_foliage:
            col_out = apply_baked_ao(nt, col_out, preserved_ao_img, strength=0.55)
        if not is_palace_roof and not is_foliage and handles is not None:
            # Per-view darkening hook so shrouded 晦城 roofs stay broodingly dark when stairsMid lifts +1.15 EV
            city_hsv = nodes.new("ShaderNodeHueSaturation")
            city_hsv.inputs["Value"].default_value = 1.0
            city_hsv.location = (40, 260)
            links.new(col_out, city_hsv.inputs["Color"])
            col_out = city_hsv.outputs["Color"]
            handles["city_dark_nodes"].append(city_hsv)
        links.new(col_out, bsdf.inputs["Base Color"])
        links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
        return

    # ------------------------------------------------------------------
    # 5. LACQUER (Faded cinnabar palace columns/brackets & patinated bronze)
    # ------------------------------------------------------------------
    if tag == "lacquer":
        bsdf = nodes.new("ShaderNodeBsdfPrincipled")
        bsdf.location = (200, 0)
        if subtag == "bronze":
            # Luminous dark patinated Tang bronze + verdigris silver highlights (zero black blobs)
            is_bright_metal = orig_hex and orig_hex.lower() in ("#d4e6ee", "#e4eefb", "#ffffff")
            base_rgba = hex_to_linear_rgba("#4c5c56" if is_bright_metal else (orig_hex or "#3d4a44"), 1.0)
            col_out, _ = add_base_color_chain(nt, base_rgba, preserved_img, use_vcol)
            if preserved_ao_img is not None:
                col_out = apply_baked_ao(nt, col_out, preserved_ao_img, strength=0.60)
            links.new(col_out, bsdf.inputs["Base Color"])
            bsdf.inputs["Metallic"].default_value = 0.72
            bsdf.inputs["Roughness"].default_value = 0.36
            wire_normal_chain(nt, preserved_norm_img, 0.95, None, bsdf)
            links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
            return

        if subtag == "dougong":
            # Preserve @palace's muted mineral 青绿彩画 teal-malachite polychrome & antique-gold pinstripes
            base_rgba = hex_to_linear_rgba(orig_hex or "#385a60", 1.0)
            col_out, _ = add_base_color_chain(nt, base_rgba, preserved_img, use_vcol)
            # Whisper of cool courtyard bounce so intricate carved 斗拱 brackets read cleanly under deep eaves
            if hasattr(mat.cycles, "emission_sampling"):
                mat.cycles.emission_sampling = "NONE"
            links.new(col_out, bsdf.inputs["Emission Color"])
            bsdf.inputs["Emission Strength"].default_value = 0.09
        elif subtag == "dustyCinnabar":
            # Desaturate V2 baked crimson into cold moonlit weathered Tang dusty cinnabar (#5c3538, ZERO pink/red!)
            base_rgba = hex_to_linear_rgba("#5c3538", 1.0)
            col_out, _ = add_base_color_chain(nt, base_rgba, preserved_img, use_vcol)
            hsv = nodes.new("ShaderNodeHueSaturation")
            hsv.inputs["Saturation"].default_value = 0.42
            hsv.inputs["Value"].default_value = 0.85
            hsv.location = (-120, 300)
            links.new(col_out, hsv.inputs["Color"])
            col_out = hsv.outputs["Color"]
        else:
            # Faded dusty Tang cinnabar columns & beams under cold moonlight (muted, never neon red)
            base_rgba = hex_to_linear_rgba("#4c282a", 1.0)
            col_out, _ = add_base_color_chain(nt, base_rgba, preserved_img, use_vcol)

        if preserved_ao_img is not None:
            col_out = apply_baked_ao(nt, col_out, preserved_ao_img, strength=0.62)

        noise = nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = 0.6
        noise.inputs["Detail"].default_value = 7.0
        noise.inputs["Roughness"].default_value = 0.65
        noise.location = (-740, -160)
        links.new(geom.outputs["Position"], noise.inputs["Vector"])

        r_map = nodes.new("ShaderNodeMapRange")
        r_map.inputs["To Min"].default_value = 0.34 if subtag == "dustyCinnabar" else 0.28
        r_map.inputs["To Max"].default_value = 0.62 if subtag == "dustyCinnabar" else 0.54
        r_map.location = (-220, -140)
        links.new(noise.outputs["Fac"], r_map.inputs["Value"])

        bump = nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = 0.06 if preserved_norm_img is not None else 0.14
        bump.inputs["Distance"].default_value = 0.04
        bump.location = (-120, -320)
        links.new(noise.outputs["Fac"], bump.inputs["Height"])

        links.new(col_out, bsdf.inputs["Base Color"])
        links.new(r_map.outputs["Result"], bsdf.inputs["Roughness"])
        wire_normal_chain(nt, preserved_norm_img, 0.95, bump, bsdf)
        bsdf.inputs["Coat Weight"].default_value = 0.24 if subtag == "dustyCinnabar" else 0.34
        bsdf.inputs["Coat Roughness"].default_value = 0.24
        links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
        return

    # ------------------------------------------------------------------
    # 6. CLOAK (Deity luminous silk robes vs dark hooded pilgrim/bearer cloaks)
    # ------------------------------------------------------------------
    if tag == "cloak":
        bsdf = nodes.new("ShaderNodeBsdfPrincipled")
        bsdf.location = (200, 0)
        is_deity = subtag == "deityRobe" or info.get("zone") == "deities"
        is_palace_curtain = subtag == "palaceCurtain"
        mat_name_lc = (mat.name or "").lower()
        is_awning = "awning" in mat_name_lc or (bool(orig_hex) and orig_hex.lower() == "#242a3a")
        # Painted hanging shop banners carry an authored texture (preserved_img) and white base;
        # keep them out of the dark untextured overhead canopy cloth classification!
        is_shop_banner = (
            not is_deity
            and not is_palace_curtain
            and info.get("zone") == "city"
            and preserved_img is not None
        )
        # Actual city overhead canopies & awnings (zone=='city', no painted banner texture; never touches bearers!)
        is_canopy = (
            not is_deity
            and not is_palace_curtain
            and not is_shop_banner
            and (
                subtag in ("cityCanopy", "city")
                or is_awning
                or any(tok in mat_name_lc for tok in ("canopy", "awning", "tarpaulin", "tarp"))
            )
            and info.get("zone") != "bearers"
        )
        if is_deity or is_palace_curtain or is_shop_banner:
            base_rgba = hex_to_linear_rgba(orig_hex or "#e4eefb", 1.0)
        elif is_canopy:
            # Deep dark lacquered awnings & soot-charcoal canopies (street view lifts via linear gain!)
            base_rgba = hex_to_linear_rgba("#080a0f" if is_awning else "#090c12", 1.0)
        else:
            base_rgba = hex_to_linear_rgba("#141820", 1.0)
        col_out, _ = add_base_color_chain(
            nt,
            base_rgba,
            preserved_img if not is_canopy else None,
            use_vcol and (not is_canopy),
        )

        weave = nodes.new("ShaderNodeTexNoise")
        weave.inputs["Scale"].default_value = 18.0
        weave.inputs["Detail"].default_value = 5.0
        weave.location = (-720, -180)
        links.new(geom.outputs["Position"], weave.inputs["Vector"])

        bump = nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = 0.05 if preserved_norm_img is not None else (0.08 if is_deity else 0.16)
        bump.inputs["Distance"].default_value = 0.02
        bump.location = (-140, -240)
        links.new(weave.outputs["Fac"], bump.inputs["Height"])

        if preserved_ao_img is not None and not is_canopy:
            col_out = apply_baked_ao(nt, col_out, preserved_ao_img, strength=0.45)
        city_hsv = None
        canopy_b = None
        if is_canopy and handles is not None:
            city_hsv = nodes.new("ShaderNodeHueSaturation")
            city_hsv.inputs["Value"].default_value = 1.0
            city_hsv.location = (40, 260)
            links.new(col_out, city_hsv.inputs["Color"])
            handles["city_dark_nodes"].append(city_hsv)

            # Linear RGB gain node (unclamped) so street view restores dark oiled-cloth reflectance
            # without relying on HueSaturation Value socket limits, while keeping 1.0 on distant views!
            canopy_gain = nodes.new("ShaderNodeMix")
            canopy_gain.data_type = "RGBA"
            canopy_gain.blend_type = "MULTIPLY"
            canopy_gain.clamp_result = False
            canopy_gain.inputs[0].default_value = 1.0
            canopy_gain.location = (140, 320)

            canopy_a = next(s for s in canopy_gain.inputs if s.name == "A" and s.type == "RGBA")
            canopy_b = next(s for s in canopy_gain.inputs if s.name == "B" and s.type == "RGBA")
            canopy_res = next(s for s in canopy_gain.outputs if s.name == "Result" and s.type == "RGBA")

            links.new(city_hsv.outputs["Color"], canopy_a)
            canopy_b.default_value = (1.0, 1.0, 1.0, 1.0)
            col_out = canopy_res
        links.new(col_out, bsdf.inputs["Base Color"])
        # For baked-PBR hero deities (MoonGoddessV5 / MoonGodV2), use their crisp authored OpenGL normal map
        # cleanly without adding procedural fabric weave noise over delicate porcelain facial sculpture!
        use_weave_bump = None if (is_deity and preserved_norm_img is not None) else bump
        wire_normal_chain(nt, preserved_norm_img if not is_canopy else None, 1.0 if (is_deity and preserved_norm_img is not None) else 0.90, use_weave_bump, bsdf)

        if is_deity:
            if preserved_img is not None:
                # Full authored PBR atlas (e.g. MoonGoddessV5 1024px BaseColor + Normal + ORM + Emissive):
                # NEVER flood the whole atlas with white self-emission (which washed out ink-black hair & face!).
                if preserved_rough_img is not None:
                    orm_tex = make_noncolor_tex_node(nt, preserved_rough_img, location=(-640, -180))
                    orm_sep = nodes.new("ShaderNodeSeparateColor")
                    orm_sep.location = (-400, -180)
                    links.new(orm_tex.outputs["Color"], orm_sep.inputs["Color"])
                    links.new(orm_sep.outputs["Green"], bsdf.inputs["Roughness"])
                    links.new(orm_sep.outputs["Blue"], bsdf.inputs["Metallic"])
                else:
                    bsdf.inputs["Roughness"].default_value = float(info.get("roughness", 0.42))
                bsdf.inputs["Sheen Weight"].default_value = 0.16
                bsdf.inputs["Sheen Roughness"].default_value = 0.42
                bsdf.inputs["Subsurface Weight"].default_value = 0.06
                bsdf.inputs["Subsurface Scale"].default_value = 0.012
                bsdf.inputs["Subsurface Radius"].default_value = (0.88, 0.78, 0.72)
                if preserved_em_img is not None:
                    em_tex = nodes.new("ShaderNodeTexImage")
                    em_tex.image = preserved_em_img
                    em_tex.location = (-460, -480)
                    links.new(em_tex.outputs["Color"], bsdf.inputs["Emission Color"])
                    bsdf.inputs["Emission Strength"].default_value = 1.65
            else:
                # Untextured procedural deity accents (ribbons, crown accents, hairpins)
                base_lum = 0.2126 * base_rgba[0] + 0.7152 * base_rgba[1] + 0.0722 * base_rgba[2]
                is_dark_hair = base_lum < 0.04
                bsdf.inputs["Roughness"].default_value = 0.28 if is_dark_hair else float(info.get("roughness", 0.42))
                bsdf.inputs["Sheen Weight"].default_value = 0.12 if is_dark_hair else 0.32
                bsdf.inputs["Sheen Roughness"].default_value = 0.38
                bsdf.inputs["Subsurface Weight"].default_value = 0.0 if is_dark_hair else 0.10
                bsdf.inputs["Subsurface Scale"].default_value = 0.03
                if not is_dark_hair:
                    lw = nodes.new("ShaderNodeLayerWeight")
                    lw.inputs["Blend"].default_value = 0.30
                    lw.location = (-340, -340)
                    rim_mul = nodes.new("ShaderNodeMath")
                    rim_mul.operation = "MULTIPLY"
                    rim_mul.inputs[1].default_value = 0.28
                    rim_mul.location = (-120, -340)
                    links.new(lw.outputs["Facing"], rim_mul.inputs[0])
                    bsdf.inputs["Emission Color"].default_value = hex_to_linear_rgba("#dce8ff", 1.0)
                    links.new(rim_mul.outputs["Value"], bsdf.inputs["Emission Strength"])
        elif is_palace_curtain:
            bsdf.inputs["Roughness"].default_value = 0.55
            bsdf.inputs["Sheen Weight"].default_value = 0.45
            bsdf.inputs["Alpha"].default_value = max(0.28, min(0.75, opacity))
        elif is_shop_banner:
            # Weathered painted linen shop banners (preserves crimson/gold calligraphy & catches warm lantern light)
            bsdf.inputs["Roughness"].default_value = 0.72
            bsdf.inputs["Specular IOR Level"].default_value = 0.22
            bsdf.inputs["Sheen Weight"].default_value = 0.14
            bsdf.inputs["Sheen Roughness"].default_value = 0.65
        elif is_canopy:
            # Preserve dark distant-view baseline; apply_view_lighting_grade activates oiled-cloth on street!
            base_rough = 0.38 if is_awning else 0.88
            base_spec = 0.28 if is_awning else 0.12
            base_coat = 0.22 if is_awning else 0.0
            base_coat_rough = 0.28
            base_sheen = 0.0

            bsdf.inputs["Roughness"].default_value = base_rough
            bsdf.inputs["Specular IOR Level"].default_value = base_spec
            bsdf.inputs["Coat Weight"].default_value = base_coat
            bsdf.inputs["Coat Roughness"].default_value = base_coat_rough
            bsdf.inputs["Sheen Weight"].default_value = base_sheen
            bsdf.inputs["Sheen Roughness"].default_value = 0.68
            bsdf.inputs["Sheen Tint"].default_value = (0.20, 0.23, 0.30, 1.0)

            if handles is not None and city_hsv is not None and canopy_b is not None:
                handles["street_canopies"].append({
                    "bsdf": bsdf,
                    "hsv": city_hsv,
                    "gain_socket": canopy_b,
                    "awning": is_awning,
                    "rough": base_rough,
                    "spec": base_spec,
                    "coat": base_coat,
                    "coat_rough": base_coat_rough,
                    "sheen": base_sheen,
                })
        else:
            bsdf.inputs["Roughness"].default_value = 0.88
            bsdf.inputs["Specular IOR Level"].default_value = 0.15
            bsdf.inputs["Sheen Weight"].default_value = 0.08
            bsdf.inputs["Sheen Tint"].default_value = (0.08, 0.10, 0.14, 1.0)
            bsdf.inputs["Sheen Roughness"].default_value = 0.72

        links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
        return

    # ------------------------------------------------------------------
    # 7. STONE (Weathered granite stair, petrified statues, plaza flags, basalt cliffs)
    # ------------------------------------------------------------------
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (240, 0)

    is_terrain = subtag == "terrain"
    is_petrified = subtag == "petrified"
    is_guardian = subtag == "guardian"
    is_plaza = subtag == "plaza"
    is_wet_street = subtag in ("street", "wetStreet", "cobbleStreet")
    is_plaza_lantern_body = subtag == "plazaLanternBody"
    is_city_wall = (subtag == "cityWall" or info.get("zone") == "city") and not is_wet_street

    if is_terrain:
        # Dark volcanic obsidian-slate basalt cliffs & mountain ranges (catches raking moonlight
        # without ever turning snowy pale!)
        base_rgba = hex_to_linear_rgba("#0f131c", 1.0)
    elif is_wet_street:
        # Patch B1 + waveG2 P1: linear RGB × 0.78 on dry/walkway cobbles so lower-right sidewalk
        # blends naturally into dark weathered stone while keeping standing-water mirror puddles crisp
        raw_rgba = hex_to_linear_rgba("#767e8c" if preserved_img is not None else "#323742", 1.0)
        base_rgba = (raw_rgba[0] * 0.78, raw_rgba[1] * 0.78, raw_rgba[2] * 0.78, 1.0)
    elif is_city_wall:
        # Dark shadowy timber/plaster city walls under valley mist
        base_rgba = hex_to_linear_rgba("#181b22", 1.0)
    elif is_petrified:
        # Pale calcified rough weathered granite statues (Pompeii-cast readability under raking moonlight!)
        base_rgba = hex_to_linear_rgba("#c0c6cf", 1.0)
    elif is_guardian:
        # Chiselled Tang carved granite guardian lions (crisp relief + warm-neutral silver patina)
        base_rgba = hex_to_linear_rgba("#a2a8b2", 1.0)
    elif is_plaza_lantern_body:
        # Preserve V2 baked carved granite + pierced patinated bronze lantern BaseColor cleanly
        base_rgba = hex_to_linear_rgba("#dce3ec", 1.0)
    else:
        default_stone = palette.get("stone", "#8a8d93")
        # When JS stripped Voronoi albedo leaving white #ffffff multiplier, restore weathered Tang granite
        eff_stone_hex = "#8e949e" if (preserved_img is None and (not orig_hex or orig_hex.lower() == "#ffffff")) else (orig_hex or default_stone)
        base_rgba = hex_to_linear_rgba(eff_stone_hex, 1.0)

    # Combine Cycles local AO cleanly with baked AO on newly sculpted petrified climbers
    petrified_cycles_ao = 0.36 if preserved_ao_img is not None else 0.62
    col_out, _ = add_base_color_chain(
        nt,
        base_rgba,
        preserved_img if not is_terrain else None,
        use_vcol,
        ao_strength=petrified_cycles_ao if is_petrified else (0.28 if is_guardian and preserved_ao_img is None else 0.0),
        ao_dist=0.65 if is_petrified else 1.0,
        ao_only_local=True,
    )
    if preserved_ao_img is not None and not is_terrain:
        ao_wt = 0.60 if (is_guardian or is_plaza_lantern_body) else (0.54 if is_petrified else 0.50)
        col_out = apply_baked_ao(nt, col_out, preserved_ao_img, strength=ao_wt)

    # Macro weathering noise + micro granite / basalt grain
    macro_noise = nodes.new("ShaderNodeTexNoise")
    macro_noise.inputs["Scale"].default_value = 0.03 if is_terrain else (0.35 if is_petrified else 0.08)
    macro_noise.inputs["Detail"].default_value = 8.0
    macro_noise.inputs["Roughness"].default_value = 0.65
    macro_noise.location = (-860, -80)
    links.new(geom.outputs["Position"], macro_noise.inputs["Vector"])

    vor = nodes.new("ShaderNodeTexVoronoi")
    vor.feature = "DISTANCE_TO_EDGE"
    vor_cell = None
    if is_wet_street:
        # Patch B2 refined: slightly warped 2D weathered Tang flagstones (~24 cm) + per-stone tonal variation
        warp_noise = nodes.new("ShaderNodeTexNoise")
        warp_noise.noise_dimensions = "2D"
        warp_noise.inputs["Scale"].default_value = 2.6
        warp_noise.inputs["Detail"].default_value = 3.0
        warp_noise.location = (-1260, -320)
        links.new(geom.outputs["Position"], warp_noise.inputs["Vector"])

        warp_mix = nodes.new("ShaderNodeMix")
        warp_mix.data_type = "VECTOR"
        warp_mix.factor_mode = "UNIFORM"
        warp_mix.inputs[0].default_value = 0.045
        warp_mix.location = (-1060, -320)
        w_a = next(s for s in warp_mix.inputs if s.name == "A" and s.type == "VECTOR")
        w_b = next(s for s in warp_mix.inputs if s.name == "B" and s.type == "VECTOR")
        w_r = next(s for s in warp_mix.outputs if s.name == "Result" and s.type == "VECTOR")
        links.new(geom.outputs["Position"], w_a)
        links.new(warp_noise.outputs["Color"], w_b)

        vor.voronoi_dimensions = "2D"
        vor.inputs["Scale"].default_value = 4.2
        vor.inputs["Randomness"].default_value = 0.62
        vor.location = (-860, -320)
        links.new(w_r, vor.inputs["Vector"])

        # Companion F1 Voronoi at same coords for organic per-stone luminance variation (0.76..1.16)
        vor_cell = nodes.new("ShaderNodeTexVoronoi")
        vor_cell.feature = "F1"
        vor_cell.voronoi_dimensions = "2D"
        vor_cell.inputs["Scale"].default_value = 4.2
        vor_cell.inputs["Randomness"].default_value = 0.62
        vor_cell.location = (-860, -520)
        links.new(w_r, vor_cell.inputs["Vector"])
    else:
        vor.inputs["Scale"].default_value = 0.08 if is_terrain else (2.4 if is_petrified else 0.45)
        vor.location = (-860, -320)
        links.new(geom.outputs["Position"], vor.inputs["Vector"])

    # Modulate albedo with weathered streaks & pale moonlit stone patches
    weather_ramp = nodes.new("ShaderNodeValToRGB")
    weather_ramp.color_ramp.elements[0].position = 0.25
    weather_ramp.color_ramp.elements[0].color = (0.42, 0.46, 0.55, 1.0) if is_terrain else (0.58, 0.62, 0.70, 1.0)
    weather_ramp.color_ramp.elements[1].position = 0.78
    weather_ramp.color_ramp.elements[1].color = (1.14, 1.20, 1.30, 1.0) if is_terrain else (1.10, 1.13, 1.20, 1.0)
    weather_ramp.location = (-560, -60)
    links.new(macro_noise.outputs["Fac"], weather_ramp.inputs["Fac"])

    mix_w = nodes.new("ShaderNodeMix")
    mix_w.data_type = "RGBA"
    mix_w.blend_type = "MULTIPLY"
    mix_w.inputs["Factor"].default_value = 0.52 if is_terrain else (0.24 if (is_petrified or is_guardian) and preserved_img is not None else 0.36)
    mix_w.location = (-120, 260)
    links.new(col_out, mix_w.inputs["A"])
    links.new(weather_ramp.outputs["Color"], mix_w.inputs["B"])

    final_stone_col = mix_w.outputs["Result"]
    if is_city_wall and handles is not None:
        city_hsv = nodes.new("ShaderNodeHueSaturation")
        city_hsv.inputs["Value"].default_value = 1.0
        city_hsv.location = (60, 260)
        links.new(final_stone_col, city_hsv.inputs["Color"])
        final_stone_col = city_hsv.outputs["Color"]
        handles["city_dark_nodes"].append(city_hsv)

    # Patch B3: Stone roughness & sharply separated standing-water basins on wet cobblestones
    r_map = nodes.new("ShaderNodeMapRange")
    puddle_mask_out = None
    street_joint_out = None
    street_grain_out = None
    street_rough_out = None
    if is_wet_street:
        # 1. Organic 2D puddle basins + restrained shoreline breakup
        basin = nodes.new("ShaderNodeTexNoise")
        basin.noise_dimensions = "2D"
        basin.inputs["Scale"].default_value = 0.31
        basin.inputs["Detail"].default_value = 3.0
        basin.inputs["Roughness"].default_value = 0.53
        basin.location = (-1480, 720)
        links.new(geom.outputs["Position"], basin.inputs["Vector"])

        shore = nodes.new("ShaderNodeTexNoise")
        shore.noise_dimensions = "2D"
        shore.inputs["Scale"].default_value = 1.65
        shore.inputs["Detail"].default_value = 3.0
        shore.inputs["Roughness"].default_value = 0.58
        shore.location = (-1480, 490)
        links.new(geom.outputs["Position"], shore.inputs["Vector"])

        basin_w = nodes.new("ShaderNodeMath")
        basin_w.operation = "MULTIPLY"
        basin_w.inputs[1].default_value = 0.86
        basin_w.location = (-1240, 720)
        links.new(basin.outputs["Fac"], basin_w.inputs[0])

        shore_w = nodes.new("ShaderNodeMath")
        shore_w.operation = "MULTIPLY"
        shore_w.inputs[1].default_value = 0.14
        shore_w.location = (-1240, 490)
        links.new(shore.outputs["Fac"], shore_w.inputs[0])

        basin_sum = nodes.new("ShaderNodeMath")
        basin_sum.operation = "ADD"
        basin_sum.location = (-1010, 650)
        links.new(basin_w.outputs["Value"], basin_sum.inputs[0])
        links.new(shore_w.outputs["Value"], basin_sum.inputs[1])

        # 2. Recessed stone joints (0 = joint, 1 = stone top)
        joint = nodes.new("ShaderNodeMapRange")
        joint.clamp = True
        joint.interpolation_type = "SMOOTHSTEP"
        joint.inputs["From Min"].default_value = 0.008
        joint.inputs["From Max"].default_value = 0.070
        joint.inputs["To Min"].default_value = 0.0
        joint.inputs["To Max"].default_value = 1.0
        joint.location = (-610, -380)
        links.new(vor.outputs["Distance"], joint.inputs["Value"])
        street_joint_out = joint.outputs["Result"]

        # 3. Sharp puddle mask (crevice-biased shoreline, crisp boundary)
        joint_bias = nodes.new("ShaderNodeMath")
        joint_bias.operation = "MULTIPLY"
        joint_bias.inputs[1].default_value = -0.009
        joint_bias.location = (-800, 460)
        links.new(street_joint_out, joint_bias.inputs[0])

        basin_biased = nodes.new("ShaderNodeMath")
        basin_biased.operation = "ADD"
        basin_biased.location = (-580, 650)
        links.new(basin_sum.outputs["Value"], basin_biased.inputs[0])
        links.new(joint_bias.outputs["Value"], basin_biased.inputs[1])

        puddle_ramp = nodes.new("ShaderNodeMapRange")
        puddle_ramp.clamp = True
        puddle_ramp.interpolation_type = "SMOOTHSTEP"
        puddle_ramp.inputs["From Min"].default_value = 0.537
        puddle_ramp.inputs["From Max"].default_value = 0.555
        puddle_ramp.inputs["To Min"].default_value = 0.0
        puddle_ramp.inputs["To Max"].default_value = 1.0
        puddle_ramp.location = (-350, 650)
        links.new(basin_biased.outputs["Value"], puddle_ramp.inputs["Value"])
        puddle_mask_out = puddle_ramp.outputs["Result"]

        # 4. Mineral grain & damp stone roughness variation (0.55..0.78 -> water 0.045)
        grain = nodes.new("ShaderNodeTexNoise")
        grain.inputs["Scale"].default_value = 42.0
        grain.inputs["Detail"].default_value = 3.0
        grain.inputs["Roughness"].default_value = 0.62
        grain.location = (-1040, -680)
        links.new(geom.outputs["Position"], grain.inputs["Vector"])
        street_grain_out = grain.outputs["Fac"]

        damp = nodes.new("ShaderNodeTexNoise")
        damp.noise_dimensions = "2D"
        damp.inputs["Scale"].default_value = 2.30
        damp.inputs["Detail"].default_value = 4.0
        damp.inputs["Roughness"].default_value = 0.60
        damp.location = (-1040, -910)
        links.new(geom.outputs["Position"], damp.inputs["Vector"])

        r_map.clamp = True
        r_map.inputs["From Min"].default_value = 0.25
        r_map.inputs["From Max"].default_value = 0.75
        r_map.inputs["To Min"].default_value = 0.55
        r_map.inputs["To Max"].default_value = 0.78
        r_map.location = (-780, -910)
        links.new(damp.outputs["Fac"], r_map.inputs["Value"])

        water_delta = nodes.new("ShaderNodeMath")
        water_delta.operation = "SUBTRACT"
        water_delta.inputs[0].default_value = 0.045
        water_delta.location = (-540, -900)
        links.new(r_map.outputs["Result"], water_delta.inputs[1])

        water_rough = nodes.new("ShaderNodeMath")
        water_rough.operation = "MULTIPLY_ADD"
        water_rough.location = (-300, -900)
        links.new(puddle_mask_out, water_rough.inputs[0])
        links.new(water_delta.outputs["Value"], water_rough.inputs[1])
        links.new(r_map.outputs["Result"], water_rough.inputs[2])
        street_rough_out = water_rough.outputs["Value"]

        # 5. Dark recessed joints (softened ×0.72 contrast per waveG2 P1) + submerged puddle darkening
        joint_albedo = nodes.new("ShaderNodeMapRange")
        joint_albedo.clamp = True
        joint_albedo.inputs["From Min"].default_value = 0.0
        joint_albedo.inputs["From Max"].default_value = 1.0
        joint_albedo.inputs["To Min"].default_value = 0.63
        joint_albedo.inputs["To Max"].default_value = 1.0
        joint_albedo.location = (-570, 240)
        links.new(street_joint_out, joint_albedo.inputs["Value"])

        def street_color_socket(sockets, name):
            return next(s for s in sockets if s.name == name and s.type == "RGBA")

        joint_mix = nodes.new("ShaderNodeMix")
        joint_mix.data_type = "RGBA"
        joint_mix.blend_type = "MULTIPLY"
        joint_mix.inputs[0].default_value = 1.0
        joint_mix.location = (-310, 230)
        links.new(final_stone_col, street_color_socket(joint_mix.inputs, "A"))
        links.new(joint_albedo.outputs["Result"], street_color_socket(joint_mix.inputs, "B"))
        joint_col = street_color_socket(joint_mix.outputs, "Result")

        if vor_cell is not None:
            cell_sep = nodes.new("ShaderNodeSeparateColor")
            cell_sep.location = (-610, -520)
            links.new(vor_cell.outputs["Color"], cell_sep.inputs["Color"])

            cell_val = nodes.new("ShaderNodeMapRange")
            cell_val.clamp = True
            cell_val.inputs["From Min"].default_value = 0.0
            cell_val.inputs["From Max"].default_value = 1.0
            cell_val.inputs["To Min"].default_value = 0.81
            cell_val.inputs["To Max"].default_value = 1.11
            cell_val.location = (-410, -520)
            links.new(cell_sep.outputs["Red"], cell_val.inputs["Value"])

            cell_mix = nodes.new("ShaderNodeMix")
            cell_mix.data_type = "RGBA"
            cell_mix.blend_type = "MULTIPLY"
            cell_mix.clamp_result = False
            cell_mix.inputs[0].default_value = 1.0
            cell_mix.location = (-160, 230)
            links.new(joint_col, street_color_socket(cell_mix.inputs, "A"))
            links.new(cell_val.outputs["Result"], street_color_socket(cell_mix.inputs, "B"))
            joint_col = street_color_socket(cell_mix.outputs, "Result")

        wet_dark = nodes.new("ShaderNodeMix")
        wet_dark.data_type = "RGBA"
        wet_dark.blend_type = "MULTIPLY"
        wet_dark.location = (-40, 340)
        street_color_socket(wet_dark.inputs, "B").default_value = (0.42, 0.47, 0.53, 1.0)
        links.new(puddle_mask_out, wet_dark.inputs[0])
        links.new(joint_col, street_color_socket(wet_dark.inputs, "A"))
        final_stone_col = street_color_socket(wet_dark.outputs, "Result")

        # 6. Single clean physical dielectric lobe (IOR 1.48 stone -> 1.333 water, Coat=0)
        water_ior = nodes.new("ShaderNodeMapRange")
        water_ior.clamp = True
        water_ior.inputs["From Min"].default_value = 0.0
        water_ior.inputs["From Max"].default_value = 1.0
        water_ior.inputs["To Min"].default_value = 1.48
        water_ior.inputs["To Max"].default_value = 1.333
        water_ior.location = (-60, -750)
        links.new(puddle_mask_out, water_ior.inputs["Value"])
        links.new(water_ior.outputs["Result"], bsdf.inputs["IOR"])
        bsdf.inputs["Specular IOR Level"].default_value = 0.50
        bsdf.inputs["Coat Weight"].default_value = 0.0
        bsdf.inputs["Metallic"].default_value = 0.0
    elif is_plaza:
        r_map.inputs["To Min"].default_value = 0.34
        r_map.inputs["To Max"].default_value = 0.76
        r_map.location = (-220, -100)
        links.new(macro_noise.outputs["Fac"], r_map.inputs["Value"])
    elif is_terrain:
        r_map.inputs["To Min"].default_value = 0.46
        r_map.inputs["To Max"].default_value = 0.88
        r_map.location = (-220, -100)
        links.new(macro_noise.outputs["Fac"], r_map.inputs["Value"])
    elif is_guardian:
        # Chiselled carved granite lions catch crisp raking highlights on spiral mane & brow planes
        r_map.inputs["To Min"].default_value = 0.50
        r_map.inputs["To Max"].default_value = 0.84
        r_map.location = (-220, -100)
        links.new(macro_noise.outputs["Fac"], r_map.inputs["Value"])
    elif is_petrified:
        # SSS-less rough weathered granite so sculpted anatomy & cloth folds carve crisply under raking moonlight
        r_map.inputs["To Min"].default_value = 0.68
        r_map.inputs["To Max"].default_value = 0.94
        r_map.location = (-220, -100)
        links.new(macro_noise.outputs["Fac"], r_map.inputs["Value"])
    else:
        r_map.inputs["To Min"].default_value = 0.55
        r_map.inputs["To Max"].default_value = 0.90
        r_map.location = (-220, -100)
        links.new(macro_noise.outputs["Fac"], r_map.inputs["Value"])

    # Patch B4: Shaped cobble-joint + weathering + mineral-grain bump vs standard stone bump
    comb_bump = nodes.new("ShaderNodeMath")
    comb_bump.operation = "MULTIPLY_ADD"
    comb_bump.location = (-440, -300)

    bump = nodes.new("ShaderNodeBump")
    bump.location = (-120, -300)

    if is_wet_street and street_joint_out is not None and street_grain_out is not None:
        stone_weather = nodes.new("ShaderNodeTexNoise")
        stone_weather.inputs["Scale"].default_value = 7.5
        stone_weather.inputs["Detail"].default_value = 3.0
        stone_weather.inputs["Roughness"].default_value = 0.58
        stone_weather.location = (-1300, -1160)
        links.new(geom.outputs["Position"], stone_weather.inputs["Vector"])

        grain_term = nodes.new("ShaderNodeMath")
        grain_term.operation = "MULTIPLY"
        grain_term.inputs[1].default_value = 0.06
        grain_term.location = (-1050, -1270)
        links.new(street_grain_out, grain_term.inputs[0])

        weather_term = nodes.new("ShaderNodeMath")
        weather_term.operation = "MULTIPLY_ADD"
        weather_term.inputs[1].default_value = 0.16
        weather_term.location = (-820, -1200)
        links.new(stone_weather.outputs["Fac"], weather_term.inputs[0])
        links.new(grain_term.outputs["Value"], weather_term.inputs[2])

        comb_bump.inputs[1].default_value = 0.78
        links.new(street_joint_out, comb_bump.inputs[0])
        links.new(weather_term.outputs["Value"], comb_bump.inputs[2])

        bump.inputs["Strength"].default_value = 0.46 if preserved_norm_img is not None else 0.60
        bump.inputs["Distance"].default_value = 0.016
    else:
        comb_bump.inputs[1].default_value = 0.7
        links.new(macro_noise.outputs["Fac"], comb_bump.inputs[0])
        links.new(vor.outputs["Distance"], comb_bump.inputs[2])
        if preserved_norm_img is not None:
            bump.inputs["Strength"].default_value = 0.26 if is_terrain else (0.07 if (is_plaza_lantern_body or is_petrified or is_guardian) else 0.12)
            bump.inputs["Distance"].default_value = 0.28 if is_terrain else 0.04
        else:
            bump.inputs["Strength"].default_value = 0.45 if is_terrain else (0.34 if is_petrified else 0.26)
            bump.inputs["Distance"].default_value = 0.40 if is_terrain else 0.08
    links.new(comb_bump.outputs["Value"], bump.inputs["Height"])

    links.new(final_stone_col, bsdf.inputs["Base Color"])
    if is_plaza_lantern_body and preserved_rough_img is not None:
        # Full V2 ORM split for hybrid stone+bronze plaza lanterns (G=Roughness, B=Metallic!)
        orm_tex = make_noncolor_tex_node(nt, preserved_rough_img, location=(-640, -160))
        orm_sep = nodes.new("ShaderNodeSeparateColor")
        orm_sep.location = (-400, -160)
        links.new(orm_tex.outputs["Color"], orm_sep.inputs["Color"])
        r_orm = nodes.new("ShaderNodeMapRange")
        r_orm.inputs["To Min"].default_value = 0.28
        r_orm.inputs["To Max"].default_value = 0.78
        r_orm.location = (-180, -120)
        links.new(orm_sep.outputs["Green"], r_orm.inputs["Value"])
        links.new(r_orm.outputs["Result"], bsdf.inputs["Roughness"])
        links.new(orm_sep.outputs["Blue"], bsdf.inputs["Metallic"])
    elif is_wet_street and street_rough_out is not None:
        links.new(street_rough_out, bsdf.inputs["Roughness"])
    else:
        links.new(r_map.outputs["Result"], bsdf.inputs["Roughness"])
    norm_str = 0.85 if is_wet_street else (1.15 if is_guardian else (1.12 if is_petrified else (0.95 if is_terrain else 1.0)))
    wire_normal_chain(nt, preserved_norm_img, norm_str, bump, bsdf)

    # Patch B5: Flatten ALL normals (imported normal map + procedural cobble bump) inside standing puddles!
    if is_wet_street and puddle_mask_out is not None:
        normal_input = bsdf.inputs["Normal"]
        if normal_input.is_linked:
            old_link = normal_input.links[0]
            stone_normal = old_link.from_socket
            links.remove(old_link)
        else:
            stone_normal = geom.outputs["Normal"]

        normal_mix = nodes.new("ShaderNodeMix")
        normal_mix.data_type = "VECTOR"
        normal_mix.factor_mode = "UNIFORM"
        normal_mix.location = (40, -430)

        def street_vector_socket(sockets, name):
            return next(s for s in sockets if s.name == name and s.type == "VECTOR")

        links.new(puddle_mask_out, normal_mix.inputs[0])
        links.new(stone_normal, street_vector_socket(normal_mix.inputs, "A"))
        street_vector_socket(normal_mix.inputs, "B").default_value = (0.0, 0.0, 1.0)
        links.new(street_vector_socket(normal_mix.outputs, "Result"), normal_input)
    elif is_petrified:
        # Subtle fine weathered granite mineral grain / micro-pitting for 4K 1:1 hero sculpture close-up
        micro_grain = nodes.new("ShaderNodeTexNoise")
        micro_grain.inputs["Scale"].default_value = 38.0
        micro_grain.inputs["Detail"].default_value = 6.0
        micro_grain.inputs["Roughness"].default_value = 0.68
        micro_grain.location = (-360, -520)
        links.new(geom.outputs["Position"], micro_grain.inputs["Vector"])

        micro_bump = nodes.new("ShaderNodeBump")
        micro_bump.inputs["Strength"].default_value = 0.12
        micro_bump.inputs["Distance"].default_value = 0.008
        micro_bump.location = (40, -460)
        links.new(micro_grain.outputs["Fac"], micro_bump.inputs["Height"])

        normal_input = bsdf.inputs["Normal"]
        if normal_input.is_linked:
            old_link = normal_input.links[0]
            prev_norm = old_link.from_socket
            links.remove(old_link)
            links.new(prev_norm, micro_bump.inputs["Normal"])
        links.new(micro_bump.outputs["Normal"], normal_input)

    bsdf.inputs["Subsurface Weight"].default_value = 0.0
    if is_plaza:
        bsdf.inputs["Specular IOR Level"].default_value = 0.55
    elif is_guardian:
        bsdf.inputs["Specular IOR Level"].default_value = 0.38
    elif is_petrified:
        bsdf.inputs["Specular IOR Level"].default_value = 0.34
    elif is_terrain:
        bsdf.inputs["Specular IOR Level"].default_value = 0.24

    # Preserve emissiveMap (e.g. dim warm paper-window leaks on 晦城 city facades!)
    if preserved_em_img is not None:
        if hasattr(mat.cycles, "emission_sampling"):
            mat.cycles.emission_sampling = "NONE"
        em_tex = nodes.new("ShaderNodeTexImage")
        em_tex.image = preserved_em_img
        em_tex.location = (-560, -520)

        # Modulate by large world-space noise so ~65% of city buildings stay dim/shuttered (晦城 mood!)
        win_mask_noise = nodes.new("ShaderNodeTexNoise")
        win_mask_noise.inputs["Scale"].default_value = 0.045
        win_mask_noise.inputs["Detail"].default_value = 2.0
        win_mask_noise.location = (-860, -560)
        links.new(geom.outputs["Position"], win_mask_noise.inputs["Vector"])

        win_mask_ramp = nodes.new("ShaderNodeValToRGB")
        win_mask_ramp.color_ramp.elements[0].position = 0.44
        win_mask_ramp.color_ramp.elements[0].color = (0.04, 0.04, 0.04, 1.0)
        win_mask_ramp.color_ramp.elements[1].position = 0.72
        win_mask_ramp.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
        win_mask_ramp.location = (-560, -720)
        links.new(win_mask_noise.outputs["Fac"], win_mask_ramp.inputs["Fac"])

        em_tint = nodes.new("ShaderNodeMix")
        em_tint.data_type = "RGBA"
        em_tint.blend_type = "MULTIPLY"
        em_tint.inputs["Factor"].default_value = 1.0
        em_tint.inputs["B"].default_value = hex_to_linear_rgba(em_hex or "#ff8c38", 1.0)
        em_tint.location = (-280, -520)
        links.new(em_tex.outputs["Color"], em_tint.inputs["A"])

        em_mod = nodes.new("ShaderNodeMix")
        em_mod.data_type = "RGBA"
        em_mod.blend_type = "MULTIPLY"
        em_mod.inputs["Factor"].default_value = 1.0
        em_mod.location = (-40, -560)
        links.new(em_tint.outputs["Result"], em_mod.inputs["A"])
        links.new(win_mask_ramp.outputs["Color"], em_mod.inputs["B"])

        links.new(em_mod.outputs["Result"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = 2.6
        if handles is not None:
            handles["city_windows"].append((bsdf, 2.6))

    links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])


def add_basalt_crag_finish(mat):
    """Patch 4B: Add metric-scale fractured volcanic basalt normal detail & restrained roughness
    to an existing terrain Principled surface without replacing its albedo or baked normals.
    """
    if mat is None or mat.node_tree is None:
        return False
    nt = mat.node_tree
    nodes = nt.nodes
    links = nt.links
    if nodes.get("MP_Basalt_FinalBump") is not None:
        return True

    principled = [n for n in nodes if n.bl_idname == "ShaderNodeBsdfPrincipled"]
    if len(principled) != 1:
        return False
    bsdf = principled[0]

    geom = nodes.new("ShaderNodeNewGeometry")
    geom.name = "MP_Basalt_Geometry"
    geom.location = (-1900, -850)

    mapping = nodes.new("ShaderNodeMapping")
    mapping.location = (-1690, -850)
    mapping.inputs["Scale"].default_value = (1.0, 1.0, 0.48)  # columnar vertical volcanic geology
    links.new(geom.outputs["Position"], mapping.inputs["Vector"])

    # 1. Macro geological strata & jagged volcanic cliff fractures (35–80 m scale, reads from 1500 m hero cam!)
    macro_strata = nodes.new("ShaderNodeTexVoronoi")
    macro_strata.name = "MP_Basalt_MacroStrata"
    macro_strata.feature = "DISTANCE_TO_EDGE"
    macro_strata.voronoi_dimensions = "3D"
    macro_strata.inputs["Scale"].default_value = 0.020
    macro_strata.inputs["Randomness"].default_value = 0.88
    macro_strata.location = (-1450, -420)
    links.new(mapping.outputs["Vector"], macro_strata.inputs["Vector"])

    macro_crack = nodes.new("ShaderNodeMapRange")
    macro_crack.clamp = True
    macro_crack.interpolation_type = "SMOOTHSTEP"
    macro_crack.inputs["From Min"].default_value = 0.015
    macro_crack.inputs["From Max"].default_value = 0.22
    macro_crack.inputs["To Min"].default_value = 0.0
    macro_crack.inputs["To Max"].default_value = 1.0
    macro_crack.location = (-1210, -420)
    links.new(macro_strata.outputs["Distance"], macro_crack.inputs["Value"])

    # 2. Secondary fractured volcanic plates (10–25 m)
    fracture = nodes.new("ShaderNodeTexVoronoi")
    fracture.name = "MP_Basalt_Fracture"
    fracture.feature = "DISTANCE_TO_EDGE"
    fracture.voronoi_dimensions = "3D"
    fracture.inputs["Scale"].default_value = 0.062
    fracture.inputs["Randomness"].default_value = 0.91
    fracture.location = (-1450, -650)
    links.new(mapping.outputs["Vector"], fracture.inputs["Vector"])

    crack = nodes.new("ShaderNodeMapRange")
    crack.clamp = True
    crack.interpolation_type = "SMOOTHSTEP"
    crack.inputs["From Min"].default_value = 0.008
    crack.inputs["From Max"].default_value = 0.14
    crack.inputs["To Min"].default_value = 0.0
    crack.inputs["To Max"].default_value = 1.0
    crack.location = (-1210, -650)
    links.new(fracture.outputs["Distance"], crack.inputs["Value"])

    # 3. Angular volcanic crags & scree ridges (3–15 m)
    rock = nodes.new("ShaderNodeTexNoise")
    rock.name = "MP_Basalt_Crag"
    rock.inputs["Scale"].default_value = 0.048
    rock.inputs["Detail"].default_value = 8.0
    rock.inputs["Roughness"].default_value = 0.68
    rock.inputs["Distortion"].default_value = 0.42
    rock.location = (-1450, -980)
    links.new(mapping.outputs["Vector"], rock.inputs["Vector"])

    rock_remap = nodes.new("ShaderNodeMapRange")
    rock_remap.clamp = True
    rock_remap.inputs["From Min"].default_value = 0.28
    rock_remap.inputs["From Max"].default_value = 0.72
    rock_remap.inputs["To Min"].default_value = 0.12
    rock_remap.inputs["To Max"].default_value = 0.96
    rock_remap.location = (-1210, -980)
    links.new(rock.outputs["Fac"], rock_remap.inputs["Value"])

    plate_mul = nodes.new("ShaderNodeMath")
    plate_mul.operation = "MULTIPLY"
    plate_mul.location = (-1040, -560)
    links.new(macro_crack.outputs["Result"], plate_mul.inputs[0])
    links.new(crack.outputs["Result"], plate_mul.inputs[1])

    # Steep-slope mask: apply angular Voronoi cliff fractures strictly on mountain/cliff slopes
    # (|Normal.Z| < 0.88) so flat basin floors stay natural scree with zero polygonal mud-cracks!
    n_sep = nodes.new("ShaderNodeSeparateXYZ")
    n_sep.location = (-1690, -560)
    links.new(geom.outputs["Normal"], n_sep.inputs["Vector"])

    n_abs_z = nodes.new("ShaderNodeMath")
    n_abs_z.operation = "ABSOLUTE"
    n_abs_z.location = (-1500, -560)
    links.new(n_sep.outputs["Z"], n_abs_z.inputs[0])

    slope_mask = nodes.new("ShaderNodeMapRange")
    slope_mask.clamp = True
    slope_mask.interpolation_type = "SMOOTHSTEP"
    slope_mask.inputs["From Min"].default_value = 0.62
    slope_mask.inputs["From Max"].default_value = 0.90
    slope_mask.inputs["To Min"].default_value = 1.0
    slope_mask.inputs["To Max"].default_value = 0.0
    slope_mask.location = (-1320, -560)
    links.new(n_abs_z.outputs["Value"], slope_mask.inputs["Value"])

    # Blend plate_mul toward 1.0 on flat terrain so Voronoi cracks vanish smoothly on flat ground
    plate_inv = nodes.new("ShaderNodeMath")
    plate_inv.operation = "SUBTRACT"
    plate_inv.inputs[0].default_value = 1.0
    plate_inv.location = (-1040, -700)
    links.new(plate_mul.outputs["Value"], plate_inv.inputs[1])

    plate_sloped_d = nodes.new("ShaderNodeMath")
    plate_sloped_d.operation = "MULTIPLY"
    plate_sloped_d.location = (-900, -640)
    links.new(plate_inv.outputs["Value"], plate_sloped_d.inputs[0])
    links.new(slope_mask.outputs["Result"], plate_sloped_d.inputs[1])

    plate_sloped = nodes.new("ShaderNodeMath")
    plate_sloped.operation = "SUBTRACT"
    plate_sloped.inputs[0].default_value = 1.0
    plate_sloped.location = (-760, -640)
    links.new(plate_sloped_d.outputs["Value"], plate_sloped.inputs[1])

    fracture_mix = nodes.new("ShaderNodeMath")
    fracture_mix.operation = "MULTIPLY"
    fracture_mix.location = (-600, -770)
    links.new(plate_sloped.outputs["Value"], fracture_mix.inputs[0])
    links.new(rock_remap.outputs["Result"], fracture_mix.inputs[1])

    # 4. Fine chipped basalt (0.5–3 m)
    fine = nodes.new("ShaderNodeTexNoise")
    fine.name = "MP_Basalt_Fine"
    fine.inputs["Scale"].default_value = 0.32
    fine.inputs["Detail"].default_value = 5.0
    fine.inputs["Roughness"].default_value = 0.65
    fine.inputs["Distortion"].default_value = 0.22
    fine.location = (-1200, -1280)
    links.new(geom.outputs["Position"], fine.inputs["Vector"])

    fine_bump = nodes.new("ShaderNodeBump")
    fine_bump.name = "MP_Basalt_FineBump"
    fine_bump.inputs["Strength"].default_value = 0.38
    fine_bump.inputs["Distance"].default_value = 0.70
    fine_bump.location = (-720, -1120)
    links.new(fine.outputs["Fac"], fine_bump.inputs["Height"])

    normal_socket = bsdf.inputs["Normal"]
    if normal_socket.is_linked:
        old_link = normal_socket.links[0]
        old_source = old_link.from_socket
        links.remove(old_link)
        links.new(old_source, fine_bump.inputs["Normal"])

    final_bump = nodes.new("ShaderNodeBump")
    final_bump.name = "MP_Basalt_FinalBump"
    final_bump.inputs["Strength"].default_value = 0.74
    final_bump.inputs["Distance"].default_value = 3.2
    final_bump.location = (-450, -850)
    links.new(fracture_mix.outputs["Value"], final_bump.inputs["Height"])
    links.new(fine_bump.outputs["Normal"], final_bump.inputs["Normal"])
    links.new(final_bump.outputs["Normal"], normal_socket)

    # 4. Restrain terrain roughness to dry volcanic stone (0.64..0.88) & remove clay gloss
    rough_socket = bsdf.inputs["Roughness"]
    if rough_socket.is_linked:
        old_link = rough_socket.links[0]
        old_source = old_link.from_socket
        links.remove(old_link)
    else:
        old_source = rock.outputs["Fac"]

    rough_remap = nodes.new("ShaderNodeMapRange")
    rough_remap.name = "MP_Basalt_Roughness"
    rough_remap.clamp = True
    rough_remap.inputs["From Min"].default_value = 0.0
    rough_remap.inputs["From Max"].default_value = 1.0
    rough_remap.inputs["To Min"].default_value = 0.64
    rough_remap.inputs["To Max"].default_value = 0.88
    rough_remap.location = (-450, -1350)
    links.new(old_source, rough_remap.inputs["Value"])
    links.new(rough_remap.outputs["Result"], rough_socket)

    if not bsdf.inputs["Specular IOR Level"].is_linked:
        bsdf.inputs["Specular IOR Level"].default_value = 0.26
    if not bsdf.inputs["Coat Weight"].is_linked:
        bsdf.inputs["Coat Weight"].default_value = 0.0
    return True


def finish_verified_terrain(scene, meta: dict):
    """Patch 4C: Smooth & apply fractured volcanic basalt crag finish strictly to verified
    landscape terrain meshes (mountainMassif, outerBasinTerrain, farRange_*), never architecture.
    """
    copied_materials = {}
    terrain_prefixes = (
        "mp_terrain_2_mountainMassif",
        "mp_terrain_3_outerBasinTerrain",
    )
    smoothed = 0
    for obj in scene.objects:
        if obj.type != "MESH" or obj.data is None:
            continue
        is_target = (
            obj.name.startswith(terrain_prefixes)
            or ("_farRange_" in obj.name and obj.name.startswith("mp_terrain_"))
        )
        if not is_target:
            continue
        if obj.data.users > 1:
            obj.data = obj.data.copy()
        mesh = obj.data
        if len(mesh.materials) != 1:
            continue
        original = obj.material_slots[0].material
        if original is None:
            continue
        if original not in copied_materials:
            local_mat = original.copy()
            local_mat.name = f"{original.name}_MP_Basalt"
            if not add_basalt_crag_finish(local_mat):
                continue
            copied_materials[original] = local_mat
        obj.material_slots[0].material = copied_materials[original]

        for poly in mesh.polygons:
            poly.use_smooth = True
        if mesh.has_custom_normals and len(mesh.vertices) > 0:
            mesh.normals_split_custom_set_from_vertices([(0.0, 0.0, 0.0)] * len(mesh.vertices))
        mesh.update()
        smoothed += 1
        print(f"[terrain] Fractured basalt + smooth normals: {obj.name!r} ({len(mesh.polygons)} faces)")
    return smoothed


def rebuild_all_materials(meta: dict):
    meta_materials = meta.get("materials", {})
    palette = meta.get("palette", {})
    moon_mats = set()
    aura_mats = set()
    rebuilt_counts = {}
    handles = {
        "warm_lanterns": [],
        "city_windows": [],
        "city_dark_nodes": [],
        "palace_roofs": [],
        "street_canopies": [],
    }

    for mat in list(bpy.data.materials):
        if mat.users == 0:
            continue
        tag, subtag, info = parse_tag_from_mat(mat.name, meta_materials)
        if tag == "moon":
            moon_mats.add(mat)
            continue
        if subtag == "deityAura" or (info.get("zone") == "deities" and info.get("transparent") and float(info.get("opacity", 1.0)) < 0.88):
            aura_mats.add(mat)
        rebuild_material(mat, tag, subtag, info, palette, handles=handles)
        rebuilt_counts[tag] = rebuilt_counts.get(tag, 0) + 1

    # Hide imported Three.js moon mesh (we replace it with a crisp sky-locked Cycles Hero Moon Disc)
    # and disable shadow casting on translucent deity aura shells
    hidden_moons = 0
    for obj in list(bpy.context.scene.objects):
        if obj.type != "MESH" or not obj.data:
            continue
        obj_mats = set(obj.data.materials)
        if obj_mats & moon_mats:
            obj.hide_render = True
            obj.hide_viewport = True
            hidden_moons += 1
        elif obj_mats & aura_mats:
            obj.visible_shadow = False

    print(f"[render_poster] Rebuilt materials by tag: {rebuilt_counts} (replaced {hidden_moons} imported moon meshes)")
    return handles


# ---------------------------------------------------------------------------
# World Sky, Giant Procedural Moon Disc + Halo, Moon Sun Lamp, Height-Fog Cube
# ---------------------------------------------------------------------------

def setup_world_sky(scene, palette: dict, eclipse: bool = False):
    world = bpy.data.worlds.new("MoonNightWorld")
    scene.world = world
    nt = world.node_tree
    nodes = nt.nodes
    links = nt.links
    nodes.clear()

    out = nodes.new("ShaderNodeOutputWorld")
    out.location = (560, 0)

    # Coordinate along sky normal (Z = elevation)
    tex_coord = nodes.new("ShaderNodeTexCoord")
    tex_coord.location = (-860, 120)
    sep = nodes.new("ShaderNodeSeparateXYZ")
    sep.location = (-660, 180)
    links.new(tex_coord.outputs["Generated"], sep.inputs["Vector"])

    # Night sky vertical gradient: deep obsidian-black zenith -> desaturated slate-silver horizon
    grad_ramp = nodes.new("ShaderNodeValToRGB")
    grad_ramp.color_ramp.elements[0].position = 0.0
    grad_ramp.color_ramp.elements[0].color = (0.0020, 0.0028, 0.0046, 1.0)  # muted cold slate horizon
    e_mid = grad_ramp.color_ramp.elements.new(0.28)
    e_mid.color = (0.0010, 0.0015, 0.0026, 1.0)
    grad_ramp.color_ramp.elements[-1].position = 0.85
    grad_ramp.color_ramp.elements[-1].color = (0.0003, 0.0005, 0.0010, 1.0)  # near-black zenith
    if eclipse:
        # Patch 11: Smoldering burgundy horizon -> dark burgundy -> obsidian-violet zenith
        grad_ramp.color_ramp.elements[0].color = (0.0085, 0.0018, 0.0021, 1.0)
        e_mid.color = (0.0032, 0.00085, 0.0015, 1.0)
        grad_ramp.color_ramp.elements[-1].color = (0.00050, 0.00034, 0.00085, 1.0)
    grad_ramp.location = (-360, 220)

    abs_z = nodes.new("ShaderNodeMath")
    abs_z.operation = "MAXIMUM"
    abs_z.inputs[1].default_value = 0.0
    abs_z.location = (-500, 220)
    links.new(sep.outputs["Z"], abs_z.inputs[0])
    links.new(abs_z.outputs["Value"], grad_ramp.inputs["Fac"])

    # --- Crisp pinpoint starfield (2 scales, visible through denoiser, camera-ray only) ---
    vor_bright = nodes.new("ShaderNodeTexVoronoi")
    vor_bright.inputs["Scale"].default_value = 145.0
    vor_bright.location = (-740, -120)
    links.new(tex_coord.outputs["Generated"], vor_bright.inputs["Vector"])

    star_b_ramp = nodes.new("ShaderNodeValToRGB")
    star_b_ramp.color_ramp.elements[0].position = 0.0
    star_b_ramp.color_ramp.elements[0].color = (2.6, 2.8, 3.2, 1.0)
    star_b_ramp.color_ramp.elements[1].position = 0.085
    star_b_ramp.color_ramp.elements[1].color = (0.0, 0.0, 0.0, 1.0)
    star_b_ramp.location = (-480, -100)
    links.new(vor_bright.outputs["Distance"], star_b_ramp.inputs["Fac"])

    # Random sparsity mask so only ~18% of Voronoi cells become bright stars (natural constellation feel)
    star_sep = nodes.new("ShaderNodeSeparateColor")
    star_sep.location = (-480, -300)
    links.new(vor_bright.outputs["Color"], star_sep.inputs["Color"])

    star_thresh = nodes.new("ShaderNodeMapRange")
    star_thresh.inputs["From Min"].default_value = 0.72
    star_thresh.inputs["From Max"].default_value = 0.98
    star_thresh.location = (-280, -300)
    links.new(star_sep.outputs["Red"], star_thresh.inputs["Value"])

    # Fade stars out near horizon (Z < 0.08)
    elev_mask = nodes.new("ShaderNodeMapRange")
    elev_mask.inputs["From Min"].default_value = 0.06
    elev_mask.inputs["From Max"].default_value = 0.30
    elev_mask.location = (-480, -500)
    links.new(sep.outputs["Z"], elev_mask.inputs["Value"])

    star_gate = nodes.new("ShaderNodeMath")
    star_gate.operation = "MULTIPLY"
    star_gate.location = (-100, -360)
    links.new(star_thresh.outputs["Result"], star_gate.inputs[0])
    links.new(elev_mask.outputs["Result"], star_gate.inputs[1])

    star_mul = nodes.new("ShaderNodeMix")
    star_mul.data_type = "RGBA"
    star_mul.blend_type = "MULTIPLY"
    star_mul.inputs["Factor"].default_value = 1.0
    star_mul.location = (60, -140)
    links.new(star_b_ramp.outputs["Color"], star_mul.inputs["A"])
    links.new(star_gate.outputs["Value"], star_mul.inputs["B"])

    # --- Faint high-altitude wispy silver-slate lunar cloud veil ---
    cloud_map = nodes.new("ShaderNodeMapping")
    cloud_map.inputs["Scale"].default_value = (1.6, 1.6, 9.5)  # stretched horizontal wisps
    cloud_map.location = (-960, 480)
    links.new(tex_coord.outputs["Generated"], cloud_map.inputs["Vector"])

    cloud_noise = nodes.new("ShaderNodeTexNoise")
    cloud_noise.inputs["Scale"].default_value = 2.8
    cloud_noise.inputs["Detail"].default_value = 6.0
    cloud_noise.inputs["Roughness"].default_value = 0.58
    cloud_noise.inputs["Distortion"].default_value = 0.55
    cloud_noise.location = (-740, 480)
    links.new(cloud_map.outputs["Vector"], cloud_noise.inputs["Vector"])

    cloud_ramp = nodes.new("ShaderNodeValToRGB")
    cloud_ramp.color_ramp.elements[0].position = 0.50
    cloud_ramp.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
    cloud_ramp.color_ramp.elements[1].position = 0.84
    cloud_ramp.color_ramp.elements[1].color = (
        (0.028, 0.0065, 0.0060, 1.0) if eclipse else (0.012, 0.015, 0.022, 1.0)
    )
    cloud_ramp.location = (-480, 480)
    links.new(cloud_noise.outputs["Fac"], cloud_ramp.inputs["Fac"])

    cloud_elev = nodes.new("ShaderNodeMapRange")
    cloud_elev.inputs["From Min"].default_value = 0.05
    cloud_elev.inputs["From Max"].default_value = 0.55
    cloud_elev.inputs["To Min"].default_value = 1.0
    cloud_elev.inputs["To Max"].default_value = 0.25
    cloud_elev.location = (-480, 320)
    links.new(abs_z.outputs["Value"], cloud_elev.inputs["Value"])

    cloud_mul = nodes.new("ShaderNodeMix")
    cloud_mul.data_type = "RGBA"
    cloud_mul.blend_type = "MULTIPLY"
    cloud_mul.inputs["Factor"].default_value = 1.0
    cloud_mul.location = (-200, 420)
    links.new(cloud_ramp.outputs["Color"], cloud_mul.inputs["A"])
    links.new(cloud_elev.outputs["Result"], cloud_mul.inputs["B"])

    # --- Faint upper-frame silver-indigo lunar sky glow (prevents dead-black upper frame in stairsMid
    #     and lifts alpine horizon atmosphere on hero without ever turning blue or washing out stars) ---
    glow_band = nodes.new("ShaderNodeMapRange")
    glow_band.clamp = True
    glow_band.interpolation_type = "SMOOTHSTEP"
    glow_band.inputs["From Min"].default_value = -0.02
    glow_band.inputs["From Max"].default_value = 0.28
    glow_band.inputs["To Min"].default_value = 1.0
    glow_band.inputs["To Max"].default_value = 0.22
    glow_band.location = (-480, 660)
    links.new(abs_z.outputs["Value"], glow_band.inputs["Value"])

    # Softly fade glow down below horizon (-Z) so southern ground horizon stays anchored
    glow_above = nodes.new("ShaderNodeMapRange")
    glow_above.clamp = True
    glow_above.interpolation_type = "SMOOTHSTEP"
    glow_above.inputs["From Min"].default_value = -0.06
    glow_above.inputs["From Max"].default_value = 0.04
    glow_above.inputs["To Min"].default_value = 0.0
    glow_above.inputs["To Max"].default_value = 1.0
    glow_above.location = (-480, 840)
    links.new(sep.outputs["Z"], glow_above.inputs["Value"])

    glow_mask = nodes.new("ShaderNodeMath")
    glow_mask.operation = "MULTIPLY"
    glow_mask.location = (-260, 740)
    links.new(glow_band.outputs["Result"], glow_mask.inputs[0])
    links.new(glow_above.outputs["Result"], glow_mask.inputs[1])

    upper_glow_val = nodes.new("ShaderNodeValue")
    upper_glow_val.outputs[0].default_value = 0.0
    upper_glow_val.location = (-260, 920)

    glow_fac = nodes.new("ShaderNodeMath")
    glow_fac.operation = "MULTIPLY"
    glow_fac.location = (-80, 800)
    links.new(glow_mask.outputs["Value"], glow_fac.inputs[0])
    links.new(upper_glow_val.outputs[0], glow_fac.inputs[1])

    glow_rgb = nodes.new("ShaderNodeMix")
    glow_rgb.data_type = "RGBA"
    glow_rgb.blend_type = "MULTIPLY"
    glow_rgb.inputs["Factor"].default_value = 1.0
    glow_rgb.inputs["A"].default_value = (
        (0.072, 0.012, 0.0070, 1.0) if eclipse else (0.015, 0.024, 0.042, 1.0)
    )
    glow_rgb.location = (80, 720)
    links.new(glow_fac.outputs["Value"], glow_rgb.inputs["B"])

    # Combine sky gradient + wispy clouds + upper moon glow + stars (camera ray only)
    cloud_fac_val = nodes.new("ShaderNodeValue")
    cloud_fac_val.outputs[0].default_value = 1.0
    cloud_fac_val.location = (-200, 600)

    add_clouds = nodes.new("ShaderNodeMix")
    add_clouds.data_type = "RGBA"
    add_clouds.blend_type = "ADD"
    add_clouds.clamp_factor = False
    add_clouds.location = (-20, 220)
    links.new(cloud_fac_val.outputs[0], add_clouds.inputs["Factor"])
    links.new(grad_ramp.outputs["Color"], add_clouds.inputs["A"])
    links.new(cloud_mul.outputs["Result"], add_clouds.inputs["B"])

    add_upper = nodes.new("ShaderNodeMix")
    add_upper.data_type = "RGBA"
    add_upper.blend_type = "ADD"
    add_upper.clamp_factor = False
    add_upper.inputs["Factor"].default_value = 1.0
    add_upper.location = (100, 320)
    links.new(add_clouds.outputs["Result"], add_upper.inputs["A"])
    links.new(glow_rgb.outputs["Result"], add_upper.inputs["B"])

    add_stars = nodes.new("ShaderNodeMix")
    add_stars.data_type = "RGBA"
    add_stars.blend_type = "ADD"
    add_stars.clamp_factor = False
    add_stars.inputs["Factor"].default_value = 0.85
    add_stars.location = (220, 140)
    links.new(add_upper.outputs["Result"], add_stars.inputs["A"])
    links.new(star_mul.outputs["Result"], add_stars.inputs["B"])

    bg_cam = nodes.new("ShaderNodeBackground")
    bg_cam.inputs["Strength"].default_value = 1.15
    bg_cam.location = (360, 160)
    links.new(add_stars.outputs["Result"], bg_cam.inputs["Color"])

    bg_lit = nodes.new("ShaderNodeBackground")
    bg_lit.inputs["Color"].default_value = hex_to_linear_rgba("#271621" if eclipse else "#161d2b", 1.0)
    bg_lit.inputs["Strength"].default_value = 0.08  # deep near-black cold shadows (冷清肃穆)
    bg_lit.location = (280, -60)

    lp = nodes.new("ShaderNodeLightPath")
    lp.location = (220, 380)

    mix_bg = nodes.new("ShaderNodeMixShader")
    mix_bg.location = (480, 60)
    links.new(lp.outputs["Is Camera Ray"], mix_bg.inputs["Fac"])
    links.new(bg_lit.outputs["Background"], mix_bg.inputs[1])
    links.new(bg_cam.outputs["Background"], mix_bg.inputs[2])
    links.new(mix_bg.outputs["Shader"], out.inputs["Surface"])

    return {
        "bg_cam": bg_cam,
        "bg_lit": bg_lit,
        "upper_glow_val": upper_glow_val,
        "cloud_fac_val": cloud_fac_val,
        "add_stars": add_stars,
        "elev_mask": elev_mask,
    }


def build_hero_moon_rig(moon_meta: dict, eclipse: bool = False):
    """
    Create a giant procedural-crater emissive Moon Disc + concentric 22° ice halo corona.
    Returned as a parent Empty that gets positioned sky-locked to each view camera:
      pos = cam_pos + visual_dir * distance
    """
    radius = float(moon_meta.get("radius", 650.0))
    moon_hex = moon_meta.get("color", "#dfe8ff")
    moon_rgb = hex_to_linear_rgb(moon_hex, (0.75, 0.82, 1.0))

    rig = bpy.data.objects.new("HeroMoonRig", None)
    bpy.context.collection.objects.link(rig)

    # 1. Giant Emissive Moon Disc (facing local +Z)
    bpy.ops.mesh.primitive_circle_add(vertices=128, radius=radius, fill_type="NGON", location=(0, 0, 0))
    disc = bpy.context.active_object
    disc.name = "HeroMoonDisc"
    disc.parent = rig
    # Do not cast shadows or flood diffuse light (Sun lamp drives shadows & directional moonlight)
    disc.visible_shadow = False
    disc.visible_diffuse = False
    disc.visible_volume_scatter = False

    mat_moon = bpy.data.materials.new("HeroMoonDiscMat")
    if hasattr(mat_moon.cycles, "emission_sampling"):
        mat_moon.cycles.emission_sampling = "NONE"
    nt = mat_moon.node_tree
    nodes = nt.nodes
    links = nt.links
    nodes.clear()

    out = nodes.new("ShaderNodeOutputMaterial")
    out.location = (640, 0)

    # Normalized disc coordinates in [-1, 1] using Object coords divided by radius
    tc = nodes.new("ShaderNodeTexCoord")
    tc.location = (-1200, 0)

    norm_vec = nodes.new("ShaderNodeVectorMath")
    norm_vec.operation = "SCALE"
    norm_vec.inputs["Scale"].default_value = 1.0 / max(radius, 1.0)
    norm_vec.location = (-980, 0)
    links.new(tc.outputs["Object"], norm_vec.inputs[0])

    rad_len = nodes.new("ShaderNodeVectorMath")
    rad_len.operation = "LENGTH"
    rad_len.location = (-740, 260)
    links.new(norm_vec.outputs["Vector"], rad_len.inputs[0])

    # Soft limb darkening (center bright silver -> edge crisp lunar falloff)
    limb = nodes.new("ShaderNodeMapRange")
    limb.interpolation_type = "SMOOTHSTEP"
    limb.inputs["From Min"].default_value = 0.0
    limb.inputs["From Max"].default_value = 1.0
    limb.inputs["To Min"].default_value = 1.05
    limb.inputs["To Max"].default_value = 0.48
    limb.location = (-480, 280)
    links.new(rad_len.outputs["Value"], limb.inputs["Value"])

    # Lunar Maria (telescopic high-contrast dark basalt seas vs silver-white highlands)
    maria_noise = nodes.new("ShaderNodeTexNoise")
    maria_noise.inputs["Scale"].default_value = 2.6
    maria_noise.inputs["Detail"].default_value = 8.0
    maria_noise.inputs["Roughness"].default_value = 0.62
    maria_noise.inputs["Distortion"].default_value = 0.42
    maria_noise.location = (-740, 20)
    links.new(norm_vec.outputs["Vector"], maria_noise.inputs["Vector"])

    maria_ramp = nodes.new("ShaderNodeValToRGB")
    maria_ramp.color_ramp.elements[0].position = 0.36
    maria_ramp.color_ramp.elements[0].color = (0.18, 0.20, 0.25, 1.0)  # silver-slate lunar maria
    e_m2 = maria_ramp.color_ramp.elements.new(0.55)
    e_m2.color = (0.66, 0.70, 0.78, 1.0)
    maria_ramp.color_ramp.elements[-1].position = 0.78
    maria_ramp.color_ramp.elements[-1].color = (0.96, 0.98, 1.02, 1.0)  # near-neutral #e8eeff silver
    if eclipse:
        # Patch 10B + waveG2 P0: Maria contrast amplitude ×0.72 around mean copper-crimson luminance
        # so the Blood Moon reads as an authentic astronomical lunar eclipse rather than molten lava
        maria_ramp.color_ramp.elements[0].position = 0.365
        maria_ramp.color_ramp.elements[0].color = (0.232, 0.041, 0.017, 1.0)
        e_m2.position = 0.545
        e_m2.color = (0.553, 0.094, 0.034, 1.0)
        maria_ramp.color_ramp.elements[-1].position = 0.755
        maria_ramp.color_ramp.elements[-1].color = (0.970, 0.291, 0.096, 1.0)
        limb.inputs["To Min"].default_value = 1.04
        limb.inputs["To Max"].default_value = 0.59
    maria_ramp.location = (-480, 20)
    links.new(maria_noise.outputs["Fac"], maria_ramp.inputs["Fac"])

    # Procedural impact craters (Voronoi F1 bowls + bright ejecta rims)
    crater_big = nodes.new("ShaderNodeTexVoronoi")
    crater_big.inputs["Scale"].default_value = 7.5
    crater_big.location = (-740, -240)
    links.new(norm_vec.outputs["Vector"], crater_big.inputs["Vector"])

    crater_ramp = nodes.new("ShaderNodeValToRGB")
    crater_ramp.color_ramp.elements[0].position = 0.06
    crater_ramp.color_ramp.elements[0].color = (0.52, 0.58, 0.68, 1.0)  # crater bowl
    e_rim = crater_ramp.color_ramp.elements.new(0.22)
    e_rim.color = (1.18, 1.22, 1.28, 1.0)  # bright ejecta rim
    crater_ramp.color_ramp.elements[-1].position = 0.36
    crater_ramp.color_ramp.elements[-1].color = (0.94, 0.96, 1.0, 1.0)
    if eclipse:
        crater_ramp.color_ramp.elements[0].color = (0.62, 0.59, 0.57, 1.0)
        e_rim.color = (1.12, 1.07, 1.02, 1.0)
        crater_ramp.color_ramp.elements[-1].color = (0.97, 0.96, 0.94, 1.0)
    crater_ramp.location = (-480, -240)
    links.new(crater_big.outputs["Distance"], crater_ramp.inputs["Fac"])

    # Combine maria * craters * limb darkening
    mix_mc = nodes.new("ShaderNodeMix")
    mix_mc.data_type = "RGBA"
    mix_mc.blend_type = "MULTIPLY"
    mix_mc.inputs["Factor"].default_value = 0.80
    mix_mc.location = (-180, 0)
    links.new(maria_ramp.outputs["Color"], mix_mc.inputs["A"])
    links.new(crater_ramp.outputs["Color"], mix_mc.inputs["B"])

    mix_limb = nodes.new("ShaderNodeMix")
    mix_limb.data_type = "RGBA"
    mix_limb.blend_type = "MULTIPLY"
    mix_limb.inputs["Factor"].default_value = 1.0
    mix_limb.location = (40, 100)
    links.new(mix_mc.outputs["Result"], mix_limb.inputs["A"])
    links.new(limb.outputs["Result"], mix_limb.inputs["B"])

    em = nodes.new("ShaderNodeEmission")
    em.inputs["Strength"].default_value = 2.65 if eclipse else 3.6  # AgX keeps crisp lunar maria & craters visible!
    em.location = (300, 60)
    links.new(mix_limb.outputs["Result"], em.inputs["Color"])
    links.new(em.outputs["Emission"], out.inputs["Surface"])
    disc.data.materials.append(mat_moon)

    # 2. Delicate Atmospheric Lunar Corona + Whisper-Thin 22° Ice Halo Ring (slightly behind disc)
    halo_radius = radius * 3.4
    bpy.ops.mesh.primitive_plane_add(size=halo_radius * 2.0, location=(0, 0, -40.0))
    halo = bpy.context.active_object
    halo.name = "HeroMoonHalo"
    halo.parent = rig
    halo.visible_shadow = False
    halo.visible_diffuse = False
    halo.visible_volume_scatter = False

    mat_halo = bpy.data.materials.new("HeroMoonHaloMat")
    if hasattr(mat_halo.cycles, "emission_sampling"):
        mat_halo.cycles.emission_sampling = "NONE"
    hnt = mat_halo.node_tree
    hnodes = hnt.nodes
    hlinks = hnt.links
    hnodes.clear()

    hout = hnodes.new("ShaderNodeOutputMaterial")
    hout.location = (640, 0)

    htc = hnodes.new("ShaderNodeTexCoord")
    htc.location = (-1100, 0)
    hnorm = hnodes.new("ShaderNodeVectorMath")
    hnorm.operation = "SCALE"
    hnorm.inputs["Scale"].default_value = 1.0 / max(halo_radius, 1.0)
    hnorm.location = (-900, 0)
    hlinks.new(htc.outputs["Object"], hnorm.inputs[0])

    hlen = hnodes.new("ShaderNodeVectorMath")
    hlen.operation = "LENGTH"
    hlen.location = (-700, 0)
    hlinks.new(hnorm.outputs["Vector"], hlen.inputs[0])

    # Delicate desaturated silver corona + whisper-thin 22° ice halo (no electric blue ring)
    halo_ramp = hnodes.new("ShaderNodeValToRGB")
    halo_ramp.color_ramp.interpolation = "B_SPLINE"
    el = halo_ramp.color_ramp.elements
    el[0].position = 0.28
    el[0].color = (0.14, 0.17, 0.23, 1.0)
    el[1].position = 0.36
    el[1].color = (0.036, 0.048, 0.072, 1.0)
    e3 = el.new(0.50)
    e3.color = (0.006, 0.009, 0.015, 1.0)
    e4 = el.new(0.68)
    e4.color = (0.0015, 0.0022, 0.0040, 1.0)
    e5 = el.new(0.77)
    e5.color = (0.010, 0.014, 0.024, 1.0)  # subtle desaturated 22° ice halo ring
    e6 = el.new(0.84)
    e6.color = (0.0008, 0.0012, 0.0022, 1.0)
    e7 = el.new(0.96)
    e7.color = (0.0, 0.0, 0.0, 1.0)
    if eclipse:
        # Patch 10C: Warm amber-crimson near-limb corona fading into burgundy atmospheric aureole
        el[0].color = (0.42, 0.060, 0.014, 1.0)
        el[1].color = (0.145, 0.019, 0.008, 1.0)
        e3.color = (0.034, 0.0045, 0.0030, 1.0)
        e4.color = (0.0060, 0.0012, 0.0018, 1.0)
        e5.color = (0.0085, 0.0018, 0.0015, 1.0)
        e6.color = (0.0015, 0.00035, 0.00050, 1.0)
        e7.color = (0.0, 0.0, 0.0, 1.0)
    halo_ramp.location = (-420, 40)
    hlinks.new(hlen.outputs["Value"], halo_ramp.inputs["Fac"])

    hem = hnodes.new("ShaderNodeEmission")
    hem.inputs["Strength"].default_value = 0.82 if eclipse else 0.65
    hem.location = (-60, 100)
    hlinks.new(halo_ramp.outputs["Color"], hem.inputs["Color"])

    htransp = hnodes.new("ShaderNodeBsdfTransparent")
    htransp.location = (-60, -80)

    hadd = hnodes.new("ShaderNodeAddShader")
    hadd.location = (280, 20)
    hlinks.new(htransp.outputs["BSDF"], hadd.inputs[0])
    hlinks.new(hem.outputs["Emission"], hadd.inputs[1])
    hlinks.new(hadd.outputs["Shader"], hout.inputs["Surface"])
    halo.data.materials.append(mat_halo)

    return rig


def aim_moon_rig_for_camera(rig, cam_pos: Vector, visual_dir_bl: Vector, distance: float):
    """Sky-lock the giant moon rig at cam_pos + visual_dir * distance, facing straight back at camera."""
    d = visual_dir_bl.normalized()
    rig.location = cam_pos + d * distance
    # Local +Z points back toward camera (-d)
    rig.rotation_euler = (-d).to_track_quat("Z", "Y").to_euler()


def setup_moon_and_scene_lights(meta: dict):
    """Build the primary soft-angle Moon Sun lamp along MOON_DIR + subtle sky fill + exported PointLights."""
    moon = meta.get("moon", {})
    light_dir_bl = three_to_blender(moon.get("lightDir", [-0.426, 0.669, -0.609])).normalized()
    moon_rgb = hex_to_linear_rgb(moon.get("color", "#dfe8ff"), (0.76, 0.84, 1.0))

    # Primary Moon Sun Lamp (near-neutral silver-white #e8eeff moonlight)
    sun_data = bpy.data.lights.new(name="MoonSunKey", type="SUN")
    sun_data.color = hex_to_linear_rgb("#e8eeff", (0.82, 0.86, 1.0))
    sun_data.energy = 4.6
    sun_data.angle = math.radians(2.0)  # cinematic soft lunar penumbra
    sun_obj = bpy.data.objects.new(name="MoonSunKey", object_data=sun_data)
    sun_obj.location = light_dir_bl * 1500.0
    sun_obj.rotation_euler = (-light_dir_bl).to_track_quat("-Z", "Y").to_euler()
    bpy.context.collection.objects.link(sun_obj)

    # Very subtle desaturated cool shadow-side bounce (deep near-black shadows, zero electric blue)
    fill_data = bpy.data.lights.new(name="SkyBounceRim", type="SUN")
    fill_data.color = hex_to_linear_rgb("#2a3548", (0.03, 0.045, 0.08))
    fill_data.energy = 0.14
    fill_data.angle = math.radians(40.0)
    fill_data.use_shadow = False
    fill_obj = bpy.data.objects.new(name="SkyBounceRim", object_data=fill_data)
    fill_dir = three_to_blender([0.35, 0.25, 0.90]).normalized()
    fill_obj.rotation_euler = (-fill_dir).to_track_quat("-Z", "Y").to_euler()
    bpy.context.collection.objects.link(fill_obj)

    # Physical cool marble-courtyard bounce illuminating the south-facing 3-tier 须弥座 podium,
    # carved lotus plinths, dusty cinnabar columns, 斗拱 eaves & 廣寒宮 plaque (backlit by MOON_DIR).
    # Hidden from glossy/camera rays so it never creates fake specular squares in the reflecting pool.
    bounce_data = bpy.data.lights.new(name="PlazaMarbleBounce", type="AREA")
    bounce_data.shape = "RECTANGLE"
    bounce_data.size = 140.0
    bounce_data.size_y = 38.0
    bounce_data.color = hex_to_linear_rgb("#c6d8f2", (0.56, 0.68, 0.88))
    bounce_data.energy = 42000.0
    bounce_data.spread = math.radians(130.0)
    bounce_obj = bpy.data.objects.new(name="PlazaMarbleBounce", object_data=bounce_data)
    bounce_pos = three_to_blender([0.0, 244.0, -585.0])
    bounce_tgt = three_to_blender([0.0, 274.0, -665.0])
    bounce_obj.location = bounce_pos
    bounce_obj.rotation_euler = (bounce_tgt - bounce_pos).normalized().to_track_quat("-Z", "Y").to_euler()
    bounce_obj.visible_camera = False
    bounce_obj.visible_glossy = False
    bounce_obj.visible_volume_scatter = False
    bpy.context.collection.objects.link(bounce_obj)

    # Dedicated low raking side-key Sun for hero vista (sculpts columnar basalt cliffs & chasm walls!)
    # Off (energy=0) on plazaTele/stairsMid; enabled per-view in apply_view_lighting_grade.
    rake_data = bpy.data.lights.new(name="HeroCliffRakingKey", type="SUN")
    rake_data.color = hex_to_linear_rgb("#dce8ff", (0.76, 0.84, 1.0))
    rake_data.energy = 0.0
    rake_data.angle = math.radians(2.2)
    rake_obj = bpy.data.objects.new(name="HeroCliffRakingKey", object_data=rake_data)
    # 18° elevation, 76° west of north -> dramatic cross-raking moonlight across cliff faces & ridges
    rake_dir = three_to_blender([-0.923, 0.309, -0.230]).normalized()
    rake_obj.location = rake_dir * 1500.0
    rake_obj.rotation_euler = (-rake_dir).to_track_quat("-Z", "Y").to_euler()
    bpy.context.collection.objects.link(rake_obj)

    # Dedicated cool silver ridge back-rim Sun for hero vista (separates receding mountain ridges!)
    rim_data = bpy.data.lights.new(name="HeroRidgeRim", type="SUN")
    rim_data.color = hex_to_linear_rgb("#9ec2f2", (0.38, 0.56, 0.88))
    rim_data.energy = 0.0
    rim_data.angle = math.radians(8.0)
    rim_data.use_shadow = False
    rim_obj = bpy.data.objects.new(name="HeroRidgeRim", object_data=rim_data)
    rim_dir = three_to_blender([0.366, 0.208, -0.907]).normalized()
    rim_obj.rotation_euler = (-rim_dir).to_track_quat("-Z", "Y").to_euler()
    bpy.context.collection.objects.link(rim_obj)

    # Patch 6B: Localized cool reflected skylight entering the central gorge beneath Moon Plaza (hero only)
    gorge_data = bpy.data.lights.new(name="HeroGorgeBounce", type="AREA")
    gorge_data.shape = "RECTANGLE"
    gorge_data.size = 115.0
    gorge_data.size_y = 64.0
    gorge_data.color = hex_to_linear_rgb("#8299bd", (0.22, 0.32, 0.51))
    gorge_data.energy = 0.0
    gorge_data.spread = math.radians(105.0)
    gorge_obj = bpy.data.objects.new(name="HeroGorgeBounce", object_data=gorge_data)
    gorge_pos = three_to_blender([68.0, 155.0, 12.0])
    gorge_tgt = three_to_blender([-24.0, 148.0, -235.0])
    gorge_obj.location = gorge_pos
    gorge_obj.rotation_euler = (gorge_tgt - gorge_pos).normalized().to_track_quat("-Z", "Y").to_euler()
    gorge_obj.visible_camera = False
    gorge_obj.visible_glossy = False
    gorge_obj.visible_volume_scatter = False
    bpy.context.collection.objects.link(gorge_obj)

    # Patch 7A: Local granite-reflected bounce for The Last One's torso & knee (stairsMid only)
    last_data = bpy.data.lights.new(name="LastOneGraniteBounce", type="AREA")
    last_data.shape = "RECTANGLE"
    last_data.size = 2.4
    last_data.size_y = 1.25
    last_data.color = hex_to_linear_rgb("#9db3d2", (0.34, 0.45, 0.64))
    last_data.energy = 0.0
    last_data.spread = math.radians(115.0)
    last_obj = bpy.data.objects.new(name="LastOneGraniteBounce", object_data=last_data)
    last_pos = three_to_blender([-1.3, 241.1, -297.7])
    last_tgt = three_to_blender([-1.8, 239.9, -298.7])
    last_obj.location = last_pos
    last_obj.rotation_euler = (last_tgt - last_pos).normalized().to_track_quat("-Z", "Y").to_euler()
    last_obj.visible_camera = False
    last_obj.visible_glossy = False
    last_obj.visible_volume_scatter = False
    bpy.context.collection.objects.link(last_obj)

    # V7 Hero Moon Goddess V5 intimate portrait 3-point moonlight rig (disabled 0W on all non-goddess views!)
    goddess_lights = []

    def add_goddess_area(name, pos_three, tgt_three, base_watts, hex_col, w, h, glossy=True):
        ldata = bpy.data.lights.new(name=name, type="AREA")
        ldata.shape = "RECTANGLE"
        ldata.size = w
        ldata.size_y = h
        ldata.color = hex_to_linear_rgb(hex_col, (0.82, 0.88, 1.0))
        ldata.energy = 0.0
        ldata.spread = math.radians(95.0)
        lobj = bpy.data.objects.new(name=name, object_data=ldata)
        p_bl = three_to_blender(pos_three)
        t_bl = three_to_blender(tgt_three)
        lobj.location = p_bl
        lobj.rotation_euler = (t_bl - p_bl).normalized().to_track_quat("-Z", "Y").to_euler()
        lobj.visible_camera = False
        lobj.visible_glossy = glossy
        lobj.visible_volume_scatter = False
        bpy.context.collection.objects.link(lobj)
        goddess_lights.append((ldata, float(base_watts)))

    # Soft lunar pearl Rembrandt key sculpting porcelain face, lotus crown & silk lapels
    add_goddess_area("GoddessPortraitKey",  (-1.85, 260.35, -637.55), (0.0, 259.05, -640.0), 32.0, "#e6eeff", 1.4, 1.8, True)
    # Cool celadon-silver backlight catching multi-strand hair & translucent 披帛 silk ribbons
    add_goddess_area("GoddessSilkRim",      ( 1.65, 260.40, -642.10), (0.0, 259.10, -640.0), 50.0, "#b6e8e2", 1.5, 1.2, True)
    # Whisper-soft warm-ivory under-chin & eye fill preserving delicate porcelain luminance
    add_goddess_area("GoddessEyeBounce",    ( 1.35, 258.55, -637.90), (0.0, 259.10, -640.0),  8.0, "#ede4dc", 1.1, 0.8, False)

    # V7 Palace zenith terrace bounce (illuminates the shadowed Hanbaiyu podium top deck & dusty-cinnabar
    # colonnade in palace & goddess views where Main Hall eaves block MOON_DIR!) + warm-celadon portal spill
    terrace_data = bpy.data.lights.new(name="PalaceTerraceFill", type="AREA")
    terrace_data.shape = "RECTANGLE"
    terrace_data.size = 135.0
    terrace_data.size_y = 65.0
    terrace_data.color = hex_to_linear_rgb("#9bb6de", (0.34, 0.48, 0.72))
    terrace_data.energy = 0.0
    terrace_data.spread = math.radians(125.0)
    terrace_obj = bpy.data.objects.new(name="PalaceTerraceFill", object_data=terrace_data)
    t_pos = three_to_blender([0.0, 294.0, -635.0])
    t_tgt = three_to_blender([0.0, 256.0, -648.0])
    terrace_obj.location = t_pos
    terrace_obj.rotation_euler = (t_tgt - t_pos).normalized().to_track_quat("-Z", "Y").to_euler()
    terrace_obj.visible_camera = False
    terrace_obj.visible_glossy = False
    terrace_obj.visible_volume_scatter = False
    bpy.context.collection.objects.link(terrace_obj)

    spill_data = bpy.data.lights.new(name="PalaceSanctumSpill", type="AREA")
    spill_data.shape = "RECTANGLE"
    spill_data.size = 15.0
    spill_data.size_y = 11.0
    spill_data.color = hex_to_linear_rgb("#bce8d8", (0.50, 0.80, 0.68))
    spill_data.energy = 0.0
    spill_data.spread = math.radians(110.0)
    spill_obj = bpy.data.objects.new(name="PalaceSanctumSpill", object_data=spill_data)
    sp_pos = three_to_blender([0.0, 265.0, -678.0])
    sp_tgt = three_to_blender([0.0, 257.5, -642.0])
    spill_obj.location = sp_pos
    spill_obj.rotation_euler = (sp_tgt - sp_pos).normalized().to_track_quat("-Z", "Y").to_euler()
    spill_obj.visible_camera = False
    spill_obj.visible_volume_scatter = False
    bpy.context.collection.objects.link(spill_obj)

    # Recreate live scene PointLights (e.g., deity aura, city warm street lanterns, plaza accent lights)
    pt_count = 0
    city_point_lights = []
    for linfo in meta.get("lights", []):
        if linfo.get("type") != "PointLight":
            continue
        pt_count += 1
        ldata = bpy.data.lights.new(name=f"ScenePoint_{pt_count}", type="POINT")
        ldata.color = hex_to_linear_rgb(linfo.get("color", "#bfe3ff"))
        # Convert Three.js PointLight intensity heuristically to Cycles physical Watts
        zone = linfo.get("zone", "")
        three_int = float(linfo.get("intensity", 2.0))
        if zone == "city":
            # Clamp high WebGL decay=2 street PointLight intensities (~95) to realistic Cycles physical Watts
            ldata.energy = min(1600.0, three_int * 32.0)
            ldata.shadow_soft_size = 1.2
            city_point_lights.append((ldata, ldata.energy))
        elif zone == "plaza":
            ldata.energy = three_int * 1600.0
            ldata.shadow_soft_size = 1.6
        else:
            ldata.energy = three_int * 650.0
            ldata.shadow_soft_size = 0.8
        lobj = bpy.data.objects.new(name=f"ScenePoint_{pt_count}", object_data=ldata)
        lobj.location = three_to_blender(linfo.get("position", [0, 10, 0]))
        bpy.context.collection.objects.link(lobj)

    print(f"[render_poster] Created MoonSunKey + HeroCliffRakingKey + HeroRidgeRim + SkyBounceRim + PlazaMarbleBounce + {pt_count} PointLights")
    return {
        "sun_data": sun_data,
        "fill_data": fill_data,
        "bounce_data": bounce_data,
        "rake_data": rake_data,
        "rim_data": rim_data,
        "gorge_data": gorge_data,
        "last_data": last_data,
        "last_obj": last_obj,
        "goddess_lights": goddess_lights,
        "terrace_data": terrace_data,
        "spill_data": spill_data,
        "city_point_lights": city_point_lights,
    }


def setup_street_moonbeams(meta: dict):
    """Create narrow, shadow-casting Cycles SpotLights aligned strictly along MOON_DIR through
    the 4 finalized V4 Main Avenue torn canopy apertures (src/zones/city/layout.js, #165/#167:
    [-2.2, 0.8, 266], [4.2, 0.8, 276.5], [3.4, 0.8, 256], [2.8, 0.8, 206]) plus two gentle
    right-arcade hanging-lantern bounce lights so sculpted wooden eaves, petrified victims,
    wet puddles, and diagonal cool-silver volumetric shafts read crisply in `street_4k.png`.
    Disabled (0 W) on all non-street views!
    """
    moon = meta.get("moon", {})
    light_dir_three = moon.get("lightDir", [-0.426, 0.669, -0.609])
    lvec = Vector((float(light_dir_three[0]), float(light_dir_three[1]), float(light_dir_three[2]))).normalized()

    # Exact 4 finalized V4 Main Avenue moonbeam targets (clear of z=224 skybridge & shadow probes)
    beam_specs = [
        ("StreetMoonbeam_Near",  ( 4.2, 0.8, 276.5), 10.5, 130000.0),
        ("StreetMoonbeam_Hero",  (-2.2, 0.8, 266.0), 12.0, 175000.0),
        ("StreetMoonbeam_Mid",   ( 3.4, 0.8, 256.0), 10.5, 115000.0),
        ("StreetMoonbeam_Far",   ( 2.8, 0.8, 206.0), 11.0,  95000.0),
    ]
    beams = []
    for name, target_three, cone_deg, base_energy in beam_specs:
        src_three = (
            target_three[0] + lvec.x * 36.0,
            target_three[1] + lvec.y * 36.0,
            target_three[2] + lvec.z * 36.0,
        )
        data = bpy.data.lights.new(name=name, type="SPOT")
        data.color = hex_to_linear_rgb("#dce8ff", (0.76, 0.84, 1.0))
        data.energy = 0.0  # enabled strictly for view == 'street'
        data.spot_size = math.radians(cone_deg)
        data.spot_blend = 0.28
        data.shadow_soft_size = 0.12
        data.use_shadow = True

        obj = bpy.data.objects.new(name, data)
        src_bl = three_to_blender(src_three)
        tgt_bl = three_to_blender(target_three)
        obj.location = src_bl
        obj.rotation_euler = (tgt_bl - src_bl).normalized().to_track_quat("-Z", "Y").to_euler()
        bpy.context.collection.objects.link(obj)
        beams.append((data, base_energy))

    # Patch A (Street V6): 3-layer foreground practical chiaroscuro lighting rig anchored to
    # probed street geometry (east arcade x=+13.7, west shop x=-14.2, east hero lantern (9.55,5.2,290.6),
    # barrels/cart (9.0,0.74,295.6), upper canopy (-3.7,11.2,284.2)). Disabled (0 W) on non-street views!
    warm_rgb = {
        2200: (1.000, 0.262, 0.032),
        2300: (1.000, 0.289, 0.045),
        2400: (1.000, 0.316, 0.059),
        2500: (1.000, 0.344, 0.075),
        2600: (1.000, 0.372, 0.093),
    }

    def add_street_point(name, pos_three, watts, kelvin, radius):
        ldata = bpy.data.lights.new(name=name, type="POINT")
        ldata.color = warm_rgb[kelvin]
        ldata.energy = 0.0
        ldata.shadow_soft_size = radius
        ldata.use_shadow = True
        ldata.use_custom_distance = False
        lobj = bpy.data.objects.new(name, ldata)
        lobj.location = three_to_blender(pos_three)
        bpy.context.collection.objects.link(lobj)
        beams.append((ldata, float(watts)))
        return lobj

    def add_street_area(name, pos_three, target_three, watts, kelvin, width, height):
        ldata = bpy.data.lights.new(name=name, type="AREA")
        ldata.color = warm_rgb[kelvin]
        ldata.energy = 0.0
        ldata.shape = "RECTANGLE"
        ldata.size = width
        ldata.size_y = height
        ldata.use_shadow = True
        src_bl = three_to_blender(pos_three)
        tgt_bl = three_to_blender(target_three)
        aim = tgt_bl - src_bl
        lobj = bpy.data.objects.new(name, ldata)
        lobj.location = src_bl
        lobj.rotation_euler = aim.normalized().to_track_quat("-Z", "Y").to_euler()
        lobj.visible_camera = False
        bpy.context.collection.objects.link(lobj)
        beams.append((ldata, float(watts)))
        return lobj

    # Layer 1: Motivated practical lantern points (street-side offset so never occluded inside lantern shells)
    add_street_point("StreetPractical_EastHero",  ( 8.35, 4.90, 290.6), 580.0, 2400, 0.34)
    add_street_point("StreetPractical_EastMid",   ( 8.80, 4.60, 272.0), 340.0, 2400, 0.38)
    add_street_point("StreetPractical_WestNear",  (-8.60, 4.20, 286.0), 420.0, 2300, 0.36)
    add_street_point("StreetPractical_WestMid",   (-8.40, 4.20, 270.0), 280.0, 2400, 0.40)

    # Layer 2: Directional raking bounce area lights modeling east arcade lacquer, barrels/cart, and west shopfront
    add_street_area("StreetBounce_EastLacquer", ( 7.80, 3.80, 294.5), ( 13.70, 2.70, 291.5), 480.0, 2500, 2.60, 1.60)
    add_street_area("StreetBounce_CartBarrels", ( 6.20, 2.50, 297.2), (  8.80, 0.85, 293.5), 210.0, 2300, 1.80, 1.10)
    add_street_area("StreetBounce_WestShop",    (-7.20, 3.30, 286.0), (-14.20, 2.50, 280.0), 320.0, 2500, 2.80, 1.60)

    # Layer 3: Low-energy upward canopy under-bounce revealing sagging cloth ribs & folds
    add_street_area("StreetBounce_CanopyWest",  (-4.20, 4.80, 287.0), (-3.70, 11.20, 284.2), 180.0, 2600, 4.00, 2.80)
    add_street_area("StreetBounce_CanopyEast",  ( 5.00, 4.80, 281.0), ( 5.50, 11.00, 278.0), 110.0, 2600, 3.40, 2.40)

    return beams


def build_street_mist_volume(fog_scale: float = 1.0):
    """Build a compact local volumetric mist domain strictly inside the Main Avenue street canyon
    (Three.js x in [-16, 14], y in [-1, 18], z in [188, 294] -> Blender X in [-16, 14], Y in [-294, -188],
    Z in [-1, 18]). Kept completely outside the street camera (Y_bl=-300) and hidden on all non-street
    views so Cycles raymarches crisp diagonal moonbeam god-rays at fine 0.5 step-rate with zero box seams!
    """
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(-1.0, -241.0, 8.5))
    cube = bpy.context.active_object
    cube.name = "StreetMistVolume"
    cube.scale = (30.0, 106.0, 19.0)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    cube.display_type = "WIRE"
    cube.visible_diffuse = False
    cube.visible_glossy = False
    cube.visible_transmission = False
    cube.hide_render = True  # enabled strictly on view == 'street'

    mat = bpy.data.materials.new("StreetMistVolumeMat")
    mat.cycles.volume_step_rate = 1.8
    mat.cycles.volume_sampling = "DISTANCE"
    nt = mat.node_tree
    nodes = nt.nodes
    links = nt.links
    nodes.clear()

    out = nodes.new("ShaderNodeOutputMaterial")
    out.location = (920, 0)

    tc = nodes.new("ShaderNodeTexCoord")
    tc.location = (-1240, 220)
    sep_gen = nodes.new("ShaderNodeSeparateXYZ")
    sep_gen.location = (-1040, 220)
    links.new(tc.outputs["Generated"], sep_gen.inputs["Vector"])

    # Smooth feathering on all 3 axes (Generated 0..1 -> 0 at boundary, 1 in core) so box edges are invisible
    def feather_axis(sock, y_off):
        sub = nodes.new("ShaderNodeMath")
        sub.operation = "SUBTRACT"
        sub.inputs[1].default_value = 0.5
        sub.location = (-840, y_off)
        links.new(sock, sub.inputs[0])

        ab = nodes.new("ShaderNodeMath")
        ab.operation = "ABSOLUTE"
        ab.location = (-660, y_off)
        links.new(sub.outputs["Value"], ab.inputs[0])

        mr = nodes.new("ShaderNodeMapRange")
        mr.clamp = True
        mr.interpolation_type = "SMOOTHSTEP"
        mr.inputs["From Min"].default_value = 0.34
        mr.inputs["From Max"].default_value = 0.50
        mr.inputs["To Min"].default_value = 1.0
        mr.inputs["To Max"].default_value = 0.0
        mr.location = (-460, y_off)
        links.new(ab.outputs["Value"], mr.inputs["Value"])
        return mr.outputs["Result"]

    fx = feather_axis(sep_gen.outputs["X"], 420)
    fy = feather_axis(sep_gen.outputs["Y"], 200)
    fz = feather_axis(sep_gen.outputs["Z"], -20)

    fxy = nodes.new("ShaderNodeMath")
    fxy.operation = "MULTIPLY"
    fxy.location = (-220, 320)
    links.new(fx, fxy.inputs[0])
    links.new(fy, fxy.inputs[1])

    fxyz = nodes.new("ShaderNodeMath")
    fxyz.operation = "MULTIPLY"
    fxyz.location = (-40, 240)
    links.new(fxy.outputs["Value"], fxyz.inputs[0])
    links.new(fz, fxyz.inputs[1])

    # Patch E1: Streamlined wispy nocturnal rain-mist modulation (faster raymarch, identical crisp shafts)
    geom = nodes.new("ShaderNodeNewGeometry")
    geom.location = (-1040, -260)
    noise = nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 0.08
    noise.inputs["Detail"].default_value = 1.5
    noise.inputs["Roughness"].default_value = 0.50
    noise.location = (-780, -260)
    links.new(geom.outputs["Position"], noise.inputs["Vector"])

    n_map = nodes.new("ShaderNodeMapRange")
    n_map.clamp = True
    n_map.inputs["From Min"].default_value = 0.25
    n_map.inputs["From Max"].default_value = 0.78
    n_map.inputs["To Min"].default_value = 0.68
    n_map.inputs["To Max"].default_value = 1.38
    n_map.location = (-500, -260)
    links.new(noise.outputs["Fac"], n_map.inputs["Value"])

    dens_val = nodes.new("ShaderNodeValue")
    dens_val.outputs[0].default_value = 0.017 * fog_scale
    dens_val.location = (-220, -180)

    m1 = nodes.new("ShaderNodeMath")
    m1.operation = "MULTIPLY"
    m1.location = (140, 120)
    links.new(fxyz.outputs["Value"], m1.inputs[0])
    links.new(n_map.outputs["Result"], m1.inputs[1])

    m2 = nodes.new("ShaderNodeMath")
    m2.operation = "MULTIPLY"
    m2.location = (320, 60)
    links.new(m1.outputs["Value"], m2.inputs[0])
    links.new(dens_val.outputs[0], m2.inputs[1])

    vol = nodes.new("ShaderNodeVolumePrincipled")
    vol.location = (580, 0)
    vol.inputs["Color"].default_value = (0.64, 0.74, 0.90, 1.0)
    vol.inputs["Absorption Color"].default_value = (0.04, 0.055, 0.09, 1.0)
    vol.inputs["Anisotropy"].default_value = 0.64  # exact HG peak for street cos(theta)=+0.64!
    links.new(m2.outputs["Value"], vol.inputs["Density"])
    links.new(vol.outputs["Volume"], out.inputs["Volume"])

    cube.data.materials.append(mat)
    return {
        "cube": cube,
        "mat": mat,
        "vol": vol,
        "dens_val": dens_val,
    }


def build_height_fog_volume(fog_scale: float = 1.0):
    """
    Build a large volumetric Height-Fog + Moonlit Cloud-Sea + Layered Alpine Aerial-Perspective
    domain cube enveloping the valley, lower city, great stair, plaza, palace, and far northern peaks:
      - Layer 1: Sculpted billowing valley cloud sea (Z_bl < 125m), thinned over city center so
        晦城 lantern streets read clearly while luminous cloud banks fill the flanks & twin chasms,
        with physically motivated top-lit moonlight cloud-scatter glow on upper cloud crests!
      - Layer 2: Layered alpine aerial-perspective haze + progressive cool blue-silver airlight
        along receding mountain ridges (Y_bl = -200 -> +3400, Z_bl = 0..1050m) so each successive
        mountain range separates lighter and bluer while preserving starry night zenith!
    """
    # Covers X:[-3400,3400], Y_bl:[-2200,4600], Z_bl:[-60,1250] (encloses hero & all far north ranges!)
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, 1200.0, 595.0))
    cube = bpy.context.active_object
    cube.name = "HeightFogVolume"
    cube.scale = (6800.0, 6800.0, 1310.0)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    cube.display_type = "WIRE"
    # Only camera rays & shadow rays evaluate the volume (huge speedup on GPU, crisp god rays)
    cube.visible_diffuse = False
    cube.visible_glossy = False
    cube.visible_transmission = False

    mat = bpy.data.materials.new("HeightFogVolumeMat")
    mat.cycles.volume_step_rate = 10.0
    mat.cycles.volume_sampling = "DISTANCE"
    nt = mat.node_tree
    nodes = nt.nodes
    links = nt.links
    nodes.clear()

    out = nodes.new("ShaderNodeOutputMaterial")
    out.location = (980, 0)

    geom = nodes.new("ShaderNodeNewGeometry")
    geom.location = (-1420, 120)
    sep = nodes.new("ShaderNodeSeparateXYZ")
    sep.location = (-1200, 220)
    links.new(geom.outputs["Position"], sep.inputs["Vector"])

    # Patch 8A: Reversible per-view atmospheric depth direction (+1 north hero/plaza, -1 south stairsMid)
    depth_axis = nodes.new("ShaderNodeMath")
    depth_axis.operation = "MULTIPLY"
    depth_axis.inputs[1].default_value = 1.0
    depth_axis.location = (-960, -440)
    links.new(sep.outputs["Y"], depth_axis.inputs[0])

    # --- Layer 1: Billowing moonlit valley cloud sea (Z_bl < 126m) ---
    valley_falloff = nodes.new("ShaderNodeMapRange")
    valley_falloff.clamp = True
    valley_falloff.interpolation_type = "SMOOTHSTEP"
    valley_falloff.inputs["From Min"].default_value = 6.0
    valley_falloff.inputs["From Max"].default_value = 126.0
    valley_falloff.inputs["To Min"].default_value = 1.0
    valley_falloff.inputs["To Max"].default_value = 0.0
    valley_falloff.location = (-900, 320)
    links.new(sep.outputs["Z"], valley_falloff.inputs["Value"])

    valley_sq = nodes.new("ShaderNodeMath")
    valley_sq.operation = "MULTIPLY"
    valley_sq.location = (-680, 320)
    links.new(valley_falloff.outputs["Result"], valley_sq.inputs[0])
    links.new(valley_falloff.outputs["Result"], valley_sq.inputs[1])

    # Billowing 3D cloud-sea noise (stretched slightly horizontally for layered Huangshan cloud banks)
    cloud_map = nodes.new("ShaderNodeMapping")
    cloud_map.inputs["Scale"].default_value = (1.0, 1.0, 2.4)
    cloud_map.location = (-1200, -60)
    links.new(geom.outputs["Position"], cloud_map.inputs["Vector"])

    mist_noise = nodes.new("ShaderNodeTexNoise")
    mist_noise.inputs["Scale"].default_value = 0.0028
    mist_noise.inputs["Detail"].default_value = 3.2
    mist_noise.inputs["Roughness"].default_value = 0.58
    mist_noise.location = (-960, -60)
    links.new(cloud_map.outputs["Vector"], mist_noise.inputs["Vector"])

    mist_remap = nodes.new("ShaderNodeMapRange")
    mist_remap.clamp = True
    mist_remap.inputs["From Min"].default_value = 0.28
    mist_remap.inputs["From Max"].default_value = 0.78
    mist_remap.inputs["To Min"].default_value = 0.25
    mist_remap.inputs["To Max"].default_value = 1.65
    mist_remap.location = (-720, -60)
    links.new(mist_noise.outputs["Fac"], mist_remap.inputs["Value"])

    # Softly thin cloud sea over the core lower city (|X|<360, Y_bl in [-760, -140]) so 晦城
    # roofs & warm lantern avenues stay readable through mist while rich clouds billow around flanks!
    abs_x = nodes.new("ShaderNodeMath")
    abs_x.operation = "ABSOLUTE"
    abs_x.location = (-960, 560)
    links.new(sep.outputs["X"], abs_x.inputs[0])

    city_clear_min_val = nodes.new("ShaderNodeValue")
    city_clear_min_val.outputs[0].default_value = 0.28
    city_clear_min_val.location = (-960, 720)

    city_x_clear = nodes.new("ShaderNodeMapRange")
    city_x_clear.clamp = True
    city_x_clear.interpolation_type = "SMOOTHSTEP"
    city_x_clear.inputs["From Min"].default_value = 260.0
    city_x_clear.inputs["From Max"].default_value = 500.0
    city_x_clear.inputs["To Max"].default_value = 1.0
    city_x_clear.location = (-720, 560)
    links.new(abs_x.outputs["Value"], city_x_clear.inputs["Value"])
    links.new(city_clear_min_val.outputs[0], city_x_clear.inputs["To Min"])

    city_y_clear = nodes.new("ShaderNodeMapRange")
    city_y_clear.clamp = True
    city_y_clear.interpolation_type = "SMOOTHSTEP"
    city_y_clear.inputs["From Min"].default_value = -160.0
    city_y_clear.inputs["From Max"].default_value = 40.0
    city_y_clear.inputs["To Min"].default_value = 0.0
    city_y_clear.inputs["To Max"].default_value = 1.0
    city_y_clear.location = (-720, 740)
    links.new(sep.outputs["Y"], city_y_clear.inputs["Value"])

    city_cloud_mask = nodes.new("ShaderNodeMath")
    city_cloud_mask.operation = "MAXIMUM"
    city_cloud_mask.location = (-480, 620)
    links.new(city_x_clear.outputs["Result"], city_cloud_mask.inputs[0])
    links.new(city_y_clear.outputs["Result"], city_cloud_mask.inputs[1])

    valley_mod = nodes.new("ShaderNodeMath")
    valley_mod.operation = "MULTIPLY"
    valley_mod.location = (-440, 220)
    links.new(valley_sq.outputs["Value"], valley_mod.inputs[0])
    links.new(mist_remap.outputs["Result"], valley_mod.inputs[1])

    valley_carved = nodes.new("ShaderNodeMath")
    valley_carved.operation = "MULTIPLY"
    valley_carved.location = (-240, 220)
    links.new(valley_mod.outputs["Value"], valley_carved.inputs[0])
    links.new(city_cloud_mask.outputs["Value"], valley_carved.inputs[1])

    valley_dens_val = nodes.new("ShaderNodeValue")
    valley_dens_val.outputs[0].default_value = 0.0020 * fog_scale
    valley_dens_val.location = (-240, 420)

    valley_dens = nodes.new("ShaderNodeMath")
    valley_dens.operation = "MULTIPLY"
    valley_dens.location = (-40, 240)
    links.new(valley_carved.outputs["Value"], valley_dens.inputs[0])
    links.new(valley_dens_val.outputs[0], valley_dens.inputs[1])

    # --- Layer 2: Layered Alpine Aerial Perspective (progressive mountain-layer separation!) ---
    haze_elev = nodes.new("ShaderNodeMapRange")
    haze_elev.clamp = True
    haze_elev.interpolation_type = "SMOOTHSTEP"
    haze_elev.inputs["From Min"].default_value = 40.0
    haze_elev.inputs["From Max"].default_value = 820.0
    haze_elev.inputs["To Min"].default_value = 1.0
    haze_elev.inputs["To Max"].default_value = 0.0
    haze_elev.location = (-720, -300)
    links.new(sep.outputs["Z"], haze_elev.inputs["Value"])

    # Northward depth ramp (Y_bl: -200 stair foot -> +3200 far mountain peaks)
    north_depth = nodes.new("ShaderNodeMapRange")
    north_depth.clamp = True
    north_depth.interpolation_type = "SMOOTHSTEP"
    north_depth.inputs["From Min"].default_value = -250.0
    north_depth.inputs["From Max"].default_value = 3000.0
    north_depth.inputs["To Min"].default_value = 0.0
    north_depth.inputs["To Max"].default_value = 1.0
    north_depth.location = (-720, -520)
    links.new(depth_axis.outputs["Value"], north_depth.inputs["Value"])

    haze_base_val = nodes.new("ShaderNodeValue")
    haze_base_val.outputs[0].default_value = 0.00014 * fog_scale
    haze_base_val.location = (-480, -240)

    haze_far_val = nodes.new("ShaderNodeValue")
    haze_far_val.outputs[0].default_value = 0.0
    haze_far_val.location = (-480, -440)

    haze_far_mul = nodes.new("ShaderNodeMath")
    haze_far_mul.operation = "MULTIPLY"
    haze_far_mul.location = (-260, -460)
    links.new(north_depth.outputs["Result"], haze_far_mul.inputs[0])
    links.new(haze_far_val.outputs[0], haze_far_mul.inputs[1])

    haze_sum = nodes.new("ShaderNodeMath")
    haze_sum.operation = "ADD"
    haze_sum.location = (-80, -320)
    links.new(haze_base_val.outputs[0], haze_sum.inputs[0])
    links.new(haze_far_mul.outputs["Value"], haze_sum.inputs[1])

    haze_dens = nodes.new("ShaderNodeMath")
    haze_dens.operation = "MULTIPLY"
    haze_dens.location = (100, -240)
    links.new(haze_elev.outputs["Result"], haze_dens.inputs[0])
    links.new(haze_sum.outputs["Value"], haze_dens.inputs[1])

    total_dens = nodes.new("ShaderNodeMath")
    total_dens.operation = "ADD"
    total_dens.location = (280, 120)
    links.new(valley_dens.outputs["Value"], total_dens.inputs[0])
    links.new(haze_dens.outputs["Value"], total_dens.inputs[1])

    # --- Layer 3: Single-pass top-lit cloud-sea moonlight scatter + receding mountain airlight ---
    # Simulates real lunar multi-scattering on upper cloud-sea crests (Z_bl 28..122m) & alpine airlight
    # across receding mountain layers without expensive volume bounces!
    cloud_top_band = nodes.new("ShaderNodeMapRange")
    cloud_top_band.clamp = True
    cloud_top_band.interpolation_type = "SMOOTHSTEP"
    cloud_top_band.inputs["From Min"].default_value = 18.0
    cloud_top_band.inputs["From Max"].default_value = 82.0
    cloud_top_band.inputs["To Min"].default_value = 0.25
    cloud_top_band.inputs["To Max"].default_value = 1.0
    cloud_top_band.location = (-480, -720)
    links.new(sep.outputs["Z"], cloud_top_band.inputs["Value"])

    cloud_top_mod = nodes.new("ShaderNodeMath")
    cloud_top_mod.operation = "MULTIPLY"
    cloud_top_mod.location = (-240, -720)
    links.new(valley_carved.outputs["Value"], cloud_top_mod.inputs[0])
    links.new(cloud_top_band.outputs["Result"], cloud_top_mod.inputs[1])

    cloud_glow_val = nodes.new("ShaderNodeValue")
    cloud_glow_val.outputs[0].default_value = 0.0
    cloud_glow_val.location = (-240, -900)

    cloud_emit = nodes.new("ShaderNodeMath")
    cloud_emit.operation = "MULTIPLY"
    cloud_emit.location = (-20, -760)
    links.new(cloud_top_mod.outputs["Value"], cloud_emit.inputs[0])
    links.new(cloud_glow_val.outputs[0], cloud_emit.inputs[1])

    # Progressive receding mountain-layer cool blue-silver airlight (rises northward behind stair/palace)
    airlight_elev = nodes.new("ShaderNodeMapRange")
    airlight_elev.clamp = True
    airlight_elev.interpolation_type = "SMOOTHSTEP"
    airlight_elev.inputs["From Min"].default_value = 80.0
    airlight_elev.inputs["From Max"].default_value = 720.0
    airlight_elev.inputs["To Min"].default_value = 1.0
    airlight_elev.inputs["To Max"].default_value = 0.0
    airlight_elev.location = (-480, -1080)
    links.new(sep.outputs["Z"], airlight_elev.inputs["Value"])

    airlight_depth = nodes.new("ShaderNodeMapRange")
    airlight_depth.clamp = True
    airlight_depth.interpolation_type = "SMOOTHSTEP"
    airlight_depth.inputs["From Min"].default_value = 80.0
    airlight_depth.inputs["From Max"].default_value = 2600.0
    airlight_depth.inputs["To Min"].default_value = 0.0
    airlight_depth.inputs["To Max"].default_value = 1.0
    airlight_depth.location = (-480, -1260)
    links.new(depth_axis.outputs["Value"], airlight_depth.inputs["Value"])

    airlight_mask = nodes.new("ShaderNodeMath")
    airlight_mask.operation = "MULTIPLY"
    airlight_mask.location = (-240, -1140)
    links.new(airlight_elev.outputs["Result"], airlight_mask.inputs[0])
    links.new(airlight_depth.outputs["Result"], airlight_mask.inputs[1])

    airlight_val = nodes.new("ShaderNodeValue")
    airlight_val.outputs[0].default_value = 0.0
    airlight_val.location = (-240, -1320)

    airlight_emit = nodes.new("ShaderNodeMath")
    airlight_emit.operation = "MULTIPLY"
    airlight_emit.location = (-20, -1160)
    links.new(airlight_mask.outputs["Value"], airlight_emit.inputs[0])
    links.new(airlight_val.outputs[0], airlight_emit.inputs[1])

    total_emit = nodes.new("ShaderNodeMath")
    total_emit.operation = "ADD"
    total_emit.location = (280, -840)
    links.new(cloud_emit.outputs["Value"], total_emit.inputs[0])
    links.new(airlight_emit.outputs["Value"], total_emit.inputs[1])

    # Principled Volume with desaturated silver-blue moonlight scatter + forward Mie anisotropy (god rays!)
    vol = nodes.new("ShaderNodeVolumePrincipled")
    vol.location = (620, 0)
    vol.inputs["Color"].default_value = (0.58, 0.64, 0.74, 1.0)
    vol.inputs["Absorption Color"].default_value = (0.04, 0.055, 0.085, 1.0)
    vol.inputs["Anisotropy"].default_value = 0.62
    vol.inputs["Emission Color"].default_value = hex_to_linear_rgba("#8fb0dc", 1.0)
    links.new(total_dens.outputs["Value"], vol.inputs["Density"])
    links.new(total_emit.outputs["Value"], vol.inputs["Emission Strength"])
    links.new(vol.outputs["Volume"], out.inputs["Volume"])

    cube.data.materials.append(mat)
    return {
        "cube": cube,
        "mat": mat,
        "vol": vol,
        "valley_dens_val": valley_dens_val,
        "city_clear_min_val": city_clear_min_val,
        "haze_base_val": haze_base_val,
        "haze_far_val": haze_far_val,
        "cloud_glow_val": cloud_glow_val,
        "airlight_val": airlight_val,
        "depth_axis": depth_axis,
        "north_depth": north_depth,
        "airlight_depth": airlight_depth,
    }


def poster_surface_probe(scene, camera, u: float, v: float):
    """Patch 4A: Raycast normalized poster coordinates (u: 0..1 L->R, v: 0..1 T->B)."""
    frame = camera.data.view_frame(scene=scene)
    xmin = min(p.x for p in frame)
    xmax = max(p.x for p in frame)
    ymin = min(p.y for p in frame)
    ymax = max(p.y for p in frame)
    local_ray = Vector((
        xmin + (xmax - xmin) * float(u),
        ymax - (ymax - ymin) * float(v),
        frame[0].z,
    ))
    origin = camera.matrix_world.translation.copy()
    direction = (camera.matrix_world.to_3x3() @ local_ray).normalized()
    depsgraph = bpy.context.evaluated_depsgraph_get()
    for _ in range(12):
        hit, location, normal, face_index, evaluated, _matrix = scene.ray_cast(
            depsgraph, origin, direction, distance=camera.data.clip_end
        )
        if not hit or evaluated is None:
            return None
        obj = evaluated.original
        if (
            obj.hide_render
            or obj.name.startswith("HeightFogVolume")
            or obj.name.startswith("StreetMistVolume")
            or obj.name.startswith("HeroMoon")
        ):
            origin = location + direction * 0.05
            continue
        if evaluated.type != "MESH":
            return None
        polygons = evaluated.data.polygons
        if face_index < 0 or face_index >= len(polygons):
            return None
        slot_index = polygons[face_index].material_index
        mat = obj.material_slots[slot_index].material if slot_index < len(obj.material_slots) else None
        return {
            "object": obj,
            "material": mat,
            "slot": slot_index,
            "location": location.copy(),
            "normal": normal.copy(),
        }
    return None


def inspect_poster_surfaces(scene, camera, vname: str, meta: dict):
    """Patch 4A: Probe key poster targets to verify exact geometry hits & anchor stairsMid bounce."""
    probes = {
        "hero": [
            ("west_slope", 0.185, 0.515),
            ("east_slope", 0.790, 0.515),
        ],
        "plazaTele": [
            ("west_peak_A", 0.015, 0.505),
            ("west_peak_B", 0.052, 0.558),
            ("west_eave_A", 0.050, 0.750),
            ("main_roof",   0.585, 0.480),
        ],
        "stairsMid": [
            ("last_one_torso", 0.570, 0.730),
            ("last_one_arm",   0.610, 0.785),
        ],
    }
    bpy.context.view_layer.update()
    found = {}
    for label, u, v in probes.get(vname, []):
        hit = poster_surface_probe(scene, camera, u, v)
        if hit is None:
            continue
        found[label] = hit
        obj = hit["object"]
        mat = hit["material"]
        print(f"[poster_probe] {vname}/{label}: obj={obj.name!r} mat={mat.name if mat else None!r}")
    return found


def lower_west_peak_crests(scene, camera, object_names):
    """Patch 4D: Localized telephoto skyline correction strictly on verified background terrain
    (mp_terrain_2_mountainMassif) to hide the 2 flat-shaded west triangles at u=0..8% in plazaTele;
    returns exact vertex restoration data for any subsequent view.
    """
    bpy.context.view_layer.update()
    frame = camera.data.view_frame(scene=scene)
    xmin = min(p.x for p in frame)
    xmax = max(p.x for p in frame)
    ymin = min(p.y for p in frame)
    ymax = max(p.y for p in frame)
    plane_z = frame[0].z
    cam_inv = camera.matrix_world.inverted()
    restore = []

    def smooth01(t):
        t = max(0.0, min(1.0, t))
        return t * t * (3.0 - 2.0 * t)

    for name in sorted(set(object_names)):
        obj = scene.objects.get(name)
        if obj is None or obj.type != "MESH":
            continue
        if obj.data.users > 1:
            obj.data = obj.data.copy()
        mesh = obj.data
        obj_inv = obj.matrix_world.inverted()
        edits = []
        for vertex in mesh.vertices:
            world = obj.matrix_world @ vertex.co
            local_view = cam_inv @ world
            if local_view.z >= -0.5:
                continue
            fac = plane_z / local_view.z
            u = (local_view.x * fac - xmin) / (xmax - xmin)
            v = (ymax - local_view.y * fac) / (ymax - ymin)
            if not (-0.10 < u < 0.125 and 0.34 < v < 0.72):
                continue
            edge = 1.0 - smooth01((u - 0.070) / 0.055)
            top = smooth01((v - 0.34) / 0.10)
            bottom = 1.0 - smooth01((v - 0.58) / 0.14)
            weight = edge * top * bottom
            if weight < 0.001:
                continue
            camera_height = (ymax - ymin) * abs(local_view.z / plane_z)
            lowering = min(145.0, camera_height * 0.115) * weight
            edits.append((vertex.index, vertex.co.copy()))
            world.z -= lowering
            vertex.co = obj_inv @ world
        if edits:
            mesh.update()
            restore.append((mesh, edits))
            print(f"[terrain] Telephoto crest adjustment: {obj.name!r}, {len(edits)} vertices")
    bpy.context.view_layer.update()
    return restore


def restore_poster_vertices(restore):
    for mesh, edits in restore:
        for index, original_co in edits:
            mesh.vertices[index].co = original_co
        mesh.update()
    if restore:
        bpy.context.view_layer.update()


def apply_view_lighting_grade(
    scene,
    vname: str,
    mat_handles: dict,
    world_handles: dict,
    light_handles: dict,
    vol_handles: dict | None,
    comp_handles: dict,
    base_exposure: float,
    base_fog_scale: float,
    base_glare: float,
):
    """Apply tailored per-view cinematic moonlight lighting, atmosphere, and AgX cold silver grade
    (preserving plazaTele's verified baseline while elevating hero & stairsMid drama and readability).
    """
    sun_data = light_handles["sun_data"]
    fill_data = light_handles["fill_data"]
    bounce_data = light_handles["bounce_data"]
    rake_data = light_handles["rake_data"]
    rim_data = light_handles["rim_data"]
    city_pts = light_handles["city_point_lights"]

    glare = comp_handles["glare"]
    cb = comp_handles["cb"]

    # Defaults (exact verified plazaTele baseline)
    exposure = base_exposure
    sun_energy = 4.6
    sun_angle_deg = 2.0
    fill_energy = 0.14
    fill_hex = "#2a3548"
    bounce_energy = 42000.0
    rake_energy = 0.0
    rim_energy = 0.0
    city_pt_mult = 1.0
    warm_lantern_mult = 1.0
    city_win_mult = 1.0
    city_albedo_val = 1.0

    # World sky defaults
    bg_cam_str = 1.15
    bg_lit_str = 0.08
    upper_glow = 0.0
    cloud_veil = 1.0
    star_fac = 0.85
    star_elev_min = 0.06

    # Volume defaults
    valley_d = 0.0020 * base_fog_scale
    city_clear_min = 0.28
    haze_b = 0.00014 * base_fog_scale
    haze_f = 0.0
    cloud_glow = 0.0
    airlight = 0.0
    vol_aniso = 0.62
    vol_color = (0.58, 0.62, 0.70, 1.0)
    vol_step_scene = 8.0
    vol_step_mat = 10.0

    # Compositor AgX cold silver grade defaults (R <= G < B -> strictly zero pink cast)
    glare_str = base_glare
    lift_rgba = (0.925, 0.945, 0.985, 1.0)
    gamma_rgba = (0.988, 0.994, 1.004, 1.0)
    gain_rgba = (1.00, 1.00, 1.008, 1.0)

    if vname == "hero":
        # Brooding nocturnal silver-moonlight + low raking west-NW cliff side-key + cool ridge rim
        # + top-lit billowing valley cloud sea + subtle receding mountain-layer atmospheric depth
        # + rich warm amber city lantern avenues against a deep obsidian starry night sky!
        exposure = base_exposure + 0.12
        sun_energy = 5.6
        sun_angle_deg = 1.5
        rake_energy = 2.05
        rim_energy = 0.48
        fill_energy = 0.17
        fill_hex = "#354763"
        bounce_energy = 48000.0
        city_pt_mult = 1.25
        warm_lantern_mult = 2.20
        city_win_mult = 2.00
        city_albedo_val = 0.88

        bg_cam_str = 1.15
        bg_lit_str = 0.08
        upper_glow = 0.06
        cloud_veil = 1.25
        star_fac = 0.92
        star_elev_min = 0.06

        valley_d = 0.0028 * base_fog_scale
        city_clear_min = 0.25
        haze_b = 0.00012 * base_fog_scale
        haze_f = 0.00016 * base_fog_scale
        cloud_glow = 0.00055 * base_fog_scale
        airlight = 0.000018 * base_fog_scale
        vol_aniso = 0.68
        vol_color = (0.56, 0.64, 0.78, 1.0)

        glare_str = max(base_glare, 0.24)
        lift_rgba = (0.930, 0.948, 0.988, 1.0)
        gamma_rgba = (1.004, 1.012, 1.028, 1.0)
        gain_rgba = (1.00, 1.00, 1.010, 1.0)

    elif vname == "stairsMid":
        # Climber-anchored cand_a6 (The Last One gripping Moon Plaza lip): balanced +0.55 EV lift
        # (+0.80 EV total) so his sculpted stone arm & fingers stay crisp & unclipped while casting
        # razor-sharp shadows down the 400 steps; blazing 1,334 warm amber 晦城 lantern avenues in
        # the dark shrouded valley below + moody silver-indigo nocturnal glow at top of frame!
        exposure = base_exposure + 0.55
        sun_energy = 5.4
        sun_angle_deg = 0.75
        rake_energy = 0.0
        rim_energy = 0.0
        fill_energy = 0.24
        fill_hex = "#364a68"
        bounce_energy = 0.0
        city_pt_mult = 1.40
        warm_lantern_mult = 2.40
        city_win_mult = 2.20
        city_albedo_val = 0.52

        bg_cam_str = 1.15
        bg_lit_str = 0.095
        upper_glow = 0.54
        cloud_veil = 1.32
        star_fac = 1.18
        star_elev_min = 0.012

        valley_d = 0.0014 * base_fog_scale
        city_clear_min = 0.30
        haze_b = 0.00012 * base_fog_scale
        haze_f = 0.00011 * base_fog_scale
        cloud_glow = 0.00025 * base_fog_scale
        airlight = 0.000006 * base_fog_scale
        vol_aniso = 0.60
        vol_color = (0.50, 0.56, 0.68, 1.0)

        glare_str = max(base_glare, 0.26)
        lift_rgba = (0.928, 0.946, 0.986, 1.0)
        gamma_rgba = (1.002, 1.010, 1.024, 1.0)
        gain_rgba = (1.00, 1.00, 1.008, 1.0)

    elif vname == "street":
        # Patch D (Street V6): Cold moonlight shafts stay dominant while the 3-layer warm
        # practical rig reveals east arcade lacquer, barrels/cart, west shopfront & oiled canopies!
        exposure = base_exposure + 0.12
        sun_energy = 3.6
        sun_angle_deg = 0.45
        rake_energy = 0.0
        rim_energy = 0.0
        fill_energy = 0.19
        fill_hex = "#384963"
        bounce_energy = 0.0
        city_pt_mult = 0.52
        warm_lantern_mult = 0.20
        city_win_mult = 1.12
        city_albedo_val = 0.98

        bg_cam_str = 1.08
        bg_lit_str = 0.085
        upper_glow = 0.08
        cloud_veil = 1.10
        star_fac = 0.75
        star_elev_min = 0.04

        valley_d = 0.0012 * base_fog_scale
        city_clear_min = 0.45
        haze_b = 0.00004 * base_fog_scale
        haze_f = 0.0
        cloud_glow = 0.0
        airlight = 0.0
        vol_aniso = 0.64
        vol_color = (0.58, 0.68, 0.84, 1.0)
        vol_step_scene = 1.5
        vol_step_mat = 10.0

        glare_str = max(base_glare, 0.18)
        lift_rgba = (0.958, 0.969, 0.990, 1.0)
        gamma_rgba = (1.000, 1.006, 1.014, 1.0)
        gain_rgba = (1.000, 1.000, 1.006, 1.0)

    elif vname == "palace":
        # V7 3/4 diagonal architectural portrait of 广寒宫: crisp chiselled Hanbaiyu Sumeru reliefs,
        # moonlit podium top deck (PalaceTerraceFill), warm-celadon interior doorway spill,
        # dusty-cinnabar columns & 青绿彩画 斗拱 brackets, glazed double-eave roof + colossal moon!
        exposure = base_exposure + 0.12
        sun_energy = 5.0
        sun_angle_deg = 1.4
        rake_energy = 0.0
        rim_energy = 0.0
        fill_energy = 0.28
        fill_hex = "#3a4d6d"
        bounce_energy = 62000.0
        city_pt_mult = 1.0
        warm_lantern_mult = 1.0
        city_win_mult = 1.0
        city_albedo_val = 1.0

        bg_cam_str = 1.15
        bg_lit_str = 0.16
        upper_glow = 0.04
        cloud_veil = 1.15
        star_fac = 0.92
        star_elev_min = 0.05

        valley_d = 0.0014 * base_fog_scale
        city_clear_min = 0.30
        haze_b = 0.00006 * base_fog_scale
        haze_f = 0.0
        cloud_glow = 0.0
        airlight = 0.0
        vol_aniso = 0.62
        vol_color = (0.58, 0.64, 0.74, 1.0)

        glare_str = max(base_glare, 0.22)
        lift_rgba = (0.928, 0.946, 0.986, 1.0)
        gamma_rgba = (0.994, 1.000, 1.010, 1.0)
        gain_rgba = (1.00, 1.00, 1.008, 1.0)

    elif vname == "goddess":
        # V7 Hero Moon Goddess V5 intimate f/2.2 shallow-DoF cinema portrait: full authored 1024px PBR
        # atlas (ink-black hair, satin porcelain skin, chased silver filigree, celadon 月玦 glow)
        # w/ creamy out-of-focus 广寒宫 sanctum & moonlit podium bokeh behind her!
        exposure = base_exposure - 0.08
        sun_energy = 2.4
        sun_angle_deg = 2.6
        rake_energy = 0.0
        rim_energy = 0.0
        fill_energy = 0.18
        fill_hex = "#364864"
        bounce_energy = 26000.0
        city_pt_mult = 1.0
        warm_lantern_mult = 1.0
        city_win_mult = 1.0
        city_albedo_val = 1.0

        bg_cam_str = 1.10
        bg_lit_str = 0.12
        upper_glow = 0.02
        cloud_veil = 1.0
        star_fac = 0.85
        star_elev_min = 0.06

        # Ultra-clean air at 3 m portrait distance so porcelain skin & silk embroidery stay tack-sharp
        valley_d = 0.0
        city_clear_min = 0.30
        haze_b = 0.00002 * base_fog_scale
        haze_f = 0.0
        cloud_glow = 0.0
        airlight = 0.0
        vol_aniso = 0.60
        vol_color = (0.58, 0.64, 0.74, 1.0)

        glare_str = max(base_glare, 0.18)
        lift_rgba = (0.942, 0.952, 0.982, 1.0)
        gamma_rgba = (0.996, 1.000, 1.008, 1.0)
        gain_rgba = (1.00, 1.00, 1.006, 1.0)

    # Apply scene exposure & lighting
    scene.view_settings.exposure = exposure
    scene.cycles.volume_step_rate = vol_step_scene
    sun_data.energy = sun_energy
    sun_data.angle = math.radians(sun_angle_deg)
    fill_data.energy = fill_energy
    fill_data.color = hex_to_linear_rgb(fill_hex, (0.08, 0.11, 0.18))
    bounce_data.energy = bounce_energy
    rake_data.energy = rake_energy
    rim_data.energy = rim_energy
    light_handles["gorge_data"].energy = 95000.0 if vname == "hero" else 0.0
    light_handles["last_data"].energy = 16.0 if vname == "stairsMid" else 0.0
    light_handles["terrace_data"].energy = 15000.0 if vname == "palace" else (6500.0 if vname == "goddess" else 0.0)
    light_handles["spill_data"].energy = 7500.0 if vname == "palace" else (2800.0 if vname == "goddess" else 0.0)
    for gdata, base_e in light_handles.get("goddess_lights", []):
        gdata.energy = base_e if vname == "goddess" else 0.0
    street_beams = light_handles.get("street_beams", [])
    beam_total = 0.0
    for bdata, base_e in street_beams:
        e = base_e if vname == "street" else 0.0
        bdata.energy = e
        beam_total += e
    for ldata, base_e in city_pts:
        ldata.energy = base_e * city_pt_mult

    # Apply per-view material adjustments (warm city lanterns, windows, dark city albedo)
    for bsdf, base_s, _sub in mat_handles.get("warm_lanterns", []):
        bsdf.inputs["Emission Strength"].default_value = base_s * warm_lantern_mult
    for bsdf, base_s in mat_handles.get("city_windows", []):
        bsdf.inputs["Emission Strength"].default_value = base_s * city_win_mult
    for hsv in mat_handles.get("city_dark_nodes", []):
        hsv.inputs["Value"].default_value = city_albedo_val

    # Patch 3A: Restrained glazed palace roof + calmed side-corridor eave on plazaTele & palace
    tele = vname in ("plazaTele", "palace")
    for roof_bsdf, roof_range, roof_bump, has_norm, coat_val, corr_en in mat_handles.get("palace_roofs", []):
        roof_range.inputs["To Min"].default_value = 0.235 if tele else 0.15
        roof_range.inputs["To Max"].default_value = 0.405 if tele else 0.34
        roof_bsdf.inputs["Specular IOR Level"].default_value = 0.48 if tele else 0.62
        coat_val.outputs[0].default_value = 0.29 if tele else 0.52
        roof_bsdf.inputs["Coat Roughness"].default_value = 0.245 if tele else 0.14
        roof_bump.inputs["Distance"].default_value = 0.065 if tele else 0.08
        roof_bump.inputs["Strength"].default_value = (
            (0.105 if has_norm else 0.235) if tele else (0.12 if has_norm else 0.28)
        )
        corr_en.outputs[0].default_value = 1.0 if tele else 0.0

    # Patch C4: Street-only oiled-cloth canopy reflectance & sheen (MUST run AFTER city_dark_nodes!)
    for canopy in mat_handles.get("street_canopies", []):
        cloth_bsdf = canopy["bsdf"]
        cloth_hsv = canopy["hsv"]
        awning = canopy["awning"]
        if vname == "street":
            cloth_hsv.inputs["Value"].default_value = 1.0
            gain = 7.0 if awning else 6.0
            canopy["gain_socket"].default_value = (gain, gain, gain, 1.0)
            cloth_bsdf.inputs["Roughness"].default_value = 0.49 if awning else 0.72
            cloth_bsdf.inputs["Specular IOR Level"].default_value = 0.32 if awning else 0.26
            cloth_bsdf.inputs["Coat Weight"].default_value = 0.10 if awning else 0.035
            cloth_bsdf.inputs["Coat Roughness"].default_value = 0.36 if awning else 0.48
            cloth_bsdf.inputs["Sheen Weight"].default_value = 0.055 if awning else 0.12
        else:
            cloth_hsv.inputs["Value"].default_value = city_albedo_val
            canopy["gain_socket"].default_value = (1.0, 1.0, 1.0, 1.0)
            cloth_bsdf.inputs["Roughness"].default_value = canopy["rough"]
            cloth_bsdf.inputs["Specular IOR Level"].default_value = canopy["spec"]
            cloth_bsdf.inputs["Coat Weight"].default_value = canopy["coat"]
            cloth_bsdf.inputs["Coat Roughness"].default_value = canopy["coat_rough"]
            cloth_bsdf.inputs["Sheen Weight"].default_value = canopy["sheen"]

    # Apply world sky tuning
    world_handles["bg_cam"].inputs["Strength"].default_value = bg_cam_str
    world_handles["bg_lit"].inputs["Strength"].default_value = bg_lit_str
    world_handles["upper_glow_val"].outputs[0].default_value = upper_glow
    world_handles["cloud_fac_val"].outputs[0].default_value = cloud_veil
    world_handles["add_stars"].inputs["Factor"].default_value = star_fac
    world_handles["elev_mask"].inputs["From Min"].default_value = star_elev_min
    world_handles["elev_mask"].inputs["From Max"].default_value = 0.16 if vname == "stairsMid" else 0.30

    # Apply height-fog / cloud-sea / aerial-perspective volume tuning
    if vol_handles is not None:
        south_view = (vname == "stairsMid")
        vol_handles["depth_axis"].inputs[1].default_value = -1.0 if south_view else 1.0
        vol_handles["north_depth"].inputs["From Min"].default_value = 450.0 if south_view else -250.0
        vol_handles["north_depth"].inputs["From Max"].default_value = 1950.0 if south_view else 3000.0
        vol_handles["airlight_depth"].inputs["From Min"].default_value = 650.0 if south_view else 80.0
        vol_handles["airlight_depth"].inputs["From Max"].default_value = 2100.0 if south_view else 2600.0

        vol_handles["mat"].cycles.volume_step_rate = vol_step_mat
        vol_handles["valley_dens_val"].outputs[0].default_value = valley_d
        vol_handles["city_clear_min_val"].outputs[0].default_value = city_clear_min
        vol_handles["haze_base_val"].outputs[0].default_value = haze_b
        vol_handles["haze_far_val"].outputs[0].default_value = haze_f
        vol_handles["cloud_glow_val"].outputs[0].default_value = cloud_glow
        vol_handles["airlight_val"].outputs[0].default_value = airlight
        vol_handles["vol"].inputs["Anisotropy"].default_value = vol_aniso
        vol_handles["vol"].inputs["Color"].default_value = vol_color
        street_mist = vol_handles.get("street_mist")
        if street_mist is not None:
            street_mist["cube"].hide_render = (vname != "street")

    # Apply compositor cold silver AgX grade
    set_input(glare, "Strength", glare_str)
    set_input(glare, "Tint", (0.96, 0.98, 1.0, 1.0))
    set_input(cb, "Lift", lift_rgba, socket_type="RGBA")
    set_input(cb, "Gamma", gamma_rgba, socket_type="RGBA")
    set_input(cb, "Gain", gain_rgba, socket_type="RGBA")

    print(
        f"[render_poster] View grade '{vname}': exposure={exposure:+.2f} EV, "
        f"MoonSun={sun_energy:.1f} ({sun_angle_deg:.2f}°), Rake={rake_energy:.1f}, Rim={rim_energy:.2f}, "
        f"streetBeams={beam_total:.0f}W, warmLantern×{warm_lantern_mult:.2f}, cityVal={city_albedo_val:.2f}, upperGlow={upper_glow:.2f}"
    )


def apply_eclipse_grade(
    scene,
    world_handles: dict,
    light_handles: dict,
    vol_handles: dict | None,
    comp_handles: dict,
    base_exposure: float,
    base_fog_scale: float,
    base_glare: float,
):
    """Patch 12A: Apply the 血月 · 月蚀 Blood Moon Eclipse look AFTER the standard hero grade.
    Preserves hero camera, warm golden-amber 晦城 lanterns, and cool starfield contrast while
    transforming lunar key, cliff rake, ridge rim, cloud sea, and compositor into incandescent
    copper-crimson vs deep obsidian-violet shadows (never a flat red filter!).
    """
    scene.view_settings.exposure = base_exposure + 0.20

    # Copper-crimson Blood Moon key
    sun = light_handles["sun_data"]
    sun.color = hex_to_linear_rgb("#ff9062", (1.0, 0.279, 0.122))
    sun.energy = 5.9
    sun.angle = math.radians(1.65)

    # Obsidian violet-burgundy ambient shadow fill
    fill = light_handles["fill_data"]
    fill.color = hex_to_linear_rgb("#493044", (0.067, 0.030, 0.058))
    fill.energy = 0.19

    # Copper-terracotta cliff rake + desaturated rose-violet ridge rim
    rake = light_handles["rake_data"]
    rake.color = hex_to_linear_rgb("#e87a58", (0.81, 0.19, 0.095))
    rake.energy = 2.15

    rim = light_handles["rim_data"]
    rim.color = hex_to_linear_rgb("#9c6382", (0.33, 0.125, 0.225))
    rim.energy = 0.56

    # Cool pearl-rose palace bounce + violet-slate gorge fill for tonal temperature separation
    bounce = light_handles["bounce_data"]
    bounce.color = hex_to_linear_rgb("#cfa8b8", (0.62, 0.39, 0.48))
    bounce.energy = 46000.0

    gorge = light_handles["gorge_data"]
    gorge.color = hex_to_linear_rgb("#75526c", (0.175, 0.085, 0.15))
    gorge.energy = 85000.0

    # Smoldering burgundy horizon glow & crisp cold star contrast
    world_handles["upper_glow_val"].outputs[0].default_value = 0.13
    world_handles["cloud_fac_val"].outputs[0].default_value = 1.35
    world_handles["add_stars"].inputs["Factor"].default_value = 0.96

    # Crimson-mauve moonlit valley cloud sea & dark violet absorption
    if vol_handles is not None:
        vol_handles["vol"].inputs["Color"].default_value = (0.68, 0.34, 0.30, 1.0)
        vol_handles["vol"].inputs["Absorption Color"].default_value = (0.05, 0.026, 0.055, 1.0)
        vol_handles["vol"].inputs["Emission Color"].default_value = hex_to_linear_rgba("#c85a42", 1.0)
        vol_handles["cloud_glow_val"].outputs[0].default_value = 0.00050 * base_fog_scale
        vol_handles["airlight_val"].outputs[0].default_value = 0.000016 * base_fog_scale

    # Compositor: warm amber-crimson eclipse bloom + obsidian-violet Lift / copper Gamma & Gain
    glare = comp_handles["glare"]
    cb = comp_handles["cb"]
    set_input(glare, "Strength", max(base_glare, 0.28))
    set_input(glare, "Tint", (1.0, 0.72, 0.56, 1.0))
    set_input(cb, "Lift", (0.945, 0.918, 0.962, 1.0), socket_type="RGBA")
    set_input(cb, "Gamma", (1.028, 0.985, 0.976, 1.0), socket_type="RGBA")
    set_input(cb, "Gain", (1.032, 0.978, 0.955, 1.0), socket_type="RGBA")

    print(
        f"[render_poster] Eclipse grade active: exposure={scene.view_settings.exposure:+.2f} EV, "
        f"BloodSun={sun.energy:.1f} (#ff9062), Rake={rake.energy:.2f}, Rim={rim.energy:.2f}"
    )


# ---------------------------------------------------------------------------
# Camera Rig & Rendering Loop
# ---------------------------------------------------------------------------

def create_camera(scene):
    cam_data = bpy.data.cameras.new("PosterCamera")
    cam_data.sensor_fit = "VERTICAL"
    cam_data.lens_unit = "FOV"
    cam_data.clip_start = 0.5
    cam_data.clip_end = 25000.0
    cam_obj = bpy.data.objects.new("PosterCamera", cam_data)
    bpy.context.collection.objects.link(cam_obj)
    scene.camera = cam_obj
    return cam_obj


def apply_view_to_camera(cam_obj, view_cfg: dict) -> Vector:
    pos_bl = three_to_blender(view_cfg["pos"])
    target_bl = three_to_blender(view_cfg["target"])
    fov_deg = float(view_cfg.get("fov", 55.0))

    delta = target_bl - pos_bl
    direction = delta.normalized()
    cam_obj.location = pos_bl
    cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    cam_obj.data.angle = math.radians(fov_deg)

    # Physical Cycles Depth of Field (enabled strictly for views declaring dof_fstop, e.g. goddess f/2.8!)
    fstop = view_cfg.get("dof_fstop")
    if fstop is not None:
        cam_obj.data.dof.use_dof = True
        cam_obj.data.dof.focus_distance = max(0.25, delta.length)
        cam_obj.data.dof.aperture_fstop = float(fstop)
        cam_obj.data.dof.aperture_blades = int(view_cfg.get("dof_blades", 7))
    else:
        cam_obj.data.dof.use_dof = False
    return pos_bl


def parse_args():
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []

    p = argparse.ArgumentParser(description="Cycles cinematic poster renderer for 广寒 · 月下宫殿.")
    p.add_argument("--glb", type=Path, default=REPO_ROOT / "exports" / "scene.glb", help="Input exported scene GLB.")
    p.add_argument("--meta", type=Path, default=REPO_ROOT / "exports" / "scene.meta.json", help="Input metadata sidecar JSON.")
    p.add_argument("--views", type=str, default="hero,stairsMid,plazaTele,street", help="Comma-separated view names (world.js + plazaTele + street, or 'all').")
    p.add_argument("--res", type=str, default="3840x2160", help="Resolution WxH (e.g. 1280x720 for test, 3840x2160 for 4K).")
    p.add_argument("--samples", type=int, default=128, help="Cycles samples per pixel.")
    p.add_argument("--out-dir", type=Path, default=REPO_ROOT / "renders", help="Output directory for renders.")
    p.add_argument("--prefix", type=str, default="", help="Optional output filename prefix (e.g. 'test_').")
    p.add_argument("--suffix", type=str, default="", help="Optional output filename suffix (e.g. '_4k').")
    p.add_argument("--exposure", type=float, default=0.25, help="AgX view exposure offset.")
    p.add_argument("--look", type=str, default="AgX - Medium High Contrast", help="AgX contrast look.")
    p.add_argument("--fog-scale", type=float, default=1.0, help="Multiplier for height-fog / valley mist density (0 disables).")
    p.add_argument("--glare", type=float, default=0.22, help="Compositor Fog Glow bloom strength.")
    p.add_argument("--device", choices=["CPU", "GPU"], default="CPU", help="Cycles compute device (default CPU for 16GB safety; pass --device GPU only for solo final 4K run).")
    p.add_argument("--exr", action="store_true", help="Also save 16-bit half-float OpenEXR beside PNG.")
    p.add_argument("--no-view-grade", action="store_true", help="Disable per-view lighting/exposure/atmosphere presets.")
    p.add_argument("--eclipse", action="store_true", help="Render hero Blood Moon Eclipse (血月·月蚀) variant.")
    p.add_argument("--save-blend", type=Path, default=None, help="Optional path to save assembled .blend file.")
    return p.parse_args(argv)


def main():
    acquire_blender_lock()
    args = parse_args()
    if args.eclipse:
        if args.no_view_grade:
            raise ValueError("--eclipse requires the normal hero view grade.")
        args.views = "hero"
        if not args.suffix:
            args.suffix = "_eclipse_4k"
    glb_path = args.glb.resolve()
    meta_path = args.meta.resolve()
    out_dir = args.out_dir.resolve()
    out_dir.mkdir(parents=True, exist_ok=True)

    if not glb_path.exists():
        raise FileNotFoundError(f"Scene GLB not found: {glb_path}")
    if not meta_path.exists():
        raise FileNotFoundError(f"Scene metadata sidecar not found: {meta_path}")

    meta = json.loads(meta_path.read_text(encoding="utf-8"))
    width, height = parse_res(args.res)

    # Fresh empty scene
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene

    t0 = time.time()
    print(f"[render_poster] Importing {glb_path} ...")
    bpy.ops.import_scene.gltf(
        filepath=str(glb_path),
        import_pack_images=True,
    )
    print(f"[render_poster] Imported in {time.time() - t0:.2f}s ({len(scene.objects)} objects)")

    # Remove any lights/cameras imported from glTF (we build dedicated Cycles lighting & cameras)
    for obj in list(scene.objects):
        if obj.type in ("LIGHT", "CAMERA"):
            bpy.data.objects.remove(obj, do_unlink=True)

    # Rebuild materials, fractured volcanic basalt terrain, sky, lighting, hero moon, fog, compositor
    mat_handles = rebuild_all_materials(meta)
    finish_verified_terrain(scene, meta)
    world_handles = setup_world_sky(scene, meta.get("palette", {}), eclipse=args.eclipse)
    light_handles = setup_moon_and_scene_lights(meta)
    light_handles["street_beams"] = setup_street_moonbeams(meta)
    moon_rig = build_hero_moon_rig(meta.get("moon", {}), eclipse=args.eclipse)
    vol_handles = build_height_fog_volume(args.fog_scale) if args.fog_scale > 0.0 else None
    if vol_handles is not None:
        vol_handles["street_mist"] = build_street_mist_volume(args.fog_scale)

    configure_cycles(scene, width, height, args.samples, args.device, args.exposure, args.look)
    comp_handles = setup_compositor(scene, glare_strength=args.glare)

    cam_obj = create_camera(scene)

    views_dict = {**meta.get("views", {}), **EXTRA_POSTER_VIEWS}
    if args.views.strip().lower() == "all":
        requested_views = list(views_dict.keys())
    else:
        requested_views = [v.strip() for v in args.views.split(",") if v.strip()]

    moon_cfg = meta.get("moon", {})
    visual_dir_bl = three_to_blender(moon_cfg.get("visualDir", moon_cfg.get("lightDir", [-0.185, 0.454, -0.872]))).normalized()
    moon_dist = float(moon_cfg.get("distance", 6000.0))

    # Flush progress stats cleanly during headless renders
    last_stat = {"t": 0.0}
    def on_render_stats(_scene, _depsgraph=None):
        now = time.time()
        if now - last_stat["t"] >= 4.0:
            last_stat["t"] = now
            print(f"[render_poster] ... rendering ({now - t0:.1f}s elapsed)", flush=True)
    bpy.app.handlers.render_stats.append(on_render_stats)

    rendered_paths = []
    tele_peak_restore = []
    verified_west_peak_objects = {"mp_terrain_2_mountainMassif"}
    for idx, vname in enumerate(requested_views):
        if tele_peak_restore:
            restore_poster_vertices(tele_peak_restore)
            tele_peak_restore = []

        if vname not in views_dict:
            print(f"[render_poster] WARNING: view '{vname}' not found in metadata (available: {list(views_dict.keys())})")
            continue

        cam_pos = apply_view_to_camera(cam_obj, views_dict[vname])
        aim_moon_rig_for_camera(moon_rig, cam_pos, visual_dir_bl, moon_dist)
        surface_hits = inspect_poster_surfaces(scene, cam_obj, vname, meta)
        if vname == "plazaTele":
            tele_peak_restore = lower_west_peak_crests(scene, cam_obj, verified_west_peak_objects)
        if not args.no_view_grade:
            apply_view_lighting_grade(
                scene,
                vname,
                mat_handles,
                world_handles,
                light_handles,
                vol_handles,
                comp_handles,
                args.exposure,
                args.fog_scale,
                args.glare,
            )
            if args.eclipse and vname == "hero":
                apply_eclipse_grade(
                    scene,
                    world_handles,
                    light_handles,
                    vol_handles,
                    comp_handles,
                    args.exposure,
                    args.fog_scale,
                    args.glare,
                )

        # Patch 7B: Anchor LastOneGraniteBounce dynamically to probed torso geometry in stairsMid
        if vname == "stairsMid":
            torso_hit = surface_hits.get("last_one_torso")
            if torso_hit is not None:
                target = torso_hit["location"].copy()
                bounce_obj = light_handles["last_obj"]
                right = cam_obj.matrix_world.to_3x3() @ Vector((1.0, 0.0, 0.0))
                right.z = 0.0
                to_cam = cam_obj.location - target
                to_cam.z = 0.0
                if right.length > 1e-6 and to_cam.length > 1e-6:
                    right.normalize()
                    to_cam.normalize()
                    pos = target - right * 1.35 + to_cam * 0.85 + Vector((0.0, 0.0, 0.42))
                    bounce_obj.location = pos
                    bounce_obj.rotation_euler = (target - pos).normalized().to_track_quat("-Z", "Y").to_euler()

        if idx == 0 and args.save_blend:
            args.save_blend.parent.mkdir(parents=True, exist_ok=True)
            bpy.ops.wm.save_as_mainfile(filepath=str(args.save_blend.resolve()))
            print(f"[render_poster] Saved blend file: {args.save_blend}")

        png_path = out_dir / f"{args.prefix}{vname}{args.suffix}.png"
        scene.render.image_settings.file_format = "PNG"
        scene.render.image_settings.color_mode = "RGBA"
        scene.render.image_settings.color_depth = "8"
        scene.render.filepath = str(png_path)

        rt0 = time.time()
        print(f"[render_poster] Rendering view='{vname}' at {width}x{height} ({args.samples} spp) -> {png_path} ...")
        bpy.ops.render.render(write_still=True)
        print(f"[render_poster] Finished '{vname}' in {time.time() - rt0:.1f}s -> {png_path}")
        rendered_paths.append(str(png_path))

        if args.exr:
            exr_path = out_dir / f"{args.prefix}{vname}{args.suffix}.exr"
            scene.render.image_settings.file_format = "OPEN_EXR"
            scene.render.image_settings.color_depth = "16"
            bpy.data.images["Render Result"].save_render(filepath=str(exr_path), scene=scene)
            print(f"[render_poster] Saved EXR: {exr_path}")

    print("============================================================")
    print(f"[render_poster] Done! Total elapsed: {time.time() - t0:.1f}s")
    for p in rendered_paths:
        print(f"  -> {p}")
    print("============================================================")


if __name__ == "__main__":
    main()
