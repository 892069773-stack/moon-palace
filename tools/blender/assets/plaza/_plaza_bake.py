# ============================================================================
#  tools/blender/assets/plaza/_plaza_bake.py
#  Shared Blender 5.2.1 Metal GPU High->Low Bake & Procedural Material Helpers
#  Owner: @plaza  |  Outputs glTF 2.0 GLB with packed 2K BaseColor, Normal (+Y),
#  and ORM (R=AO, G=Roughness, B=Metallic) into public/assets/plaza/<name>.glb
# ============================================================================
import os
import math
import bpy
import bmesh
import numpy as np
from mathutils import Vector, Matrix, Euler

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../../.."))
OUT_DIR = os.path.join(REPO_ROOT, "public", "assets", "plaza")


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    # Use multi-core Apple Silicon CPU for deterministic, contention-free baking
    # (avoids Metal GPU command-queue stalls when multiple swarm Blender workers bake concurrently)
    scene.cycles.device = "CPU"
    scene.cycles.use_adaptive_sampling = False
    scene.cycles.use_denoising = False
    scene.cycles.max_bounces = 2
    scene.cycles.diffuse_bounces = 1
    scene.cycles.glossy_bounces = 0
    scene.cycles.transmission_bounces = 0
    scene.cycles.volume_bounces = 0
    scene.cycles.ao_bounces = 1
    scene.cycles.bake_type = "COMBINED"
    # Clean neutral world for AO rays
    world = bpy.data.worlds.new("BakeWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (1.0, 1.0, 1.0, 1.0)
        bg.inputs[1].default_value = 1.0
    os.makedirs(OUT_DIR, exist_ok=True)


def set_smooth_weighted(obj, angle_deg=38.0):
    mesh = obj.data
    if hasattr(mesh, "polygons"):
        mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    mesh.update()


def add_bevel(obj, width=0.015, segments=2, angle_deg=30.0):
    mod = obj.modifiers.new(name="Bevel", type="BEVEL")
    mod.width = width
    mod.segments = segments
    mod.limit_method = "ANGLE"
    mod.angle_limit = math.radians(angle_deg)
    mod.harden_normals = False
    return mod


def add_stone_displace(obj, strength=0.018, scale=0.35, name="ChipDisp", tex_type="CLOUDS", depth=3):
    tex = bpy.data.textures.new(name=f"{name}_tex", type=tex_type)
    if tex_type == "CLOUDS":
        tex.noise_scale = scale
        tex.noise_depth = depth
        tex.noise_basis = "VORONOI_F2_F1" if depth > 3 else "ORIGINAL_PERLIN"
    elif tex_type == "VORONOI":
        tex.noise_scale = scale
    elif tex_type == "STUCCI":
        tex.noise_scale = scale
    mod = obj.modifiers.new(name=name, type="DISPLACE")
    mod.texture = tex
    mod.texture_coords = "OBJECT"
    mod.strength = strength
    mod.mid_level = 0.5
    return mod


def apply_all_modifiers(obj):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    for mod in list(obj.modifiers):
        try:
            bpy.ops.object.modifier_apply(modifier=mod.name)
        except Exception:
            pass


def join_objects(objs, name="Joined"):
    valid = [o for o in objs if o is not None and o.type == "MESH" and len(o.data.vertices) > 0]
    if not valid:
        raise RuntimeError(f"join_objects({name}): no valid mesh objects")
    for o in valid:
        apply_all_modifiers(o)
    bpy.ops.object.select_all(action="DESELECT")
    for o in valid:
        o.select_set(True)
    bpy.context.view_layer.objects.active = valid[0]
    if len(valid) > 1:
        bpy.ops.object.join()
    out = bpy.context.active_object
    out.name = name
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    return out


# ---------------------------------------------------------------------------
# Procedural High-Detail Blender Materials (baked to BaseColor / Rough / Metal / Bump)
# ---------------------------------------------------------------------------
def _make_pbr_mat(name, base_col_a, base_col_b, crevice_col, edge_col,
                  rough_min, rough_max, metallic=0.0, noise_scale=8.0,
                  bump_dist=0.015, bump_scale=22.0, ao_dist=0.35):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tex_coord = nt.nodes.new("ShaderNodeTexCoord")
    geom = nt.nodes.new("ShaderNodeNewGeometry")

    # Multi-scale 3D noise for mineral / metal patina variation
    n1 = nt.nodes.new("ShaderNodeTexNoise")
    n1.inputs["Scale"].default_value = noise_scale
    n1.inputs["Detail"].default_value = 8.0
    n1.inputs["Roughness"].default_value = 0.62
    nt.links.new(tex_coord.outputs["Object"], n1.inputs["Vector"])

    n2 = nt.nodes.new("ShaderNodeTexNoise")
    n2.inputs["Scale"].default_value = bump_scale
    n2.inputs["Detail"].default_value = 10.0
    n2.inputs["Roughness"].default_value = 0.72
    nt.links.new(tex_coord.outputs["Object"], n2.inputs["Vector"])

    # AO cavity mask (dark grime / bronze verdigris nestled into carved crevices!)
    ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
    ao.samples = 2
    ao.only_local = True
    ao.inputs["Distance"].default_value = ao_dist
    ao_ramp = nt.nodes.new("ShaderNodeValToRGB")
    ao_ramp.color_ramp.elements[0].position = 0.18
    ao_ramp.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
    ao_ramp.color_ramp.elements[1].position = 0.85
    ao_ramp.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
    nt.links.new(ao.outputs["AO"], ao_ramp.inputs["Fac"])

    # Edge wear mask via Pointiness
    edge_ramp = nt.nodes.new("ShaderNodeValToRGB")
    edge_ramp.color_ramp.elements[0].position = 0.51
    edge_ramp.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
    edge_ramp.color_ramp.elements[1].position = 0.60
    edge_ramp.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
    nt.links.new(geom.outputs["Pointiness"], edge_ramp.inputs["Fac"])

    # Base color blend: noise(A, B) -> crevice AO -> edge highlight
    mix_noise = nt.nodes.new("ShaderNodeMix")
    mix_noise.data_type = "RGBA"
    mix_noise.inputs[6].default_value = (*base_col_a, 1.0)
    mix_noise.inputs[7].default_value = (*base_col_b, 1.0)
    nt.links.new(n1.outputs["Fac"], mix_noise.inputs[0])

    mix_crev = nt.nodes.new("ShaderNodeMix")
    mix_crev.data_type = "RGBA"
    mix_crev.inputs[6].default_value = (*crevice_col, 1.0)
    nt.links.new(ao_ramp.outputs["Color"], mix_crev.inputs[0])
    nt.links.new(mix_noise.outputs[2], mix_crev.inputs[7])

    mix_edge = nt.nodes.new("ShaderNodeMix")
    mix_edge.data_type = "RGBA"
    mix_edge.inputs[7].default_value = (*edge_col, 1.0)
    edge_scale = nt.nodes.new("ShaderNodeMath")
    edge_scale.operation = "MULTIPLY"
    edge_scale.inputs[1].default_value = 0.55
    nt.links.new(edge_ramp.outputs["Color"], edge_scale.inputs[0])
    nt.links.new(edge_scale.outputs[0], mix_edge.inputs[0])
    nt.links.new(mix_crev.outputs[2], mix_edge.inputs[6])
    nt.links.new(mix_edge.outputs[2], bsdf.inputs["Base Color"])

    # Roughness: rougher inside crevices, modulated by noise (stays realistic, never plastic!)
    r_map = nt.nodes.new("ShaderNodeMapRange")
    r_map.inputs["From Min"].default_value = 0.25
    r_map.inputs["From Max"].default_value = 0.78
    r_map.inputs["To Min"].default_value = rough_min
    r_map.inputs["To Max"].default_value = rough_max
    nt.links.new(n1.outputs["Fac"], r_map.inputs["Value"])

    r_crev = nt.nodes.new("ShaderNodeMix")
    r_crev.data_type = "FLOAT"
    r_crev.inputs[2].default_value = min(0.95, rough_max + 0.14)
    nt.links.new(ao_ramp.outputs["Color"], r_crev.inputs[0])
    nt.links.new(r_map.outputs["Result"], r_crev.inputs[3])
    nt.links.new(r_crev.outputs[0], bsdf.inputs["Roughness"])

    # Metallic (drops cleanly in oxidized verdigris crevices for bronze!)
    if metallic > 0.01:
        m_crev = nt.nodes.new("ShaderNodeMix")
        m_crev.data_type = "FLOAT"
        m_crev.inputs[2].default_value = metallic * 0.22
        m_crev.inputs[3].default_value = metallic
        nt.links.new(ao_ramp.outputs["Color"], m_crev.inputs[0])
        nt.links.new(m_crev.outputs[0], bsdf.inputs["Metallic"])
    else:
        bsdf.inputs["Metallic"].default_value = 0.0

    # Fine micro-relief Bump (baked into Tangent Normal map!)
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.72
    bump.inputs["Distance"].default_value = bump_dist
    nt.links.new(n2.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    return mat


def mat_carved_granite(name="PlazaGranite"):
    return _make_pbr_mat(
        name,
        base_col_a=(0.24, 0.28, 0.34),
        base_col_b=(0.36, 0.40, 0.47),
        crevice_col=(0.08, 0.11, 0.15),
        edge_col=(0.56, 0.62, 0.70),
        rough_min=0.44, rough_max=0.80,
        metallic=0.0, noise_scale=3.8, bump_dist=0.018, bump_scale=20.0, ao_dist=0.40
    )


def mat_carved_marble(name="PlazaMarble"):
    return _make_pbr_mat(
        name,
        base_col_a=(0.58, 0.63, 0.71),
        base_col_b=(0.74, 0.78, 0.85),
        crevice_col=(0.24, 0.29, 0.37),
        edge_col=(0.86, 0.90, 0.96),
        rough_min=0.38, rough_max=0.68,
        metallic=0.0, noise_scale=2.6, bump_dist=0.010, bump_scale=16.0, ao_dist=0.35
    )


def mat_patinated_bronze(name="PlazaBronze"):
    # Dark cast archaic bronze with genuine verdigris patina in carved crevices & subtle warm-bronze edge wear
    return _make_pbr_mat(
        name,
        base_col_a=(0.11, 0.14, 0.15),
        base_col_b=(0.18, 0.22, 0.23),
        crevice_col=(0.15, 0.34, 0.31),  # verdigris copper-green inside taotie/lattice crevices!
        edge_col=(0.38, 0.36, 0.30),     # worn subtle antique bronze arrises
        rough_min=0.30, rough_max=0.58,
        metallic=0.86, noise_scale=5.5, bump_dist=0.012, bump_scale=28.0, ao_dist=0.28
    )


def mat_celadon_jade(name="PlazaJade"):
    return _make_pbr_mat(
        name,
        base_col_a=(0.64, 0.74, 0.82),
        base_col_b=(0.78, 0.86, 0.93),
        crevice_col=(0.28, 0.39, 0.49),
        edge_col=(0.90, 0.95, 1.00),
        rough_min=0.32, rough_max=0.54,
        metallic=0.02, noise_scale=3.2, bump_dist=0.008, bump_scale=18.0, ao_dist=0.42
    )


def mat_ancient_bark(name="PlazaBark"):
    return _make_pbr_mat(
        name,
        base_col_a=(0.16, 0.19, 0.24),
        base_col_b=(0.29, 0.33, 0.40),
        crevice_col=(0.05, 0.07, 0.10),
        edge_col=(0.48, 0.54, 0.64),     # pale lunar frost-lichen on outer bark ridges
        rough_min=0.72, rough_max=0.94,
        metallic=0.0, noise_scale=4.5, bump_dist=0.032, bump_scale=14.0, ao_dist=0.55
    )


def mat_lunar_steel(name="PlazaSteel"):
    return _make_pbr_mat(
        name,
        base_col_a=(0.58, 0.66, 0.76),
        base_col_b=(0.74, 0.82, 0.92),
        crevice_col=(0.22, 0.28, 0.36),
        edge_col=(0.90, 0.95, 1.00),
        rough_min=0.18, rough_max=0.34,
        metallic=0.94, noise_scale=6.0, bump_dist=0.006, bump_scale=30.0, ao_dist=0.22
    )


# ---------------------------------------------------------------------------
# High -> Low Baking Engine (Cycles Metal GPU) + glTF 2.0 Packed ORM Export
# ---------------------------------------------------------------------------
def _bake_channel_via_emit(high_obj, low_obj, socket_name, default_val, img, cage_ext, ray_dist, samples=8):
    """Temporarily route each high-poly material's Principled socket (Base Color / Roughness / Metallic)
    into an Emission shader so Cycles bakes exact procedural PBR maps cleanly without lighting bias."""
    scene = bpy.context.scene
    scene.cycles.samples = samples
    saved = []

    for slot in high_obj.material_slots:
        mat = slot.material
        if not mat or not mat.use_nodes:
            continue
        nt = mat.node_tree
        out = next((n for n in nt.nodes if n.type == "OUTPUT_MATERIAL"), None)
        bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if not out or not bsdf:
            continue
        orig_link = out.inputs["Surface"].links[0] if out.inputs["Surface"].is_linked else None
        orig_from = orig_link.from_socket if orig_link else None
        emit = nt.nodes.new("ShaderNodeEmission")
        inp = bsdf.inputs.get(socket_name)
        if inp and inp.is_linked:
            nt.links.new(inp.links[0].from_socket, emit.inputs["Color"])
        elif inp:
            v = inp.default_value
            if isinstance(v, (float, int)):
                emit.inputs["Color"].default_value = (v, v, v, 1.0)
            else:
                emit.inputs["Color"].default_value = (v[0], v[1], v[2], 1.0)
        else:
            emit.inputs["Color"].default_value = (default_val, default_val, default_val, 1.0)
        nt.links.new(emit.outputs["Emission"], out.inputs["Surface"])
        saved.append((nt, out, emit, orig_from))

    # Point low_obj bake image node to target img
    low_mat = low_obj.data.materials[0]
    nt_low = low_mat.node_tree
    img_node = nt_low.nodes["BakeTarget"]
    img_node.image = img
    img_node.select = True
    nt_low.nodes.active = img_node

    bpy.ops.object.select_all(action="DESELECT")
    high_obj.select_set(True)
    low_obj.select_set(True)
    bpy.context.view_layer.objects.active = low_obj

    bpy.ops.object.bake(
        type="EMIT",
        use_selected_to_active=True,
        cage_extrusion=cage_ext,
        max_ray_distance=ray_dist,
        margin=16,
        margin_type="EXTEND",
        use_clear=True,
    )

    for nt, out, emit, orig_from in saved:
        if orig_from:
            nt.links.new(orig_from, out.inputs["Surface"])
        nt.nodes.remove(emit)


def _get_or_create_gltf_output_group():
    name = "glTF Material Output"
    if name in bpy.data.node_groups:
        return bpy.data.node_groups[name]
    ng = bpy.data.node_groups.new(name=name, type="ShaderNodeTree")
    ng.interface.new_socket(name="Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
    return ng


def uv_unwrap_smart(obj, angle_deg=62.0, island_margin=0.008):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    if not obj.data.uv_layers:
        obj.data.uv_layers.new(name="UVMap")
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(
        angle_limit=math.radians(angle_deg),
        island_margin=island_margin,
        area_weight=0.0,
        correct_aspect=True,
        scale_to_bounds=True,
    )
    bpy.ops.object.mode_set(mode="OBJECT")


def make_decimated_low(high_obj, target_tris, name="LowMesh"):
    low = high_obj.copy()
    low.data = high_obj.data.copy()
    low.name = name
    bpy.context.collection.objects.link(low)
    bpy.ops.object.select_all(action="DESELECT")
    low.select_set(True)
    bpy.context.view_layer.objects.active = low
    # Triangulate copy first to measure exact tri count
    tri_mod = low.modifiers.new(name="Tri", type="TRIANGULATE")
    bpy.ops.object.modifier_apply(modifier=tri_mod.name)
    cur_tris = len(low.data.polygons)
    if cur_tris > target_tris:
        ratio = max(0.015, min(1.0, target_tris / float(cur_tris)))
        dec = low.modifiers.new(name="Decimate", type="DECIMATE")
        dec.decimate_type = "COLLAPSE"
        dec.ratio = ratio
        dec.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier=dec.name)
    set_smooth_weighted(low)
    return low


def bake_and_export_glb(high_obj, low_obj, asset_name, tex_size=2048,
                        cage_ext=0.14, ray_dist=0.35, uv_unwrap=True):
    """Bake high_obj -> low_obj: BaseColor (sRGB), Normal (OpenGL +Y), and packed ORM (R=AO, G=Rough, B=Metal),
    wire glTF 2.0 Principled BSDF + glTF Material Output (Occlusion), and export to public/assets/plaza/<asset_name>.glb."""
    scene = bpy.context.scene
    if uv_unwrap:
        uv_unwrap_smart(low_obj)

    # Create temporary single bake material on low_obj
    low_obj.data.materials.clear()
    bake_mat = bpy.data.materials.new(name=f"{asset_name}_mat")
    bake_mat.use_nodes = True
    nt = bake_mat.node_tree
    bake_node = nt.nodes.new("ShaderNodeTexImage")
    bake_node.name = "BakeTarget"
    low_obj.data.materials.append(bake_mat)

    # Create target bake images
    img_col = bpy.data.images.new(f"{asset_name}_basecolor", width=tex_size, height=tex_size, alpha=False)
    img_col.colorspace_settings.name = "sRGB"

    img_nrm = bpy.data.images.new(f"{asset_name}_normal", width=tex_size, height=tex_size, alpha=False)
    img_nrm.colorspace_settings.name = "Non-Color"

    img_ao = bpy.data.images.new(f"{asset_name}_ao_tmp", width=tex_size, height=tex_size, alpha=False)
    img_ao.colorspace_settings.name = "Non-Color"

    img_rgh = bpy.data.images.new(f"{asset_name}_rgh_tmp", width=tex_size, height=tex_size, alpha=False)
    img_rgh.colorspace_settings.name = "Non-Color"

    img_met = bpy.data.images.new(f"{asset_name}_met_tmp", width=tex_size, height=tex_size, alpha=False)
    img_met.colorspace_settings.name = "Non-Color"

    # 1) Base Color (via emit)
    print(f"[{asset_name}] Baking BaseColor ({tex_size}x{tex_size})...", flush=True)
    _bake_channel_via_emit(high_obj, low_obj, "Base Color", 0.5, img_col, cage_ext, ray_dist, samples=2)

    # 2) Roughness (via emit)
    print(f"[{asset_name}] Baking Roughness...", flush=True)
    _bake_channel_via_emit(high_obj, low_obj, "Roughness", 0.6, img_rgh, cage_ext, ray_dist, samples=1)

    # 3) Metallic (via emit)
    print(f"[{asset_name}] Baking Metallic...", flush=True)
    _bake_channel_via_emit(high_obj, low_obj, "Metallic", 0.0, img_met, cage_ext, ray_dist, samples=1)

    # 4) Tangent-Space Normal (OpenGL +X, +Y, +Z)
    print(f"[{asset_name}] Baking Tangent Normal (+Y OpenGL)...", flush=True)
    scene.cycles.samples = 4
    bake_node.image = img_nrm
    bake_node.select = True
    nt.nodes.active = bake_node
    bpy.ops.object.select_all(action="DESELECT")
    high_obj.select_set(True)
    low_obj.select_set(True)
    bpy.context.view_layer.objects.active = low_obj
    bpy.ops.object.bake(
        type="NORMAL",
        normal_space="TANGENT",
        normal_r="POS_X",
        normal_g="POS_Y",
        normal_b="POS_Z",
        use_selected_to_active=True,
        cage_extrusion=cage_ext,
        max_ray_distance=ray_dist,
        margin=16,
        margin_type="EXTEND",
        use_clear=True,
    )

    # 5) Raytraced Ambient Occlusion
    print(f"[{asset_name}] Baking Raytraced AO...", flush=True)
    scene.cycles.samples = 12
    bake_node.image = img_ao
    bake_node.select = True
    nt.nodes.active = bake_node
    bpy.ops.object.select_all(action="DESELECT")
    high_obj.select_set(True)
    low_obj.select_set(True)
    bpy.context.view_layer.objects.active = low_obj
    bpy.ops.object.bake(
        type="AO",
        use_selected_to_active=True,
        cage_extrusion=cage_ext,
        max_ray_distance=ray_dist,
        margin=16,
        margin_type="EXTEND",
        use_clear=True,
    )

    # 6) Pack ORM (R=AO, G=Roughness, B=Metallic) using numpy
    print(f"[{asset_name}] Packing ORM (R=AO, G=Rough, B=Metal)...", flush=True)
    n_pix = tex_size * tex_size
    ao_px = np.empty(n_pix * 4, dtype=np.float32); img_ao.pixels.foreach_get(ao_px)
    rgh_px = np.empty(n_pix * 4, dtype=np.float32); img_rgh.pixels.foreach_get(rgh_px)
    met_px = np.empty(n_pix * 4, dtype=np.float32); img_met.pixels.foreach_get(met_px)

    orm_px = np.ones(n_pix * 4, dtype=np.float32)
    orm_px[0::4] = np.clip(ao_px[0::4], 0.0, 1.0)
    orm_px[1::4] = np.clip(rgh_px[0::4], 0.08, 1.0)
    orm_px[2::4] = np.clip(met_px[0::4], 0.0, 1.0)
    orm_px[3::4] = 1.0

    img_orm = bpy.data.images.new(f"{asset_name}_orm", width=tex_size, height=tex_size, alpha=False)
    img_orm.colorspace_settings.name = "Non-Color"
    img_orm.pixels.foreach_set(orm_px)
    for im in (img_orm, img_col, img_nrm):
        im.file_format = "PNG"
        im.pack()

    # 7) Wire clean glTF 2.0 Principled BSDF + glTF Material Output (Occlusion) on low_obj
    nt.nodes.clear()
    out_node = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out_node.inputs["Surface"])

    n_col = nt.nodes.new("ShaderNodeTexImage")
    n_col.image = img_col
    nt.links.new(n_col.outputs["Color"], bsdf.inputs["Base Color"])

    n_orm = nt.nodes.new("ShaderNodeTexImage")
    n_orm.image = img_orm
    sep = nt.nodes.new("ShaderNodeSeparateColor")
    nt.links.new(n_orm.outputs["Color"], sep.inputs["Color"])
    nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
    nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])

    gltf_out = nt.nodes.new("ShaderNodeGroup")
    gltf_out.node_tree = _get_or_create_gltf_output_group()
    nt.links.new(sep.outputs["Red"], gltf_out.inputs["Occlusion"])

    n_nrm = nt.nodes.new("ShaderNodeTexImage")
    n_nrm.image = img_nrm
    nrm_map = nt.nodes.new("ShaderNodeNormalMap")
    nrm_map.inputs["Strength"].default_value = 1.0
    nt.links.new(n_nrm.outputs["Color"], nrm_map.inputs["Color"])
    nt.links.new(nrm_map.outputs["Normal"], bsdf.inputs["Normal"])

    # 8) Export ONLY low_obj to GLB (Draco off, Y-up, packed PNGs)
    bpy.ops.object.select_all(action="DESELECT")
    low_obj.select_set(True)
    bpy.context.view_layer.objects.active = low_obj

    out_path = os.path.join(OUT_DIR, f"{asset_name}.glb")
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_tangents=True,
        export_materials="EXPORT",
        export_image_format="AUTO",
        export_draco_mesh_compression_enable=False,
    )
    tri_count = sum(len(p.vertices) - 2 for p in low_obj.data.polygons)
    kb = os.path.getsize(out_path) / 1024.0
    print(f"[{asset_name}] EXPORTED -> {out_path} ({tri_count} tris, {kb:.1f} KB)", flush=True)
    return out_path, tri_count
