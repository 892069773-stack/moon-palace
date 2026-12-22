# ============================================================================
#  tools/blender/assets/plaza/build_flagstones.py
#  Generates 4 distinct 8m x 8m High->Low baked 3D bevelled, chipped, eroded
#  flagstone slab cluster modules (`flagstone_{a,b,c,d}.glb`, ~420 tris each)
#  + 1 fine carved white-stone imperial walkway module (`imperial_slab.glb`, ~320 tris)
#  with 2K Normal (+Y) + ORM (realistic damp roughness 0.40-0.80, closes R5-P2-01
#  checker glare!) + BaseColor into public/assets/plaza/.
#  Run: /Applications/Blender.app/Contents/MacOS/Blender -b --python tools/blender/assets/plaza/build_flagstones.py
# ============================================================================
import os
import sys
import math
import random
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
    _make_pbr_mat,
    bake_and_export_glb,
)


def build_flagstone_tile(asset_name, seed, is_imperial=False, tex_size=2048):
    reset_scene()
    rng = random.Random(seed)

    TILE = 8.0
    HALF = TILE * 0.5
    JOINT = 0.048 if not is_imperial else 0.032

    # Base mortar bed sitting slightly recessed below the bevelled stone slabs
    m_mortar = _make_pbr_mat(
        f"{asset_name}_mortar",
        base_col_a=(0.06, 0.08, 0.11),
        base_col_b=(0.11, 0.14, 0.18),
        crevice_col=(0.03, 0.04, 0.06),
        edge_col=(0.16, 0.20, 0.26),
        rough_min=0.82, rough_max=0.96,
        metallic=0.0, noise_scale=12.0, bump_dist=0.015, bump_scale=35.0, ao_dist=0.25
    )

    # 3 subtle stone tone material variants per tile (natural stone quarry variety, ZERO mirror-plastic glare!)
    slab_mats = []
    for v_i in range(3):
        if is_imperial:
            d = (v_i - 1) * 0.055
            slab_mats.append(_make_pbr_mat(
                f"{asset_name}_imp_{v_i}",
                base_col_a=(0.46 + d, 0.50 + d, 0.58 + d),
                base_col_b=(0.58 + d, 0.62 + d, 0.70 + d),
                crevice_col=(0.18, 0.22, 0.29),
                edge_col=(0.74, 0.79, 0.87),
                rough_min=0.40, rough_max=0.68,  # satin honed stone — NEVER mirror glare!
                metallic=0.0, noise_scale=2.2, bump_dist=0.012, bump_scale=18.0, ao_dist=0.22
            ))
        else:
            d = (v_i - 1) * 0.045
            slab_mats.append(_make_pbr_mat(
                f"{asset_name}_flg_{v_i}",
                base_col_a=(0.20 + d, 0.24 + d, 0.30 + d),
                base_col_b=(0.30 + d, 0.34 + d, 0.42 + d),
                crevice_col=(0.07, 0.09, 0.13),
                edge_col=(0.46, 0.52, 0.60),
                rough_min=0.42, rough_max=0.78,  # damp matte-satin granite — eliminates R5-P2-01 checker glare!
                metallic=0.0, noise_scale=3.0, bump_dist=0.022, bump_scale=22.0, ao_dist=0.25
            ))

    high_parts = []

    # 1. Recessed mortar bed plate (z = -0.10..0.0)
    bm_bed = bmesh.new()
    bmesh.ops.create_cube(bm_bed, size=1.0)
    bmesh.ops.scale(bm_bed, verts=bm_bed.verts, vec=(TILE + 0.04, TILE + 0.04, 0.10))
    bmesh.ops.translate(bm_bed, verts=bm_bed.verts, vec=(0, 0, -0.05))
    mesh_bed = bpy.data.meshes.new("MortarBed")
    bm_bed.to_mesh(mesh_bed); bm_bed.free()
    bed_obj = bpy.data.objects.new("MortarBed", mesh_bed)
    bpy.context.collection.objects.link(bed_obj)
    bed_obj.data.materials.append(m_mortar)
    high_parts.append(bed_obj)

    # 2. Irregular staggered courses of real 3D bevelled, chipped, tilted stone slabs!
    n_rows = 4 if not is_imperial else 4
    row_wts = [rng.uniform(0.75, 1.30) for _ in range(n_rows)]
    rw_sum = sum(row_wts)
    y_cur = -HALF

    slab_idx = 0
    for r in range(n_rows):
        rh = TILE * (row_wts[r] / rw_sum)
        y0 = y_cur
        y1 = y_cur + rh
        y_cur = y1

        n_cols = rng.choice([3, 4]) if not is_imperial else rng.choice([3, 4])
        col_wts = [rng.uniform(0.68, 1.32) for _ in range(n_cols)]
        cw_sum = sum(col_wts)
        x_cur = -HALF

        for c in range(n_cols):
            cw = TILE * (col_wts[c] / cw_sum)
            x0 = x_cur
            x1 = x_cur + cw
            x_cur = x1

            sw = max(0.3, cw - JOINT)
            sd = max(0.3, rh - JOINT)
            sh = 0.095 + rng.uniform(-0.012, 0.016)  # subtle individual slab height relief!
            cx = (x0 + x1) * 0.5
            cy = (y0 + y1) * 0.5

            bm = bmesh.new()
            bmesh.ops.create_cube(bm, size=1.0)
            bmesh.ops.scale(bm, verts=bm.verts, vec=(sw, sd, sh))
            # Subtle hand-laid tilt (< 0.45 deg) so moonlight catches natural plane shifts
            rx = rng.uniform(-0.007, 0.007)
            ry = rng.uniform(-0.007, 0.007)
            bmesh.ops.rotate(bm, verts=bm.verts, matrix=Matrix.Rotation(rx, 3, "X") @ Matrix.Rotation(ry, 3, "Y"))
            bmesh.ops.translate(bm, verts=bm.verts, vec=(cx, cy, sh * 0.5 - 0.04))

            mesh = bpy.data.meshes.new(f"Slab_{slab_idx}")
            bm.normal_update(); bm.to_mesh(mesh); bm.free()
            obj = bpy.data.objects.new(f"Slab_{slab_idx}", mesh)
            bpy.context.collection.objects.link(obj)
            obj.data.materials.append(slab_mats[rng.randrange(len(slab_mats))])

            # Real 3D bevelled arrises + high-res subdivision + organic stone chipping/pitting displacement!
            add_bevel(obj, width=0.032 if not is_imperial else 0.020, segments=3, angle_deg=30.0)
            sub = obj.modifiers.new("Sub", "SUBSURF")
            sub.subdivision_type = "SIMPLE"
            sub.levels = 2
            sub.render_levels = 2
            add_stone_displace(
                obj,
                strength=0.022 if not is_imperial else 0.011,
                scale=0.45 if not is_imperial else 0.60,
                name=f"Erode_{slab_idx}",
                depth=4,
            )
            set_smooth_weighted(obj)
            high_parts.append(obj)
            slab_idx += 1

    high_all = join_objects(high_parts, f"{asset_name}_High")
    print(f"[{asset_name}] High-poly faces: {len(high_all.data.polygons)}")

    # 3. Clean UV-mapped low-poly tile mesh (14x14 subdivided relief grid = 392 tris, shrinkwrapped lightly
    #    onto the high-poly surface so grazing angles show real 3D bevel steps + zero seam gaps at edges!)
    bm_low = bmesh.new()
    segs = 14
    uv_layer = bm_low.loops.layers.uv.new("UVMap")
    grid = []
    for iy in range(segs + 1):
        v = iy / segs
        row = []
        for ix in range(segs + 1):
            u = ix / segs
            x = -HALF + u * TILE
            y = -HALF + v * TILE
            row.append(bm_low.verts.new((x, y, 0.045)))
        grid.append(row)
    for iy in range(segs):
        for ix in range(segs):
            f = bm_low.faces.new((grid[iy][ix], grid[iy][ix + 1], grid[iy + 1][ix + 1], grid[iy + 1][ix]))
            for loop in f.loops:
                co = loop.vert.co
                loop[uv_layer].uv = ((co.x + HALF) / TILE, (co.y + HALF) / TILE)

    mesh_low = bpy.data.meshes.new(f"plaza_{asset_name}")
    bm_low.normal_update(); bm_low.to_mesh(mesh_low); bm_low.free()
    low_obj = bpy.data.objects.new(f"plaza_{asset_name}", mesh_low)
    bpy.context.collection.objects.link(low_obj)

    # Pin outer border vertices at z=0.032 so neighboring tiles stitch with ZERO cracks,
    # while interior vertices shrinkwrap down into the 3D stone slab relief!
    vg = low_obj.vertex_groups.new(name="Interior")
    for v in low_obj.data.vertices:
        if abs(v.co.x) < HALF - 0.05 and abs(v.co.y) < HALF - 0.05:
            vg.add([v.index], 1.0, "REPLACE")
        else:
            v.co.z = 0.032
    sw_mod = low_obj.modifiers.new("Shrink", "SHRINKWRAP")
    sw_mod.wrap_method = "PROJECT"
    sw_mod.use_negative_direction = True
    sw_mod.use_positive_direction = True
    sw_mod.use_project_z = True
    sw_mod.target = high_all
    sw_mod.vertex_group = "Interior"
    apply_all_modifiers(low_obj)
    set_smooth_weighted(low_obj)

    bake_and_export_glb(
        high_all,
        low_obj,
        asset_name=asset_name,
        tex_size=tex_size,
        cage_ext=0.14,
        ray_dist=0.35,
        uv_unwrap=False,  # preserve exact seamless [0..1] planar UVs!
    )


def build_all():
    for name, seed in [("flagstone_a", 101), ("flagstone_b", 202), ("flagstone_c", 303), ("flagstone_d", 404)]:
        build_flagstone_tile(name, seed, is_imperial=False, tex_size=1024)
    build_flagstone_tile("imperial_slab", 505, is_imperial=True, tex_size=1024)


if __name__ == "__main__":
    build_all()
