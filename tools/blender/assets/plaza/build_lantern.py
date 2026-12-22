# ============================================================================
#  tools/blender/assets/plaza/build_lantern.py
#  Generates High-Poly sculpted 7.25m Chinese Palace / Japanese 石灯籠 hybrid
#  lantern (carved granite 须弥座 + 3D 覆莲/仰莲 lotus petals + pierced bronze
#  lattice firebox + curved concave 筒瓦 tiled canopy with upturned 翘角 +
#  hanging bronze chimes + 宝珠 finial) -> bakes 2K Normal/ORM/BaseColor ->
#  exports public/assets/plaza/lantern.glb (~8.5k tris).
#  Run: /Applications/Blender.app/Contents/MacOS/Blender -b --python tools/blender/assets/plaza/build_lantern.py
# ============================================================================
import os
import sys
import math
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from _plaza_bake import (
    reset_scene,
    add_bevel,
    add_stone_displace,
    apply_all_modifiers,
    join_objects,
    set_smooth_weighted,
    mat_carved_granite,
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


def make_hex_prism(name, r_bot, r_top, z0, z1, mat, sides=6, bevel_w=0.025):
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        cap_tris=False,
        segments=sides,
        radius1=r_bot,
        radius2=r_top,
        depth=(z1 - z0),
    )
    bmesh.ops.translate(bm, verts=bm.verts, vec=(0, 0, (z0 + z1) * 0.5))
    obj = make_mesh_obj(name, bm, mat)
    if bevel_w > 0:
        add_bevel(obj, width=bevel_w, segments=2, angle_deg=28.0)
    return obj


def make_lotus_petal_ring(name, z_base, radius, count, petal_w, petal_h, tilt_rad, invert, mat):
    """Sculpt real 3D carved lotus petals (覆莲 / 仰莲) arrayed around the lantern."""
    bm = bmesh.new()
    for i in range(count):
        ang = (i / count) * math.tau + (math.pi / count if invert else 0.0)
        # Sculpted curved lotus petal lobe with central ridge & pointed tip
        sub = bmesh.new()
        u_segs, v_segs = 4, 6
        grid = []
        for iv in range(v_segs + 1):
            v = iv / v_segs  # 0=base -> 1=tip
            # Lotus leaf width taper (swells mid-petal, pinches to graceful point at tip)
            w_env = math.sin(v * math.pi * 0.88 + 0.12) * (1.0 - 0.35 * v * v) * petal_w
            # Outward belly bulge + slight curl at tip
            bulge = math.sin(v * math.pi) * (petal_w * 0.42) + (0.04 if v > 0.7 else 0.0)
            z_loc = (1.0 - v if invert else v) * petal_h
            row = []
            for iu in range(u_segs + 1):
                u = (iu / u_segs) * 2.0 - 1.0  # -1..+1 across petal width
                ridge = (1.0 - abs(u)) * 0.032 * math.sin(v * math.pi)
                x_loc = bulge + ridge - (u * u) * (petal_w * 0.16)
                y_loc = u * w_env * 0.5
                row.append(sub.verts.new((x_loc, y_loc, z_loc)))
            grid.append(row)
        for iv in range(v_segs):
            for iu in range(u_segs):
                sub.faces.new((grid[iv][iu], grid[iv][iu + 1], grid[iv + 1][iu + 1], grid[iv + 1][iu]))
        # Solidify thickness cleanly by extruding inward slightly
        ret = bmesh.ops.extrude_face_region(sub, geom=list(sub.faces))
        ext_verts = [e for e in ret["geom"] if isinstance(e, bmesh.types.BMVert)]
        bmesh.ops.translate(sub, verts=ext_verts, vec=(-0.06, 0, 0))
        # Tilt & place around cylinder
        rot_m = Matrix.Rotation(ang, 4, "Z") @ Matrix.Translation((radius, 0, z_base)) @ Matrix.Rotation(tilt_rad, 4, "Y")
        bmesh.ops.transform(sub, matrix=rot_m, verts=sub.verts)
        # Copy into main bmesh
        vert_map = {}
        for v in sub.verts:
            vert_map[v.index] = bm.verts.new(v.co)
        for f in sub.faces:
            try:
                bm.faces.new([vert_map[v.index] for v in f.verts])
            except ValueError:
                pass
        sub.free()
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return make_mesh_obj(name, bm, mat)


def make_curved_hex_canopy(name, z_eave, height, r_eave, r_top, mat_stone, mat_bronze):
    """Build curved concave hexagonal palace canopy (笠) with real 3D 筒瓦 barrel tile rows,
    upturned 翘角 corners, bronze hip ridges with dragon scrolls, and hanging chimes!"""
    # 1. Thick curved concave stone roof shell
    bm = bmesh.new()
    sides = 6
    u_segs = 8
    v_segs = 10

    def eval_roof(side_idx, u, v, z_off=0.0):
        a0 = (side_idx / sides) * math.tau
        a1 = ((side_idx + 1) / sides) * math.tau
        r_prof = r_top + (r_eave - r_top) * pow(1.0 - v, 0.72)
        cornerness = pow(abs(u * 2.0 - 1.0), 2.15)
        eave_w = pow(1.0 - v, 2.25)
        flare_r = cornerness * eave_w * 0.28
        upturn_z = cornerness * eave_w * 0.42
        x0, y0 = math.cos(a0) * r_prof, math.sin(a0) * r_prof
        x1, y1 = math.cos(a1) * r_prof, math.sin(a1) * r_prof
        x = x0 + (x1 - x0) * u
        y = y0 + (y1 - y0) * u
        L = math.hypot(x, y) or 1.0
        x += (x / L) * flare_r
        y += (y / L) * flare_r
        z = z_eave + height * pow(v, 1.50) + upturn_z + z_off
        return Vector((x, y, z))

    for s in range(sides):
        top_grid = []
        bot_grid = []
        for iv in range(v_segs + 1):
            v = iv / v_segs
            t_row, b_row = [], []
            for iu in range(u_segs + 1):
                u = iu / u_segs
                pt = eval_roof(s, u, v, 0.0)
                pb = eval_roof(s, u, v, -0.10 - 0.04 * (1.0 - v))
                t_row.append(bm.verts.new(pt))
                b_row.append(bm.verts.new(pb))
            top_grid.append(t_row)
            bot_grid.append(b_row)
        for iv in range(v_segs):
            for iu in range(u_segs):
                bm.faces.new((top_grid[iv][iu], top_grid[iv][iu + 1], top_grid[iv + 1][iu + 1], top_grid[iv + 1][iu]))
                bm.faces.new((bot_grid[iv][iu], bot_grid[iv + 1][iu], bot_grid[iv + 1][iu + 1], bot_grid[iv][iu + 1]))
        # Close eave drip-edge skirt
        for iu in range(u_segs):
            bm.faces.new((bot_grid[0][iu], bot_grid[0][iu + 1], top_grid[0][iu + 1], top_grid[0][iu]))

    # Add 3D sculpted 筒瓦 barrel-tile ribs running down each of the 6 roof faces!
    for s in range(sides):
        for k in range(1, 6):
            u = k / 6.0
            rib_pts = [eval_roof(s, u, iv / 8.0, 0.025) for iv in range(9)]
            for iv in range(len(rib_pts) - 1):
                p0, p1 = rib_pts[iv], rib_pts[iv + 1]
                d = p1 - p0
                seg_l = d.length
                if seg_l < 1e-4:
                    continue
                sub = bmesh.new()
                bmesh.ops.create_cone(sub, cap_ends=True, segments=6, radius1=0.036, radius2=0.030, depth=seg_l * 1.06)
                quat = Vector((0, 0, 1)).rotation_difference(d.normalized())
                m = Matrix.Translation((p0 + p1) * 0.5) @ quat.to_matrix().to_4x4()
                bmesh.ops.transform(sub, matrix=m, verts=sub.verts)
                vm = {v.index: bm.verts.new(v.co) for v in sub.verts}
                for f in sub.faces:
                    try:
                        bm.faces.new([vm[v.index] for v in f.verts])
                    except ValueError:
                        pass
                sub.free()
            # Round carved 瓦当 eave-end tile medallion at base of every tile row!
            ep = rib_pts[0]
            sub = bmesh.new()
            bmesh.ops.create_cone(sub, cap_ends=True, segments=8, radius1=0.052, radius2=0.052, depth=0.03)
            ang_f = ((s + 0.5) / sides) * math.tau
            m = Matrix.Translation(ep + Vector((math.cos(ang_f) * 0.02, math.sin(ang_f) * 0.02, -0.01))) @ Matrix.Rotation(ang_f, 4, "Z") @ Matrix.Rotation(math.pi * 0.48, 4, "Y")
            bmesh.ops.transform(sub, matrix=m, verts=sub.verts)
            vm = {v.index: bm.verts.new(v.co) for v in sub.verts}
            for f in sub.faces:
                try:
                    bm.faces.new([vm[v.index] for v in f.verts])
                except ValueError:
                    pass
            sub.free()

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    roof_obj = make_mesh_obj(f"{name}_stone", bm, mat_stone)

    # 2. Curved cast-bronze hip ridges, upturned corner dragon scrolls, and suspended corner wind-chimes!
    bm_b = bmesh.new()
    for s in range(sides):
        ang = (s / sides) * math.tau
        pts = [eval_roof(s, 0.0, iv / 10.0, 0.048) for iv in range(11)]
        for iv in range(len(pts) - 1):
            p0, p1 = pts[iv], pts[iv + 1]
            d = p1 - p0
            seg_l = d.length
            sub = bmesh.new()
            bmesh.ops.create_cone(sub, cap_ends=True, segments=8, radius1=0.056, radius2=0.048, depth=seg_l * 1.08)
            quat = Vector((0, 0, 1)).rotation_difference(d.normalized())
            m = Matrix.Translation((p0 + p1) * 0.5) @ quat.to_matrix().to_4x4()
            bmesh.ops.transform(sub, matrix=m, verts=sub.verts)
            vm = {v.index: bm_b.verts.new(v.co) for v in sub.verts}
            for f in sub.faces:
                try:
                    bm_b.faces.new([vm[v.index] for v in f.verts])
                except ValueError:
                    pass
            sub.free()

        # Upturned corner horn finial + scrolled volute tip
        tip = pts[0]
        rad_dir = Vector((math.cos(ang), math.sin(ang), 0.0))
        sub = bmesh.new()
        bmesh.ops.create_cone(sub, cap_ends=True, segments=8, radius1=0.075, radius2=0.014, depth=0.28)
        m = Matrix.Translation(tip + rad_dir * 0.04 + Vector((0, 0, 0.12))) @ Matrix.Rotation(ang, 4, "Z") @ Matrix.Rotation(0.32, 4, "Y")
        bmesh.ops.transform(sub, matrix=m, verts=sub.verts)

        # Hanging hexagonal bronze wind-bell chime suspended cleanly under every corner eave!
        bell = bmesh.new()
        r_body = bmesh.ops.create_cone(bell, cap_ends=True, segments=6, radius1=0.072, radius2=0.036, depth=0.20)
        bmesh.ops.translate(bell, verts=r_body["verts"], vec=tip + Vector((0, 0, -0.22)))
        r_cord = bmesh.ops.create_cone(bell, cap_ends=True, segments=6, radius1=0.016, radius2=0.016, depth=0.14)
        bmesh.ops.translate(bell, verts=r_cord["verts"], vec=tip + Vector((0, 0, -0.07)))
        for src in (sub, bell):
            vm = {v.index: bm_b.verts.new(v.co) for v in src.verts}
            for f in src.faces:
                try:
                    bm_b.faces.new([vm[v.index] for v in f.verts])
                except ValueError:
                    pass
            src.free()

    bmesh.ops.recalc_face_normals(bm_b, faces=bm_b.faces)
    bronze_trim = make_mesh_obj(f"{name}_bronze", bm_b, mat_bronze)
    return [roof_obj, bronze_trim]


def make_pierced_bronze_firebox(name, z0, z1, r_cage, mat_bronze):
    """Build real PIERCED 3D cast-bronze lattice lantern chamber (火袋) with corner columns,
    carved sill/lintel rings, Chinese 回纹/格扇 geometric window fretwork, and eave 雀替 brackets!"""
    bm = bmesh.new()
    sides = 6
    h = z1 - z0
    z_mid = (z0 + z1) * 0.5

    def add_bar(p0, p1, r=0.022, segs=6):
        d = p1 - p0
        L = d.length
        if L < 1e-4:
            return
        sub = bmesh.new()
        bmesh.ops.create_cone(sub, cap_ends=True, segments=segs, radius1=r, radius2=r, depth=L)
        quat = Vector((0, 0, 1)).rotation_difference(d.normalized())
        m = Matrix.Translation((p0 + p1) * 0.5) @ quat.to_matrix().to_4x4()
        bmesh.ops.transform(sub, matrix=m, verts=sub.verts)
        vm = {v.index: bm.verts.new(v.co) for v in sub.verts}
        for f in sub.faces:
            try:
                bm.faces.new([vm[v.index] for v in f.verts])
            except ValueError:
                pass
        sub.free()

    # Moulded lower & upper hexagonal bronze frames (open center so glowing inner core shines freely!)
    for z_ring, r_ring, thick in [(z0 + 0.05, r_cage + 0.06, 0.065), (z1 - 0.06, r_cage + 0.10, 0.075)]:
        for s in range(sides):
            a0 = (s / sides) * math.tau
            a1 = ((s + 1) / sides) * math.tau
            p0 = Vector((math.cos(a0) * r_ring, math.sin(a0) * r_ring, z_ring))
            p1 = Vector((math.cos(a1) * r_ring, math.sin(a1) * r_ring, z_ring))
            add_bar(p0, p1, r=thick, segs=8)

    # 6 corner fluted bronze columns + carved upturned eave brackets (雀替) + pierced window fretwork!
    for s in range(sides):
        a0 = (s / sides) * math.tau
        a1 = ((s + 1) / sides) * math.tau
        c0 = Vector((math.cos(a0) * r_cage, math.sin(a0) * r_cage, 0))
        c1 = Vector((math.cos(a1) * r_cage, math.sin(a1) * r_cage, 0))

        # Corner column with decorative top/bottom collars
        add_bar(c0 + Vector((0, 0, z0)), c0 + Vector((0, 0, z1)), r=0.062, segs=8)
        for zc in (z0 + 0.14, z1 - 0.16):
            sub = bmesh.new()
            bmesh.ops.create_cone(sub, cap_ends=True, segments=8, radius1=0.088, radius2=0.088, depth=0.07)
            bmesh.ops.translate(sub, verts=sub.verts, vec=c0 + Vector((0, 0, zc)))
            vm = {v.index: bm.verts.new(v.co) for v in sub.verts}
            for f in sub.faces:
                try:
                    bm.faces.new([vm[v.index] for v in f.verts])
                except ValueError:
                    pass
            sub.free()

        # Decorative curved corner eave bracket (雀替 / 斗拱 spur)
        rad = Vector((math.cos(a0), math.sin(a0), 0))
        add_bar(c0 + Vector((0, 0, z1 - 0.24)), c0 + rad * 0.28 + Vector((0, 0, z1 - 0.04)), r=0.042, segs=6)

        # Pierced Chinese 宫灯 window lattice across face (c0 -> c1):
        # 2 slender vertical muntins + 2 horizontal crossbars + 4 corner fret diagonals (real openwork!)
        for t in (0.33, 0.67):
            pt = c0.lerp(c1, t)
            add_bar(pt + Vector((0, 0, z0 + 0.06)), pt + Vector((0, 0, z1 - 0.06)), r=0.022, segs=6)
        for zh in (z0 + h * 0.24, z0 + h * 0.76):
            add_bar(c0 + Vector((0, 0, zh)), c1 + Vector((0, 0, zh)), r=0.022, segs=6)
        # Inner central diamond / auspicious rhombus frame
        m_top = c0.lerp(c1, 0.5) + Vector((0, 0, z0 + h * 0.76))
        m_bot = c0.lerp(c1, 0.5) + Vector((0, 0, z0 + h * 0.24))
        m_l = c0.lerp(c1, 0.20) + Vector((0, 0, z_mid))
        m_r = c0.lerp(c1, 0.80) + Vector((0, 0, z_mid))
        add_bar(m_top, m_l, r=0.018, segs=5)
        add_bar(m_l, m_bot, r=0.018, segs=5)
        add_bar(m_bot, m_r, r=0.018, segs=5)
        add_bar(m_r, m_top, r=0.018, segs=5)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return make_mesh_obj(name, bm, mat_bronze)


def make_lotus_pearl_finial(name, z0, mat_bronze):
    """Multi-tiered cast-bronze dew basin (露盘), lotus cup, and sculpted flaming-pearl finial (宝珠)."""
    bm = bmesh.new()
    profile = [
        (0.46, 0.00), (0.44, 0.09), (0.34, 0.14), (0.38, 0.20),
        (0.22, 0.26), (0.16, 0.34), (0.28, 0.44), (0.26, 0.50),
        (0.16, 0.54), (0.22, 0.66), (0.21, 0.78), (0.13, 0.90),
        (0.055, 1.04), (0.015, 1.18), (0.002, 1.24),
    ]
    segs = 14
    rings = []
    for r, zh in profile:
        row = []
        for i in range(segs):
            a = (i / segs) * math.tau
            row.append(bm.verts.new((math.cos(a) * r, math.sin(a) * r, z0 + zh)))
        rings.append(row)
    for k in range(len(rings) - 1):
        for i in range(segs):
            ni = (i + 1) % segs
            bm.faces.new((rings[k][i], rings[k][ni], rings[k + 1][ni], rings[k + 1][i]))
    bm.faces.new(list(reversed(rings[0])))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return make_mesh_obj(name, bm, mat_bronze)


def build():
    reset_scene()
    m_stone = mat_carved_granite("LanternGranite")
    m_bronze = mat_patinated_bronze("LanternBronze")

    stone_objs = []
    bronze_objs = []

    # 1. Tiered Carved Granite 须弥座 Base (z = 0..1.25 m)
    stone_objs.append(make_hex_prism("Base1", 1.66, 1.54, 0.00, 0.36, m_stone, bevel_w=0.035))
    stone_objs.append(make_hex_prism("Base2", 1.38, 1.24, 0.36, 0.66, m_stone, bevel_w=0.030))
    # Recessed Sumeru waist + 3D carved inverted lotus petals (覆莲)
    stone_objs.append(make_hex_prism("BaseWaist", 1.06, 0.80, 0.66, 1.08, m_stone, bevel_w=0.025))
    stone_objs.append(make_lotus_petal_ring("BaseLotus", 0.66, 0.96, 12, 0.42, 0.44, -0.28, True, m_stone))
    stone_objs.append(make_hex_prism("BaseCollar", 0.66, 0.58, 1.08, 1.26, m_stone, bevel_w=0.022))

    # 2. Fluted Tapered Granite Pillar Shaft (竿, z = 1.26..3.52 m) with carved central collar (节)
    stone_objs.append(make_hex_prism("ShaftBot", 0.48, 0.42, 1.26, 2.30, m_stone, sides=12, bevel_w=0.015))
    stone_objs.append(make_hex_prism("ShaftRing", 0.56, 0.56, 2.28, 2.48, m_stone, sides=12, bevel_w=0.024))
    stone_objs.append(make_hex_prism("ShaftTop", 0.42, 0.38, 2.48, 3.52, m_stone, sides=12, bevel_w=0.015))

    # 3. Carved Flaring Upward-Lotus Capital (中台, z = 3.52..4.20 m)
    stone_objs.append(make_hex_prism("CapWaist", 0.44, 0.72, 3.52, 3.76, m_stone, bevel_w=0.022))
    stone_objs.append(make_hex_prism("CapBowl", 0.72, 1.06, 3.76, 4.08, m_stone, bevel_w=0.026))
    stone_objs.append(make_lotus_petal_ring("CapLotus", 3.68, 0.82, 12, 0.38, 0.44, 0.32, False, m_stone))
    stone_objs.append(make_hex_prism("CapDeck", 1.12, 1.08, 4.08, 4.22, m_stone, bevel_w=0.024))

    # 4. Real PIERCED Cast-Bronze Firebox Lattice (火袋, z = 4.22..5.52 m)
    bronze_objs.append(make_pierced_bronze_firebox("Firebox", 4.22, 5.52, 0.76, m_bronze))

    # 5. Curved Concave 筒瓦 Tiled Canopy (笠, z = 5.50..6.56 m) + Bronze Ridges & Wind Chimes
    canopy_stone, canopy_bronze = make_curved_hex_canopy("Canopy", 5.50, 1.02, 1.50, 0.28, m_stone, m_bronze)
    stone_objs.append(canopy_stone)
    bronze_objs.append(canopy_bronze)

    # 6. Cast-Bronze Lotus & Flaming-Pearl Finial (宝珠, z = 6.46..7.70 m)
    bronze_objs.append(make_lotus_pearl_finial("Finial", 6.46, m_bronze))

    # Add subtle stone chipping/erosion displacement to granite high-poly before merging
    stone_high = join_objects(stone_objs, "LanternStoneHigh")
    sub_mod = stone_high.modifiers.new("Sub", "SUBSURF")
    sub_mod.subdivision_type = "SIMPLE"
    sub_mod.levels = 1
    sub_mod.render_levels = 1
    add_stone_displace(stone_high, strength=0.020, scale=0.45, name="GraniteChip", depth=3)
    apply_all_modifiers(stone_high)

    bronze_high = join_objects(bronze_objs, "LanternBronzeHigh")

    # Join stone + bronze into ONE multi-material high-poly -> bake to ONE 2K PBR low-poly (1 draw call!)
    high_all = join_objects([stone_high, bronze_high], "LanternHigh")
    print(f"[lantern] High-poly total faces: {len(high_all.data.polygons)}")

    low_all = make_decimated_low(high_all, target_tris=8800, name="plaza_lantern")
    bake_and_export_glb(
        high_all,
        low_all,
        asset_name="lantern",
        tex_size=2048,
        cage_ext=0.14,
        ray_dist=0.35,
        uv_unwrap=True,
    )


if __name__ == "__main__":
    build()
