"""Shared Blender 5.2 Metal-GPU Cycles high->low PBR baker & glTF 2.0 GLB exporter for env assets."""
import os
import math
import bpy
import numpy as np


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 16
    scene.cycles.use_denoising = False
    scene.cycles.max_bounces = 2
    scene.cycles.diffuse_bounces = 1
    scene.cycles.glossy_bounces = 0
    scene.cycles.transmission_bounces = 0
    scene.cycles.volume_bounces = 0
    scene.cycles.transparent_max_bounces = 2
    scene.cycles.use_adaptive_sampling = False

    # Enable Apple Metal GPU cleanly if available
    try:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        prefs.compute_device_type = 'METAL'
        prefs.get_devices()
        gpu_found = False
        for d in prefs.devices:
            if d.type == 'METAL':
                d.use = True
                gpu_found = True
            else:
                d.use = False
        scene.cycles.device = 'GPU' if gpu_found else 'CPU'
    except Exception:
        scene.cycles.device = 'CPU'

    # Clean world for AO bake
    world = bpy.data.worlds.new("BakeWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (1.0, 1.0, 1.0, 1.0)
        bg.inputs[1].default_value = 1.0
    return scene


def make_volcanic_basalt_material(name="HighBasalt", base_dark=(0.015, 0.019, 0.028),
                                  base_mid=(0.036, 0.044, 0.058), base_edge=(0.072, 0.086, 0.112),
                                  rough_lo=0.46, rough_hi=0.92, metallic=0.06,
                                  bump_strength=0.42, vertical_stria=True):
    """Rich multi-scale procedural Cycles basalt shader for high-poly -> low-poly baking."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tex_coord = nt.nodes.new("ShaderNodeTexCoord")
    geom = nt.nodes.new("ShaderNodeNewGeometry")

    # 1) Macro fractured noise
    n_macro = nt.nodes.new("ShaderNodeTexNoise")
    n_macro.inputs["Scale"].default_value = 3.2
    n_macro.inputs["Detail"].default_value = 8.0
    n_macro.inputs["Roughness"].default_value = 0.65
    nt.links.new(tex_coord.outputs["Object"], n_macro.inputs["Vector"])

    # 2) Crisp Voronoi rock fractures & pitted volcanic crevices
    vor = nt.nodes.new("ShaderNodeTexVoronoi")
    vor.feature = 'DISTANCE_TO_EDGE'
    vor.inputs["Scale"].default_value = 6.5
    nt.links.new(tex_coord.outputs["Object"], vor.inputs["Vector"])

    # 3) Fine micro-grain stone pitting + optional vertical basalt cooling striations
    mapping_stria = nt.nodes.new("ShaderNodeMapping")
    mapping_stria.inputs["Scale"].default_value = (5.5, 5.5, 0.75) if vertical_stria else (4.5, 4.5, 4.5)
    nt.links.new(tex_coord.outputs["Object"], mapping_stria.inputs["Vector"])

    n_stria = nt.nodes.new("ShaderNodeTexNoise")
    n_stria.inputs["Scale"].default_value = 4.2
    n_stria.inputs["Detail"].default_value = 10.0
    n_stria.inputs["Roughness"].default_value = 0.72
    nt.links.new(mapping_stria.outputs["Vector"], n_stria.inputs["Vector"])

    # 4) Geometry Pointiness for crisp weathered edge lightening (lunar mineral highlight on sharp bevels!)
    ramp_pt = nt.nodes.new("ShaderNodeValToRGB")
    ramp_pt.color_ramp.elements[0].position = 0.47
    ramp_pt.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
    ramp_pt.color_ramp.elements[1].position = 0.56
    ramp_pt.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
    nt.links.new(geom.outputs["Pointiness"], ramp_pt.inputs["Fac"])

    # Crack darken mask from Voronoi edge distance
    ramp_crack = nt.nodes.new("ShaderNodeValToRGB")
    ramp_crack.color_ramp.elements[0].position = 0.0
    ramp_crack.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
    ramp_crack.color_ramp.elements[1].position = 0.11
    ramp_crack.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
    nt.links.new(vor.outputs["Distance"], ramp_crack.inputs["Fac"])

    # Blend macro + stria -> rock tone
    mix_f = nt.nodes.new("ShaderNodeMix")
    mix_f.data_type = 'FLOAT'
    mix_f.inputs["Factor"].default_value = 0.45
    nt.links.new(n_macro.outputs["Fac"], mix_f.inputs["A"])
    nt.links.new(n_stria.outputs["Fac"], mix_f.inputs["B"])

    # Base color ramp: crevice -> dark basalt -> mid weathered basalt
    ramp_col = nt.nodes.new("ShaderNodeValToRGB")
    e0 = ramp_col.color_ramp.elements[0]
    e0.position = 0.22
    e0.color = (*base_dark, 1.0)
    e1 = ramp_col.color_ramp.elements[1]
    e1.position = 0.78
    e1.color = (*base_mid, 1.0)
    nt.links.new(mix_f.outputs["Result"], ramp_col.inputs["Fac"])

    # Lift sharp bevel edges subtly with cold weathered stone highlight
    mix_edge = nt.nodes.new("ShaderNodeMix")
    mix_edge.data_type = 'RGBA'
    nt.links.new(ramp_pt.outputs["Color"], mix_edge.inputs["Factor"])
    nt.links.new(ramp_col.outputs["Color"], mix_edge.inputs["A"])
    mix_edge.inputs["B"].default_value = (*base_edge, 1.0)

    # Darken recessed fracture cracks
    mix_crack = nt.nodes.new("ShaderNodeMix")
    mix_crack.data_type = 'RGBA'
    mix_crack.blend_type = 'MULTIPLY'
    mix_crack.inputs["Factor"].default_value = 0.65
    nt.links.new(mix_edge.outputs["Result"], mix_crack.inputs["A"])
    nt.links.new(ramp_crack.outputs["Color"], mix_crack.inputs["B"])
    nt.links.new(mix_crack.outputs["Result"], bsdf.inputs["Base Color"])

    # Roughness: wet mineral polish on fractured facets, matte dusty crevices
    map_r = nt.nodes.new("ShaderNodeMapRange")
    map_r.inputs["From Min"].default_value = 0.25
    map_r.inputs["From Max"].default_value = 0.78
    map_r.inputs["To Min"].default_value = rough_hi
    map_r.inputs["To Max"].default_value = rough_lo
    nt.links.new(mix_f.outputs["Result"], map_r.inputs["Value"])
    nt.links.new(map_r.outputs["Result"], bsdf.inputs["Roughness"])

    bsdf.inputs["Metallic"].default_value = metallic

    # Multi-scale high-frequency surface bump (captured right into the baked normal map!)
    mix_bump = nt.nodes.new("ShaderNodeMix")
    mix_bump.data_type = 'FLOAT'
    mix_bump.inputs["Factor"].default_value = 0.38
    nt.links.new(mix_f.outputs["Result"], mix_bump.inputs["A"])
    nt.links.new(ramp_crack.outputs["Color"], mix_bump.inputs["B"])

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = bump_strength
    bump.inputs["Distance"].default_value = 0.04
    nt.links.new(mix_bump.outputs["Result"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    return mat


def smart_unwrap(obj, margin=0.015):
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66.0), island_margin=margin)
    bpy.ops.object.mode_set(mode='OBJECT')


def ensure_gltf_output_group():
    """Creates standard 'glTF Material Output' group so Blender's glTF exporter packs R=AO into ORM."""
    name = "glTF Material Output"
    if name in bpy.data.node_groups:
        return bpy.data.node_groups[name]
    ng = bpy.data.node_groups.new(name, 'ShaderNodeTree')
    ng.interface.new_socket(name="Occlusion", in_out='INPUT', socket_type='NodeSocketFloat')
    return ng


def bake_high_to_low(high_obj, low_obj, tex_size=2048, cage_extrusion=0.12, max_ray_dist=0.35,
                     metallic_const=0.05, out_dir="/tmp/bake", prefix="asset"):
    """Bakes Tangent Normal (+Y OpenGL), BaseColor, Roughness, and AO from high_obj -> low_obj,
    packs R=AO / G=Roughness / B=Metallic into ORM, and wires a clean glTF-ready PBR material."""
    os.makedirs(out_dir, exist_ok=True)
    scene = bpy.context.scene

    # Temporary bake material on low_obj
    bake_mat = bpy.data.materials.new(f"{prefix}_BakeTemp")
    bake_mat.use_nodes = True
    nt = bake_mat.node_tree
    img_node = nt.nodes.new("ShaderNodeTexImage")
    nt.nodes.active = img_node

    low_obj.data.materials.clear()
    low_obj.data.materials.append(bake_mat)

    def _run_bake(bake_type, img_name, colorspace='Non-Color', extra_fn=None):
        img = bpy.data.images.new(img_name, width=tex_size, height=tex_size, alpha=False, float_buffer=False)
        img.colorspace_settings.name = colorspace
        img_node.image = img
        nt.nodes.active = img_node

        bpy.ops.object.select_all(action='DESELECT')
        high_obj.select_set(True)
        low_obj.select_set(True)
        bpy.context.view_layer.objects.active = low_obj

        scene.render.bake.use_selected_to_active = True
        scene.render.bake.cage_extrusion = cage_extrusion
        scene.render.bake.max_ray_distance = max_ray_dist
        scene.render.bake.margin = max(8, tex_size // 128)
        scene.render.bake.margin_type = 'EXTEND'
        if extra_fn:
            extra_fn(scene.render.bake)
        bpy.ops.object.bake(type=bake_type)
        return img

    # 1) Normal (OpenGL +Y) — surface data bake needs only 6 spp!
    def cfg_norm(b):
        b.normal_space = 'TANGENT'
        b.normal_r = 'POS_X'
        b.normal_g = 'POS_Y'
        b.normal_b = 'POS_Z'
    scene.cycles.samples = 6
    img_norm = _run_bake('NORMAL', f"{prefix}_normal", 'Non-Color', cfg_norm)
    norm_path = os.path.join(out_dir, f"{prefix}_normal.png")
    img_norm.filepath_raw = norm_path
    img_norm.file_format = 'PNG'
    img_norm.save()

    # 2) Diffuse Color (unlit albedo — 4 spp is exact!)
    def cfg_diff(b):
        b.use_pass_direct = False
        b.use_pass_indirect = False
        b.use_pass_color = True
    scene.cycles.samples = 4
    img_col = _run_bake('DIFFUSE', f"{prefix}_albedo", 'sRGB', cfg_diff)
    col_path = os.path.join(out_dir, f"{prefix}_albedo.png")
    img_col.filepath_raw = col_path
    img_col.file_format = 'PNG'
    img_col.save()

    # 3) Roughness (4 spp exact!)
    scene.cycles.samples = 4
    img_rough = _run_bake('ROUGHNESS', f"{prefix}_rough", 'Non-Color')

    # 4) Ambient Occlusion (16 spp for crisp crevices!)
    scene.cycles.samples = 16
    img_ao = _run_bake('AO', f"{prefix}_ao", 'Non-Color')

    # Pack ORM (R=AO, G=Roughness, B=Metallic) using NumPy
    ao_px = np.array(img_ao.pixels[:], dtype=np.float32).reshape((tex_size, tex_size, 4))
    rg_px = np.array(img_rough.pixels[:], dtype=np.float32).reshape((tex_size, tex_size, 4))

    orm = np.ones((tex_size, tex_size, 4), dtype=np.float32)
    orm[:, :, 0] = np.clip(ao_px[:, :, 0], 0.0, 1.0)
    orm[:, :, 1] = np.clip(rg_px[:, :, 0], 0.0, 1.0)
    orm[:, :, 2] = float(metallic_const)
    orm[:, :, 3] = 1.0

    img_orm = bpy.data.images.new(f"{prefix}_orm", width=tex_size, height=tex_size, alpha=False, float_buffer=False)
    img_orm.colorspace_settings.name = 'Non-Color'
    img_orm.pixels.foreach_set(orm.ravel())
    orm_path = os.path.join(out_dir, f"{prefix}_orm.png")
    img_orm.filepath_raw = orm_path
    img_orm.file_format = 'PNG'
    img_orm.save()

    # Build clean glTF 2.0 export PBR material on low_obj
    final_mat = bpy.data.materials.new(f"{prefix}_PBR")
    final_mat.use_nodes = True
    fnt = final_mat.node_tree
    fnt.nodes.clear()

    fout = fnt.nodes.new("ShaderNodeOutputMaterial")
    fbsdf = fnt.nodes.new("ShaderNodeBsdfPrincipled")
    fnt.links.new(fbsdf.outputs["BSDF"], fout.inputs["Surface"])

    # Reload saved PNGs so glTF packs clean compressed PNG buffers
    n_col = fnt.nodes.new("ShaderNodeTexImage")
    n_col.image = bpy.data.images.load(col_path)
    n_col.image.colorspace_settings.name = 'sRGB'
    fnt.links.new(n_col.outputs["Color"], fbsdf.inputs["Base Color"])

    n_orm = fnt.nodes.new("ShaderNodeTexImage")
    n_orm.image = bpy.data.images.load(orm_path)
    n_orm.image.colorspace_settings.name = 'Non-Color'
    sep = fnt.nodes.new("ShaderNodeSeparateColor")
    fnt.links.new(n_orm.outputs["Color"], sep.inputs["Color"])
    fnt.links.new(sep.outputs["Green"], fbsdf.inputs["Roughness"])
    fnt.links.new(sep.outputs["Blue"], fbsdf.inputs["Metallic"])

    gltf_out = fnt.nodes.new("ShaderNodeGroup")
    gltf_out.node_tree = ensure_gltf_output_group()
    fnt.links.new(sep.outputs["Red"], gltf_out.inputs["Occlusion"])

    n_nrm = fnt.nodes.new("ShaderNodeTexImage")
    n_nrm.image = bpy.data.images.load(norm_path)
    n_nrm.image.colorspace_settings.name = 'Non-Color'
    nmap = fnt.nodes.new("ShaderNodeNormalMap")
    nmap.inputs["Strength"].default_value = 1.0
    fnt.links.new(n_nrm.outputs["Color"], nmap.inputs["Color"])
    fnt.links.new(nmap.outputs["Normal"], fbsdf.inputs["Normal"])

    low_obj.data.materials.clear()
    low_obj.data.materials.append(final_mat)
    return final_mat


def export_glb(objs, out_glb_path):
    os.makedirs(os.path.dirname(out_glb_path), exist_ok=True)
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.export_scene.gltf(
        filepath=out_glb_path,
        export_format='GLB',
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_tangents=True,
        export_materials='EXPORT',
        export_image_format='AUTO',
        export_draco_mesh_compression_enable=False,
    )
    print(f"[env-bake] Exported {out_glb_path} ({os.path.getsize(out_glb_path) / 1024:.1f} KB)")
