"""
Shared V2 High->Low Cycles Baker, ORM Packer & GLB Exporter — 广寒 · 月下宫殿
=============================================================================
Bakes sculpted high-poly Blender meshes onto UV-unwrapped low-poly game meshes:
  1. Tangent-space Normal map (OpenGL +Y, Non-Color PNG)
  2. Base Color map (sRGB PNG, EMIT-routed so BOTH metals & dielectrics bake accurately!)
  3. Packed ORM map (Non-Color PNG):
       R = Ambient Occlusion * subtle Cavity
       G = Roughness
       B = Metallic
  4. Wires `Principled BSDF` + `glTF Material Output` (Occlusion) so Blender 5.2
     exports ONE single shared ORM texture into glTF `occlusionTexture` + `metallicRoughnessTexture`!
  5. Exports clean Y-up binary GLB to `public/assets/<zone>/<asset>.glb` (Draco off, meshopt optional).
"""

import os
import time
from pathlib import Path

import bpy
import numpy as np

from .geo import ensure_object_mode, mesh_tri_count
from .lock import acquire_process_blender_lock

REPO_ROOT = Path(__file__).resolve().parents[3]
PUBLIC_ASSETS_DIR = REPO_ROOT / "public" / "assets"


def configure_bake_cycles(samples: int = 16, device: str = "CPU"):
    """
    Configure Cycles for High->Low texture baking.
    STRICT 16 GB M4 SAFETY MODE:
      - Acquires exclusive flock on `/tmp/moon_palace_blender.lock` (max 1 Blender at once).
      - Strictly forces `scene.cycles.device = 'CPU'` (NEVER Metal GPU during baking).
    """
    acquire_process_blender_lock()
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = False
    scene.cycles.use_denoising = False  # never denoise normal/data maps!
    scene.cycles.max_bounces = 2
    scene.cycles.diffuse_bounces = 1
    scene.cycles.glossy_bounces = 0
    scene.cycles.transmission_bounces = 0
    scene.cycles.volume_bounces = 0

    if device.upper() != "CPU":
        print("[bake] Safety override: forcing Cycles CPU device for baking (Metal GPU disabled).", flush=True)
    scene.cycles.device = "CPU"

    # White uniform world background for clean AO raycasting
    if scene.world is None:
        scene.world = bpy.data.worlds.new("BakeWorld")
    nt = scene.world.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputWorld")
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Color"].default_value = (1.0, 1.0, 1.0, 1.0)
    bg.inputs["Strength"].default_value = 1.0
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])


def _new_bake_image(name: str, size: int, is_data: bool = True):
    if name in bpy.data.images:
        bpy.data.images.remove(bpy.data.images[name])
    img = bpy.data.images.new(name=name, width=size, height=size, alpha=False, float_buffer=False)
    img.colorspace_settings.name = "Non-Color" if is_data else "sRGB"
    return img


def _prep_target_material(low_obj, img):
    """Assign a temporary target material with an active unlinked Image Texture node for Cycles bake."""
    mat_name = "__V2BakeTargetTemp__"
    if mat_name in bpy.data.materials:
        mat = bpy.data.materials[mat_name]
    else:
        mat = bpy.data.materials.new(mat_name)
    nt = mat.node_tree
    nt.nodes.clear()
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = img
    tex.select = True
    nt.nodes.active = tex
    if low_obj.data.materials:
        low_obj.data.materials[0] = mat
    else:
        low_obj.data.materials.append(mat)
    return mat


def _find_principled_and_output(mat):
    if not mat or not mat.node_tree:
        return None, None
    bsdf = None
    out = None
    for n in mat.node_tree.nodes:
        if n.type == "BSDF_PRINCIPLED":
            bsdf = n
        elif n.type == "OUTPUT_MATERIAL":
            out = n
    return bsdf, out


def _override_materials_to_emit_socket(high_objs, socket_name: str, default_val=0.0):
    """
    Temporarily wire each high-poly material's Principled BSDF input (`Base Color`,
    `Roughness`, or `Metallic`) straight into an Emission node -> Material Output.
    This guarantees exact metallic & dielectric albedo/data baking via `type='EMIT'`.
    Returns a restore list.
    """
    seen_mats = set()
    restorations = []
    for obj in high_objs:
        for slot in obj.material_slots:
            mat = slot.material
            if mat is None or mat in seen_mats:
                continue
            seen_mats.add(mat)
            bsdf, out = _find_principled_and_output(mat)
            if bsdf is None or out is None:
                continue
            nt = mat.node_tree
            orig_links = [(l.from_socket, l.to_socket) for l in out.inputs["Surface"].links]
            for l in list(out.inputs["Surface"].links):
                nt.links.remove(l)

            em = nt.nodes.new("ShaderNodeEmission")
            em.name = "__V2TempEmit__"
            em.inputs["Strength"].default_value = 1.0

            inp = bsdf.inputs.get(socket_name)
            if inp is not None:
                if inp.is_linked:
                    nt.links.new(inp.links[0].from_socket, em.inputs["Color"])
                else:
                    val = inp.default_value
                    if hasattr(val, "__len__"):
                        em.inputs["Color"].default_value = (val[0], val[1], val[2], 1.0)
                    else:
                        v = float(val)
                        em.inputs["Color"].default_value = (v, v, v, 1.0)
            else:
                v = float(default_val)
                em.inputs["Color"].default_value = (v, v, v, 1.0)

            nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
            restorations.append((nt, out, em, orig_links))
    return restorations


def _override_materials_to_cavity_emit(high_objs):
    """Temporarily route geometric Pointiness (cavity/curvature) to Emission for ORM micro-cavity detail."""
    seen_mats = set()
    restorations = []
    for obj in high_objs:
        for slot in obj.material_slots:
            mat = slot.material
            if mat is None or mat in seen_mats:
                continue
            seen_mats.add(mat)
            _, out = _find_principled_and_output(mat)
            if out is None:
                continue
            nt = mat.node_tree
            orig_links = [(l.from_socket, l.to_socket) for l in out.inputs["Surface"].links]
            for l in list(out.inputs["Surface"].links):
                nt.links.remove(l)

            geom = nt.nodes.new("ShaderNodeNewGeometry")
            geom.name = "__V2TempCavGeom__"
            ramp = nt.nodes.new("ShaderNodeValToRGB")
            ramp.name = "__V2TempCavRamp__"
            ramp.color_ramp.elements[0].position = 0.44
            ramp.color_ramp.elements[0].color = (0.35, 0.35, 0.35, 1.0)  # concave crevices darker
            ramp.color_ramp.elements[1].position = 0.56
            ramp.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)     # flat/convex clean
            em = nt.nodes.new("ShaderNodeEmission")
            em.name = "__V2TempEmit__"
            em.inputs["Strength"].default_value = 1.0

            nt.links.new(geom.outputs["Pointiness"], ramp.inputs["Fac"])
            nt.links.new(ramp.outputs["Color"], em.inputs["Color"])
            nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
            restorations.append((nt, out, [geom, ramp, em], orig_links))
    return restorations


def _restore_materials(restorations):
    for nt, out, temp_nodes, orig_links in restorations:
        for l in list(out.inputs["Surface"].links):
            nt.links.remove(l)
        if isinstance(temp_nodes, list):
            for n in temp_nodes:
                nt.nodes.remove(n)
        else:
            nt.nodes.remove(temp_nodes)
        for from_s, to_s in orig_links:
            nt.links.new(from_s, to_s)


def _run_bake_pass(high_objs, low_obj, bake_type: str, img, samples: int, cage_extrusion: float, max_ray_distance: float, margin: int):
    scene = bpy.context.scene
    scene.cycles.samples = samples
    _prep_target_material(low_obj, img)

    ensure_object_mode()
    bpy.ops.object.select_all(action="DESELECT")
    for h in high_objs:
        h.hide_viewport = False
        h.hide_render = False
        h.select_set(True)
    low_obj.hide_viewport = False
    low_obj.hide_render = False
    low_obj.select_set(True)
    bpy.context.view_layer.objects.active = low_obj

    bpy.ops.object.bake(
        type=bake_type,
        use_selected_to_active=True,
        cage_extrusion=cage_extrusion,
        max_ray_distance=max_ray_distance,
        margin=margin,
        margin_type="EXTEND",
        normal_space="TANGENT",
        normal_r="POS_X",
        normal_g="POS_Y",  # OpenGL (+Y) normal convention for glTF 2.0 & Three.js
        normal_b="POS_Z",
        use_clear=True,
    )


def _get_or_create_gltf_output_group():
    """Create Blender 5.2's standard `glTF Material Output` node group with `Occlusion` socket."""
    name = "glTF Material Output"
    if name in bpy.data.node_groups:
        return bpy.data.node_groups[name]
    ng = bpy.data.node_groups.new(name, "ShaderNodeTree")
    ng.interface.new_socket(name="Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
    return ng


def build_baked_pbr_material(name: str, basecolor_img, normal_img, orm_img, normal_strength: float = 1.0):
    """
    Create a clean glTF-2.0-ready Principled BSDF material wiring:
      - BaseColor (sRGB) -> Principled BSDF.Base Color
      - ORM (Non-Color)  -> SeparateColor:
            R -> glTF Material Output.Occlusion
            G -> Principled BSDF.Roughness
            B -> Principled BSDF.Metallic
      - Normal (Non-Color OpenGL +Y) -> NormalMap -> Principled BSDF.Normal
    Blender's glTF exporter merges R/G/B cleanly into ONE shared ORM image in the GLB!
    """
    mat = bpy.data.materials.new(name=name)
    nt = mat.node_tree
    nodes = nt.nodes
    links = nt.links
    nodes.clear()

    out = nodes.new("ShaderNodeOutputMaterial")
    out.location = (560, 0)

    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (220, 0)
    links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    # Base Color (sRGB)
    tex_bc = nodes.new("ShaderNodeTexImage")
    tex_bc.image = basecolor_img
    tex_bc.location = (-440, 320)
    links.new(tex_bc.outputs["Color"], bsdf.inputs["Base Color"])

    # Packed ORM (Non-Color: R=AO, G=Roughness, B=Metallic)
    tex_orm = nodes.new("ShaderNodeTexImage")
    tex_orm.image = orm_img
    tex_orm.location = (-440, 0)

    sep = nodes.new("ShaderNodeSeparateColor")
    sep.location = (-120, 0)
    links.new(tex_orm.outputs["Color"], sep.inputs["Color"])
    links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
    links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])

    gltf_out = nodes.new("ShaderNodeGroup")
    gltf_out.node_tree = _get_or_create_gltf_output_group()
    gltf_out.location = (220, -340)
    links.new(sep.outputs["Red"], gltf_out.inputs["Occlusion"])

    # Normal Map (Tangent Space, OpenGL +Y)
    tex_nrm = nodes.new("ShaderNodeTexImage")
    tex_nrm.image = normal_img
    tex_nrm.location = (-440, -320)

    nrm_node = nodes.new("ShaderNodeNormalMap")
    nrm_node.space = "TANGENT"
    nrm_node.inputs["Strength"].default_value = normal_strength
    nrm_node.location = (-80, -320)
    links.new(tex_nrm.outputs["Color"], nrm_node.inputs["Color"])
    links.new(nrm_node.outputs["Normal"], bsdf.inputs["Normal"])

    return mat


def _inpaint_ray_misses(img_rgba_map: dict[str, np.ndarray], size: int, passes: int = 12):
    """
    Detect Cycles high->low ray-miss pixels (where tangent-space normal baked to near-zero
    (0,0,0) instead of a valid normal around (0.5,0.5,1.0)) and cleanly inpaint them via
    8-neighbor dilation across ALL baked maps (normal, basecolor, ao, rough, metal, cav).
    Eliminates black ray-miss slivers at sharp concave roots (e.g. lotus petals meeting plinth).
    """
    nrm = img_rgba_map["normal"].reshape((size, size, 4))
    # Any baked tangent-space normal hit has non-trivial magnitude & blue channel (> 0.05)
    valid = (nrm[:, :, 0] + nrm[:, :, 1] + nrm[:, :, 2]) > 0.08
    # Also catch stray dark normal failures (z <= 0.02 in [0,1] -> inverted/missed ray)
    valid &= nrm[:, :, 2] > 0.04
    miss_count = int((~valid).sum())
    if miss_count == 0 or valid.sum() == 0:
        return 0

    grids = {k: v.reshape((size, size, 4)).copy() for k, v in img_rgba_map.items()}
    cur_valid = valid.copy()

    # Multi-pass 8-neighbor dilation exclusively over missed pixels
    offsets = [(-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (-1, 1), (1, -1), (1, 1)]
    for _ in range(passes):
        missing = ~cur_valid
        if not missing.any():
            break
        w_sum = np.zeros((size, size), dtype=np.float32)
        acc = {k: np.zeros((size, size, 4), dtype=np.float32) for k in grids}
        vf = cur_valid.astype(np.float32)
        for dy, dx in offsets:
            w = 1.0 if (dy == 0 or dx == 0) else 0.7071
            # Clamped shift (no wrap-around seams across UV borders)
            sy0, sy1 = max(0, -dy), size - max(0, dy)
            dy0, dy1 = max(0, dy), size - max(0, -dy)
            sx0, sx1 = max(0, -dx), size - max(0, dx)
            dx0, dx1 = max(0, dx), size - max(0, -dx)

            nv = vf[sy0:sy1, sx0:sx1] * w
            w_sum[dy0:dy1, dx0:dx1] += nv
            for k, g in grids.items():
                acc[k][dy0:dy1, dx0:dx1] += g[sy0:sy1, sx0:sx1] * nv[:, :, None]

        fillable = missing & (w_sum > 1e-5)
        if not fillable.any():
            break
        inv_w = np.where(fillable, 1.0 / np.maximum(w_sum, 1e-5), 0.0)
        for k, g in grids.items():
            filled = acc[k] * inv_w[:, :, None]
            g[fillable] = filled[fillable]
        cur_valid |= fillable

    # Any remaining un-dilated miss pixel (e.g. totally isolated internal face) gets neutral flat normal
    still_miss = ~cur_valid
    if still_miss.any():
        grids["normal"][still_miss] = (0.5, 0.5, 1.0, 1.0)
        if "ao" in grids:
            grids["ao"][still_miss] = (0.65, 0.65, 0.65, 1.0)
        if "rough" in grids:
            grids["rough"][still_miss] = (0.75, 0.75, 0.75, 1.0)
        if "metal" in grids:
            grids["metal"][still_miss] = (0.0, 0.0, 0.0, 1.0)

    for k in grids:
        img_rgba_map[k] = grids[k].reshape(-1)
    return miss_count


def bake_high_to_low(
    high_objs,
    low_obj,
    name: str,
    tex_size: int = 2048,
    ao_samples: int = 12,
    normal_samples: int = 4,
    data_samples: int = 2,
    cage_extrusion: float = 0.025,
    max_ray_distance: float = 0.0,
    margin: int = 24,
    cavity_strength: float = 0.35,
    save_textures_dir: Path | None = None,
    device: str = "CPU",
):
    """
    Bake high_objs -> low_obj into 3 maps (BaseColor, Normal OpenGL +Y, packed ORM),
    pack them into Blender images, and assign the final glTF-ready PBR material to low_obj.
    """
    if not isinstance(high_objs, (list, tuple)):
        high_objs = [high_objs]
    t0 = time.time()

    configure_bake_cycles(samples=ao_samples, device=device)

    img_nrm = _new_bake_image(f"{name}_normal", tex_size, is_data=True)
    img_bc = _new_bake_image(f"{name}_basecolor", tex_size, is_data=False)
    img_ao = _new_bake_image(f"{name}_ao_tmp", tex_size, is_data=True)
    img_rough = _new_bake_image(f"{name}_rough_tmp", tex_size, is_data=True)
    img_metal = _new_bake_image(f"{name}_metal_tmp", tex_size, is_data=True)
    img_cav = _new_bake_image(f"{name}_cav_tmp", tex_size, is_data=True)

    # 1. Normal map (Tangent Space OpenGL +Y) — evaluated with original high-poly bump/normals intact!
    print(f"[bake] {name}: Normal ({tex_size}px, {normal_samples} spp)...", flush=True)
    _run_bake_pass(high_objs, low_obj, "NORMAL", img_nrm, normal_samples, cage_extrusion, max_ray_distance, margin)

    # 2. Ambient Occlusion (true high-poly geometric shadows in crevices)
    print(f"[bake] {name}: AO ({tex_size}px, {ao_samples} spp)...", flush=True)
    _run_bake_pass(high_objs, low_obj, "AO", img_ao, ao_samples, cage_extrusion, max_ray_distance, margin)

    # 3. Base Color via EMIT (exact for BOTH metals & dielectrics!)
    print(f"[bake] {name}: BaseColor ({tex_size}px, {data_samples} spp)...", flush=True)
    rest = _override_materials_to_emit_socket(high_objs, "Base Color", 0.5)
    try:
        _run_bake_pass(high_objs, low_obj, "EMIT", img_bc, data_samples, cage_extrusion, max_ray_distance, margin)
    finally:
        _restore_materials(rest)

    # 4. Roughness via EMIT
    print(f"[bake] {name}: Roughness ({tex_size}px, {data_samples} spp)...", flush=True)
    rest = _override_materials_to_emit_socket(high_objs, "Roughness", 0.65)
    try:
        _run_bake_pass(high_objs, low_obj, "EMIT", img_rough, data_samples, cage_extrusion, max_ray_distance, margin)
    finally:
        _restore_materials(rest)

    # 5. Metallic via EMIT
    print(f"[bake] {name}: Metallic ({tex_size}px, {data_samples} spp)...", flush=True)
    rest = _override_materials_to_emit_socket(high_objs, "Metallic", 0.0)
    try:
        _run_bake_pass(high_objs, low_obj, "EMIT", img_metal, data_samples, cage_extrusion, max_ray_distance, margin)
    finally:
        _restore_materials(rest)

    # 6. Curvature / Cavity via Pointiness -> EMIT (sharpens carved relief crevices inside ORM R)
    if cavity_strength > 0.0:
        print(f"[bake] {name}: Cavity ({tex_size}px, {data_samples} spp)...", flush=True)
        rest = _override_materials_to_cavity_emit(high_objs)
        try:
            _run_bake_pass(high_objs, low_obj, "EMIT", img_cav, data_samples, cage_extrusion, max_ray_distance, margin)
        finally:
            _restore_materials(rest)

    # 7. Read pixels, inpaint any concave ray-miss pixels across all maps, and pack ORM via NumPy
    n_px = tex_size * tex_size
    nrm_arr = np.empty(n_px * 4, dtype=np.float32)
    bc_arr = np.empty(n_px * 4, dtype=np.float32)
    ao_arr = np.empty(n_px * 4, dtype=np.float32)
    r_arr = np.empty(n_px * 4, dtype=np.float32)
    m_arr = np.empty(n_px * 4, dtype=np.float32)
    img_nrm.pixels.foreach_get(nrm_arr)
    img_bc.pixels.foreach_get(bc_arr)
    img_ao.pixels.foreach_get(ao_arr)
    img_rough.pixels.foreach_get(r_arr)
    img_metal.pixels.foreach_get(m_arr)

    pixel_maps = {
        "normal": nrm_arr,
        "basecolor": bc_arr,
        "ao": ao_arr,
        "rough": r_arr,
        "metal": m_arr,
    }
    if cavity_strength > 0.0:
        cav_arr = np.empty(n_px * 4, dtype=np.float32)
        img_cav.pixels.foreach_get(cav_arr)
        pixel_maps["cav"] = cav_arr

    fixed_misses = _inpaint_ray_misses(pixel_maps, tex_size, passes=16)
    if fixed_misses > 0:
        print(f"[bake] {name}: inpainted {fixed_misses:,} concave ray-miss pixels across all maps", flush=True)
        img_nrm.pixels.foreach_set(pixel_maps["normal"])
        img_bc.pixels.foreach_set(pixel_maps["basecolor"])

    ao_ch = pixel_maps["ao"][0::4]
    if cavity_strength > 0.0:
        cav_ch = 1.0 - cavity_strength + cavity_strength * pixel_maps["cav"][0::4]
        ao_ch = np.clip(ao_ch * cav_ch, 0.0, 1.0)

    orm_arr = np.ones(n_px * 4, dtype=np.float32)
    orm_arr[0::4] = np.clip(ao_ch, 0.0, 1.0)                     # R = Occlusion * Cavity
    orm_arr[1::4] = np.clip(pixel_maps["rough"][0::4], 0.04, 1.0) # G = Roughness
    orm_arr[2::4] = np.clip(pixel_maps["metal"][0::4], 0.0, 1.0)  # B = Metallic
    orm_arr[3::4] = 1.0

    img_orm = _new_bake_image(f"{name}_orm", tex_size, is_data=True)
    img_orm.pixels.foreach_set(orm_arr)

    # Pack final images cleanly (and optionally write PNGs to disk for debugging)
    for im, suffix in [(img_bc, "basecolor"), (img_nrm, "normal"), (img_orm, "orm")]:
        im.file_format = "PNG"
        if save_textures_dir is not None:
            save_textures_dir.mkdir(parents=True, exist_ok=True)
            im.filepath_raw = str(save_textures_dir / f"{name}_{suffix}.png")
            im.save()
        im.pack()

    # Clean temporary bake images & temp material
    for tmp in (img_ao, img_rough, img_metal, img_cav):
        bpy.data.images.remove(tmp)
    if "__V2BakeTargetTemp__" in bpy.data.materials:
        bpy.data.materials.remove(bpy.data.materials["__V2BakeTargetTemp__"])

    # Assign final glTF-ready PBR material to low_obj
    final_mat = build_baked_pbr_material(f"{name}_Mat", img_bc, img_nrm, img_orm)
    if low_obj.data.materials:
        low_obj.data.materials[0] = final_mat
    else:
        low_obj.data.materials.append(final_mat)

    print(f"[bake] {name}: completed 3 maps ({tex_size}px) in {time.time() - t0:.1f}s", flush=True)
    return {
        "material": final_mat,
        "basecolor": img_bc,
        "normal": img_nrm,
        "orm": img_orm,
    }


def export_asset_glb(
    objs,
    out_path: Path,
    meshopt: bool = False,
    jpeg_basecolor: bool = False,
):
    """
    Export baked low-poly object(s) to a clean Y-up GLB (Draco off per PLAN_V2 §1).
    Normal & ORM maps remain lossless PNG (when jpeg_basecolor=False, all textures are PNG).
    """
    if not isinstance(objs, (list, tuple)):
        objs = [objs]
    out_path = Path(out_path).resolve()
    out_path.parent.mkdir(parents=True, exist_ok=True)

    ensure_object_mode()
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.hide_viewport = False
        o.hide_render = False
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]

    bpy.ops.export_scene.gltf(
        filepath=str(out_path),
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_tangents=True,
        export_materials="EXPORT",
        export_image_format="AUTO" if not jpeg_basecolor else "JPEG",
        export_draco_mesh_compression_enable=False,
        export_meshopt_compression_enable=meshopt,
        use_selection=True,
    )

    total_tris = sum(mesh_tri_count(o) for o in objs if o.type == "MESH")
    size_kb = out_path.stat().st_size / 1024.0

    # Compute combined glTF Y-up bounding box
    xs, ys, zs = [], [], []
    for o in objs:
        if o.type != "MESH":
            continue
        m = o.matrix_world
        for v in o.data.vertices:
            co = m @ v.co
            xs.append(co.x)
            ys.append(co.z)    # glTF Y = Bl Z
            zs.append(-co.y)   # glTF Z = -Bl Y

    print("============================================================", flush=True)
    print(f"[export_glb] {out_path}", flush=True)
    print(f"  Sub-meshes : {len(objs)} | Triangles: {total_tris:,} | Size: {size_kb:.1f} KB", flush=True)
    if xs:
        print(
            f"  glTF BBox  : X[{min(xs):+.3f}, {max(xs):+.3f}] "
            f"Y[{min(ys):+.3f}, {max(ys):+.3f}] Z[{min(zs):+.3f}, {max(zs):+.3f}]",
            flush=True,
        )
    print("============================================================", flush=True)
    return out_path
