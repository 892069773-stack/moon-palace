# ============================================================================
#  tools/blender/assets/plaza/build_jade_rabbit.py
#  Generates High-Poly sculpted Tang/Han Celadon-Jade 玉兔捣药 Stone Mortar Statue
#  atop a carved white-marble circular double-lotus Sumeru plinth:
#  - Smooth Subsurf organic rabbit anatomy (haunches, folded hind legs, arched spine,
#    draped celestial Tang 披帛 ribbon relief, sculpted head with eye/cheek/muzzle planes,
#    cupped curved sweeping ears with concave inner-ear hollows, forepaws holding faceted
#    jade pestle plunging into a fluted carved lotus-waist stone alchemy mortar!)
#  -> bakes 2K Normal/ORM/BaseColor -> public/assets/plaza/jade_rabbit.glb (~14k tris).
#  Run: /Applications/Blender.app/Contents/MacOS/Blender -b --python tools/blender/assets/plaza/build_jade_rabbit.py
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
    mat_celadon_jade,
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


def make_lathe(name, profile, segs, mat, cx=0, cy=0, z0=0, flute_fn=None):
    bm = bmesh.new()
    rings = []
    for r, zh in profile:
        row = []
        for i in range(segs):
            a = (i / segs) * math.tau
            dr = flute_fn(a, zh, r) if flute_fn else 0.0
            rr = max(0.002, r + dr)
            row.append(bm.verts.new((cx + math.cos(a) * rr, cy + math.sin(a) * rr, z0 + zh)))
        rings.append(row)
    for k in range(len(rings) - 1):
        for i in range(segs):
            ni = (i + 1) % segs
            bm.faces.new((rings[k][i], rings[k][ni], rings[k + 1][ni], rings[k + 1][i]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return make_obj(name, bm, mat)


def make_loft_tube(name, pts, radii, radial_segs, mat, scale_xy=None):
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

    # Twist-free parallel-transport frame along the loft spine (zero neck/elbow pinches!)
    init_up = Vector((1, 0, 0)) if abs(tangents[0].z) > 0.92 else Vector((0, 0, 1))
    nrm = tangents[0].cross(init_up).normalized()
    bnrm = tangents[0].cross(nrm).normalized()
    for i, p in enumerate(vecs):
        if i > 0:
            q = tangents[i - 1].rotation_difference(tangents[i])
            nrm = (q @ nrm).normalized()
            bnrm = tangents[i].cross(nrm).normalized()
        r = radii[i] if isinstance(radii, (list, tuple)) else radii
        sx, sy = scale_xy[i] if scale_xy else (1.0, 1.0)
        row = []
        for j in range(radial_segs):
            a = (j / radial_segs) * math.tau
            co = p + (nrm * (math.cos(a) * sx) + bnrm * (math.sin(a) * sy)) * r
            row.append(bm.verts.new(co))
        rings.append(row)
    for k in range(n - 1):
        for j in range(radial_segs):
            nj = (j + 1) % radial_segs
            bm.faces.new((rings[k][j], rings[k][nj], rings[k + 1][nj], rings[k + 1][j]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return make_obj(name, bm, mat)


def make_sculpted_ear(name, side, base_z, mat):
    """Sculpt a graceful sweeping curved rabbit ear with concave inner-ear hollow!"""
    # Coordinate convention in Blender: +X right, -Y front (maps to +Z in Three.js Y-up!), +Z up
    bm = bmesh.new()
    u_segs = 10
    v_segs = 14
    spine = [
        Vector((side * 0.22, -0.02, base_z + 3.96)),
        Vector((side * 0.42,  0.34, base_z + 4.65)),
        Vector((side * 0.56,  0.82, base_z + 5.26)),
        Vector((side * 0.60,  1.24, base_z + 5.66)),
        Vector((side * 0.56,  1.48, base_z + 5.82)),
    ]

    def eval_spine(t):
        ft = t * (len(spine) - 1)
        i0 = min(len(spine) - 2, int(ft))
        frac = ft - i0
        return spine[i0].lerp(spine[i0 + 1], frac)

    rings = []
    for iv in range(v_segs + 1):
        v = iv / v_segs
        c = eval_spine(v)
        # Ear width profile: narrows at base, swells gracefully mid-ear, tapers to rounded tip
        w_ear = (0.14 + 0.16 * math.sin(v * math.pi * 0.90)) * (1.0 - 0.68 * (v ** 2.2))
        t_ear = (0.095 + 0.04 * math.sin(v * math.pi)) * (1.0 - 0.58 * (v ** 1.8))
        # Local cross-section around ear axis with concave spoon hollow facing forward (-Y)!
        row = []
        for iu in range(u_segs):
            a = (iu / u_segs) * math.tau
            ca, sa = math.cos(a), math.sin(a)
            # Spoon concavity on front face (sa < 0)
            hollow = 0.055 * max(0.0, -sa) * math.sin(v * math.pi)
            lx = ca * w_ear
            ly = sa * t_ear + hollow
            # Rotate cross-section subtly outward
            ang_out = side * -0.45
            rx = lx * math.cos(ang_out) - ly * math.sin(ang_out)
            ry = lx * math.sin(ang_out) + ly * math.cos(ang_out)
            row.append(bm.verts.new(c + Vector((rx, ry, 0))))
        rings.append(row)
    for iv in range(v_segs):
        for iu in range(u_segs):
            niu = (iu + 1) % u_segs
            bm.faces.new((rings[iv][iu], rings[iv][niu], rings[iv + 1][niu], rings[iv + 1][iu]))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = make_obj(name, bm, mat)
    sub = ob.modifiers.new("Sub", "SUBSURF"); sub.levels = 1
    return ob


def build():
    reset_scene()
    m_marble = mat_carved_marble("RabbitPlinthMarble")
    m_jade = mat_celadon_jade("RabbitCeladonJade")

    # Note on coordinate system: Blender exports +Z -> Three.js +Y, and Blender -Y -> Three.js +Z.
    # So front of statue (mortar side, +Z in Three.js) is -Y in Blender!
    plinth_objs = []
    jade_objs = []

    # -------------------------------------------------------------------------
    # 1. Carved Circular White-Marble Lotus Sumeru Plinth (z = 0..1.65 m)
    # -------------------------------------------------------------------------
    plinth_prof = [
        (0.02, 0.00), (4.68, 0.00), (4.65, 0.26), (4.22, 0.34),
        (4.18, 0.60), (3.58, 0.72), (3.32, 1.05), (3.76, 1.38),
        (3.64, 1.60), (3.22, 1.65), (0.02, 1.65)
    ]
    plinth_objs.append(make_lathe("CircularPlinth", plinth_prof, 48, m_marble))

    # 24 crisp sculpted 3D lotus petals visibly crowning the flaring upper Sumeru lotus belt!
    for i in range(24):
        a = (i / 24.0) * math.tau
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0)
        bmesh.ops.scale(bm, verts=bm.verts, vec=(0.22, 0.36, 0.42))
        m_rot = Matrix.Rotation(a, 4, "Z") @ Matrix.Translation((3.66, 0, 1.32)) @ Matrix.Rotation(0.36, 4, "Y")
        bmesh.ops.transform(bm, matrix=m_rot, verts=bm.verts)
        plinth_objs.append(make_obj(f"PlinthPetal_{i}", bm, m_marble))

    # -------------------------------------------------------------------------
    # 2. Carved Celadon-Jade Alchemy Mortar (玉臼, front at y = -1.20)
    #    Seated 3 cm into plinth top (1.65) so zero white hairline gap at base!
    # -------------------------------------------------------------------------
    base_z = 1.62

    def mortar_flute(ang, zh, r):
        if 0.35 < zh < 1.75:
            # Fluted lotus-ribbed chalice body + carved cloud-ring belt at waist
            flute = math.cos(ang * 16.0) * 0.032 * math.sin(((zh - 0.35) / 1.40) * math.pi)
            ring = 0.065 * math.exp(-((zh - 0.86) * 12.0) ** 2) * (1.0 + 0.15 * math.cos(ang * 24.0))
            return flute + ring
        return 0.0

    mortar_prof = [
        (0.02, 0.00), (0.98, 0.00), (0.92, 0.16), (0.84, 0.32),
        (0.56, 0.72), (0.58, 0.96), (0.74, 1.32), (1.06, 1.86),
        (1.04, 2.08), (0.84, 2.08), (0.70, 1.62), (0.02, 1.56)
    ]
    jade_objs.append(make_lathe("JadeMortar", mortar_prof, 48, m_jade, 0.0, -1.20, base_z, flute_fn=mortar_flute))

    # -------------------------------------------------------------------------
    # 3. Sculpted Organic Tang Celadon-Jade Rabbit (玉兔, seated at y = +0.58)
    # -------------------------------------------------------------------------
    # Main continuous crouching haunches -> arched torso -> slender neck -> sculpted Tang rabbit head & muzzle!
    body_pts = [
        (0.0,  1.28, base_z + 0.62),  # seated rear haunch
        (0.0,  0.80, base_z + 0.98),  # plump crouched rump
        (0.0,  0.64, base_z + 1.84),  # gracefully arched lumbar back
        (0.0,  0.34, base_z + 2.66),  # upright chest
        (0.0,  0.16, base_z + 3.16),  # slender upright neck
        (0.0, -0.02, base_z + 3.58),  # cranium / crown
        (0.0, -0.34, base_z + 3.52),  # gentle cheek plane
        (0.0, -0.68, base_z + 3.36),  # tapered rabbit snout
        (0.0, -0.88, base_z + 3.28),  # delicate nose tip
    ]
    body_radii = [0.72, 1.16, 0.98, 0.78, 0.44, 0.56, 0.50, 0.30, 0.13]
    body_scales = [
        (1.06, 0.90), (1.08, 1.00), (0.92, 1.04), (0.90, 0.96),
        (0.84, 0.88), (0.86, 0.96), (0.94, 0.88), (0.84, 0.74), (0.72, 0.68),
    ]
    torso = make_loft_tube("RabbitTorsoHead", body_pts, body_radii, 28, m_jade, body_scales)
    sub_t = torso.modifiers.new("Sub", "SUBSURF"); sub_t.levels = 2
    jade_objs.append(torso)

    # Draped Tang carved jade stone collar / shoulder stole (云肩) + subtle anatomical brow, folded hind thighs & forelimbs
    collar_pts = [
        (-0.56,  0.12, base_z + 2.86),
        (-0.46, -0.26, base_z + 2.74),
        ( 0.00, -0.44, base_z + 2.68),
        ( 0.46, -0.26, base_z + 2.74),
        ( 0.56,  0.12, base_z + 2.86),
        ( 0.42,  0.54, base_z + 2.82),
        ( 0.00,  0.66, base_z + 2.80),
        (-0.42,  0.54, base_z + 2.82),
        (-0.56,  0.12, base_z + 2.86),
    ]
    collar = make_loft_tube("CloudCollar", collar_pts, [0.11] * 9, 10, m_jade, [(0.65, 1.25)] * 9)
    sub_c = collar.modifiers.new("Sub", "SUBSURF"); sub_c.levels = 1
    jade_objs.append(collar)

    for sx in (-1.0, 1.0):
        # Subtle carved almond eye ridge tucked cleanly into head silhouette (NOT popping out!)
        bm_e = bmesh.new(); bmesh.ops.create_icosphere(bm_e, subdivisions=2, radius=0.075)
        bmesh.ops.scale(bm_e, verts=bm_e.verts, vec=(0.55, 1.25, 0.85))
        bmesh.ops.translate(bm_e, verts=bm_e.verts, vec=(sx * 0.37, -0.34, base_z + 3.56))
        jade_objs.append(make_obj(f"EyeBead_{sx}", bm_e, m_jade))

        # Sculpted crouched muscular hind thigh + tucked foot resting solidly on plinth
        thigh_pts = [
            (sx * 0.68,  0.94, base_z + 1.02),
            (sx * 0.98,  0.58, base_z + 0.68),
            (sx * 0.90,  0.16, base_z + 0.32),
            (sx * 0.80, -0.36, base_z + 0.16),
        ]
        thigh = make_loft_tube(f"HindLeg_{sx}", thigh_pts, [0.56, 0.62, 0.36, 0.22], 16, m_jade)
        sub_l = thigh.modifiers.new("Sub", "SUBSURF"); sub_l.levels = 1
        jade_objs.append(thigh)

        # Graceful tapered forelimbs + delicate paws wrapping cleanly around the jade pestle
        arm_pts = [
            (sx * 0.58,  0.20, base_z + 2.82),
            (sx * 0.64, -0.36, base_z + 2.48),
            (sx * 0.36, -0.82, base_z + 2.48 + (0.14 if sx > 0 else -0.10)),
            (sx * 0.14, -1.04, base_z + 2.54 + (0.18 if sx > 0 else -0.12)),
        ]
        arm = make_loft_tube(f"ForeArm_{sx}", arm_pts, [0.24, 0.19, 0.15, 0.14], 14, m_jade)
        sub_a = arm.modifiers.new("Sub", "SUBSURF"); sub_a.levels = 1
        jade_objs.append(arm)

        # Sweeping sculpted cupped ears with concave hollows!
        jade_objs.append(make_sculpted_ear(f"Ear_{sx}", sx, base_z, m_jade))

    # Sculpted fluffy tail
    bm_tail = bmesh.new(); bmesh.ops.create_icosphere(bm_tail, subdivisions=3, radius=0.46)
    bmesh.ops.scale(bm_tail, verts=bm_tail.verts, vec=(0.95, 1.15, 0.92))
    bmesh.ops.translate(bm_tail, verts=bm_tail.verts, vec=(0, 1.98, base_z + 0.76))
    jade_objs.append(make_obj("RabbitTail", bm_tail, m_jade))

    # Flowing Tang celestial sculpted stone ribbon sash (披帛) draped across shoulders & trailing behind
    sash_pts = [
        (-0.82, -0.04, base_z + 2.74),
        (-1.12,  0.48, base_z + 2.08),
        (-1.08,  1.15, base_z + 1.54),
        ( 0.00,  1.58, base_z + 1.38),
        ( 1.08,  1.15, base_z + 1.54),
        ( 1.12,  0.48, base_z + 2.08),
        ( 0.82, -0.04, base_z + 2.74),
    ]
    sash = make_loft_tube("CelestialSash", sash_pts, [0.13, 0.18, 0.21, 0.22, 0.21, 0.18, 0.13], 10, m_jade, [(0.4, 1.2)] * 7)
    sub_s = sash.modifiers.new("Sub", "SUBSURF"); sub_s.levels = 1
    jade_objs.append(sash)

    # Faceted carved long Jade Pestle (玉杵) plunging cleanly into the mortar!
    pestle_pts = [
        (0.0, -1.18, base_z + 1.48),
        (0.0, -1.10, base_z + 2.15),
        (0.0, -0.96, base_z + 2.95),
        (0.0, -0.78, base_z + 3.85),
        (0.0, -0.70, base_z + 4.22),
    ]
    pestle = make_loft_tube("JadePestle", pestle_pts, [0.16, 0.11, 0.10, 0.12, 0.18], 12, m_jade)
    jade_objs.append(pestle)

    # Subtle hand-chiselled stone micro-texture on both marble plinth and celadon jade statue
    plinth_high = join_objects(plinth_objs, "RabbitPlinthHigh")
    sub_p = plinth_high.modifiers.new("Sub", "SUBSURF"); sub_p.subdivision_type = "SIMPLE"; sub_p.levels = 1
    add_stone_displace(plinth_high, strength=0.014, scale=0.45, name="PlinthErode", depth=2)
    apply_all_modifiers(plinth_high)

    jade_high = join_objects(jade_objs, "RabbitJadeHigh")
    add_stone_displace(jade_high, strength=0.010, scale=0.38, name="ChiselCarve", depth=2)
    apply_all_modifiers(jade_high)

    high_all = join_objects([plinth_high, jade_high], "JadeRabbitHigh")
    print(f"[jade_rabbit] High-poly faces: {len(high_all.data.polygons)}")

    low_all = make_decimated_low(high_all, target_tris=13500, name="plaza_jade_rabbit")
    bake_and_export_glb(
        high_all,
        low_all,
        asset_name="jade_rabbit",
        tex_size=2048,
        cage_ext=0.14,
        ray_dist=0.35,
        uv_unwrap=True,
    )


if __name__ == "__main__":
    build()
