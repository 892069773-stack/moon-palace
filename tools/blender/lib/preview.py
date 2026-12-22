"""
Close-Up Moonlit Asset Preview Renderer — 广寒 · 月下宫殿 V2
=============================================================
Imports any exported V2 GLB into a dedicated raking-moonlight inspection studio
and renders a crisp 100%-pixel close-up PNG (full shot + optional detail crop)
to judge bevels, carved relief, normal maps, AO, and materials before swapping in-scene.
"""

import math
from pathlib import Path

import bpy
from mathutils import Vector

from .geo import reset_scene
from .lock import acquire_process_blender_lock


def render_asset_preview(
    glb_path: Path,
    out_png: Path,
    res: int = 1024,
    samples: int = 32,
    focus_z_frac: tuple[float, float] | None = None,
    azimuth_deg: float = 32.0,
    elevation_deg: float = 14.0,
    fov_deg: float = 34.0,
):
    """
    Render a raking-moonlight close-up inspection still of `glb_path` to `out_png`.
    STRICT 16 GB SAFETY MODE: acquires `/tmp/moon_palace_blender.lock` and uses Cycles CPU only.
    `focus_z_frac=(z0, z1)` optionally frames a vertical slice (e.g. (0.0, 0.22) for column base close-up!).
    """
    acquire_process_blender_lock()
    glb_path = Path(glb_path).resolve()
    out_png = Path(out_png).resolve()
    out_png.parent.mkdir(parents=True, exist_ok=True)

    reset_scene()
    scene = bpy.context.scene
    bpy.ops.import_scene.gltf(filepath=str(glb_path), import_pack_images=True)

    meshes = [o for o in scene.objects if o.type == "MESH"]
    if not meshes:
        raise RuntimeError(f"No meshes in {glb_path}")

    xs, ys, zs = [], [], []
    for o in meshes:
        for v in o.data.vertices:
            co = o.matrix_world @ v.co
            xs.append(co.x)
            ys.append(co.y)
            zs.append(co.z)

    min_x, max_x = min(xs), max(xs)
    min_y, max_y = min(ys), max(ys)
    min_z, max_z = min(zs), max(zs)
    h = max(1e-3, max_z - min_z)
    w = max(max_x - min_x, max_y - min_y, 1e-3)

    if focus_z_frac is not None:
        fz0 = min_z + h * focus_z_frac[0]
        fz1 = min_z + h * focus_z_frac[1]
        center = Vector((0.5 * (min_x + max_x), 0.5 * (min_y + max_y), 0.5 * (fz0 + fz1)))
        span = max(fz1 - fz0, w * 1.15)
    else:
        center = Vector((0.5 * (min_x + max_x), 0.5 * (min_y + max_y), 0.5 * (min_z + max_z)))
        span = max(h, w)

    # Dark stone pedestal floor
    bpy.ops.mesh.primitive_plane_add(size=max(w, h) * 8.0, location=(0, 0, min_z - 0.002))
    floor = bpy.context.active_object
    fmat = bpy.data.materials.new("PreviewFloor")
    bsdf = fmat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (0.04, 0.045, 0.055, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.65
    floor.data.materials.append(fmat)

    # Dark moody night world
    world = bpy.data.worlds.new("PreviewWorld")
    scene.world = world
    bg = world.node_tree.nodes.get("Background")
    bg.inputs["Color"].default_value = (0.014, 0.018, 0.028, 1.0)
    bg.inputs["Strength"].default_value = 0.25

    # Raking silver moonlight key (reveals normal map, cracks, carvings!)
    key_data = bpy.data.lights.new("MoonKey", type="SUN")
    key_data.color = (0.86, 0.90, 1.0)
    key_data.energy = 4.2
    key_data.angle = math.radians(2.2)
    key_obj = bpy.data.objects.new("MoonKey", key_data)
    key_dir = Vector((-0.65, -0.45, 0.62)).normalized()
    key_obj.rotation_euler = (-key_dir).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(key_obj)

    # Subtle cool grazing rim opposite key so carved silhouettes pop
    rim_data = bpy.data.lights.new("ColdRim", type="AREA")
    rim_data.color = (0.55, 0.72, 1.0)
    rim_data.energy = span * span * 28.0
    rim_data.size = span * 0.9
    rim_obj = bpy.data.objects.new("ColdRim", rim_data)
    rim_pos = center + Vector((span * 1.4, span * 1.2, span * 0.6))
    rim_obj.location = rim_pos
    rim_obj.rotation_euler = (center - rim_pos).normalized().to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(rim_obj)

    # Soft low bounce from below (marble courtyard bounce)
    fill_data = bpy.data.lights.new("MarbleFill", type="AREA")
    fill_data.color = (0.72, 0.78, 0.90)
    fill_data.energy = span * span * 8.0
    fill_data.size = span * 1.4
    fill_obj = bpy.data.objects.new("MarbleFill", fill_data)
    fill_pos = center + Vector((span * 0.4, -span * 1.6, -span * 0.2))
    fill_obj.location = fill_pos
    fill_obj.rotation_euler = (center - fill_pos).normalized().to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(fill_obj)

    # Camera framed cleanly around span
    cam_data = bpy.data.cameras.new("PreviewCam")
    cam_data.sensor_fit = "VERTICAL"
    cam_data.lens_unit = "FOV"
    cam_data.angle = math.radians(fov_deg)
    cam_obj = bpy.data.objects.new("PreviewCam", cam_data)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    dist = (span * 0.58) / math.tan(math.radians(fov_deg * 0.5))
    az = math.radians(azimuth_deg)
    el = math.radians(elevation_deg)
    cam_offset = Vector((
        math.sin(az) * math.cos(el),
        -math.cos(az) * math.cos(el),
        math.sin(el),
    )) * dist
    cam_obj.location = center + cam_offset
    cam_obj.rotation_euler = (center - cam_obj.location).normalized().to_track_quat("-Z", "Y").to_euler()

    # Strictly Cycles CPU + CPU OpenImageDenoise + AgX (ZERO Metal GPU / EEVEE in preview!)
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = "OPENIMAGEDENOISE"
    scene.cycles.denoising_input_passes = "RGB_ALBEDO_NORMAL"
    if hasattr(scene.cycles, "denoising_use_gpu"):
        scene.cycles.denoising_use_gpu = False

    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
    scene.view_settings.exposure = 0.25

    scene.render.resolution_x = res
    scene.render.resolution_y = res
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = str(out_png)
    bpy.ops.render.render(write_still=True)
    print(f"[preview] Rendered {out_png}", flush=True)
    return out_png
