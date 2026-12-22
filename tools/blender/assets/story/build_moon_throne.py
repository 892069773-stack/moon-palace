"""
Build & bake the monumental Moon God Throne (月神须弥宝座) in Blender 5.2.1 LTS.
Outputs: public/assets/story/moon_throne.glb (~18-24k tris, baked 2K BaseColor,
OpenGL Normal, and ORM [AO/Roughness/Metallic]).

Coordinate convention during build (Blender Z-up):
  - Front faces Blender -Y (rotated 180 deg before export -> Three.js -Z front!)
  - Base sits on Blender Z = 0 (-> Three.js y = 0)
  - Footprint fits cleanly within 5.4m x 4.5m (< 6m dais clear space), height ~9.4m
  - Seat top sits at Z = 2.52m, backrest front face around Y = +1.42m (-> Three.js z = +1.42m)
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
# Procedural High-Poly Materials (source for 2K PBR Cycles baking)
# ----------------------------------------------------------------------------
def make_obsidian_granite_material():
    """Ancient dark moonlit obsidian-basalt stone with Pointiness edge wear & crevice grime."""
    mat = bpy.data.materials.new('HP_ObsidianGranite')
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])

    tex_coord = nt.nodes.new('ShaderNodeTexCoord')
    geom = nt.nodes.new('ShaderNodeNewGeometry')
    ao = nt.nodes.new('ShaderNodeAmbientOcclusion')
    ao.samples = 16
    ao.inputs['Distance'].default_value = 0.65

    # Multi-scale stone grain noise
    n_macro = nt.nodes.new('ShaderNodeTexNoise')
    n_macro.noise_type = 'MULTIFRACTAL'
    n_macro.inputs['Scale'].default_value = 1.6
    n_macro.inputs['Detail'].default_value = 8.0
    n_macro.inputs['Roughness'].default_value = 0.65
    nt.links.new(tex_coord.outputs['Object'], n_macro.inputs['Vector'])

    n_micro = nt.nodes.new('ShaderNodeTexNoise')
    n_micro.inputs['Scale'].default_value = 18.0
    n_micro.inputs['Detail'].default_value = 10.0
    n_micro.inputs['Roughness'].default_value = 0.72
    nt.links.new(tex_coord.outputs['Object'], n_micro.inputs['Vector'])

    vor = nt.nodes.new('ShaderNodeTexVoronoi')
    vor.feature = 'DISTANCE_TO_EDGE'
    vor.inputs['Scale'].default_value = 3.2
    nt.links.new(tex_coord.outputs['Object'], vor.inputs['Vector'])

    # Stone base color: deep dark slate-obsidian mottled with cool granite mineral flecks
    mix_stone = nt.nodes.new('ShaderNodeMix')
    mix_stone.data_type = 'RGBA'
    mix_stone.inputs[6].default_value = (0.075, 0.092, 0.135, 1.0)
    mix_stone.inputs[7].default_value = (0.175, 0.205, 0.265, 1.0)
    nt.links.new(n_macro.outputs['Fac'], mix_stone.inputs[0])

    # Edge wear / carved highlight via Pointiness
    ramp_edge = nt.nodes.new('ShaderNodeValToRGB')
    ramp_edge.color_ramp.elements[0].position = 0.505
    ramp_edge.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
    ramp_edge.color_ramp.elements[1].position = 0.585
    ramp_edge.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
    nt.links.new(geom.outputs['Pointiness'], ramp_edge.inputs['Fac'])

    mix_edge = nt.nodes.new('ShaderNodeMix')
    mix_edge.data_type = 'RGBA'
    mix_edge.inputs[7].default_value = (0.36, 0.42, 0.52, 1.0)  # pale chiseled arrises
    nt.links.new(ramp_edge.outputs['Color'], mix_edge.inputs[0])
    nt.links.new(mix_stone.outputs[2], mix_edge.inputs[6])

    # Crevice grime via AO
    ramp_ao = nt.nodes.new('ShaderNodeValToRGB')
    ramp_ao.color_ramp.elements[0].position = 0.22
    ramp_ao.color_ramp.elements[0].color = (0.28, 0.30, 0.36, 1.0)
    ramp_ao.color_ramp.elements[1].position = 0.85
    ramp_ao.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
    nt.links.new(ao.outputs['AO'], ramp_ao.inputs['Fac'])

    mul_ao = nt.nodes.new('ShaderNodeMix')
    mul_ao.data_type = 'RGBA'
    mul_ao.blend_type = 'MULTIPLY'
    mul_ao.inputs[0].default_value = 0.72
    nt.links.new(mix_edge.outputs[2], mul_ao.inputs[6])
    nt.links.new(ramp_ao.outputs['Color'], mul_ao.inputs[7])
    nt.links.new(mul_ao.outputs[2], bsdf.inputs['Base Color'])

    # Roughness: worn smooth armrests/edges (~0.45) vs rough pitted hollows (~0.88)
    rgh_map = nt.nodes.new('ShaderNodeMapRange')
    rgh_map.inputs['From Min'].default_value = 0.0
    rgh_map.inputs['From Max'].default_value = 1.0
    rgh_map.inputs['To Min'].default_value = 0.86
    rgh_map.inputs['To Max'].default_value = 0.44
    nt.links.new(ramp_edge.outputs['Color'], rgh_map.inputs['Value'])

    rgh_var = nt.nodes.new('ShaderNodeMath')
    rgh_var.operation = 'ADD'
    nt.links.new(rgh_map.outputs['Result'], rgh_var.inputs[0])
    rgh_noise = nt.nodes.new('ShaderNodeMapRange')
    rgh_noise.inputs['To Min'].default_value = -0.09
    rgh_noise.inputs['To Max'].default_value = 0.09
    nt.links.new(n_micro.outputs['Fac'], rgh_noise.inputs['Value'])
    nt.links.new(rgh_noise.outputs['Result'], rgh_var.inputs[1])
    nt.links.new(rgh_var.outputs['Value'], bsdf.inputs['Roughness'])

    bsdf.inputs['Metallic'].default_value = 0.06

    # Chiseled micro-pitting & subtle fracture veins into Normal
    crack_ramp = nt.nodes.new('ShaderNodeValToRGB')
    crack_ramp.color_ramp.elements[0].position = 0.0
    crack_ramp.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
    crack_ramp.color_ramp.elements[1].position = 0.045
    crack_ramp.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
    nt.links.new(vor.outputs['Distance'], crack_ramp.inputs['Fac'])

    bump1 = nt.nodes.new('ShaderNodeBump')
    bump1.inputs['Strength'].default_value = 0.34
    bump1.inputs['Distance'].default_value = 0.015
    nt.links.new(n_micro.outputs['Fac'], bump1.inputs['Height'])

    bump2 = nt.nodes.new('ShaderNodeBump')
    bump2.inputs['Strength'].default_value = 0.42
    bump2.inputs['Distance'].default_value = 0.025
    nt.links.new(crack_ramp.outputs['Color'], bump2.inputs['Height'])
    nt.links.new(bump1.outputs['Normal'], bump2.inputs['Normal'])
    nt.links.new(bump2.outputs['Normal'], bsdf.inputs['Normal'])
    return mat


def make_inlaid_celadon_silver_material():
    """Tarnished antique lunar silver & carved celadon-jade relief inlays."""
    mat = bpy.data.materials.new('HP_CeladonSilver')
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])

    tc = nt.nodes.new('ShaderNodeTexCoord')
    noise = nt.nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 9.0
    noise.inputs['Detail'].default_value = 6.0
    nt.links.new(tc.outputs['Object'], noise.inputs['Vector'])

    mix = nt.nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    mix.inputs[6].default_value = (0.34, 0.48, 0.54, 1.0)  # patinated celadon-silver
    mix.inputs[7].default_value = (0.64, 0.78, 0.84, 1.0)  # burnished silver-jade ridge
    nt.links.new(noise.outputs['Fac'], mix.inputs[0])
    nt.links.new(mix.outputs[2], bsdf.inputs['Base Color'])

    rgh = nt.nodes.new('ShaderNodeMapRange')
    rgh.inputs['To Min'].default_value = 0.26
    rgh.inputs['To Max'].default_value = 0.52
    nt.links.new(noise.outputs['Fac'], rgh.inputs['Value'])
    nt.links.new(rgh.outputs['Result'], bsdf.inputs['Roughness'])
    bsdf.inputs['Metallic'].default_value = 0.58

    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = 0.18
    bump.inputs['Distance'].default_value = 0.008
    nt.links.new(noise.outputs['Fac'], bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    return mat


# ----------------------------------------------------------------------------
# Geometry Helpers (bevelled boxes, carved mouldings, lotus petals, scrolls)
# ----------------------------------------------------------------------------
def make_bevel_box(name, size, loc, mat, bevel_w=0.045, bevel_seg=3, rot=(0, 0, 0)):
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
        mod = obj.modifiers.new('Bevel', 'BEVEL')
        mod.width = bevel_w
        mod.segments = bevel_seg
        mod.limit_method = 'ANGLE'
    obj.data.materials.append(mat)
    return obj


def make_bevel_cyl(name, radius, depth, loc, mat, segs=24, bevel_w=0.025, rot=(0, 0, 0)):
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm, cap_ends=True, cap_tris=False, segments=segs,
        radius1=radius, radius2=radius, depth=depth,
    )
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.rotation_euler = rot
    bpy.context.collection.objects.link(obj)
    if bevel_w > 0:
        mod = obj.modifiers.new('Bevel', 'BEVEL')
        mod.width = bevel_w
        mod.segments = 2
        mod.limit_method = 'ANGLE'
    obj.data.materials.append(mat)
    return obj


def make_torus_ring(name, major_r, minor_r, loc, mat, maj_seg=48, min_seg=14, rot=(0, 0, 0)):
    bm = bmesh.new()
    for i in range(maj_seg):
        a0 = (i / maj_seg) * math.tau
        ca, sa = math.cos(a0), math.sin(a0)
        for j in range(min_seg):
            b0 = (j / min_seg) * math.tau
            cb, sb = math.cos(b0), math.sin(b0)
            r = major_r + minor_r * cb
            bm.verts.new((r * ca, r * sa, minor_r * sb))
    bm.verts.ensure_lookup_table()
    for i in range(maj_seg):
        ni = (i + 1) % maj_seg
        for j in range(min_seg):
            nj = (j + 1) % min_seg
            v00 = bm.verts[i * min_seg + j]
            v10 = bm.verts[ni * min_seg + j]
            v11 = bm.verts[ni * min_seg + nj]
            v01 = bm.verts[i * min_seg + nj]
            bm.faces.new((v00, v10, v11, v01))
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.rotation_euler = rot
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return obj


def make_lotus_petal_belt(name, w, d, z_center, petal_h, petal_thick, mat, upward=True):
    """Sculpted row of plump Tang Sumeru lotus petals (仰覆莲瓣) wrapping a rectangle."""
    bm = bmesh.new()
    pitch = 0.34
    sign = 1.0 if upward else -1.0

    def add_petal(cx, cy, cz, yaw):
        # 3D curved lotus petal pillow with raised center spine
        pw, ph, pt = 0.29, petal_h, petal_thick
        verts_local = [
            (-pw * 0.44, 0.0,  -ph * 0.5),
            ( 0.0,       pt * 0.65, -ph * 0.5),
            ( pw * 0.44, 0.0,  -ph * 0.5),
            (-pw * 0.48, pt * 0.35, 0.0),
            ( 0.0,       pt * 1.15, 0.05 * sign),
            ( pw * 0.48, pt * 0.35, 0.0),
            (-pw * 0.28, pt * 0.15, ph * 0.42),
            ( 0.0,       pt * 0.75, ph * 0.50),
            ( pw * 0.28, pt * 0.15, ph * 0.42),
            ( 0.0,       0.0,  ph * 0.54),
        ]
        # Flip vertical taper if downward petals
        if not upward:
            verts_local = [(x, y, -z) for (x, y, z) in verts_local]
        rot_m = Matrix.Rotation(yaw, 4, 'Z')
        t_m = Matrix.Translation((cx, cy, cz))
        M = t_m @ rot_m
        vs = [bm.verts.new(M @ Vector(v)) for v in verts_local]
        faces = [
            (0, 1, 4, 3), (1, 2, 5, 4),
            (3, 4, 7, 6), (4, 5, 8, 7),
            (6, 7, 9),    (7, 8, 9),
        ]
        for f in faces:
            try:
                bm.faces.new([vs[k] for k in f])
            except ValueError:
                pass

    # Front (-Y) and Back (+Y)
    nx = max(4, int(w / pitch))
    for i in range(nx):
        px = -w * 0.5 + (i + 0.5) * (w / nx)
        add_petal(px, -d * 0.5, z_center, math.pi)
        add_petal(px,  d * 0.5, z_center, 0.0)
    # Left (-X) and Right (+X)
    ny = max(4, int(d / pitch))
    for j in range(ny):
        py = -d * 0.5 + (j + 0.5) * (d / ny)
        add_petal(-w * 0.5, py, z_center, math.pi * 0.5)
        add_petal( w * 0.5, py, z_center, -math.pi * 0.5)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    sub = obj.modifiers.new('Subsurf', 'SUBSURF')
    sub.levels = 1
    obj.data.materials.append(mat)
    return obj


def make_curved_gable_roof(name, width, depth, height, corner_lift, loc, mat):
    """Curved Tang stone stele cornice roof with upturned 翼角 corners."""
    bm = bmesh.new()
    su, sv = 24, 10
    grid = []
    for iu in range(su + 1):
        u = (iu / su) * 2.0 - 1.0  # -1..1 along X
        row = []
        for iv in range(sv + 1):
            v = (iv / sv) * 2.0 - 1.0  # -1..1 along Y
            x = u * (width * 0.5)
            y = v * (depth * 0.5)
            # Concave Tang slope from ridge (v=0) to eaves (|v|=1)
            av = abs(v)
            au = abs(u)
            z = height * math.pow(max(0.0, 1.0 - av), 1.45) * (1.0 - 0.18 * au * au)
            # Upturned corner wings (翼角)
            z += corner_lift * math.pow(au, 2.4) * (0.35 + 0.65 * av)
            row.append(bm.verts.new((x, y, z)))
        grid.append(row)

    for iu in range(su):
        for iv in range(sv):
            bm.faces.new((grid[iu][iv], grid[iu + 1][iv], grid[iu + 1][iv + 1], grid[iu][iv + 1]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    bpy.context.collection.objects.link(obj)
    sol = obj.modifiers.new('Solidify', 'SOLIDIFY')
    sol.thickness = 0.24
    sol.offset = -1.0
    bev = obj.modifiers.new('Bevel', 'BEVEL')
    bev.width = 0.03
    bev.segments = 2
    obj.data.materials.append(mat)
    return obj


def make_scroll_armrest_head(name, side, loc, mat):
    """Sculpted archaic coiled cloud-beast terminal (螭首/卷云龙头) on armrest front."""
    bm = bmesh.new()
    # Sculpted curved spiral volute profile along Y/Z
    steps = 18
    rings = []
    for i in range(steps):
        t = i / (steps - 1)
        ang = t * math.pi * 1.85
        r_spiral = 0.34 * (1.0 - 0.58 * t)
        cy = -math.sin(ang) * r_spiral * 1.15
        cz = math.cos(ang) * r_spiral - 0.14
        rx = 0.34 * (1.0 - 0.25 * t)
        rz = 0.16 * (1.0 - 0.45 * t)
        ring = []
        for k in range(12):
            ka = (k / 12) * math.tau
            vx = math.cos(ka) * rx
            vy = cy + math.sin(ka) * rz * math.cos(ang)
            vz = cz + math.sin(ka) * rz * math.sin(ang)
            ring.append(bm.verts.new((vx, vy, vz)))
        rings.append(ring)

    for i in range(steps - 1):
        for k in range(12):
            nk = (k + 1) % 12
            bm.faces.new((rings[i][k], rings[i + 1][k], rings[i + 1][nk], rings[i][nk]))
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


def make_cloud_relief_scroll(name, loc, scale_xy, mat):
    """Raised carved Tang 祥云 cloud-scroll relief medallion on the stele screen."""
    bm = bmesh.new()
    # 3 overlapping sculpted lobes forming a classic ruyi/cloud head
    lobes = [
        (0.0, 0.0, 0.26, 0.14),
        (-0.22, -0.05, 0.18, 0.11),
        (0.22, -0.05, 0.18, 0.11),
        (0.0, -0.15, 0.16, 0.10),
    ]
    for lx, lz, lr, ldepth in lobes:
        ret = bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0)
        bmesh.ops.scale(
            bm,
            vec=(lr * scale_xy, ldepth, lr * 0.72 * scale_xy),
            verts=ret['verts'],
        )
        bmesh.ops.translate(bm, vec=(lx * scale_xy, 0.0, lz * scale_xy), verts=ret['verts'])
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return obj


# ----------------------------------------------------------------------------
# Build Complete High-Poly Throne -> Low-Poly -> 2K PBR Bake -> GLB
# ----------------------------------------------------------------------------
def build_moon_throne():
    clear_scene()
    setup_cycles_metal(samples=24)

    stone_mat = make_obsidian_granite_material()
    inlay_mat = make_inlaid_celadon_silver_material()
    parts = []

    # ---- 1. 3-Tier Carved 须弥座 Sumeru Plinth (Z = 0.00 .. 1.18m) ----
    # Tier 1 base foundation (下枋)
    parts.append(make_bevel_box('Plinth_Base', (5.30, 4.40, 0.28), (0, 0.15, 0.14), stone_mat, 0.04, 3))
    parts.append(make_bevel_box('Plinth_Step1', (4.92, 4.06, 0.18), (0, 0.15, 0.37), stone_mat, 0.035, 3))

    # Downward lotus petal frieze (覆莲) + recessed 束腰 waist + upward lotus frieze (仰莲)
    parts.append(make_lotus_petal_belt('Plinth_LotusDown', 4.66, 3.82, 0.56, 0.24, 0.12, stone_mat, upward=False))
    parts.append(make_bevel_box('Plinth_WaistCore', (4.26, 3.44, 0.34), (0, 0.15, 0.76), stone_mat, 0.025, 2))

    # Corner & side colonnettes framing recessed 束腰 panels
    for sx in (-2.12, -1.06, 0.0, 1.06, 2.12):
        for sy in (-1.57, 1.87):
            parts.append(make_bevel_box(f'WaistCol_{sx}_{sy}', (0.18, 0.18, 0.36), (sx, sy, 0.76), stone_mat, 0.02, 2))
    parts.append(make_lotus_petal_belt('Plinth_LotusUp', 4.56, 3.74, 0.96, 0.24, 0.12, stone_mat, upward=True))

    # Top overhang cap slab (上枋)
    parts.append(make_bevel_box('Plinth_Cap', (4.76, 3.92, 0.20), (0, 0.15, 1.12), stone_mat, 0.04, 3))

    # ---- 2. Carved Throne Seat Pedestal (Z = 1.22 .. 2.54m) ----
    parts.append(make_bevel_box('Seat_Core', (3.24, 2.52, 1.18), (0, 0.38, 1.81), stone_mat, 0.045, 3))
    parts.append(make_bevel_box('Seat_TopCushion', (3.42, 2.68, 0.18), (0, 0.36, 2.46), stone_mat, 0.05, 3))
    # Front carved apron trim + recessed 壶门 border frame on seat front (-Y)
    parts.append(make_bevel_box('Seat_FrontFrameL', (0.28, 0.14, 0.92), (-1.28, -0.88, 1.80), stone_mat, 0.025, 2))
    parts.append(make_bevel_box('Seat_FrontFrameR', (0.28, 0.14, 0.92), ( 1.28, -0.88, 1.80), stone_mat, 0.025, 2))
    parts.append(make_bevel_box('Seat_FrontValance', (2.96, 0.16, 0.22), (0, -0.90, 2.28), inlay_mat, 0.03, 2))
    parts.append(make_bevel_box('Seat_FrontPlinthBar', (2.96, 0.16, 0.18), (0, -0.90, 1.32), stone_mat, 0.025, 2))
    # Center front cloud relief medallion
    parts.append(make_cloud_relief_scroll('Seat_CenterCloud', (0.0, -0.92, 1.82), 1.05, inlay_mat))

    # ---- 3. Monumental Carved Armrests + Dragon/Cloud Volute Heads (X = ±1.76m) ----
    for side in (-1, 1):
        ax = side * 1.78
        # Heavy bevelled side balustrade wall
        parts.append(make_bevel_box(f'ArmWall_{side}', (0.58, 2.78, 2.24), (ax, 0.34, 2.34), stone_mat, 0.045, 3))
        # Recessed geometric fretwork framing ribs on outer flank
        out_x = ax + side * 0.29
        for fz in (1.58, 2.34, 3.10):
            parts.append(make_bevel_box(f'ArmFretH_{side}_{fz}', (0.08, 2.35, 0.12), (out_x, 0.34, fz), stone_mat, 0.015, 2))
        for fy in (-0.75, 0.34, 1.42):
            parts.append(make_bevel_box(f'ArmFretV_{side}_{fy}', (0.08, 0.14, 1.65), (out_x, fy, 2.34), stone_mat, 0.015, 2))
        # Wide moulded armrest cap rail
        parts.append(make_bevel_box(f'ArmCap_{side}', (0.78, 3.04, 0.26), (ax, 0.30, 3.56), stone_mat, 0.055, 3))
        parts.append(make_bevel_box(f'ArmInlay_{side}', (0.46, 2.65, 0.06), (ax, 0.32, 3.70), inlay_mat, 0.015, 2))
        # Sculpted coiled archaic beast-cloud head at armrest front (-Y)
        parts.append(make_scroll_armrest_head(f'ArmHead_{side}', side, (ax, -1.16, 3.48), stone_mat))
        # Accent bronze/jade ear studs on scroll sides
        parts.append(make_bevel_cyl(f'ArmStud_{side}', 0.11, 0.78, (ax, -1.18, 3.38), inlay_mat, 16, 0.02, (0, math.pi * 0.5, 0)))

    # ---- 4. Towering Carved Stele Backrest Screen (Y = +1.76m, Z = 1.2 .. 9.45m) ----
    by = 1.76
    # Main sunken stone screen slab
    parts.append(make_bevel_box('Stele_MainSlab', (4.30, 0.58, 6.75), (0, by, 4.55), stone_mat, 0.045, 3))
    # Upper stepped attic slab
    parts.append(make_bevel_box('Stele_UpperAttic', (3.30, 0.54, 1.38), (0, by, 8.32), stone_mat, 0.045, 3))

    # Flanking monumental carved stone stiles with vertical flutes & lotus finials
    for side in (-1, 1):
        px = side * 2.22
        parts.append(make_bevel_box(f'Stele_Pillar_{side}', (0.56, 0.88, 7.65), (px, by - 0.04, 5.02), stone_mat, 0.05, 3))
        # Carved vertical collar rings along pillars
        for rz in (2.2, 4.2, 6.2, 7.75):
            parts.append(make_bevel_box(f'Stele_PRing_{side}_{rz}', (0.68, 1.00, 0.18), (px, by - 0.04, rz), inlay_mat, 0.025, 2))
        # Pillar cap finial lotus bud
        parts.append(make_bevel_box(f'Stele_PCap_{side}', (0.76, 1.06, 0.24), (px, by - 0.04, 8.95), stone_mat, 0.04, 2))
        parts.append(make_bevel_cyl(f'Stele_PFinial_{side}', 0.18, 0.42, (px, by - 0.04, 9.26), inlay_mat, 16, 0.03))
        # Carved corner spandrel cloud brackets (雀替) tucking under cornice
        parts.append(make_cloud_relief_scroll(f'Stele_Queti_{side}', (side * 1.56, by - 0.34, 7.32), 1.15, stone_mat))

    # Moulded horizontal cornice beams & brackets
    parts.append(make_bevel_box('Stele_LowerCornice', (5.05, 1.02, 0.30), (0, by - 0.06, 7.78), stone_mat, 0.045, 3))
    # Row of 9 sculpted bracket blocks (斗拱) beneath upper cornice
    for i in range(-4, 5):
        bx = i * 0.48
        parts.append(make_bevel_box(f'Stele_Bracket_{i}', (0.22, 0.62, 0.24), (bx, by - 0.28, 7.52), stone_mat, 0.02, 2))

    # Curved Tang ceremonial stone gable crown with upturned wing eaves (翼角)
    parts.append(make_curved_gable_roof('Stele_GableRoof', 4.65, 1.38, 0.72, 0.34, (0, by - 0.04, 8.76), stone_mat))
    # Central sculpted Moon-Pearl crest finial (摩尼月珠) at Z ~ 9.5m
    parts.append(make_bevel_cyl('Stele_FinialBase', 0.36, 0.22, (0, by - 0.04, 9.52), stone_mat, 20, 0.03))
    fin_orb = bpy.data.meshes.new('Stele_FinialPearl')
    bm_p = bmesh.new()
    bmesh.ops.create_uvsphere(bm_p, u_segments=20, v_segments=14, radius=0.26)
    bm_p.to_mesh(fin_orb)
    bm_p.free()
    o_orb = bpy.data.objects.new('Stele_FinialPearl', fin_orb)
    o_orb.location = (0, by - 0.04, 9.84)
    bpy.context.collection.objects.link(o_orb)
    o_orb.data.materials.append(inlay_mat)
    parts.append(o_orb)

    # ---- 5. Grand Carved Lunar Calendar Wheel Relief (太阴月轮, Z = 5.75m, Y = 1.44m) ----
    wy = by - 0.32
    wz = 5.75
    # Deeply recessed circular stone bezel frame
    parts.append(make_torus_ring('Wheel_StoneOuter', 1.94, 0.14, (0, wy, wz), stone_mat, 56, 14, (math.pi * 0.5, 0, 0)))
    parts.append(make_torus_ring('Wheel_InlayOuter', 1.82, 0.065, (0, wy - 0.04, wz), inlay_mat, 56, 12, (math.pi * 0.5, 0, 0)))
    parts.append(make_torus_ring('Wheel_InlayMid',   1.36, 0.048, (0, wy - 0.03, wz), inlay_mat, 48, 10, (math.pi * 0.5, 0, 0)))
    parts.append(make_torus_ring('Wheel_StoneInner', 1.12, 0.06,  (0, wy - 0.01, wz), stone_mat, 40, 10, (math.pi * 0.5, 0, 0)))

    # 12 Sculpted Radial Moon-Phase Medallions + 24 Carved Radial Flutes
    for i in range(12):
        ang = (i / 12.0) * math.tau
        mx = math.cos(ang) * 1.59
        mz = wz + math.sin(ang) * 1.59
        # Carved bezel boss
        parts.append(make_bevel_cyl(f'PhaseBoss_{i}', 0.145, 0.12, (mx, wy - 0.03, mz), stone_mat, 16, 0.02, (math.pi * 0.5, 0, 0)))
        parts.append(make_bevel_cyl(f'PhaseInlay_{i}', 0.095, 0.14, (mx, wy - 0.05, mz), inlay_mat, 14, 0.018, (math.pi * 0.5, 0, 0)))

    for i in range(24):
        ang = (i / 24.0) * math.tau
        rx = math.cos(ang) * 1.59
        rz = wz + math.sin(ang) * 1.59
        parts.append(make_bevel_box(
            f'WheelSpoke_{i}', (0.048, 0.09, 0.42), (rx, wy - 0.01, rz),
            inlay_mat if i % 2 == 0 else stone_mat, 0.01, 1, (0, ang - math.pi * 0.5, 0),
        ))

    # Flanking carved rolling cloud-sea relief scrolls around the lunar wheel corners
    cloud_spots = [
        (-1.42, wy - 0.02, 7.12, 1.0), (1.42, wy - 0.02, 7.12, 1.0),
        (-1.55, wy - 0.02, 4.18, 1.05), (1.55, wy - 0.02, 4.18, 1.05),
        (-0.82, wy - 0.02, 3.68, 0.90), (0.82, wy - 0.02, 3.68, 0.90),
    ]
    for idx, (cx, cy, cz, sc) in enumerate(cloud_spots):
        parts.append(make_cloud_relief_scroll(f'Stele_Cloud_{idx}', (cx, cy, cz), sc, stone_mat))

    # ---- 6. Bake High-Poly -> Low-Poly Game Mesh ----
    print(f'[throne] Applying modifiers to {len(parts)} sculptural components...')
    baked_parts = []
    for p in parts:
        bpy.ops.object.select_all(action='DESELECT')
        p.select_set(True)
        bpy.context.view_layer.objects.active = p
        for mod in list(p.modifiers):
            bpy.ops.object.modifier_apply(modifier=mod.name)
        baked_parts.append(p)

    mesh_obj = join_objects(baked_parts, 'MoonThrone')
    set_smooth_weighted(mesh_obj, angle_deg=40.0)
    mesh_obj.data.calc_loop_triangles()
    print(f'[throne] Sculpted mesh triangle count: {len(mesh_obj.data.loop_triangles):,}', flush=True)

    # Subtle weathered chisel micro-displacement so silhouette edges feel hand-hewn
    disp_tex = bpy.data.textures.new('ThroneChipTex', type='CLOUDS')
    disp_tex.noise_scale = 0.24
    disp_tex.noise_depth = 4
    disp_mod = mesh_obj.modifiers.new('ErosionDisp', 'DISPLACE')
    disp_mod.texture = disp_tex
    disp_mod.strength = 0.011
    disp_mod.mid_level = 0.5
    bpy.ops.object.select_all(action='DESELECT')
    mesh_obj.select_set(True)
    bpy.context.view_layer.objects.active = mesh_obj
    bpy.ops.object.modifier_apply(modifier=disp_mod.name)

    final_tris = decimate_to_target(mesh_obj, target_tris=28000)
    set_smooth_weighted(mesh_obj, angle_deg=42.0)
    print(f'[throne] Game mesh {final_tris:,} tris; unwrapping UVs...', flush=True)
    smart_uv_unwrap(mesh_obj, angle_limit_deg=60.0, island_margin=0.005)

    tex_dir = tempfile.mkdtemp(prefix='story_moon_throne_')
    # Self-bake multi-material procedural stone + silver-jade shaders directly onto 2K atlas
    # (zero cage cross-talk across thin lunar wheel spokes, brackets, and carved lotus petals!)
    bake_pbr_to_material(
        mesh_obj, None, 'MoonThroneMat', tex_dir,
        size=2048, ao_samples=16,
    )

    orient_and_ground_for_three([mesh_obj], ground_z=True, flip_front_minus_y_to_minus_z=True)

    out_glb = os.path.join(REPO_ROOT, 'public', 'assets', 'story', 'moon_throne.glb')
    export_glb([mesh_obj], out_glb)


if __name__ == '__main__':
    build_moon_throne()
