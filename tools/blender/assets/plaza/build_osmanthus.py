# ============================================================================
#  tools/blender/assets/plaza/build_osmanthus.py
#  Generates TWO High->Low baked Blender V2 assets for the ancient 月桂 tree:
#    1) public/assets/plaza/osmanthus_tree.glb (~18k tris, 2K Normal/ORM/Base)
#       Gnarled ancient curve-swept trunk, buttress roots, crooked Tang boughs,
#       sculpted splintered chop wound, and 3D procedural bark fissure displacement!
#       Also writes exact canopy branch tip coordinates to canopy_nodes.json? (No:
#       keeps identical deterministic bough anchor points as tree.js so our wispy
#       translucent botanical blossom & laurel sprigs hug the branches perfectly!)
#    2) public/assets/plaza/wugang_axe.glb (~4.5k tris, 1K Normal/ORM/Base)
#       Colossal forged archaic crescent moon battle-axe (吴刚巨斧) with hammered
#       bronze-iron head, bevelled lunar-steel edge, archaic engraved cloud collar,
#       counter-spike, leather-wrapped ironwood shaft & bronze pommel ring!
#  Run: /Applications/Blender.app/Contents/MacOS/Blender -b --python tools/blender/assets/plaza/build_osmanthus.py
# ============================================================================
import os
import sys
import math
import random
import bpy
import bmesh
from mathutils import Vector, Matrix, Quaternion

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _plaza_bake import (
    reset_scene,
    add_bevel,
    add_stone_displace,
    apply_all_modifiers,
    join_objects,
    set_smooth_weighted,
    mat_ancient_bark,
    mat_patinated_bronze,
    mat_lunar_steel,
    make_decimated_low,
    bake_and_export_glb,
)


def make_obj(name, bm, mat):
    mesh = bpy.data.meshes.new(name)
    bm.normal_update(); bm.to_mesh(mesh); bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    set_smooth_weighted(obj)
    return obj


def catmull_rom(pts, t):
    n = len(pts) - 1
    ft = max(0.0, min(float(n) - 1e-6, t * n))
    i = int(ft)
    u = ft - i
    p0 = pts[max(0, i - 1)]
    p1 = pts[i]
    p2 = pts[min(n, i + 1)]
    p3 = pts[min(n, i + 2)]
    u2, u3 = u * u, u * u * u
    return 0.5 * (
        (2.0 * p1)
        + (-p0 + p2) * u
        + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * u2
        + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * u3
    )


def make_gnarled_branch(name, pts_xyz, r0, r1, t_segs, r_segs, mat, flute=0.14, twist=1.1, chop_notch=False):
    """Twist-free parallel-transport gnarled ancient tree branch with bark ribs & optional chop notch."""
    pts = [Vector(p) for p in pts_xyz]
    centers = [catmull_rom(pts, i / t_segs) for i in range(t_segs + 1)]
    tangents = []
    for i in range(t_segs + 1):
        if i == 0:
            d = (centers[1] - centers[0]).normalized()
        elif i == t_segs:
            d = (centers[-1] - centers[-2]).normalized()
        else:
            d = (centers[i + 1] - centers[i - 1]).normalized()
        tangents.append(d)

    init_up = Vector((1, 0, 0)) if abs(tangents[0].z) > 0.9 else Vector((0, 0, 1))
    N = tangents[0].cross(init_up).normalized()
    B = tangents[0].cross(N).normalized()
    normals, binormals = [N.copy()], [B.copy()]
    for i in range(1, t_segs + 1):
        q = tangents[i - 1].rotation_difference(tangents[i])
        N = (q @ N).normalized()
        B = tangents[i].cross(N).normalized()
        normals.append(N.copy())
        binormals.append(B.copy())

    bm = bmesh.new()
    rings = []
    for i in range(t_segs + 1):
        t = i / t_segs
        c = centers[i]
        flare = max(0.0, 1.0 - t * 3.4) ** 2 * 0.38 * r0
        burl = 1.0 + 0.11 * math.sin(t * math.pi * 3.5 + r0 * 3.0) * math.sin(t * math.pi)
        base_r = (r0 * (1.0 - t) + r1 * t) * burl + flare
        row = []
        for j in range(r_segs):
            a = (j / r_segs) * math.tau
            rib = 1.0 + flute * math.sin(a * 5.0 + t * math.tau * twist) + flute * 0.55 * math.cos(a * 8.0 - t * math.tau * 1.6)
            r = base_r * rib
            co = c + (normals[i] * math.cos(a) + binormals[i] * math.sin(a)) * r
            # Sculpt real 3D deep axe chop V-notch into west-southwest trunk flank (x < -0.5, z ~ 4.2m)!
            if chop_notch and 3.4 < co.z < 5.3 and co.x < c.x - 0.15 and co.y < c.y + 0.5:
                dz = abs(co.z - 4.35)
                if dz < 0.72:
                    bite = (1.0 - dz / 0.72) ** 1.35 * 0.92
                    dir_in = Vector((c.x - co.x, c.y - co.y, 0.0)).normalized()
                    co += dir_in * bite
            row.append(bm.verts.new(co))
        rings.append(row)

    for i in range(t_segs):
        for j in range(r_segs):
            nj = (j + 1) % r_segs
            bm.faces.new((rings[i][j], rings[i][nj], rings[i + 1][nj], rings[i + 1][j]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return make_obj(name, bm, mat)


def build_tree():
    reset_scene()
    rng = random.Random(77183)
    m_bark = mat_ancient_bark("OsmanthusBark")

    # Coordinate note: Three.js (x, y, z) -> Blender (x, -z, y) so GLB Y-up export lands at EXACT Three.js coords!
    def t2b(x, y, z):
        return (x, -z, y)

    parts = []

    # 1. Main deeply gnarled ancient trunk with sculpted 3D axe chop notch!
    trunk_pts = [
        t2b( 0.00, -0.3,  0.00),
        t2b(-0.25,  2.8,  0.42),
        t2b(-1.45,  5.8,  0.88),
        t2b(-2.65,  8.6,  0.18),
        t2b(-2.15, 11.4, -0.58),
        t2b(-2.78, 13.4, -0.15),
    ]
    parts.append(make_gnarled_branch("Trunk", trunk_pts, 2.32, 1.06, 36, 20, m_bark, flute=0.16, twist=1.2, chop_notch=True))

    # 6 dramatic gnarled buttress roots gripping the rockery mound
    for r in range(6):
        a = (r / 6.0) * math.tau + (rng.random() - 0.5) * 0.28
        L = 4.8 + rng.random() * 1.6
        rpts = [
            t2b(math.cos(a) * 0.9, 2.5 + rng.random() * 0.6, math.sin(a) * 0.9),
            t2b(math.cos(a) * (L * 0.45), 1.15, math.sin(a) * (L * 0.45)),
            t2b(math.cos(a + 0.14) * (L * 0.80), 0.45, math.sin(a + 0.14) * (L * 0.80)),
            t2b(math.cos(a + 0.20) * L, -0.18, math.sin(a + 0.20) * L),
        ]
        parts.append(make_gnarled_branch(f"Root_{r}", rpts, 0.82, 0.18, 14, 10, m_bark, flute=0.12, twist=0.5))

    # 6 monumental Tang-painting crooked primary boughs matching tree.js canopyNodes!
    bough_specs = [
        (8.6,  Vector((-1.00, 0.28,  0.20)), 18.8, 0.94, 0.16,  1.0),
        (11.2, Vector((-0.76, 0.70, -0.56)), 17.6, 0.88, -0.04, -1.0),
        (12.6, Vector((-0.22, 0.94,  0.14)), 15.4, 0.88, -0.06,  0.8),
        (9.6,  Vector((-0.44, 0.44,  0.86)), 16.4, 0.82, 0.14, -0.9),
        (10.6, Vector(( 0.95, 0.52,  0.16)), 16.2, 0.85, 0.10,  1.1),
        (11.4, Vector(( 0.64, 0.60, -0.78)), 15.6, 0.80, 0.06, -0.8),
    ]
    trunk_vecs_t = [
        Vector(( 0.00, -0.3,  0.00)), Vector((-0.25,  2.8,  0.42)),
        Vector((-1.45,  5.8,  0.88)), Vector((-2.65,  8.6,  0.18)),
        Vector((-2.15, 11.4, -0.58)), Vector((-2.78, 13.4, -0.15)),
    ]
    up_t = Vector((0, 1, 0))
    for bi, (start_y, d_raw, L, r0, droop, crook) in enumerate(bough_specs):
        st = min(0.98, max(0.50, start_y / 13.4))
        p0 = catmull_rom(trunk_vecs_t, st)
        d = d_raw.normalized()
        side = d.cross(up_t).normalized()
        p1 = p0 + d * (L * 0.25) + side * (crook * 0.95) + Vector((0, 1.45, 0))
        p2 = p0 + d * (L * 0.52) - side * (crook * 0.85) + Vector((0, 0.85 - droop * 1.4, 0))
        p3 = p0 + d * (L * 0.78) + side * (crook * 0.75) + Vector((0, 1.15 - droop * 3.2, 0))
        p4 = p0 + d * L - side * (crook * 0.35) - Vector((0, droop * 4.0, 0))
        bpts_t = [p0, p1, p2, p3, p4]
        parts.append(make_gnarled_branch(f"Bough_{bi}", [t2b(v.x, v.y, v.z) for v in bpts_t], r0, r0 * 0.22, 20, 10, m_bark, flute=0.12, twist=0.8))

        for s in range(3):
            sp0 = catmull_rom(bpts_t, 0.38 + s * 0.26)
            sa = math.atan2(d.z, d.x) + (s - 1) * 0.82 + (rng.random() - 0.5) * 0.38
            sL = 5.4 + rng.random() * 4.2
            sd = Vector((math.cos(sa), 0.18 + rng.random() * 0.36, math.sin(sa))).normalized()
            sp1 = sp0 + sd * (sL * 0.48) + Vector(((rng.random() - 0.5) * 1.5, 1.15, (rng.random() - 0.5) * 1.5))
            sp2 = sp0 + sd * sL
            parts.append(make_gnarled_branch(f"Limb_{bi}_{s}", [t2b(v.x, v.y, v.z) for v in (sp0, sp1, sp2)], r0 * 0.42, 0.11, 10, 7, m_bark, flute=0.08, twist=0.4))

            for tw in range(2):
                ta = sa + (-0.65 if tw == 0 else 0.65)
                tL = 2.8 + rng.random() * 2.2
                tp1 = sp2 + Vector((math.cos(ta) * tL, 0.4 + rng.random() * 1.2, math.sin(ta) * tL))
                parts.append(make_gnarled_branch(f"Twig_{bi}_{s}_{tw}", [t2b(sp2.x, sp2.y, sp2.z), t2b(tp1.x, tp1.y, tp1.z)], 0.13, 0.04, 5, 5, m_bark, flute=0.0, twist=0.0))

    high_all = join_objects(parts, "OsmanthusTreeHigh")
    # Real 3D procedural ancient bark fissure displacement across the entire trunk & boughs!
    add_stone_displace(high_all, strength=0.085, scale=0.42, name="BarkFissure", depth=4)
    apply_all_modifiers(high_all)
    print(f"[osmanthus_tree] High-poly faces: {len(high_all.data.polygons)}")

    low_all = make_decimated_low(high_all, target_tris=18000, name="plaza_osmanthus_tree")
    bake_and_export_glb(
        high_all,
        low_all,
        asset_name="osmanthus_tree",
        tex_size=2048,
        cage_ext=0.22,
        ray_dist=0.55,
        uv_unwrap=True,
    )


def build_axe():
    """Colossal forged 吴刚巨斧 (Wu Gang's crescent moon battle-axe) with bevelled forged head,
    gleaming lunar-steel crescent blade, archaic cloud socket collar, rear counter-spike,
    banded ancient ironwood shaft & bronze pommel ring!"""
    reset_scene()
    m_bronze = mat_patinated_bronze("AxeForgedBronze")
    m_steel = mat_lunar_steel("AxeLunarSteel")
    m_wood = mat_ancient_bark("AxeIronwood")

    parts = []

    # Local frame matches tree.js axeGroup: origin = blade socket; +X = blade edge; -Z in Blender (+Y in Three.js)
    # Wait: in Three.js Y-up, shaft ran along -Y -> in Blender Z-up, Three.js Y maps to Blender +Z!
    # So shaft runs along -Z in Blender, +X = cutting edge, +Y = blade thickness!
    def make_blade_mesh(name, profile_2d, half_thick, mat, bevel_w=0.025):
        bm = bmesh.new()
        front = [bm.verts.new((x, -half_thick, z)) for (x, z) in profile_2d]
        back = [bm.verts.new((x, half_thick, z)) for (x, z) in profile_2d]
        bm.faces.new(front)
        bm.faces.new(list(reversed(back)))
        n = len(profile_2d)
        for i in range(n):
            ni = (i + 1) % n
            bm.faces.new((front[i], back[i], back[ni], front[ni]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        ob = make_obj(name, bm, mat)
        if bevel_w > 0:
            add_bevel(ob, width=bevel_w, segments=3, angle_deg=25.0)
        return ob

    # Forged heavy crescent axe body (dark bronze-iron with archaic moon-cutout cheek relief)
    body_prof = [
        (-0.34,  0.34), ( 0.15,  0.46), ( 0.65,  0.76), ( 1.08,  1.12),
        ( 1.24,  0.62), ( 1.30,  0.00), ( 1.24, -0.62), ( 1.08, -1.12),
        ( 0.65, -0.76), ( 0.15, -0.46), (-0.34, -0.34),
    ]
    parts.append(make_blade_mesh("AxeBody", body_prof, 0.12, m_bronze, 0.032))

    # Gleaming razor-bevelled lunar-steel crescent cutting edge protruding cleanly in front!
    bm_e = bmesh.new()
    inner_arc = [
        (0.95, 1.02), (1.16, 0.56), (1.22, 0.00), (1.16, -0.56), (0.95, -1.02)
    ]
    outer_arc = [
        (1.24, 1.26), (1.50, 0.68), (1.60, 0.00), (1.50, -0.68), (1.24, -1.26)
    ]
    n = len(inner_arc)
    v_in_f = [bm_e.verts.new((x, -0.075, z)) for (x, z) in inner_arc]
    v_in_b = [bm_e.verts.new((x,  0.075, z)) for (x, z) in inner_arc]
    v_out = [bm_e.verts.new((x, 0.0, z)) for (x, z) in outer_arc]  # sharp honed knife edge!
    for i in range(n - 1):
        bm_e.faces.new((v_in_f[i], v_out[i], v_out[i + 1], v_in_f[i + 1]))
        bm_e.faces.new((v_in_b[i], v_in_b[i + 1], v_out[i + 1], v_out[i]))
        bm_e.faces.new((v_in_f[i], v_in_f[i + 1], v_in_b[i + 1], v_in_b[i]))
    bm_e.faces.new((v_in_f[0], v_in_b[0], v_out[0]))
    bm_e.faces.new((v_in_f[-1], v_out[-1], v_in_b[-1]))
    bmesh.ops.recalc_face_normals(bm_e, faces=bm_e.faces)
    parts.append(make_obj("AxeEdge", bm_e, m_steel))

    # Heavy engraved bronze socket collar + rear armor-piercing counter-spike + finial cap
    bm_s = bmesh.new()
    bmesh.ops.create_cone(bm_s, cap_ends=True, segments=12, radius1=0.28, radius2=0.26, depth=0.92)
    bmesh.ops.translate(bm_s, verts=bm_s.verts, vec=(-0.22, 0, 0))
    ob_s = make_obj("AxeSocket", bm_s, m_bronze)
    add_bevel(ob_s, width=0.02, segments=2)
    parts.append(ob_s)

    bm_sp = bmesh.new()
    bmesh.ops.create_cone(bm_sp, cap_ends=True, segments=6, radius1=0.19, radius2=0.015, depth=0.82)
    bmesh.ops.rotate(bm_sp, verts=bm_sp.verts, matrix=Matrix.Rotation(-math.pi * 0.5, 3, "Y"))
    bmesh.ops.translate(bm_sp, verts=bm_sp.verts, vec=(-0.78, 0, 0))
    parts.append(make_obj("AxeBackSpike", bm_sp, m_bronze))

    bm_cap = bmesh.new()
    bmesh.ops.create_cone(bm_cap, cap_ends=True, segments=8, radius1=0.22, radius2=0.02, depth=0.46)
    bmesh.ops.translate(bm_cap, verts=bm_cap.verts, vec=(-0.22, 0, 0.92))
    parts.append(make_obj("AxeTopCap", bm_cap, m_bronze))

    # Slightly curved ancient ironwood shaft (-Z in Blender = -Y in Three.js)
    shaft_pts = [
        (-0.22, 0.0,  0.76), (-0.22, 0.0, -0.45),
        (-0.34, 0.0, -2.25), (-0.26, 0.0, -4.45), (-0.08, 0.0, -6.22),
    ]
    parts.append(make_gnarled_branch("AxeShaft", shaft_pts, 0.17, 0.145, 22, 12, m_wood, flute=0.04, twist=0.3))

    # Decorative cast-bronze reinforcement rings & heavy hanging pommel ring
    for hz, hx in [(-1.2, -0.27), (-3.2, -0.32), (-5.0, -0.21), (-5.95, -0.10)]:
        bm_r = bmesh.new()
        bmesh.ops.create_cone(bm_r, cap_ends=True, segments=12, radius1=0.21, radius2=0.21, depth=0.22)
        bmesh.ops.translate(bm_r, verts=bm_r.verts, vec=(hx, 0, hz))
        ob_r = make_obj(f"ShaftBand_{hz}", bm_r, m_bronze)
        add_bevel(ob_r, width=0.015, segments=2)
        parts.append(ob_r)

    # Pommel sphere + cast-bronze hanging ring
    bm_p = bmesh.new()
    bmesh.ops.create_icosphere(bm_p, subdivisions=2, radius=0.24)
    bmesh.ops.translate(bm_p, verts=bm_p.verts, vec=(-0.06, 0, -6.34))
    parts.append(make_obj("Pommel", bm_p, m_bronze))

    bm_ring = bmesh.new()
    n_maj, n_min = 20, 8
    R_maj, r_min = 0.28, 0.052
    ring_grid = []
    for i in range(n_maj):
        a = (i / n_maj) * math.tau
        row = []
        for j in range(n_min):
            b = (j / n_min) * math.tau
            x = -0.06 + (R_maj + r_min * math.cos(b)) * math.cos(a)
            y = r_min * math.sin(b)
            z = -6.70 + (R_maj + r_min * math.cos(b)) * math.sin(a)
            row.append(bm_ring.verts.new((x, y, z)))
        ring_grid.append(row)
    for i in range(n_maj):
        ni = (i + 1) % n_maj
        for j in range(n_min):
            nj = (j + 1) % n_min
            bm_ring.faces.new((ring_grid[i][j], ring_grid[ni][j], ring_grid[ni][nj], ring_grid[i][nj]))
    bmesh.ops.recalc_face_normals(bm_ring, faces=bm_ring.faces)
    parts.append(make_obj("PommelRing", bm_ring, m_bronze))

    high_all = join_objects(parts, "WuGangAxeHigh")
    print(f"[wugang_axe] High-poly faces: {len(high_all.data.polygons)}")

    low_all = make_decimated_low(high_all, target_tris=4200, name="plaza_wugang_axe")
    bake_and_export_glb(
        high_all,
        low_all,
        asset_name="wugang_axe",
        tex_size=1024,
        cage_ext=0.09,
        ray_dist=0.22,
        uv_unwrap=True,
    )


if __name__ == "__main__":
    build_tree()
    build_axe()
