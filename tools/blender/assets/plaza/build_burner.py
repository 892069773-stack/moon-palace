# ============================================================================
#  tools/blender/assets/plaza/build_burner.py
#  Generates High-Poly sculpted Monumental Bronze Boshan Tripod Incense Burner
#  (青铜博山大鼎: carved octagonal Hanbaiyu marble 须弥座 dais + 3 heavy archaic
#  兽面柱足 beast-mask pillar legs + deep 3D 饕餮/云雷 relief belly + notched
#  扉棱 flanges + braided 冲天耳 ears + rocky openwork 博山 mountain lid) ->
#  bakes 2K Normal/ORM/BaseColor -> public/assets/plaza/burner.glb (~12k tris).
#  Run: /Applications/Blender.app/Contents/MacOS/Blender -b --python tools/blender/assets/plaza/build_burner.py
# ============================================================================
import os
import sys
import math
import bpy
import bmesh
from mathutils import Vector, Matrix

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _plaza_bake import (
    reset_scene,
    add_bevel,
    add_stone_displace,
    apply_all_modifiers,
    join_objects,
    set_smooth_weighted,
    mat_carved_marble,
    mat_patinated_bronze,
    make_decimated_low,
    bake_and_export_glb,
)


def make_mesh_obj(name, bm, mat):
    mesh = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    set_smooth_weighted(obj)
    return obj


def make_lathe(name, profile, segs, mat, z_off=0.0, relief_fn=None):
    bm = bmesh.new()
    rings = []
    for r, zh in profile:
        row = []
        for i in range(segs):
            a = (i / segs) * math.tau
            dr = relief_fn(a, zh, r) if relief_fn else 0.0
            rr = max(0.002, r + dr)
            row.append(bm.verts.new((math.cos(a) * rr, math.sin(a) * rr, z_off + zh)))
        rings.append(row)
    for k in range(len(rings) - 1):
        for i in range(segs):
            ni = (i + 1) % segs
            bm.faces.new((rings[k][i], rings[k][ni], rings[k + 1][ni], rings[k + 1][i]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return make_mesh_obj(name, bm, mat)


def make_oct_tier(name, r_bot, r_top, z0, z1, mat, bevel_w=0.032):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=8, radius1=r_bot, radius2=r_top, depth=z1 - z0)
    bmesh.ops.translate(bm, verts=bm.verts, vec=(0, 0, (z0 + z1) * 0.5))
    obj = make_mesh_obj(name, bm, mat)
    add_bevel(obj, width=bevel_w, segments=2, angle_deg=26.0)
    return obj


def make_tube_curve(name, pts, radii, radial_segs, mat, closed_ends=True):
    bm = bmesh.new()
    rings = []
    n = len(pts)
    vecs = [Vector(p) for p in pts]
    tangents = []
    for i in range(n):
        if i == 0:
            t = (vecs[1] - vecs[0]).normalized()
        elif i == n - 1:
            t = (vecs[-1] - vecs[-2]).normalized()
        else:
            t = (vecs[i + 1] - vecs[i - 1]).normalized()
        tangents.append(t)

    # Twist-free parallel-transport frame so upright 冲天耳 loops never pinch at bends!
    init_up = Vector((0, 1, 0)) if abs(tangents[0].y) < 0.9 else Vector((1, 0, 0))
    nrm = tangents[0].cross(init_up).normalized()
    bnrm = tangents[0].cross(nrm).normalized()
    for i, p in enumerate(vecs):
        if i > 0:
            q = tangents[i - 1].rotation_difference(tangents[i])
            nrm = (q @ nrm).normalized()
            bnrm = tangents[i].cross(nrm).normalized()
        r = radii[i] if isinstance(radii, (list, tuple)) else radii
        row = []
        for j in range(radial_segs):
            a = (j / radial_segs) * math.tau
            co = p + (nrm * math.cos(a) + bnrm * math.sin(a)) * r
            row.append(bm.verts.new(co))
        rings.append(row)
    for k in range(n - 1):
        for j in range(radial_segs):
            nj = (j + 1) % radial_segs
            bm.faces.new((rings[k][j], rings[k][nj], rings[k + 1][nj], rings[k + 1][j]))
    if closed_ends:
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return make_mesh_obj(name, bm, mat)


def taotie_belly_relief(angle, zh, r):
    """Procedural 3D Shang/Zhou 饕餮纹 (taotie beast mask) & 云雷纹 (cloud-thunder spiral)
    relief carved directly into the high-poly cauldron belly mesh!"""
    # Band 1: Lower hanging cicada-blade lappets (蕉叶纹, zh in 1.72..2.22)
    if 1.72 <= zh <= 2.22:
        t = (zh - 1.72) / 0.50
        petal = abs(math.sin(angle * 9.0))
        mask = 1.0 if petal > (1.0 - t * 0.85) else 0.0
        ridge = math.sin(angle * 36.0) * 0.012
        return (0.042 * mask + ridge) * math.sin(t * math.pi)
    # Band 2: Main monumental 饕餮 beast-mask frieze (zh in 2.34..3.12, 3 masks around circumference!)
    if 2.34 <= zh <= 3.12:
        t = (zh - 2.34) / 0.78
        # 3 symmetric beast faces aligned between the 6 flanges
        local_a = ((angle * 3.0 / math.tau) % 1.0) * 2.0 - 1.0  # -1..+1 per face
        ax = abs(local_a)
        # Bulging pair of taotie eyes at ax ~ 0.28, t ~ 0.52
        eye_d = math.hypot((ax - 0.28) * 3.2, (t - 0.52) * 3.4)
        eye = max(0.0, 1.0 - eye_d) ** 1.6 * 0.115
        # Sweeping scrolled brow horn above eyes
        brow_y = 0.74 - 0.18 * math.cos(ax * math.pi * 1.4)
        brow = math.exp(-((t - brow_y) * 9.5) ** 2) * (0.85 if 0.08 < ax < 0.78 else 0.0) * 0.062
        # Central nose ridge & curled jaw scrolls
        nose = math.exp(-(ax * 14.0) ** 2) * (0.9 if 0.15 < t < 0.82 else 0.0) * 0.075
        jaw = math.exp(-((t - 0.24) * 9.0) ** 2) * (0.75 if 0.14 < ax < 0.85 else 0.0) * 0.055
        # Background fine 云雷纹 spiral meander key-pattern
        thunder = (math.sin(angle * 48.0) * math.sin(t * math.pi * 12.0)) * 0.016
        return (eye + brow + nose + jaw + thunder) * min(1.0, math.sin(t * math.pi) * 2.4)
    # Band 3: Upper neck 回纹 cloud-scroll collar (zh in 3.20..3.52)
    if 3.20 <= zh <= 3.52:
        t = (zh - 3.20) / 0.32
        fret = (1.0 if math.sin(angle * 36.0) * math.cos(t * math.pi * 4.0) > 0.0 else -0.4) * 0.028
        return fret * math.sin(t * math.pi)
    return 0.0


def build():
    reset_scene()
    m_marble = mat_carved_marble("BurnerMarble")
    m_bronze = mat_patinated_bronze("BurnerBronze")

    marble_objs = []
    bronze_objs = []

    # -------------------------------------------------------------------------
    # 1. Carved Octagonal White-Marble Sumeru Dais (z = 0..0.96 m)
    # -------------------------------------------------------------------------
    marble_objs.append(make_oct_tier("Dais1", 5.15, 4.88, 0.00, 0.30, m_marble, bevel_w=0.04))
    marble_objs.append(make_oct_tier("Dais2", 4.42, 4.18, 0.30, 0.56, m_marble, bevel_w=0.035))
    # Recessed 束腰 carved waist + overhanging top platform
    marble_objs.append(make_oct_tier("DaisWaist", 3.68, 3.62, 0.56, 0.78, m_marble, bevel_w=0.025))
    marble_objs.append(make_oct_tier("DaisTop", 3.88, 3.80, 0.78, 0.96, m_marble, bevel_w=0.032))
    # 8 corner relief lotus bosses around the Sumeru waist
    for k in range(8):
        a = (k / 8.0) * math.tau + math.pi / 8.0
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=0.36)
        bmesh.ops.scale(bm, verts=bm.verts, vec=(0.7, 1.0, 0.65))
        bmesh.ops.rotate(bm, verts=bm.verts, matrix=Matrix.Rotation(a, 3, "Z"))
        bmesh.ops.translate(bm, verts=bm.verts, vec=(math.cos(a) * 3.55, math.sin(a) * 3.55, 0.67))
        ob = make_mesh_obj(f"DaisBoss_{k}", bm, m_marble)
        add_bevel(ob, width=0.025, segments=2)
        marble_objs.append(ob)

    # -------------------------------------------------------------------------
    # 2. Monumental Archaic Cast-Bronze Tripod Cauldron (z = 0.94..6.15 m)
    #    Seated 2 cm into marble dais top (0.96) so feet never show any daylight rim!
    # -------------------------------------------------------------------------
    base_z = 0.94

    # A. 3 Massive Beast-Mask Pillar Legs (兽面柱足) with lotus footpads & notched flanges
    for k in range(3):
        a = (k / 3.0) * math.tau + math.pi / 6.0
        fx, fy = math.cos(a), math.sin(a)
        leg_prof = [
            (0.76, 0.00), (0.72, 0.14), (0.60, 0.24),
            (0.56, 0.32), (0.42, 0.58), (0.39, 1.05),
            (0.45, 1.38), (0.64, 1.56), (0.66, 1.82),  # bulging beast-mask knee
            (0.56, 2.02), (0.62, 2.18),
        ]
        leg = make_lathe(f"Leg_{k}", leg_prof, 18, m_bronze, z_off=base_z)
        leg.location = (fx * 1.82, fy * 1.82, 0.0)
        bpy.ops.object.select_all(action="DESELECT")
        leg.select_set(True)
        bpy.context.view_layer.objects.active = leg
        bpy.ops.object.transform_apply(location=True)
        bronze_objs.append(leg)

        # Sculpted outward-facing beast-mask snout flange & eyes on each tripod knee!
        for s_eye in (-0.24, 0.24):
            bm = bmesh.new()
            bmesh.ops.create_icosphere(bm, subdivisions=2, radius=0.14)
            ea = a + s_eye
            bmesh.ops.translate(bm, verts=bm.verts, vec=(fx * 1.82 + math.cos(ea) * 0.62, fy * 1.82 + math.sin(ea) * 0.62, base_z + 1.72))
            bronze_objs.append(make_mesh_obj(f"LegEye_{k}_{s_eye}", bm, m_bronze))

        # Notched archaic vertical fin (扉棱) down outer front of each leg
        bm_f = bmesh.new()
        for seg in range(5):
            zh = base_z + 0.55 + seg * 0.28
            res = bmesh.ops.create_cube(bm_f, size=1.0)
            verts = res["verts"]
            bmesh.ops.scale(bm_f, verts=verts, vec=(0.24, 0.09, 0.20))
            bmesh.ops.rotate(bm_f, verts=verts, matrix=Matrix.Rotation(a, 3, "Z"))
            bmesh.ops.translate(bm_f, verts=verts, vec=(fx * 2.28, fy * 2.28, zh))
        bronze_objs.append(make_mesh_obj(f"LegFlange_{k}", bm_f, m_bronze))

    # B. Deep Swelling Archaic Belly with Real 3D Carved 饕餮纹 & 云雷纹 Relief!
    belly_prof = [
        (0.02, 1.38), (0.85, 1.42), (1.42, 1.50), (1.82, 1.68),
        (2.08, 1.86), (2.24, 2.06), (2.34, 2.24),
        (2.44, 2.30), (2.44, 2.34),  # lower cast bowstring cordon
        (2.38, 2.40), (2.41, 2.55), (2.42, 2.72), (2.39, 2.90), (2.31, 3.06), (2.22, 3.16),
        (2.34, 3.18), (2.34, 3.22),  # upper cast bowstring cordon
        (2.04, 3.30), (1.96, 3.42), (2.06, 3.52),
        (2.48, 3.60), (2.50, 3.74), (2.42, 3.80),  # broad archaic lip flange
        (1.88, 3.80), (1.76, 3.30), (0.02, 3.22),
    ]
    bronze_objs.append(make_lathe("CauldronBelly", belly_prof, 96, m_bronze, z_off=base_z, relief_fn=taotie_belly_relief))

    # 6 Notched Vertical Archaic Flanges (扉棱) + 24 Cast Ritual Bosses (乳钉)
    for f_idx in range(6):
        a = (f_idx / 6.0) * math.tau
        bm = bmesh.new()
        for notch in range(6):
            zh = base_z + 2.30 + notch * 0.165
            res = bmesh.ops.create_cube(bm, size=1.0)
            vs = res["verts"]
            bmesh.ops.scale(bm, verts=vs, vec=(0.24, 0.085, 0.12))
            bmesh.ops.rotate(bm, verts=vs, matrix=Matrix.Rotation(a, 3, "Z"))
            bmesh.ops.translate(bm, verts=vs, vec=(math.cos(a) * 2.44, math.sin(a) * 2.44, zh))
        bronze_objs.append(make_mesh_obj(f"BellyFlange_{f_idx}", bm, m_bronze))

    bm_boss = bmesh.new()
    for b_idx in range(24):
        a = (b_idx / 24.0) * math.tau
        for zh_off, rad in [(2.28, 2.40), (3.19, 2.30)]:
            sub = bmesh.new()
            bmesh.ops.create_icosphere(sub, subdivisions=2, radius=0.075)
            bmesh.ops.translate(sub, verts=sub.verts, vec=(math.cos(a) * rad, math.sin(a) * rad, base_z + zh_off))
            vm = {v.index: bm_boss.verts.new(v.co) for v in sub.verts}
            for f in sub.faces:
                bm_boss.faces.new([vm[v.index] for v in f.verts])
            sub.free()
    bronze_objs.append(make_mesh_obj("BellyBosses", bm_boss, m_bronze))

    # C. Two Monumental Pierced & Double-Ribbed Upright Ritual Ears (冲天耳)
    for sx in (-1.0, 1.0):
        ear_pts = [
            (sx * 2.12, 0.0, base_z + 3.55),
            (sx * 2.68, 0.0, base_z + 3.92),
            (sx * 2.74, 0.0, base_z + 4.55),
            (sx * 2.48, 0.0, base_z + 5.02),
            (sx * 2.02, 0.0, base_z + 4.92),
            (sx * 1.90, 0.0, base_z + 4.35),
            (sx * 1.94, 0.0, base_z + 3.68),
        ]
        bronze_objs.append(make_tube_curve(f"EarOuter_{sx}", ear_pts, 0.17, 10, m_bronze))
        # Twin inner carved decorative bead ribs flanking each ear
        for dy in (-0.11, 0.11):
            rib_pts = [(p[0] * 0.99, dy, p[2]) for p in ear_pts]
            bronze_objs.append(make_tube_curve(f"EarRib_{sx}_{dy}", rib_pts, 0.055, 6, m_bronze))

    # D. Sculpted Rocky Openwork 博山 (Boshan Celestial Mountain) Dome Lid!
    # Ring collar + 8 curved arched mountain ribs + overlapping craggy peaks around smoke vents
    lid_ring = make_lathe("LidCollar", [(1.72, 3.74), (1.92, 3.80), (1.88, 3.94), (1.66, 3.96), (1.62, 3.76)], 36, m_bronze, z_off=base_z)
    bronze_objs.append(lid_ring)

    # Layered overlapping sculpted Boshan mountain crags (leaving true pierced smoke vents between peaks!)
    for tier, (n_peaks, rad, z_p, h_p, w_p) in enumerate([
        (8, 1.48, base_z + 3.92, 0.72, 0.42),
        (6, 0.96, base_z + 4.26, 0.88, 0.36),
        (4, 0.46, base_z + 4.62, 0.84, 0.28),
    ]):
        for p in range(n_peaks):
            a = (p / n_peaks) * math.tau + tier * 0.42
            # Sculpted craggy triangular mountain pinnacle leaning inward toward summit
            bm = bmesh.new()
            bmesh.ops.create_cone(bm, cap_ends=True, segments=6, radius1=w_p, radius2=0.04, depth=h_p)
            bmesh.ops.scale(bm, verts=bm.verts, vec=(0.75, 1.25, 1.0))
            bmesh.ops.translate(bm, verts=bm.verts, vec=(0, 0, h_p * 0.42))
            m = Matrix.Translation((math.cos(a) * rad, math.sin(a) * rad, z_p)) @ Matrix.Rotation(a, 4, "Z") @ Matrix.Rotation(-0.36, 4, "Y")
            bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
            ob = make_mesh_obj(f"BoshanPeak_{tier}_{p}", bm, m_bronze)
            add_stone_displace(ob, strength=0.055, scale=0.42, name=f"Crag_{tier}_{p}", depth=2)
            bronze_objs.append(ob)

    # Central sacred Boshan summit spire + cloud finial (z = base_z + 4.90..5.75)
    bronze_objs.append(make_lathe("BoshanSummit", [
        (0.42, 4.86), (0.34, 5.10), (0.22, 5.36), (0.28, 5.44), (0.14, 5.62), (0.02, 5.82)
    ], 14, m_bronze, z_off=base_z))

    # Apply subtle stone erosion to marble dais, cast bronze micro-texture to cauldron
    marble_high = join_objects(marble_objs, "BurnerMarbleHigh")
    sub_m = marble_high.modifiers.new("Sub", "SUBSURF")
    sub_m.subdivision_type = "SIMPLE"
    sub_m.levels = 1
    add_stone_displace(marble_high, strength=0.016, scale=0.55, name="MarbleErode", depth=2)
    apply_all_modifiers(marble_high)

    bronze_high = join_objects(bronze_objs, "BurnerBronzeHigh")

    high_all = join_objects([marble_high, bronze_high], "BurnerHigh")
    print(f"[burner] High-poly total faces: {len(high_all.data.polygons)}")

    low_all = make_decimated_low(high_all, target_tris=12500, name="plaza_burner")
    bake_and_export_glb(
        high_all,
        low_all,
        asset_name="burner",
        tex_size=2048,
        cage_ext=0.14,
        ray_dist=0.38,
        uv_unwrap=True,
    )


if __name__ == "__main__":
    build()
