"""
Build & bake AAA Blender 5.2.1 sculpted fallback Deity Character GLBs (@story, Sprint 2 #90):
  1. public/assets/story/moon_goddess_v2.glb (~32k tris, 2K PBR — authentic Tang celestial
     proportions, sculpted 齐胸襦裙 pleated silk gown + 3.4m pooling court train, sculpted 3D
     cloud-collar 云肩 & wide flowing 大袖衫 sleeves [zero vertical alpha clip seams!],
     articulated hands/fingers, multi-layered waterfall hair + 云髻, upturned silver crescent
     diadem + carved celadon-jade hairpin 玉簪, sculpted serene Tang face w/ willow brows & 花钿)
  2. public/assets/story/moon_god_v2.glb (~36k tris, 2K PBR — colossal ancient Tang/Han stone-jade
     emperor seated seamlessly on moon_throne.glb: sculpted crossed 交领 lapels, deep stone-carved
     U-catenary drapery over knees to 云头履 boots on plinth, sculpted wide sleeves & colossal hands
     with carved fingers cradling moon_yubi.glb, carved 玉带 belt & 蔽膝 constellation apron,
     chiseled ancient visage, 5-lock fluted imperial beard, & full 冕冠 crown w/ 玉旒)

Conventions:
  - Built facing Blender -Y, rotated 180° around Z -> Three.js -Z forward, Y-up.
  - moon_goddess_v2.glb: feet/hem grounded at Three.js y = 0, height ~3.62m.
  - moon_god_v2.glb: exact moon_throne.glb coordinate system (seat top y=2.55m, plinth y=1.22m,
    hands cradling moon_yubi at (0, 3.74, -1.12), crown top ~7.25m) -> NOT re-grounded!
"""
import math
import os
import sys
import tempfile
import bpy
import bmesh
from mathutils import Vector, Matrix

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
REPO_ROOT = os.path.abspath(os.path.join(SCRIPT_DIR, '..', '..', '..', '..'))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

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


# ============================================================================
# Shared Geometry Helpers
# ============================================================================
def eval_catmull_rom(pts, t):
    n = len(pts) - 1
    u = max(0.0, min(1.0, t)) * n
    i = min(n - 1, int(u))
    f = u - i
    p0 = pts[max(0, i - 1)]
    p1 = pts[i]
    p2 = pts[min(n, i + 1)]
    p3 = pts[min(n, i + 2)]
    f2, f3 = f * f, f * f * f
    return 0.5 * (
        (2.0 * p1)
        + (-p0 + p2) * f
        + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * f2
        + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * f3
    )


def make_swept_tube(name, ctrl_pts, radius_fn, mat, steps=24, segs=12, cap=True, oval=(1.0, 1.0)):
    bm = bmesh.new()
    rings = []
    for i in range(steps + 1):
        t = i / float(steps)
        p = eval_catmull_rom(ctrl_pts, t)
        p_next = eval_catmull_rom(ctrl_pts, min(1.0, t + 0.015))
        p_prev = eval_catmull_rom(ctrl_pts, max(0.0, t - 0.015))
        tang = (p_next - p_prev).normalized()
        up = Vector((0, 0, 1)) if abs(tang.z) < 0.9 else Vector((1, 0, 0))
        side = tang.cross(up).normalized()
        bi = tang.cross(side).normalized()
        r = radius_fn(t)
        ring = []
        for j in range(segs):
            a = (j / float(segs)) * math.tau
            offset = side * (math.cos(a) * r * oval[0]) + bi * (math.sin(a) * r * oval[1])
            ring.append(bm.verts.new(p + offset))
        rings.append(ring)
    for i in range(steps):
        for j in range(segs):
            nj = (j + 1) % segs
            bm.faces.new((rings[i][j], rings[i + 1][j], rings[i + 1][nj], rings[i][nj]))
    if cap:
        bm.faces.new(rings[0][::-1])
        bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return obj


def make_thick_ribbon(name, ctrl_pts, width_fn, thick, mat, steps=28, width_segs=8, fold_amp=0.0):
    """Build a solid double-sided sculpted cloth ribbon with rolled thickness (no paper-thin clipping!)."""
    bm = bmesh.new()
    # Closed cross-section profile around each spline sample: top row + bottom row
    rings = []
    for i in range(steps + 1):
        u = i / float(steps)
        p = eval_catmull_rom(ctrl_pts, u)
        p_n = eval_catmull_rom(ctrl_pts, min(1.0, u + 0.015))
        p_p = eval_catmull_rom(ctrl_pts, max(0.0, u - 0.015))
        tang = (p_n - p_p).normalized()
        # Cross vector mostly horizontal across X
        ref = Vector((0, -1, 0)) if abs(tang.y) < 0.85 else Vector((0, 0, 1))
        side = tang.cross(ref).normalized()
        if side.x < 0:
            side = -side
        norm = side.cross(tang).normalized()
        w = width_fn(u)
        ring = []
        # Top surface left -> right, then bottom surface right -> left
        for j in range(width_segs + 1):
            v = j / float(width_segs)
            s = (v - 0.5) * 2.0
            fold = math.sin(v * math.pi * 4.0 + u * 3.0) * fold_amp * (1.0 - s * s * 0.6)
            edge_t = math.sqrt(max(0.05, 1.0 - s * s * 0.85)) * thick * 0.5
            ring.append(bm.verts.new(p + side * (s * w * 0.5) + norm * (fold + edge_t)))
        for j in range(width_segs, -1, -1):
            v = j / float(width_segs)
            s = (v - 0.5) * 2.0
            fold = math.sin(v * math.pi * 4.0 + u * 3.0) * fold_amp * (1.0 - s * s * 0.6)
            edge_t = math.sqrt(max(0.05, 1.0 - s * s * 0.85)) * thick * 0.5
            ring.append(bm.verts.new(p + side * (s * w * 0.5) + norm * (fold - edge_t)))
        rings.append(ring)

    n_ring = len(rings[0])
    for i in range(steps):
        for j in range(n_ring):
            nj = (j + 1) % n_ring
            bm.faces.new((rings[i][j], rings[i + 1][j], rings[i + 1][nj], rings[i][nj]))
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return obj


def make_bevel_box(name, size, loc, mat, bevel_w=0.02, segs=2, rot=(0, 0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.rotation_euler = rot
    bpy.context.collection.objects.link(obj)
    if bevel_w > 0:
        m = obj.modifiers.new('Bevel', 'BEVEL')
        m.width = bevel_w
        m.segments = segs
        m.limit_method = 'ANGLE'
    obj.data.materials.append(mat)
    return obj


def make_upturned_crescent(name, maj_r, max_r, loc, mat, maj_seg=44, min_seg=14, span=math.pi * 1.18):
    """Symmetric upturned crescent moon (U-shape) in XZ plane facing -Y with tapered horn tips."""
    bm = bmesh.new()
    rings = []
    a_start = -math.pi * 0.5 - span * 0.5
    for i in range(maj_seg + 1):
        u = i / float(maj_seg)
        a = a_start + u * span
        ca, sa = math.cos(a), math.sin(a)
        taper = max(0.12, math.sin(u * math.pi) ** 0.62)
        mr = max_r * taper
        ring = []
        for j in range(min_seg):
            b = (j / float(min_seg)) * math.tau
            cb, sb = math.cos(b), math.sin(b)
            r = maj_r + mr * cb
            ring.append(bm.verts.new((r * ca, mr * 0.65 * sb, r * sa)))
        rings.append(ring)
    for i in range(maj_seg):
        for j in range(min_seg):
            nj = (j + 1) % min_seg
            bm.faces.new((rings[i][j], rings[i + 1][j], rings[i + 1][nj], rings[i][nj]))
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return obj


def apply_all_and_join(objs, name):
    out = []
    for o in objs:
        bpy.ops.object.select_all(action='DESELECT')
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        for mod in list(o.modifiers):
            bpy.ops.object.modifier_apply(modifier=mod.name)
        out.append(o)
    return join_objects(out, name)


# ============================================================================
# Shared Procedural Materials for Both Deities
# ============================================================================
def make_goddess_silk_mat(name='Goddess_MoonSilk', trim=False):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])

    tc = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(tc.outputs['Object'], sep.inputs['Vector'])

    ao = nt.nodes.new('ShaderNodeAmbientOcclusion')
    ao.samples = 6
    ao.inputs['Distance'].default_value = 0.24

    # Fine silk twill weave + micro-drapery sheen variation
    wave_u = nt.nodes.new('ShaderNodeTexWave')
    wave_u.wave_type = 'BANDS'
    wave_u.bands_direction = 'X'
    wave_u.inputs['Scale'].default_value = 85.0
    wave_u.inputs['Distortion'].default_value = 1.6
    nt.links.new(tc.outputs['Object'], wave_u.inputs['Vector'])

    n_brocade = nt.nodes.new('ShaderNodeTexNoise')
    n_brocade.inputs['Scale'].default_value = 14.0
    n_brocade.inputs['Detail'].default_value = 6.0
    nt.links.new(tc.outputs['Object'], n_brocade.inputs['Vector'])

    if trim:
        # Silver-ice brocade trim (云肩 border, high waist sash, sleeve cuffs)
        mix_t = nt.nodes.new('ShaderNodeMix')
        mix_t.data_type = 'RGBA'
        mix_t.inputs[6].default_value = (0.58, 0.72, 0.88, 1.0)
        mix_t.inputs[7].default_value = (0.86, 0.93, 0.99, 1.0)
        nt.links.new(n_brocade.outputs['Fac'], mix_t.inputs[0])
        nt.links.new(mix_t.outputs[2], bsdf.inputs['Base Color'])
        bsdf.inputs['Metallic'].default_value = 0.42
        bsdf.inputs['Roughness'].default_value = 0.30
    else:
        # Pure lunar ivory bodice fading gently to glacier silver-blue toward floor hem & train!
        ramp_z = nt.nodes.new('ShaderNodeValToRGB')
        ramp_z.color_ramp.elements[0].position = 0.0
        ramp_z.color_ramp.elements[0].color = (0.64, 0.77, 0.92, 1.0)  # glacial silver-blue hem
        e_mid = ramp_z.color_ramp.elements.new(0.45)
        e_mid.color = (0.86, 0.91, 0.97, 1.0)
        ramp_z.color_ramp.elements[2].position = 0.85
        ramp_z.color_ramp.elements[2].color = (0.96, 0.98, 1.00, 1.0)  # crisp moonlit ivory bodice

        z_norm = nt.nodes.new('ShaderNodeMapRange')
        z_norm.inputs['From Min'].default_value = 0.0
        z_norm.inputs['From Max'].default_value = 2.85
        nt.links.new(sep.outputs['Z'], z_norm.inputs['Value'])
        nt.links.new(z_norm.outputs['Result'], ramp_z.inputs['Fac'])

        # Soft cool silk-pleat shadow occlusion via AO
        ramp_ao = nt.nodes.new('ShaderNodeValToRGB')
        ramp_ao.color_ramp.elements[0].position = 0.15
        ramp_ao.color_ramp.elements[0].color = (0.48, 0.58, 0.74, 1.0)
        ramp_ao.color_ramp.elements[1].position = 0.88
        ramp_ao.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
        nt.links.new(ao.outputs['AO'], ramp_ao.inputs['Fac'])

        mul = nt.nodes.new('ShaderNodeMix')
        mul.data_type = 'RGBA'
        mul.blend_type = 'MULTIPLY'
        mul.inputs[0].default_value = 0.65
        nt.links.new(ramp_z.outputs['Color'], mul.inputs[6])
        nt.links.new(ramp_ao.outputs['Color'], mul.inputs[7])
        nt.links.new(mul.outputs[2], bsdf.inputs['Base Color'])

        rgh = nt.nodes.new('ShaderNodeMapRange')
        rgh.inputs['To Min'].default_value = 0.56
        rgh.inputs['To Max'].default_value = 0.36
        nt.links.new(wave_u.outputs['Fac'], rgh.inputs['Value'])
        nt.links.new(rgh.outputs['Result'], bsdf.inputs['Roughness'])
        bsdf.inputs['Metallic'].default_value = 0.08

    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.16
    bump.inputs['Distance'].default_value = 0.004
    nt.links.new(wave_u.outputs['Fac'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    return mat


def make_goddess_porcelain_skin_mat(name='Goddess_Porcelain', with_makeup=False):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])

    ao = nt.nodes.new('ShaderNodeAmbientOcclusion')
    ao.samples = 6
    ao.inputs['Distance'].default_value = 0.12

    mix_skin = nt.nodes.new('ShaderNodeMix')
    mix_skin.data_type = 'RGBA'
    mix_skin.inputs[6].default_value = (0.70, 0.76, 0.85, 1.0)  # delicate cool porcelain shadow
    mix_skin.inputs[7].default_value = (0.94, 0.96, 0.99, 1.0)  # luminous moonlit ivory porcelain
    nt.links.new(ao.outputs['AO'], mix_skin.inputs[0])

    if with_makeup:
        # Use vertex color attribute 'MakeupCol' painted directly onto exact sculpted brows/eyes/lips/花钿!
        vcol = nt.nodes.new('ShaderNodeVertexColor')
        vcol.layer_name = 'MakeupCol'
        mul = nt.nodes.new('ShaderNodeMix')
        mul.data_type = 'RGBA'
        mul.blend_type = 'MULTIPLY'
        mul.inputs[0].default_value = 1.0
        nt.links.new(mix_skin.outputs[2], mul.inputs[6])
        nt.links.new(vcol.outputs['Color'], mul.inputs[7])
        nt.links.new(mul.outputs[2], bsdf.inputs['Base Color'])
    else:
        nt.links.new(mix_skin.outputs[2], bsdf.inputs['Base Color'])

    bsdf.inputs['Roughness'].default_value = 0.40
    bsdf.inputs['Metallic'].default_value = 0.02
    return mat


def make_goddess_hair_mat():
    mat = bpy.data.materials.new('Goddess_InkHair')
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])

    tc = nt.nodes.new('ShaderNodeTexCoord')
    ao = nt.nodes.new('ShaderNodeAmbientOcclusion')
    ao.samples = 6
    ao.inputs['Distance'].default_value = 0.12

    wave = nt.nodes.new('ShaderNodeTexWave')
    wave.wave_type = 'BANDS'
    wave.bands_direction = 'X'
    wave.inputs['Scale'].default_value = 60.0
    wave.inputs['Distortion'].default_value = 3.0
    wave.inputs['Detail'].default_value = 4.0
    nt.links.new(tc.outputs['Object'], wave.inputs['Vector'])

    mix = nt.nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    mix.inputs[6].default_value = (0.015, 0.022, 0.042, 1.0)  # deep ink-indigo root
    mix.inputs[7].default_value = (0.065, 0.092, 0.155, 1.0)  # moonlit blue-black sheen
    nt.links.new(ao.outputs['AO'], mix.inputs[0])
    nt.links.new(mix.outputs[2], bsdf.inputs['Base Color'])

    bsdf.inputs['Roughness'].default_value = 0.28
    bsdf.inputs['Metallic'].default_value = 0.24

    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.34
    bump.inputs['Distance'].default_value = 0.005
    nt.links.new(wave.outputs['Fac'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    return mat


def make_silver_mat(name='MoonSilver', dark=False):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])

    tc = nt.nodes.new('ShaderNodeTexCoord')
    ao = nt.nodes.new('ShaderNodeAmbientOcclusion')
    ao.samples = 6
    ao.inputs['Distance'].default_value = 0.14
    n = nt.nodes.new('ShaderNodeTexNoise')
    n.inputs['Scale'].default_value = 22.0
    n.inputs['Detail'].default_value = 6.0
    nt.links.new(tc.outputs['Object'], n.inputs['Vector'])

    mix = nt.nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    if dark:
        mix.inputs[6].default_value = (0.07, 0.10, 0.16, 1.0)
        mix.inputs[7].default_value = (0.18, 0.24, 0.34, 1.0)
        bsdf.inputs['Metallic'].default_value = 0.26
        bsdf.inputs['Roughness'].default_value = 0.42
    else:
        mix.inputs[6].default_value = (0.58, 0.72, 0.84, 1.0)
        mix.inputs[7].default_value = (0.90, 0.95, 1.00, 1.0)
        bsdf.inputs['Metallic'].default_value = 0.84
        bsdf.inputs['Roughness'].default_value = 0.22
    nt.links.new(ao.outputs['AO'], mix.inputs[0])
    nt.links.new(mix.outputs[2], bsdf.inputs['Base Color'])

    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.14
    bump.inputs['Distance'].default_value = 0.004
    nt.links.new(n.outputs['Fac'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    return mat


def make_jade_mat(name='CeladonJade'):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])

    tc = nt.nodes.new('ShaderNodeTexCoord')
    ao = nt.nodes.new('ShaderNodeAmbientOcclusion')
    ao.samples = 6
    ao.inputs['Distance'].default_value = 0.16
    n = nt.nodes.new('ShaderNodeTexNoise')
    n.noise_type = 'MULTIFRACTAL'
    n.inputs['Scale'].default_value = 8.0
    n.inputs['Detail'].default_value = 6.0
    nt.links.new(tc.outputs['Object'], n.inputs['Vector'])

    mix = nt.nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    mix.inputs[6].default_value = (0.24, 0.44, 0.46, 1.0)
    mix.inputs[7].default_value = (0.58, 0.80, 0.78, 1.0)
    nt.links.new(n.outputs['Fac'], mix.inputs[0])

    mul = nt.nodes.new('ShaderNodeMix')
    mul.data_type = 'RGBA'
    mul.blend_type = 'MULTIPLY'
    mul.inputs[0].default_value = 0.65
    nt.links.new(mix.outputs[2], mul.inputs[6])
    nt.links.new(ao.outputs['AO'], mul.inputs[7])
    nt.links.new(mul.outputs[2], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.26
    bsdf.inputs['Metallic'].default_value = 0.10
    return mat


def make_god_robe_stone_mat(name='God_ConstellationRobe', trim=False):
    """Ancient carved dark-indigo moonstone imperial robes with subtle astral gold/silver flecks."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])

    tc = nt.nodes.new('ShaderNodeTexCoord')
    geom = nt.nodes.new('ShaderNodeNewGeometry')
    ao = nt.nodes.new('ShaderNodeAmbientOcclusion')
    ao.samples = 6
    ao.inputs['Distance'].default_value = 0.48

    n_macro = nt.nodes.new('ShaderNodeTexNoise')
    n_macro.noise_type = 'MULTIFRACTAL'
    n_macro.inputs['Scale'].default_value = 2.4
    n_macro.inputs['Detail'].default_value = 8.0
    nt.links.new(tc.outputs['Object'], n_macro.inputs['Vector'])

    n_micro = nt.nodes.new('ShaderNodeTexNoise')
    n_micro.inputs['Scale'].default_value = 24.0
    n_micro.inputs['Detail'].default_value = 8.0
    nt.links.new(tc.outputs['Object'], n_micro.inputs['Vector'])

    if trim:
        # Chased antique silver-celadon ceremonial robe brocade trim (交领 & 蔽膝 borders)
        mix_t = nt.nodes.new('ShaderNodeMix')
        mix_t.data_type = 'RGBA'
        mix_t.inputs[6].default_value = (0.34, 0.48, 0.56, 1.0)
        mix_t.inputs[7].default_value = (0.72, 0.84, 0.90, 1.0)
        nt.links.new(ao.outputs['AO'], mix_t.inputs[0])
        nt.links.new(mix_t.outputs[2], bsdf.inputs['Base Color'])
        bsdf.inputs['Metallic'].default_value = 0.54
        bsdf.inputs['Roughness'].default_value = 0.34
    else:
        mix_base = nt.nodes.new('ShaderNodeMix')
        mix_base.data_type = 'RGBA'
        mix_base.inputs[6].default_value = (0.14, 0.19, 0.28, 1.0)  # deep lunar slate-indigo stone
        mix_base.inputs[7].default_value = (0.28, 0.35, 0.46, 1.0)  # weathered pale moonstone highlight
        nt.links.new(n_macro.outputs['Fac'], mix_base.inputs[0])

        # Pointiness highlight on carved drapery ridges
        ramp_e = nt.nodes.new('ShaderNodeValToRGB')
        ramp_e.color_ramp.elements[0].position = 0.505
        ramp_e.color_ramp.elements[0].color = (0, 0, 0, 1)
        ramp_e.color_ramp.elements[1].position = 0.575
        ramp_e.color_ramp.elements[1].color = (1, 1, 1, 1)
        nt.links.new(geom.outputs['Pointiness'], ramp_e.inputs['Fac'])

        mix_e = nt.nodes.new('ShaderNodeMix')
        mix_e.data_type = 'RGBA'
        mix_e.inputs[7].default_value = (0.48, 0.58, 0.70, 1.0)
        nt.links.new(ramp_e.outputs['Color'], mix_e.inputs[0])
        nt.links.new(mix_base.outputs[2], mix_e.inputs[6])

        # Deep solemn crevice shadow via AO
        ramp_ao = nt.nodes.new('ShaderNodeValToRGB')
        ramp_ao.color_ramp.elements[0].position = 0.18
        ramp_ao.color_ramp.elements[0].color = (0.22, 0.26, 0.34, 1.0)
        ramp_ao.color_ramp.elements[1].position = 0.85
        ramp_ao.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
        nt.links.new(ao.outputs['AO'], ramp_ao.inputs['Fac'])

        mul = nt.nodes.new('ShaderNodeMix')
        mul.data_type = 'RGBA'
        mul.blend_type = 'MULTIPLY'
        mul.inputs[0].default_value = 0.80
        nt.links.new(mix_e.outputs[2], mul.inputs[6])
        nt.links.new(ramp_ao.outputs['Color'], mul.inputs[7])
        nt.links.new(mul.outputs[2], bsdf.inputs['Base Color'])

        rgh = nt.nodes.new('ShaderNodeMapRange')
        rgh.inputs['To Min'].default_value = 0.82
        rgh.inputs['To Max'].default_value = 0.48
        nt.links.new(ao.outputs['AO'], rgh.inputs['Value'])
        nt.links.new(rgh.outputs['Result'], bsdf.inputs['Roughness'])
        bsdf.inputs['Metallic'].default_value = 0.12

    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.26
    bump.inputs['Distance'].default_value = 0.012
    nt.links.new(n_micro.outputs['Fac'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    return mat


def make_god_visage_mat():
    """Weathered carved ancient celadon-marble face, ears, hands & fluted imperial beard."""
    mat = bpy.data.materials.new('God_CarvedVisage')
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])

    tc = nt.nodes.new('ShaderNodeTexCoord')
    ao = nt.nodes.new('ShaderNodeAmbientOcclusion')
    ao.samples = 6
    ao.inputs['Distance'].default_value = 0.26

    n1 = nt.nodes.new('ShaderNodeTexNoise')
    n1.noise_type = 'MULTIFRACTAL'
    n1.inputs['Scale'].default_value = 5.0
    n1.inputs['Detail'].default_value = 8.0
    nt.links.new(tc.outputs['Object'], n1.inputs['Vector'])

    n2 = nt.nodes.new('ShaderNodeTexNoise')
    n2.inputs['Scale'].default_value = 26.0
    n2.inputs['Detail'].default_value = 8.0
    nt.links.new(tc.outputs['Object'], n2.inputs['Vector'])

    mix = nt.nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    mix.inputs[6].default_value = (0.44, 0.52, 0.60, 1.0)
    mix.inputs[7].default_value = (0.76, 0.82, 0.88, 1.0)
    nt.links.new(n1.outputs['Fac'], mix.inputs[0])

    ramp_ao = nt.nodes.new('ShaderNodeValToRGB')
    ramp_ao.color_ramp.elements[0].position = 0.16
    ramp_ao.color_ramp.elements[0].color = (0.18, 0.22, 0.30, 1.0)
    ramp_ao.color_ramp.elements[1].position = 0.84
    ramp_ao.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
    nt.links.new(ao.outputs['AO'], ramp_ao.inputs['Fac'])

    mul = nt.nodes.new('ShaderNodeMix')
    mul.data_type = 'RGBA'
    mul.blend_type = 'MULTIPLY'
    mul.inputs[0].default_value = 0.88
    nt.links.new(mix.outputs[2], mul.inputs[6])
    nt.links.new(ramp_ao.outputs['Color'], mul.inputs[7])
    nt.links.new(mul.outputs[2], bsdf.inputs['Base Color'])

    rgh = nt.nodes.new('ShaderNodeMapRange')
    rgh.inputs['To Min'].default_value = 0.72
    rgh.inputs['To Max'].default_value = 0.36
    nt.links.new(ao.outputs['AO'], rgh.inputs['Value'])
    nt.links.new(rgh.outputs['Result'], bsdf.inputs['Roughness'])
    bsdf.inputs['Metallic'].default_value = 0.06

    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.22
    bump.inputs['Distance'].default_value = 0.008
    nt.links.new(n2.outputs['Fac'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    return mat


# ============================================================================
# CHARACTER 1: MOON GODDESS (public/assets/story/moon_goddess_v2.glb)
# Built facing Blender -Y -> exported facing Three.js -Z, height ~3.62m
# ============================================================================
def build_moon_goddess_v2():
    clear_scene()
    setup_cycles_metal(samples=16, device='CPU')

    silk_mat = make_goddess_silk_mat('Goddess_Silk', trim=False)
    trim_mat = make_goddess_silk_mat('Goddess_BrocadeTrim', trim=True)
    face_mat = make_goddess_porcelain_skin_mat('Goddess_FacePorcelain', with_makeup=True)
    skin_mat = make_goddess_porcelain_skin_mat('Goddess_SkinPorcelain', with_makeup=False)
    hair_mat = make_goddess_hair_mat()
    silver_mat = make_silver_mat('Goddess_CrownSilver', dark=False)
    jade_mat = make_jade_mat('Goddess_CeladonJade')

    parts = []

    # ---- 1. Sculpted Tang High-Waisted Pleated Gown (齐胸襦裙) + 3.4m Pooling Court Train ----
    # Built as a dense organic lofted surface (96 radial x 76 height) with sculpted pleats,
    # natural Tang bust/waist/hip silhouette, and asymmetric flowing floor-pooling train behind (+Y)!
    bm_gown = bmesh.new()
    n_u, n_v = 96, 76
    # Profile (radius_x, radius_y, z) from hem (z=0.005) to upper bodice collarbone edge (z=2.70)
    profile_pts = [
        (0.00, 0.56, 0.54, 0.008),
        (0.06, 0.49, 0.47, 0.16),
        (0.18, 0.43, 0.41, 0.58),
        (0.38, 0.38, 0.35, 1.18),
        (0.58, 0.36, 0.31, 1.72),
        (0.70, 0.34, 0.27, 2.02),  # gentle hip swell
        (0.79, 0.24, 0.19, 2.26),  # slender cinched empire waist
        (0.84, 0.23, 0.18, 2.35),  # tight 齐胸 sash band
        (0.92, 0.28, 0.22, 2.54),  # sculpted bust bodice
        (0.97, 0.25, 0.18, 2.66),  # upper bodice line
        (1.00, 0.18, 0.14, 2.71),  # tucks cleanly beneath chest skin & cloud-collar
    ]

    def sample_profile(t):
        for k in range(len(profile_pts) - 1):
            t0, rx0, ry0, z0 = profile_pts[k]
            t1, rx1, ry1, z1 = profile_pts[k + 1]
            if t <= t1 or k == len(profile_pts) - 2:
                f = max(0.0, min(1.0, (t - t0) / max(1e-6, t1 - t0)))
                f = f * f * (3.0 - 2.0 * f)
                return (
                    rx0 + (rx1 - rx0) * f,
                    ry0 + (ry1 - ry0) * f,
                    z0 + (z1 - z0) * f,
                )
        return profile_pts[-1][1:]

    grid = []
    for iv in range(n_v):
        tv = iv / float(n_v - 1)
        rx, ry, z = sample_profile(tv)
        ring = []
        # Pleat depth strong below waist (z < 2.26), smooth over sculpted bodice!
        skirt_w = max(0.0, min(1.0, (2.26 - z) / 0.55))
        skirt_w = skirt_w * skirt_w * (3.0 - 2.0 * skirt_w)
        hem_t = max(0.0, 1.0 - z / 1.85) ** 1.70

        for iu in range(n_u):
            ang = (iu / float(n_u)) * math.tau
            ca, sa = math.cos(ang), math.sin(ang)
            x = ca * rx
            y = sa * ry

            # Deep multi-frequency Tang silk pleats (18 primary + 36 secondary folds)
            pleat = (
                math.sin(ang * 18.0 + z * 0.55) * 0.036
                + math.sin(ang * 36.0 - z * 0.35) * 0.011
                + math.cos(ang * 9.0 + 0.4) * 0.016
            ) * skirt_w
            x += ca * pleat
            y += sa * pleat

            # Dramatic sculpted sweeping court silk train pooling behind her (+Y in Blender -> +Z in Three.js!)
            if sa > -0.08:
                back_w = max(0.0, min(1.0, (sa + 0.08) / 0.92))
                back_w = back_w * back_w * (3.0 - 2.0 * back_w)
                train = hem_t * back_w
                # Sweep 3.35m back with graceful asymmetric S-curve fan & concentric marble-floor fabric ripples
                y += train * 3.35
                x *= 1.0 + train * 1.15
                x -= (train ** 1.35) * 0.44  # slight graceful rightward sweep in Three.js view!
                if z < 0.32:
                    ripple = (
                        math.sin(ang * 12.0 + y * 2.6) * 0.038
                        + math.cos(y * 4.2) * 0.018
                    ) * train
                    z_eff = max(0.012, z + ripple)
                else:
                    z_eff = z
            else:
                z_eff = z

            ring.append(bm_gown.verts.new((x, y, z_eff)))
        grid.append(ring)

    for iv in range(n_v - 1):
        for iu in range(n_u):
            niu = (iu + 1) % n_u
            bm_gown.faces.new((grid[iv][iu], grid[iv][niu], grid[iv + 1][niu], grid[iv + 1][iu]))
    # Bottom floor cap so no open underside leaks AO
    c_bot = bm_gown.verts.new((0.0, 0.35, 0.006))
    for iu in range(n_u):
        niu = (iu + 1) % n_u
        bm_gown.faces.new((c_bot, grid[0][niu], grid[0][iu]))
    bmesh.ops.recalc_face_normals(bm_gown, faces=bm_gown.faces)
    m_gown = bpy.data.meshes.new('Goddess_Gown')
    bm_gown.to_mesh(m_gown)
    bm_gown.free()
    o_gown = bpy.data.objects.new('Goddess_Gown', m_gown)
    bpy.context.collection.objects.link(o_gown)
    o_gown.data.materials.append(silk_mat)
    parts.append(o_gown)

    # ---- 2. Sculpted Cloud-Collar Mantle (云肩) & Brocade High-Waist Sash (束带 + 绶带) ----
    # Scalloped 8-lobe Tang cloud-collar draping smoothly over shoulders & upper back!
    bm_cc = bmesh.new()
    cc_u, cc_v = 64, 18
    cc_grid = []
    for iv in range(cc_v):
        tv = iv / float(cc_v - 1)  # 0=neck collar -> 1=scalloped outer shoulder mantle edge
        z_base = 2.86 - tv * 0.44
        r_base = 0.125 + (tv ** 0.72) * 0.34
        ring = []
        for iu in range(cc_u):
            ang = (iu / float(cc_u)) * math.tau
            ca, sa = math.cos(ang), math.sin(ang)
            lobe = 1.0 + 0.12 * math.cos(ang * 8.0) * (tv ** 1.4)
            # Slightly longer scalloped point down center back (+Y) and over shoulders (±X)
            back_dip = 0.14 * max(0.0, sa) * (tv ** 1.3)
            rx_cc = r_base * 1.14 * lobe
            ry_cc = r_base * 0.80 * lobe
            fold = math.sin(ang * 16.0) * 0.008 * tv
            ring.append(bm_cc.verts.new((ca * rx_cc, sa * ry_cc + 0.015, z_base - back_dip + fold)))
        cc_grid.append(ring)
    for iv in range(cc_v - 1):
        for iu in range(cc_u):
            niu = (iu + 1) % cc_u
            bm_cc.faces.new((cc_grid[iv][iu], cc_grid[iv][niu], cc_grid[iv + 1][niu], cc_grid[iv + 1][iu]))
    bmesh.ops.recalc_face_normals(bm_cc, faces=bm_cc.faces)
    m_cc = bpy.data.meshes.new('Goddess_CloudCollar')
    bm_cc.to_mesh(m_cc)
    bm_cc.free()
    o_cc = bpy.data.objects.new('Goddess_CloudCollar', m_cc)
    bpy.context.collection.objects.link(o_cc)
    mod_sol = o_cc.modifiers.new('Solidify', 'SOLIDIFY')
    mod_sol.thickness = 0.014
    mod_sol.offset = 0.2
    o_cc.data.materials.append(trim_mat)
    parts.append(o_cc)

    # High-waisted brocade sash band + central bow knot + carved celadon-jade waist pendant (玉佩)
    bm_sash = bmesh.new()
    s_u, s_v = 56, 8
    s_grid = []
    for iv in range(s_v):
        tv = iv / float(s_v - 1)
        z = 2.26 + tv * 0.13
        bulge = math.sin(tv * math.pi) * 0.018
        ring = []
        for iu in range(s_u):
            ang = (iu / float(s_u)) * math.tau
            ca, sa = math.cos(ang), math.sin(ang)
            ring.append(bm_sash.verts.new((ca * (0.258 + bulge), sa * (0.205 + bulge), z)))
        s_grid.append(ring)
    for iv in range(s_v - 1):
        for iu in range(s_u):
            niu = (iu + 1) % s_u
            bm_sash.faces.new((s_grid[iv][iu], s_grid[iv][niu], s_grid[iv + 1][niu], s_grid[iv + 1][iu]))
    bmesh.ops.recalc_face_normals(bm_sash, faces=bm_sash.faces)
    m_sash = bpy.data.meshes.new('Goddess_WaistSash')
    bm_sash.to_mesh(m_sash)
    bm_sash.free()
    o_sash = bpy.data.objects.new('Goddess_WaistSash', m_sash)
    bpy.context.collection.objects.link(o_sash)
    o_sash.data.materials.append(trim_mat)
    parts.append(o_sash)

    # Twin sculpted 3D silk sash ribbons (绶带) cascading gracefully down the front (-Y)
    for sx in (-1.0, 1.0):
        parts.append(make_thick_ribbon(
            f'Goddess_FrontSash_{sx}',
            [
                Vector((sx * 0.055, -0.225, 2.31)),
                Vector((sx * 0.085, -0.345, 1.72)),
                Vector((sx * 0.125, -0.425, 0.96)),
                Vector((sx * 0.165, -0.490, 0.16)),
            ],
            lambda u: 0.068 + u * 0.036, 0.012, trim_mat, steps=26, width_segs=6, fold_amp=0.008,
        ))

    # Carved celadon-jade annular pendant (玉佩) at front waist
    bm_p = bmesh.new()
    for i in range(28):
        a = (i / 28.0) * math.tau
        ca, sa = math.cos(a), math.sin(a)
        for j in range(10):
            b = (j / 10.0) * math.tau
            cb, sb = math.cos(b), math.sin(b)
            r = 0.054 + 0.014 * cb
            bm_p.verts.new((r * ca, -0.238 + 0.010 * sb, 2.16 + r * sa))
    bm_p.verts.ensure_lookup_table()
    for i in range(28):
        ni = (i + 1) % 28
        for j in range(10):
            nj = (j + 1) % 10
            bm_p.faces.new((bm_p.verts[i * 10 + j], bm_p.verts[ni * 10 + j], bm_p.verts[ni * 10 + nj], bm_p.verts[i * 10 + nj]))
    bmesh.ops.recalc_face_normals(bm_p, faces=bm_p.faces)
    m_p = bpy.data.meshes.new('Goddess_JadePendant')
    bm_p.to_mesh(m_p)
    bm_p.free()
    o_p = bpy.data.objects.new('Goddess_JadePendant', m_p)
    bpy.context.collection.objects.link(o_p)
    o_p.data.materials.append(jade_mat)
    parts.append(o_p)

    # ---- 3. Sculpted Wide Flowing Tang Court Sleeves (大袖衫) & Articulated Arms/Hands ----
    # Note: Built in Blender coords where -Y is front! After 180° Z flip, Blender +X -> Three.js -X.
    # Right arm (Three.js -X -> Blender +X) reaches gracefully outward to touch the animated 披帛!
    # Left arm (Three.js +X -> Blender -X) bends serenely across lower chest/waist!
    arm_r_pts = [
        Vector((0.28,  0.01, 2.66)),
        Vector((0.44, -0.05, 2.34)),
        Vector((0.55, -0.20, 2.10)),
        Vector((0.63, -0.34, 2.18)),
    ]
    arm_l_pts = [
        Vector((-0.28,  0.01, 2.66)),
        Vector((-0.42, -0.03, 2.34)),
        Vector((-0.34, -0.20, 2.16)),
        Vector((-0.15, -0.33, 2.26)),
    ]
    # Build sculpted 3D bell-shaped hanging Tang sleeves directly wrapping each arm!
    for label, pts, sgn in (('R', arm_r_pts, 1.0), ('L', arm_l_pts, -1.0)):
        bm_sl = bmesh.new()
        n_su, n_sv = 32, 26
        sl_rings = []
        for iv in range(n_sv):
            t = iv / float(n_sv - 1)
            p = eval_catmull_rom(pts, t)
            pn = eval_catmull_rom(pts, min(1.0, t + 0.02))
            pp = eval_catmull_rom(pts, max(0.0, t - 0.02))
            tang = (pn - pp).normalized()
            side = tang.cross(Vector((0, 0, 1))).normalized()
            bi = tang.cross(side).normalized()
            # Upper arm fits gracefully; forearm drapes down into a deep flowing Tang bell sleeve!
            r_top = 0.088 + 0.025 * math.sin(t * math.pi)
            drape_hang = (max(0.0, t - 0.18) / 0.82) ** 1.25 * 0.92
            ring = []
            for iu in range(n_su):
                a = (iu / float(n_su)) * math.tau
                ca, sa = math.cos(a), math.sin(a)
                # Bottom half of sleeve (sa < 0) stretches downward in sculpted flowing fabric folds!
                hang_w = max(0.0, -sa) ** 1.35
                fold = math.sin(a * 8.0 + t * 5.0) * 0.018 * (0.3 + hang_w)
                off_s = side * (ca * (r_top + 0.055 * hang_w + fold))
                off_b = bi * (sa * r_top)
                # Gravity pulls the hanging silk straight downward (-Z) and slightly backward (+Y wind)
                grav = Vector((sgn * 0.06 * drape_hang * hang_w, 0.14 * drape_hang * hang_w, -drape_hang * hang_w))
                ring.append(bm_sl.verts.new(p + off_s + off_b + grav))
            sl_rings.append(ring)
        for iv in range(n_sv - 1):
            for iu in range(n_su):
                niu = (iu + 1) % n_su
                bm_sl.faces.new((sl_rings[iv][iu], sl_rings[iv + 1][iu], sl_rings[iv + 1][niu], sl_rings[iv][niu]))
        bmesh.ops.recalc_face_normals(bm_sl, faces=bm_sl.faces)
        m_sl = bpy.data.meshes.new(f'Goddess_Sleeve_{label}')
        bm_sl.to_mesh(m_sl)
        bm_sl.free()
        o_sl = bpy.data.objects.new(f'Goddess_Sleeve_{label}', m_sl)
        bpy.context.collection.objects.link(o_sl)
        mod_s = o_sl.modifiers.new('Solidify', 'SOLIDIFY')
        mod_s.thickness = 0.012
        mod_s.offset = -0.3
        o_sl.data.materials.append(silk_mat)
        parts.append(o_sl)

    # Sculpted porcelain wrists, palms & graceful slender posed fingers!
    def build_sculpted_hand(name, wrist_pos, dir_vec, up_vec, side_sgn):
        bm_h = bmesh.new()
        d = dir_vec.normalized()
        u = up_vec.normalized()
        s = d.cross(u).normalized()
        u = s.cross(d).normalized()
        # Wrist cylinder
        ret = bmesh.ops.create_cone(bm_h, cap_ends=True, segments=12, radius1=0.036, radius2=0.028, depth=0.11)
        rot_m = Matrix((s, u, d)).transposed().to_4x4()
        bmesh.ops.transform(bm_h, matrix=Matrix.Translation(wrist_pos) @ rot_m, verts=ret['verts'])
        # Tapered sculpted palm
        palm_c = wrist_pos + d * 0.075
        ret_p = bmesh.ops.create_uvsphere(bm_h, u_segments=12, v_segments=10, radius=1.0)
        bmesh.ops.scale(bm_h, vec=(0.036, 0.017, 0.048), verts=ret_p['verts'])
        bmesh.ops.transform(bm_h, matrix=Matrix.Translation(palm_c) @ rot_m, verts=ret_p['verts'])
        # 4 delicate arched fingers + thumb
        for fi, (fx, flen, curl) in enumerate(((-0.025, 0.068, 0.18), (-0.008, 0.078, 0.14), (0.010, 0.074, 0.24), (0.026, 0.058, 0.34))):
            f_base = palm_c + s * (fx * side_sgn) + d * 0.038
            f_mid = f_base + d * (flen * 0.55) - u * (flen * curl * 0.4)
            f_tip = f_mid + d * (flen * 0.45) - u * (flen * curl * 0.9)
            for p0, p1, r0, r1 in ((f_base, f_mid, 0.0075, 0.0062), (f_mid, f_tip, 0.0062, 0.0042)):
                fv = p1 - p0
                fl = fv.length
                fn = fv.normalized()
                fup = Vector((0, 0, 1)) if abs(fn.z) < 0.9 else Vector((1, 0, 0))
                fs = fn.cross(fup).normalized()
                fb = fn.cross(fs).normalized()
                rf = bmesh.ops.create_cone(bm_h, cap_ends=True, segments=8, radius1=r0, radius2=r1, depth=fl)
                fm = Matrix.Translation((p0 + p1) * 0.5) @ Matrix((fs, fb, fn)).transposed().to_4x4()
                bmesh.ops.transform(bm_h, matrix=fm, verts=rf['verts'])
        # Thumb
        t_base = palm_c - s * (0.034 * side_sgn) + d * 0.005
        t_tip = t_base - s * (0.026 * side_sgn) + d * 0.048 - u * 0.012
        tv = t_tip - t_base
        tn = tv.normalized()
        ts = tn.cross(Vector((0, 0, 1))).normalized()
        tb = tn.cross(ts).normalized()
        rt = bmesh.ops.create_cone(bm_h, cap_ends=True, segments=8, radius1=0.009, radius2=0.005, depth=tv.length)
        bmesh.ops.transform(bm_h, matrix=Matrix.Translation((t_base + t_tip) * 0.5) @ Matrix((ts, tb, tn)).transposed().to_4x4(), verts=rt['verts'])

        bmesh.ops.recalc_face_normals(bm_h, faces=bm_h.faces)
        mh = bpy.data.meshes.new(name)
        bm_h.to_mesh(mh)
        bm_h.free()
        oh = bpy.data.objects.new(name, mh)
        bpy.context.collection.objects.link(oh)
        oh.data.materials.append(skin_mat)
        return oh

    parts.append(build_sculpted_hand('Goddess_Hand_R', Vector((0.61, -0.32, 2.16)), Vector((0.32, -0.62, 0.55)), Vector((0, 0, 1)), 1.0))
    parts.append(build_sculpted_hand('Goddess_Hand_L', Vector((-0.19, -0.31, 2.24)), Vector((0.68, -0.52, 0.35)), Vector((0, 0, 1)), -1.0))

    # ---- 4. Sculpted Porcelain Neck, Décolletage Collarbones & Serene Tang Celestial Face ----
    # Sculpted neck + upper chest skin
    bm_sk = bmesh.new()
    ret_n = bmesh.ops.create_cone(bm_sk, cap_ends=True, segments=24, radius1=0.078, radius2=0.060, depth=0.34)
    bmesh.ops.translate(bm_sk, vec=(0, -0.02, 2.94), verts=ret_n['verts'])
    ret_c = bmesh.ops.create_uvsphere(bm_sk, u_segments=24, v_segments=16, radius=1.0)
    bmesh.ops.scale(bm_sk, vec=(0.205, 0.115, 0.125), verts=ret_c['verts'])
    bmesh.ops.translate(bm_sk, vec=(0, -0.03, 2.75), verts=ret_c['verts'])
    bmesh.ops.recalc_face_normals(bm_sk, faces=bm_sk.faces)
    m_sk = bpy.data.meshes.new('Goddess_NeckChest')
    bm_sk.to_mesh(m_sk)
    bm_sk.free()
    o_sk = bpy.data.objects.new('Goddess_NeckChest', m_sk)
    bpy.context.collection.objects.link(o_sk)
    o_sk.data.materials.append(skin_mat)
    parts.append(o_sk)

    # High-density sculpted Tang celestial head (facing Blender -Y) with vertex-painted classical features!
    bm_hd = bmesh.new()
    bmesh.ops.create_uvsphere(bm_hd, u_segments=64, v_segments=48, radius=0.184)
    for v in bm_hd.verts:
        x, y, z = v.co.x, v.co.y, v.co.z
        x *= 0.84
        z *= 1.13
        y *= 0.92
        # Delicate oval Tang chin taper
        if z < 0.0:
            ct = min(1.0, abs(z) / 0.208)
            x *= 1.0 - 0.36 * (ct ** 1.35)
            if y < 0.0:
                y *= 1.0 + 0.06 * ct
        if y < 0.0:
            # Gentle noble brow ridge
            if abs(x) < 0.105 and 0.028 < z < 0.074:
                bu = math.cos((x / 0.105) * math.pi * 0.5)
                bv = math.sin(((z - 0.028) / 0.046) * math.pi)
                y -= 0.012 * bu * bv
            # Delicate sunken orbital hollows + serene half-lowered almond eyelids
            for sx in (-1.0, 1.0):
                ex = (x - sx * 0.056) / 0.038
                ez = (z - 0.012) / 0.026
                er2 = ex * ex + ez * ez
                if er2 < 1.0:
                    y += 0.016 * ((1.0 - er2) ** 1.5)
                    # Sculpted almond upper eyelid curve
                    lz = (z - (0.016 - 0.005 * (ex * ex))) / 0.010
                    if abs(ex) < 0.78 and abs(lz) < 1.0:
                        y -= 0.011 * (1.0 - ex * ex / 0.64) * (1.0 - lz * lz)
            # Refined straight classical Tang nose bridge & delicate nasal tip
            if abs(x) < 0.028 and -0.058 < z < 0.046:
                nx = 1.0 - abs(x) / 0.028
                nz = (z + 0.058) / 0.104
                prof = math.sin(min(1.0, nz * 1.12) * math.pi) * 0.027 + (1.0 - nz) * 0.012
                y -= (nx ** 1.25) * prof
                if z < -0.042:
                    y += 0.006 * nx * (1.0 - (z + 0.058) / 0.016)
            # Soft luminous cheekbones
            for sx in (-1.0, 1.0):
                cx = (x - sx * 0.078) / 0.048
                cz = (z + 0.026) / 0.038
                cr2 = cx * cx + cz * cz
                if cr2 < 1.0:
                    y -= 0.011 * (1.0 - cr2)
            # Sculpted cupid's-bow lips
            if abs(x) < 0.044 and -0.118 < z < -0.072:
                lx = 1.0 - (x / 0.044) ** 2
                mid = -0.095 + 0.004 * (1.0 - abs(x) / 0.044)
                dz = z - mid
                bulge = math.exp(-((abs(dz) - 0.009) / 0.008) ** 2) * 0.012
                part = math.exp(-(dz / 0.0038) ** 2) * 0.008
                y -= lx * (bulge - part)
        v.co.x, v.co.y, v.co.z = x, y, z

    bmesh.ops.recalc_face_normals(bm_hd, faces=bm_hd.faces)
    # Paint exact sub-millimeter vertex colors for classical Tang willow brows, almond eyes, 花钿 & pale plum lips!
    col_layer = bm_hd.loops.layers.color.new('MakeupCol')
    for f in bm_hd.faces:
        for loop in f.loops:
            vx, vy, vz = loop.vert.co.x, loop.vert.co.y, loop.vert.co.z
            r, g, b = 1.0, 1.0, 1.0
            if vy < -0.06:
                # Willow-leaf eyebrows (远山眉)
                for sx in (-1.0, 1.0):
                    bx = (vx - sx * 0.056) / 0.036
                    brow_z = 0.044 + 0.010 * (1.0 - bx * bx) - 0.005 * (bx * sx)
                    if abs(bx) < 1.0 and abs(vz - brow_z) < 0.0065:
                        w = (1.0 - abs(vz - brow_z) / 0.0065) * (1.0 - bx * bx * 0.6)
                        r = r * (1 - 0.72 * w) + 0.12 * 0.72 * w
                        g = g * (1 - 0.72 * w) + 0.16 * 0.72 * w
                        b = b * (1 - 0.72 * w) + 0.28 * 0.72 * w
                    # Almond upper eyelid lash line & calm dark-indigo iris gazing down
                    ex = (vx - sx * 0.055) / 0.028
                    lid_z = 0.016 - 0.004 * (ex * ex)
                    if abs(ex) < 1.0 and abs(vz - lid_z) < 0.006:
                        w = (1.0 - abs(vz - lid_z) / 0.006) * (1.0 - ex * ex * 0.4)
                        r = r * (1 - 0.85 * w) + 0.06 * 0.85 * w
                        g = g * (1 - 0.85 * w) + 0.10 * 0.85 * w
                        b = b * (1 - 0.85 * w) + 0.18 * 0.85 * w
                    iris_d = math.hypot((vx - sx * 0.055) / 0.012, (vz - 0.008) / 0.009)
                    if iris_d < 1.0:
                        w = (1.0 - iris_d) * 0.88
                        r = r * (1 - w) + 0.08 * w
                        g = g * (1 - w) + 0.13 * w
                        b = b * (1 - w) + 0.24 * w
                # Pale cold-plum Tang lips
                if abs(vx) < 0.036 and -0.112 < vz < -0.078:
                    lx = 1.0 - (vx / 0.036) ** 2
                    lz = 1.0 - ((vz + 0.095) / 0.015) ** 2
                    if lz > 0:
                        w = lx * lz * 0.65
                        r = r * (1 - w) + 0.64 * w
                        g = g * (1 - w) + 0.48 * w
                        b = b * (1 - w) + 0.58 * w
                # Forehead azure lunar crescent mark (月牙花钿)
                hd_d = abs(math.hypot(vx, vz - 0.078) - 0.013)
                if hd_d < 0.0038 and vz < 0.081:
                    w = 1.0 - hd_d / 0.0038
                    r = r * (1 - 0.72 * w) + 0.45 * 0.72 * w
                    g = g * (1 - 0.72 * w) + 0.74 * 0.72 * w
                    b = b * (1 - 0.72 * w) + 0.96 * 0.72 * w
            loop[col_layer] = (r, g, b, 1.0)

    m_hd = bpy.data.meshes.new('Goddess_Head')
    bm_hd.to_mesh(m_hd)
    bm_hd.free()
    o_hd = bpy.data.objects.new('Goddess_Head', m_hd)
    o_hd.location = (0, -0.03, 3.21)
    o_hd.rotation_euler = (0.08, 0, 0)  # serene downward gaze toward stair (-Y tilts down on +X rot)
    bpy.context.collection.objects.link(o_hd)
    o_hd.data.materials.append(face_mat)
    parts.append(o_hd)

    # ---- 5. Sculpted Ink-Black Tang Coiffure (云鬓 + 高云髻 + Cascading Waterfall Hair 长发如瀑) ----
    # Fitted crown hair cap with carved strand waves
    bm_hc = bmesh.new()
    bmesh.ops.create_uvsphere(bm_hc, u_segments=36, v_segments=24, radius=0.198)
    for v in bm_hc.verts:
        # Cut open front face below forehead hairline
        if v.co.y < -0.055 and v.co.z < 0.085:
            v.co.y = -0.055
        ang = math.atan2(v.co.y, v.co.x)
        strand = math.sin(ang * 36.0) * 0.004
        v.co.x = v.co.x * 0.96 + math.cos(ang) * strand
        v.co.y = v.co.y * 1.05 + math.sin(ang) * strand
        v.co.z *= 1.12
    m_hc = bpy.data.meshes.new('Goddess_HairCap')
    bm_hc.to_mesh(m_hc)
    bm_hc.free()
    o_hc = bpy.data.objects.new('Goddess_HairCap', m_hc)
    o_hc.location = (0, 0.015, 3.24)
    o_hc.rotation_euler = (0.28, 0, 0)
    bpy.context.collection.objects.link(o_hc)
    o_hc.data.materials.append(hair_mat)
    parts.append(o_hc)

    # Voluminous side-swept temple hair locks (云鬓) framing cheeks & shoulders
    for sx in (-1.0, 1.0):
        parts.append(make_swept_tube(
            f'Goddess_TempleLock_{sx}',
            [
                Vector((sx * 0.13, -0.06, 3.30)),
                Vector((sx * 0.175, -0.01, 3.14)),
                Vector((sx * 0.165,  0.05, 2.94)),
                Vector((sx * 0.195,  0.14, 2.66)),
                Vector((sx * 0.170,  0.19, 2.38)),
            ],
            lambda t: 0.048 * (1.0 - 0.45 * t), hair_mat, steps=20, segs=10, oval=(0.85, 1.15),
        ))
        bm_sw = bmesh.new()
        bmesh.ops.create_uvsphere(bm_sw, u_segments=18, v_segments=14, radius=0.094)
        bmesh.ops.scale(bm_sw, vec=(0.76, 1.06, 1.24), verts=bm_sw.verts)
        m_sw = bpy.data.meshes.new(f'Goddess_HairSwell_{sx}')
        bm_sw.to_mesh(m_sw)
        bm_sw.free()
        o_sw = bpy.data.objects.new(f'Goddess_HairSwell_{sx}', m_sw)
        o_sw.location = (sx * 0.142, 0.04, 3.28)
        bpy.context.collection.objects.link(o_sw)
        o_sw.data.materials.append(hair_mat)
        parts.append(o_sw)

    # Tall asymmetric Tang high chignon (高云髻)
    for cname, loc, sc, rot in (
        ('Chignon_Base', (0.01, 0.045, 3.47), (0.128, 0.132, 0.172), (0.18, 0.0, 0.0)),
        ('Chignon_Loop', (-0.03, 0.085, 3.60), (0.095, 0.092, 0.135), (0.26, 0.18, 0.0)),
    ):
        bm_ch = bmesh.new()
        bmesh.ops.create_uvsphere(bm_ch, u_segments=24, v_segments=18, radius=1.0)
        for v in bm_ch.verts:
            ang = math.atan2(v.co.y, v.co.x)
            groove = 1.0 + 0.045 * math.sin(ang * 24.0)
            v.co.x *= sc[0] * groove
            v.co.y *= sc[1] * groove
            v.co.z *= sc[2]
        m_ch = bpy.data.meshes.new(cname)
        bm_ch.to_mesh(m_ch)
        bm_ch.free()
        o_ch = bpy.data.objects.new(cname, m_ch)
        o_ch.location = loc
        o_ch.rotation_euler = rot
        bpy.context.collection.objects.link(o_ch)
        o_ch.data.materials.append(hair_mat)
        parts.append(o_ch)

    # Sculpted cascading waterfall back hair (长发如瀑) — thick rippled solid silk-hair curtain!
    parts.append(make_thick_ribbon(
        'Goddess_WaterfallHair',
        [
            Vector((0.0,   0.12, 3.28)),
            Vector((0.0,   0.25, 2.86)),
            Vector((-0.01, 0.31, 2.34)),
            Vector((-0.02, 0.38, 1.76)),
            Vector((-0.04, 0.46, 1.24)),
        ],
        lambda u: (0.30 + math.sin(u * math.pi * 0.85) * 0.20) * (1.0 - (u ** 3.0) * 0.45),
        0.046, hair_mat, steps=30, width_segs=14, fold_amp=0.016,
    ))

    # ---- 6. Integrated Sculpted Silver Filigree Crescent Crown & Carved Jade Hairpin (新月凤冠 + 玉簪) ----
    # Positioned directly atop her 云髻 at Z = 3.50m, facing -Y (-> -Z)!
    parts.append(make_upturned_crescent(
        'Goddess_DiademOuter', 0.165, 0.020, (0, -0.145, 3.56), silver_mat, 40, 12, span=math.pi * 1.18,
    ))
    parts.append(make_upturned_crescent(
        'Goddess_DiademInner', 0.128, 0.012, (0, -0.150, 3.58), silver_mat, 36, 10, span=math.pi * 1.06,
    ))
    # 7 jade pearls nestled inside the filigree crescent
    bm_prl = bmesh.new()
    for i in range(-3, 4):
        ang = -math.pi * 0.5 + i * 0.24
        px = math.cos(ang) * 0.146
        pz = 3.565 + math.sin(ang) * 0.146
        ret = bmesh.ops.create_uvsphere(bm_prl, u_segments=12, v_segments=10, radius=0.016 if i == 0 else 0.011)
        bmesh.ops.translate(bm_prl, vec=(px, -0.158, pz), verts=ret['verts'])
    m_prl = bpy.data.meshes.new('Goddess_DiademPearls')
    bm_prl.to_mesh(m_prl)
    bm_prl.free()
    o_prl = bpy.data.objects.new('Goddess_DiademPearls', m_prl)
    bpy.context.collection.objects.link(o_prl)
    o_prl.data.materials.append(jade_mat)
    parts.append(o_prl)

    # Asymmetric carved celadon-jade hairpin (雕云玉簪) piercing the chignon + silver 如意云头 finial & pearl drop
    bm_pin = bmesh.new()
    bmesh.ops.create_cone(bm_pin, cap_ends=True, segments=14, radius1=0.005, radius2=0.013, depth=0.48)
    bmesh.ops.rotate(bm_pin, cent=(0, 0, 0), matrix=Matrix.Rotation(1.24, 3, 'Y'), verts=bm_pin.verts)
    bmesh.ops.rotate(bm_pin, cent=(0, 0, 0), matrix=Matrix.Rotation(0.16, 3, 'Z'), verts=bm_pin.verts)
    bmesh.ops.translate(bm_pin, vec=(0.02, 0.06, 3.50), verts=bm_pin.verts)
    m_pin = bpy.data.meshes.new('Goddess_Hairpin')
    bm_pin.to_mesh(m_pin)
    bm_pin.free()
    o_pin = bpy.data.objects.new('Goddess_Hairpin', m_pin)
    bpy.context.collection.objects.link(o_pin)
    o_pin.data.materials.append(jade_mat)
    parts.append(o_pin)

    for ox, oz, sr in ((0.24, 3.58, 0.028), (0.27, 3.595, 0.020), (0.25, 3.555, 0.018)):
        bm_r = bmesh.new()
        bmesh.ops.create_uvsphere(bm_r, u_segments=14, v_segments=12, radius=sr)
        bmesh.ops.scale(bm_r, vec=(1.2, 0.85, 0.95), verts=bm_r.verts)
        m_r = bpy.data.meshes.new(f'Goddess_Ruyi_{ox}')
        bm_r.to_mesh(m_r)
        bm_r.free()
        o_r = bpy.data.objects.new(f'Goddess_Ruyi_{ox}', m_r)
        o_r.location = (ox, 0.03, oz)
        bpy.context.collection.objects.link(o_r)
        o_r.data.materials.append(silver_mat)
        parts.append(o_r)

    bm_drp = bmesh.new()
    bmesh.ops.create_cone(bm_drp, cap_ends=True, segments=10, radius1=0.016, radius2=0.004, depth=0.085)
    m_drp = bpy.data.meshes.new('Goddess_PinDrop')
    bm_drp.to_mesh(m_drp)
    bm_drp.free()
    o_drp = bpy.data.objects.new('Goddess_PinDrop', m_drp)
    o_drp.location = (0.25, 0.03, 3.50)
    bpy.context.collection.objects.link(o_drp)
    o_drp.data.materials.append(jade_mat)
    parts.append(o_drp)

    # ---- 7. Merge, Decimate to ~32k tris, Smart UV, 2K Self-Bake & Export ----
    mesh_obj = apply_all_and_join(parts, 'MoonGoddessV2')
    tris = decimate_to_target(mesh_obj, target_tris=32000)
    set_smooth_weighted(mesh_obj, angle_deg=44.0)
    print(f'[moon_goddess_v2] game mesh {tris:,} tris; unwrapping UVs...', flush=True)
    smart_uv_unwrap(mesh_obj, angle_limit_deg=60.0, island_margin=0.005)

    tex_dir = tempfile.mkdtemp(prefix='story_goddess_v2_')
    bake_pbr_to_material(
        mesh_obj, None, 'MoonGoddessV2Mat', tex_dir,
        size=2048, ao_samples=14,
    )
    orient_and_ground_for_three([mesh_obj], ground_z=True, flip_front_minus_y_to_minus_z=True)
    out_glb = os.path.join(REPO_ROOT, 'public', 'assets', 'story', 'moon_goddess_v2.glb')
    export_glb([mesh_obj], out_glb)


# ============================================================================
# CHARACTER 2: MOON GOD (public/assets/story/moon_god_v2.glb)
# Colossal ancient seated Tang/Han emperor matching moon_throne.glb exact geometry!
# Built facing Blender -Y -> exported facing Three.js -Z, NOT re-grounded!
# ============================================================================
def build_moon_god_v2():
    clear_scene()
    setup_cycles_metal(samples=16, device='CPU')

    robe_mat = make_god_robe_stone_mat('God_StoneRobe', trim=False)
    trim_mat = make_god_robe_stone_mat('God_RobeTrim', trim=True)
    visage_mat = make_god_visage_mat()
    cap_mat = make_silver_mat('God_CrownCap', dark=True)
    silver_mat = make_silver_mat('God_CrownSilver', dark=False)
    jade_mat = make_jade_mat('God_CrownJade')

    parts = []

    # ---- 1. Colossal Seated Lower Robes & Deep Stone-Carved U-Catenary Drapery ----
    # Sits cleanly atop throne seat (Z = 2.52m), drapes over thighs/knees down onto plinth (Z = 1.22m)!
    bm_low = bmesh.new()
    n_u, n_v = 72, 42
    low_grid = []
    for iv in range(n_v):
        tv = iv / float(n_v - 1)  # 0 = plinth foot Z=1.24 -> 1 = waist Z=3.20
        z = 1.24 + tv * 1.96
        # Broad draped seated hem flaring onto plinth, projecting forward over knees around Z=2.65m!
        knee_bump = math.exp(-((z - 2.66) / 0.62) ** 2)
        rx = 1.54 - tv * 0.30 + knee_bump * 0.14
        ry_back = 0.88 - tv * 0.12
        ry_front = 1.38 - (1.0 - tv) * 0.16 + knee_bump * 0.34
        ring = []
        for iu in range(n_u):
            ang = (iu / float(n_u)) * math.tau
            ca, sa = math.cos(ang), math.sin(ang)
            x = ca * rx
            y = sa * (ry_front if sa < 0 else ry_back)
            # Twin sculpted seated knees projecting forward (-Y) at |x| ~ 0.80, z ~ 2.65
            if sa < -0.15:
                knee_l = math.exp(-((x + 0.78) / 0.44) ** 2)
                knee_r = math.exp(-((x - 0.78) / 0.44) ** 2)
                y -= (knee_l + knee_r) * 0.28 * knee_bump
                # Deep Tang Buddhist-sculpture catenary U-folds slung between his knees!
                center_w = math.exp(-((x) / 0.56) ** 2)
                catenary = math.sin(z * 13.5 - (x * x) * 5.2) * 0.055 * center_w
                y += catenary
            # Crisp architectural vertical fluted stone drapery folds around flanks & lower hem
            flute = math.sin(ang * 18.0) * 0.048 + math.cos(ang * 9.0) * 0.025
            x += ca * flute
            y += sa * flute * 0.85
            ring.append(bm_low.verts.new((x, y + 0.10, z)))
        low_grid.append(ring)

    for iv in range(n_v - 1):
        for iu in range(n_u):
            niu = (iu + 1) % n_u
            bm_low.faces.new((low_grid[iv][iu], low_grid[iv][niu], low_grid[iv + 1][niu], low_grid[iv + 1][iu]))
    bmesh.ops.recalc_face_normals(bm_low, faces=bm_low.faces)
    m_low = bpy.data.meshes.new('God_LowerRobe')
    bm_low.to_mesh(m_low)
    bm_low.free()
    o_low = bpy.data.objects.new('God_LowerRobe', m_low)
    bpy.context.collection.objects.link(o_low)
    o_low.data.materials.append(robe_mat)
    parts.append(o_low)

    # Sculpted upturned-toe imperial cloud boots (云头履) resting solidly on throne plinth cap (Z = 1.24m)
    for sx in (-1.0, 1.0):
        bm_bt = bmesh.new()
        bmesh.ops.create_uvsphere(bm_bt, u_segments=16, v_segments=12, radius=1.0)
        for v in bm_bt.verts:
            x, y, z = v.co.x * 0.24, v.co.y * 0.44, v.co.z * 0.16
            if y < -0.15:
                z += (-y - 0.15) * 0.42  # classic upturned imperial cloud-shoe toe
            if z < -0.10:
                z = -0.10
            v.co.x, v.co.y, v.co.z = x, y, z
        m_bt = bpy.data.meshes.new(f'God_Boot_{sx}')
        bm_bt.to_mesh(m_bt)
        bm_bt.free()
        o_bt = bpy.data.objects.new(f'God_Boot_{sx}', m_bt)
        o_bt.location = (sx * 0.72, -1.26, 1.33)
        o_bt.rotation_euler = (0, 0, sx * -0.18)
        bpy.context.collection.objects.link(o_bt)
        o_bt.data.materials.append(cap_mat)
        parts.append(o_bt)

    # ---- 2. Sculpted Monumental Imperial Torso, Broad Sloped Shoulders & Crossed 交领 Lapels ----
    bm_tor = bmesh.new()
    tor_prof = [
        (1.24, 0.86, 2.95),
        (1.30, 0.90, 3.60),
        (1.52, 0.96, 4.30),
        (1.64, 0.94, 4.76),  # broad heroic imperial shoulders
        (1.34, 0.78, 5.06),  # sloped trapezius
        (0.84, 0.56, 5.26),  # high collar base
        (0.44, 0.36, 5.40),  # snug collar around neck
    ]
    t_segs = 48
    t_rings = []
    for rx, ry, z in tor_prof:
        ring = []
        for j in range(t_segs):
            a = (j / float(t_segs)) * math.tau
            ca, sa = math.cos(a), math.sin(a)
            fold = math.sin(a * 12.0 + z * 1.4) * 0.025
            ring.append(bm_tor.verts.new((ca * (rx + fold), sa * (ry + fold) + 0.34, z)))
        t_rings.append(ring)
    for i in range(len(t_rings) - 1):
        for j in range(t_segs):
            nj = (j + 1) % t_segs
            bm_tor.faces.new((t_rings[i][j], t_rings[i][nj], t_rings[i + 1][nj], t_rings[i + 1][j]))
    bm_tor.faces.new(t_rings[-1])
    bmesh.ops.recalc_face_normals(bm_tor, faces=bm_tor.faces)
    m_tor = bpy.data.meshes.new('God_Torso')
    bm_tor.to_mesh(m_tor)
    bm_tor.free()
    o_tor = bpy.data.objects.new('God_Torso', m_tor)
    bpy.context.collection.objects.link(o_tor)
    o_tor.data.materials.append(robe_mat)
    parts.append(o_tor)

    # Thick carved layered crossed V-collar lapels (交领右衽) with silver-celadon brocade border!
    for sx in (-1.0, 1.0):
        parts.append(make_swept_tube(
            f'God_Lapel_{sx}',
            [
                Vector((sx * 0.42,  0.10, 5.36)),
                Vector((sx * 0.62, -0.44, 4.86)),
                Vector((sx * 0.18, -0.66, 4.24)),
                Vector((-sx * 0.22, -0.72, 3.68)),
            ],
            lambda t: 0.135 - 0.015 * t, trim_mat, steps=22, segs=12, oval=(1.3, 0.72),
        ))
        # Inner stepped white-jade under-collar piping (中衣)
        parts.append(make_swept_tube(
            f'God_InnerCollar_{sx}',
            [
                Vector((sx * 0.34,  0.02, 5.38)),
                Vector((sx * 0.44, -0.44, 4.92)),
                Vector((sx * 0.06, -0.62, 4.44)),
            ],
            lambda t: 0.065, visage_mat, steps=16, segs=10, oval=(1.2, 0.7),
        ))

    # Carved Ceremonial Imperial Jade Belt (玉带 w/ 7 jade plaques) & Front Constellation Apron (蔽膝)
    parts.append(make_swept_tube(
        'God_WaistBelt',
        [
            Vector((-1.32,  0.08, 3.36)),
            Vector((-0.92, -0.74, 3.32)),
            Vector(( 0.00, -0.94, 3.28)),
            Vector(( 0.92, -0.74, 3.32)),
            Vector(( 1.32,  0.08, 3.36)),
        ],
        lambda t: 0.10, trim_mat, steps=24, segs=10, oval=(0.65, 1.4),
    ))
    for i in range(-3, 4):
        ang = i * 0.28
        px = math.sin(ang) * 1.12
        py = -math.cos(ang) * 0.94 + 0.02
        parts.append(make_bevel_box(
            f'God_BeltPlaque_{i}', (0.20, 0.07, 0.24), (px, py, 3.30),
            jade_mat, 0.02, 2, (0, 0, -ang),
        ))

    # Ceremonial front apron panel (蔽膝) with raised carved Lunar Crescent + Big Dipper constellation bosses!
    parts.append(make_thick_ribbon(
        'God_ApronPanel',
        [
            Vector((0, -0.96, 3.26)),
            Vector((0, -1.16, 2.58)),
            Vector((0, -1.24, 1.88)),
            Vector((0, -1.28, 1.28)),
        ],
        lambda u: 0.72 + u * 0.24, 0.07, trim_mat, steps=20, width_segs=8, fold_amp=0.014,
    ))
    # Raised silver-jade crescent & 7 Big Dipper star medallions along the front apron
    parts.append(make_upturned_crescent('Apron_Crescent', 0.20, 0.032, (0, -1.24, 2.68), silver_mat, 28, 10))
    dipper = [(-0.18, 2.30), (-0.06, 2.24), (0.06, 2.16), (0.14, 2.02), (0.12, 1.84), (-0.04, 1.78), (-0.16, 1.92)]
    bm_st = bmesh.new()
    for sx, sz in dipper:
        ret = bmesh.ops.create_uvsphere(bm_st, u_segments=10, v_segments=8, radius=0.036)
        bmesh.ops.scale(bm_st, vec=(1.0, 0.5, 1.0), verts=ret['verts'])
        bmesh.ops.translate(bm_st, vec=(sx, -1.28, sz), verts=ret['verts'])
    m_st = bpy.data.meshes.new('Apron_Stars')
    bm_st.to_mesh(m_st)
    bm_st.free()
    o_st = bpy.data.objects.new('Apron_Stars', m_st)
    bpy.context.collection.objects.link(o_st)
    o_st.data.materials.append(silver_mat)
    parts.append(o_st)

    # ---- 3. Sculpted Heavy Wide Imperial Sleeves & Colossal Stone-Jade Hands Cradling 玉璧 ----
    for sx in (-1.0, 1.0):
        sl_pts = [
            Vector((sx * 1.28,  0.28, 4.86)),
            Vector((sx * 1.66,  0.04, 4.30)),
            Vector((sx * 1.54, -0.48, 3.74)),
            Vector((sx * 0.80, -0.96, 3.68)),
        ]
        # Draped bell sleeve with heavy hanging stone fold beneath forearm
        bm_s = bmesh.new()
        n_su, n_sv = 28, 22
        s_rings = []
        for iv in range(n_sv):
            t = iv / float(n_sv - 1)
            p = eval_catmull_rom(sl_pts, t)
            pn = eval_catmull_rom(sl_pts, min(1.0, t + 0.02))
            pp = eval_catmull_rom(sl_pts, max(0.0, t - 0.02))
            tang = (pn - pp).normalized()
            side = tang.cross(Vector((0, 0, 1))).normalized()
            bi = tang.cross(side).normalized()
            r = 0.35 - 0.06 * t
            hang = math.sin(t * math.pi) * 0.56
            ring = []
            for iu in range(n_su):
                a = (iu / float(n_su)) * math.tau
                ca, sa = math.cos(a), math.sin(a)
                hw = max(0.0, -sa) ** 1.3
                fold = math.sin(a * 8.0 + t * 4.0) * 0.032
                ring.append(bm_s.verts.new(p + side * (ca * (r + fold)) + bi * (sa * r) + Vector((0, 0, -hang * hw))))
            s_rings.append(ring)
        for iv in range(n_sv - 1):
            for iu in range(n_su):
                niu = (iu + 1) % n_su
                bm_s.faces.new((s_rings[iv][iu], s_rings[iv + 1][iu], s_rings[iv + 1][niu], s_rings[iv][niu]))
        bm_s.faces.new(s_rings[-1])
        bmesh.ops.recalc_face_normals(bm_s, faces=bm_s.faces)
        m_s = bpy.data.meshes.new(f'God_Sleeve_{sx}')
        bm_s.to_mesh(m_s)
        bm_s.free()
        o_s = bpy.data.objects.new(f'God_Sleeve_{sx}', m_s)
        bpy.context.collection.objects.link(o_s)
        o_s.data.materials.append(robe_mat)
        parts.append(o_s)

        # Colossal sculpted stone-jade hand with carved palm, thumb & 4 curved fingers cradling 玉璧!
        # 玉璧 sits at Blender (0, -1.12, 3.74) radius 0.60 -> hands cup outer rim at x = ±0.64, y = -1.08, z = 3.68!
        bm_h = bmesh.new()
        palm = bmesh.ops.create_uvsphere(bm_h, u_segments=14, v_segments=12, radius=1.0)
        bmesh.ops.scale(bm_h, vec=(0.14, 0.22, 0.11), verts=palm['verts'])
        bmesh.ops.translate(bm_h, vec=(sx * 0.68, -1.04, 3.64), verts=palm['verts'])
        # 4 sculpted fingers curling gently inward around the 玉璧 outer rim
        for fi in range(4):
            fz = 3.56 + fi * 0.062
            ret_f = bmesh.ops.create_cone(bm_h, cap_ends=True, segments=8, radius1=0.034, radius2=0.022, depth=0.22)
            bmesh.ops.rotate(bm_h, cent=(0, 0, 0), matrix=Matrix.Rotation(math.pi * 0.5, 3, 'X'), verts=ret_f['verts'])
            bmesh.ops.rotate(bm_h, cent=(0, 0, 0), matrix=Matrix.Rotation(sx * 0.42, 3, 'Z'), verts=ret_f['verts'])
            bmesh.ops.translate(bm_h, vec=(sx * 0.58, -1.16, fz), verts=ret_f['verts'])
        # Sculpted thumb resting atop upper-outer edge of 玉璧
        ret_t = bmesh.ops.create_cone(bm_h, cap_ends=True, segments=8, radius1=0.038, radius2=0.026, depth=0.18)
        bmesh.ops.rotate(bm_h, cent=(0, 0, 0), matrix=Matrix.Rotation(math.pi * 0.35, 3, 'X'), verts=ret_t['verts'])
        bmesh.ops.rotate(bm_h, cent=(0, 0, 0), matrix=Matrix.Rotation(sx * 0.55, 3, 'Z'), verts=ret_t['verts'])
        bmesh.ops.translate(bm_h, vec=(sx * 0.56, -1.08, 3.82), verts=ret_t['verts'])

        bmesh.ops.recalc_face_normals(bm_h, faces=bm_h.faces)
        m_h = bpy.data.meshes.new(f'God_Hand_{sx}')
        bm_h.to_mesh(m_h)
        bm_h.free()
        o_h = bpy.data.objects.new(f'God_Hand_{sx}', m_h)
        bpy.context.collection.objects.link(o_h)
        o_h.data.materials.append(visage_mat)
        parts.append(o_h)

    # ---- 4. Sculpted Ancient Chiseled Deity Visage, Elongated Ears & 5-Lock Imperial Beard ----
    # Positioned at neck base (0, 0.26, 5.12) matching moon_god_head_crown exact placement!
    head_base = Vector((0.0, 0.26, 5.12))

    bm_hd = bmesh.new()
    bmesh.ops.create_uvsphere(bm_hd, u_segments=56, v_segments=44, radius=0.46)
    for v in bm_hd.verts:
        x, y, z = v.co.x * 0.84, v.co.y * 0.94, v.co.z * 1.18
        if y < 0.0:
            if z < -0.05:
                jt = min(1.0, abs(z + 0.05) / 0.48)
                x *= 1.0 - 0.24 * (jt ** 1.4)
                if abs(x) < 0.16 and z < -0.34:
                    y -= 0.048 * (1.0 - abs(x) / 0.16)
            # Strong carved solemn brow arch
            if abs(x) < 0.30 and 0.07 < z < 0.23:
                y -= 0.078 * math.cos((x / 0.30) * math.pi * 0.5) * math.sin(((z - 0.07) / 0.16) * math.pi)
            # Deep solemn sunken orbital hollows + heavy lowered meditative upper eyelids
            for sx in (-1.0, 1.0):
                ex = (x - sx * 0.145) / 0.095
                ez = (z - 0.025) / 0.065
                er2 = ex * ex + ez * ez
                if er2 < 1.0:
                    y += 0.072 * ((1.0 - er2) ** 1.5)
                    lz = (z - 0.032) / 0.026
                    if abs(ex) < 0.78 and abs(lz) < 1.0:
                        y -= 0.038 * (1.0 - ex * ex / 0.62) * (1.0 - lz * lz)
            # Prominent aquiline chiseled nose bridge & nostril cut
            if abs(x) < 0.075 and -0.17 < z < 0.13:
                nx = 1.0 - abs(x) / 0.075
                nz = (z + 0.17) / 0.30
                y -= (nx ** 1.3) * (math.sin(min(1.0, nz * 1.15) * math.pi) * 0.098 + (1.0 - nz) * 0.048)
                if z < -0.12:
                    y += 0.026 * nx * (1.0 - (z + 0.17) / 0.05)
            # Sculpted cheekbones
            for sx in (-1.0, 1.0):
                cx = (x - sx * 0.21) / 0.11
                cz = (z + 0.09) / 0.09
                cr2 = cx * cx + cz * cz
                if cr2 < 1.0:
                    y -= 0.042 * (1.0 - cr2)
            # Calm meditative carved lips
            if abs(x) < 0.13 and -0.32 < z < -0.21:
                lx = 1.0 - (x / 0.13) ** 2
                dz = z + 0.265
                y -= lx * (math.exp(-((abs(dz) - 0.022) / 0.018) ** 2) * 0.034 - math.exp(-(dz / 0.009) ** 2) * 0.024)
        v.co.x, v.co.y, v.co.z = x, y, z

    bmesh.ops.recalc_face_normals(bm_hd, faces=bm_hd.faces)
    m_hd = bpy.data.meshes.new('God_Head')
    bm_hd.to_mesh(m_hd)
    bm_hd.free()
    o_hd = bpy.data.objects.new('God_Head', m_hd)
    o_hd.location = head_base + Vector((0, 0, 0.78))
    o_hd.rotation_euler = (0.06, 0, 0)  # meditative downward gaze (-Y tilts down on +X rot)
    bpy.context.collection.objects.link(o_hd)
    o_hd.data.materials.append(visage_mat)
    parts.append(o_hd)

    # Neck + Elongated sacred ears + 5-lock fluted imperial beard & sweeping mustache
    bm_nk = bmesh.new()
    bmesh.ops.create_cone(bm_nk, cap_ends=True, segments=22, radius1=0.34, radius2=0.26, depth=0.56)
    m_nk = bpy.data.meshes.new('God_Neck')
    bm_nk.to_mesh(m_nk)
    bm_nk.free()
    o_nk = bpy.data.objects.new('God_Neck', m_nk)
    o_nk.location = head_base + Vector((0, 0.06, 0.24))
    bpy.context.collection.objects.link(o_nk)
    o_nk.data.materials.append(visage_mat)
    parts.append(o_nk)

    for sx in (-1.0, 1.0):
        bm_e = bmesh.new()
        bmesh.ops.create_uvsphere(bm_e, u_segments=14, v_segments=12, radius=1.0)
        bmesh.ops.scale(bm_e, vec=(0.055, 0.11, 0.28), verts=bm_e.verts)
        m_e = bpy.data.meshes.new(f'God_Ear_{sx}')
        bm_e.to_mesh(m_e)
        bm_e.free()
        o_e = bpy.data.objects.new(f'God_Ear_{sx}', m_e)
        o_e.location = head_base + Vector((sx * 0.39, 0.04, 0.68))
        o_e.rotation_euler = (0, sx * -0.10, sx * 0.18)
        bpy.context.collection.objects.link(o_e)
        o_e.data.materials.append(visage_mat)
        parts.append(o_e)

    bm_bd = bmesh.new()
    for i in range(-2, 3):
        bx = i * 0.075
        blen = 0.92 - abs(i) * 0.12
        ret = bmesh.ops.create_cone(bm_bd, cap_ends=True, segments=10, radius1=0.024, radius2=0.070, depth=blen)
        bmesh.ops.scale(bm_bd, vec=(1.0, 0.65, 1.0), verts=ret['verts'])
        bmesh.ops.translate(bm_bd, vec=head_base + Vector((bx, -0.35 + abs(i) * 0.025, 0.34 - blen * 0.36)), verts=ret['verts'])
    for sx in (-1.0, 1.0):
        ret = bmesh.ops.create_cone(bm_bd, cap_ends=True, segments=10, radius1=0.018, radius2=0.046, depth=0.30)
        bmesh.ops.rotate(bm_bd, cent=(0, 0, 0), matrix=Matrix.Rotation(sx * 1.15, 3, 'Y'), verts=ret['verts'])
        bmesh.ops.translate(bm_bd, vec=head_base + Vector((sx * 0.15, -0.39, 0.50)), verts=ret['verts'])
    m_bd = bpy.data.meshes.new('God_Beard')
    bm_bd.to_mesh(m_bd)
    bm_bd.free()
    o_bd = bpy.data.objects.new('God_Beard', m_bd)
    bpy.context.collection.objects.link(o_bd)
    o_bd.data.materials.append(visage_mat)
    parts.append(o_bd)

    # ---- 5. Monumental Imperial 冕冠 Crown (冠武 + 冕板 + Symmetric Crescent Finial + 玉笄 + 玉旒) ----
    bm_cap = bmesh.new()
    bmesh.ops.create_cone(bm_cap, cap_ends=True, segments=28, radius1=0.45, radius2=0.41, depth=0.52)
    m_cap = bpy.data.meshes.new('God_CrownCap')
    bm_cap.to_mesh(m_cap)
    bm_cap.free()
    o_cap = bpy.data.objects.new('God_CrownCap', m_cap)
    o_cap.location = head_base + Vector((0, 0.04, 1.16))
    bpy.context.collection.objects.link(o_cap)
    o_cap.data.materials.append(cap_mat)
    parts.append(o_cap)

    # Forehead jade jewel & broad bevelled mortarboard (冕板) with chased silver trim
    parts.append(make_bevel_box('God_BrowJewel', (0.14, 0.06, 0.18), head_base + Vector((0, -0.42, 1.04)), jade_mat, 0.02, 2))
    parts.append(make_bevel_box('God_CrownBoard', (1.52, 1.84, 0.10), head_base + Vector((0, 0.04, 1.44)), cap_mat, 0.022, 3, (0.04, 0, 0)))
    parts.append(make_bevel_box('God_TrimF', (1.56, 0.07, 0.055), head_base + Vector((0, -0.87, 1.40)), silver_mat, 0.012, 2))
    parts.append(make_bevel_box('God_TrimB', (1.56, 0.07, 0.055), head_base + Vector((0,  0.95, 1.48)), silver_mat, 0.012, 2))
    for sx in (-1.0, 1.0):
        parts.append(make_bevel_box(f'God_TrimS_{sx}', (0.07, 1.86, 0.055), head_base + Vector((sx * 0.77, 0.04, 1.44)), silver_mat, 0.012, 2, (0.04, 0, 0)))
        parts.append(make_bevel_box(f'God_WingPin_{sx}', (0.72, 0.06, 0.08), head_base + Vector((sx * 0.74, 0.06, 1.24)), jade_mat, 0.015, 2, (0, sx * -0.22, 0)))

    # Symmetric upturned lunar crescent finial + carved jade moon pearl atop 冕板!
    parts.append(make_bevel_box('God_FinialBase', (0.48, 0.34, 0.14), head_base + Vector((0, 0.02, 1.55)), silver_mat, 0.025, 2))
    parts.append(make_upturned_crescent('God_FinialCrescent', 0.44, 0.072, head_base + Vector((0, 0.02, 2.04)), silver_mat, 44, 14, span=math.pi * 1.18))
    bm_mp = bmesh.new()
    bmesh.ops.create_uvsphere(bm_mp, u_segments=20, v_segments=14, radius=0.17)
    m_mp = bpy.data.meshes.new('God_MoonPearl')
    bm_mp.to_mesh(m_mp)
    bm_mp.free()
    o_mp = bpy.data.objects.new('God_MoonPearl', m_mp)
    o_mp.location = head_base + Vector((0, 0.02, 1.98))
    bpy.context.collection.objects.link(o_mp)
    o_mp.data.materials.append(jade_mat)
    parts.append(o_mp)

    # 9 parted beaded 玉旒 veil strands (shorter over eyes so his carved face reads cleanly!)
    bm_yl = bmesh.new()
    for i in range(-4, 5):
        bx = i * 0.155
        nb = 4 if abs(i) <= 1 else 7
        for b_idx in range(nb):
            bz = 1.34 - b_idx * 0.082
            ret = bmesh.ops.create_uvsphere(bm_yl, u_segments=10, v_segments=8, radius=0.024 if b_idx < nb - 1 else 0.032)
            bmesh.ops.translate(bm_yl, vec=head_base + Vector((bx, -0.84, bz)), verts=ret['verts'])
    m_yl = bpy.data.meshes.new('God_YuliuBeads')
    bm_yl.to_mesh(m_yl)
    bm_yl.free()
    o_yl = bpy.data.objects.new('God_YuliuBeads', m_yl)
    bpy.context.collection.objects.link(o_yl)
    o_yl.data.materials.append(jade_mat)
    parts.append(o_yl)

    # ---- 6. Merge, Decimate to ~36k tris, Smart UV, 2K Self-Bake & Export ----
    mesh_obj = apply_all_and_join(parts, 'MoonGodV2')
    tris = decimate_to_target(mesh_obj, target_tris=36000)
    set_smooth_weighted(mesh_obj, angle_deg=44.0)
    print(f'[moon_god_v2] game mesh {tris:,} tris; unwrapping UVs...', flush=True)
    smart_uv_unwrap(mesh_obj, angle_limit_deg=60.0, island_margin=0.005)

    tex_dir = tempfile.mkdtemp(prefix='story_god_v2_')
    bake_pbr_to_material(
        mesh_obj, None, 'MoonGodV2Mat', tex_dir,
        size=2048, ao_samples=14,
    )
    # NOT re-grounded so seated hips, knees, boots & hands stay 1:1 aligned with moon_throne.glb & moon_yubi.glb!
    orient_and_ground_for_three([mesh_obj], ground_z=False, flip_front_minus_y_to_minus_z=True)
    out_glb = os.path.join(REPO_ROOT, 'public', 'assets', 'story', 'moon_god_v2.glb')
    export_glb([mesh_obj], out_glb)


if __name__ == '__main__':
    only = set(sys.argv[sys.argv.index('--') + 1:]) if '--' in sys.argv else None
    if not only or 'moon_goddess_v2' in only:
        build_moon_goddess_v2()
    if not only or 'moon_god_v2' in only:
        build_moon_god_v2()
