"""
Build & bake @story V2 Deity & Sanctuary Hero Props in Blender 5.2.1 LTS:
  1. public/assets/story/moon_yubi.glb            (~5.5k tris, 1K PBR + restrained jade emissive)
  2. public/assets/story/moon_god_head_crown.glb  (~14k tris, 2K PBR — chiseled ancient stone-jade
                                                   visage, carved beard, imperial 冕冠 & 玉旒)
  3. public/assets/story/goddess_crown.glb        (~6k tris, 1K PBR — filigree crescent crown +
                                                   carved 如意云头 jade hairpin 玉簪)
  4. public/assets/story/sanctuary_brazier.glb    (~8k tris, 1K PBR — archaic bronze tripod 博山香炉
                                                   flanking the Moon God's throne dais)

Convention: built facing Blender -Y, exported facing Three.js -Z, Y-up.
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
    apply_modifiers_and_copy,
    decimate_to_target,
    smart_uv_unwrap,
    bake_pbr_to_material,
    orient_and_ground_for_three,
    export_glb,
)


# ----------------------------------------------------------------------------
# Shared Procedural High-Poly Materials
# ----------------------------------------------------------------------------
def make_celadon_jade_mat(name='HP_CeladonJade', emit_strength=0.14):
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
    ao.samples = 16
    ao.inputs['Distance'].default_value = 0.14

    n1 = nt.nodes.new('ShaderNodeTexNoise')
    n1.noise_type = 'MULTIFRACTAL'
    n1.inputs['Scale'].default_value = 7.5
    n1.inputs['Detail'].default_value = 8.0
    nt.links.new(tc.outputs['Object'], n1.inputs['Vector'])

    n2 = nt.nodes.new('ShaderNodeTexNoise')
    n2.inputs['Scale'].default_value = 32.0
    n2.inputs['Detail'].default_value = 6.0
    nt.links.new(tc.outputs['Object'], n2.inputs['Vector'])

    # Ancient mottled celadon green-blue jade (#5b8b86 -> #9ecfc6)
    mix_jade = nt.nodes.new('ShaderNodeMix')
    mix_jade.data_type = 'RGBA'
    mix_jade.inputs[6].default_value = (0.19, 0.36, 0.36, 1.0)
    mix_jade.inputs[7].default_value = (0.50, 0.72, 0.68, 1.0)
    nt.links.new(n1.outputs['Fac'], mix_jade.inputs[0])

    # Polished edge highlight on carved bosses via Pointiness
    ramp_e = nt.nodes.new('ShaderNodeValToRGB')
    ramp_e.color_ramp.elements[0].position = 0.51
    ramp_e.color_ramp.elements[0].color = (0, 0, 0, 1)
    ramp_e.color_ramp.elements[1].position = 0.60
    ramp_e.color_ramp.elements[1].color = (1, 1, 1, 1)
    nt.links.new(geom.outputs['Pointiness'], ramp_e.inputs['Fac'])

    mix_hi = nt.nodes.new('ShaderNodeMix')
    mix_hi.data_type = 'RGBA'
    mix_hi.inputs[7].default_value = (0.72, 0.88, 0.84, 1.0)
    nt.links.new(ramp_e.outputs['Color'], mix_hi.inputs[0])
    nt.links.new(mix_jade.outputs[2], mix_hi.inputs[6])

    # Dark mineral patina in carved crevices via AO
    mul_ao = nt.nodes.new('ShaderNodeMix')
    mul_ao.data_type = 'RGBA'
    mul_ao.blend_type = 'MULTIPLY'
    mul_ao.inputs[0].default_value = 0.78
    nt.links.new(mix_hi.outputs[2], mul_ao.inputs[6])
    nt.links.new(ao.outputs['AO'], mul_ao.inputs[7])
    nt.links.new(mul_ao.outputs[2], bsdf.inputs['Base Color'])

    # Polished smooth bosses (~0.24) vs rougher matte carved grooves (~0.62)
    rgh = nt.nodes.new('ShaderNodeMapRange')
    rgh.inputs['To Min'].default_value = 0.58
    rgh.inputs['To Max'].default_value = 0.22
    nt.links.new(ao.outputs['AO'], rgh.inputs['Value'])
    nt.links.new(rgh.outputs['Result'], bsdf.inputs['Roughness'])
    bsdf.inputs['Metallic'].default_value = 0.08

    if emit_strength > 0:
        bsdf.inputs['Emission Color'].default_value = (0.42, 0.72, 0.70, 1.0)
        bsdf.inputs['Emission Strength'].default_value = emit_strength

    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.14
    bump.inputs['Distance'].default_value = 0.004
    nt.links.new(n2.outputs['Fac'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    return mat


def make_carved_jade_stone_visage_mat(name='HP_AncientVisage'):
    """Weathered ancient pale celadon-marble sculpture material for the Moon God's face & beard."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])

    tc = nt.nodes.new('ShaderNodeTexCoord')
    ao = nt.nodes.new('ShaderNodeAmbientOcclusion')
    ao.samples = 16
    ao.inputs['Distance'].default_value = 0.25

    n1 = nt.nodes.new('ShaderNodeTexNoise')
    n1.noise_type = 'MULTIFRACTAL'
    n1.inputs['Scale'].default_value = 5.5
    n1.inputs['Detail'].default_value = 8.0
    nt.links.new(tc.outputs['Object'], n1.inputs['Vector'])

    n_fine = nt.nodes.new('ShaderNodeTexNoise')
    n_fine.inputs['Scale'].default_value = 28.0
    n_fine.inputs['Detail'].default_value = 8.0
    nt.links.new(tc.outputs['Object'], n_fine.inputs['Vector'])

    mix_col = nt.nodes.new('ShaderNodeMix')
    mix_col.data_type = 'RGBA'
    mix_col.inputs[6].default_value = (0.46, 0.54, 0.62, 1.0)  # ancient cool stone-jade shadow
    mix_col.inputs[7].default_value = (0.74, 0.80, 0.86, 1.0)  # worn pale carved marble highlight
    nt.links.new(n1.outputs['Fac'], mix_col.inputs[0])

    # Deep solemn shadows inside recessed eyes, brow sockets, beard flutes via AO
    ramp_ao = nt.nodes.new('ShaderNodeValToRGB')
    ramp_ao.color_ramp.elements[0].position = 0.18
    ramp_ao.color_ramp.elements[0].color = (0.20, 0.24, 0.32, 1.0)
    ramp_ao.color_ramp.elements[1].position = 0.85
    ramp_ao.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
    nt.links.new(ao.outputs['AO'], ramp_ao.inputs['Fac'])

    mul = nt.nodes.new('ShaderNodeMix')
    mul.data_type = 'RGBA'
    mul.blend_type = 'MULTIPLY'
    mul.inputs[0].default_value = 0.85
    nt.links.new(mix_col.outputs[2], mul.inputs[6])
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
    nt.links.new(n_fine.outputs['Fac'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    return mat


def make_silver_filigree_mat(name='HP_MoonSilver', dark=False):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])

    tc = nt.nodes.new('ShaderNodeTexCoord')
    ao = nt.nodes.new('ShaderNodeAmbientOcclusion')
    ao.samples = 16
    ao.inputs['Distance'].default_value = 0.12

    n = nt.nodes.new('ShaderNodeTexNoise')
    n.inputs['Scale'].default_value = 18.0
    n.inputs['Detail'].default_value = 6.0
    nt.links.new(tc.outputs['Object'], n.inputs['Vector'])

    mix = nt.nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    if dark:
        mix.inputs[6].default_value = (0.08, 0.11, 0.16, 1.0)  # obsidian-lacquer crown cap
        mix.inputs[7].default_value = (0.18, 0.23, 0.32, 1.0)
        bsdf.inputs['Metallic'].default_value = 0.24
        bsdf.inputs['Roughness'].default_value = 0.42
    else:
        mix.inputs[6].default_value = (0.56, 0.68, 0.80, 1.0)  # chased antique moon silver
        mix.inputs[7].default_value = (0.86, 0.92, 0.98, 1.0)
        bsdf.inputs['Metallic'].default_value = 0.82
        bsdf.inputs['Roughness'].default_value = 0.24
    nt.links.new(ao.outputs['AO'], mix.inputs[0])
    nt.links.new(mix.outputs[2], bsdf.inputs['Base Color'])

    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.15
    bump.inputs['Distance'].default_value = 0.004
    nt.links.new(n.outputs['Fac'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    return mat


def make_patinated_bronze_mat(name='HP_BronzePatina', ember=False):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])

    if ember:
        bsdf.inputs['Base Color'].default_value = (0.45, 0.72, 0.92, 1.0)
        bsdf.inputs['Roughness'].default_value = 0.5
        bsdf.inputs['Emission Color'].default_value = (0.55, 0.82, 1.0, 1.0)
        bsdf.inputs['Emission Strength'].default_value = 0.95
        return mat

    tc = nt.nodes.new('ShaderNodeTexCoord')
    geom = nt.nodes.new('ShaderNodeNewGeometry')
    ao = nt.nodes.new('ShaderNodeAmbientOcclusion')
    ao.samples = 16
    ao.inputs['Distance'].default_value = 0.22

    n = nt.nodes.new('ShaderNodeTexNoise')
    n.noise_type = 'MULTIFRACTAL'
    n.inputs['Scale'].default_value = 9.0
    n.inputs['Detail'].default_value = 8.0
    nt.links.new(tc.outputs['Object'], n.inputs['Vector'])

    # Deep oxidized bronze with verdigris-celadon crevice patina
    mix_pat = nt.nodes.new('ShaderNodeMix')
    mix_pat.data_type = 'RGBA'
    mix_pat.inputs[6].default_value = (0.14, 0.26, 0.25, 1.0)  # verdigris patina in crevices
    mix_pat.inputs[7].default_value = (0.20, 0.17, 0.13, 1.0)  # dark archaic cast bronze
    nt.links.new(ao.outputs['AO'], mix_pat.inputs[0])

    # Burnished bronze edges via Pointiness
    ramp_e = nt.nodes.new('ShaderNodeValToRGB')
    ramp_e.color_ramp.elements[0].position = 0.51
    ramp_e.color_ramp.elements[0].color = (0, 0, 0, 1)
    ramp_e.color_ramp.elements[1].position = 0.59
    ramp_e.color_ramp.elements[1].color = (1, 1, 1, 1)
    nt.links.new(geom.outputs['Pointiness'], ramp_e.inputs['Fac'])

    mix_edge = nt.nodes.new('ShaderNodeMix')
    mix_edge.data_type = 'RGBA'
    mix_edge.inputs[7].default_value = (0.46, 0.40, 0.30, 1.0)
    nt.links.new(ramp_e.outputs['Color'], mix_edge.inputs[0])
    nt.links.new(mix_pat.outputs[2], mix_edge.inputs[6])
    nt.links.new(mix_edge.outputs[2], bsdf.inputs['Base Color'])

    rgh = nt.nodes.new('ShaderNodeMapRange')
    rgh.inputs['To Min'].default_value = 0.72
    rgh.inputs['To Max'].default_value = 0.28
    nt.links.new(ao.outputs['AO'], rgh.inputs['Value'])
    nt.links.new(rgh.outputs['Result'], bsdf.inputs['Roughness'])
    bsdf.inputs['Metallic'].default_value = 0.76

    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.24
    bump.inputs['Distance'].default_value = 0.008
    nt.links.new(n.outputs['Fac'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    return mat


def make_bevel_box(name, size, loc, mat, bevel_w=0.015, segs=2, rot=(0, 0, 0)):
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


def make_torus(name, maj_r, min_r, loc, mat, maj_seg=48, min_seg=14, rot=(0, 0, 0), arc=math.tau):
    bm = bmesh.new()
    closed = abs(arc - math.tau) < 1e-4
    ring_count = maj_seg if closed else maj_seg + 1
    for i in range(ring_count):
        a = (i / maj_seg) * arc
        ca, sa = math.cos(a), math.sin(a)
        for j in range(min_seg):
            b = (j / min_seg) * math.tau
            cb, sb = math.cos(b), math.sin(b)
            r = maj_r + min_r * cb
            bm.verts.new((r * ca, r * sa, min_r * sb))
    bm.verts.ensure_lookup_table()
    for i in range(maj_seg):
        ni = (i + 1) % maj_seg if closed else i + 1
        for j in range(min_seg):
            nj = (j + 1) % min_seg
            v00 = bm.verts[i * min_seg + j]
            v10 = bm.verts[ni * min_seg + j]
            v11 = bm.verts[ni * min_seg + nj]
            v01 = bm.verts[i * min_seg + nj]
            bm.faces.new((v00, v10, v11, v01))
    if not closed:
        bm.faces.new([bm.verts[j] for j in range(min_seg)][::-1])
        bm.faces.new([bm.verts[maj_seg * min_seg + j] for j in range(min_seg)])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.rotation_euler = rot
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return obj


def make_upturned_crescent(name, maj_r, max_r, loc, mat, maj_seg=44, min_seg=14, span=math.pi * 1.18):
    """Perfectly symmetric upturned crescent moon (U-shape) in XZ plane facing -Y with tapered horn tips."""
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
# ASSET 1: Carved Celadon-Jade 玉璧 (moon_yubi.glb)
# Centered at origin (0,0,0), disc faces Blender -Y (-> Three.js -Z), outer r=0.60m
# ============================================================================
def build_moon_yubi():
    clear_scene()
    setup_cycles_metal(samples=24)
    jade_mat = make_celadon_jade_mat('HP_YubiJade', emit_strength=0.14)
    parts = []

    # Annular carved disc body (extruded ring with bevelled inner & outer rims)
    bm = bmesh.new()
    segs = 64
    r_in, r_out, half_t = 0.21, 0.60, 0.044
    # Build annular ring in XZ plane (thickness along Y)
    ring_front_in, ring_front_out = [], []
    ring_back_in, ring_back_out = [], []
    for i in range(segs):
        a = (i / segs) * math.tau
        ca, sa = math.cos(a), math.sin(a)
        ring_front_in.append(bm.verts.new((r_in * ca, -half_t, r_in * sa)))
        ring_front_out.append(bm.verts.new((r_out * ca, -half_t, r_out * sa)))
        ring_back_in.append(bm.verts.new((r_in * ca,  half_t, r_in * sa)))
        ring_back_out.append(bm.verts.new((r_out * ca,  half_t, r_out * sa)))
    for i in range(segs):
        ni = (i + 1) % segs
        bm.faces.new((ring_front_in[i], ring_front_out[i], ring_front_out[ni], ring_front_in[ni]))
        bm.faces.new((ring_back_out[i], ring_back_in[i], ring_back_in[ni], ring_back_out[ni]))
        bm.faces.new((ring_front_out[i], ring_back_out[i], ring_back_out[ni], ring_front_out[ni]))
        bm.faces.new((ring_back_in[i], ring_front_in[i], ring_front_in[ni], ring_back_in[ni]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new('Yubi_Disc')
    bm.to_mesh(mesh)
    bm.free()
    disc = bpy.data.objects.new('Yubi_Disc', mesh)
    bpy.context.collection.objects.link(disc)
    bev = disc.modifiers.new('Bevel', 'BEVEL')
    bev.width = 0.018
    bev.segments = 3
    disc.data.materials.append(jade_mat)
    parts.append(disc)

    # Raised concentric cord-rim borders (郭) front & back
    for sy in (-half_t, half_t):
        parts.append(make_torus(f'Yubi_RimOut_{sy}', 0.575, 0.024, (0, sy, 0), jade_mat, 64, 12, (math.pi * 0.5, 0, 0)))
        parts.append(make_torus(f'Yubi_RimMid_{sy}', 0.445, 0.014, (0, sy, 0), jade_mat, 56, 10, (math.pi * 0.5, 0, 0)))
        parts.append(make_torus(f'Yubi_RimIn_{sy}',  0.232, 0.020, (0, sy, 0), jade_mat, 48, 12, (math.pi * 0.5, 0, 0)))

    # 48 Sculpted 3D Grain-Spiral Bosses (谷纹) in 2 staggered rings (front & back!)
    bm_boss = bmesh.new()
    for ring_r, count, phase in ((0.305, 16, 0.0), (0.385, 24, 0.13), (0.510, 20, 0.08)):
        for i in range(count):
            a = (i / count) * math.tau + phase
            bx, bz = math.cos(a) * ring_r, math.sin(a) * ring_r
            for sy_dir in (-1.0, 1.0):
                ret = bmesh.ops.create_icosphere(bm_boss, subdivisions=2, radius=1.0)
                br = 0.025 if ring_r < 0.45 else 0.032
                bmesh.ops.scale(bm_boss, vec=(br, 0.018, br), verts=ret['verts'])
                bmesh.ops.translate(bm_boss, vec=(bx, sy_dir * (half_t + 0.008), bz), verts=ret['verts'])
    m_boss = bpy.data.meshes.new('Yubi_Bosses')
    bm_boss.to_mesh(m_boss)
    bm_boss.free()
    o_boss = bpy.data.objects.new('Yubi_Bosses', m_boss)
    bpy.context.collection.objects.link(o_boss)
    o_boss.data.materials.append(jade_mat)
    parts.append(o_boss)

    low = apply_all_and_join(parts, 'MoonYubi')
    tris = decimate_to_target(low, target_tris=8000)
    set_smooth_weighted(low, 44.0)
    smart_uv_unwrap(low, 60.0, 0.006)
    print(f'[moon_yubi] tris={tris:,}', flush=True)

    tex_dir = tempfile.mkdtemp(prefix='story_yubi_')
    bake_pbr_to_material(
        low, None, 'MoonYubiMat', tex_dir,
        size=1024, bake_emission=True, emission_strength=0.16, ao_samples=16,
    )
    # Keep centered at origin (not grounded) so deities.js positions it directly in his hands!
    orient_and_ground_for_three([low], ground_z=False, flip_front_minus_y_to_minus_z=True)
    export_glb([low], os.path.join(REPO_ROOT, 'public', 'assets', 'story', 'moon_yubi.glb'))


# ============================================================================
# ASSET 2: Sculpted Ancient Moon God Head, Beard & Imperial 冕冠 Crown
# (moon_god_head_crown.glb — solves R5-P1-03 "featureless bright white oval"!)
# Origin at neck base (Z=0 -> Three.js y=5.12 on godRoot), facing -Y (-> -Z).
# ============================================================================
def build_moon_god_head_crown():
    clear_scene()
    setup_cycles_metal(samples=24)
    visage_mat = make_carved_jade_stone_visage_mat()
    cap_mat = make_silver_filigree_mat('HP_CrownObsidian', dark=True)
    silver_mat = make_silver_filigree_mat('HP_CrownSilver', dark=False)
    jade_mat = make_celadon_jade_mat('HP_CrownJade', emit_strength=0.08)

    parts = []

    # ---- 1. Sculpted Ancient Chiseled Deity Head (Tang/Han stone-Buddha solemnity) ----
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=48, v_segments=36, radius=0.46)
    for v in bm.verts:
        x, y, z = v.co.x, v.co.y, v.co.z
        # Elongated noble cranium & strong jaw
        x *= 0.84
        z *= 1.18
        y *= 0.94
        # Front face faces Blender -Y!
        if y < 0.0:
            # Subtle angular cheekbone & jaw planes (stops egg/oval look!)
            if z < -0.05:
                jaw_t = min(1.0, abs(z + 0.05) / 0.48)
                x *= 1.0 - 0.24 * (jaw_t ** 1.4)
                # Broad solemn square chin shelf
                if abs(x) < 0.16 and z < -0.34:
                    y -= 0.045 * (1.0 - abs(x) / 0.16)
            # Strong carved brow ridge (arch across y < -0.20, z in [0.08..0.22])
            if abs(x) < 0.30 and 0.07 < z < 0.23:
                brow_u = math.cos((x / 0.30) * math.pi * 0.5)
                brow_v = math.sin(((z - 0.07) / 0.16) * math.pi)
                y -= 0.075 * brow_u * brow_v
            # Deep solemn sunken eye sockets (z in [-0.04..0.09], |x| in [0.06..0.24])
            for sx in (-1.0, 1.0):
                ex = (x - sx * 0.145) / 0.095
                ez = (z - 0.025) / 0.065
                er2 = ex * ex + ez * ez
                if er2 < 1.0:
                    # Deep carved orbital hollow
                    y += 0.068 * ((1.0 - er2) ** 1.5)
                    # Sculpted heavy lowered meditative upper eyelid crease inside socket!
                    lid_z = (z - 0.032) / 0.026
                    if abs(ex) < 0.78 and abs(lid_z) < 1.0:
                        y -= 0.036 * (1.0 - ex * ex / 0.62) * (1.0 - lid_z * lid_z)
            # Prominent aquiline chiseled nose bridge & tip (|x| < 0.075, z in [-0.17..0.12])
            if abs(x) < 0.075 and -0.17 < z < 0.13:
                nx = 1.0 - abs(x) / 0.075
                nz = (z + 0.17) / 0.30  # 0 at tip, 1 at brow
                nose_profile = math.sin(min(1.0, nz * 1.15) * math.pi) * 0.095 + (1.0 - nz) * 0.045
                y -= (nx ** 1.3) * nose_profile
                # Crisp carved nostril under-cut
                if z < -0.12:
                    y += 0.025 * nx * (1.0 - (z + 0.17) / 0.05)
            # Sculpted cheekbones (malar prominences)
            for sx in (-1.0, 1.0):
                cx = (x - sx * 0.21) / 0.11
                cz = (z + 0.09) / 0.09
                cr2 = cx * cx + cz * cz
                if cr2 < 1.0:
                    y -= 0.040 * (1.0 - cr2)
            # Calm meditative sculpted lips (|x| < 0.13, z in [-0.32..-0.21])
            if abs(x) < 0.13 and -0.32 < z < -0.21:
                lx = 1.0 - (x / 0.13) ** 2
                # Upper & lower lip pillows with crisp center mouth line recess
                mid = -0.265
                dz = z - mid
                lip_bulge = math.exp(-((abs(dz) - 0.022) / 0.018) ** 2) * 0.032
                lip_crevice = math.exp(-(dz / 0.009) ** 2) * 0.022
                y -= lx * (lip_bulge - lip_crevice)
        v.co.x = x
        v.co.y = y
        v.co.z = z

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    m_head = bpy.data.meshes.new('God_Head')
    bm.to_mesh(m_head)
    bm.free()
    o_head = bpy.data.objects.new('God_Head', m_head)
    o_head.location = (0, 0.0, 0.78)
    o_head.rotation_euler = (0.06, 0, 0)  # subtle meditative downward tilt (-Y tilts down on +X rot)
    bpy.context.collection.objects.link(o_head)
    o_head.data.materials.append(visage_mat)
    parts.append(o_head)

    # Elongated sacred Tang/Buddha ears (大耳垂肩) flanking the head
    for sx in (-1.0, 1.0):
        bm_e = bmesh.new()
        bmesh.ops.create_uvsphere(bm_e, u_segments=14, v_segments=12, radius=1.0)
        bmesh.ops.scale(bm_e, vec=(0.055, 0.11, 0.28), verts=bm_e.verts)
        m_e = bpy.data.meshes.new(f'God_Ear_{sx}')
        bm_e.to_mesh(m_e)
        bm_e.free()
        o_e = bpy.data.objects.new(f'God_Ear_{sx}', m_e)
        o_e.location = (sx * 0.39, 0.04, 0.68)
        o_e.rotation_euler = (0, sx * -0.10, sx * 0.18)
        bpy.context.collection.objects.link(o_e)
        o_e.data.materials.append(visage_mat)
        parts.append(o_e)

    # Sculpted neck + layered flowing carved archaic ceremonial beard & mustache (五绺长须)
    bm_n = bmesh.new()
    bmesh.ops.create_cone(bm_n, cap_ends=True, segments=20, radius1=0.33, radius2=0.25, depth=0.52)
    m_n = bpy.data.meshes.new('God_Neck')
    bm_n.to_mesh(m_n)
    bm_n.free()
    o_n = bpy.data.objects.new('God_Neck', m_n)
    o_n.location = (0, 0.06, 0.24)
    bpy.context.collection.objects.link(o_n)
    o_n.data.materials.append(visage_mat)
    parts.append(o_n)

    # Fluted carved imperial beard & sweeping mustache locks
    bm_b = bmesh.new()
    # 5 overlapping fluted beard strands cascading from chin down over upper chest
    for i in range(-2, 3):
        bx = i * 0.075
        blen = 0.88 - abs(i) * 0.12
        ret = bmesh.ops.create_cone(bm_b, cap_ends=True, segments=10, radius1=0.025, radius2=0.068, depth=blen)
        bmesh.ops.scale(bm_b, vec=(1.0, 0.65, 1.0), verts=ret['verts'])
        bmesh.ops.translate(bm_b, vec=(bx, -0.34 + abs(i) * 0.025, 0.34 - blen * 0.36), verts=ret['verts'])
    # Sweeping archaic mustache curls flanking mouth
    for sx in (-1.0, 1.0):
        ret = bmesh.ops.create_cone(bm_b, cap_ends=True, segments=10, radius1=0.018, radius2=0.045, depth=0.28)
        bmesh.ops.rotate(bm_b, cent=(0, 0, 0), matrix=Matrix.Rotation(sx * 1.15, 3, 'Y'), verts=ret['verts'])
        bmesh.ops.translate(bm_b, vec=(sx * 0.15, -0.38, 0.50), verts=ret['verts'])
    m_b = bpy.data.meshes.new('God_Beard')
    bm_b.to_mesh(m_b)
    bm_b.free()
    o_b = bpy.data.objects.new('God_Beard', m_b)
    bpy.context.collection.objects.link(o_b)
    o_b.data.materials.append(visage_mat)
    parts.append(o_b)

    # ---- 2. Majestic Imperial 冕冠 Crown (冠武 + 冕板 + Lunar Finial + Winged 玉笄 + 玉旒) ----
    # Fitted cylindrical obsidian cap (冠武) seated solidly on cranium
    bm_cap = bmesh.new()
    bmesh.ops.create_cone(bm_cap, cap_ends=True, segments=28, radius1=0.45, radius2=0.41, depth=0.52)
    m_cap = bpy.data.meshes.new('Crown_Cap')
    bm_cap.to_mesh(m_cap)
    bm_cap.free()
    o_cap = bpy.data.objects.new('Crown_Cap', m_cap)
    o_cap.location = (0, 0.04, 1.16)
    bpy.context.collection.objects.link(o_cap)
    o_cap.data.materials.append(cap_mat)
    parts.append(o_cap)

    # Chased silver brow circlet & forehead jade jewel (冠箍)
    parts.append(make_torus('Crown_Circlet', 0.445, 0.032, (0, 0.04, 0.99), silver_mat, 40, 10))
    parts.append(make_bevel_box('Crown_BrowJewel', (0.14, 0.06, 0.18), (0, -0.42, 1.04), jade_mat, 0.02, 2))

    # Broad bevelled imperial mortarboard (冕板) with chased silver perimeter trim
    parts.append(make_bevel_box('Crown_Board', (1.52, 1.84, 0.10), (0, 0.04, 1.44), cap_mat, 0.022, 3, (0.04, 0, 0)))
    parts.append(make_bevel_box('Crown_BoardTrimF', (1.56, 0.07, 0.055), (0, -0.87, 1.40), silver_mat, 0.012, 2))
    parts.append(make_bevel_box('Crown_BoardTrimB', (1.56, 0.07, 0.055), (0,  0.95, 1.48), silver_mat, 0.012, 2))
    for sx in (-1.0, 1.0):
        parts.append(make_bevel_box(f'Crown_BoardTrimS_{sx}', (0.07, 1.86, 0.055), (sx * 0.77, 0.04, 1.44), silver_mat, 0.012, 2, (0.04, 0, 0)))

    # Sculpted towering Lunar-Crescent & Cloud Finial Crest atop 冕板
    parts.append(make_bevel_box('Crown_FinialPedestal', (0.48, 0.34, 0.14), (0, 0.02, 1.55), silver_mat, 0.025, 2))
    parts.append(make_upturned_crescent(
        'Crown_CrescentHorn', 0.44, 0.072, (0, 0.02, 2.04), silver_mat,
        44, 14, span=math.pi * 1.18,
    ))
    # Central carved jade moon pearl hovering inside the crescent horns
    bm_mp = bmesh.new()
    bmesh.ops.create_uvsphere(bm_mp, u_segments=20, v_segments=14, radius=0.17)
    m_mp = bpy.data.meshes.new('Crown_MoonPearl')
    bm_mp.to_mesh(m_mp)
    bm_mp.free()
    o_mp = bpy.data.objects.new('Crown_MoonPearl', m_mp)
    o_mp.location = (0, 0.02, 1.98)
    bpy.context.collection.objects.link(o_mp)
    o_mp.data.materials.append(jade_mat)
    parts.append(o_mp)

    # Twin carved winged imperial jade hair-clasps (玉笄) extending left & right
    for sx in (-1.0, 1.0):
        parts.append(make_bevel_box(
            f'Crown_WingPin_{sx}', (0.72, 0.06, 0.08), (sx * 0.74, 0.06, 1.24),
            jade_mat, 0.015, 2, (0, sx * -0.22, 0),
        ))
        parts.append(make_torus(f'Crown_WingKnob_{sx}', 0.075, 0.028, (sx * 1.12, 0.06, 1.32), silver_mat, 18, 8, (0, math.pi * 0.5, 0)))

    # Delicate beaded 玉旒 strands (9 parted strands: shorter across eyes so his chiseled face reads!)
    bm_beads = bmesh.new()
    for i in range(-4, 5):
        bx = i * 0.155
        n_beads = 4 if abs(i) <= 1 else 7
        for b_idx in range(n_beads):
            bz = 1.34 - b_idx * 0.082
            ret = bmesh.ops.create_uvsphere(bm_beads, u_segments=10, v_segments=8, radius=0.024 if b_idx < n_beads - 1 else 0.032)
            bmesh.ops.translate(bm_beads, vec=(bx, -0.84, bz), verts=ret['verts'])
    m_beads = bpy.data.meshes.new('Crown_YuliuBeads')
    bm_beads.to_mesh(m_beads)
    bm_beads.free()
    o_beads = bpy.data.objects.new('Crown_YuliuBeads', m_beads)
    bpy.context.collection.objects.link(o_beads)
    o_beads.data.materials.append(jade_mat)
    parts.append(o_beads)

    low = apply_all_and_join(parts, 'MoonGodHeadCrown')
    tris = decimate_to_target(low, target_tris=18000)
    set_smooth_weighted(low, 44.0)
    smart_uv_unwrap(low, 60.0, 0.005)
    print(f'[moon_god_head_crown] tris={tris:,}', flush=True)

    tex_dir = tempfile.mkdtemp(prefix='story_godhead_')
    bake_pbr_to_material(
        low, None, 'MoonGodHeadCrownMat', tex_dir,
        size=2048, ao_samples=16,
    )
    orient_and_ground_for_three([low], ground_z=False, flip_front_minus_y_to_minus_z=True)
    export_glb([low], os.path.join(REPO_ROOT, 'public', 'assets', 'story', 'moon_god_head_crown.glb'))


# ============================================================================
# ASSET 3: Moon Goddess Filigree Crescent Crown & Carved 玉簪 Hairpin
# (goddess_crown.glb — origin at crown center Z=0 -> Three.js y=3.50 on goddessRoot)
# ============================================================================
def build_goddess_crown():
    clear_scene()
    setup_cycles_metal(samples=24)
    silver_mat = make_silver_filigree_mat('HP_GoddessSilver', dark=False)
    jade_mat = make_celadon_jade_mat('HP_GoddessJade', emit_strength=0.10)
    parts = []

    # Pierced silver filigree crescent moon diadem (新月凤冠) facing -Y (-> -Z)
    # Outer upturned crescent sweep + inner concentric filigree arch + scrolled filigree beads
    parts.append(make_upturned_crescent(
        'Diadem_OuterArc', 0.165, 0.020, (0, -0.14, 0.06), silver_mat,
        40, 12, span=math.pi * 1.18,
    ))
    parts.append(make_upturned_crescent(
        'Diadem_InnerArc', 0.128, 0.012, (0, -0.145, 0.08), silver_mat,
        36, 10, span=math.pi * 1.06,
    ))
    # Sculpted filigree lotus petals & pearls along crescent cradle
    bm_f = bmesh.new()
    for i in range(-3, 4):
        ang = -math.pi * 0.5 + i * 0.24
        fx = math.cos(ang) * 0.146
        fz = 0.055 + math.sin(ang) * 0.146
        r = 0.016 if i == 0 else 0.011
        ret = bmesh.ops.create_uvsphere(bm_f, u_segments=12, v_segments=10, radius=r)
        bmesh.ops.translate(bm_f, vec=(fx, -0.155, fz), verts=ret['verts'])
    m_f = bpy.data.meshes.new('Diadem_Pearls')
    bm_f.to_mesh(m_f)
    bm_f.free()
    o_f = bpy.data.objects.new('Diadem_Pearls', m_f)
    bpy.context.collection.objects.link(o_f)
    o_f.data.materials.append(jade_mat)
    parts.append(o_f)

    # Single regal asymmetric carved celadon-jade hairpin (雕云玉簪) piercing the rear 云髻
    # Spans across the bun at an elegant low tilt, capped with a carved 如意云头 cloud-head finial!
    bm_pin = bmesh.new()
    bmesh.ops.create_cone(bm_pin, cap_ends=True, segments=14, radius1=0.005, radius2=0.013, depth=0.48)
    bmesh.ops.rotate(bm_pin, cent=(0, 0, 0), matrix=Matrix.Rotation(1.24, 3, 'Y'), verts=bm_pin.verts)
    bmesh.ops.rotate(bm_pin, cent=(0, 0, 0), matrix=Matrix.Rotation(0.16, 3, 'Z'), verts=bm_pin.verts)
    bmesh.ops.translate(bm_pin, vec=(0.02, 0.06, 0.00), verts=bm_pin.verts)
    m_pin = bpy.data.meshes.new('Hairpin_Shaft')
    bm_pin.to_mesh(m_pin)
    bm_pin.free()
    o_pin = bpy.data.objects.new('Hairpin_Shaft', m_pin)
    bpy.context.collection.objects.link(o_pin)
    o_pin.data.materials.append(jade_mat)
    parts.append(o_pin)

    # Carved silver-jade Ruyi cloud-head finial (如意云头) + hanging pearl drop at outer end
    for ox, oz, sr in ((0.24, 0.08, 0.028), (0.27, 0.095, 0.020), (0.25, 0.055, 0.018)):
        bm_r = bmesh.new()
        bmesh.ops.create_uvsphere(bm_r, u_segments=14, v_segments=12, radius=sr)
        bmesh.ops.scale(bm_r, vec=(1.2, 0.85, 0.95), verts=bm_r.verts)
        m_r = bpy.data.meshes.new(f'Hairpin_Ruyi_{ox}')
        bm_r.to_mesh(m_r)
        bm_r.free()
        o_r = bpy.data.objects.new(f'Hairpin_Ruyi_{ox}', m_r)
        o_r.location = (ox, 0.03, oz)
        bpy.context.collection.objects.link(o_r)
        o_r.data.materials.append(silver_mat)
        parts.append(o_r)

    # Delicate hanging jade droplet (步摇垂珠) below finial
    bm_d = bmesh.new()
    bmesh.ops.create_cone(bm_d, cap_ends=True, segments=10, radius1=0.016, radius2=0.004, depth=0.085)
    m_d = bpy.data.meshes.new('Hairpin_Drop')
    bm_d.to_mesh(m_d)
    bm_d.free()
    o_d = bpy.data.objects.new('Hairpin_Drop', m_d)
    o_d.location = (0.25, 0.03, 0.00)
    bpy.context.collection.objects.link(o_d)
    o_d.data.materials.append(jade_mat)
    parts.append(o_d)

    low = apply_all_and_join(parts, 'GoddessCrown')
    tris = decimate_to_target(low, target_tris=6500)
    set_smooth_weighted(low, 44.0)
    smart_uv_unwrap(low, 60.0, 0.008)
    print(f'[goddess_crown] tris={tris:,}', flush=True)

    tex_dir = tempfile.mkdtemp(prefix='story_gcrown_')
    bake_pbr_to_material(
        low, None, 'GoddessCrownMat', tex_dir,
        size=1024, ao_samples=14,
    )
    orient_and_ground_for_three([low], ground_z=False, flip_front_minus_y_to_minus_z=True)
    export_glb([low], os.path.join(REPO_ROOT, 'public', 'assets', 'story', 'goddess_crown.glb'))


# ============================================================================
# ASSET 4: Archaic Sanctuary Bronze Tripod Brazier (sanctuary_brazier.glb)
# Flanking the Moon God's throne dais (~3.4m tall, carved beast legs + pierced 博山盖)
# ============================================================================
def build_sanctuary_brazier():
    clear_scene()
    setup_cycles_metal(samples=24)
    bronze_mat = make_patinated_bronze_mat('HP_SanctuaryBronze', ember=False)
    ember_mat = make_patinated_bronze_mat('HP_ColdEmber', ember=True)
    parts = []

    # Stepped hexagonal cast-bronze stone plinth base (Z = 0..0.34m)
    for r, h, zc in ((0.96, 0.16, 0.08), (0.82, 0.18, 0.25)):
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=True, segments=6, radius1=r, radius2=r * 0.94, depth=h)
        m = bpy.data.meshes.new(f'Brazier_Base_{zc}')
        bm.to_mesh(m)
        bm.free()
        o = bpy.data.objects.new(f'Brazier_Base_{zc}', m)
        o.location = (0, 0, zc)
        bpy.context.collection.objects.link(o)
        bev = o.modifiers.new('Bevel', 'BEVEL')
        bev.width = 0.025
        bev.segments = 2
        o.data.materials.append(bronze_mat)
        parts.append(o)

    # 3 Archaic curved beast-paw tripod legs (兽足鼎腿) rising Z = 0.30..1.55m
    for k in range(3):
        ang = (k / 3.0) * math.tau + math.pi / 6.0
        ca, sa = math.cos(ang), math.sin(ang)
        leg_pts = [
            (ca * 0.62, sa * 0.62, 0.34, 0.15),
            (ca * 0.68, sa * 0.68, 0.65, 0.11),
            (ca * 0.54, sa * 0.54, 1.08, 0.13),
            (ca * 0.64, sa * 0.64, 1.48, 0.18),
        ]
        bm_l = bmesh.new()
        rings = []
        for lx, ly, lz, lr in leg_pts:
            ring = []
            for j in range(12):
                ja = (j / 12) * math.tau
                ring.append(bm_l.verts.new((lx + math.cos(ja) * lr, ly + math.sin(ja) * lr, lz)))
            rings.append(ring)
        for i in range(len(rings) - 1):
            for j in range(12):
                nj = (j + 1) % 12
                bm_l.faces.new((rings[i][j], rings[i + 1][j], rings[i + 1][nj], rings[i][nj]))
        bm_l.faces.new(rings[0][::-1])
        bm_l.faces.new(rings[-1])
        bmesh.ops.recalc_face_normals(bm_l, faces=bm_l.faces)
        ml = bpy.data.meshes.new(f'Brazier_Leg_{k}')
        bm_l.to_mesh(ml)
        bm_l.free()
        ol = bpy.data.objects.new(f'Brazier_Leg_{k}', ml)
        bpy.context.collection.objects.link(ol)
        ol.data.materials.append(bronze_mat)
        parts.append(ol)

    # Deep sculpted bronze cauldron belly (鼎腹) with raised relief ribs & 饕餮 boss band (Z = 1.32..2.32m)
    profile = [
        (0.02, 1.32), (0.48, 1.35), (0.76, 1.54), (0.86, 1.82),
        (0.82, 2.08), (0.74, 2.22), (0.88, 2.30), (0.84, 2.38), (0.64, 2.34),
    ]
    bm_b = bmesh.new()
    segs = 36
    rings = []
    for pr, pz in profile:
        ring = [bm_b.verts.new((math.cos(j / segs * math.tau) * pr, math.sin(j / segs * math.tau) * pr, pz)) for j in range(segs)]
        rings.append(ring)
    for i in range(len(rings) - 1):
        for j in range(segs):
            nj = (j + 1) % segs
            bm_b.faces.new((rings[i][j], rings[i + 1][j], rings[i + 1][nj], rings[i][nj]))
    bmesh.ops.recalc_face_normals(bm_b, faces=bm_b.faces)
    mb = bpy.data.meshes.new('Brazier_Bowl')
    bm_b.to_mesh(mb)
    bm_b.free()
    ob = bpy.data.objects.new('Brazier_Bowl', mb)
    bpy.context.collection.objects.link(ob)
    ob.data.materials.append(bronze_mat)
    parts.append(ob)

    # Relief belt rings & 12 carved bronze flange ridges around cauldron belly
    parts.append(make_torus('Brazier_Belt1', 0.855, 0.032, (0, 0, 1.84), bronze_mat, 40, 10))
    parts.append(make_torus('Brazier_Belt2', 0.815, 0.026, (0, 0, 2.10), bronze_mat, 40, 10))
    for i in range(12):
        ang = (i / 12.0) * math.tau
        parts.append(make_bevel_box(
            f'Brazier_Flange_{i}', (0.045, 0.12, 0.44),
            (math.cos(ang) * 0.86, math.sin(ang) * 0.86, 1.88),
            bronze_mat, 0.01, 2, (0, 0, ang - math.pi * 0.5),
        ))

    # Twin upright archaic scrolled handles (鼎耳) flanking rim
    for sx in (-1.0, 1.0):
        parts.append(make_torus(
            f'Brazier_Ear_{sx}', 0.24, 0.048, (sx * 0.88, 0, 2.52),
            bronze_mat, 24, 10, (math.pi * 0.5, 0, 0),
        ))

    # Glowing recessed cold moon-ash ember bed inside the pierced Boshan crown (Z = 2.34m)
    bm_em = bmesh.new()
    bmesh.ops.create_uvsphere(bm_em, u_segments=20, v_segments=12, radius=0.58)
    bmesh.ops.scale(bm_em, vec=(1.0, 1.0, 0.35), verts=bm_em.verts)
    m_em = bpy.data.meshes.new('Brazier_Embers')
    bm_em.to_mesh(m_em)
    bm_em.free()
    o_em = bpy.data.objects.new('Brazier_Embers', m_em)
    o_em.location = (0, 0, 2.34)
    bpy.context.collection.objects.link(o_em)
    o_em.data.materials.append(ember_mat)
    parts.append(o_em)

    # Pierced openwork Boshan mountain-peak bronze lid (博山镂空盖) letting cold embers glow through!
    for i in range(8):
        ang = (i / 8.0) * math.tau
        ca, sa = math.cos(ang), math.sin(ang)
        rib = make_bevel_box(
            f'Lid_Rib_{i}', (0.065, 0.08, 0.82),
            (ca * 0.42, sa * 0.42, 2.74), bronze_mat, 0.012, 2,
            (sa * 0.48, -ca * 0.48, ang),
        )
        parts.append(rib)
    parts.append(make_torus('Lid_MidRing', 0.46, 0.036, (0, 0, 2.72), bronze_mat, 32, 10))
    parts.append(make_torus('Lid_TopRing', 0.24, 0.034, (0, 0, 3.04), bronze_mat, 24, 10))
    # Finial pearl crowning Boshan lid at Z = 3.35m
    bm_fin = bmesh.new()
    bmesh.ops.create_cone(bm_fin, cap_ends=True, segments=14, radius1=0.14, radius2=0.02, depth=0.38)
    m_fin = bpy.data.meshes.new('Lid_Spire')
    bm_fin.to_mesh(m_fin)
    bm_fin.free()
    o_fin = bpy.data.objects.new('Lid_Spire', m_fin)
    o_fin.location = (0, 0, 3.24)
    bpy.context.collection.objects.link(o_fin)
    o_fin.data.materials.append(bronze_mat)
    parts.append(o_fin)

    low = apply_all_and_join(parts, 'SanctuaryBrazier')
    tris = decimate_to_target(low, target_tris=9500)
    set_smooth_weighted(low, 44.0)
    smart_uv_unwrap(low, 60.0, 0.006)
    print(f'[sanctuary_brazier] tris={tris:,}', flush=True)

    tex_dir = tempfile.mkdtemp(prefix='story_brazier_')
    bake_pbr_to_material(
        low, None, 'SanctuaryBrazierMat', tex_dir,
        size=1024, bake_emission=True, emission_strength=1.1, ao_samples=16,
    )
    orient_and_ground_for_three([low], ground_z=True, flip_front_minus_y_to_minus_z=True)
    export_glb([low], os.path.join(REPO_ROOT, 'public', 'assets', 'story', 'sanctuary_brazier.glb'))


if __name__ == '__main__':
    only = set(sys.argv[sys.argv.index('--') + 1:]) if '--' in sys.argv else None
    if not only or 'moon_yubi' in only:
        build_moon_yubi()
    if not only or 'moon_god_head_crown' in only:
        build_moon_god_head_crown()
    if not only or 'goddess_crown' in only:
        build_goddess_crown()
    if not only or 'sanctuary_brazier' in only:
        build_sanctuary_brazier()
