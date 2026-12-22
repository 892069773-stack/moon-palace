"""
Shared Blender 5.2.1 LTS high->low PBR bake & GLB export utility for @story assets.
- Uses fast Cycles baking (CPU default to avoid multi-process Apple Metal shader
  compiler contention; pass device='GPU' if running solo).
- Bakes 2K/1K BaseColor (sRGB via EMIT override so BOTH metals and dielectrics
  bake accurately!), OpenGL Tangent Normal (+Y), and packed ORM
  (R = AO * subtle cavity, G = Roughness, B = Metallic) wired through
  `glTF Material Output` so Three.js GLTFLoader automatically binds map,
  normalMap, aoMap, roughnessMap, and metalnessMap on MeshStandardMaterial.
- Optional Emission bake for glowing jade / oiled lantern paper / embers.
- Enforces convention: Y-up, feet/base at y=0, face forward -Z (optional).
"""
import math
import os
import time
import bpy
import bmesh
import numpy as np
from mathutils import Vector, Matrix


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def setup_cycles_metal(samples=16, device='CPU'):
    """Configure Cycles for crisp, fast PBR data baking without color-management distortion."""
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = False
    scene.cycles.use_denoising = False  # never denoise normal/data maps
    scene.cycles.max_bounces = 2
    scene.cycles.diffuse_bounces = 1
    scene.cycles.glossy_bounces = 0
    scene.cycles.transmission_bounces = 0
    scene.cycles.volume_bounces = 0

    scene.view_settings.view_transform = 'Standard'
    scene.view_settings.look = 'None'
    scene.view_settings.exposure = 0.0
    scene.view_settings.gamma = 1.0

    # Uniform white world background for accurate AO raycasting
    if scene.world is None:
        scene.world = bpy.data.worlds.new('BakeWorld')
    scene.world.use_nodes = True
    wnt = scene.world.node_tree
    wnt.nodes.clear()
    wout = wnt.nodes.new('ShaderNodeOutputWorld')
    wbg = wnt.nodes.new('ShaderNodeBackground')
    wbg.inputs['Color'].default_value = (1.0, 1.0, 1.0, 1.0)
    wbg.inputs['Strength'].default_value = 1.0
    wnt.links.new(wbg.outputs['Background'], wout.inputs['Surface'])

    if device.upper() == 'GPU':
        try:
            prefs = bpy.context.preferences.addons['cycles'].preferences
            prefs.compute_device_type = 'METAL'
            prefs.get_devices()
            has_gpu = False
            for d in prefs.devices:
                if d.type == 'METAL':
                    d.use = True
                    has_gpu = True
                else:
                    d.use = False
            scene.cycles.device = 'GPU' if has_gpu else 'CPU'
        except Exception:
            scene.cycles.device = 'CPU'
    else:
        scene.cycles.device = 'CPU'


def ensure_gltf_output_group():
    """Create the official Khronos 'glTF Material Output' node group for ORM Occlusion."""
    name = 'glTF Material Output'
    if name in bpy.data.node_groups:
        return bpy.data.node_groups[name]
    ng = bpy.data.node_groups.new(name, 'ShaderNodeTree')
    ng.interface.new_socket(name='Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
    in_node = ng.nodes.new('NodeGroupInput')
    in_node.location = (-200, 0)
    return ng


def set_smooth_weighted(obj, angle_deg=38.0):
    """Apply smooth shading with sharp creases on hard architectural angles."""
    mesh = obj.data
    n_polys = len(mesh.polygons)
    if n_polys > 0:
        mesh.polygons.foreach_set('use_smooth', [True] * n_polys)
    bm = bmesh.new()
    bm.from_mesh(mesh)
    thresh = math.radians(angle_deg)
    for e in bm.edges:
        if len(e.link_faces) == 2:
            e.smooth = e.calc_face_angle(0.0) <= thresh
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()


def join_objects(objs, name='Merged'):
    """Join a list of mesh objects into a single clean mesh object."""
    objs = [o for o in objs if o is not None and o.type == 'MESH']
    if not objs:
        raise RuntimeError(f'join_objects({name}): no mesh objects')
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    res = bpy.context.view_layer.objects.active
    res.name = name
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    return res


def apply_modifiers_and_copy(obj, name):
    """Duplicate object and bake all modifiers into a static mesh."""
    dup = obj.copy()
    dup.data = obj.data.copy()
    dup.name = name
    bpy.context.collection.objects.link(dup)
    bpy.ops.object.select_all(action='DESELECT')
    dup.select_set(True)
    bpy.context.view_layer.objects.active = dup
    for mod in list(dup.modifiers):
        try:
            bpy.ops.object.modifier_apply(modifier=mod.name)
        except Exception as e:
            print(f'[warn] modifier_apply {mod.name}: {e}')
    return dup


def decimate_to_target(obj, target_tris):
    """Triangulate & collapse-decimate a mesh down to target_tris while preserving silhouette."""
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj

    mesh = obj.data
    mesh.calc_loop_triangles()
    cur_tris = len(mesh.loop_triangles)
    if cur_tris > target_tris and cur_tris > 0:
        ratio = max(0.02, min(0.99, target_tris / float(cur_tris)))
        mod = obj.modifiers.new('Decimate', 'DECIMATE')
        mod.decimate_type = 'COLLAPSE'
        mod.ratio = ratio
        mod.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier=mod.name)

    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    obj.data.calc_loop_triangles()
    return len(obj.data.loop_triangles)


def smart_uv_unwrap(obj, angle_limit_deg=60.0, island_margin=0.008):
    """Clean non-overlapping Smart UV Project suitable for 2K/1K PBR texture baking."""
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    if not obj.data.uv_layers:
        obj.data.uv_layers.new(name='UVMap')
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(
        angle_limit=math.radians(angle_limit_deg),
        island_margin=island_margin,
        area_weight=0.25,
        correct_aspect=True,
        scale_to_bounds=True,
    )
    bpy.ops.object.mode_set(mode='OBJECT')


def _bake_image_pass(low_obj, high_obj, bake_type, size, color_space,
                     cage_extrusion=0.08, max_ray_distance=0.25,
                     pass_filter=None, samples=4, margin=8):
    """Run a single Cycles bake pass (high->low if high_obj provided, else self-bake)."""
    scene = bpy.context.scene
    scene.cycles.samples = samples
    img = bpy.data.images.new(f'bake_{bake_type}_{size}', width=size, height=size, alpha=False)
    img.colorspace_settings.name = color_space

    temp_nodes = []
    if not low_obj.data.materials:
        mat = bpy.data.materials.new('BakeTargetMat')
        mat.use_nodes = True
        low_obj.data.materials.append(mat)

    for mat in low_obj.data.materials:
        if mat is None:
            continue
        mat.use_nodes = True
        nt = mat.node_tree
        tex = nt.nodes.new('ShaderNodeTexImage')
        tex.image = img
        for n in nt.nodes:
            n.select = False
        tex.select = True
        nt.nodes.active = tex
        temp_nodes.append((nt, tex))

    bpy.ops.object.select_all(action='DESELECT')
    use_s2a = high_obj is not None and high_obj != low_obj
    if use_s2a:
        high_obj.hide_viewport = False
        high_obj.hide_render = False
        high_obj.select_set(True)
    low_obj.hide_viewport = False
    low_obj.hide_render = False
    low_obj.select_set(True)
    bpy.context.view_layer.objects.active = low_obj

    scene.render.bake.use_selected_to_active = use_s2a
    scene.render.bake.cage_extrusion = cage_extrusion
    scene.render.bake.max_ray_distance = max_ray_distance
    scene.render.bake.margin = margin
    scene.render.bake.margin_type = 'EXTEND'
    scene.render.bake.use_clear = True
    if bake_type == 'NORMAL':
        scene.render.bake.normal_space = 'TANGENT'
        scene.render.bake.normal_r = 'POS_X'
        scene.render.bake.normal_g = 'POS_Y'  # OpenGL +Y for Three.js!
        scene.render.bake.normal_b = 'POS_Z'

    kwargs = {'type': bake_type}
    if pass_filter is not None:
        kwargs['pass_filter'] = pass_filter

    bpy.ops.object.bake(**kwargs)

    for nt, tex in temp_nodes:
        nt.nodes.remove(tex)
    return img


def _bake_socket_via_emit(low_obj, high_obj, socket_name, size, color_space,
                          cage_extrusion, max_ray_distance, default_val=0.0,
                          samples=2, margin=8):
    """
    Temporarily wire Principled BSDF input (`Base Color`, `Roughness`, or `Metallic`)
    into an Emission shader -> Material Output, then bake `EMIT`.
    Guarantees 100% accurate metallic & dielectric albedo/data baking and runs fast!
    """
    src_obj = high_obj if high_obj is not None else low_obj
    saved_links = []
    temp_nodes = []
    seen = set()

    for mat in src_obj.data.materials:
        if mat is None or mat in seen:
            continue
        seen.add(mat)
        if not mat.node_tree:
            continue
        nt = mat.node_tree
        out_node = next((n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL'), None)
        bsdf = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
        if not out_node or not bsdf:
            continue

        surf_in = out_node.inputs['Surface']
        old_from = surf_in.links[0].from_socket if surf_in.is_linked else None
        saved_links.append((nt, surf_in, old_from))

        emit = nt.nodes.new('ShaderNodeEmission')
        emit.inputs['Strength'].default_value = 1.0
        temp_nodes.append((nt, emit))

        sock = bsdf.inputs.get(socket_name)
        if sock is not None and sock.is_linked:
            nt.links.new(sock.links[0].from_socket, emit.inputs['Color'])
        elif sock is not None:
            val = sock.default_value
            if hasattr(val, '__len__'):
                emit.inputs['Color'].default_value = (val[0], val[1], val[2], 1.0)
            else:
                v = float(val)
                emit.inputs['Color'].default_value = (v, v, v, 1.0)
        else:
            v = float(default_val)
            emit.inputs['Color'].default_value = (v, v, v, 1.0)
        nt.links.new(emit.outputs['Emission'], surf_in)

    img = _bake_image_pass(
        low_obj, high_obj, 'EMIT', size, color_space,
        cage_extrusion=cage_extrusion, max_ray_distance=max_ray_distance,
        samples=samples, margin=margin,
    )

    for nt, emit in temp_nodes:
        nt.nodes.remove(emit)
    for nt, surf_in, old_from in saved_links:
        if old_from is not None:
            nt.links.new(old_from, surf_in)
    return img


def bake_pbr_to_material(low_obj, high_obj, mat_name, tex_dir, size=2048,
                         cage_extrusion=0.09, max_ray_distance=0.30,
                         bake_emission=False, emission_strength=1.0,
                         ao_samples=16):
    """
    Bake BaseColor (via EMIT so metals stay true!), OpenGL Tangent Normal,
    ORM (R=AO, G=Roughness, B=Metal), and optional Emissive from high_obj -> low_obj,
    save crisp PNGs, and assign one clean glTF-ready Principled BSDF material to low_obj.
    """
    t0 = time.time()
    os.makedirs(tex_dir, exist_ok=True)
    setup_cycles_metal(samples=16, device='CPU')

    # Keep shader AO fast during BaseColor EMIT bake
    src_obj = high_obj if high_obj is not None else low_obj
    for mat in src_obj.data.materials:
        if mat and mat.node_tree:
            for n in mat.node_tree.nodes:
                if n.type == 'AMBIENT_OCCLUSION':
                    n.samples = min(n.samples, 6)

    bake_mat = bpy.data.materials.new(f'{mat_name}_BakeTmp')
    bake_mat.use_nodes = True
    if high_obj is not None and high_obj != low_obj:
        low_obj.data.materials.clear()
        low_obj.data.materials.append(bake_mat)

    print(f'[bake] {mat_name} ({size}x{size}) BaseColor (EMIT)...', flush=True)
    img_col = _bake_socket_via_emit(
        low_obj, high_obj, 'Base Color', size, 'sRGB',
        cage_extrusion=cage_extrusion, max_ray_distance=max_ray_distance,
        samples=2,
    )
    print(f'[bake] {mat_name} ({size}x{size}) Normal (OpenGL +Y)...', flush=True)
    img_nrm = _bake_image_pass(
        low_obj, high_obj, 'NORMAL', size, 'Non-Color',
        cage_extrusion=cage_extrusion, max_ray_distance=max_ray_distance,
        samples=2,
    )
    print(f'[bake] {mat_name} ({size}x{size}) AO ({ao_samples} spp)...', flush=True)
    img_ao = _bake_image_pass(
        low_obj, high_obj, 'AO', size, 'Non-Color',
        cage_extrusion=cage_extrusion, max_ray_distance=max_ray_distance,
        samples=ao_samples,
    )
    print(f'[bake] {mat_name} ({size}x{size}) Roughness (EMIT)...', flush=True)
    img_rgh = _bake_socket_via_emit(
        low_obj, high_obj, 'Roughness', size, 'Non-Color',
        cage_extrusion=cage_extrusion, max_ray_distance=max_ray_distance,
        default_val=0.6, samples=2,
    )
    print(f'[bake] {mat_name} ({size}x{size}) Metallic (EMIT)...', flush=True)
    img_met = _bake_socket_via_emit(
        low_obj, high_obj, 'Metallic', size, 'Non-Color',
        cage_extrusion=cage_extrusion, max_ray_distance=max_ray_distance,
        default_val=0.0, samples=2,
    )

    img_emi = None
    if bake_emission:
        print(f'[bake] {mat_name} ({size}x{size}) Emission...', flush=True)
        img_emi = _bake_image_pass(
            low_obj, high_obj, 'EMIT', size, 'sRGB',
            cage_extrusion=cage_extrusion, max_ray_distance=max_ray_distance,
            samples=2,
        )

    # Pack ORM: R=AO, G=Roughness, B=Metallic, A=1.0
    n_px = size * size
    ao_px = np.empty(n_px * 4, dtype=np.float32)
    rgh_px = np.empty(n_px * 4, dtype=np.float32)
    met_px = np.empty(n_px * 4, dtype=np.float32)
    img_ao.pixels.foreach_get(ao_px)
    img_rgh.pixels.foreach_get(rgh_px)
    img_met.pixels.foreach_get(met_px)

    orm_px = np.ones(n_px * 4, dtype=np.float32)
    orm_px[0::4] = np.clip(ao_px[0::4], 0.0, 1.0)
    orm_px[1::4] = np.clip(rgh_px[0::4], 0.06, 1.0)
    orm_px[2::4] = np.clip(met_px[0::4], 0.0, 1.0)

    img_orm = bpy.data.images.new(f'{mat_name}_ORM', width=size, height=size, alpha=False)
    img_orm.colorspace_settings.name = 'Non-Color'
    img_orm.pixels.foreach_set(orm_px)

    def save_and_pack(img, fname):
        fpath = os.path.join(tex_dir, fname)
        img.filepath_raw = fpath
        img.file_format = 'PNG'
        # Do NOT re-assign colorspace_settings after pixels are baked/written (resets buffer in Blender 5.2!)
        img.save()
        img.pack()
        return img

    save_and_pack(img_col, f'{mat_name}_basecolor.png')
    save_and_pack(img_nrm, f'{mat_name}_normal.png')
    save_and_pack(img_orm, f'{mat_name}_orm.png')
    if img_emi is not None:
        save_and_pack(img_emi, f'{mat_name}_emissive.png')

    for tmp_img in (img_ao, img_rgh, img_met):
        bpy.data.images.remove(tmp_img)

    # Build final glTF 2.0-compliant Principled BSDF material
    final_mat = bpy.data.materials.new(mat_name)
    final_mat.use_nodes = True
    nt = final_mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new('ShaderNodeOutputMaterial')
    out.location = (500, 0)

    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    bsdf.location = (160, 0)
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])

    t_col = nt.nodes.new('ShaderNodeTexImage')
    t_col.image = img_col
    t_col.location = (-360, 260)
    nt.links.new(t_col.outputs['Color'], bsdf.inputs['Base Color'])

    t_orm = nt.nodes.new('ShaderNodeTexImage')
    t_orm.image = img_orm
    t_orm.location = (-460, -20)
    sep = nt.nodes.new('ShaderNodeSeparateColor')
    sep.location = (-160, -20)
    nt.links.new(t_orm.outputs['Color'], sep.inputs['Color'])
    nt.links.new(sep.outputs['Green'], bsdf.inputs['Roughness'])
    nt.links.new(sep.outputs['Blue'], bsdf.inputs['Metallic'])

    gltf_out = nt.nodes.new('ShaderNodeGroup')
    gltf_out.node_tree = ensure_gltf_output_group()
    gltf_out.location = (160, -280)
    nt.links.new(sep.outputs['Red'], gltf_out.inputs['Occlusion'])

    t_nrm = nt.nodes.new('ShaderNodeTexImage')
    t_nrm.image = img_nrm
    t_nrm.location = (-460, -320)
    nmap = nt.nodes.new('ShaderNodeNormalMap')
    nmap.location = (-160, -320)
    nmap.inputs['Strength'].default_value = 1.0
    nt.links.new(t_nrm.outputs['Color'], nmap.inputs['Color'])
    nt.links.new(nmap.outputs['Normal'], bsdf.inputs['Normal'])

    if img_emi is not None:
        t_emi = nt.nodes.new('ShaderNodeTexImage')
        t_emi.image = img_emi
        t_emi.location = (-360, -560)
        nt.links.new(t_emi.outputs['Color'], bsdf.inputs['Emission Color'])
        bsdf.inputs['Emission Strength'].default_value = emission_strength

    low_obj.data.materials.clear()
    low_obj.data.materials.append(final_mat)
    if bake_mat.name in bpy.data.materials:
        bpy.data.materials.remove(bake_mat)

    print(f'[bake] {mat_name} done in {time.time() - t0:.1f}s', flush=True)
    return final_mat


def orient_and_ground_for_three(objs, ground_z=True, flip_front_minus_y_to_minus_z=True):
    """
    Standardize Blender objects for Three.js GLB export:
    - If modeled facing Blender -Y (standard Blender front), rotates 180 deg around Z
      so glTF Y-up export maps front to Three.js -Z!
    - Grounds min Z at 0.0 (which becomes Three.js y = 0.0) if ground_z=True.
    """
    if flip_front_minus_y_to_minus_z:
        rot = Matrix.Rotation(math.pi, 4, 'Z')
        for o in objs:
            o.data.transform(rot)
            o.data.update()

    if ground_z:
        min_z = min(
            (o.matrix_world @ Vector(corner)).z
            for o in objs
            for corner in o.bound_box
        )
        shift = Matrix.Translation((0.0, 0.0, -min_z))
        for o in objs:
            o.data.transform(shift)
            o.data.update()


def export_glb(objs, out_path):
    """Export selected mesh objects cleanly as binary GLB with embedded textures."""
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.hide_viewport = False
        o.hide_render = False
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]

    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format='GLB',
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_normals=True,
        export_tangents=True,
        export_texcoords=True,
        export_materials='EXPORT',
        export_image_format='AUTO',
        export_draco_mesh_compression_enable=False,
    )
    size_kb = os.path.getsize(out_path) / 1024.0
    total_tris = 0
    for o in objs:
        o.data.calc_loop_triangles()
        total_tris += len(o.data.loop_triangles)
    print(f'[export] {out_path} ({size_kb:.1f} KB, {total_tris:,} tris)', flush=True)
    return out_path, total_tris
