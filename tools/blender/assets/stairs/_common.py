"""
Shared Blender 5.2.1 High-to-Low PBR Asset Sculpting, Baking & GLB Export Library
for @stairs (tools/blender/assets/stairs/_common.py).

Produces clean, game-ready GLBs in public/assets/stairs/<name>.glb with:
  - Baked BaseColor (sRGB PNG) using high-poly Pointiness edge wear + AO crevice grime
  - Baked Tangent-Space Normal Map (OpenGL +Y, Non-Color PNG)
  - Packed ORM Texture (R=AO, G=Roughness, B=Metallic, Non-Color PNG) wired to
    Blender's official 'glTF Material Output' Occlusion socket so Three.js GLTFLoader
    automatically binds map + normalMap + aoMap + roughnessMap + metalnessMap!
  - Coordinates: Blender Z-up, -Y forward -> glTF Y-up, +Z forward (Three.js compatible).
"""
import os
import sys
import math
import time
import bmesh
import bpy
import numpy as np
from mathutils import Vector, Matrix, Euler

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "..", ".."))
OUT_DIR = os.path.join(REPO_ROOT, "public", "assets", "stairs")


def reset_scene(use_gpu=False):
    """Clear Blender scene cleanly, acquire exclusive OS Blender lock, and force CPU Cycles."""
    tools_blender_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
    if tools_blender_dir not in sys.path:
        sys.path.insert(0, tools_blender_dir)
    from lib.lock import acquire_process_blender_lock
    acquire_process_blender_lock()

    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.use_denoising = False
    scene.cycles.max_bounces = 2
    scene.cycles.diffuse_bounces = 1
    scene.cycles.glossy_bounces = 0
    scene.cycles.transmission_bounces = 0
    scene.cycles.volume_bounces = 0
    scene.cycles.transparent_max_bounces = 2
    scene.cycles.caustics_reflective = False
    scene.cycles.caustics_refractive = False
    return scene


def link_obj(obj):
    if obj.name not in bpy.context.scene.collection.objects:
        bpy.context.scene.collection.objects.link(obj)
    return obj


def set_smooth(obj, smooth=True):
    mesh = obj.data
    n = len(mesh.polygons)
    if n > 0:
        mesh.polygons.foreach_set("use_smooth", [smooth] * n)
    mesh.update()


def apply_all_modifiers(obj):
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    for mod in list(obj.modifiers):
        try:
            bpy.ops.object.modifier_apply(modifier=mod.name)
        except Exception as e:
            print(f"[warn] modifier {mod.name} failed: {e}")


def join_objects(objs, name="Merged"):
    objs = [o for o in objs if o is not None]
    if not objs:
        raise ValueError("join_objects called with empty list")
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        link_obj(o)
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    res = bpy.context.view_layer.objects.active
    res.name = name
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    return res


def new_mesh_obj(name, bm):
    mesh = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    link_obj(obj)
    return obj


def add_box_bm(bm, size, center=(0, 0, 0), rot=(0, 0, 0), bevel_width=0.0, bevel_segs=2):
    """Add a box (optionally bevelled) into an existing bmesh."""
    tmp = bmesh.new()
    bmesh.ops.create_cube(tmp, size=1.0)
    bmesh.ops.scale(tmp, vec=Vector(size), verts=tmp.verts)
    if bevel_width > 0:
        bmesh.ops.bevel(
            tmp,
            geom=list(tmp.edges),
            offset=bevel_width,
            segments=bevel_segs,
            profile=0.5,
            affect="EDGES",
            clamp_overlap=True,
        )
    rot_m = Euler(rot, "XYZ").to_matrix().to_4x4()
    mat = Matrix.Translation(Vector(center)) @ rot_m
    bmesh.ops.transform(tmp, matrix=mat, verts=tmp.verts)
    # Copy tmp into bm
    vert_map = {}
    for v in tmp.verts:
        vert_map[v.index] = bm.verts.new(v.co)
    for f in tmp.faces:
        try:
            bm.faces.new([vert_map[v.index] for v in f.verts])
        except ValueError:
            pass
    tmp.free()


def add_cylinder_bm(bm, r_bot, r_top, depth, segs=16, center=(0, 0, 0), rot=(0, 0, 0)):
    tmp = bmesh.new()
    bmesh.ops.create_cone(
        tmp,
        cap_ends=True,
        cap_tris=False,
        segments=segs,
        radius1=r_bot,
        radius2=r_top,
        depth=depth,
    )
    rot_m = Euler(rot, "XYZ").to_matrix().to_4x4()
    mat = Matrix.Translation(Vector(center)) @ rot_m
    bmesh.ops.transform(tmp, matrix=mat, verts=tmp.verts)
    vert_map = {v.index: bm.verts.new(v.co) for v in tmp.verts}
    for f in tmp.faces:
        try:
            bm.faces.new([vert_map[v.index] for v in f.verts])
        except ValueError:
            pass
    tmp.free()


def add_lathe_bm(bm, profile_rz, segs=24, center=(0, 0, 0), rot=(0, 0, 0), cap_ends=True):
    """Spin a list of (radius, z) points around Z axis into bm."""
    tmp = bmesh.new()
    rings = []
    for r, z in profile_rz:
        ring = []
        rr = max(r, 1e-4)
        for i in range(segs):
            a = (2.0 * math.pi * i) / segs
            ring.append(tmp.verts.new((math.cos(a) * rr, math.sin(a) * rr, z)))
        rings.append(ring)
    for k in range(len(rings) - 1):
        r0, r1 = rings[k], rings[k + 1]
        for i in range(segs):
            ni = (i + 1) % segs
            try:
                tmp.faces.new((r0[i], r0[ni], r1[ni], r1[i]))
            except ValueError:
                pass
    if cap_ends and len(rings) >= 2:
        try:
            tmp.faces.new(list(reversed(rings[0])))
        except ValueError:
            pass
        try:
            tmp.faces.new(rings[-1])
        except ValueError:
            pass
    bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)
    rot_m = Euler(rot, "XYZ").to_matrix().to_4x4()
    mat = Matrix.Translation(Vector(center)) @ rot_m
    bmesh.ops.transform(tmp, matrix=mat, verts=tmp.verts)
    vert_map = {v.index: bm.verts.new(v.co) for v in tmp.verts}
    for f in tmp.faces:
        try:
            bm.faces.new([vert_map[v.index] for v in f.verts])
        except ValueError:
            pass
    tmp.free()


def add_limb_bm(bm, pA, pB, rA, rB, segs=12):
    vA = Vector(pA)
    vB = Vector(pB)
    d = vB - vA
    length = d.length
    if length < 1e-4:
        return
    mid = (vA + vB) * 0.5
    q = Vector((0, 0, 1)).rotation_difference(d.normalized())
    add_cylinder_bm(bm, rA, rB, length, segs=segs, center=mid, rot=q.to_euler("XYZ"))


def add_ellipsoid_bm(bm, radii, center=(0, 0, 0), rot=(0, 0, 0), segs=14, rings=10):
    tmp = bmesh.new()
    bmesh.ops.create_uvsphere(tmp, u_segments=segs, v_segments=rings, radius=1.0)
    bmesh.ops.scale(tmp, vec=Vector(radii), verts=tmp.verts)
    rot_m = Euler(rot, "XYZ").to_matrix().to_4x4()
    mat = Matrix.Translation(Vector(center)) @ rot_m
    bmesh.ops.transform(tmp, matrix=mat, verts=tmp.verts)
    vert_map = {v.index: bm.verts.new(v.co) for v in tmp.verts}
    for f in tmp.faces:
        try:
            bm.faces.new([vert_map[v.index] for v in f.verts])
        except ValueError:
            pass
    tmp.free()


def add_loft_bm(bm, rings_pts, cap_start=True, cap_end=True):
    """
    Stitch an ordered list of closed cross-section rings `[[Vector, ...], ...]`
    into a watertight solid mesh in `bm` with clean domed caps (ZERO hollow sockets!).
    """
    if len(rings_pts) < 2:
        return
    n = len(rings_pts[0])
    tmp = bmesh.new()
    v_rings = [[tmp.verts.new(Vector(p)) for p in ring] for ring in rings_pts]
    for k in range(len(v_rings) - 1):
        r0, r1 = v_rings[k], v_rings[k + 1]
        for i in range(n):
            ni = (i + 1) % n
            try:
                tmp.faces.new((r0[i], r0[ni], r1[ni], r1[i]))
            except ValueError:
                pass
    if cap_start:
        c0 = sum((v.co for v in v_rings[0]), Vector((0, 0, 0))) / float(n)
        # Slight outward dome on start cap
        c1 = sum((v.co for v in v_rings[1]), Vector((0, 0, 0))) / float(n)
        d_out = (c0 - c1)
        if d_out.length > 1e-5:
            avg_r = sum((v.co - c0).length for v in v_rings[0]) / float(n)
            c0 = c0 + d_out.normalized() * (avg_r * 0.35)
        vc0 = tmp.verts.new(c0)
        for i in range(n):
            ni = (i + 1) % n
            try:
                tmp.faces.new((v_rings[0][ni], v_rings[0][i], vc0))
            except ValueError:
                pass
    if cap_end:
        ce = sum((v.co for v in v_rings[-1]), Vector((0, 0, 0))) / float(n)
        cp = sum((v.co for v in v_rings[-2]), Vector((0, 0, 0))) / float(n)
        d_out = (ce - cp)
        if d_out.length > 1e-5:
            avg_r = sum((v.co - ce).length for v in v_rings[-1]) / float(n)
            ce = ce + d_out.normalized() * (avg_r * 0.35)
        vce = tmp.verts.new(ce)
        for i in range(n):
            ni = (i + 1) % n
            try:
                tmp.faces.new((v_rings[-1][i], v_rings[-1][ni], vce))
            except ValueError:
                pass
    bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)
    vert_map = {v.index: bm.verts.new(v.co) for v in tmp.verts}
    for f in tmp.faces:
        try:
            bm.faces.new([vert_map[v.index] for v in f.verts])
        except ValueError:
            pass
    tmp.free()


def _catmull_rom_subdivide(pts, radii, subs=2, closed=False):
    """Smoothly subdivide a control polyline & its per-point (rx, ry) radii via Centripetal Catmull-Rom."""
    m = len(pts)
    if m < 3 or subs <= 0:
        return pts, radii
    r_pairs = [(r[0], r[1]) if isinstance(r, (tuple, list)) else (r, r) for r in radii]

    def sample(seq, idx):
        if closed:
            return seq[idx % (m - 1)]
        return seq[max(0, min(m - 1, idx))]

    out_p = []
    out_r = []
    n_segs = m - 1
    for i in range(n_segs):
        p0, p1, p2, p3 = sample(pts, i - 1), sample(pts, i), sample(pts, i + 1), sample(pts, i + 2)
        r0, r1, r2, r3 = sample(r_pairs, i - 1), sample(r_pairs, i), sample(r_pairs, i + 1), sample(r_pairs, i + 2)
        steps = subs + 1
        for k in range(steps):
            t = k / float(steps)
            t2, t3 = t * t, t * t * t
            # Uniform Catmull-Rom with gentle tension (0.5) — prevents overshoot while killing joint kinks!
            p = 0.5 * (
                (2.0 * p1)
                + (-p0 + p2) * t
                + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t2
                + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t3
            )
            rx = max(1e-4, r1[0] * (1.0 - t) + r2[0] * t)
            ry = max(1e-4, r1[1] * (1.0 - t) + r2[1] * t)
            out_p.append(p)
            out_r.append((rx, ry))
    out_p.append(pts[-1])
    out_r.append(r_pairs[-1])
    return out_p, out_r


def add_curved_tube_bm(bm, spine_pts, radii, segs=12, squareness=0.0, ref_up=None, cap_ends=True, smooth_subs=2):
    """
    Sweep a watertight parallel-transport tube along `spine_pts` with Catmull-Rom smoothing.
    - `radii`: list of float OR `(rx, ry)` tuples matching `spine_pts` length.
    - `squareness` in [0, 0.85]: morphs circle toward chiselled superellipse / Tang stone block planes!
    - Always creates closed domed caps when cap_ends=True -> ZERO open tube sockets!
    """
    pts = [Vector(p) for p in spine_pts]
    if len(pts) < 2:
        return
    if smooth_subs > 0 and len(pts) >= 3:
        pts, radii = _catmull_rom_subdivide(pts, radii, subs=smooth_subs, closed=(not cap_ends))
    m = len(pts)
    # Compute smooth tangents
    tangents = []
    for i in range(m):
        if i == 0:
            t = pts[1] - pts[0]
        elif i == m - 1:
            t = pts[-1] - pts[-2]
        else:
            t = pts[i + 1] - pts[i - 1]
        if t.length < 1e-6:
            t = Vector((0, 0, 1))
        tangents.append(t.normalized())

    # Initial orthonormal frame via parallel transport (zero twist flips!)
    if ref_up is None:
        up_guess = Vector((0, 0, 1)) if abs(tangents[0].z) < 0.92 else Vector((1, 0, 0))
    else:
        up_guess = Vector(ref_up).normalized()
        if abs(up_guess.dot(tangents[0])) > 0.96:
            up_guess = Vector((1, 0, 0)) if abs(tangents[0].x) < 0.9 else Vector((0, 1, 0))
    n_vec = (up_guess - tangents[0] * up_guess.dot(tangents[0])).normalized()
    b_vec = tangents[0].cross(n_vec).normalized()

    rings = []
    for i in range(m):
        if i > 0:
            q = tangents[i - 1].rotation_difference(tangents[i])
            n_vec = (q @ n_vec).normalized()
            n_vec = (n_vec - tangents[i] * n_vec.dot(tangents[i])).normalized()
            b_vec = tangents[i].cross(n_vec).normalized()

        rad = radii[i]
        rx, ry = (rad[0], rad[1]) if isinstance(rad, (tuple, list)) else (rad, rad)
        ring = []
        for s in range(segs):
            a = (s / float(segs)) * math.tau
            ca, sa = math.cos(a), math.sin(a)
            if squareness > 1e-4:
                # Superellipse squaring for crisp chiselled Tang carved stone planes!
                p_exp = 1.0 - 0.62 * squareness
                ca = math.copysign(abs(ca) ** p_exp, ca)
                sa = math.copysign(abs(sa) ** p_exp, sa)
            ring.append(pts[i] + b_vec * (ca * rx) + n_vec * (sa * ry))
        rings.append(ring)

    add_loft_bm(bm, rings, cap_start=cap_ends, cap_end=cap_ends)


def add_spiral_curl_bm(bm, center, out_normal, up_dir, outer_r=0.34, turns=1.65,
                       tube_r=0.072, relief_h=0.14, steps=26, segs=7):
    """
    Carve an authentic 3D Tang Stone Spiral Mane Curl (螺旋鬃 / 螺髻):
    a tapered teardrop backing boss crowned by a crisp 1.65-turn Archimedean
    spiral ridge with a sharp carved V-shadow groove between turns (NOT a bubble!).
    """
    c = Vector(center)
    n = Vector(out_normal).normalized()
    u = Vector(up_dir)
    u = (u - n * u.dot(n))
    if u.length < 1e-5:
        u = Vector((0, 0, 1)) if abs(n.z) < 0.9 else Vector((1, 0, 0))
        u = (u - n * u.dot(n))
    u.normalize()
    r_axis = u.cross(n).normalized()

    # 1. Recessed sculpted flat-bevelled backing disc seating the curl cleanly into the mane mantle
    back_rings = []
    for z_off, rad_sc in [(-0.08, 0.96), (0.01, 1.02), (0.05, 0.86)]:
        ring = []
        for k in range(10):
            a = (k / 10.0) * math.tau
            # Teardrop stretch along -u so curl flows like swept carved hair
            elong = 1.22 if math.sin(a) < 0 else 1.0
            px = math.cos(a) * outer_r * rad_sc
            py = math.sin(a) * outer_r * rad_sc * elong
            ring.append(c + r_axis * px + u * py + n * z_off)
        back_rings.append(ring)
    add_loft_bm(bm, back_rings, cap_start=True, cap_end=True)

    # 2. Crisp 3D Archimedean spiral coil ridge rising proud on the carved outer face!
    sp_pts = []
    sp_rads = []
    for i in range(steps + 1):
        t = i / float(steps)  # 0 (outer rim) -> 1 (tight inner spiral eye)
        theta = t * turns * math.tau
        rad = outer_r * 0.92 * (1.0 - 0.88 * t)
        # Spiral ridge climbs proud toward center eye while leaving crisp shadowed groove between turns
        z_lift = 0.04 + relief_h * (0.45 + 0.55 * (t ** 0.7))
        pt = c + r_axis * (math.cos(theta) * rad) + u * (math.sin(theta) * rad) + n * z_lift
        sp_pts.append(pt)
        tr = tube_r * (1.08 - 0.42 * t)
        sp_rads.append((tr * 0.88, tr * 1.12))
    add_curved_tube_bm(bm, sp_pts, sp_rads, segs=segs, squareness=0.22, ref_up=n, cap_ends=True)


def add_solid_cloth_shell_bm(bm, grid_pts, thickness=0.032):
    """
    Convert a 2D grid of surface points `grid_pts[iv][iu]` (v along drape, u across folds)
    into a CLOSED, WATERTIGHT thickened solid cloth slab in `bm` (zero thin/open edges!).
    """
    nv = len(grid_pts)
    nu = len(grid_pts[0])
    if nv < 2 or nu < 2:
        return

    # Compute smooth per-vertex normals on the surface grid
    norms = [[Vector((0, 0, 1)) for _ in range(nu)] for _ in range(nv)]
    for iv in range(nv):
        for iu in range(nu):
            pL = grid_pts[iv][max(0, iu - 1)]
            pR = grid_pts[iv][min(nu - 1, iu + 1)]
            pD = grid_pts[max(0, iv - 1)][iu]
            pU = grid_pts[min(nv - 1, iv + 1)][iu]
            n = (pR - pL).cross(pU - pD)
            if n.length < 1e-6:
                n = Vector((0, 0, 1))
            norms[iv][iu] = n.normalized()

    tmp = bmesh.new()
    top = [[tmp.verts.new(grid_pts[iv][iu] + norms[iv][iu] * (thickness * 0.5)) for iu in range(nu)] for iv in range(nv)]
    bot = [[tmp.verts.new(grid_pts[iv][iu] - norms[iv][iu] * (thickness * 0.5)) for iu in range(nu)] for iv in range(nv)]

    for iv in range(nv - 1):
        for iu in range(nu - 1):
            try:
                tmp.faces.new((top[iv][iu], top[iv][iu + 1], top[iv + 1][iu + 1], top[iv + 1][iu]))
                tmp.faces.new((bot[iv + 1][iu], bot[iv + 1][iu + 1], bot[iv][iu + 1], bot[iv][iu]))
            except ValueError:
                pass
    # Close all 4 perimeter hems watertight!
    for iu in range(nu - 1):
        try:
            tmp.faces.new((top[0][iu + 1], top[0][iu], bot[0][iu], bot[0][iu + 1]))
            tmp.faces.new((top[nv - 1][iu], top[nv - 1][iu + 1], bot[nv - 1][iu + 1], bot[nv - 1][iu]))
        except ValueError:
            pass
    for iv in range(nv - 1):
        try:
            tmp.faces.new((top[iv][0], top[iv + 1][0], bot[iv + 1][0], bot[iv][0]))
            tmp.faces.new((top[iv + 1][nu - 1], top[iv][nu - 1], bot[iv][nu - 1], bot[iv + 1][nu - 1]))
        except ValueError:
            pass

    bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)
    vert_map = {v.index: bm.verts.new(v.co) for v in tmp.verts}
    for f in tmp.faces:
        try:
            bm.faces.new([vert_map[v.index] for v in f.verts])
        except ValueError:
            pass
    tmp.free()


def boolean_carve(target_obj, cutter_bm, name="BoolCarve"):
    """Physically carve recessed cavities (roaring mouth, deep eye sockets, ear hollows) via Boolean DIFFERENCE."""
    cutter = new_mesh_obj(f"__{name}_Cutter__", cutter_bm)
    mod = target_obj.modifiers.new(name=name, type="BOOLEAN")
    mod.operation = "DIFFERENCE"
    mod.solver = "EXACT"
    mod.object = cutter
    apply_all_modifiers(target_obj)
    bpy.data.objects.remove(cutter, do_unlink=True)
    return target_obj


def remesh_and_chisel_stone(obj, voxel_size=0.028, smooth_factor=0.26, smooth_repeat=1,
                            chisel_scale=0.14, chisel_strength=0.008, crackle_scale=0.35, crackle_strength=0.012):
    """
    High-res Voxel Remesh preserving razor-sharp chiselled planes (minimal smooth!),
    followed by subtle carved stone tooth displacement (NEVER bloats silhouettes!).
    """
    apply_all_modifiers(obj)
    rem = obj.modifiers.new("VoxelRemesh", "REMESH")
    rem.mode = "VOXEL"
    rem.voxel_size = voxel_size
    rem.use_smooth_shade = True

    if smooth_repeat > 0:
        sm = obj.modifiers.new("Smooth", "SMOOTH")
        sm.factor = smooth_factor
        sm.iterations = smooth_repeat

    if crackle_strength > 0:
        add_displace_layer(
            obj, "ChiselPlanes", tex_type="VORONOI",
            noise_scale=crackle_scale, strength=crackle_strength, mid_level=0.55,
            distance_metric="DISTANCE",
        )
    if chisel_strength > 0:
        add_displace_layer(
            obj, "StoneTooth", tex_type="STUCCI",
            noise_scale=chisel_scale, strength=chisel_strength, mid_level=0.5,
        )
    apply_all_modifiers(obj)
    set_smooth(obj, True)
    return obj


def add_displace_layer(obj, name, tex_type="VORONOI", noise_scale=0.35, strength=0.03, mid_level=0.5, **tex_kw):
    """Apply a procedural Blender displacement texture layer to carve organic stone chips/pitting."""
    tex = bpy.data.textures.new(name=f"Tex_{name}", type=tex_type)
    if hasattr(tex, "noise_scale"):
        tex.noise_scale = noise_scale
    for k, v in tex_kw.items():
        if hasattr(tex, k):
            setattr(tex, k, v)
    mod = obj.modifiers.new(name=name, type="DISPLACE")
    mod.texture = tex
    mod.texture_coords = "OBJECT"
    mod.strength = strength
    mod.mid_level = mid_level
    return mod


def remesh_and_sculpt_detail(obj, voxel_size=0.03, smooth_factor=0.5, smooth_repeat=2,
                             chip_scale=0.45, chip_strength=0.035, pit_scale=0.14, pit_strength=0.012):
    """Voxel-remesh a multi-part assembly into ONE monolithic carved stone high-poly mesh
    and layer chipped Voronoi + granite pitting displacement."""
    apply_all_modifiers(obj)
    rem = obj.modifiers.new("VoxelRemesh", "REMESH")
    rem.mode = "VOXEL"
    rem.voxel_size = voxel_size
    rem.use_smooth_shade = True

    if smooth_repeat > 0:
        sm = obj.modifiers.new("Smooth", "SMOOTH")
        sm.factor = smooth_factor
        sm.iterations = smooth_repeat

    if chip_strength > 0:
        add_displace_layer(
            obj, "StoneChips", tex_type="VORONOI",
            noise_scale=chip_scale, strength=chip_strength, mid_level=0.55,
            distance_metric="DISTANCE",
        )
    if pit_strength > 0:
        add_displace_layer(
            obj, "StonePits", tex_type="CLOUDS",
            noise_scale=pit_scale, strength=pit_strength, mid_level=0.5,
            noise_depth=3,
        )
    apply_all_modifiers(obj)
    set_smooth(obj, True)
    return obj


# ============================================================================
#  HIGH-POLY PROCEDURAL CYCLES PBR MATERIALS (for baking!)
#  Uses high-poly Pointiness edge-wear + Cycles Ambient Occlusion crevice grime
#  + multi-scale 3D granite/bronze/tile procedural grain & moss/patina!
# ============================================================================

def make_stone_bake_material(
    name="Mat_Granite_High",
    base_col=(0.24, 0.255, 0.285),
    edge_col=(0.44, 0.465, 0.51),
    crevice_col=(0.06, 0.072, 0.088),
    moss_col=(0.075, 0.115, 0.092),
    moss_amount=0.38,
    rough_base=0.84,
    rough_edge=0.62,
    metallic=0.02,
    grain_scale=18.0,
    bump_strength=0.35,
    ao_dist=0.55,
):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tex_coord = nt.nodes.new("ShaderNodeTexCoord")
    geom = nt.nodes.new("ShaderNodeNewGeometry")

    # 1. Macro mineral variation + fine crystalline granite speckle
    noise_macro = nt.nodes.new("ShaderNodeTexNoise")
    noise_macro.inputs["Scale"].default_value = grain_scale * 0.14
    noise_macro.inputs["Detail"].default_value = 8.0
    noise_macro.inputs["Roughness"].default_value = 0.65
    nt.links.new(tex_coord.outputs["Object"], noise_macro.inputs["Vector"])

    noise_fine = nt.nodes.new("ShaderNodeTexNoise")
    noise_fine.inputs["Scale"].default_value = grain_scale
    noise_fine.inputs["Detail"].default_value = 10.0
    noise_fine.inputs["Roughness"].default_value = 0.72
    nt.links.new(tex_coord.outputs["Object"], noise_fine.inputs["Vector"])

    vor_crack = nt.nodes.new("ShaderNodeTexVoronoi")
    vor_crack.feature = "DISTANCE_TO_EDGE"
    vor_crack.inputs["Scale"].default_value = grain_scale * 0.16
    nt.links.new(tex_coord.outputs["Object"], vor_crack.inputs["Vector"])

    # Tight hairline fracture ramp masked by macro noise so cracks appear ONLY in
    # organic weathered patches (~20% of surface), NEVER as a uniform Voronoi web!
    crack_ramp = nt.nodes.new("ShaderNodeValToRGB")
    crack_ramp.color_ramp.elements[0].position = 0.0
    crack_ramp.color_ramp.elements[0].color = (1, 1, 1, 1)
    crack_ramp.color_ramp.elements[1].position = 0.020
    crack_ramp.color_ramp.elements[1].color = (0, 0, 0, 1)
    nt.links.new(vor_crack.outputs["Distance"], crack_ramp.inputs["Fac"])

    crack_patch = nt.nodes.new("ShaderNodeMapRange")
    crack_patch.inputs["From Min"].default_value = 0.56
    crack_patch.inputs["From Max"].default_value = 0.74
    nt.links.new(noise_macro.outputs["Fac"], crack_patch.inputs["Value"])

    crack_masked = nt.nodes.new("ShaderNodeMath")
    crack_masked.operation = "MULTIPLY"
    nt.links.new(crack_ramp.outputs["Color"], crack_masked.inputs[0])
    nt.links.new(crack_patch.outputs["Result"], crack_masked.inputs[1])

    # 2. High-poly Pointiness edge-wear (worn pale chiselled granite arrises!)
    point_ramp = nt.nodes.new("ShaderNodeValToRGB")
    point_ramp.color_ramp.elements[0].position = 0.505
    point_ramp.color_ramp.elements[0].color = (0, 0, 0, 1)
    point_ramp.color_ramp.elements[1].position = 0.58
    point_ramp.color_ramp.elements[1].color = (1, 1, 1, 1)
    nt.links.new(geom.outputs["Pointiness"], point_ramp.inputs["Fac"])

    # 3. High-poly Ambient Occlusion cavity mask (deep dark grime & crevice moss!)
    ao_node = nt.nodes.new("ShaderNodeAmbientOcclusion")
    ao_node.samples = 6
    ao_node.inputs["Distance"].default_value = ao_dist
    ao_ramp = nt.nodes.new("ShaderNodeValToRGB")
    ao_ramp.color_ramp.elements[0].position = 0.28
    ao_ramp.color_ramp.elements[0].color = (1, 1, 1, 1)  # crevice = 1
    ao_ramp.color_ramp.elements[1].position = 0.86
    ao_ramp.color_ramp.elements[1].color = (0, 0, 0, 1)  # exposed = 0
    nt.links.new(ao_node.outputs["AO"], ao_ramp.inputs["Fac"])

    # 4. Base color layering: mottled granite -> worn bright arris -> dark crevices -> cracks -> moss
    mix_grain = nt.nodes.new("ShaderNodeMix")
    mix_grain.data_type = "RGBA"
    mix_grain.inputs["A"].default_value = (*[c * 0.78 for c in base_col], 1.0)
    mix_grain.inputs["B"].default_value = (*[c * 1.18 for c in base_col], 1.0)
    nt.links.new(noise_macro.outputs["Fac"], mix_grain.inputs["Factor"])

    mix_speck = nt.nodes.new("ShaderNodeMix")
    mix_speck.data_type = "RGBA"
    mix_speck.blend_type = "MULTIPLY"
    mix_speck.inputs["Factor"].default_value = 0.28
    nt.links.new(mix_grain.outputs["Result"], mix_speck.inputs["A"])
    nt.links.new(noise_fine.outputs["Color"], mix_speck.inputs["B"])

    mix_edge = nt.nodes.new("ShaderNodeMix")
    mix_edge.data_type = "RGBA"
    mix_edge.inputs["B"].default_value = (*edge_col, 1.0)
    nt.links.new(point_ramp.outputs["Color"], mix_edge.inputs["Factor"])
    nt.links.new(mix_speck.outputs["Result"], mix_edge.inputs["A"])

    mix_crev = nt.nodes.new("ShaderNodeMix")
    mix_crev.data_type = "RGBA"
    mix_crev.inputs["B"].default_value = (*crevice_col, 1.0)
    nt.links.new(ao_ramp.outputs["Color"], mix_crev.inputs["Factor"])
    nt.links.new(mix_edge.outputs["Result"], mix_crev.inputs["A"])

    mix_crack = nt.nodes.new("ShaderNodeMix")
    mix_crack.data_type = "RGBA"
    mix_crack.inputs["B"].default_value = (*[c * 0.55 for c in crevice_col], 1.0)
    nt.links.new(crack_masked.outputs["Value"], mix_crack.inputs["Factor"])
    nt.links.new(mix_crev.outputs["Result"], mix_crack.inputs["A"])

    # Subtle upward + crevice moss
    sep_n = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(geom.outputs["Normal"], sep_n.inputs["Vector"])
    up_map = nt.nodes.new("ShaderNodeMapRange")
    up_map.inputs["From Min"].default_value = 0.35
    up_map.inputs["From Max"].default_value = 0.90
    nt.links.new(sep_n.outputs["Z"], up_map.inputs["Value"])

    moss_mul = nt.nodes.new("ShaderNodeMath")
    moss_mul.operation = "MULTIPLY"
    nt.links.new(up_map.outputs["Result"], moss_mul.inputs[0])
    nt.links.new(noise_macro.outputs["Fac"], moss_mul.inputs[1])

    moss_add = nt.nodes.new("ShaderNodeMath")
    moss_add.operation = "ADD"
    moss_add.use_clamp = True
    nt.links.new(moss_mul.outputs["Value"], moss_add.inputs[0])
    nt.links.new(ao_ramp.outputs["Color"], moss_add.inputs[1])

    moss_scale = nt.nodes.new("ShaderNodeMath")
    moss_scale.operation = "MULTIPLY"
    moss_scale.inputs[1].default_value = moss_amount
    nt.links.new(moss_add.outputs["Value"], moss_scale.inputs[0])

    mix_moss = nt.nodes.new("ShaderNodeMix")
    mix_moss.data_type = "RGBA"
    mix_moss.inputs["B"].default_value = (*moss_col, 1.0)
    nt.links.new(moss_scale.outputs["Value"], mix_moss.inputs["Factor"])
    nt.links.new(mix_crack.outputs["Result"], mix_moss.inputs["A"])
    nt.links.new(mix_moss.outputs["Result"], bsdf.inputs["Base Color"])

    # 5. Roughness: worn edges slightly smoother (catches moonlight sheen!), crevices matte
    rough_map = nt.nodes.new("ShaderNodeMapRange")
    rough_map.inputs["To Min"].default_value = rough_base - 0.10
    rough_map.inputs["To Max"].default_value = min(0.98, rough_base + 0.12)
    nt.links.new(noise_fine.outputs["Fac"], rough_map.inputs["Value"])

    mix_rough = nt.nodes.new("ShaderNodeMix")
    mix_rough.data_type = "FLOAT"
    mix_rough.inputs["B"].default_value = rough_edge
    nt.links.new(point_ramp.outputs["Color"], mix_rough.inputs["Factor"])
    nt.links.new(rough_map.outputs["Result"], mix_rough.inputs["A"])
    nt.links.new(mix_rough.outputs["Result"], bsdf.inputs["Roughness"])
    bsdf.inputs["Metallic"].default_value = metallic

    # 6. Fine procedural bump baked directly into the Tangent-Space Normal Map!
    bump_mix = nt.nodes.new("ShaderNodeMath")
    bump_mix.operation = "SUBTRACT"
    nt.links.new(noise_fine.outputs["Fac"], bump_mix.inputs[0])
    crack_w = nt.nodes.new("ShaderNodeMath")
    crack_w.operation = "MULTIPLY"
    crack_w.inputs[1].default_value = 0.65
    nt.links.new(crack_masked.outputs["Value"], crack_w.inputs[0])
    nt.links.new(crack_w.outputs["Value"], bump_mix.inputs[1])

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = bump_strength
    bump.inputs["Distance"].default_value = 0.02
    nt.links.new(bump_mix.outputs["Value"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    return mat


def make_bronze_patina_material(name="Mat_Bronze_High"):
    """Ancient Tang patinated cast bronze: matte verdigris patina in recesses, burnished metallic bronze edges."""
    mat = make_stone_bake_material(
        name=name,
        base_col=(0.16, 0.19, 0.17),
        edge_col=(0.48, 0.41, 0.28),
        crevice_col=(0.09, 0.22, 0.19),  # Matte turquoise-verdigris patina in cast crevices!
        moss_col=(0.11, 0.25, 0.21),
        moss_amount=0.48,
        rough_base=0.46,
        rough_edge=0.22,
        metallic=0.84,
        grain_scale=26.0,
        bump_strength=0.24,
        ao_dist=0.38,
    )
    # Modulate Metallic per-pixel: verdigris recesses = dielectric (~0.15), worn bronze = metallic (~0.88)
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    ao_node = next((n for n in nt.nodes if n.type == "AMBIENT_OCCLUSION"), None)
    if ao_node is not None:
        met_map = nt.nodes.new("ShaderNodeMapRange")
        met_map.inputs["From Min"].default_value = 0.25
        met_map.inputs["From Max"].default_value = 0.82
        met_map.inputs["To Min"].default_value = 0.12
        met_map.inputs["To Max"].default_value = 0.88
        nt.links.new(ao_node.outputs["AO"], met_map.inputs["Value"])
        nt.links.new(met_map.outputs["Result"], bsdf.inputs["Metallic"])
    return mat


def make_roof_tile_material(name="Mat_StoneTile_High"):
    """Blue-black weathered glazed stone tiles for monumental 牌坊 curved roofs."""
    return make_stone_bake_material(
        name=name,
        base_col=(0.085, 0.10, 0.135),
        edge_col=(0.24, 0.275, 0.34),
        crevice_col=(0.025, 0.032, 0.048),
        moss_col=(0.055, 0.085, 0.070),
        moss_amount=0.28,
        rough_base=0.56,
        rough_edge=0.34,
        metallic=0.12,
        grain_scale=16.0,
        bump_strength=0.28,
        ao_dist=0.45,
    )


# ============================================================================
#  LOW-POLY RETOPO/DECIMATE + SMART UV + HIGH→LOW CYCLES BAKE + GLB EXPORT
# ============================================================================

def make_lowpoly_from_high(high_obj, target_tris, name="LowPoly", merge_dist=0.0):
    """Clone high-poly mesh and decimate cleanly to target_tris while preserving silhouette."""
    low = high_obj.copy()
    low.data = high_obj.data.copy()
    low.name = name
    link_obj(low)
    apply_all_modifiers(low)

    # Triangulate to measure exact tri count
    bm = bmesh.new()
    bm.from_mesh(low.data)
    if merge_dist > 0:
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=merge_dist)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    cur_tris = len(bm.faces)
    bm.to_mesh(low.data)
    bm.free()

    if cur_tris > target_tris:
        ratio = max(0.015, min(0.99, target_tris / float(cur_tris)))
        dec = low.modifiers.new("Decimate", "DECIMATE")
        dec.decimate_type = "COLLAPSE"
        dec.ratio = ratio
        dec.use_collapse_triangulate = True
        apply_all_modifiers(low)

    low.data.materials.clear()
    low.data.validate(verbose=False)
    set_smooth(low, True)
    return low


def smart_uv_unwrap(obj, angle_limit=62.0, island_margin=0.012):
    """Clean non-overlapping UV unwrap for 2K/1K PBR baking."""
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    if not obj.data.uv_layers:
        obj.data.uv_layers.new(name="UVMap")
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(
        angle_limit=math.radians(angle_limit),
        island_margin=island_margin,
        scale_to_bounds=True,
    )
    bpy.ops.object.mode_set(mode="OBJECT")


def _ensure_gltf_output_group():
    """Ensure Blender's official 'glTF Material Output' group exists with an Occlusion input."""
    gname = "glTF Material Output"
    if gname in bpy.data.node_groups:
        return bpy.data.node_groups[gname]
    ng = bpy.data.node_groups.new(gname, "ShaderNodeTree")
    ng.interface.new_socket(name="Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
    return ng


def bake_high_to_low_and_export(
    high_obj,
    low_obj,
    out_glb_path,
    tex_size=1024,
    cage_extrusion=0.08,
    max_ray_dist=0.25,
    ao_samples=20,
    metallic_const=None,
    cavity_strength=0.30,
):
    """
    Delegate to shared `tools/blender/lib/bake.py` (`bake_high_to_low` + `export_asset_glb`)
    for exact EMIT-routed BaseColor/Roughness/Metallic + OpenGL Tangent Normal + AO*Cavity ORM
    packing and Y-up GLB export with tangents.
    """
    tools_blender_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
    if tools_blender_dir not in sys.path:
        sys.path.insert(0, tools_blender_dir)
    from pathlib import Path
    from lib.bake import bake_high_to_low, export_asset_glb

    t0 = time.time()
    os.makedirs(os.path.dirname(out_glb_path), exist_ok=True)
    if not low_obj.data.uv_layers:
        smart_uv_unwrap(low_obj)

    high_list = high_obj if isinstance(high_obj, (list, tuple)) else [high_obj]
    asset_name = os.path.splitext(os.path.basename(out_glb_path))[0]

    bake_high_to_low(
        high_objs=high_list,
        low_obj=low_obj,
        name=asset_name,
        tex_size=tex_size,
        ao_samples=min(ao_samples, 12),
        normal_samples=4,
        data_samples=2,
        cage_extrusion=cage_extrusion,
        max_ray_distance=max_ray_dist,
        margin=max(8, tex_size // 128),
        cavity_strength=cavity_strength,
        device="CPU",
    )
    export_asset_glb(low_obj, Path(out_glb_path), meshopt=False, jpeg_basecolor=False)

    tri_count = sum(len(p.vertices) - 2 for p in low_obj.data.polygons)
    sz_kb = os.path.getsize(out_glb_path) / 1024.0
    print(
        f"[OK] {os.path.basename(out_glb_path)}: {tri_count:,} tris | "
        f"{tex_size}px PBR (BaseColor+Normal+ORM) | {sz_kb:.0f} KB | "
        f"{time.time() - t0:.1f}s"
    )
    return tri_count
