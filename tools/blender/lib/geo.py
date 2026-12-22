"""
Shared V2 High-Detail Geometry, Sculpting, Retopo & UV Helpers — 广寒 · 月下宫殿
================================================================================
Provides reusable Blender 5.2 bmesh/modifier building blocks so every zone script
can construct rich high-poly architecture/props with bevels, mouldings, radial
carvings, displacement, and edge chipping — then produce clean UV'd low-poly meshes.

Coordinate convention inside Blender (Z-up):
  - Asset base/feet sit at Blender Z = 0.0  (exports to glTF Y = 0.0)
  - Centered around X = 0.0, Y = 0.0        (exports to glTF X = 0, Z = 0)
  - Asset front faces Blender +Y            (exports to glTF -Z)
"""

import math
import random

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector, noise


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def ensure_object_mode():
    if bpy.context.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")


def link_object(obj, collection=None):
    col = collection or bpy.context.scene.collection
    if obj.name not in col.objects:
        col.objects.link(obj)
    return obj


def new_collection(name: str):
    col = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(col)
    return col


def assign_material(obj, mat):
    if obj.data.materials:
        obj.data.materials[0] = mat
    else:
        obj.data.materials.append(mat)
    return obj


def apply_transforms(obj, location=True, rotation=True, scale=True):
    ensure_object_mode()
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=location, rotation=rotation, scale=scale)
    return obj


def bake_modifiers(obj):
    """Evaluate all modifiers cleanly onto obj's mesh datablock and clear modifier stack."""
    ensure_object_mode()
    deps = bpy.context.evaluated_depsgraph_get()
    eval_obj = obj.evaluated_get(deps)
    new_mesh = bpy.data.meshes.new_from_object(eval_obj, preserve_all_data_layers=True, depsgraph=deps)
    old_mesh = obj.data
    obj.modifiers.clear()
    obj.data = new_mesh
    if old_mesh.users == 0:
        bpy.data.meshes.remove(old_mesh)
    return obj


def shade_smooth_auto(obj, angle_deg: float = 38.0):
    """Smooth-shade faces and mark sharp edges above angle_deg (Blender 5.2 compatible)."""
    mesh = obj.data
    if not mesh.polygons:
        return obj
    mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    bm = bmesh.new()
    bm.from_mesh(mesh)
    thresh = math.radians(angle_deg)
    for e in bm.edges:
        if len(e.link_faces) == 2:
            e.smooth = e.calc_face_angle(0.0) <= thresh
        else:
            e.smooth = False
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    return obj


def recalc_normals(obj):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    return obj


def add_bevel(obj, width: float = 0.015, segments: int = 3, angle_deg: float = 30.0, clamp: bool = True, apply: bool = False):
    mod = obj.modifiers.new(name="Bevel", type="BEVEL")
    mod.width = width
    mod.segments = segments
    mod.limit_method = "ANGLE"
    mod.angle_limit = math.radians(angle_deg)
    mod.use_clamp_overlap = clamp
    mod.miter_outer = "MITER_ARC"
    if apply:
        bake_modifiers(obj)
    return obj


def add_subsurf(obj, levels: int = 2, simple: bool = False, apply: bool = False):
    mod = obj.modifiers.new(name="Subsurf", type="SUBSURF")
    mod.subdivision_type = "SIMPLE" if simple else "CATMULL_CLARK"
    mod.levels = levels
    mod.render_levels = levels
    if apply:
        bake_modifiers(obj)
    return obj


def displace_procedural(
    obj,
    strength: float = 0.012,
    scale: float = 0.35,
    tex_type: str = "CLOUDS",
    midlevel: float = 0.5,
    noise_depth: int = 4,
    direction: str = "NORMAL",
    apply: bool = False,
):
    """Add real 3D sculptural surface relief/erosion using Blender's procedural Displace modifier."""
    tex_name = f"DispTex_{obj.name}_{tex_type}_{scale:.3f}"
    tex = bpy.data.textures.new(name=tex_name, type=tex_type)
    if hasattr(tex, "noise_scale"):
        tex.noise_scale = scale
    if hasattr(tex, "noise_depth"):
        tex.noise_depth = noise_depth
    mod = obj.modifiers.new(name="Displace", type="DISPLACE")
    mod.texture = tex
    mod.texture_coords = "OBJECT"
    mod.strength = strength
    mod.mid_level = midlevel
    mod.direction = direction
    if apply:
        bake_modifiers(obj)
    return obj


def boolean_carve(target, cutter, operation: str = "DIFFERENCE", delete_cutter: bool = True, solver: str = "EXACT"):
    """Carve recesses, reliefs, or mortises into target using cutter object."""
    ensure_object_mode()
    mod = target.modifiers.new(name="CarveBool", type="BOOLEAN")
    mod.operation = operation
    mod.object = cutter
    try:
        mod.solver = solver
    except Exception:
        pass
    bake_modifiers(target)
    if delete_cutter and cutter.name in bpy.data.objects:
        bpy.data.objects.remove(cutter, do_unlink=True)
    return target


def chip_edges(obj, strength: float = 0.014, scale: float = 2.8, sharp_angle_deg: float = 42.0, seed: int = 0):
    """Organic stone edge chipping: displaces vertices along sharp arrises inward/jaggedly for ancient masonry feel."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.verts.ensure_lookup_table()
    bm.normal_update()

    thresh = math.radians(sharp_angle_deg)
    offset = Vector((seed * 13.7, seed * 7.3, seed * 3.1))

    # Weight each vertex by max sharp dihedral angle of incident edges
    for v in bm.verts:
        max_ang = 0.0
        for e in v.link_edges:
            if len(e.link_faces) == 2:
                ang = e.calc_face_angle(0.0)
                if ang > max_ang:
                    max_ang = ang
        if max_ang < thresh:
            continue
        p = v.co * scale + offset
        n1 = noise.noise(p)
        n2 = noise.noise(p * 2.7 + Vector((4.1, -2.3, 1.9)))
        # Only chip where noise spikes -> sporadic authentic stone chips, not uniform wobble
        chip = max(0.0, n1 + 0.45 * n2 - 0.18)
        if chip > 0.0:
            edge_w = min(1.0, (max_ang - thresh) / math.radians(45.0))
            v.co -= v.normal * (chip * strength * edge_w)

    bm.normal_update()
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    return obj


def lathe_profile(
    name: str,
    points_rz: list[tuple[float, float]],
    segments: int = 48,
    cap_bottom: bool = True,
    cap_top: bool = True,
    collection=None,
    mat=None,
):
    """
    Revolve a 2D (radius, z) profile around the Blender Z axis.
    Ideal for entasis columns, lotus pedestals, finials, cauldrons, incense burners, lanterns.
    """
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()

    rings = []
    for r, z in points_rz:
        ring = []
        rr = max(1e-5, float(r))
        for s in range(segments):
            ang = (2.0 * math.pi * s) / segments
            v = bm.verts.new((rr * math.cos(ang), rr * math.sin(ang), float(z)))
            ring.append(v)
        rings.append(ring)

    for ri in range(len(rings) - 1):
        r0 = rings[ri]
        r1 = rings[ri + 1]
        for s in range(segments):
            sn = (s + 1) % segments
            bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))

    if cap_bottom and rings and points_rz[0][0] > 1e-4:
        c_bot = bm.verts.new((0.0, 0.0, float(points_rz[0][1])))
        r0 = rings[0]
        for s in range(segments):
            sn = (s + 1) % segments
            bm.faces.new((r0[sn], r0[s], c_bot))

    if cap_top and rings and points_rz[-1][0] > 1e-4:
        c_top = bm.verts.new((0.0, 0.0, float(points_rz[-1][1])))
        rt = rings[-1]
        for s in range(segments):
            sn = (s + 1) % segments
            bm.faces.new((rt[s], rt[sn], c_top))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    link_object(obj, collection)
    if mat is not None:
        assign_material(obj, mat)
    shade_smooth_auto(obj, 38.0)
    return obj


def sweep_profile(
    name: str,
    profile_xy: list[tuple[float, float]],
    path_pts: list[tuple[float, float, float]],
    closed_profile: bool = True,
    cap_ends: bool = True,
    collection=None,
    mat=None,
):
    """Sweep a 2D cross-section along a 3D polyline using parallel-transport frames (zero twist)."""
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    pts = [Vector(p) for p in path_pts]
    n_path = len(pts)
    n_prof = len(profile_xy)
    if n_path < 2 or n_prof < 2:
        raise ValueError("sweep_profile needs >=2 path points and >=2 profile points")

    tangents = []
    for i in range(n_path):
        if i == 0:
            t = (pts[1] - pts[0]).normalized()
        elif i == n_path - 1:
            t = (pts[-1] - pts[-2]).normalized()
        else:
            t = (pts[i + 1] - pts[i - 1]).normalized()
        tangents.append(t)

    # Initial frame
    t0 = tangents[0]
    up = Vector((0, 0, 1)) if abs(t0.dot(Vector((0, 0, 1)))) < 0.95 else Vector((1, 0, 0))
    right = t0.cross(up).normalized()
    up = right.cross(t0).normalized()

    rings = []
    for i, p in enumerate(pts):
        if i > 0:
            rot = tangents[i - 1].rotation_difference(tangents[i])
            right = (rot @ right).normalized()
            up = (rot @ up).normalized()
        ring = []
        for px, py in profile_xy:
            co = p + right * px + up * py
            ring.append(bm.verts.new(co))
        rings.append(ring)

    seg_count = n_prof if closed_profile else n_prof - 1
    for i in range(n_path - 1):
        r0, r1 = rings[i], rings[i + 1]
        for j in range(seg_count):
            jn = (j + 1) % n_prof
            bm.faces.new((r0[j], r0[jn], r1[jn], r1[j]))

    if cap_ends and closed_profile:
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    link_object(obj, collection)
    if mat is not None:
        assign_material(obj, mat)
    shade_smooth_auto(obj, 38.0)
    return obj


def make_bevelled_box(
    name: str,
    size_xyz: tuple[float, float, float],
    center: tuple[float, float, float] = (0.0, 0.0, 0.0),
    bevel_width: float = 0.02,
    bevel_segments: int = 3,
    subdiv_cuts: int = 0,
    collection=None,
    mat=None,
):
    """Create a clean bevelled architectural stone/timber block with optional surface grid subdivision for sculpting."""
    sx, sy, sz = size_xyz
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Diagonal((sx, sy, sz, 1.0)))
    if subdiv_cuts > 0:
        bmesh.ops.subdivide_edges(bm, edges=bm.edges, cuts=subdiv_cuts, use_grid_fill=True)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    obj.location = Vector(center)
    link_object(obj, collection)
    if mat is not None:
        assign_material(obj, mat)
    if bevel_width > 0.0:
        add_bevel(obj, width=bevel_width, segments=bevel_segments, apply=True)
    shade_smooth_auto(obj, 35.0)
    return obj


def radial_array(obj, count: int, axis: str = "Z", center: tuple[float, float, float] = (0.0, 0.0, 0.0), merge: bool = True):
    """Clone `obj` radially around `axis` `count` times (for lotus petals, rivets, carved beads, octagonal tiers)."""
    ensure_object_mode()
    bake_modifiers(obj)
    apply_transforms(obj)
    c = Vector(center)
    clones = [obj]
    for i in range(1, count):
        ang = (2.0 * math.pi * i) / count
        rot = Matrix.Rotation(ang, 4, axis)
        xform = Matrix.Translation(c) @ rot @ Matrix.Translation(-c)
        dup = obj.copy()
        dup.data = obj.data.copy()
        dup.data.transform(xform)
        link_object(dup, obj.users_collection[0] if obj.users_collection else None)
        clones.append(dup)
    if merge:
        return join_objects(clones, name=obj.name)
    return clones


def join_objects(objs: list, name: str = "JoinedMesh"):
    """Bake modifiers, apply transforms, and join multiple mesh objects into one cleanly."""
    valid = [o for o in objs if o is not None and o.type == "MESH"]
    if not valid:
        raise ValueError("join_objects: no valid mesh objects provided")
    ensure_object_mode()
    for o in valid:
        bake_modifiers(o)
        apply_transforms(o)
    if len(valid) == 1:
        valid[0].name = name
        valid[0].data.name = name
        return valid[0]
    bpy.ops.object.select_all(action="DESELECT")
    for o in valid:
        o.select_set(True)
    bpy.context.view_layer.objects.active = valid[0]
    bpy.ops.object.join()
    out = bpy.context.view_layer.objects.active
    out.name = name
    out.data.name = name
    return out


def mesh_tri_count(obj) -> int:
    return sum(max(1, len(p.vertices) - 2) for p in obj.data.polygons)


def make_lowpoly_copy(
    high_obj,
    target_tris: int,
    name: str | None = None,
    weld_dist: float = 5e-4,
    smooth_angle_deg: float = 42.0,
    collection=None,
):
    """
    Create a clean game-ready low-poly mesh from a high-poly mesh (or list of high-poly meshes)
    by duplicating, welding micro-seams, collapsing to target_tris, and recalculating normals.
    """
    if isinstance(high_obj, (list, tuple)):
        copies = []
        for h in high_obj:
            dup = h.copy()
            dup.data = h.data.copy()
            link_object(dup, collection)
            bake_modifiers(dup)
            apply_transforms(dup)
            copies.append(dup)
        low = join_objects(copies, name=name or "LowPoly")
    else:
        low = high_obj.copy()
        low.data = high_obj.data.copy()
        link_object(low, collection)
        bake_modifiers(low)
        apply_transforms(low)
        low.name = name or (high_obj.name + "_low")
        low.data.name = low.name

    # Clear materials on low-poly (will receive baked PBR material)
    low.data.materials.clear()

    # Weld close vertices and remove degenerates
    bm = bmesh.new()
    bm.from_mesh(low.data)
    if weld_dist > 0.0:
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=weld_dist)
    bmesh.ops.dissolve_degenerate(bm, dist=1e-6, edges=bm.edges)
    bm.to_mesh(low.data)
    bm.free()
    low.data.update()

    # Collapse decimate cleanly in up to 2 passes to hit target_tris
    cur = mesh_tri_count(low)
    if target_tris > 0 and cur > target_tris:
        for idx in range(2):
            cur = mesh_tri_count(low)
            if cur <= int(target_tris * 1.04):
                break
            ratio = max(0.004, min(1.0, float(target_tris) / float(cur)))
            mod = low.modifiers.new(name=f"Decimate_{idx}", type="DECIMATE")
            mod.decimate_type = "COLLAPSE"
            mod.ratio = ratio
            mod.use_collapse_triangulate = True
            bake_modifiers(low)

    recalc_normals(low)
    shade_smooth_auto(low, smooth_angle_deg)
    return low


def smart_uv_unwrap(obj, angle_deg: float = 64.0, island_margin: float = 0.015, method: str = "SMART"):
    """Unwrap low-poly mesh into clean non-overlapping [0,1] UV space ready for high->low baking."""
    ensure_object_mode()
    if not obj.data.uv_layers:
        obj.data.uv_layers.new(name="UVMap")
    obj.data.uv_layers.active_index = 0

    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    if method.upper() == "LIGHTMAP":
        bpy.ops.uv.lightmap_pack(PREF_PACK_IN_ONE=True, PREF_MARGIN_DIV=0.25)
    else:
        bpy.ops.uv.smart_project(
            angle_limit=math.radians(angle_deg),
            island_margin=island_margin,
            area_weight=0.0,
            correct_aspect=True,
            scale_to_bounds=True,
        )
    bpy.ops.object.mode_set(mode="OBJECT")
    return obj


def normalize_asset(objs, center_xz: bool = True, ground_y: bool = True):
    """Shift a set of objects together so X/Y (glTF X/Z) are centered at 0 and min Z (glTF Y) sits at 0.0."""
    if not isinstance(objs, (list, tuple)):
        objs = [objs]
    xs, ys, zs = [], [], []
    for o in objs:
        if o.type != "MESH":
            continue
        m = o.matrix_world
        for v in o.data.vertices:
            co = m @ v.co
            xs.append(co.x)
            ys.append(co.y)
            zs.append(co.z)
    if not xs:
        return Vector((0, 0, 0))
    dx = -0.5 * (min(xs) + max(xs)) if center_xz else 0.0
    dy = -0.5 * (min(ys) + max(ys)) if center_xz else 0.0
    dz = -min(zs) if ground_y else 0.0
    shift = Vector((dx, dy, dz))
    if shift.length > 1e-6:
        mat_t = Matrix.Translation(shift)
        for o in objs:
            if o.type == "MESH":
                o.data.transform(mat_t)
                o.data.update()
    return shift
