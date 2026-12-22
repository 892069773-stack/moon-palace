"""
Build & bake hero first-person Pilgrim Pole & Lantern GLBs in Blender 5.2.1 LTS:
  1. public/assets/story/pilgrim_pole.glb    (~3.4k tris, 1K PBR — curved seasoned bamboo
                                              gooseneck with real 竹节 nodes, hemp cord grip,
                                              and forged cast-bronze dragon hook at tip)
  2. public/assets/story/pilgrim_lantern.glb (~5.2k tris, 1K PBR + warm paper emissive —
                                              hexagonal carved bronze pagoda cap with upturned
                                              eaves, external wood lattice ribs, creased oiled
                                              mulberry paper, bronze base ring & silk tassel)

Origin conventions match src/systems/pilgrim.js armPivot & lanternPendulum directly:
  - pilgrim_pole.glb: built in armPivot space, hook tip sits at Three.js (-0.02, 0.29, -0.52)
  - pilgrim_lantern.glb: hanging pivot at origin (0, 0, 0), hangs downward along -Y to -0.49m!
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


def make_bamboo_mat():
    mat = bpy.data.materials.new('HP_SeasonedBamboo')
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])

    tc = nt.nodes.new('ShaderNodeTexCoord')
    ao = nt.nodes.new('ShaderNodeAmbientOcclusion')
    ao.samples = 12
    ao.inputs['Distance'].default_value = 0.06

    n = nt.nodes.new('ShaderNodeTexNoise')
    n.inputs['Scale'].default_value = 22.0
    n.inputs['Detail'].default_value = 8.0
    nt.links.new(tc.outputs['Object'], n.inputs['Vector'])

    mix = nt.nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    mix.inputs[6].default_value = (0.08, 0.055, 0.036, 1.0)
    mix.inputs[7].default_value = (0.20, 0.14, 0.09, 1.0)
    nt.links.new(n.outputs['Fac'], mix.inputs[0])

    mul = nt.nodes.new('ShaderNodeMix')
    mul.data_type = 'RGBA'
    mul.blend_type = 'MULTIPLY'
    mul.inputs[0].default_value = 0.72
    nt.links.new(mix.outputs[2], mul.inputs[6])
    nt.links.new(ao.outputs['AO'], mul.inputs[7])
    nt.links.new(mul.outputs[2], bsdf.inputs['Base Color'])

    bsdf.inputs['Roughness'].default_value = 0.56
    bsdf.inputs['Metallic'].default_value = 0.04
    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.28
    bump.inputs['Distance'].default_value = 0.004
    nt.links.new(n.outputs['Fac'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    return mat


def make_hemp_cord_mat():
    mat = bpy.data.materials.new('HP_HempCord')
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
    tc = nt.nodes.new('ShaderNodeTexCoord')
    n = nt.nodes.new('ShaderNodeTexNoise')
    n.inputs['Scale'].default_value = 60.0
    n.inputs['Detail'].default_value = 8.0
    nt.links.new(tc.outputs['Object'], n.inputs['Vector'])
    bsdf.inputs['Base Color'].default_value = (0.22, 0.17, 0.11, 1.0)
    bsdf.inputs['Roughness'].default_value = 0.92
    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.45
    bump.inputs['Distance'].default_value = 0.005
    nt.links.new(n.outputs['Fac'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    return mat


def make_forged_bronze_mat():
    mat = bpy.data.materials.new('HP_ForgedBronze')
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
    tc = nt.nodes.new('ShaderNodeTexCoord')
    ao = nt.nodes.new('ShaderNodeAmbientOcclusion')
    ao.samples = 12
    ao.inputs['Distance'].default_value = 0.05
    n = nt.nodes.new('ShaderNodeTexNoise')
    n.inputs['Scale'].default_value = 35.0
    n.inputs['Detail'].default_value = 6.0
    nt.links.new(tc.outputs['Object'], n.inputs['Vector'])

    mix = nt.nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    mix.inputs[6].default_value = (0.045, 0.042, 0.038, 1.0)
    mix.inputs[7].default_value = (0.18, 0.145, 0.105, 1.0)
    nt.links.new(ao.outputs['AO'], mix.inputs[0])
    nt.links.new(mix.outputs[2], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = 0.42
    bsdf.inputs['Metallic'].default_value = 0.78
    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.22
    bump.inputs['Distance'].default_value = 0.003
    nt.links.new(n.outputs['Fac'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    return mat


def make_oiled_paper_mat():
    """Warm glowing creased oiled mulberry paper (油纸灯笼) with rich amber flame gradient."""
    mat = bpy.data.materials.new('HP_OiledPaper')
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])

    tc = nt.nodes.new('ShaderNodeTexCoord')
    n_fiber = nt.nodes.new('ShaderNodeTexNoise')
    n_fiber.inputs['Scale'].default_value = 48.0
    n_fiber.inputs['Detail'].default_value = 10.0
    n_fiber.inputs['Roughness'].default_value = 0.75
    nt.links.new(tc.outputs['Object'], n_fiber.inputs['Vector'])

    # Vertical warm candle gradient (bright amber belly fading to deeper ochre near cap/base)
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(tc.outputs['Object'], sep.inputs['Vector'])
    dist_center = nt.nodes.new('ShaderNodeMath')
    dist_center.operation = 'SUBTRACT'
    nt.links.new(sep.outputs['Z'], dist_center.inputs[0])
    dist_center.inputs[1].default_value = -0.245
    abs_d = nt.nodes.new('ShaderNodeMath')
    abs_d.operation = 'ABSOLUTE'
    nt.links.new(dist_center.outputs['Value'], abs_d.inputs[0])

    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = (1.0, 0.62, 0.20, 1.0)  # warm candle core amber
    ramp.color_ramp.elements[1].position = 0.125
    ramp.color_ramp.elements[1].color = (0.58, 0.26, 0.07, 1.0)  # darker oiled paper edge
    nt.links.new(abs_d.outputs['Value'], ramp.inputs['Fac'])

    # Subtle paper fiber mottling
    mix_fib = nt.nodes.new('ShaderNodeMix')
    mix_fib.data_type = 'RGBA'
    mix_fib.blend_type = 'MULTIPLY'
    mix_fib.inputs[0].default_value = 0.28
    nt.links.new(ramp.outputs['Color'], mix_fib.inputs[6])
    nt.links.new(n_fiber.outputs['Fac'], mix_fib.inputs[7])

    nt.links.new(mix_fib.outputs[2], bsdf.inputs['Base Color'])
    nt.links.new(mix_fib.outputs[2], bsdf.inputs['Emission Color'])
    bsdf.inputs['Emission Strength'].default_value = 1.0
    bsdf.inputs['Roughness'].default_value = 0.76
    bsdf.inputs['Metallic'].default_value = 0.0

    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.26
    bump.inputs['Distance'].default_value = 0.003
    nt.links.new(n_fiber.outputs['Fac'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    return mat


def make_tassel_mat():
    mat = bpy.data.materials.new('HP_DarkSilkTassel')
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (0.14, 0.04, 0.035, 1.0)  # faded dark cinnabar silk
    bsdf.inputs['Roughness'].default_value = 0.84
    return mat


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


def build_pilgrim_pole():
    """
    Build seasoned curved bamboo gooseneck pole with bamboo nodes, hemp grip,
    and forged cast-bronze hook tip.
    Note: Three.js armPivot coordinates (x, y, z) map to Blender (x, -z, y) directly
    when export_yup=True WITHOUT flipping Z rotation!
    Let's map directly: Three (tx, ty, tz) -> Blender (tx, -tz, ty).
    Verify: Blender (x, y, z) -> export_yup glTF (x, z, -y) = (tx, ty, tz)! Exact!
    """
    clear_scene()
    setup_cycles_metal(samples=20)
    bamboo_mat = make_bamboo_mat()
    hemp_mat = make_hemp_cord_mat()
    bronze_mat = make_forged_bronze_mat()

    def t2b(tx, ty, tz):
        return Vector((tx, -tz, ty))

    # Matches pilgrim.js poleCurve exact endpoints so lanternPendulum hangs at (-0.02, 0.29, -0.52)
    ctrl = [
        t2b(0.09, -0.32,  0.26),
        t2b(0.06, -0.14,  0.08),
        t2b(0.01,  0.08, -0.14),
        t2b(-0.02, 0.25, -0.36),
        t2b(-0.02, 0.305, -0.50),
    ]

    bm = bmesh.new()
    segs_len = 44
    segs_rad = 14
    rings = []
    node_ts = (0.24, 0.50, 0.74)

    for i in range(segs_len + 1):
        t = i / segs_len
        p = eval_catmull_rom(ctrl, t)
        p_next = eval_catmull_rom(ctrl, min(1.0, t + 0.01))
        p_prev = eval_catmull_rom(ctrl, max(0.0, t - 0.01))
        tang = (p_next - p_prev).normalized()
        up_ref = Vector((1, 0, 0)) if abs(tang.x) < 0.8 else Vector((0, 0, 1))
        side = tang.cross(up_ref).normalized()
        bi = tang.cross(side).normalized()

        # Tapered bamboo shaft with crisp raised double-ridge 竹节 nodes!
        r = 0.0165 * (1.0 - 0.30 * t)
        for nt_pos in node_ts:
            d = abs(t - nt_pos)
            if d < 0.024:
                r += 0.0042 * math.cos((d / 0.024) * math.pi * 0.5) ** 1.6

        ring = []
        for j in range(segs_rad):
            a = (j / segs_rad) * math.tau
            v_pos = p + (side * math.cos(a) + bi * math.sin(a)) * r
            ring.append(bm.verts.new(v_pos))
        rings.append(ring)

    for i in range(segs_len):
        for j in range(segs_rad):
            nj = (j + 1) % segs_rad
            bm.faces.new((rings[i][j], rings[i + 1][j], rings[i + 1][nj], rings[i][nj]))
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    m_pole = bpy.data.meshes.new('Pole_Bamboo')
    bm.to_mesh(m_pole)
    bm.free()
    o_pole = bpy.data.objects.new('Pole_Bamboo', m_pole)
    bpy.context.collection.objects.link(o_pole)
    o_pole.data.materials.append(bamboo_mat)

    # Spiral hemp-cord wrapped handle grip along lower shaft (t = 0.06..0.24)
    bm_grip = bmesh.new()
    grip_rings = []
    for i in range(36):
        t = 0.06 + (i / 35.0) * 0.18
        p = eval_catmull_rom(ctrl, t)
        tang = (eval_catmull_rom(ctrl, t + 0.01) - eval_catmull_rom(ctrl, t - 0.01)).normalized()
        side = tang.cross(Vector((1, 0, 0))).normalized()
        bi = tang.cross(side).normalized()
        # Ribbed cord profile
        r = 0.0185 + 0.0022 * math.sin(i * 1.9)
        ring = [bm_grip.verts.new(p + (side * math.cos(j / 12 * math.tau) + bi * math.sin(j / 12 * math.tau)) * r) for j in range(12)]
        grip_rings.append(ring)
    for i in range(len(grip_rings) - 1):
        for j in range(12):
            nj = (j + 1) % 12
            bm_grip.faces.new((grip_rings[i][j], grip_rings[i + 1][j], grip_rings[i + 1][nj], grip_rings[i][nj]))
    bm_grip.faces.new(grip_rings[0][::-1])
    bm_grip.faces.new(grip_rings[-1])
    bmesh.ops.recalc_face_normals(bm_grip, faces=bm_grip.faces)
    m_grip = bpy.data.meshes.new('Pole_Grip')
    bm_grip.to_mesh(m_grip)
    bm_grip.free()
    o_grip = bpy.data.objects.new('Pole_Grip', m_grip)
    bpy.context.collection.objects.link(o_grip)
    o_grip.data.materials.append(hemp_mat)

    # Forged cast-bronze collar ferrule & curved hook finial at pole tip (-0.02, 0.29, -0.52)
    bm_tip = bmesh.new()
    # Bronze ferrule sleeve
    tip_ctrl = [t2b(-0.02, 0.285, -0.45), t2b(-0.02, 0.305, -0.505), t2b(-0.02, 0.292, -0.532), t2b(-0.02, 0.272, -0.518)]
    t_rings = []
    for i in range(18):
        t = i / 17.0
        p = eval_catmull_rom(tip_ctrl, t)
        tang = (eval_catmull_rom(tip_ctrl, min(1.0, t + 0.02)) - eval_catmull_rom(tip_ctrl, max(0.0, t - 0.02))).normalized()
        side = tang.cross(Vector((1, 0, 0))).normalized()
        bi = tang.cross(side).normalized()
        r = 0.0145 if t < 0.35 else (0.0075 * (1.0 - 0.45 * (t - 0.35) / 0.65))
        t_rings.append([bm_tip.verts.new(p + (side * math.cos(j / 10 * math.tau) + bi * math.sin(j / 10 * math.tau)) * r) for j in range(10)])
    for i in range(len(t_rings) - 1):
        for j in range(10):
            nj = (j + 1) % 10
            bm_tip.faces.new((t_rings[i][j], t_rings[i + 1][j], t_rings[i + 1][nj], t_rings[i][nj]))
    bm_tip.faces.new(t_rings[0][::-1])
    bm_tip.faces.new(t_rings[-1])
    bmesh.ops.recalc_face_normals(bm_tip, faces=bm_tip.faces)
    m_tip = bpy.data.meshes.new('Pole_Hook')
    bm_tip.to_mesh(m_tip)
    bm_tip.free()
    o_tip = bpy.data.objects.new('Pole_Hook', m_tip)
    bpy.context.collection.objects.link(o_tip)
    o_tip.data.materials.append(bronze_mat)

    low = join_objects([o_pole, o_grip, o_tip], 'PilgrimPole')
    tris = decimate_to_target(low, target_tris=4200)
    set_smooth_weighted(low, 44.0)
    smart_uv_unwrap(low, 60.0, 0.006)
    print(f'[pilgrim_pole] tris={tris:,}', flush=True)

    tex_dir = tempfile.mkdtemp(prefix='story_pole_')
    bake_pbr_to_material(
        low, None, 'PilgrimPoleMat', tex_dir,
        size=1024, ao_samples=14,
    )
    # Already in exact Three.js armPivot coordinates -> do NOT flip or ground!
    export_glb([low], os.path.join(REPO_ROOT, 'public', 'assets', 'story', 'pilgrim_pole.glb'))


def build_pilgrim_lantern():
    """
    Build hero hexagonal hanging Tang paper lantern (挑灯):
    - Hanging pivot at origin (0, 0, 0), hangs downward along Blender -Z (-> Three.js -Y)
    - Bronze suspension bail + braided cord (Z = 0..-0.105)
    - Carved hexagonal bronze pagoda cap with 6 upturned corner eaves (Z = -0.105..-0.145)
    - Oiled mulberry paper lantern body (Z = -0.140..-0.355) wrapped by 6 external vertical
      curved dark-wood struts + 4 crisp horizontal bamboo hoop rings
    - Carved hexagonal bronze foot collar + braided silk tassel (Z = -0.355..-0.495)
    """
    clear_scene()
    setup_cycles_metal(samples=24)
    bronze_mat = make_forged_bronze_mat()
    paper_mat = make_oiled_paper_mat()
    tassel_mat = make_tassel_mat()
    parts = []

    # 1) Bronze suspension ring & cord (Z = 0..-0.105)
    bm_c = bmesh.new()
    # Top hanging eye ring at origin
    for i in range(18):
        a0 = (i / 18) * math.tau
        for j in range(8):
            b0 = (j / 8) * math.tau
            r = 0.015 + 0.0032 * math.cos(b0)
            bm_c.verts.new((r * math.cos(a0), 0.0032 * math.sin(b0), -0.014 + r * math.sin(a0)))
    bm_c.verts.ensure_lookup_table()
    for i in range(18):
        ni = (i + 1) % 18
        for j in range(8):
            nj = (j + 1) % 8
            bm_c.faces.new((bm_c.verts[i * 8 + j], bm_c.verts[ni * 8 + j], bm_c.verts[ni * 8 + nj], bm_c.verts[i * 8 + nj]))
    ret = bmesh.ops.create_cone(bm_c, cap_ends=True, segments=8, radius1=0.0042, radius2=0.0042, depth=0.088)
    bmesh.ops.translate(bm_c, vec=(0, 0, -0.068), verts=ret['verts'])
    bmesh.ops.recalc_face_normals(bm_c, faces=bm_c.faces)
    mc = bpy.data.meshes.new('Lantern_Cord')
    bm_c.to_mesh(mc)
    bm_c.free()
    oc = bpy.data.objects.new('Lantern_Cord', mc)
    bpy.context.collection.objects.link(oc)
    oc.data.materials.append(bronze_mat)
    parts.append(oc)

    # 2) Carved Hexagonal Bronze Pagoda Cap with 6 Upturned Corner Eaves (Z = -0.102..-0.152)
    bm_cap = bmesh.new()
    # Tiered hexagonal pagoda roof profile
    cap_rings_spec = [
        (0.018, -0.102), (0.036, -0.114), (0.068, -0.130), (0.098, -0.145),
        (0.094, -0.152), (0.062, -0.150),
    ]
    cap_rings = []
    for cr, cz in cap_rings_spec:
        ring = []
        for s in range(12):  # 6 corners + 6 mid-eaves for graceful upturned 翼角!
            a = (s / 12.0) * math.tau
            is_corner = (s % 2 == 0)
            rr = cr * (1.10 if is_corner and cr > 0.06 else 0.96)
            lift = 0.010 if (is_corner and cr > 0.08) else 0.0
            ring.append(bm_cap.verts.new((math.cos(a) * rr, math.sin(a) * rr, cz + lift)))
        cap_rings.append(ring)
    for i in range(len(cap_rings) - 1):
        for s in range(12):
            ns = (s + 1) % 12
            bm_cap.faces.new((cap_rings[i][s], cap_rings[i + 1][s], cap_rings[i + 1][ns], cap_rings[i][ns]))
    bm_cap.faces.new(cap_rings[0])
    bm_cap.faces.new(cap_rings[-1][::-1])
    bmesh.ops.recalc_face_normals(bm_cap, faces=bm_cap.faces)
    m_cap = bpy.data.meshes.new('Lantern_Cap')
    bm_cap.to_mesh(m_cap)
    bm_cap.free()
    o_cap = bpy.data.objects.new('Lantern_Cap', m_cap)
    bpy.context.collection.objects.link(o_cap)
    o_cap.data.materials.append(bronze_mat)
    parts.append(o_cap)

    # 3) Sculpted Oiled Mulberry-Paper Lantern Body (slightly faceted 12-panel ovoid, Z = -0.145..-0.352)
    bm_p = bmesh.new()
    p_profile = [
        (0.056, -0.145), (0.074, -0.172), (0.085, -0.210), (0.088, -0.248),
        (0.084, -0.288), (0.072, -0.324), (0.052, -0.352),
    ]
    p_rings = []
    for pr, pz in p_profile:
        ring = [bm_p.verts.new((math.cos(s / 18 * math.tau) * pr, math.sin(s / 18 * math.tau) * pr, pz)) for s in range(18)]
        p_rings.append(ring)
    for i in range(len(p_rings) - 1):
        for s in range(18):
            ns = (s + 1) % 18
            bm_p.faces.new((p_rings[i][s], p_rings[i + 1][s], p_rings[i + 1][ns], p_rings[i][ns]))
    bm_p.faces.new(p_rings[0])
    bm_p.faces.new(p_rings[-1][::-1])
    bmesh.ops.recalc_face_normals(bm_p, faces=bm_p.faces)
    m_p = bpy.data.meshes.new('Lantern_Paper')
    bm_p.to_mesh(m_p)
    bm_p.free()
    o_p = bpy.data.objects.new('Lantern_Paper', m_p)
    bpy.context.collection.objects.link(o_p)
    o_p.data.materials.append(paper_mat)
    parts.append(o_p)

    # 4) Sculpted External Dark-Bronze/Wood Cage: 6 Curved Vertical Ribs + 4 Horizontal Bamboo Hoops
    bm_rib = bmesh.new()
    # 4 horizontal hoops hugging the oiled paper surface
    for hr, hz in ((0.075, -0.175), (0.0865, -0.218), (0.0865, -0.270), (0.073, -0.320)):
        seg_m, seg_r = 24, 6
        start_idx = len(bm_rib.verts)
        for i in range(seg_m):
            a = (i / seg_m) * math.tau
            for j in range(seg_r):
                b = (j / seg_r) * math.tau
                rr = hr + 0.0046 * math.cos(b)
                bm_rib.verts.new((rr * math.cos(a), rr * math.sin(a), hz + 0.0046 * math.sin(b)))
        bm_rib.verts.ensure_lookup_table()
        for i in range(seg_m):
            ni = (i + 1) % seg_m
            for j in range(seg_r):
                nj = (j + 1) % seg_r
                bm_rib.faces.new((
                    bm_rib.verts[start_idx + i * seg_r + j],
                    bm_rib.verts[start_idx + ni * seg_r + j],
                    bm_rib.verts[start_idx + ni * seg_r + nj],
                    bm_rib.verts[start_idx + i * seg_r + nj],
                ))

    # 6 curved vertical frame struts connecting cap corners to base collar
    for k in range(6):
        a = (k / 6.0) * math.tau
        ca, sa = math.cos(a), math.sin(a)
        strut_rings = []
        for pr, pz in p_profile:
            cx, cy = ca * (pr + 0.003), sa * (pr + 0.003)
            rad = 0.0042
            tx, ty = -sa, ca
            ring = [
                bm_rib.verts.new((
                    cx + (ca * math.cos(j / 6 * math.tau) + tx * math.sin(j / 6 * math.tau)) * rad,
                    cy + (sa * math.cos(j / 6 * math.tau) + ty * math.sin(j / 6 * math.tau)) * rad,
                    pz,
                ))
                for j in range(6)
            ]
            strut_rings.append(ring)
        for i in range(len(strut_rings) - 1):
            for j in range(6):
                nj = (j + 1) % 6
                bm_rib.faces.new((strut_rings[i][j], strut_rings[i + 1][j], strut_rings[i + 1][nj], strut_rings[i][nj]))

    bmesh.ops.recalc_face_normals(bm_rib, faces=bm_rib.faces)
    m_rib = bpy.data.meshes.new('Lantern_Cage')
    bm_rib.to_mesh(m_rib)
    bm_rib.free()
    o_rib = bpy.data.objects.new('Lantern_Cage', m_rib)
    bpy.context.collection.objects.link(o_rib)
    o_rib.data.materials.append(bronze_mat)
    parts.append(o_rib)

    # 5) Carved Hexagonal Bronze Foot Collar & Braided Silk Tassel (Z = -0.350..-0.490)
    bm_bot = bmesh.new()
    ret = bmesh.ops.create_cone(bm_bot, cap_ends=True, segments=6, radius1=0.036, radius2=0.062, depth=0.032)
    bmesh.ops.translate(bm_bot, vec=(0, 0, -0.364), verts=ret['verts'])
    ret2 = bmesh.ops.create_uvsphere(bm_bot, u_segments=10, v_segments=8, radius=0.015)
    bmesh.ops.translate(bm_bot, vec=(0, 0, -0.388), verts=ret2['verts'])
    m_bot = bpy.data.meshes.new('Lantern_BotCap')
    bm_bot.to_mesh(m_bot)
    bm_bot.free()
    o_bot = bpy.data.objects.new('Lantern_BotCap', m_bot)
    bpy.context.collection.objects.link(o_bot)
    o_bot.data.materials.append(bronze_mat)
    parts.append(o_bot)

    bm_tas = bmesh.new()
    # Fluted silk tassel skirt hanging cleanly beneath bronze knot
    t_rings = []
    for tr, tz in ((0.008, -0.396), (0.015, -0.425), (0.020, -0.468), (0.012, -0.495)):
        ring = []
        for s in range(14):
            a = (s / 14.0) * math.tau
            flute = 1.0 + 0.14 * math.sin(a * 7.0)
            ring.append(bm_tas.verts.new((math.cos(a) * tr * flute, math.sin(a) * tr * flute, tz)))
        t_rings.append(ring)
    for i in range(len(t_rings) - 1):
        for s in range(14):
            ns = (s + 1) % 14
            bm_tas.faces.new((t_rings[i][s], t_rings[i + 1][s], t_rings[i + 1][ns], t_rings[i][ns]))
    bm_tas.faces.new(t_rings[0])
    bm_tas.faces.new(t_rings[-1][::-1])
    bmesh.ops.recalc_face_normals(bm_tas, faces=bm_tas.faces)
    m_tas = bpy.data.meshes.new('Lantern_Tassel')
    bm_tas.to_mesh(m_tas)
    bm_tas.free()
    o_tas = bpy.data.objects.new('Lantern_Tassel', m_tas)
    bpy.context.collection.objects.link(o_tas)
    o_tas.data.materials.append(tassel_mat)
    parts.append(o_tas)

    low = join_objects(parts, 'PilgrimLantern')
    tris = decimate_to_target(low, target_tris=6000)
    set_smooth_weighted(low, 44.0)
    smart_uv_unwrap(low, 60.0, 0.006)
    print(f'[pilgrim_lantern] tris={tris:,}', flush=True)

    tex_dir = tempfile.mkdtemp(prefix='story_lantern_')
    bake_pbr_to_material(
        low, None, 'PilgrimLanternMat', tex_dir,
        size=1024, bake_emission=True, emission_strength=1.15, ao_samples=14,
    )
    export_glb([low], os.path.join(REPO_ROOT, 'public', 'assets', 'story', 'pilgrim_lantern.glb'))


if __name__ == '__main__':
    build_pilgrim_pole()
    build_pilgrim_lantern()
