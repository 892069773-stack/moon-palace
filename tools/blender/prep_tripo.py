#!/usr/bin/env python3
"""
Tripo GLB Preparation Pipeline — 广寒 · 月下宫殿
================================================
Cleans, orients, grounds, merges, decimates, and optionally downscales textures
for raw Tripo3D GLBs so you never need to spend paid Tripo credits on retopo/decimate.

Usage (headless Blender 5.2.1 LTS):
  /Applications/Blender.app/Contents/MacOS/Blender -b --python tools/blender/prep_tripo.py -- moon_goddess
  /Applications/Blender.app/Contents/MacOS/Blender -b --python tools/blender/prep_tripo.py -- --all
  /Applications/Blender.app/Contents/MacOS/Blender -b --python tools/blender/prep_tripo.py -- \
      --input public/models/raw/petrified_01.glb --output public/models/petrified_01.glb --faces 6000 --max-tex 2048
"""

import argparse
import fnmatch
import math
import os
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

REPO_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_RAW_DIR = REPO_ROOT / "public" / "models" / "raw"
DEFAULT_OUT_DIR = REPO_ROOT / "public" / "models"

# Default target triangle budgets by model stem / glob pattern
FACE_BUDGET_PRESETS = [
    ("moon_goddess", 60000),
    ("moon_god", 60000),
    ("bearer", 4000),
    ("bearer_*", 4000),
    ("petrified_*", 6000),
    ("petrified", 6000),
]
DEFAULT_FALLBACK_FACES = 12000

# Rotation around Blender Z-up needed so output faces glTF -Z (Blender +Y).
# Note: glTF +Z imports as Blender -Y; glTF -Z is Blender +Y; glTF +X is Blender +X.
FACING_TO_Z_DEG = {
    "+Z": 180.0,  # Standard Tripo / glTF 2.0 (+Z front) -> flip 180° to -Z
    "-Z": 0.0,    # Already facing -Z
    "+X": 90.0,   # Facing +X -> turn +90° CCW around Z -> Blender +Y (glTF -Z)
    "-X": -90.0,  # Facing -X -> turn -90° CW around Z -> Blender +Y (glTF -Z)
}


def resolve_default_faces(stem: str) -> int:
    low = stem.lower()
    for pattern, count in FACE_BUDGET_PRESETS:
        if fnmatch.fnmatch(low, pattern):
            return count
    return DEFAULT_FALLBACK_FACES


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def mesh_triangle_count(mesh_data) -> int:
    return sum(max(1, len(p.vertices) - 2) for p in mesh_data.polygons)


def world_bounds(obj):
    mat = obj.matrix_world
    xs, ys, zs = [], [], []
    for v in obj.data.vertices:
        co = mat @ v.co
        xs.append(co.x)
        ys.append(co.y)
        zs.append(co.z)
    if not xs:
        return (0.0, 0.0, 0.0, 0.0, 0.0, 0.0)
    return (min(xs), max(xs), min(ys), max(ys), min(zs), max(zs))


def ensure_object_mode():
    if bpy.context.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")


def collect_used_images(obj):
    images = set()
    for slot in obj.material_slots:
        mat = slot.material
        if not mat or not mat.node_tree:
            continue
        for node in mat.node_tree.nodes:
            if node.type == "TEX_IMAGE" and node.image is not None:
                images.add(node.image)
    return images


def downscale_textures(obj, max_size: int):
    report = []
    if max_size <= 0:
        return report
    for img in sorted(collect_used_images(obj), key=lambda im: im.name):
        w, h = img.size[0], img.size[1]
        if w <= 0 or h <= 0:
            continue
        longest = max(w, h)
        if longest <= max_size:
            report.append((img.name, (w, h), (w, h)))
            continue
        scale = max_size / float(longest)
        new_w = max(4, int(round(w * scale)))
        new_h = max(4, int(round(h * scale)))
        # Keep even dimensions for GPU/compression friendliness
        new_w = max(4, new_w - (new_w % 2))
        new_h = max(4, new_h - (new_h % 2))
        # Ensure pixel buffer is loaded before resizing
        _ = len(img.pixels)
        img.scale(new_w, new_h)
        try:
            img.pack()
        except RuntimeError:
            pass
        report.append((img.name, (w, h), (new_w, new_h)))
    return report


def prep_single(
    input_path: Path,
    output_path: Path,
    target_faces: int | None,
    source_facing: str,
    yaw_deg: float,
    target_height: float | None,
    max_tex: int,
    weld_dist: float,
    sharp_angle_deg: float | None,
    jpeg_fallback: bool,
):
    if not input_path.exists():
        raise FileNotFoundError(f"Input GLB not found: {input_path}")

    stem = output_path.stem
    budget = target_faces if target_faces is not None else resolve_default_faces(stem)

    clear_scene()
    bpy.ops.import_scene.gltf(
        filepath=str(input_path),
        import_pack_images=True,
    )

    mesh_objs = [o for o in bpy.context.scene.objects if o.type == "MESH" and len(o.data.vertices) > 0]
    if not mesh_objs:
        raise RuntimeError(f"No mesh objects found in {input_path}")

    # Bake modifiers & unparent keeping world transforms; make mesh data single-user
    depsgraph = bpy.context.evaluated_depsgraph_get()
    prepared_objs = []
    for o in mesh_objs:
        eval_obj = o.evaluated_get(depsgraph)
        new_mesh = bpy.data.meshes.new_from_object(
            eval_obj,
            preserve_all_data_layers=True,
            depsgraph=depsgraph,
        )
        new_obj = bpy.data.objects.new(o.name + "_baked", new_mesh)
        new_obj.matrix_world = o.matrix_world.copy()
        bpy.context.collection.objects.link(new_obj)
        prepared_objs.append(new_obj)

    # Remove original imported objects (armatures, empties, unbaked meshes, cameras, lights)
    for o in list(bpy.context.scene.objects):
        if o not in prepared_objs:
            bpy.data.objects.remove(o, do_unlink=True)

    # Apply world transforms to every baked mesh object
    ensure_object_mode()
    bpy.ops.object.select_all(action="DESELECT")
    for o in prepared_objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = prepared_objs[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # Merge into a single mesh object
    if len(prepared_objs) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = stem
    obj.data.name = stem

    tris_in = mesh_triangle_count(obj.data)
    polys_in = len(obj.data.polygons)

    # Clean geometry with bmesh: remove duplicate verts & degenerate faces while preserving UVs
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    if weld_dist > 0.0:
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=weld_dist)
    bmesh.ops.dissolve_degenerate(bm, dist=1e-6, edges=bm.edges)

    # Rotate to face glTF -Z (Blender +Y) + user yaw override
    total_z_deg = FACING_TO_Z_DEG[source_facing] + yaw_deg
    if abs(total_z_deg) > 1e-5:
        rot_mat = Euler((0.0, 0.0, math.radians(total_z_deg)), "XYZ").to_matrix().to_4x4()
        bmesh.ops.transform(bm, matrix=rot_mat, verts=bm.verts)

    # Center X & Blender-Y (= glTF Z), place feet/base at Blender-Z = 0 (= glTF Y = 0)
    bm.verts.ensure_lookup_table()
    xs = [v.co.x for v in bm.verts]
    ys = [v.co.y for v in bm.verts]
    zs = [v.co.z for v in bm.verts]
    min_x, max_x = min(xs), max(xs)
    min_y, max_y = min(ys), max(ys)
    min_z, max_z = min(zs), max(zs)

    cx = 0.5 * (min_x + max_x)
    cy = 0.5 * (min_y + max_y)
    shift = Matrix.Translation(Vector((-cx, -cy, -min_z)))
    bmesh.ops.transform(bm, matrix=shift, verts=bm.verts)

    # Optional uniform scale to requested height (feet stay pinned at Z=0)
    height = max_z - min_z
    if target_height is not None and target_height > 0.0 and height > 1e-6:
        s = target_height / height
        bmesh.ops.scale(bm, vec=Vector((s, s, s)), verts=bm.verts)

    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()

    # Decimate to target face (triangle) budget if above target
    tris_pre_dec = mesh_triangle_count(obj.data)
    if budget > 0 and tris_pre_dec > budget:
        for pass_idx in range(2):
            cur_tris = mesh_triangle_count(obj.data)
            if cur_tris <= int(budget * 1.02):
                break
            ratio = max(0.005, min(1.0, float(budget) / float(cur_tris)))
            mod = obj.modifiers.new(name=f"Decimate_{pass_idx}", type="DECIMATE")
            mod.decimate_type = "COLLAPSE"
            mod.ratio = ratio
            mod.use_collapse_triangulate = True
            bpy.context.view_layer.objects.active = obj
            bpy.ops.object.modifier_apply(modifier=mod.name)

    # Clean normals: clear stale custom split normals, recalc outward winding, smooth shade
    bpy.context.view_layer.objects.active = obj
    if obj.data.has_custom_normals:
        bpy.ops.mesh.customdata_custom_splitnormals_clear()

    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(obj.data)
    bm.free()

    if sharp_angle_deg is not None:
        # Smooth faces, mark hard edges above sharp_angle_deg
        obj.data.polygons.foreach_set("use_smooth", [True] * len(obj.data.polygons))
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        thresh = math.radians(sharp_angle_deg)
        for edge in bm.edges:
            if len(edge.link_faces) == 2:
                edge.smooth = edge.calc_face_angle(0.0) <= thresh
        bm.to_mesh(obj.data)
        bm.free()
    else:
        obj.data.polygons.foreach_set("use_smooth", [True] * len(obj.data.polygons))

    # Re-pin base strictly at z=0 in case decimation moved the lowest vertex slightly
    min_x, max_x, min_y, max_y, min_z, max_z = world_bounds(obj)
    if abs(min_z) > 1e-6 or abs(0.5 * (min_x + max_x)) > 1e-5 or abs(0.5 * (min_y + max_y)) > 1e-5:
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        cx = 0.5 * (min_x + max_x)
        cy = 0.5 * (min_y + max_y)
        bmesh.ops.transform(bm, matrix=Matrix.Translation(Vector((-cx, -cy, -min_z))), verts=bm.verts)
        bm.to_mesh(obj.data)
        bm.free()

    obj.data.update()

    # Optional texture downscale (default 2048px)
    tex_report = downscale_textures(obj, max_tex)

    # Export clean Y-up GLB
    output_path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj

    img_fmt = "JPEG" if jpeg_fallback else "AUTO"
    bpy.ops.export_scene.gltf(
        filepath=str(output_path),
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_image_format=img_fmt,
        export_jpeg_quality=88,
        use_selection=True,
    )

    tris_out = mesh_triangle_count(obj.data)
    bmin_x, bmax_x, bmin_y, bmax_y, bmin_z, bmax_z = world_bounds(obj)
    # Report bounds in glTF Y-up space: glTF X = Bl X, glTF Y = Bl Z, glTF Z = -Bl Y
    gltf_min = (bmin_x, bmin_z, -bmax_y)
    gltf_max = (bmax_x, bmax_z, -bmin_y)
    in_kb = input_path.stat().st_size / 1024.0
    out_kb = output_path.stat().st_size / 1024.0

    print("============================================================")
    print(f"[prep_tripo] {input_path.name} -> {output_path}")
    print(f"  Merged meshes : {len(prepared_objs)} -> 1 ({obj.name})")
    print(f"  Triangles     : {tris_in:,} (polys {polys_in:,}) -> {tris_out:,} (target {budget:,})")
    print(f"  Orientation   : source {source_facing} + yaw {yaw_deg:+.1f}° -> forward -Z (Y-up)")
    print(
        f"  glTF BBox (m) : X[{gltf_min[0]:+.3f}, {gltf_max[0]:+.3f}] "
        f"Y[{gltf_min[1]:+.3f}, {gltf_max[1]:+.3f}] "
        f"Z[{gltf_min[2]:+.3f}, {gltf_max[2]:+.3f}]"
    )
    print(
        f"  Dimensions (m): W={gltf_max[0]-gltf_min[0]:.3f} "
        f"H={gltf_max[1]-gltf_min[1]:.3f} D={gltf_max[2]-gltf_min[2]:.3f}"
    )
    if tex_report:
        for name, old_sz, new_sz in tex_report:
            tag = "downscaled" if old_sz != new_sz else "kept"
            print(f"  Texture       : {name} {old_sz[0]}x{old_sz[1]} -> {new_sz[0]}x{new_sz[1]} ({tag})")
    else:
        print("  Texture       : (none)")
    print(f"  File size     : {in_kb:.1f} KB -> {out_kb:.1f} KB")
    print("============================================================")


def parse_args():
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []

    p = argparse.ArgumentParser(
        description="Clean, orient (-Z forward, Y-up, y=0 base), merge, decimate and downscale Tripo GLBs."
    )
    p.add_argument(
        "name",
        nargs="?",
        help="Model name (looks for public/models/raw/<name>.glb -> public/models/<name>.glb).",
    )
    p.add_argument("--input", "-i", type=Path, help="Explicit input raw GLB path.")
    p.add_argument("--output", "-o", type=Path, help="Explicit output GLB path.")
    p.add_argument(
        "--all",
        action="store_true",
        help="Batch-process every *.glb in public/models/raw/ -> public/models/.",
    )
    p.add_argument(
        "--faces",
        "-f",
        type=int,
        default=None,
        help="Target triangle count (default auto: moon_goddess/moon_god 60k, bearer 4k, petrified_* 6k).",
    )
    p.add_argument(
        "--source-facing",
        choices=["+Z", "-Z", "+X", "-X"],
        default="+Z",
        help="Direction the raw model faces in glTF space (Tripo default: +Z). Rotated to -Z.",
    )
    p.add_argument(
        "--yaw",
        type=float,
        default=0.0,
        help="Additional yaw rotation in degrees around vertical Y-up axis (CCW).",
    )
    p.add_argument(
        "--height",
        type=float,
        default=None,
        help="Optional target height in metres (uniform scale, feet kept at y=0).",
    )
    p.add_argument(
        "--max-tex",
        type=int,
        default=2048,
        help="Max texture dimension in pixels (default: 2048; 0 to disable downscaling).",
    )
    p.add_argument(
        "--weld",
        type=float,
        default=1e-5,
        help="Vertex merge distance before decimation in metres (default: 1e-5; 0 to skip).",
    )
    p.add_argument(
        "--sharp-angle",
        type=float,
        default=None,
        help="Optional angle in degrees above which edges stay sharp (default: full smooth shading).",
    )
    p.add_argument(
        "--jpeg",
        action="store_true",
        help="Encode non-alpha textures as JPEG (smaller GLB for web).",
    )
    return p.parse_args(argv)


def main():
    args = parse_args()

    if args.all:
        if not DEFAULT_RAW_DIR.exists():
            print(f"[prep_tripo] No raw directory found at {DEFAULT_RAW_DIR}")
            return
        files = sorted(DEFAULT_RAW_DIR.glob("*.glb"))
        if not files:
            print(f"[prep_tripo] No .glb files found in {DEFAULT_RAW_DIR}")
            return
        for raw_glb in files:
            out_glb = DEFAULT_OUT_DIR / raw_glb.name
            prep_single(
                input_path=raw_glb,
                output_path=out_glb,
                target_faces=args.faces,
                source_facing=args.source_facing,
                yaw_deg=args.yaw,
                target_height=args.height,
                max_tex=args.max_tex,
                weld_dist=args.weld,
                sharp_angle_deg=args.sharp_angle,
                jpeg_fallback=args.jpeg,
            )
        return

    if args.input:
        in_path = args.input.resolve()
        out_path = args.output.resolve() if args.output else (DEFAULT_OUT_DIR / in_path.name)
    elif args.name:
        stem = args.name[:-4] if args.name.endswith(".glb") else args.name
        in_path = DEFAULT_RAW_DIR / f"{stem}.glb"
        out_path = args.output.resolve() if args.output else (DEFAULT_OUT_DIR / f"{stem}.glb")
    else:
        raise SystemExit("Provide a model name, --input <path>, or --all. Run with --help for usage.")

    prep_single(
        input_path=in_path,
        output_path=out_path,
        target_faces=args.faces,
        source_facing=args.source_facing,
        yaw_deg=args.yaw,
        target_height=args.height,
        max_tex=args.max_tex,
        weld_dist=args.weld,
        sharp_angle_deg=args.sharp_angle,
        jpeg_fallback=args.jpeg,
    )


if __name__ == "__main__":
    main()
