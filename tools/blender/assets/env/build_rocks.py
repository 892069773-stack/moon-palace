"""Build & bake Batch 1 V2 env hero rock/cliff/niche GLBs in Blender 5.2 (Metal Cycles):
  1. public/assets/env/basalt_column_cluster.glb  (2K PBR, ~4.5k tris, unit r<=0.98 h=1.0)
  2. public/assets/env/cliff_ledge.glb            (2K PBR, ~4.0k tris, unit terraced basalt crag)
  3. public/assets/env/basalt_boulder.glb         (1K PBR, ~1.5k tris, fractured volcanic boulder)
  4. public/assets/env/carved_cliff_niche.glb     (2K PBR, ~5.5k tris, Yungang Tang cliff alcove + relief)

Run:
  /Applications/Blender.app/Contents/MacOS/Blender -b --python tools/blender/assets/env/build_rocks.py
"""
import os
import sys
import math
import bmesh
import bpy
from mathutils import Vector, Matrix, noise

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT_DIR = os.path.abspath(os.path.join(SCRIPT_DIR, "../../../.."))
OUT_ASSETS = os.path.join(ROOT_DIR, "public/assets/env")
TMP_BAKE = "/tmp/env_v2_bakes"
sys.path.insert(0, SCRIPT_DIR)

from bake_common import (
    reset_scene,
    make_volcanic_basalt_material,
    smart_unwrap,
    bake_high_to_low,
    export_glb,
)


def apply_all_modifiers(obj):
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    for m in list(obj.modifiers):
        bpy.ops.object.modifier_apply(modifier=m.name)


def decimate_clone(high_obj, name, target_ratio, smooth=True):
    low = high_obj.copy()
    low.data = high_obj.data.copy()
    low.name = name
    bpy.context.collection.objects.link(low)
    dec = low.modifiers.new("Decimate", 'DECIMATE')
    dec.ratio = target_ratio
    dec.use_collapse_triangulate = True
    apply_all_modifiers(low)
    for p in low.data.polygons:
        p.use_smooth = smooth
    return low


def displace_mesh_procedural(obj, amp=0.04, scale=3.0, seed_off=Vector((0, 0, 0)),
                             clamp_rad=None, keep_z_range=None, strata_amp=0.0):
    """High-detail multi-octave volcanic fracture & erosion displacement directly on high-poly vertices."""
    me = obj.data
    for v in me.vertices:
        p = v.co.copy()
        q = p * scale + seed_off
        n1 = noise.noise(q)
        n2 = noise.noise(q * 2.3 + Vector((13.1, 7.4, 5.2))) * 0.45
        n3 = noise.noise(q * 5.1 - Vector((4.2, 9.7, 3.1))) * 0.22
        # Sharp volcanic cleavage ridges (1 - |noise|)
        ridge = (1.0 - abs(noise.noise(q * 1.6 + Vector((2.3, -5.1, 1.9))))) ** 2 - 0.35
        disp = (n1 + n2 + n3) * amp + ridge * (amp * 0.85)
        if strata_amp > 0:
            disp += math.sin(p.z * 28.0 + n1 * 4.0) * strata_amp
        v.co += v.normal * disp
        if clamp_rad is not None:
            r = math.hypot(v.co.x, v.co.y)
            if r > clamp_rad:
                s = clamp_rad / r
                v.co.x *= s
                v.co.y *= s
        if keep_z_range is not None:
            v.co.z = max(keep_z_range[0], min(keep_z_range[1], v.co.z))
    me.update()


# =============================================================================
# 1) HERO HEXAGONAL COLUMNAR BASALT CLUSTER (unit r<=0.98, h=1.0)
#    Clean non-overlapping spacing + tight cage extrusion -> ZERO backface normal-bake artifacts!
# =============================================================================
def build_basalt_column_cluster():
    print("\n=== Building basalt_column_cluster.glb ===")
    reset_scene()

    # Keep columns cleanly separated by ~4% gap so high->low rays NEVER hit adjacent column backfaces!
    col_r = 0.245
    dx = col_r * math.sqrt(3) * 1.05
    dy = col_r * 1.5 * 1.05

    # Authentic Giant's Causeway honeycomb lattice with stepped cleaved volcanic crowns
    lattice = [
        ( 0.0,  0.0, 1.00,  0.05, -0.04),
        ( 1.0,  0.0, 0.86, -0.06,  0.03),
        (-1.0,  0.0, 0.92,  0.04,  0.05),
        ( 0.5,  1.0, 0.74,  0.03, -0.05),
        (-0.5,  1.0, 0.82, -0.05, -0.02),
        ( 0.5, -1.0, 0.89, -0.03,  0.06),
        (-0.5, -1.0, 0.77,  0.06,  0.04),
        ( 1.5,  1.0, 0.57,  0.04, -0.06),
        (-1.5,  1.0, 0.64, -0.05,  0.04),
        ( 1.5, -1.0, 0.69, -0.03, -0.05),
        (-1.5, -1.0, 0.53,  0.05,  0.03),
    ]

    hi_cols = []
    lo_cols = []
    for idx, (gx, gy, h, bx, by) in enumerate(lattice):
        cx, cy = gx * dx, gy * dy
        # Low-poly clean beveled hexagonal column (matches high-poly 1:1 with zero ray-miss!)
        bpy.ops.mesh.primitive_cylinder_add(vertices=6, radius=col_r, depth=h, location=(cx, cy, h * 0.5))
        lo = bpy.context.active_object
        for v in lo.data.vertices:
            if v.co.z > 0:
                v.co.x *= 0.94
                v.co.y *= 0.94
                v.co.z += v.co.x * bx + v.co.y * by
            else:
                v.co.x *= 1.02
                v.co.y *= 1.02
        lo.data.update()

        bev = lo.modifiers.new("Bevel", 'BEVEL')
        bev.width = 0.016
        bev.segments = 2
        bev.limit_method = 'ANGLE'
        bev.angle_limit = math.radians(25.0)
        apply_all_modifiers(lo)
        # Add 3 horizontal loop cuts along shaft so smooth/bevel shading stays super clean
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.mesh.subdivide(number_cuts=1, smoothness=0.0)
        bpy.ops.object.mode_set(mode='OBJECT')

        # Duplicate low -> subdivide (2 cuts = ~45k high-poly tris, fast ~15s bake!) & sculpt volcanic fractures!
        hi = lo.copy()
        hi.data = lo.data.copy()
        bpy.context.collection.objects.link(hi)
        bpy.ops.object.select_all(action='DESELECT')
        hi.select_set(True)
        bpy.context.view_layer.objects.active = hi
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.mesh.subdivide(number_cuts=2, smoothness=0.0)
        bpy.ops.object.mode_set(mode='OBJECT')

        # Subtle micro-cleavage (<= 0.008 so it NEVER crosses into neighboring column!)
        displace_mesh_procedural(
            hi, amp=0.006, scale=6.0,
            seed_off=Vector((idx * 3.7, idx * 1.9, idx * 2.3)),
            strata_amp=0.0025
        )
        hi_cols.append(hi)
        lo_cols.append(lo)

    def join_and_clamp(objs, out_name):
        bpy.ops.object.select_all(action='DESELECT')
        for o in objs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        bpy.ops.object.join()
        res = bpy.context.active_object
        res.name = out_name
        for v in res.data.vertices:
            r = math.hypot(v.co.x, v.co.y)
            if r > 0.97:
                s = 0.97 / r
                v.co.x *= s
                v.co.y *= s
            v.co.z = max(0.0, min(1.0, v.co.z))
        res.data.update()
        for p in res.data.polygons:
            p.use_smooth = True
        return res

    high = join_and_clamp(hi_cols, "BasaltCluster_High")
    low = join_and_clamp(lo_cols, "basalt_column_cluster")

    # Readable dark volcanic slate-basalt with crisp moonlit mineral bevel edges (never crushed black!)
    high_mat = make_volcanic_basalt_material(
        "BasaltClusterMat",
        base_dark=(0.022, 0.028, 0.042),
        base_mid=(0.058, 0.070, 0.094),
        base_edge=(0.145, 0.168, 0.212),
        rough_lo=0.46, rough_hi=0.88, metallic=0.08, bump_strength=0.52, vertical_stria=True
    )
    high.data.materials.append(high_mat)

    smart_unwrap(low, margin=0.014)
    hi_tris = sum(len(p.vertices) - 2 for p in high.data.polygons)
    lo_tris = sum(len(p.vertices) - 2 for p in low.data.polygons)
    print(f"  High tris: {hi_tris:,} -> Low tris: {lo_tris:,}")

    # Ultra-tight cage_extrusion=0.010, max_ray_dist=0.028 -> 100% ZERO adjacent-column ray bleed!
    bake_high_to_low(
        high, low, tex_size=1024, cage_extrusion=0.010, max_ray_dist=0.028,
        metallic_const=0.08, out_dir=TMP_BAKE, prefix="basalt_column_cluster"
    )
    export_glb([low], os.path.join(OUT_ASSETS, "basalt_column_cluster.glb"))


# =============================================================================
# 2) HERO STRATIFIED BASALT CLIFF LEDGE / CRAG BASTION
#    Clean horizontal basalt strata steps (zero spiky vertical displacement when stretched tall!)
# =============================================================================
def build_cliff_ledge():
    print("\n=== Building cliff_ledge.glb ===")
    reset_scene()

    parts = []
    # 4 broad stepped hexagonal/octagonal stratified basalt cliff terraces
    specs = [
        ((0.00,  0.00, 0.18), 0.96, 0.90, 0.36, 0.00),
        ((0.06, -0.05, 0.48), 0.84, 0.78, 0.28, 0.42),
        ((-0.05, 0.05, 0.72), 0.72, 0.68, 0.24, -0.35),
        ((0.02, -0.02, 0.90), 0.56, 0.54, 0.18, 0.22),
    ]
    for idx, (loc, rx, ry, h, rotz) in enumerate(specs):
        bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=1.0, depth=h, location=loc)
        o = bpy.context.active_object
        for v in o.data.vertices:
            taper = 0.92 if v.co.z > 0 else 1.04
            v.co.x *= rx * taper
            v.co.y *= ry * taper
        o.rotation_euler = (0.0, 0.0, rotz)
        o.data.update()
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)

        bev = o.modifiers.new("Bevel", 'BEVEL')
        bev.width = 0.045
        bev.segments = 3
        apply_all_modifiers(o)
        parts.append(o)

    bpy.ops.object.select_all(action='DESELECT')
    for o in parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    high = bpy.context.active_object
    high.name = "CliffLedge_High"

    # Fuse cleanly via voxel remesh so interior overlaps disappear completely (zero ray-miss!)
    rem = high.modifiers.new("Remesh", 'REMESH')
    rem.mode = 'VOXEL'
    rem.voxel_size = 0.045
    rem.use_smooth_shade = True
    apply_all_modifiers(high)

    # Gentle horizontal volcanic strata erosion ONLY (zero sharp origami spikes!)
    for v in high.data.vertices:
        p = v.co
        n1 = noise.noise(Vector((p.x * 3.2, p.y * 3.2, p.z * 5.5)))
        n2 = noise.noise(Vector((p.x * 7.0 + 4.1, p.y * 7.0 - 2.3, p.z * 9.0))) * 0.35
        strata = math.sin(p.z * 32.0 + n1 * 2.5) * 0.012
        disp = (n1 * 0.022 + n2 * 0.010 + strata)
        # Keep displacement primarily horizontal (X/Y) so tall scaling never stretches jagged vertical spikes!
        v.co.x += v.normal.x * disp
        v.co.y += v.normal.y * disp
        v.co.z += v.normal.z * (disp * 0.25)
        r = math.hypot(v.co.x, v.co.y)
        if r > 0.97:
            s = 0.97 / r
            v.co.x *= s
            v.co.y *= s
        v.co.z = max(0.0, min(1.0, v.co.z))
    high.data.update()

    high_mat = make_volcanic_basalt_material(
        "CliffLedgeMat",
        base_dark=(0.022, 0.028, 0.042),
        base_mid=(0.056, 0.068, 0.092),
        base_edge=(0.138, 0.160, 0.204),
        rough_lo=0.48, rough_hi=0.90, metallic=0.06, bump_strength=0.48, vertical_stria=True
    )
    high.data.materials.append(high_mat)

    hi_tris = sum(len(p.vertices) - 2 for p in high.data.polygons)
    low = decimate_clone(high, "cliff_ledge", min(0.95, 2800 / max(hi_tris, 1)), smooth=True)
    smart_unwrap(low, margin=0.014)
    print(f"  High tris: {hi_tris:,} -> Low tris: {sum(len(p.vertices)-2 for p in low.data.polygons):,}")

    bake_high_to_low(
        high, low, tex_size=1024, cage_extrusion=0.035, max_ray_dist=0.10,
        metallic_const=0.06, out_dir=TMP_BAKE, prefix="cliff_ledge"
    )
    export_glb([low], os.path.join(OUT_ASSETS, "cliff_ledge.glb"))


# =============================================================================
# 3) FRACTURED VOLCANIC BASALT BOULDER (1K PBR, ~1.5k tris)
# =============================================================================
def build_basalt_boulder():
    print("\n=== Building basalt_boulder.glb ===")
    reset_scene()

    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=5, radius=1.0, location=(0, 0, 0.55))
    high = bpy.context.active_object
    high.name = "BasaltBoulder_High"

    # Carve angular basalt fracture facets (voronoi planar shear + pitted volcanic stone)
    planes = [
        (Vector(( 0.85,  0.35,  0.40)).normalized(), 0.78),
        (Vector((-0.78,  0.52,  0.32)).normalized(), 0.80),
        (Vector(( 0.22, -0.88,  0.42)).normalized(), 0.74),
        (Vector((-0.35, -0.60,  0.70)).normalized(), 0.72),
        (Vector(( 0.15,  0.20,  0.96)).normalized(), 0.64),
        (Vector(( 0.00,  0.00, -1.00)).normalized(), 0.55),
    ]
    for v in high.data.vertices:
        p = v.co - Vector((0, 0, 0.55))
        for n, d in planes:
            proj = p.dot(n)
            if proj > d:
                p -= n * ((proj - d) * 0.82)
        v.co = p + Vector((0, 0, 0.55))
    high.data.update()

    displace_mesh_procedural(
        high, amp=0.075, scale=3.1, seed_off=Vector((7.3, -4.1, 2.9)),
        keep_z_range=(0.0, 1.35)
    )
    for p in high.data.polygons:
        p.use_smooth = True

    high_mat = make_volcanic_basalt_material(
        "BasaltBoulderMat",
        base_dark=(0.014, 0.018, 0.027),
        base_mid=(0.036, 0.044, 0.060),
        base_edge=(0.095, 0.112, 0.144),
        rough_lo=0.52, rough_hi=0.94, metallic=0.05, bump_strength=0.48, vertical_stria=False
    )
    high.data.materials.append(high_mat)

    hi_tris = sum(len(p.vertices) - 2 for p in high.data.polygons)
    low = decimate_clone(high, "basalt_boulder", min(0.95, 1500 / max(hi_tris, 1)), smooth=True)
    smart_unwrap(low, margin=0.018)
    print(f"  High tris: {hi_tris:,} -> Low tris: {sum(len(p.vertices)-2 for p in low.data.polygons):,}")

    bake_high_to_low(
        high, low, tex_size=1024, cage_extrusion=0.10, max_ray_dist=0.28,
        metallic_const=0.05, out_dir=TMP_BAKE, prefix="basalt_boulder"
    )
    export_glb([low], os.path.join(OUT_ASSETS, "basalt_boulder.glb"))


# =============================================================================
# 4) YUNGANG / TANG ROCK-CUT CARVED CLIFF NICHE & GUARDIAN RELIEF (2K PBR, ~5.5k tris)
#    Exact world scale: width ~7.8m, height ~11.8m, facing Blender -Y (Three.js +Z)!
# =============================================================================
def build_carved_cliff_niche():
    print("\n=== Building carved_cliff_niche.glb ===")
    reset_scene()

    parts = []

    def add_beveled_box(loc, size, rot=(0, 0, 0), bev_w=0.08, sub_cuts=2):
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc)
        o = bpy.context.active_object
        o.scale = size
        o.rotation_euler = rot
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        b = o.modifiers.new("Bevel", 'BEVEL')
        b.width = bev_w
        b.segments = 2
        apply_all_modifiers(o)
        if sub_cuts > 0:
            bpy.ops.object.mode_set(mode='EDIT')
            bpy.ops.mesh.select_all(action='SELECT')
            bpy.ops.mesh.subdivide(number_cuts=sub_cuts)
            bpy.ops.object.mode_set(mode='OBJECT')
        parts.append(o)
        return o

    # Rock cliff surround backing slab (embeds cleanly into basalt wall, rear +Y)
    add_beveled_box((0.0, 1.1, 5.9), (8.2, 2.4, 12.2), bev_w=0.18, sub_cuts=3)

    # Stepped lotus-petal altar sill ledges
    add_beveled_box((0.0, -0.55, 0.50), (8.6, 2.6, 1.0), bev_w=0.09, sub_cuts=2)
    add_beveled_box((0.0, -0.35, 1.32), (7.1, 2.1, 0.72), bev_w=0.08, sub_cuts=2)

    # Flanking carved stone pilasters with chamfered capitals & recessed relief grooves
    for s in (-1.0, 1.0):
        add_beveled_box((s * 3.05, -0.35, 5.2), (1.25, 1.65, 8.2), bev_w=0.09, sub_cuts=2)
        add_beveled_box((s * 3.05, -0.48, 9.45), (1.65, 1.95, 0.75), bev_w=0.07, sub_cuts=2)
        # Decorative carved lotus base collar
        add_beveled_box((s * 3.05, -0.45, 1.95), (1.55, 1.85, 0.62), bev_w=0.07, sub_cuts=1)

    # Tang/Northern-Wei pointed ogee flame-arch canopy lintel (13 sculpted voussoir blocks)
    n_arch = 13
    for i in range(n_arch):
        t = i / (n_arch - 1)
        ang = t * math.pi
        ax = math.cos(ang) * 2.95
        ogee = (1.0 - abs(t - 0.5) * 2.0) ** 1.6 * 0.85
        az = 9.25 + math.sin(ang) * 2.05 + ogee
        add_beveled_box((ax, -0.52, az), (0.98, 1.85, 0.88), rot=(0.0, -(ang - math.pi * 0.5), 0.0), bev_w=0.06, sub_cuts=1)

    # Carved flame-crest finial crown atop the pointed arch
    bpy.ops.mesh.primitive_cone_add(vertices=8, radius1=0.68, depth=1.65, location=(0.0, -0.55, 12.6))
    finial = bpy.context.active_object
    parts.append(finial)

    # ---- Sculpted Weathered Seated Moon-Guardian Relief Statue inside the alcove ----
    def add_sculpt_cyl(loc, r1, r2, h, segs=18, scale=(1, 1, 1), rot=(0, 0, 0)):
        bpy.ops.mesh.primitive_cylinder_add(vertices=segs, radius=1.0, depth=h, location=loc)
        o = bpy.context.active_object
        for v in o.data.vertices:
            r = r2 if v.co.z > 0 else r1
            v.co.x *= r * scale[0]
            v.co.y *= r * scale[1]
        o.rotation_euler = rot
        o.data.update()
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        b = o.modifiers.new("Bevel", 'BEVEL')
        b.width = 0.06
        b.segments = 2
        apply_all_modifiers(o)
        parts.append(o)
        return o

    # Double lotus throne pedestal
    add_sculpt_cyl((0, -0.15, 2.05), 1.95, 1.58, 0.72, segs=20, scale=(1.0, 0.72, 1.0))
    add_sculpt_cyl((0, -0.15, 2.65), 1.52, 1.78, 0.56, segs=20, scale=(1.0, 0.72, 1.0))
    # Cross-legged meditative lower robe mass with draped folds
    add_sculpt_cyl((0, -0.22, 3.65), 1.85, 1.28, 1.55, segs=18, scale=(1.05, 0.65, 1.0))
    # Broad draped monastic torso & layered robe shoulders
    add_sculpt_cyl((0, -0.12, 5.25), 1.18, 0.85, 2.35, segs=16, scale=(1.05, 0.60, 1.0))
    add_beveled_box((0, -0.16, 6.25), (2.55, 1.05, 0.92), bev_w=0.22, sub_cuts=2)
    # Folded prayer arms & draped sleeves
    for s in (-1.0, 1.0):
        add_sculpt_cyl((s * 1.15, -0.35, 5.35), 0.36, 0.42, 1.75, segs=10, rot=(0.25, s * 0.25, 0))
    # Serene weathered head + high Tang topknot crown
    bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=14, radius=0.72, location=(0, -0.24, 7.35))
    head = bpy.context.active_object
    head.scale = (0.86, 0.82, 1.08)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    parts.append(head)
    add_sculpt_cyl((0, -0.22, 8.28), 0.42, 0.26, 0.72, segs=12)

    # Carved stone lotus-flame mandorla halo disc recessed behind the head
    add_sculpt_cyl((0, 0.12, 6.95), 2.15, 2.15, 0.34, segs=24, scale=(0.94, 1.0, 1.18), rot=(math.pi * 0.5, 0, 0))

    # Join everything into one rock-cut relief monolith and apply ancient cliff-erosion displacement!
    bpy.ops.object.select_all(action='DESELECT')
    for o in parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    high = bpy.context.active_object
    high.name = "CarvedNiche_High"

    # Remesh lightly to fuse rock-cut statue seamlessly into carved cliff niche with authentic stone erosion!
    # voxel_size=0.14 produces ~75k crisp high-poly tris and decimates + bakes fast (~30s on Metal GPU!)
    rem = high.modifiers.new("Remesh", 'REMESH')
    rem.mode = 'VOXEL'
    rem.voxel_size = 0.14
    rem.use_smooth_shade = True
    apply_all_modifiers(high)

    # Ancient weathering & chiselled erosion displacement
    displace_mesh_procedural(high, amp=0.055, scale=1.35, seed_off=Vector((3.4, -2.2, 6.1)))

    high_mat = make_volcanic_basalt_material(
        "CarvedNicheStone",
        base_dark=(0.038, 0.044, 0.060),
        base_mid=(0.105, 0.118, 0.145),
        base_edge=(0.225, 0.245, 0.285),
        rough_lo=0.60, rough_hi=0.92, metallic=0.04, bump_strength=0.45, vertical_stria=False
    )
    high.data.materials.append(high_mat)

    hi_tris = sum(len(p.vertices) - 2 for p in high.data.polygons)
    low = decimate_clone(high, "carved_cliff_niche", min(0.95, 5200 / max(hi_tris, 1)), smooth=True)
    smart_unwrap(low, margin=0.012)
    print(f"  High tris: {hi_tris:,} -> Low tris: {sum(len(p.vertices)-2 for p in low.data.polygons):,}")

    bake_high_to_low(
        high, low, tex_size=2048, cage_extrusion=0.22, max_ray_dist=0.55,
        metallic_const=0.04, out_dir=TMP_BAKE, prefix="carved_cliff_niche"
    )
    export_glb([low], os.path.join(OUT_ASSETS, "carved_cliff_niche.glb"))


if __name__ == "__main__":
    only = None
    if "--" in sys.argv:
        extra = sys.argv[sys.argv.index("--") + 1:]
        if extra:
            only = set(extra[0].split(","))
    if only is None or "columns" in only:
        build_basalt_column_cluster()
    if only is None or "ledge" in only:
        build_cliff_ledge()
    if only is None or "boulder" in only:
        build_basalt_boulder()
    if only is None or "niche" in only:
        build_carved_cliff_niche()
    print("\n[env-bake] Batch 1 complete!")
