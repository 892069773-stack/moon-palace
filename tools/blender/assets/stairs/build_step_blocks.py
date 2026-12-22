"""
Generate & Bake 6 High-Fidelity Granite Step-Block Variants for 登月阶 (owner: @stairs).
Output: public/assets/stairs/step_block_0.glb .. step_block_5.glb

Each block is a monumental quarried Tang granite stair monolith (~3.9 m wide × 0.68 m
tall × 1.08 m deep) sculpted at high-poly with:
  - Bevelled & organically chipped front arrises (spalled corner & mid-edge notches)
  - Rounded worn bullnose front lip with subtle central pilgrim foot-wear dish
  - Horizontal & diagonal hand-chiselled mason dressing striations
  - Pitted surface erosion, micro-fractures & crevice moss baked into 1K Normal + ORM + BaseColor
Low-poly game mesh: ~480–620 tris (within PLAN_V2 400–1k guidance).

Coordinate contract (glTF Y-up -> Three.js):
  X in [-w/2, +w/2], Y in [-0.68, 0.0] (walkable top = 0), Z in [-1.08, 0.0] (front riser = 0).
  (In Blender Z-up before glTF export: X in [-w/2,+w/2], Y in [0,+1.08], Z in [-0.68,0]).

Run:
  /Applications/Blender.app/Contents/MacOS/Blender -b --python tools/blender/assets/stairs/build_step_blocks.py
"""
import os
import sys
import math
import random
import bmesh
import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(__file__))
from _common import (
    OUT_DIR,
    reset_scene,
    new_mesh_obj,
    set_smooth,
    apply_all_modifiers,
    add_displace_layer,
    make_stone_bake_material,
    make_lowpoly_from_high,
    smart_uv_unwrap,
    bake_high_to_low_and_export,
)


def build_step_block_variant(idx):
    reset_scene(use_gpu=True)
    rng = random.Random(3100 + idx * 97)

    # Width standardized to 4.0 m so instancing scales cleanly along X without distorting bevels
    w = 4.0
    h = 0.68   # riser 0.60 + 0.08 skirt
    d = 1.08   # tread 1.05 + slight tuck behind next riser

    # ---- 1. Build High-Poly Carved Granite Monolith in Blender Z-up ----
    # Blender: X in [-w/2, w/2], Y in [0, d] (Y=0 is south front riser!), Z in [-h, 0] (Z=0 is top tread!)
    bm = bmesh.new()
    nx, ny, nz = 48, 16, 12
    # Create a subdivided box cleanly via bmesh grid + bevel
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector((w, d, h)), verts=bm.verts)
    bmesh.ops.translate(bm, vec=Vector((0.0, d * 0.5, -h * 0.5)), verts=bm.verts)

    # Strong bevel on front-top bullnose first, then re-query side edges (bevel invalidates shared edges!)
    top_front_edges = []
    for e in bm.edges:
        c = (e.verts[0].co + e.verts[1].co) * 0.5
        if abs(c.y) < 0.05 and abs(c.z) < 0.05:
            top_front_edges.append(e)

    # Generous worn bullnose rounding along the front-top tread edge
    bmesh.ops.bevel(
        bm, geom=top_front_edges, offset=0.075, segments=5, profile=0.55,
        affect="EDGES", clamp_overlap=True,
    )

    # Re-collect crisp chamfered mortar-joint arris on left/right ends after first bevel
    side_edges = []
    for e in bm.edges:
        c = (e.verts[0].co + e.verts[1].co) * 0.5
        if abs(abs(c.x) - w * 0.5) < 0.04:
            side_edges.append(e)

    bmesh.ops.bevel(
        bm, geom=side_edges, offset=0.032, segments=3, profile=0.5,
        affect="EDGES", clamp_overlap=True,
    )

    high = new_mesh_obj(f"StepBlock_{idx}_High", bm)

    # Subdivide densely for organic chipping, chisel marks, wear & cracks
    sub = high.modifiers.new("Subsurf", "SUBSURF")
    sub.subdivision_type = "SIMPLE"
    sub.levels = 4
    sub.render_levels = 4
    apply_all_modifiers(high)

    # Sculpt organic wear, chipped front arrises, and mason chisel dressing lines directly on vertices!
    chips = []
    for _ in range(rng.randint(3, 5)):
        chips.append((
            rng.uniform(-w * 0.45, w * 0.45),  # chip X
            rng.uniform(0.18, 0.52),           # chip radius
            rng.uniform(0.045, 0.11),          # chip depth
        ))
    # Corner spall on 60% of variants
    corner_side = rng.choice([-1, 0, 1])
    corner_depth = rng.uniform(0.06, 0.13) if corner_side else 0.0

    # Slight foot-wear dishing across top tread
    wear_center = rng.uniform(-0.5, 0.5)
    wear_depth = rng.uniform(0.015, 0.032)

    mesh = high.data
    for v in mesh.vertices:
        x, y, z = v.co.x, v.co.y, v.co.z
        # 1. Gentle pilgrim wear trough on top surface (keep exact edges flush!)
        if z > -0.10:
            edge_fade = max(0.0, 1.0 - (abs(x) / (w * 0.48)) ** 4)
            tread_fade = math.sin(min(1.0, max(0.0, y / d)) * math.pi)
            dish = math.exp(-((x - wear_center) / 1.35) ** 2)
            z -= wear_depth * dish * edge_fade * tread_fade

        # 2. Chipped / spalled front nosing notches!
        nosing_prox = max(0.0, 1.0 - math.hypot(max(0.0, y - 0.04), max(0.0, -z - 0.04)) / 0.22)
        if nosing_prox > 0.0:
            for cx, crad, cdep in chips:
                dx = abs(x - cx)
                if dx < crad:
                    f = (1.0 - dx / crad) ** 1.6 * nosing_prox
                    # Jagged angular fracture surface inside the chip
                    jag = 0.78 + 0.35 * math.sin(x * 29.0 + y * 23.0 + idx * 5.0)
                    y += cdep * f * jag * 1.15
                    z -= cdep * f * jag * 0.85

            if corner_side != 0:
                cdist = abs(x - corner_side * w * 0.5)
                if cdist < 0.38:
                    cf = (1.0 - cdist / 0.38) ** 1.5 * nosing_prox
                    y += corner_depth * cf
                    z -= corner_depth * cf * 0.85

        # 3. Hand-chiselled granite mason dressing grooves across front riser face (Y ~ 0)
        if y < 0.06 and z < -0.06:
            chisel = math.sin((x * 16.0 + z * 22.0) + idx * 1.7) * 0.0045
            chisel += math.cos(z * 48.0 + x * 4.0) * 0.0025
            y += chisel

        # 4. Subtle natural uneven quarried block swell
        undul = math.sin(x * 1.9 + idx * 2.1) * 0.008 + math.cos(y * 3.7 + x * 2.3) * 0.005
        if z > -0.08:
            z += undul * 0.55
        elif y < 0.08:
            y += undul * 0.75

        v.co = Vector((x, y, z))
    mesh.update()

    # Add Voronoi fracture pits & fine granite surface roughness displacement!
    add_displace_layer(
        high, "GraniteChips", tex_type="VORONOI",
        noise_scale=0.38 + idx * 0.04, strength=0.016, mid_level=0.52,
        distance_metric="DISTANCE",
    )
    add_displace_layer(
        high, "GranitePitting", tex_type="CLOUDS",
        noise_scale=0.14, strength=0.009, mid_level=0.5, noise_depth=3,
    )
    apply_all_modifiers(high)
    set_smooth(high, True)

    # Assign procedural high-poly weathered grey granite Cycles material (distinct tone per variant!)
    tone = 0.92 + (idx % 3) * 0.07 - (idx // 3) * 0.05
    mat = make_stone_bake_material(
        name=f"Mat_StepGranite_{idx}",
        base_col=(0.17 * tone, 0.18 * tone, 0.205 * tone),
        edge_col=(0.36 * tone, 0.385 * tone, 0.43 * tone),
        crevice_col=(0.04, 0.048, 0.060),
        moss_col=(0.055, 0.092, 0.072),
        moss_amount=0.32 + (idx % 2) * 0.14,
        rough_base=0.86,
        rough_edge=0.64,
        grain_scale=16.0 + idx * 1.5,
        bump_strength=0.42,
        ao_dist=0.38,
    )
    high.data.materials.append(mat)

    # ---- 2. Build Clean Low-Poly Game Mesh (~520 tris, preserving chipped silhouette!) ----
    # Delete invisible back (Y=d) & bottom (Z=-h) faces BEFORE decimating so 100% of
    # our ~520 tris and 100% of our UV pixels go to the visible top tread, bullnose, riser & joints!
    low = make_lowpoly_from_high(high, target_tris=1800, name=f"step_block_{idx}_pre")
    bm_clean = bmesh.new()
    bm_clean.from_mesh(low.data)
    del_faces = []
    for f in bm_clean.faces:
        c = f.calc_center_median()
        n = f.normal
        if (n.z < -0.75 and c.z < -h + 0.06) or (n.y > 0.75 and c.y > d - 0.06):
            del_faces.append(f)
    if del_faces:
        bmesh.ops.delete(bm_clean, geom=del_faces, context="FACES")
    bm_clean.to_mesh(low.data)
    bm_clean.free()

    # Final collapse decimate to exact ~440 tris (within 400-1k PLAN_V2 spec & fast for 5,200 instances!)
    low = make_lowpoly_from_high(low, target_tris=440, name=f"step_block_{idx}")
    # Remove intermediate pre mesh
    pre = bpy.data.objects.get(f"step_block_{idx}_pre")
    if pre and pre != low:
        bpy.data.objects.remove(pre, do_unlink=True)

    smart_uv_unwrap(low, angle_limit=58.0, island_margin=0.015)

    # ---- 3. High → Low Cycles Bake (1K BaseColor + OpenGL Normal + ORM) & Export GLB ----
    out_path = os.path.join(OUT_DIR, f"step_block_{idx}.glb")
    bake_high_to_low_and_export(
        high, low, out_path,
        tex_size=1024,
        cage_extrusion=0.08,
        max_ray_dist=0.22,
        ao_samples=16,
    )


if __name__ == "__main__":
    only = [int(a) for a in sys.argv[sys.argv.index("--") + 1:]] if "--" in sys.argv else list(range(6))
    for i in only:
        build_step_block_variant(i)
    print("[DONE] step_block variants baked:", only)
