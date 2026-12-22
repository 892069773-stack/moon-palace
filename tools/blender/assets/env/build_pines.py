"""Build & bake Batch 2 V2 env Huangshan 迎客松 gnarled mountain pine GLBs in Blender 5.2 (Metal Cycles):
  1. public/assets/env/pine_welcoming.glb  (sweeping cliff-leaning 迎客松, 2K bark + 1K alpha-mask needle cards)
  2. public/assets/env/pine_crag.glb       (tall twisted asymmetric crag pine)
  3. public/assets/env/pine_bonsai.glb     (low gnarled plateau-rim bonsai pine)

ZERO sphere/icosahedron foliage blobs: real beveled twisted trunks + exposed cliff roots + crooked branches
with high->low baked 2K scaly pine bark PBR, paired with arched multi-angle botanical pine-needle sprig cards
(crisp alpha-cutout needles with twig stems, analytical normal map, AO, and delicate moonlight hoarfrost tips).

Run:
  /Applications/Blender.app/Contents/MacOS/Blender -b --python tools/blender/assets/env/build_pines.py
"""
import os
import sys
import math
import random
import bpy
import bmesh
import numpy as np
from mathutils import Vector, Matrix, noise

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT_DIR = os.path.abspath(os.path.join(SCRIPT_DIR, "../../../.."))
OUT_ASSETS = os.path.join(ROOT_DIR, "public/assets/env")
TMP_BAKE = "/tmp/env_v2_bakes"
sys.path.insert(0, SCRIPT_DIR)

from bake_common import (
    reset_scene,
    smart_unwrap,
    bake_high_to_low,
    ensure_gltf_output_group,
    export_glb,
)


def apply_all_modifiers(obj):
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    for m in list(obj.modifiers):
        bpy.ops.object.modifier_apply(modifier=m.name)


# =============================================================================
# 1) BOTANICAL PINE-NEEDLE SPRIG CARD TEXTURE SYNTHESIZER (1024x1024 RGBA/NRM/ORM)
# =============================================================================
def generate_pine_sprig_textures(out_dir, size=1024):
    """Synthesize crisp botanical Huangshan pine-needle bough sprig textures (albedo+alpha, normal, ORM)
    using fast vectorized rasterization in NumPy."""
    os.makedirs(out_dir, exist_ok=True)
    albedo_path = os.path.join(out_dir, "pine_sprig_albedo.png")
    normal_path = os.path.join(out_dir, "pine_sprig_normal.png")
    orm_path = os.path.join(out_dir, "pine_sprig_orm.png")

    rng = np.random.default_rng(202612)

    # Buffers (y=0 bottom, y=size-1 top -> standard OpenGL / Blender image layout)
    col = np.zeros((size, size, 3), dtype=np.float32)
    alpha = np.zeros((size, size), dtype=np.float32)
    zbuf = np.full((size, size), -1e9, dtype=np.float32)
    nrm = np.zeros((size, size, 3), dtype=np.float32)
    nrm[:, :, 2] = 1.0
    ao = np.ones((size, size), dtype=np.float32)
    rough = np.full((size, size), 0.78, dtype=np.float32)

    def draw_segment(x0, y0, x1, y1, w0, w1, c0, c1, z0, z1, ao0, ao1, r_val, curve_bend=0.0):
        # Rasterize a smoothly curved tapered needle or woody twig onto bounding box
        xm = 0.5 * (x0 + x1) + curve_bend * -(y1 - y0)
        ym = 0.5 * (y0 + y1) + curve_bend * (x1 - x0)
        pad = int(max(w0, w1) + 4)
        min_x = max(0, int(min(x0, x1, xm)) - pad)
        max_x = min(size - 1, int(max(x0, x1, xm)) + pad)
        min_y = max(0, int(min(y0, y1, ym)) - pad)
        max_y = min(size - 1, int(max(y0, y1, ym)) + pad)
        if min_x >= max_x or min_y >= max_y:
            return

        # Approximate quadratic Bezier with 3 linear pieces for ultra-fast vectorized distance
        pts = [
            (x0, y0, 0.0),
            (0.25 * x0 + 0.5 * xm + 0.25 * x1, 0.25 * y0 + 0.5 * ym + 0.25 * y1, 0.5),
            (x1, y1, 1.0),
        ]
        # Grid coords in bbox
        ys = np.arange(min_y, max_y + 1, dtype=np.float32)[:, None]
        xs = np.arange(min_x, max_x + 1, dtype=np.float32)[None, :]

        best_d = np.full(xs.shape[1] and (max_y - min_y + 1, max_x - min_x + 1), 1e9, dtype=np.float32)
        best_t = np.zeros_like(best_d)
        best_side = np.zeros_like(best_d)
        best_tx = np.zeros_like(best_d)
        best_ty = np.zeros_like(best_d)

        for k in range(2):
            ax, ay, ta = pts[k]
            bx, by, tb = pts[k + 1]
            dx = bx - ax
            dy = by - ay
            len2 = dx * dx + dy * dy + 1e-6
            inv_l = 1.0 / math.sqrt(len2)
            t_loc = np.clip(((xs - ax) * dx + (ys - ay) * dy) / len2, 0.0, 1.0)
            px = ax + t_loc * dx
            py = ay + t_loc * dy
            ex = xs - px
            ey = ys - py
            d = np.sqrt(ex * ex + ey * ey)
            # Signed perpendicular distance for rounded needle normal
            side = (ex * (-dy * inv_l) + ey * (dx * inv_l))
            better = d < best_d
            best_d = np.where(better, d, best_d)
            best_t = np.where(better, ta + t_loc * (tb - ta), best_t)
            best_side = np.where(better, side, best_side)
            best_tx = np.where(better, dx * inv_l, best_tx)
            best_ty = np.where(better, dy * inv_l, best_ty)

        w = w0 + (w1 - w0) * best_t
        cov = np.clip((w - best_d) * 1.45 + 0.5, 0.0, 1.0)
        z_cur = z0 + (z1 - z0) * best_t + np.clip(1.0 - (best_d / np.maximum(w, 0.5)) ** 2, 0.0, 1.0) * 0.08

        sub_z = zbuf[min_y:max_y + 1, min_x:max_x + 1]
        mask = (cov > 0.25) & (z_cur >= sub_z - 0.02)
        if not np.any(mask):
            return

        # Compute color & curved cylindrical normal across width + gentle outward tilt along needle
        t3 = best_t[:, :, None]
        c_cur = c0[None, None, :] * (1.0 - t3) + c1[None, None, :] * t3
        side_n = np.clip(best_side / np.maximum(w, 0.6), -1.0, 1.0)
        px_n = -best_ty * side_n * 0.55 + best_tx * (best_t - 0.35) * 0.35
        py_n = best_tx * side_n * 0.55 + best_ty * (best_t - 0.35) * 0.35
        pz_n = np.sqrt(np.maximum(0.15, 1.0 - np.clip(px_n * px_n + py_n * py_n, 0.0, 0.85)))

        ao_cur = ao0 + (ao1 - ao0) * best_t

        sub_col = col[min_y:max_y + 1, min_x:max_x + 1]
        sub_a = alpha[min_y:max_y + 1, min_x:max_x + 1]
        sub_n = nrm[min_y:max_y + 1, min_x:max_x + 1]
        sub_ao = ao[min_y:max_y + 1, min_x:max_x + 1]
        sub_r = rough[min_y:max_y + 1, min_x:max_x + 1]

        sub_col[mask] = c_cur[mask]
        sub_a[mask] = np.maximum(sub_a[mask], cov[mask])
        sub_z[mask] = z_cur[mask]
        sub_n[mask, 0] = px_n[mask]
        sub_n[mask, 1] = py_n[mask]
        sub_n[mask, 2] = pz_n[mask]
        sub_ao[mask] = ao_cur[mask]
        sub_r[mask] = r_val

    S = float(size)
    twig_dark = np.array([0.075, 0.060, 0.052], dtype=np.float32)
    twig_light = np.array([0.135, 0.112, 0.098], dtype=np.float32)

    # Central woody pine branchlet + forked sub-twigs entering from bottom-center (0.5, 0.04)
    twigs = [
        ((0.50 * S, 0.03 * S), (0.50 * S, 0.72 * S), 11.0, 4.0, 0.04),
        ((0.50 * S, 0.24 * S), (0.24 * S, 0.50 * S), 7.5, 3.2, -0.08),
        ((0.50 * S, 0.28 * S), (0.76 * S, 0.54 * S), 7.5, 3.2, 0.08),
        ((0.50 * S, 0.46 * S), (0.28 * S, 0.75 * S), 6.0, 2.8, -0.06),
        ((0.50 * S, 0.50 * S), (0.73 * S, 0.78 * S), 6.0, 2.8, 0.06),
        ((0.50 * S, 0.64 * S), (0.48 * S, 0.84 * S), 4.8, 2.4, 0.03),
    ]
    for (p0, p1, w0, w1, bend) in twigs:
        draw_segment(p0[0], p0[1], p1[0], p1[1], w0, w1, twig_dark, twig_light, 0.05, 0.12, 0.45, 0.62, 0.90, bend)

    # 9 lush pine-needle fan rosettes bursting radially around the twig tips (Huangshan Pinus taiwanensis!)
    rosettes = [
        (0.24 * S, 0.48 * S, 0.19 * S, 64, 0.18, 0.55),
        (0.76 * S, 0.52 * S, 0.19 * S, 64, 0.18, 0.55),
        (0.29 * S, 0.72 * S, 0.18 * S, 62, 0.26, 0.68),
        (0.72 * S, 0.75 * S, 0.18 * S, 62, 0.26, 0.68),
        (0.50 * S, 0.81 * S, 0.18 * S, 66, 0.34, 0.80),
        (0.39 * S, 0.34 * S, 0.16 * S, 52, 0.14, 0.46),
        (0.61 * S, 0.36 * S, 0.16 * S, 52, 0.14, 0.46),
        (0.47 * S, 0.58 * S, 0.18 * S, 62, 0.28, 0.72),
        (0.54 * S, 0.66 * S, 0.17 * S, 58, 0.30, 0.76),
    ]

    for (cx, cy, rad, count, z_base, frost_prob) in rosettes:
        for i in range(count):
            # Fan outward mostly upward/sideways like authentic pine needle fascicles
            ang = (i / count) * math.pi * 2.0 + rng.uniform(-0.08, 0.08)
            length = rad * rng.uniform(0.58, 1.08)
            # Slight inner sheath offset
            ox = cx + math.cos(ang) * rng.uniform(0.0, 12.0)
            oy = cy + math.sin(ang) * rng.uniform(0.0, 12.0)
            x1 = ox + math.cos(ang) * length
            y1 = oy + math.sin(ang) * length

            # Deep nocturnal Huangshan evergreen pine needles + subtle moonlit blue-silver hoarfrost on select tips
            tone = rng.uniform(0.0, 1.0)
            c_root = np.array([
                0.020 + tone * 0.014,
                0.052 + tone * 0.032,
                0.050 + tone * 0.030,
            ], dtype=np.float32)

            has_frost = rng.random() < (frost_prob * 0.42)
            if has_frost:
                c_tip = np.array([
                    0.18 + tone * 0.12,
                    0.26 + tone * 0.14,
                    0.34 + tone * 0.15,
                ], dtype=np.float32)
                r_val = 0.62
            else:
                c_tip = np.array([
                    0.042 + tone * 0.030,
                    0.105 + tone * 0.055,
                    0.095 + tone * 0.048,
                ], dtype=np.float32)
                r_val = 0.76

            z_n = z_base + rng.uniform(0.0, 0.35)
            bend = rng.uniform(-0.09, 0.09)
            w_root = rng.uniform(3.4, 5.2)
            w_tip = rng.uniform(0.7, 1.4)
            draw_segment(
                ox, oy, x1, y1, w_root, w_tip,
                c_root, c_tip, z_n, z_n + 0.18,
                0.38, 0.96, r_val, bend
            )

    # Dilate RGB color into transparent margin pixels so mipmaps NEVER bleed black halos around alpha cutouts!
    opaque = alpha > 0.2
    dilated_col = col.copy()
    dilated_nrm = nrm.copy()
    dilated_ao = ao.copy()
    dilated_r = rough.copy()
    mask_cur = opaque.copy()
    for _ in range(14):
        if np.all(mask_cur):
            break
        # 4-neighbor expansion
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            shifted_m = np.roll(np.roll(mask_cur, dy, axis=0), dx, axis=1)
            fill = (~mask_cur) & shifted_m
            if np.any(fill):
                dilated_col[fill] = np.roll(np.roll(dilated_col, dy, axis=0), dx, axis=1)[fill]
                dilated_nrm[fill] = np.roll(np.roll(dilated_nrm, dy, axis=0), dx, axis=1)[fill]
                dilated_ao[fill] = np.roll(np.roll(dilated_ao, dy, axis=0), dx, axis=1)[fill]
                dilated_r[fill] = np.roll(np.roll(dilated_r, dy, axis=0), dx, axis=1)[fill]
                mask_cur |= fill

    # Convert linear colors -> sRGB for PNG storage in Blender
    def lin_to_srgb(x):
        return np.where(x <= 0.0031308, x * 12.92, 1.055 * np.power(np.maximum(x, 0.0), 1.0 / 2.4) - 0.055)

    # Save via Blender images (zero external PIL dependency!)
    def save_rgba(arr_rgba, path, colorspace):
        img = bpy.data.images.new(os.path.basename(path), width=size, height=size, alpha=True, float_buffer=False)
        img.colorspace_settings.name = colorspace
        img.pixels.foreach_set(arr_rgba.astype(np.float32).ravel())
        img.filepath_raw = path
        img.file_format = 'PNG'
        img.save()
        bpy.data.images.remove(img)

    rgba_albedo = np.ones((size, size, 4), dtype=np.float32)
    rgba_albedo[:, :, :3] = np.clip(dilated_col, 0.0, 1.0)
    rgba_albedo[:, :, 3] = np.clip(alpha, 0.0, 1.0)
    # Note: Blender expects linear float values in image.pixels and converts to sRGB on PNG save!
    save_rgba(rgba_albedo, albedo_path, 'sRGB')

    # Tangent Normal map (+Y OpenGL)
    n_len = np.sqrt(np.sum(dilated_nrm ** 2, axis=2, keepdims=True)) + 1e-6
    n_unit = dilated_nrm / n_len
    rgba_nrm = np.ones((size, size, 4), dtype=np.float32)
    rgba_nrm[:, :, 0] = np.clip(n_unit[:, :, 0] * 0.5 + 0.5, 0.0, 1.0)
    rgba_nrm[:, :, 1] = np.clip(n_unit[:, :, 1] * 0.5 + 0.5, 0.0, 1.0)
    rgba_nrm[:, :, 2] = np.clip(n_unit[:, :, 2] * 0.5 + 0.5, 0.0, 1.0)
    save_rgba(rgba_nrm, normal_path, 'Non-Color')

    # ORM (R=AO, G=Roughness, B=0 Metallic)
    rgba_orm = np.ones((size, size, 4), dtype=np.float32)
    rgba_orm[:, :, 0] = np.clip(dilated_ao, 0.0, 1.0)
    rgba_orm[:, :, 1] = np.clip(dilated_r, 0.0, 1.0)
    rgba_orm[:, :, 2] = 0.02
    save_rgba(rgba_orm, orm_path, 'Non-Color')

    print(f"[pine-tex] Generated 1024px botanical pine sprig maps in {out_dir}")
    return albedo_path, normal_path, orm_path


# =============================================================================
# 2) PROCEDURAL SCALY ANCIENT PINE BARK SHADER (HIGH-POLY -> LOW-POLY 2K BAKE)
# =============================================================================
def make_pine_bark_high_material(name="HighPineBark"):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tc = nt.nodes.new("ShaderNodeTexCoord")
    geom = nt.nodes.new("ShaderNodeNewGeometry")

    # Elongated bark plate furrows along vertical/branch grain
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (4.8, 4.8, 1.35)
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])

    vor = nt.nodes.new("ShaderNodeTexVoronoi")
    vor.feature = 'DISTANCE_TO_EDGE'
    vor.inputs["Scale"].default_value = 3.2
    nt.links.new(mp.outputs["Vector"], vor.inputs["Vector"])

    n_bark = nt.nodes.new("ShaderNodeTexNoise")
    n_bark.inputs["Scale"].default_value = 6.0
    n_bark.inputs["Detail"].default_value = 10.0
    n_bark.inputs["Roughness"].default_value = 0.74
    nt.links.new(mp.outputs["Vector"], n_bark.inputs["Vector"])

    # Fissure crack ramp
    r_crack = nt.nodes.new("ShaderNodeValToRGB")
    r_crack.color_ramp.elements[0].position = 0.0
    r_crack.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
    r_crack.color_ramp.elements[1].position = 0.16
    r_crack.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
    nt.links.new(vor.outputs["Distance"], r_crack.inputs["Fac"])

    # Bark color: dark umber-charcoal fissures -> weathered slate-brown scaly plates -> silver-grey moonlight highlight
    r_col = nt.nodes.new("ShaderNodeValToRGB")
    e0 = r_col.color_ramp.elements[0]
    e0.position = 0.20
    e0.color = (0.022, 0.018, 0.020, 1.0)
    e1 = r_col.color_ramp.elements[1]
    e1.position = 0.80
    e1.color = (0.068, 0.058, 0.056, 1.0)
    nt.links.new(n_bark.outputs["Fac"], r_col.inputs["Fac"])

    # Subtle weathered silver-grey lichen/frost patina on bark ridge edges
    r_pt = nt.nodes.new("ShaderNodeValToRGB")
    r_pt.color_ramp.elements[0].position = 0.49
    r_pt.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
    r_pt.color_ramp.elements[1].position = 0.58
    r_pt.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
    nt.links.new(geom.outputs["Pointiness"], r_pt.inputs["Fac"])

    m_edge = nt.nodes.new("ShaderNodeMix")
    m_edge.data_type = 'RGBA'
    nt.links.new(r_pt.outputs["Color"], m_edge.inputs["Factor"])
    nt.links.new(r_col.outputs["Color"], m_edge.inputs["A"])
    m_edge.inputs["B"].default_value = (0.125, 0.130, 0.145, 1.0)

    m_crack = nt.nodes.new("ShaderNodeMix")
    m_crack.data_type = 'RGBA'
    m_crack.blend_type = 'MULTIPLY'
    m_crack.inputs["Factor"].default_value = 0.78
    nt.links.new(m_edge.outputs["Result"], m_crack.inputs["A"])
    nt.links.new(r_crack.outputs["Color"], m_crack.inputs["B"])
    nt.links.new(m_crack.outputs["Result"], bsdf.inputs["Base Color"])

    # Matte rough weathered bark (0.80..0.96)
    mr = nt.nodes.new("ShaderNodeMapRange")
    mr.inputs["From Min"].default_value = 0.0
    mr.inputs["From Max"].default_value = 1.0
    mr.inputs["To Min"].default_value = 0.96
    mr.inputs["To Max"].default_value = 0.80
    nt.links.new(r_crack.outputs["Color"], mr.inputs["Value"])
    nt.links.new(mr.outputs["Result"], bsdf.inputs["Roughness"])
    bsdf.inputs["Metallic"].default_value = 0.0

    # Deep bark plate relief bump
    m_bump = nt.nodes.new("ShaderNodeMix")
    m_bump.data_type = 'FLOAT'
    m_bump.inputs["Factor"].default_value = 0.52
    nt.links.new(n_bark.outputs["Fac"], m_bump.inputs["A"])
    nt.links.new(r_crack.outputs["Color"], m_bump.inputs["B"])

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.68
    bump.inputs["Distance"].default_value = 0.06
    nt.links.new(m_bump.outputs["Result"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    return mat


def make_needle_card_material(albedo_path, normal_path, orm_path):
    """glTF 2.0 MASK alpha-tested botanical pine-needle card material (double-sided, zero transparency sorting bugs!)."""
    mat = bpy.data.materials.new("PineNeedleCards_PBR")
    mat.use_nodes = True
    mat.use_backface_culling = False
    # Blender 5.2 glTF exporter writes alphaMode="MASK" when Principled Alpha is connected + alpha_threshold set
    if hasattr(mat, "blend_method"):
        mat.blend_method = 'CLIP'
    if hasattr(mat, "alpha_threshold"):
        mat.alpha_threshold = 0.45

    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    # BaseColor + Alpha
    t_col = nt.nodes.new("ShaderNodeTexImage")
    t_col.image = bpy.data.images.load(albedo_path, check_existing=True)
    t_col.image.colorspace_settings.name = 'sRGB'
    nt.links.new(t_col.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(t_col.outputs["Alpha"], bsdf.inputs["Alpha"])

    # ORM
    t_orm = nt.nodes.new("ShaderNodeTexImage")
    t_orm.image = bpy.data.images.load(orm_path, check_existing=True)
    t_orm.image.colorspace_settings.name = 'Non-Color'
    sep = nt.nodes.new("ShaderNodeSeparateColor")
    nt.links.new(t_orm.outputs["Color"], sep.inputs["Color"])
    nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
    nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])

    gltf_out = nt.nodes.new("ShaderNodeGroup")
    gltf_out.node_tree = ensure_gltf_output_group()
    nt.links.new(sep.outputs["Red"], gltf_out.inputs["Occlusion"])

    # Normal
    t_nrm = nt.nodes.new("ShaderNodeTexImage")
    t_nrm.image = bpy.data.images.load(normal_path, check_existing=True)
    t_nrm.image.colorspace_settings.name = 'Non-Color'
    nmap = nt.nodes.new("ShaderNodeNormalMap")
    nmap.inputs["Strength"].default_value = 0.85
    nt.links.new(t_nrm.outputs["Color"], nmap.inputs["Color"])
    nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    return mat


# =============================================================================
# 3) GNARLED CURVE TRUNK + ARCHED SPRIG-CARD CLOUD-PAD BUILDERS
# =============================================================================
def three_to_blender(x, y, z):
    """Convert Three.js (X, Y-up, Z-south) to Blender (X, -Z, Y-up) so glTF export_yup=True matches pines.js 1:1!"""
    return Vector((x, -z, y))


def add_branch_curve_mesh(pts_three, r_start, r_end, radial_res=8, seg_res=6, name="Branch"):
    """Build a gnarled smooth tapered limb mesh from Three.js control points."""
    curve_data = bpy.data.curves.new(name + "_curve", type='CURVE')
    curve_data.dimensions = '3D'
    curve_data.resolution_u = seg_res
    curve_data.bevel_depth = 1.0
    curve_data.bevel_resolution = max(1, (radial_res - 4) // 2)
    curve_data.use_fill_caps = True

    spline = curve_data.splines.new('NURBS')
    spline.points.add(len(pts_three) - 1)
    for i, p in enumerate(pts_three):
        bp = three_to_blender(*p)
        t = i / max(len(pts_three) - 1, 1)
        # Organic pine bark taper with slight gnarled swelling at base & crook
        r = r_start + (r_end - r_start) * (t ** 0.78)
        if i == 0:
            r *= 1.18
        spline.points[i].co = (bp.x, bp.y, bp.z, 1.0)
        spline.points[i].radius = r
    spline.use_endpoint_u = True
    spline.order_u = min(4, len(pts_three))

    c_obj = bpy.data.objects.new(name, curve_data)
    bpy.context.collection.objects.link(c_obj)
    bpy.ops.object.select_all(action='DESELECT')
    c_obj.select_set(True)
    bpy.context.view_layer.objects.active = c_obj
    bpy.ops.object.convert(target='MESH')
    mesh_obj = bpy.context.active_object
    return mesh_obj


def add_curved_sprig_card(bm, uv_layer, center_bl, yaw, pitch, roll, width, length, arch=0.22):
    """Add a 3x2 arched cupped botanical pine-needle sprig card (8 tris) with clean [0,1] UVs."""
    # Local card: X across width [-w/2, w/2], Y along sprig [0, length], Z upward arch
    rot = Matrix.Rotation(yaw, 4, 'Z') @ Matrix.Rotation(pitch, 4, 'X') @ Matrix.Rotation(roll, 4, 'Y')
    nx, ny = 2, 2
    grid = []
    for iy in range(ny + 1):
        v = iy / ny
        row = []
        for ix in range(nx + 1):
            u = ix / nx
            lx = (u - 0.5) * width
            ly = (v - 0.12) * length
            # Gentle umbrella droop along length + convex crown across width
            lz = math.sin(v * math.pi) * arch * length - abs(u - 0.5) * 0.22 * width
            wp = center_bl + (rot @ Vector((lx, ly, lz)))
            vert = bm.verts.new(wp)
            row.append((vert, u, v))
        grid.append(row)

    for iy in range(ny):
        for ix in range(nx):
            v00, u00, w00 = grid[iy][ix]
            v10, u10, w10 = grid[iy][ix + 1]
            v11, u11, w11 = grid[iy + 1][ix + 1]
            v01, u01, w01 = grid[iy + 1][ix]
            f = bm.faces.new((v00, v10, v11, v01))
            f.smooth = True
            uvs = [(u00, w00), (u10, w10), (u11, w11), (u01, w01)]
            for loop, uv in zip(f.loops, uvs):
                loop[uv_layer].uv = uv


def populate_needle_pad_cards(bm, uv_layer, pad_three, rng):
    """Fill a flat-tiered Huangshan cloud-pad volume (cx, cy, cz, rx, ry, rz) with 24-32
    fanned arched botanical pine-needle sprig cards — ZERO blob geometry!"""
    cx, cy, cz, rx, ry, rz = pad_three
    base_bl = three_to_blender(cx, cy, cz)

    # Outer radiating fan ring of arched evergreen bough sprigs (creates crisp sawtooth pine-needle silhouette!)
    n_outer = 14
    for i in range(n_outer):
        ang = (i / n_outer) * math.pi * 2.0 + rng.uniform(-0.18, 0.18)
        dist = rng.uniform(0.18, 0.42)
        ox = math.cos(ang) * rx * dist
        oy = math.sin(ang) * rz * dist
        oz = rng.uniform(-0.28, 0.22) * ry
        c_pos = base_bl + Vector((ox, oy, oz))
        # Point sprig outward from pad center with slight upward lift
        yaw = ang - math.pi * 0.5 + rng.uniform(-0.25, 0.25)
        pitch = rng.uniform(-0.22, 0.34)
        roll = rng.uniform(-0.32, 0.32)
        w = (rx + rz) * 0.36 * rng.uniform(0.82, 1.18)
        l = max(rx, rz) * 0.80 * rng.uniform(0.80, 1.15)
        add_curved_sprig_card(bm, uv_layer, c_pos, yaw, pitch, roll, w, l, arch=rng.uniform(0.16, 0.28))

    # Inner elevated tufted crown sprigs + cross-angled vertical cards so pad looks lush from EVERY camera angle (including below!)
    n_inner = 10
    for i in range(n_inner):
        ang = (i / n_inner) * math.pi * 2.0 + rng.uniform(-0.3, 0.3)
        dist = rng.uniform(0.0, 0.30)
        c_pos = base_bl + Vector((math.cos(ang) * rx * dist, math.sin(ang) * rz * dist, rng.uniform(0.05, 0.55) * ry))
        yaw = ang + rng.uniform(-0.5, 0.5)
        pitch = rng.uniform(0.15, 0.62)
        roll = rng.uniform(-0.45, 0.45)
        w = (rx + rz) * 0.34 * rng.uniform(0.75, 1.10)
        l = max(rx, rz) * 0.66 * rng.uniform(0.75, 1.10)
        add_curved_sprig_card(bm, uv_layer, c_pos, yaw, pitch, roll, w, l, arch=rng.uniform(0.20, 0.34))


def build_pine_asset(variant_idx, name, albedo_path, normal_path, orm_path):
    print(f"\n=== Building {name}.glb (variant {variant_idx}) ===")
    reset_scene()
    rng = random.Random(81001 + variant_idx * 1337)

    # Exact Huangshan 迎客松 silhouettes matching pines.js scale & orientation!
    if variant_idx == 0:
        # Variant 0: Iconic sweeping cliff-leaning 迎客松 reaching boldly along +X
        branches = [
            ([(-0.7, -1.6, 0.0), (0.0, 0.4, 0.1), (1.1, 2.8, -0.3), (2.8, 5.2, 0.2), (4.6, 6.8, -0.2), (6.4, 7.7, 0.1)], 0.58, 0.12),
            # Clawing exposed cliff roots
            ([(0.0, 0.4, 0.1), (-1.4, -0.3, 0.9), (-2.4, -1.7, 1.4)], 0.30, 0.07),
            ([(0.0, 0.3, 0.0), (-1.3, -0.5, -1.0), (-2.2, -1.8, -1.4)], 0.28, 0.07),
            ([(0.3, 0.1, 0.2), (1.5, -0.6, 0.8), (2.2, -1.7, 1.0)], 0.24, 0.06),
            # Sweeping horizontal welcoming boughs + secondary forks
            ([(2.0, 4.1, -0.1), (4.6, 4.4, 1.3), (7.5, 4.1, 1.9)], 0.24, 0.06),
            ([(4.8, 4.3, 1.3), (6.4, 4.6, 2.5), (7.8, 4.5, 2.8)], 0.12, 0.04),
            ([(3.2, 5.5, 0.1), (5.4, 5.8, -1.4), (7.9, 5.6, -2.0)], 0.22, 0.06),
            ([(5.5, 5.7, -1.3), (6.8, 6.1, -2.4), (8.2, 5.9, -2.6)], 0.11, 0.04),
            ([(2.2, 4.5, 0.0), (0.5, 5.6, -0.9), (-1.0, 6.1, -1.3)], 0.21, 0.05),
            ([(4.6, 6.8, -0.2), (6.6, 7.6, 0.6), (8.6, 7.5, 0.8)], 0.19, 0.05),
            ([(3.8, 6.2, -0.1), (4.6, 7.7, -0.3), (5.5, 8.2, -0.2)], 0.16, 0.05),
        ]
        pads = [
            (7.1, 4.4, 1.9, 3.2, 1.0, 2.4),
            (7.3, 5.9, -1.9, 3.0, 0.95, 2.3),
            (-0.8, 6.4, -1.2, 2.6, 0.90, 2.1),
            (7.8, 7.9, 0.6, 3.4, 1.05, 2.5),
            (5.1, 8.3, -0.2, 3.6, 1.10, 2.8),
        ]
    elif variant_idx == 1:
        # Variant 1: Tall asymmetric wind-carved crag pine (twin forked upper canopy)
        branches = [
            ([(0.0, -1.7, 0.0), (0.2, 1.5, 0.2), (-0.6, 4.6, -0.3), (0.4, 7.8, 0.1), (1.2, 10.8, -0.2)], 0.62, 0.13),
            ([(0.0, 0.3, 0.0), (-1.2, -0.5, 0.9), (-2.0, -1.7, 1.3)], 0.28, 0.07),
            ([(0.1, 0.2, 0.0), (1.3, -0.6, -0.9), (2.1, -1.8, -1.2)], 0.26, 0.07),
            ([(-0.4, 4.4, -0.2), (-2.4, 6.2, 0.8), (-3.9, 7.1, 1.2)], 0.28, 0.07),
            ([(-0.3, 5.2, -0.2), (2.1, 5.9, 1.2), (4.1, 5.8, 1.6)], 0.23, 0.06),
            ([(0.1, 7.2, 0.0), (-2.2, 7.9, -1.4), (-4.3, 8.2, -1.8)], 0.22, 0.06),
            ([(0.7, 9.0, 0.0), (2.8, 9.5, -1.0), (4.7, 9.4, -1.3)], 0.20, 0.05),
            ([(0.9, 9.8, -0.1), (0.2, 11.0, 0.4), (-0.6, 11.3, 0.6)], 0.15, 0.05),
        ]
        pads = [
            (3.8, 6.1, 1.6, 2.9, 0.95, 2.3),
            (-4.0, 8.5, -1.7, 3.0, 1.00, 2.4),
            (4.3, 9.8, -1.2, 2.8, 0.95, 2.2),
            (-3.5, 7.5, 1.2, 2.6, 0.95, 2.1),
            (1.3, 11.3, -0.1, 3.8, 1.20, 3.1),
        ]
    elif variant_idx == 2:
        # Variant 2: Low gnarled wind-bent plateau-rim bonsai pine
        branches = [
            ([(0.0, -1.5, 0.0), (0.7, 0.9, 0.3), (2.1, 2.3, -0.2), (3.3, 3.9, 0.3), (2.8, 5.5, 0.1)], 0.50, 0.11),
            ([(0.0, 0.2, 0.0), (-1.1, -0.5, -0.7), (-1.8, -1.5, -1.0)], 0.24, 0.06),
            ([(1.6, 2.0, -0.1), (3.8, 2.4, -1.1), (5.5, 2.2, -1.4)], 0.21, 0.05),
            ([(2.9, 3.6, 0.2), (4.7, 4.1, 1.2), (6.2, 4.0, 1.5)], 0.20, 0.05),
            ([(2.6, 4.4, 0.1), (0.8, 4.9, 0.9), (-0.7, 5.0, 1.1)], 0.19, 0.05),
        ]
        pads = [
            (5.1, 2.6, -1.3, 2.6, 0.85, 2.0),
            (5.7, 4.4, 1.4, 2.5, 0.85, 2.0),
            (-0.5, 5.3, 1.0, 2.4, 0.85, 1.9),
            (2.9, 5.9, 0.1, 3.1, 1.00, 2.5),
        ]
    else:
        # Variant 3: Sheer cliff-clinging dramatic horizontal cascade pine (悬崖倒挂松, reaches far outward & slightly downward over abyss!)
        branches = [
            ([(-1.4, -0.8, 0.0), (0.0, 0.2, 0.1), (2.0, 0.8, -0.2), (4.4, 1.2, 0.1), (7.0, 2.1, -0.1), (9.2, 2.6, 0.2)], 0.54, 0.10),
            # Deep anchor roots gripping rock crevice behind
            ([(0.0, 0.2, 0.1), (-1.8, 1.1, 0.8), (-3.1, 1.5, 1.2)], 0.30, 0.07),
            ([(0.0, 0.1, 0.0), (-1.6, -0.8, -0.9), (-2.8, -1.9, -1.3)], 0.28, 0.07),
            # Tiered cliff-cantilevered horizontal boughs
            ([(2.6, 0.9, -0.1), (4.8, 1.8, 1.6), (7.2, 1.6, 2.2)], 0.22, 0.05),
            ([(3.8, 1.1, 0.0), (6.1, 2.0, -1.5), (8.4, 1.9, -2.1)], 0.20, 0.05),
            ([(1.6, 0.7, -0.1), (2.4, 2.8, -0.4), (3.6, 4.2, -0.2)], 0.24, 0.06),
            ([(3.2, 3.6, -0.3), (5.2, 4.5, 0.7), (6.8, 4.6, 0.9)], 0.16, 0.05),
        ]
        pads = [
            (7.0, 2.0, 2.1, 3.1, 0.90, 2.3),
            (8.0, 2.3, -2.0, 3.0, 0.90, 2.2),
            (9.0, 3.0, 0.2, 3.3, 0.95, 2.4),
            (3.7, 4.6, -0.2, 2.9, 0.95, 2.3),
            (6.5, 5.0, 0.8, 3.0, 0.95, 2.3),
        ]

    # Build high-poly gnarled bark mesh with scaly bark displacement
    high_parts = []
    low_parts = []
    for i, (pts, r0, r1) in enumerate(branches):
        # High-poly smooth curved branch (16 radial segs)
        hi_b = add_branch_curve_mesh(pts, r0, r1, radial_res=16, seg_res=10, name=f"HiB_{i}")
        # Sculpted bark knotting & flaking scale displacement on high-poly vertices!
        for v in hi_b.data.vertices:
            p = v.co
            n1 = noise.noise(Vector((p.x * 2.8, p.y * 2.8, p.z * 0.95)))
            n2 = noise.noise(Vector((p.x * 7.5, p.y * 7.5, p.z * 2.4))) * 0.4
            v.co += v.normal * (n1 * 0.045 + n2 * 0.022)
        hi_b.data.update()
        high_parts.append(hi_b)

        # Clean low-poly branch (8 radial segs, ~1.5-2.0k tris total bark)
        lo_b = add_branch_curve_mesh(pts, r0, r1, radial_res=8, seg_res=5, name=f"LoB_{i}")
        low_parts.append(lo_b)

    def join_list(objs, out_name):
        bpy.ops.object.select_all(action='DESELECT')
        for o in objs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        bpy.ops.object.join()
        res = bpy.context.active_object
        res.name = out_name
        for p in res.data.polygons:
            p.use_smooth = True
        return res

    high_bark = join_list(high_parts, f"{name}_BarkHigh")
    low_bark = join_list(low_parts, f"{name}_Bark")

    high_bark.data.materials.append(make_pine_bark_high_material())
    smart_unwrap(low_bark, margin=0.012)

    bark_tris = sum(len(p.vertices) - 2 for p in low_bark.data.polygons)
    bark_tex = 2048 if variant_idx == 0 else 1024
    print(f"  Bark tris: {bark_tris:,} -> baking {bark_tex}px bark PBR...")
    bake_high_to_low(
        high_bark, low_bark, tex_size=bark_tex, cage_extrusion=0.14, max_ray_dist=0.35,
        metallic_const=0.0, out_dir=TMP_BAKE, prefix=f"{name}_bark"
    )

    # Build arched botanical pine-needle sprig card canopy mesh!
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    for pad in pads:
        populate_needle_pad_cards(bm, uv_layer, pad, rng)

    card_mesh = bpy.data.meshes.new(f"{name}_NeedlesMesh")
    bm.to_mesh(card_mesh)
    bm.free()
    card_obj = bpy.data.objects.new(f"{name}_Needles", card_mesh)
    bpy.context.collection.objects.link(card_obj)
    card_mat = make_needle_card_material(albedo_path, normal_path, orm_path)
    card_obj.data.materials.append(card_mat)

    card_tris = sum(len(p.vertices) - 2 for p in card_obj.data.polygons)
    print(f"  Needle card tris: {card_tris:,} (Total: {bark_tris + card_tris:,} tris)")

    export_glb([low_bark, card_obj], os.path.join(OUT_ASSETS, f"{name}.glb"))


if __name__ == "__main__":
    only = None
    if "--" in sys.argv:
        extra = sys.argv[sys.argv.index("--") + 1:]
        if extra:
            only = set(extra[0].split(","))

    albedo_p = os.path.join(TMP_BAKE, "pine_sprig_albedo.png")
    normal_p = os.path.join(TMP_BAKE, "pine_sprig_normal.png")
    orm_p = os.path.join(TMP_BAKE, "pine_sprig_orm.png")
    if not (os.path.exists(albedo_p) and os.path.exists(normal_p) and os.path.exists(orm_p)):
        reset_scene()
        albedo_p, normal_p, orm_p = generate_pine_sprig_textures(TMP_BAKE, size=1024)

    if only is None or "welcoming" in only:
        build_pine_asset(0, "pine_welcoming", albedo_p, normal_p, orm_p)
    if only is None or "crag" in only:
        build_pine_asset(1, "pine_crag", albedo_p, normal_p, orm_p)
    if only is None or "bonsai" in only:
        build_pine_asset(2, "pine_bonsai", albedo_p, normal_p, orm_p)
    if only is None or "cliff" in only:
        build_pine_asset(3, "pine_cliff", albedo_p, normal_p, orm_p)
    print("\n[env-bake] Batch 2 (Huangshan pines) complete!")
