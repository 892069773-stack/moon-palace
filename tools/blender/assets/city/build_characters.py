#!/usr/bin/env python3
# ============================================================================
#  tools/blender/assets/city/build_characters.py
#  V2 Sculpted Organic Subsurf Character Assets for 晦城 (Lower City):
#    1. bearer_cloaked.glb    (1024px, ~1.8k tris — continuous sculpted hooded cloak,
#                              draped mantle, hollow pointed cowl, swept curved wide
#                              sleeves, woven crimson waist sash, rounded boots)
#    2. petrified_victim.glb  (1024px, ~2.4k tris — sculpted moon-petrified granite
#                              pilgrim recoiling with swept stone arms, chipped folds,
#                              fine mineral granite grain & dropped hexagonal lantern)
#
#  Coordinate convention: Blender Z-up, ground at Z=0, facing -Y (glTF +Z)!
# ============================================================================
import argparse
import math
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector, noise

THIS_DIR = Path(__file__).resolve().parent
if str(THIS_DIR) not in sys.path:
    sys.path.insert(0, str(THIS_DIR))

from _city_kit import (  # noqa: E402
    ArchBuilder,
    bake_groups_to_single_mesh,
    build_city_materials,
    export_city_glb,
    lib_geo,
    lib_mats,
    reset_scene,
)


def _add_cloth_mat(name, hex_dark, hex_mid, hex_edge):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    geom = nt.nodes.new("ShaderNodeNewGeometry")
    tc = nt.nodes.new("ShaderNodeTexCoord")

    # Fine heavy woven linen/wool texture
    n_weave = nt.nodes.new("ShaderNodeTexNoise")
    n_weave.inputs["Scale"].default_value = 55.0
    n_weave.inputs["Detail"].default_value = 9.0
    n_weave.inputs["Roughness"].default_value = 0.72
    nt.links.new(tc.outputs["Object"], n_weave.inputs["Vector"])

    n_macro = nt.nodes.new("ShaderNodeTexNoise")
    n_macro.inputs["Scale"].default_value = 3.2
    n_macro.inputs["Detail"].default_value = 6.0
    nt.links.new(tc.outputs["Object"], n_macro.inputs["Vector"])

    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.inputs["A"].default_value = lib_mats.hex_rgba(hex_dark)
    mix.inputs["B"].default_value = lib_mats.hex_rgba(hex_mid)
    nt.links.new(n_macro.outputs["Fac"], mix.inputs["Factor"])

    col_f, _, _ = lib_mats._add_cavity_and_edge_wear(
        nt, geom, mix.outputs["Result"],
        wear_color=lib_mats.hex_rgba(hex_edge),
        crevice_color=lib_mats.hex_rgba("#121622"),
        wear_strength=0.32, crevice_strength=0.52, ao_dist=0.16,
    )
    nt.links.new(col_f, bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.88
    bsdf.inputs["Metallic"].default_value = 0.0
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.36
    bump.inputs["Distance"].default_value = 0.006
    nt.links.new(n_weave.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return m


def _add_fine_petrified_stone_mat(name="City_PetrifiedStoneFine"):
    """Authentic fine-grained moon-bleached carved granite/limestone (NO giant Voronoi tiles!)."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    geom = nt.nodes.new("ShaderNodeNewGeometry")
    tc = nt.nodes.new("ShaderNodeTexCoord")

    n_macro = nt.nodes.new("ShaderNodeTexNoise")
    n_macro.inputs["Scale"].default_value = 4.2
    n_macro.inputs["Detail"].default_value = 8.0
    n_macro.inputs["Roughness"].default_value = 0.65
    nt.links.new(tc.outputs["Object"], n_macro.inputs["Vector"])

    n_grain = nt.nodes.new("ShaderNodeTexNoise")
    n_grain.inputs["Scale"].default_value = 38.0
    n_grain.inputs["Detail"].default_value = 10.0
    n_grain.inputs["Roughness"].default_value = 0.78
    nt.links.new(tc.outputs["Object"], n_grain.inputs["Vector"])

    # Delicate mineral pitting & chalky marble-grey streaks
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.22
    ramp.color_ramp.elements[0].color = lib_mats.hex_rgba("#7c8799")
    em = ramp.color_ramp.elements.new(0.55)
    em.color = lib_mats.hex_rgba("#aeb8c9")
    ramp.color_ramp.elements[-1].position = 0.86
    ramp.color_ramp.elements[-1].color = lib_mats.hex_rgba("#d5dde8")
    nt.links.new(n_macro.outputs["Fac"], ramp.inputs["Fac"])

    mix_g = nt.nodes.new("ShaderNodeMix")
    mix_g.data_type = "RGBA"
    mix_g.blend_type = "OVERLAY"
    mix_g.inputs["Factor"].default_value = 0.22
    nt.links.new(ramp.outputs["Color"], mix_g.inputs["A"])
    nt.links.new(n_grain.outputs["Fac"], mix_g.inputs["B"])

    col_f, _, _ = lib_mats._add_cavity_and_edge_wear(
        nt, geom, mix_g.outputs["Result"],
        wear_color=lib_mats.hex_rgba("#e3ebf5"),
        crevice_color=lib_mats.hex_rgba("#384254"),
        wear_strength=0.38, crevice_strength=0.52, ao_dist=0.18,
    )
    nt.links.new(col_f, bsdf.inputs["Base Color"])

    rmap = nt.nodes.new("ShaderNodeMapRange")
    rmap.inputs["To Min"].default_value = 0.72
    rmap.inputs["To Max"].default_value = 0.94
    nt.links.new(n_macro.outputs["Fac"], rmap.inputs["Value"])
    nt.links.new(rmap.outputs["Result"], bsdf.inputs["Roughness"])
    bsdf.inputs["Metallic"].default_value = 0.02

    comb = nt.nodes.new("ShaderNodeMath")
    comb.operation = "MULTIPLY_ADD"
    comb.inputs[1].default_value = 0.45
    nt.links.new(n_macro.outputs["Fac"], comb.inputs[0])
    nt.links.new(n_grain.outputs["Fac"], comb.inputs[2])

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.34
    bump.inputs["Distance"].default_value = 0.010
    nt.links.new(comb.outputs["Value"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return m


def _loft_rings(name, ring_specs, n_rad=24, folds=0, fold_amp=0.0, high=True, mat=None, seed=0, cap_bot=True, cap_top=True):
    """
    Smoothly lofts organic curved cross-section rings `(cx, cy, cz, rx, ry, fold_w)` into a
    continuous mesh with organic drapery folds + Catmull-Clark smooth surface!
    """
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    rings = []
    off = Vector((seed * 2.7, seed * 1.9, seed * 0.7))

    for idx, (cx, cy, cz, rx, ry, fw) in enumerate(ring_specs):
        ring = []
        t = idx / max(1, len(ring_specs) - 1)
        for ir in range(n_rad):
            a = 2.0 * math.pi * ir / n_rad
            f = 1.0
            if folds > 0 and fw > 0.0:
                f += math.sin(a * folds + 0.5 * t) * fold_amp * fw
                if high:
                    f += math.cos(a * (folds * 2 - 1) - 1.1 * t) * fold_amp * 0.40 * fw
            x = cx + math.cos(a) * rx * f
            y = cy + math.sin(a) * ry * f
            z = cz
            if high and fw > 0.0:
                n = noise.noise(Vector((x * 5.2, y * 5.2, z * 3.8)) + off)
                x += math.cos(a) * n * 0.014 * fw
                y += math.sin(a) * n * 0.014 * fw
            ring.append(bm.verts.new((x, y, z)))
        rings.append(ring)

    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for ir in range(n_rad):
            irn = (ir + 1) % n_rad
            bm.faces.new((r0[ir], r0[irn], r1[irn], r1[ir]))

    if cap_bot:
        b0 = ring_specs[0]
        c = bm.verts.new((b0[0], b0[1], b0[2]))
        for ir in range(n_rad):
            irn = (ir + 1) % n_rad
            bm.faces.new((rings[0][irn], rings[0][ir], c))
    if cap_top:
        bt = ring_specs[-1]
        c = bm.verts.new((bt[0], bt[1], bt[2]))
        for ir in range(n_rad):
            irn = (ir + 1) % n_rad
            bm.faces.new((rings[-1][ir], rings[-1][irn], c))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    if mat:
        lib_geo.assign_material(obj, mat)
    lib_geo.shade_smooth_auto(obj, 75.0)
    return obj


def _sweep_tapered_tube(name, path_with_r, n_rad=14, mat=None, high=True, cap_start=True, cap_end=True, sleeve_sag=0.0):
    """
    Smoothly sweeps a tapered circular/draped-sleeve profile along a 3D spine `[(x,y,z,r), ...]`
    with smooth rounded hemisphere end caps (ZERO flat hexagonal cylinder cuts!).
    """
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    pts = [Vector((p[0], p[1], p[2])) for p in path_with_r]
    rads = [p[3] for p in path_with_r]
    n = len(pts)

    tangents = []
    for i in range(n):
        if i == 0:
            t = (pts[1] - pts[0]).normalized()
        elif i == n - 1:
            t = (pts[-1] - pts[-2]).normalized()
        else:
            t = (pts[i + 1] - pts[i - 1]).normalized()
        tangents.append(t)

    up0 = Vector((0, 0, 1)) if abs(tangents[0].dot(Vector((0, 0, 1)))) < 0.92 else Vector((1, 0, 0))
    right = tangents[0].cross(up0).normalized()
    up = right.cross(tangents[0]).normalized()

    rings = []
    for i, p in enumerate(pts):
        if i > 0:
            rot = tangents[i - 1].rotation_difference(tangents[i])
            right = (rot @ right).normalized()
            up = (rot @ up).normalized()
        r = rads[i]
        frac = i / max(1, n - 1)
        ring = []
        for s in range(n_rad):
            a = 2.0 * math.pi * s / n_rad
            # Optional downward hanging sleeve drape along world -Z!
            local_v = right * (math.cos(a) * r) + up * (math.sin(a) * r)
            co = p + local_v
            if sleeve_sag > 0.0 and local_v.z < 0.0:
                co.z -= sleeve_sag * (-local_v.z / max(1e-4, r)) * math.sin(frac * math.pi)
            if high:
                co += local_v.normalized() * (0.006 * math.sin(a * 4.0 + frac * 7.0))
            ring.append(bm.verts.new(co))
        rings.append(ring)

    for i in range(n - 1):
        r0, r1 = rings[i], rings[i + 1]
        for s in range(n_rad):
            sn = (s + 1) % n_rad
            bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))

    if cap_start:
        c = bm.verts.new(pts[0] - tangents[0] * (rads[0] * 0.45))
        for s in range(n_rad):
            sn = (s + 1) % n_rad
            bm.faces.new((rings[0][sn], rings[0][s], c))
    if cap_end:
        c = bm.verts.new(pts[-1] + tangents[-1] * (rads[-1] * 0.65))
        for s in range(n_rad):
            sn = (s + 1) % n_rad
            bm.faces.new((rings[-1][s], rings[-1][sn], c))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    if mat:
        lib_geo.assign_material(obj, mat)
    lib_geo.shade_smooth_auto(obj, 75.0)
    return obj


def _make_sculpted_hood(name, head_center, lean_back_y, mat_outer, mat_inner, high=True):
    """
    Sculpts an authentic continuous overhanging monk/pilgrim hood cowl centered directly
    on `head_center` (NEVER rotated around origin!):
      - Seamless draped neck collar rising into an organic curved hood dome
      - Forward projecting soft hood visor over a deeply recessed dark inner face pocket
      - Smoothly tapering pointed hood tail draping gracefully behind the crown (+Y)
    """
    cx, cy, cz = head_center
    objs = []

    # 1) Sculpted rounded overhanging monk/pilgrim hood cowl sweeping softly over crown & tapering back!
    n_rad = 28 if high else 18
    hood_rings = [
        # (cx, cy, cz, rx, ry, fold_w) — arched dome profile + smooth flowing pointed cowl tail!
        (cx, cy + 0.00 + lean_back_y * 0.2, cz - 0.19, 0.160, 0.155, 0.45),  # collar meeting mantle
        (cx, cy - 0.02 + lean_back_y * 0.4, cz - 0.11, 0.172, 0.188, 0.35),  # cheek/jaw drape
        (cx, cy - 0.03 + lean_back_y * 0.6, cz - 0.01, 0.178, 0.218, 0.28),  # brow/temple opening
        (cx, cy + 0.00 + lean_back_y * 0.7, cz + 0.07, 0.162, 0.214, 0.25),  # upper brow curve
        (cx, cy + 0.04 + lean_back_y * 0.8, cz + 0.13, 0.132, 0.184, 0.25),  # softly rounded crown dome
        (cx, cy + 0.09 + lean_back_y * 0.9, cz + 0.16, 0.094, 0.138, 0.25),  # peak arch
        (cx, cy + 0.17 + lean_back_y * 1.0, cz + 0.12, 0.062, 0.088, 0.25),  # drooping rear hood tail
        (cx, cy + 0.25 + lean_back_y * 1.1, cz + 0.05, 0.030, 0.040, 0.15),  # pointed tip
        (cx, cy + 0.28 + lean_back_y * 1.1, cz + 0.02, 0.007, 0.009, 0.00),
    ]
    hood = _loft_rings(f"{name}_outer", hood_rings, n_rad=n_rad, folds=5, fold_amp=0.042, high=high, mat=mat_outer, seed=13)
    # Smoothly recess front face opening (-Y) while preserving soft overhanging brow cowl!
    bm = bmesh.new()
    bm.from_mesh(hood.data)
    for v in bm.verts:
        dy = v.co.y - (cy - 0.02 + lean_back_y * 0.5)
        dz = v.co.z - (cz - 0.02)
        dx = v.co.x - cx
        if dy < -0.09 and abs(dx) < 0.115 and -0.10 < dz < 0.06:
            indent = (1.0 - (dx / 0.115) ** 2) * (1.0 - ((dz + 0.02) / 0.085) ** 2)
            v.co.y += max(0.0, indent) * 0.095
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(hood.data)
    bm.free()
    hood.data.update()
    if high:
        lib_geo.add_subsurf(hood, levels=1, apply=True)
    lib_geo.shade_smooth_auto(hood, 85.0)
    objs.append(hood)

    # 2) Inner shadowed recessed face silhouette tucked cleanly inside front cowl opening
    face_rings = [
        (cx, cy - 0.04 + lean_back_y * 0.4, cz - 0.12, 0.085, 0.075, 0.0),
        (cx, cy - 0.08 + lean_back_y * 0.5, cz - 0.03, 0.095, 0.085, 0.0),
        (cx, cy - 0.06 + lean_back_y * 0.6, cz + 0.05, 0.082, 0.075, 0.0),
    ]
    face = _loft_rings(f"{name}_shadowface", face_rings, n_rad=12 if high else 8, high=False, mat=mat_inner)
    objs.append(face)

    return lib_geo.join_objects(objs, name=name)


def _make_rounded_boot(name, loc, yaw, mat, high=True):
    """Smooth tapered rounded leather/stone boot (never a rectangular brick!)."""
    x, y, z = loc
    pts = [
        (x, y + 0.09, z + 0.065, 0.058),
        (x, y + 0.02, z + 0.060, 0.062),
        (x, y - 0.07, z + 0.052, 0.056),
        (x, y - 0.14, z + 0.042, 0.038),
    ]
    o = _sweep_tapered_tube(name, pts, n_rad=12 if high else 8, mat=mat, high=False)
    o.rotation_euler = Euler((0, 0, yaw), "XYZ")
    lib_geo.apply_transforms(o)
    return o


# ============================================================================
# 1. SCULPTED HOODED CLOAKED LANTERN BEARER (挑灯人 — facing -Y -> glTF +Z)
# ============================================================================
def build_bearer_cloaked(tex_size=1024, ao_samples=16, preview=False):
    reset_scene()
    mats = build_city_materials()
    mats["cloak"] = _add_cloth_mat("City_BearerCloak", "#283145", "#404d69", "#6c7ea1")
    mats["mantle"] = _add_cloth_mat("City_BearerMantle", "#1f2738", "#354159", "#5c6d8f")
    mats["sash"] = _add_cloth_mat("City_BearerSash", "#54251e", "#7a382e", "#a85648")
    mats["inner_shadow"] = _add_cloth_mat("City_HoodShadow", "#080a0f", "#0f121a", "#161a26")

    def make_body(high: bool):
        objs = []
        n_rad = 36 if high else 22

        # Continuous sculpted pleated robe + cinched waist + draped torso (z = 0.06 .. 1.50)!
        robe_specs = [
            (0.0,  0.11, 0.06, 0.36, 0.33, 1.00),  # flowing pleated hem trailing gently back
            (0.0,  0.07, 0.30, 0.30, 0.28, 0.85),
            (0.0,  0.04, 0.56, 0.25, 0.23, 0.65),
            (0.0,  0.01, 0.80, 0.20, 0.18, 0.40),
            (0.0, -0.01, 0.98, 0.175, 0.155, 0.15),  # cinched waist
            (0.0, -0.01, 1.16, 0.210, 0.175, 0.22),  # ribcage
            (0.0,  0.00, 1.36, 0.245, 0.185, 0.25),  # broad shoulders
            (0.0,  0.00, 1.49, 0.140, 0.130, 0.10),  # neck base
        ]
        objs.append(_loft_rings(f"b_robe_{'H' if high else 'L'}", robe_specs, n_rad=n_rad, folds=8, fold_amp=0.11, high=high, mat=mats["cloak"], seed=3))

        # Sculpted woven crimson waist sash + hanging draped cloth belt ties + bronze buckle!
        sash_specs = [
            (0.0, -0.01, 0.94, 0.188, 0.168, 0.15),
            (0.0, -0.01, 0.99, 0.198, 0.178, 0.15),
            (0.0, -0.01, 1.04, 0.186, 0.166, 0.15),
        ]
        objs.append(_loft_rings(f"b_sash_{'H' if high else 'L'}", sash_specs, n_rad=20 if high else 12, folds=4, fold_amp=0.03, high=high, mat=mats["sash"], seed=5))

        # Flowing hanging belt sashes swept smoothly down front of robe
        objs.append(_sweep_tapered_tube(f"b_tie1_{'H' if high else 'L'}", [
            (-0.04, -0.175, 0.97, 0.028), (-0.06, -0.20, 0.84, 0.030), (-0.08, -0.23, 0.66, 0.024)
        ], n_rad=8, mat=mats["sash"], high=False))
        objs.append(_sweep_tapered_tube(f"b_tie2_{'H' if high else 'L'}", [
            (0.04, -0.175, 0.97, 0.026), (0.06, -0.20, 0.86, 0.028), (0.07, -0.22, 0.72, 0.022)
        ], n_rad=8, mat=mats["sash"], high=False))

        # Rounded striding boots peeking beneath robe hem (Z = 0 grounded!)
        objs.append(_make_rounded_boot(f"b_bootL_{'H' if high else 'L'}", (-0.11, -0.10, 0.0),  0.08, mats["timber"], high=high))
        objs.append(_make_rounded_boot(f"b_bootR_{'H' if high else 'L'}", ( 0.11,  0.06, 0.0), -0.06, mats["timber"], high=high))

        # Small bronze belt clasp
        ab = ArchBuilder(mats)
        ab.box(0.075, 0.035, 0.065, loc=(0, -0.182, 0.99), mat="bronze", bevel=0.01 if high else 0.0)
        objs.append(ab.to_object(f"b_buckle_{'H' if high else 'L'}"))
        return lib_geo.join_objects(objs, name=f"bearer_body_{'H' if high else 'L'}")

    def make_mantle_and_hood(high: bool):
        objs = []
        n_rad = 34 if high else 20
        # Smoothly draped layered shoulder cloak / mantle (斗篷披肩)
        mantle_specs = [
            (0.0,  0.05, 1.12, 0.40, 0.32, 1.00),  # undulating bottom cape edge
            (0.0,  0.03, 1.24, 0.35, 0.27, 0.75),
            (0.0,  0.01, 1.38, 0.28, 0.22, 0.45),
            (0.0,  0.00, 1.48, 0.18, 0.16, 0.25),
            (0.0,  0.00, 1.53, 0.155, 0.145, 0.15),  # collar meeting hood seamlessly!
        ]
        objs.append(_loft_rings(f"b_mantle_{'H' if high else 'L'}", mantle_specs, n_rad=n_rad, folds=7, fold_amp=0.095, high=high, mat=mats["mantle"], seed=11))

        # Sculpted hollow overhanging hood cowl centered directly atop collar (0, 0, 1.67)!
        objs.append(_make_sculpted_hood(f"b_hood_{'H' if high else 'L'}", (0.0, 0.0, 1.67), 0.0, mats["mantle"], mats["inner_shadow"], high=high))

        # Bronze collar clasp
        ab = ArchBuilder(mats)
        ab.cylinder(0.036, 0.036, 0.025, segs=10, loc=(0, -0.185, 1.44), rot=(math.pi * 0.5, 0, 0), mat="bronze")
        objs.append(ab.to_object(f"b_clasp_{'H' if high else 'L'}"))
        return lib_geo.join_objects(objs, name=f"bearer_hood_{'H' if high else 'L'}")

    def make_sleeves(high: bool):
        objs = []
        nr = 16 if high else 12
        # Smooth curved wide-sleeved right arm extending out from shoulder to grip bamboo pole at (0.44, -0.38, 1.24)!
        r_arm = [
            (0.20,  0.00, 1.38, 0.095),
            (0.25, -0.04, 1.34, 0.095),
            (0.30, -0.09, 1.30, 0.092),
            (0.35, -0.16, 1.27, 0.090),
            (0.40, -0.25, 1.25, 0.082),
            (0.43, -0.34, 1.24, 0.064),  # gathered sleeve cuff
            (0.45, -0.40, 1.24, 0.044),  # sculpted gloved fist gripping pole
        ]
        objs.append(_sweep_tapered_tube(f"b_rarm_{'H' if high else 'L'}", r_arm, n_rad=nr, mat=mats["cloak"], high=high, sleeve_sag=0.085))

        # Draped curved left sleeve resting softly along flank!
        l_arm = [
            (-0.20,  0.00, 1.38, 0.095),
            (-0.24, -0.02, 1.28, 0.098),
            (-0.27, -0.05, 1.16, 0.092),
            (-0.27, -0.09, 1.04, 0.078),
            (-0.24, -0.13, 0.94, 0.045),
        ]
        objs.append(_sweep_tapered_tube(f"b_larm_{'H' if high else 'L'}", l_arm, n_rad=nr, mat=mats["cloak"], high=high, sleeve_sag=0.06))
        return lib_geo.join_objects(objs, name=f"bearer_sleeves_{'H' if high else 'L'}")

    low_mesh = bake_groups_to_single_mesh(
        asset_name="bearer_cloaked",
        groups=[
            ("body", make_body(True), make_body(False)),
            ("hood", make_mantle_and_hood(True), make_mantle_and_hood(False)),
            ("sleeves", make_sleeves(True), make_sleeves(False)),
        ],
        tex_size=tex_size, ao_samples=ao_samples,
        cage_extrusion=0.06, max_ray_distance=0.16, bake_emissive=False, normal_strength=1.20,
        smooth_angle=86.0,
    )
    lib_geo.normalize_asset([low_mesh], center_xz=False, ground_y=True)
    export_city_glb([low_mesh], "bearer_cloaked", preview=preview)


# ============================================================================
# 2. SCULPTED PETRIFIED GRANITE MOONBEAM VICTIM (月照化石人 — frozen mid-recoil!)
# ============================================================================
def build_petrified_victim(tex_size=1024, ao_samples=16, preview=False):
    reset_scene()
    mats = build_city_materials()
    stone_mat = _add_fine_petrified_stone_mat("City_PetrifiedGraniteFine")
    mats["statue_granite"] = stone_mat
    mats["statue_dark"] = _add_cloth_mat("City_PetrifiedHollow", "#202836", "#313b4d", "#4c586e")

    def make_body(high: bool):
        objs = []
        n_rad = 36 if high else 22
        # Dramatic recoiling swept-back billowing granite cloak (leaning away from lethal moonbeam!)
        robe_specs = [
            (0.0,  0.14, 0.06, 0.40, 0.36, 1.00),
            (0.0,  0.10, 0.34, 0.32, 0.29, 0.85),
            (0.0,  0.06, 0.66, 0.24, 0.22, 0.60),
            (0.0,  0.04, 0.96, 0.185, 0.165, 0.20),  # belted waist
            (0.0,  0.09, 1.18, 0.220, 0.185, 0.25),  # arched recoiling torso
            (0.0,  0.15, 1.38, 0.250, 0.195, 0.30),  # tilted shoulders
            (0.0,  0.18, 1.50, 0.145, 0.135, 0.15),  # neck base
        ]
        objs.append(_loft_rings(f"pv_robe_{'H' if high else 'L'}", robe_specs, n_rad=n_rad, folds=9, fold_amp=0.13, high=high, mat=stone_mat, seed=19))

        # Swept-back draped granite shoulder mantle
        mantle_specs = [
            (0.0,  0.19, 1.14, 0.41, 0.34, 1.00),
            (0.0,  0.17, 1.28, 0.35, 0.28, 0.70),
            (0.0,  0.16, 1.42, 0.27, 0.22, 0.40),
            (0.0,  0.18, 1.52, 0.16, 0.15, 0.15),
        ]
        objs.append(_loft_rings(f"pv_mantle_{'H' if high else 'L'}", mantle_specs, n_rad=n_rad, folds=7, fold_amp=0.11, high=high, mat=stone_mat, seed=23))

        # Sculpted hollow recoiling hood centered right on recoiled collar (0.0, 0.19, 1.68)!
        objs.append(_make_sculpted_hood(f"pv_hood_{'H' if high else 'L'}", (0.0, 0.19, 1.68), 0.04, stone_mat, mats["statue_dark"], high=high))

        # Rounded striding stone boots + stone waist belt
        objs.append(_make_rounded_boot(f"pv_bootL_{'H' if high else 'L'}", (-0.15, -0.14, 0.0),  0.15, stone_mat, high=high))
        objs.append(_make_rounded_boot(f"pv_bootR_{'H' if high else 'L'}", ( 0.16,  0.14, 0.0), -0.18, stone_mat, high=high))

        joined = lib_geo.join_objects(objs, name=f"pv_body_{'H' if high else 'L'}")
        if high:
            lib_geo.displace_procedural(joined, strength=0.010, scale=0.18, tex_type="CLOUDS", apply=True)
        return joined

    def make_arms_and_fallen_lantern(high: bool):
        objs = []
        nr = 16 if high else 12
        # Smooth swept right sleeved arm raised desperately across brow shielding hood from moonlight!
        r_arm = [
            (0.21,  0.15, 1.38, 0.095),
            (0.30,  0.10, 1.41, 0.094),
            (0.37,  0.02, 1.48, 0.090),
            (0.36, -0.07, 1.57, 0.078),
            (0.27, -0.10, 1.65, 0.066),
            (0.16, -0.09, 1.70, 0.056),
            (0.05, -0.06, 1.72, 0.044),
        ]
        objs.append(_sweep_tapered_tube(f"pv_rarm_{'H' if high else 'L'}", r_arm, n_rad=nr, mat=stone_mat, high=high, sleeve_sag=0.065))

        # Smooth swept left sleeved arm flung outward grasping desperately toward shadow!
        l_arm = [
            (-0.21,  0.15, 1.36, 0.095),
            (-0.29,  0.10, 1.30, 0.092),
            (-0.37,  0.02, 1.22, 0.082),
            (-0.45, -0.10, 1.13, 0.068),
            (-0.52, -0.24, 1.04, 0.046),
        ]
        objs.append(_sweep_tapered_tube(f"pv_larm_{'H' if high else 'L'}", l_arm, n_rad=nr, mat=stone_mat, high=high, sleeve_sag=0.060))

        # Dropped petrified bamboo pole & fallen carved hexagonal stone lantern at victim's feet!
        pole_pts = [
            (-0.34,  0.22, 0.032, 0.024),
            ( 0.14, -0.02, 0.034, 0.022),
            ( 0.62, -0.28, 0.046, 0.020),
            ( 0.74, -0.36, 0.080, 0.018),
        ]
        objs.append(_sweep_tapered_tube(f"pv_pole_{'H' if high else 'L'}", pole_pts, n_rad=8, mat=stone_mat, high=False))

        ab = ArchBuilder(mats)
        ab.lathe(
            [(0.11, -0.20), (0.16, -0.15), (0.175, 0.0), (0.16, 0.15), (0.11, 0.20), (0.04, 0.24)],
            segs=6, loc=(0.86, -0.44, 0.16), rot=(0.14, 1.48, -0.46), mat="statue_granite", smooth=False,
        )
        objs.append(ab.to_object(f"pv_lantern_{'H' if high else 'L'}"))

        joined = lib_geo.join_objects(objs, name=f"pv_limbs_{'H' if high else 'L'}")
        if high:
            lib_geo.displace_procedural(joined, strength=0.008, scale=0.20, tex_type="CLOUDS", apply=True)
        return joined

    low_mesh = bake_groups_to_single_mesh(
        asset_name="petrified_victim",
        groups=[
            ("body", make_body(True), make_body(False)),
            ("limbs", make_arms_and_fallen_lantern(True), make_arms_and_fallen_lantern(False)),
        ],
        tex_size=tex_size, ao_samples=ao_samples,
        cage_extrusion=0.06, max_ray_distance=0.18, bake_emissive=False, normal_strength=1.20,
        smooth_angle=86.0,
    )
    lib_geo.normalize_asset([low_mesh], center_xz=False, ground_y=True)
    export_city_glb([low_mesh], "petrified_victim", preview=preview)


def main():
    argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    p = argparse.ArgumentParser(description="Build V2 Sculpted Organic Bearer & Petrified Victim GLBs.")
    p.add_argument("--only", nargs="*", default=None)
    p.add_argument("--preview", action="store_true")
    p.add_argument("--fast", action="store_true")
    args = p.parse_args(argv)

    ao_s = 12 if args.fast else 18
    builders = {
        "bearer_cloaked": lambda: build_bearer_cloaked(tex_size=1024, ao_samples=ao_s, preview=args.preview),
        "petrified_victim": lambda: build_petrified_victim(tex_size=1024, ao_samples=ao_s, preview=args.preview),
    }
    targets = args.only if args.only else list(builders.keys())
    for name in targets:
        print(f"\n>>> Building V2 City Character Asset: {name}", flush=True)
        builders[name]()


if __name__ == "__main__":
    main()
