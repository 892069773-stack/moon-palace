"""
Shared V2 High-Detail PBR Material Library — 广寒 · 月下宫殿
=============================================================
Procedural Blender 5.2 Cycles materials authored specifically for High->Low baking
(BaseColor, Roughness, Metallic, Cavity/Wear, and micro-bump feeding Normal bake).

Every material outputs cleanly through a single `Principled BSDF` node so `bake.py`
can automatically extract exact Base Color, Roughness, Metallic, Bump->Normal, and AO
for both dielectrics AND metals (bronze/gold) without blackening metallic albedos.

Available builders (also accessible via `get_material(name, variant=...)`):
  - granite(variant='stair'|'statue'|'cliff'|'flagstone')
  - white_marble(variant='podium'|'balustrade'|'carved')
  - cinnabar_lacquer(variant='column'|'beam'|'weathered')
  - qinglv_paint(variant='dougong'|'lintel')
  - glazed_tile(variant='palace'|'city'|'ridge')
  - bronze_patina(variant='burner'|'bell'|'lattice')
  - aged_timber(variant='dark'|'weathered'|'shutter')
  - plaster(variant='chalk'|'weathered')
"""

import bpy


def srgb_to_linear(c: float) -> float:
    c = max(0.0, min(1.0, float(c)))
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_rgba(hex_str: str, alpha: float = 1.0) -> tuple[float, float, float, float]:
    h = hex_str.strip().lstrip("#")
    return (
        srgb_to_linear(int(h[0:2], 16) / 255.0),
        srgb_to_linear(int(h[2:4], 16) / 255.0),
        srgb_to_linear(int(h[4:6], 16) / 255.0),
        alpha,
    )


def _new_mat(name: str):
    if name in bpy.data.materials:
        mat = bpy.data.materials[name]
    else:
        mat = bpy.data.materials.new(name=name)
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (680, 0)
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (360, 0)
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    geom = nt.nodes.new("ShaderNodeNewGeometry")
    geom.location = (-1300, 0)
    tc = nt.nodes.new("ShaderNodeTexCoord")
    tc.location = (-1300, -240)
    return mat, nt, bsdf, geom, tc


def _add_cavity_and_edge_wear(
    nt,
    geom,
    base_socket,
    wear_color,
    crevice_color,
    wear_strength: float = 0.25,
    crevice_strength: float = 0.35,
    ao_dist: float = 0.22,
):
    """Add geometric edge wear (Pointiness) and crevice darkening (AO) into Base Color."""
    nodes = nt.nodes
    links = nt.links

    # Edge wear from Pointiness (> 0.52 = convex edges/arrises)
    edge_ramp = nodes.new("ShaderNodeValToRGB")
    edge_ramp.color_ramp.elements[0].position = 0.515
    edge_ramp.color_ramp.elements[0].color = (0.0, 0.0, 0.0, 1.0)
    edge_ramp.color_ramp.elements[1].position = 0.60
    edge_ramp.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)
    edge_ramp.location = (-420, 420)
    links.new(geom.outputs["Pointiness"], edge_ramp.inputs["Fac"])

    wear_mul = nodes.new("ShaderNodeMath")
    wear_mul.operation = "MULTIPLY"
    wear_mul.inputs[1].default_value = wear_strength
    wear_mul.location = (-180, 420)
    links.new(edge_ramp.outputs["Color"], wear_mul.inputs[0])

    mix_wear = nodes.new("ShaderNodeMix")
    mix_wear.data_type = "RGBA"
    mix_wear.blend_type = "MIX"
    mix_wear.inputs["B"].default_value = wear_color
    mix_wear.location = (20, 260)
    links.new(wear_mul.outputs["Value"], mix_wear.inputs["Factor"])
    links.new(base_socket, mix_wear.inputs["A"])

    # Crevice grime from short-range local AO (3 samples keeps multi-asset CPU bakes fast & clean)
    ao = nodes.new("ShaderNodeAmbientOcclusion")
    ao.samples = 3
    ao.only_local = True
    ao.inputs["Distance"].default_value = ao_dist
    ao.location = (-420, 620)

    inv_ao = nodes.new("ShaderNodeMapRange")
    inv_ao.inputs["From Min"].default_value = 0.15
    inv_ao.inputs["From Max"].default_value = 0.88
    inv_ao.inputs["To Min"].default_value = crevice_strength
    inv_ao.inputs["To Max"].default_value = 0.0
    inv_ao.location = (-180, 620)
    links.new(ao.outputs["AO"], inv_ao.inputs["Value"])

    mix_crev = nodes.new("ShaderNodeMix")
    mix_crev.data_type = "RGBA"
    mix_crev.blend_type = "MIX"
    mix_crev.inputs["B"].default_value = crevice_color
    mix_crev.location = (180, 260)
    links.new(inv_ao.outputs["Result"], mix_crev.inputs["Factor"])
    links.new(mix_wear.outputs["Result"], mix_crev.inputs["A"])

    return mix_crev.outputs["Result"], edge_ramp.outputs["Color"], ao.outputs["AO"]


def granite(variant: str = "stair", name: str | None = None, scale: float = 1.0):
    """Weathered grey granite with pitted mineral grain, hairline fractures, moss/grime crevices, and edge wear."""
    mat_name = name or f"V2_Granite_{variant}"
    mat, nt, bsdf, geom, tc = _new_mat(mat_name)
    nodes, links = nt.nodes, nt.links

    presets = {
        "stair":     ("#6d727c", "#9da4b0", "#22282d", 0.72, 0.94, 0.42),
        "statue":    ("#a8b0bc", "#cfd6e0", "#2a3136", 0.76, 0.96, 0.46),
        "cliff":     ("#1e232c", "#3a4250", "#0b0e13", 0.62, 0.95, 0.58),
        "flagstone": ("#5c636e", "#8b93a0", "#1e2329", 0.48, 0.84, 0.30),
    }
    col_a, col_wear, col_crev, r_min, r_max, bump_str = presets.get(variant, presets["stair"])

    coord = tc.outputs["Object"]

    # Macro blotching + fine granite crystal speckles + crack Voronoi
    n_macro = nodes.new("ShaderNodeTexNoise")
    n_macro.inputs["Scale"].default_value = 2.4 * scale
    n_macro.inputs["Detail"].default_value = 8.0
    n_macro.inputs["Roughness"].default_value = 0.65
    n_macro.location = (-960, 220)
    links.new(coord, n_macro.inputs["Vector"])

    n_grain = nodes.new("ShaderNodeTexNoise")
    n_grain.inputs["Scale"].default_value = 28.0 * scale
    n_grain.inputs["Detail"].default_value = 10.0
    n_grain.inputs["Roughness"].default_value = 0.72
    n_grain.location = (-960, -20)
    links.new(coord, n_grain.inputs["Vector"])

    vor = nodes.new("ShaderNodeTexVoronoi")
    vor.feature = "DISTANCE_TO_EDGE"
    vor.inputs["Scale"].default_value = 5.5 * scale
    vor.location = (-960, -280)
    links.new(coord, vor.inputs["Vector"])

    # Base mineral color mix
    ramp = nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.25
    ramp.color_ramp.elements[0].color = hex_rgba(col_crev)
    e_m = ramp.color_ramp.elements.new(0.52)
    e_m.color = hex_rgba(col_a)
    ramp.color_ramp.elements[-1].position = 0.82
    ramp.color_ramp.elements[-1].color = hex_rgba(col_wear)
    ramp.location = (-680, 220)
    links.new(n_macro.outputs["Fac"], ramp.inputs["Fac"])

    mix_g = nodes.new("ShaderNodeMix")
    mix_g.data_type = "RGBA"
    mix_g.blend_type = "OVERLAY"
    mix_g.inputs["Factor"].default_value = 0.24
    mix_g.location = (-440, 140)
    links.new(ramp.outputs["Color"], mix_g.inputs["A"])
    links.new(n_grain.outputs["Fac"], mix_g.inputs["B"])

    col_final, _, _ = _add_cavity_and_edge_wear(
        nt, geom, mix_g.outputs["Result"],
        wear_color=hex_rgba(col_wear),
        crevice_color=hex_rgba(col_crev),
        wear_strength=0.35,
        crevice_strength=0.45,
        ao_dist=0.25,
    )
    links.new(col_final, bsdf.inputs["Base Color"])

    # Roughness
    r_map = nodes.new("ShaderNodeMapRange")
    r_map.inputs["To Min"].default_value = r_min
    r_map.inputs["To Max"].default_value = r_max
    r_map.location = (-220, -40)
    links.new(n_macro.outputs["Fac"], r_map.inputs["Value"])
    links.new(r_map.outputs["Result"], bsdf.inputs["Roughness"])
    bsdf.inputs["Metallic"].default_value = 0.0

    # Hairline cracks + crystal pitting bump
    crack_ramp = nodes.new("ShaderNodeMapRange")
    crack_ramp.inputs["From Min"].default_value = 0.0
    crack_ramp.inputs["From Max"].default_value = 0.065
    crack_ramp.inputs["To Min"].default_value = 0.0
    crack_ramp.inputs["To Max"].default_value = 1.0
    crack_ramp.location = (-660, -280)
    links.new(vor.outputs["Distance"], crack_ramp.inputs["Value"])

    comb = nodes.new("ShaderNodeMath")
    comb.operation = "MULTIPLY_ADD"
    comb.inputs[1].default_value = 0.55
    comb.location = (-360, -240)
    links.new(n_grain.outputs["Fac"], comb.inputs[0])
    links.new(crack_ramp.outputs["Result"], comb.inputs[2])

    bump = nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = bump_str
    bump.inputs["Distance"].default_value = 0.015
    bump.location = (60, -220)
    links.new(comb.outputs["Value"], bump.inputs["Height"])
    links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def white_marble(variant: str = "carved", name: str | None = None, scale: float = 1.0):
    """Hanbaiyu (汉白玉) Tang white marble with subtle silver-grey mineral veins, carved crevice patina, satin sheen."""
    mat_name = name or f"V2_WhiteMarble_{variant}"
    mat, nt, bsdf, geom, tc = _new_mat(mat_name)
    nodes, links = nt.nodes, nt.links

    coord = tc.outputs["Object"]

    wave = nodes.new("ShaderNodeTexWave")
    wave.wave_type = "BANDS"
    wave.bands_direction = "DIAGONAL"
    wave.inputs["Scale"].default_value = 1.15 * scale
    wave.inputs["Distortion"].default_value = 8.5
    wave.inputs["Detail"].default_value = 6.0
    wave.inputs["Detail Roughness"].default_value = 0.62
    wave.location = (-980, 180)
    links.new(coord, wave.inputs["Vector"])

    micro = nodes.new("ShaderNodeTexNoise")
    micro.inputs["Scale"].default_value = 22.0 * scale
    micro.inputs["Detail"].default_value = 7.0
    micro.inputs["Roughness"].default_value = 0.58
    micro.location = (-980, -140)
    links.new(coord, micro.inputs["Vector"])

    vein_ramp = nodes.new("ShaderNodeValToRGB")
    vein_ramp.color_ramp.elements[0].position = 0.18
    vein_ramp.color_ramp.elements[0].color = hex_rgba("#bcc4d2")
    e_m = vein_ramp.color_ramp.elements.new(0.48)
    e_m.color = hex_rgba("#dfe5ee")
    vein_ramp.color_ramp.elements[-1].position = 0.85
    vein_ramp.color_ramp.elements[-1].color = hex_rgba("#eff3f8")
    vein_ramp.location = (-680, 180)
    links.new(wave.outputs["Fac"], vein_ramp.inputs["Fac"])

    col_final, _, _ = _add_cavity_and_edge_wear(
        nt, geom, vein_ramp.outputs["Color"],
        wear_color=hex_rgba("#f5f8fc"),
        crevice_color=hex_rgba("#525c6b"),
        wear_strength=0.30,
        crevice_strength=0.48 if variant == "carved" else 0.32,
        ao_dist=0.18,
    )
    links.new(col_final, bsdf.inputs["Base Color"])

    r_map = nodes.new("ShaderNodeMapRange")
    r_map.inputs["To Min"].default_value = 0.26 if variant == "podium" else 0.30
    r_map.inputs["To Max"].default_value = 0.52 if variant == "podium" else 0.58
    r_map.location = (-220, -60)
    links.new(micro.outputs["Fac"], r_map.inputs["Value"])
    links.new(r_map.outputs["Result"], bsdf.inputs["Roughness"])
    bsdf.inputs["Metallic"].default_value = 0.0

    comb = nodes.new("ShaderNodeMath")
    comb.operation = "MULTIPLY_ADD"
    comb.inputs[1].default_value = 0.35
    comb.location = (-360, -220)
    links.new(wave.outputs["Fac"], comb.inputs[0])
    links.new(micro.outputs["Fac"], comb.inputs[2])

    bump = nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.16 if variant == "carved" else 0.12
    bump.inputs["Distance"].default_value = 0.008
    bump.location = (60, -220)
    links.new(comb.outputs["Value"], bump.inputs["Height"])
    links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def cinnabar_lacquer(variant: str = "column", name: str | None = None, scale: float = 1.0):
    """Aged faded Tang cinnabar lacquer (#5c3234) with fine vertical wood grain, delicate micro-craquelure,
    and realistic base/top dust & damp patina (no chunky Voronoi tiles).
    """
    mat_name = name or f"V2_CinnabarLacquer_{variant}"
    mat, nt, bsdf, geom, tc = _new_mat(mat_name)
    nodes, links = nt.nodes, nt.links

    coord = tc.outputs["Object"]
    gen_coord = tc.outputs["Generated"]

    # 1. Fine stretched vertical wood grain & planed timber fibers under aged lacquer
    grain_map = nodes.new("ShaderNodeMapping")
    grain_map.inputs["Scale"].default_value = (14.0 * scale, 14.0 * scale, 0.85 * scale)
    grain_map.location = (-1220, 260)
    links.new(coord, grain_map.inputs["Vector"])

    grain_noise = nodes.new("ShaderNodeTexNoise")
    grain_noise.inputs["Scale"].default_value = 3.6
    grain_noise.inputs["Detail"].default_value = 10.0
    grain_noise.inputs["Roughness"].default_value = 0.68
    grain_noise.inputs["Distortion"].default_value = 0.32
    grain_noise.location = (-980, 260)
    links.new(grain_map.outputs["Vector"], grain_noise.inputs["Vector"])

    # Subtle vertical wood-fiber streaks (Wave bands along Z)
    fiber_wave = nodes.new("ShaderNodeTexWave")
    fiber_wave.wave_type = "BANDS"
    fiber_wave.bands_direction = "X"
    fiber_wave.inputs["Scale"].default_value = 4.2 * scale
    fiber_wave.inputs["Distortion"].default_value = 4.8
    fiber_wave.inputs["Detail"].default_value = 6.0
    fiber_wave.inputs["Detail Roughness"].default_value = 0.6
    fiber_wave.location = (-980, 480)
    links.new(grain_map.outputs["Vector"], fiber_wave.inputs["Vector"])

    grain_blend = nodes.new("ShaderNodeMix")
    grain_blend.data_type = "FLOAT"
    grain_blend.inputs["Factor"].default_value = 0.35
    grain_blend.location = (-760, 320)
    links.new(grain_noise.outputs["Fac"], grain_blend.inputs["A"])
    links.new(fiber_wave.outputs["Fac"], grain_blend.inputs["B"])

    # 2. Delicate micro-craquelure & fine vertical wood checks (hair-thin, sporadic patches)
    crack_map = nodes.new("ShaderNodeMapping")
    crack_map.inputs["Scale"].default_value = (7.5 * scale, 7.5 * scale, 1.15 * scale)
    crack_map.location = (-1220, -140)
    links.new(coord, crack_map.inputs["Vector"])

    cracks = nodes.new("ShaderNodeTexVoronoi")
    cracks.feature = "DISTANCE_TO_EDGE"
    cracks.inputs["Scale"].default_value = 9.5
    cracks.location = (-980, -140)
    links.new(crack_map.outputs["Vector"], cracks.inputs["Vector"])

    crack_raw = nodes.new("ShaderNodeMapRange")
    crack_raw.inputs["From Min"].default_value = 0.0
    crack_raw.inputs["From Max"].default_value = 0.011
    crack_raw.inputs["To Min"].default_value = 1.0  # hairline micro-fissure
    crack_raw.inputs["To Max"].default_value = 0.0  # intact satin lacquer
    crack_raw.location = (-740, -140)
    links.new(cracks.outputs["Distance"], crack_raw.inputs["Value"])

    # Patchy weathering mask so micro-craquelure clusters organically near aged zones
    patch_noise = nodes.new("ShaderNodeTexNoise")
    patch_noise.inputs["Scale"].default_value = 1.8 * scale
    patch_noise.inputs["Detail"].default_value = 5.0
    patch_noise.location = (-980, -380)
    links.new(coord, patch_noise.inputs["Vector"])

    patch_ramp = nodes.new("ShaderNodeMapRange")
    patch_ramp.inputs["From Min"].default_value = 0.44
    patch_ramp.inputs["From Max"].default_value = 0.72
    patch_ramp.inputs["To Min"].default_value = 0.06
    patch_ramp.inputs["To Max"].default_value = 0.78
    patch_ramp.location = (-740, -380)
    links.new(patch_noise.outputs["Fac"], patch_ramp.inputs["Value"])

    crack_mask = nodes.new("ShaderNodeMath")
    crack_mask.operation = "MULTIPLY"
    crack_mask.location = (-520, -160)
    links.new(crack_raw.outputs["Result"], crack_mask.inputs[0])
    links.new(patch_ramp.outputs["Result"], crack_mask.inputs[1])

    # 3. Dusty faded Tang cinnabar palette (chalky aged red-plum under moonlight)
    lacq_ramp = nodes.new("ShaderNodeValToRGB")
    lacq_ramp.color_ramp.elements[0].position = 0.18
    lacq_ramp.color_ramp.elements[0].color = hex_rgba("#3a1e21")
    e_m = lacq_ramp.color_ramp.elements.new(0.54)
    e_m.color = hex_rgba("#593033")
    lacq_ramp.color_ramp.elements[-1].position = 0.86
    lacq_ramp.color_ramp.elements[-1].color = hex_rgba("#6d3f40")
    lacq_ramp.location = (-560, 300)
    links.new(grain_blend.outputs["Result"], lacq_ramp.inputs["Fac"])

    # Dark weathered timber showing inside fine micro-cracks
    mix_crack = nodes.new("ShaderNodeMix")
    mix_crack.data_type = "RGBA"
    mix_crack.blend_type = "MIX"
    mix_crack.inputs["B"].default_value = hex_rgba("#241716")
    mix_crack.location = (-340, 220)
    links.new(crack_mask.outputs["Value"], mix_crack.inputs["Factor"])
    links.new(lacq_ramp.outputs["Color"], mix_crack.inputs["A"])

    # 4. Base & top dust / moisture patina gradient along asset Z (Generated.Z in [0,1])
    sep_z = nodes.new("ShaderNodeSeparateXYZ")
    sep_z.location = (-980, 700)
    links.new(gen_coord, sep_z.inputs["Vector"])

    # Base damp/dust band (Z 0.0 -> 0.16)
    base_dust = nodes.new("ShaderNodeMapRange")
    base_dust.interpolation_type = "SMOOTHSTEP"
    base_dust.inputs["From Min"].default_value = 0.0
    base_dust.inputs["From Max"].default_value = 0.18
    base_dust.inputs["To Min"].default_value = 0.42
    base_dust.inputs["To Max"].default_value = 0.0
    base_dust.location = (-740, 740)
    links.new(sep_z.outputs["Z"], base_dust.inputs["Value"])

    # Top eave-dust band (Z 0.84 -> 1.0)
    top_dust = nodes.new("ShaderNodeMapRange")
    top_dust.interpolation_type = "SMOOTHSTEP"
    top_dust.inputs["From Min"].default_value = 0.82
    top_dust.inputs["From Max"].default_value = 1.0
    top_dust.inputs["To Min"].default_value = 0.0
    top_dust.inputs["To Max"].default_value = 0.34
    top_dust.location = (-740, 560)
    links.new(sep_z.outputs["Z"], top_dust.inputs["Value"])

    dust_sum = nodes.new("ShaderNodeMath")
    dust_sum.operation = "MAXIMUM"
    dust_sum.location = (-500, 680)
    links.new(base_dust.outputs["Result"], dust_sum.inputs[0])
    links.new(top_dust.outputs["Result"], dust_sum.inputs[1])

    dust_mod = nodes.new("ShaderNodeMath")
    dust_mod.operation = "MULTIPLY"
    dust_mod.location = (-320, 620)
    links.new(dust_sum.outputs["Value"], dust_mod.inputs[0])
    links.new(patch_noise.outputs["Fac"], dust_mod.inputs[1])

    mix_dust = nodes.new("ShaderNodeMix")
    mix_dust.data_type = "RGBA"
    mix_dust.blend_type = "MIX"
    mix_dust.inputs["B"].default_value = hex_rgba("#52545c")  # settled cool ash/stone dust patina
    mix_dust.location = (-140, 260)
    links.new(dust_mod.outputs["Value"], mix_dust.inputs["Factor"])
    links.new(mix_crack.outputs["Result"], mix_dust.inputs["A"])

    col_final, _, _ = _add_cavity_and_edge_wear(
        nt, geom, mix_dust.outputs["Result"],
        wear_color=hex_rgba("#7c584e"),  # subtly worn wooden arrises
        crevice_color=hex_rgba("#211214"),
        wear_strength=0.26,
        crevice_strength=0.40,
        ao_dist=0.16,
    )
    links.new(col_final, bsdf.inputs["Base Color"])

    # Satin aged lacquer (rougher in dust bands & hairline cracks)
    r_base = nodes.new("ShaderNodeMapRange")
    r_base.inputs["To Min"].default_value = 0.36 if variant == "column" else 0.45
    r_base.inputs["To Max"].default_value = 0.62 if variant == "column" else 0.72
    r_base.location = (-440, -40)
    links.new(grain_blend.outputs["Result"], r_base.inputs["Value"])

    r_dust = nodes.new("ShaderNodeMix")
    r_dust.data_type = "FLOAT"
    r_dust.inputs["B"].default_value = 0.88
    r_dust.location = (-240, -40)
    links.new(dust_mod.outputs["Value"], r_dust.inputs["Factor"])
    links.new(r_base.outputs["Result"], r_dust.inputs["A"])

    r_crack = nodes.new("ShaderNodeMix")
    r_crack.data_type = "FLOAT"
    r_crack.inputs["B"].default_value = 0.92
    r_crack.location = (-60, -40)
    links.new(crack_mask.outputs["Value"], r_crack.inputs["Factor"])
    links.new(r_dust.outputs["Result"], r_crack.inputs["A"])
    links.new(r_crack.outputs["Result"], bsdf.inputs["Roughness"])
    bsdf.inputs["Metallic"].default_value = 0.0

    # Fine vertical timber grain + delicate hairline craquelure bump
    inv_crack = nodes.new("ShaderNodeMath")
    inv_crack.operation = "SUBTRACT"
    inv_crack.inputs[0].default_value = 1.0
    inv_crack.location = (-340, -280)
    links.new(crack_mask.outputs["Value"], inv_crack.inputs[1])

    bump_mix = nodes.new("ShaderNodeMath")
    bump_mix.operation = "MULTIPLY_ADD"
    bump_mix.inputs[1].default_value = 0.55
    bump_mix.location = (-120, -280)
    links.new(grain_blend.outputs["Result"], bump_mix.inputs[0])
    links.new(inv_crack.outputs["Value"], bump_mix.inputs[2])

    bump = nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.18
    bump.inputs["Distance"].default_value = 0.005
    bump.location = (100, -240)
    links.new(bump_mix.outputs["Value"], bump.inputs["Height"])
    links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def qinglv_paint(variant: str = "dougong", name: str | None = None, scale: float = 1.0):
    """Muted Tang mineral 青绿彩画 (dark slate-malachite teal/azurite with antique desaturated gold edge highlights)."""
    mat_name = name or f"V2_QingLvPaint_{variant}"
    mat, nt, bsdf, geom, tc = _new_mat(mat_name)
    nodes, links = nt.nodes, nt.links

    coord = tc.outputs["Object"]

    n_pigment = nodes.new("ShaderNodeTexNoise")
    n_pigment.inputs["Scale"].default_value = 5.0 * scale
    n_pigment.inputs["Detail"].default_value = 8.0
    n_pigment.inputs["Roughness"].default_value = 0.65
    n_pigment.location = (-940, 180)
    links.new(coord, n_pigment.inputs["Vector"])

    ramp = nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.22
    ramp.color_ramp.elements[0].color = hex_rgba("#1b3036")  # deep azurite slate
    e_m = ramp.color_ramp.elements.new(0.55)
    e_m.color = hex_rgba("#29474c")  # muted mineral malachite
    ramp.color_ramp.elements[-1].position = 0.85
    ramp.color_ramp.elements[-1].color = hex_rgba("#3b5d5e")
    ramp.location = (-640, 180)
    links.new(n_pigment.outputs["Fac"], ramp.inputs["Fac"])

    # Edge wear carries faded antique gold leaf trim along bracket arrises
    col_final, edge_mask, _ = _add_cavity_and_edge_wear(
        nt, geom, ramp.outputs["Color"],
        wear_color=hex_rgba("#9c8c62"),  # muted antique gold edge line
        crevice_color=hex_rgba("#121d22"),
        wear_strength=0.45,
        crevice_strength=0.48,
        ao_dist=0.14,
    )
    links.new(col_final, bsdf.inputs["Base Color"])

    # Slight metallic glint on antique gold edge lines
    metal_map = nodes.new("ShaderNodeMapRange")
    metal_map.inputs["To Min"].default_value = 0.04
    metal_map.inputs["To Max"].default_value = 0.42
    metal_map.location = (40, -100)
    links.new(edge_mask, metal_map.inputs["Value"])
    links.new(metal_map.outputs["Result"], bsdf.inputs["Metallic"])

    r_map = nodes.new("ShaderNodeMapRange")
    r_map.inputs["To Min"].default_value = 0.56
    r_map.inputs["To Max"].default_value = 0.82
    r_map.location = (-220, -60)
    links.new(n_pigment.outputs["Fac"], r_map.inputs["Value"])
    links.new(r_map.outputs["Result"], bsdf.inputs["Roughness"])

    bump = nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.18
    bump.inputs["Distance"].default_value = 0.006
    bump.location = (80, -240)
    links.new(n_pigment.outputs["Fac"], bump.inputs["Height"])
    links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def glazed_tile(variant: str = "palace", name: str | None = None, scale: float = 1.0):
    """Blue-black Tang/Nara ceramic glazed roof tiles with fine kiln micro-pitting, frost/dust in troughs, liquid moon sheen."""
    mat_name = name or f"V2_GlazedTile_{variant}"
    mat, nt, bsdf, geom, tc = _new_mat(mat_name)
    nodes, links = nt.nodes, nt.links

    coord = tc.outputs["Object"]
    is_city = variant == "city"

    n_glaze = nodes.new("ShaderNodeTexNoise")
    n_glaze.inputs["Scale"].default_value = 6.5 * scale
    n_glaze.inputs["Detail"].default_value = 7.0
    n_glaze.inputs["Roughness"].default_value = 0.55
    n_glaze.location = (-920, 160)
    links.new(coord, n_glaze.inputs["Vector"])

    ramp = nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.20
    ramp.color_ramp.elements[0].color = hex_rgba("#121722")
    ramp.color_ramp.elements[1].position = 0.82
    ramp.color_ramp.elements[1].color = hex_rgba("#252f42" if not is_city else "#1c222e")
    ramp.location = (-620, 160)
    links.new(n_glaze.outputs["Fac"], ramp.inputs["Fac"])

    col_final, _, _ = _add_cavity_and_edge_wear(
        nt, geom, ramp.outputs["Color"],
        wear_color=hex_rgba("#46546b"),  # silver-caught glaze lip
        crevice_color=hex_rgba("#0c1018"),
        wear_strength=0.22,
        crevice_strength=0.45,
        ao_dist=0.12,
    )
    links.new(col_final, bsdf.inputs["Base Color"])

    r_map = nodes.new("ShaderNodeMapRange")
    r_map.inputs["To Min"].default_value = 0.28 if not is_city else 0.50
    r_map.inputs["To Max"].default_value = 0.48 if not is_city else 0.78
    r_map.location = (-220, -40)
    links.new(n_glaze.outputs["Fac"], r_map.inputs["Value"])
    links.new(r_map.outputs["Result"], bsdf.inputs["Roughness"])
    bsdf.inputs["Metallic"].default_value = 0.08 if not is_city else 0.02

    bump = nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.14
    bump.inputs["Distance"].default_value = 0.005
    bump.location = (80, -220)
    links.new(n_glaze.outputs["Fac"], bump.inputs["Height"])
    links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def bronze_patina(variant: str = "burner", name: str | None = None, scale: float = 1.0):
    """Ancient cast bronze with oxidized verdigris patina in recesses and burnished metallic ridges."""
    mat_name = name or f"V2_BronzePatina_{variant}"
    mat, nt, bsdf, geom, tc = _new_mat(mat_name)
    nodes, links = nt.nodes, nt.links

    coord = tc.outputs["Object"]

    n_pat = nodes.new("ShaderNodeTexNoise")
    n_pat.inputs["Scale"].default_value = 7.5 * scale
    n_pat.inputs["Detail"].default_value = 9.0
    n_pat.inputs["Roughness"].default_value = 0.65
    n_pat.location = (-940, 160)
    links.new(coord, n_pat.inputs["Vector"])

    # AO drives verdigris accumulation in carved reliefs & recesses
    ao = nodes.new("ShaderNodeAmbientOcclusion")
    ao.samples = 8
    ao.only_local = True
    ao.inputs["Distance"].default_value = 0.16
    ao.location = (-940, 420)

    pat_fac = nodes.new("ShaderNodeMath")
    pat_fac.operation = "MULTIPLY"
    pat_fac.location = (-660, 320)
    inv_ao = nodes.new("ShaderNodeMapRange")
    inv_ao.inputs["From Min"].default_value = 0.25
    inv_ao.inputs["From Max"].default_value = 0.92
    inv_ao.inputs["To Min"].default_value = 1.0
    inv_ao.inputs["To Max"].default_value = 0.12
    inv_ao.location = (-740, 460)
    links.new(ao.outputs["AO"], inv_ao.inputs["Value"])
    links.new(inv_ao.outputs["Result"], pat_fac.inputs[0])
    links.new(n_pat.outputs["Fac"], pat_fac.inputs[1])

    # Dark cast bronze vs oxidized teal-green patina
    mix_col = nodes.new("ShaderNodeMix")
    mix_col.data_type = "RGBA"
    mix_col.inputs["A"].default_value = hex_rgba("#524536")  # aged dark bronze
    mix_col.inputs["B"].default_value = hex_rgba("#385952")  # verdigris oxide
    mix_col.location = (-360, 220)
    links.new(pat_fac.outputs["Value"], mix_col.inputs["Factor"])

    # Burnished warm-silver bronze edges
    col_final, _, _ = _add_cavity_and_edge_wear(
        nt, geom, mix_col.outputs["Result"],
        wear_color=hex_rgba("#8c7758"),
        crevice_color=hex_rgba("#1e2b29"),
        wear_strength=0.45,
        crevice_strength=0.38,
        ao_dist=0.14,
    )
    links.new(col_final, bsdf.inputs["Base Color"])

    # Metallic drops where powdery verdigris sits
    m_map = nodes.new("ShaderNodeMapRange")
    m_map.inputs["From Min"].default_value = 0.0
    m_map.inputs["From Max"].default_value = 0.7
    m_map.inputs["To Min"].default_value = 0.88
    m_map.inputs["To Max"].default_value = 0.22
    m_map.location = (-160, -80)
    links.new(pat_fac.outputs["Value"], m_map.inputs["Value"])
    links.new(m_map.outputs["Result"], bsdf.inputs["Metallic"])

    r_map = nodes.new("ShaderNodeMapRange")
    r_map.inputs["From Min"].default_value = 0.0
    r_map.inputs["From Max"].default_value = 0.7
    r_map.inputs["To Min"].default_value = 0.30
    r_map.inputs["To Max"].default_value = 0.76
    r_map.location = (-160, 80)
    links.new(pat_fac.outputs["Value"], r_map.inputs["Value"])
    links.new(r_map.outputs["Result"], bsdf.inputs["Roughness"])

    bump = nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.22
    bump.inputs["Distance"].default_value = 0.006
    bump.location = (80, -240)
    links.new(n_pat.outputs["Fac"], bump.inputs["Height"])
    links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def aged_timber(variant: str = "dark", name: str | None = None, scale: float = 1.0):
    """Dark weathered Tang structural timber / shutters with deep stretched grain and split fibers."""
    mat_name = name or f"V2_AgedTimber_{variant}"
    mat, nt, bsdf, geom, tc = _new_mat(mat_name)
    nodes, links = nt.nodes, nt.links

    coord = tc.outputs["Object"]
    gmap = nodes.new("ShaderNodeMapping")
    gmap.inputs["Scale"].default_value = (7.5 * scale, 7.5 * scale, 0.9 * scale)
    gmap.location = (-1120, 140)
    links.new(coord, gmap.inputs["Vector"])

    wood = nodes.new("ShaderNodeTexWave")
    wood.wave_type = "RINGS"
    wood.inputs["Scale"].default_value = 2.6
    wood.inputs["Distortion"].default_value = 5.5
    wood.inputs["Detail"].default_value = 8.0
    wood.inputs["Detail Roughness"].default_value = 0.65
    wood.location = (-860, 140)
    links.new(gmap.outputs["Vector"], wood.inputs["Vector"])

    cols = {
        "dark":      ("#1f1b1d", "#332c2f", "#110f12"),
        "weathered": ("#3a3433", "#564f4c", "#1b1818"),
        "shutter":   ("#2c2220", "#473732", "#15100f"),
    }
    c0, c1, c_crev = cols.get(variant, cols["dark"])

    ramp = nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.22
    ramp.color_ramp.elements[0].color = hex_rgba(c0)
    ramp.color_ramp.elements[1].position = 0.80
    ramp.color_ramp.elements[1].color = hex_rgba(c1)
    ramp.location = (-580, 140)
    links.new(wood.outputs["Fac"], ramp.inputs["Fac"])

    col_final, _, _ = _add_cavity_and_edge_wear(
        nt, geom, ramp.outputs["Color"],
        wear_color=hex_rgba("#645c58"),
        crevice_color=hex_rgba(c_crev),
        wear_strength=0.22,
        crevice_strength=0.45,
        ao_dist=0.14,
    )
    links.new(col_final, bsdf.inputs["Base Color"])

    r_map = nodes.new("ShaderNodeMapRange")
    r_map.inputs["To Min"].default_value = 0.64
    r_map.inputs["To Max"].default_value = 0.92
    r_map.location = (-220, -40)
    links.new(wood.outputs["Fac"], r_map.inputs["Value"])
    links.new(r_map.outputs["Result"], bsdf.inputs["Roughness"])
    bsdf.inputs["Metallic"].default_value = 0.0

    bump = nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.34
    bump.inputs["Distance"].default_value = 0.008
    bump.location = (80, -220)
    links.new(wood.outputs["Fac"], bump.inputs["Height"])
    links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def plaster(variant: str = "chalk", name: str | None = None, scale: float = 1.0):
    """Dusty off-white Tang lime-chalk wall plaster with trowel marks, damp staining, and fine cracks."""
    mat_name = name or f"V2_Plaster_{variant}"
    mat, nt, bsdf, geom, tc = _new_mat(mat_name)
    nodes, links = nt.nodes, nt.links

    coord = tc.outputs["Object"]
    n_trowel = nodes.new("ShaderNodeTexNoise")
    n_trowel.inputs["Scale"].default_value = 3.2 * scale
    n_trowel.inputs["Detail"].default_value = 8.0
    n_trowel.inputs["Roughness"].default_value = 0.62
    n_trowel.location = (-900, 140)
    links.new(coord, n_trowel.inputs["Vector"])

    c0 = "#b2b6be" if variant == "chalk" else "#8b909a"
    c1 = "#dadce0" if variant == "chalk" else "#babec6"

    ramp = nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.20
    ramp.color_ramp.elements[0].color = hex_rgba(c0)
    ramp.color_ramp.elements[1].position = 0.82
    ramp.color_ramp.elements[1].color = hex_rgba(c1)
    ramp.location = (-600, 140)
    links.new(n_trowel.outputs["Fac"], ramp.inputs["Fac"])

    col_final, _, _ = _add_cavity_and_edge_wear(
        nt, geom, ramp.outputs["Color"],
        wear_color=hex_rgba("#e4e6ea"),
        crevice_color=hex_rgba("#525864"),
        wear_strength=0.18,
        crevice_strength=0.38,
        ao_dist=0.22,
    )
    links.new(col_final, bsdf.inputs["Base Color"])

    r_map = nodes.new("ShaderNodeMapRange")
    r_map.inputs["To Min"].default_value = 0.78
    r_map.inputs["To Max"].default_value = 0.96
    r_map.location = (-220, -40)
    links.new(n_trowel.outputs["Fac"], r_map.inputs["Value"])
    links.new(r_map.outputs["Result"], bsdf.inputs["Roughness"])
    bsdf.inputs["Metallic"].default_value = 0.0

    bump = nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.22
    bump.inputs["Distance"].default_value = 0.008
    bump.location = (80, -220)
    links.new(n_trowel.outputs["Fac"], bump.inputs["Height"])
    links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


MATERIAL_REGISTRY = {
    "granite": granite,
    "white_marble": white_marble,
    "marble": white_marble,
    "cinnabar_lacquer": cinnabar_lacquer,
    "lacquer": cinnabar_lacquer,
    "qinglv_paint": qinglv_paint,
    "qinglv": qinglv_paint,
    "glazed_tile": glazed_tile,
    "tile": glazed_tile,
    "bronze_patina": bronze_patina,
    "bronze": bronze_patina,
    "aged_timber": aged_timber,
    "timber": aged_timber,
    "plaster": plaster,
}


def get_material(kind: str, variant: str | None = None, **kwargs):
    fn = MATERIAL_REGISTRY.get(kind.lower())
    if fn is None:
        raise KeyError(f"Unknown V2 material '{kind}'. Available: {sorted(MATERIAL_REGISTRY.keys())}")
    if variant is not None:
        kwargs["variant"] = variant
    return fn(**kwargs)
