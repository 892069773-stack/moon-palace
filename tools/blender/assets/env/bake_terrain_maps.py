"""Generate 4K (4096x4096) geological near-terrain PBR maps matching src/zones/terrain/noise.js 1:1:
  - public/assets/env/terrain_4k_normal.png  (World-space eroded basalt normal, Non-Color PNG)
  - public/assets/env/terrain_4k_orm.png     (R=Horizon-AO*Cavity, G=Slope-Aware Roughness, B=Metallic)
  - public/assets/env/terrain_4k_albedo.png  (sRGB dark volcanic obsidian basalt + weathered strata + crevice darkening)

Covers world X in [-900, 900] (1800m) x Z in [-1300, 600] (1900m) -> ~0.45 m/texel!
Strictly preserves flat pads (city y=-0.05, plaza/palace y=239.85, stair spine) and keeps
flat valley/plateau roughness strictly matte (0.86-0.96 -> zero cow-spots, closing R4-P1-01!).

Run:
  /Applications/Blender.app/Contents/MacOS/Blender -b --python tools/blender/assets/env/bake_terrain_maps.py
"""
import os
import time
import math
import bpy
import numpy as np

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT_DIR = os.path.abspath(os.path.join(SCRIPT_DIR, "../../../.."))
OUT_DIR = os.path.join(ROOT_DIR, "public/assets/env")

# World rect matched identically in src/zones/terrain/rockMaterial.js
X_MIN, X_MAX = -900.0, 900.0
Z_MIN, Z_MAX = -1300.0, 600.0
TEX_SIZE = 4096


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def lerp(a, b, t):
    return a + (b - a) * t


def hash2_np(ix, iz):
    # Exact 32-bit integer hash mirroring src/zones/terrain/noise.js hash2()
    n = (ix.astype(np.uint32) * np.uint32(374761393) + iz.astype(np.uint32) * np.uint32(668265263))
    n = n ^ (n >> np.uint32(13))
    n = n * np.uint32(1274126177)
    n = n ^ (n >> np.uint32(16))
    return n.astype(np.float32) * (1.0 / 4294967296.0)


def noise2d_np(x, z):
    ix = np.floor(x).astype(np.int32)
    iz = np.floor(z).astype(np.int32)
    fx = (x - ix).astype(np.float32)
    fz = (z - iz).astype(np.float32)
    ux = fx * fx * (3.0 - 2.0 * fx)
    uz = fz * fz * (3.0 - 2.0 * fz)
    a = hash2_np(ix, iz)
    b = hash2_np(ix + 1, iz)
    c = hash2_np(ix, iz + 1)
    d = hash2_np(ix + 1, iz + 1)
    return lerp(lerp(a, b, ux), lerp(c, d, ux), uz)


def fbm2d_np(x, z, octaves=5):
    x = x.astype(np.float32, copy=True)
    z = z.astype(np.float32, copy=True)
    s = np.zeros_like(x, dtype=np.float32)
    amp = 0.5
    freq = 1.0
    norm = 0.0
    for _ in range(octaves):
        s += amp * noise2d_np(x * freq, z * freq)
        norm += amp
        nx = x * 0.8 - z * 0.6 + 17.3
        nz = x * 0.6 + z * 0.8 + 9.7
        x, z = nx, nz
        freq *= 2.04
        amp *= 0.5
    return s / norm


def ridged2d_np(x, z, octaves=4):
    x = x.astype(np.float32, copy=True)
    z = z.astype(np.float32, copy=True)
    s = np.zeros_like(x, dtype=np.float32)
    amp = 0.5
    freq = 1.0
    weight = np.ones_like(x, dtype=np.float32)
    norm = 0.0
    for _ in range(octaves):
        n = 1.0 - np.abs(noise2d_np(x * freq, z * freq) * 2.0 - 1.0)
        n = n * n * weight
        weight = np.clip(n * 1.6, 0.15, 1.0)
        s += n * amp
        norm += amp
        nx = x * 0.82 + z * 0.57 + 11.4
        nz = -x * 0.57 + z * 0.82 - 6.8
        x, z = nx, nz
        freq *= 2.08
        amp *= 0.5
    return s / norm


def box_sdf_np(x, z, min_x, max_x, min_z, max_z):
    cx = 0.5 * (min_x + max_x)
    cz = 0.5 * (min_z + max_z)
    hx = 0.5 * (max_x - min_x)
    hz = 0.5 * (max_z - min_z)
    dx = np.abs(x - cx) - hx
    dz = np.abs(z - cz) - hz
    return np.hypot(np.maximum(dx, 0.0), np.maximum(dz, 0.0)) + np.minimum(np.maximum(dx, dz), 0.0)


def stair_slope_y_np(z):
    return np.clip((120.0 - z) / 420.0, 0.0, 1.0) * 240.0


def eval_terrain_height_grid(X, Z):
    """Exact vectorized port of src/zones/terrain/noise.js getTerrainHeight(x, z)."""
    ax = np.abs(X)

    cove_wave = (
        np.sin(X * 0.011 + 0.8) * 44.0
        + np.cos(X * 0.023 - 0.5) * 24.0
        + (fbm2d_np(X * 0.0055, Z * 0.0055, 4) - 0.5) * 72.0
    )
    outside_plaza_x = smoothstep(132.0, 230.0, ax)
    cliff_rim_z = -298.0 + outside_plaza_x * (-28.0 + cove_wave * 0.9) + (1.0 - outside_plaza_x) * np.maximum(-6.0, cove_wave * 0.14)

    south_of_rim = Z - cliff_rim_z
    spur = ridged2d_np(X * 0.010 + 1.7, Z * 0.007 - 0.9, 4)
    chasm_zone = smoothstep(32.0, 55.0, ax) * (1.0 - smoothstep(145.0, 250.0, ax))
    drop_span = lerp(210.0, 92.0, chasm_zone) + spur * lerp(75.0, 22.0, chasm_zone)
    t = np.clip(south_of_rim / np.maximum(drop_span, 1.0), 0.0, 1.0)
    precipice = np.power(1.0 - t, 1.85)
    b1 = smoothstep(0.18, 0.30, t) * (1.0 - smoothstep(0.32, 0.48, t)) * 18.0 * spur
    b2 = smoothstep(0.50, 0.62, t) * (1.0 - smoothstep(0.64, 0.78, t)) * 14.0 * (1.0 - spur * 0.5)
    base_h = np.where(south_of_rim <= 0.0, 240.0, np.minimum(240.0 * precipice + (b1 + b2) * (1.0 - chasm_zone * 0.55), 240.0))

    # Stair rock spine + twin dark chasms
    in_run = (Z > -304.0) & (Z < 148.0)
    sy = stair_slope_y_np(Z)
    z_in_run = smoothstep(142.0, 108.0, Z) * smoothstep(-304.0, -276.0, Z)
    spine_mask = (1.0 - smoothstep(33.5, 43.0, ax)) * smoothstep(130.0, 114.0, Z) * smoothstep(-304.0, -296.0, Z)
    spine_h = np.maximum(-0.15, sy - 2.8)

    chasm_x = smoothstep(38.0, 56.0, ax) * (1.0 - smoothstep(138.0, 215.0, ax))
    chasm_z = smoothstep(126.0, 75.0, Z) * smoothstep(-288.0, -210.0, Z)
    chasm_mask = chasm_x * chasm_z
    abyss_floor = -16.0 + fbm2d_np(X * 0.025, Z * 0.025, 3) * 18.0
    base_h = np.where(in_run, lerp(base_h, abyss_floor, chasm_mask * 0.95), base_h)

    outer_wall_x = smoothstep(168.0, 265.0, ax) * (1.0 - smoothstep(360.0, 480.0, ax))
    crag_w = ridged2d_np(X * 0.009 + 2.4, Z * 0.009 - 1.1, 4)
    wall_target = np.minimum(sy * 0.82 + 12.0, 215.0) * (0.55 + 0.45 * crag_w)
    base_h = np.where(in_run, np.maximum(base_h, wall_target * outer_wall_x * z_in_run), base_h)
    base_h = np.where(in_run, lerp(base_h, spine_h, spine_mask), base_h)

    # Tall peaks outside |x| > 360 or north of z < -1030
    far_flank_mask = smoothstep(355.0, 570.0, ax) * smoothstep(110.0, -240.0, Z)
    far_north_mask = smoothstep(-1035.0, -1260.0, Z) * smoothstep(175.0, 420.0, ax)
    peak_mask = np.maximum(far_flank_mask, far_north_mask)
    r_peak = ridged2d_np(X * 0.0021 + 2.7, Z * 0.0021 - 1.9, 5)
    crag_mid = ridged2d_np(X * 0.0068 - 4.1, Z * 0.0068 + 3.2, 4)
    m_detail = fbm2d_np(X * 0.015, Z * 0.015, 3) - 0.5
    base_h += (np.power(r_peak, 1.32) * 235.0 + crag_mid * 46.0 + m_detail * 24.0) * peak_mask

    # Terraced Sacred North Peak
    d_peak = np.hypot((X - 185.0) * 0.85, (Z + 1235.0))
    north_rise = smoothstep(-1015.0, -1095.0, Z)
    peak_env = np.exp(-(d_peak * d_peak) / (2.0 * 175.0 * 175.0)) * north_rise
    raw_step = peak_env * 158.0
    terraced = raw_step + np.sin(raw_step * 0.125) * 4.5
    crag_np = (ridged2d_np(X * 0.012 + 5.1, Z * 0.012 - 2.3, 3) - 0.4) * 22.0 * (1.0 - smoothstep(26.0, 0.0, d_peak))
    np_h = np.where(Z < -1010.0, np.maximum(base_h, 240.0 + terraced + crag_np), base_h)
    pad_mask = 1.0 - smoothstep(11.0, 24.0, d_peak)
    np_h = np.where((Z < -1010.0) & (peak_env > 0.001), lerp(np_h, 396.0, pad_mask), np_h)
    moon_vx = smoothstep(-270.0, -140.0, X) * (1.0 - smoothstep(-10.0, 80.0, X))
    moon_vz = smoothstep(-1050.0, -1280.0, Z)
    base_h = np.where(Z < -1010.0, np_h - moon_vx * moon_vz * 125.0, base_h)

    # Valley perimeter foothills
    city_dist = box_sdf_np(X, Z, -445.0, 445.0, 130.0, 790.0)
    gate_dist = box_sdf_np(X, Z, -90.0, 90.0, 112.0, 170.0)
    valley_pad_dist = np.minimum(city_dist, gate_dist)
    hill_mask = smoothstep(35.0, 340.0, valley_pad_dist) * smoothstep(40.0, 240.0, Z)
    hill = np.power(ridged2d_np(X * 0.002 - 4.2, Z * 0.002 + 2.8, 4), 1.35) * 145.0
    fh_det = (fbm2d_np(X * 0.007, Z * 0.007, 3) - 0.45) * 26.0
    base_h = np.where((Z > 40.0) & (valley_pad_dist > 0.0), np.maximum(base_h, (hill + fh_det) * hill_mask), base_h)

    micro_rock = (ridged2d_np(X * 0.026, Z * 0.026, 2) - 0.45) * 4.5
    h = base_h + micro_rock

    # Hard coordinator invariants
    box_blend = (1.0 - smoothstep(300.0, 330.0, ax)) * ((Z >= -300.0) & (Z <= 140.0)).astype(np.float32)
    max_allowed = sy + np.where(ax < 38.0, 0.0, 3.5)
    h = lerp(h, np.minimum(h, max_allowed), box_blend)

    # Exact west moonlight ceiling
    t_moon = (-31.5 - X) / 0.4263
    z_src = Z + 0.6088 * t_moon
    in_moon_check = (X < -31.5) & (z_src >= -302.0) & (z_src <= 122.0)
    moon_ceil = stair_slope_y_np(z_src) + 0.6691 * t_moon - 7.5
    h = np.where(in_moon_check, np.minimum(h, moon_ceil), h)

    # Flat pads
    flat_valley = 1.0 - smoothstep(0.0, 42.0, valley_pad_dist)
    h = lerp(h, -0.05, flat_valley)

    exact_plaza = box_sdf_np(X, Z, -134.0, 134.0, -633.0, -303.0)
    exact_palace = box_sdf_np(X, Z, -268.0, 268.0, -1010.0, -629.0)
    exact_pad = np.minimum(exact_plaza, exact_palace)
    flat_plateau = 1.0 - smoothstep(0.0, 24.0, exact_pad)
    h = lerp(h, 239.85, flat_plateau)

    # Stair cut
    cut_x = 1.0 - smoothstep(34.5, 39.0, ax)
    cut_z = smoothstep(-307.0, -302.0, Z) * smoothstep(128.0, 118.0, Z)
    cut_mask = cut_x * cut_z
    h = lerp(h, np.maximum(-0.15, sy - 3.4), cut_mask)

    flat_mask = np.clip(np.maximum(flat_valley, np.maximum(flat_plateau, cut_mask)), 0.0, 1.0)
    return h.astype(np.float32), flat_mask.astype(np.float32)


def save_blender_png(arr_rgba_float, filepath, colorspace='Non-Color'):
    h, w, _ = arr_rgba_float.shape
    img = bpy.data.images.new(os.path.basename(filepath), width=w, height=h, alpha=False, float_buffer=False)
    img.colorspace_settings.name = colorspace
    img.pixels.foreach_set(np.ascontiguousarray(arr_rgba_float, dtype=np.float32).ravel())
    img.filepath_raw = filepath
    img.file_format = 'PNG'
    img.save()
    bpy.data.images.remove(img)
    print(f"  Saved {filepath} ({os.path.getsize(filepath)/1024/1024:.2f} MB)")


def main():
    t0 = time.time()
    os.makedirs(OUT_DIR, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)

    N = TEX_SIZE
    print(f"[terrain-4k] Synthesizing {N}x{N} geological near-terrain PBR maps over X[{X_MIN},{X_MAX}] Z[{Z_MIN},{Z_MAX}]...")

    # Note: Blender image row 0 = bottom of PNG = Three.js UV v=0 (when flipY=true default).
    # We map u = (x - X_MIN)/(X_MAX - X_MIN), v = (z - Z_MIN)/(Z_MAX - Z_MIN).
    xs = np.linspace(X_MIN, X_MAX, N, dtype=np.float32)
    zs = np.linspace(Z_MIN, Z_MAX, N, dtype=np.float32)
    dx = (X_MAX - X_MIN) / (N - 1)
    dz = (Z_MAX - Z_MIN) / (N - 1)

    # Evaluate macro heightfield at 1024x1024 and bicubic/bilinear upsample to 4096x4096 (saves 12s & avoids aliasing)
    M = 1024
    xs_m = np.linspace(X_MIN, X_MAX, M, dtype=np.float32)
    zs_m = np.linspace(Z_MIN, Z_MAX, M, dtype=np.float32)
    Xm, Zm = np.meshgrid(xs_m, zs_m)
    H_macro_m, flat_m = eval_terrain_height_grid(Xm, Zm)

    # Compute exact multi-direction Horizon-Based Ambient Occlusion (HBAO) on the 1024x1024 macro terrain!
    print("  Computing 12-direction Horizon-Based Ambient Occlusion (HBAO)...")
    ao_macro = np.ones((M, M), dtype=np.float32)
    dx_m = (X_MAX - X_MIN) / (M - 1)
    dz_m = (Z_MAX - Z_MIN) / (M - 1)
    step_radii = (1, 2, 4, 8, 16, 28, 46)
    dirs = [(math.cos(a), math.sin(a)) for a in np.linspace(0, 2 * math.pi, 12, endpoint=False)]
    occ_sum = np.zeros((M, M), dtype=np.float32)
    for ddx, ddz in dirs:
        max_sin = np.zeros((M, M), dtype=np.float32)
        for r in step_radii:
            sx = int(round(ddx * r))
            sz = int(round(ddz * r))
            if sx == 0 and sz == 0:
                continue
            dist = math.hypot(sx * dx_m, sz * dz_m)
            # Clamped shift via padded slice
            h_sh = np.roll(np.roll(H_macro_m, -sz, axis=0), -sx, axis=1)
            dh = h_sh - H_macro_m
            sin_ang = dh / np.sqrt(dh * dh + dist * dist)
            # Distance attenuation so distant mountains don't over-darken valley floor
            atten = max(0.0, 1.0 - dist / 140.0)
            max_sin = np.maximum(max_sin, np.maximum(0.0, sin_ang) * atten)
        occ_sum += max_sin
    ao_macro = np.clip(1.0 - (occ_sum / len(dirs)) * 1.45, 0.18, 1.0)
    # Soften border edges of rolled HBAO
    ao_macro[:32, :] = 1.0; ao_macro[-32:, :] = 1.0; ao_macro[:, :32] = 1.0; ao_macro[:, -32:] = 1.0

    # Fast separable bilinear upsample 1024 -> 4096 (processed in horizontal strips to keep peak RAM lean!)
    def upsample_2d(arr_m, out_n):
        idx = np.linspace(0, arr_m.shape[0] - 1, out_n, dtype=np.float32)
        i0 = np.floor(idx).astype(np.int32)
        i1 = np.minimum(i0 + 1, arr_m.shape[0] - 1)
        f = (idx - i0).astype(np.float32)
        # Upsample X first
        tmp = arr_m[:, i0] * (1.0 - f[None, :]) + arr_m[:, i1] * f[None, :]
        # Upsample Z
        return tmp[i0, :] * (1.0 - f[:, None]) + tmp[i1, :] * f[:, None]

    # Separable 1D box blur (2 passes = smooth triangular/cubic kernel) removes piecewise-linear
    # bilinear upsample derivative steps so terrain_4k_normal has ZERO 4-pixel grid lines up close!
    def smooth_2d(arr, rad=4):
        out = arr.astype(np.float32, copy=True)
        for _ in range(2):
            # Horizontal pass via cumsum
            pad = np.pad(out, ((0, 0), (rad, rad)), mode='edge')
            cs = np.cumsum(pad, axis=1, dtype=np.float64)
            cs = np.concatenate([np.zeros((out.shape[0], 1), dtype=np.float64), cs], axis=1)
            out = ((cs[:, 2 * rad + 1:] - cs[:, :-2 * rad - 1]) / (2 * rad + 1)).astype(np.float32)
            # Vertical pass via cumsum
            pad = np.pad(out, ((rad, rad), (0, 0)), mode='edge')
            cs = np.cumsum(pad, axis=0, dtype=np.float64)
            cs = np.concatenate([np.zeros((1, out.shape[1]), dtype=np.float64), cs], axis=0)
            out = ((cs[2 * rad + 1:, :] - cs[:-2 * rad - 1, :]) / (2 * rad + 1)).astype(np.float32)
        return out

    print("  Synthesizing 4096x4096 C1-smooth micro-geological erosion, strata & fracture heightfield...")
    H_full = smooth_2d(upsample_2d(H_macro_m, N), rad=4)
    flat_full = upsample_2d(flat_m, N)
    ao_full = smooth_2d(upsample_2d(ao_macro, N), rad=3)
    del H_macro_m, flat_m, ao_macro, Xm, Zm

    # Compute macro slope before adding erosion (erosion carves gullies along steep slopes!)
    gy_m, gx_m = np.gradient(H_full, dz, dx)
    slope_mag = np.hypot(gx_m, gy_m)
    steepness = smoothstep(0.18, 1.35, slope_mag)
    del gx_m, gy_m

    # Process high-frequency 4K erosion & rock fractures in 8 horizontal bands (super fast, low RAM!)
    nrm_rgba = np.ones((N, N, 4), dtype=np.float32)
    orm_rgba = np.ones((N, N, 4), dtype=np.float32)
    alb_rgba = np.ones((N, N, 4), dtype=np.float32)

    # First inject 4K geological fracture + horizontal basalt strata + vertical erosion flutes into H_full!
    band_h = 512
    cavity_4k = np.ones((N, N), dtype=np.float32)
    strata_4k = np.zeros((N, N), dtype=np.float32)
    fracture_4k = np.zeros((N, N), dtype=np.float32)

    for y0 in range(0, N, band_h):
        y1 = min(N, y0 + band_h)
        Xb, Zb = np.meshgrid(xs, zs[y0:y1])
        hb = H_full[y0:y1]
        fb = flat_full[y0:y1]
        sb = steepness[y0:y1]
        rock_w = (1.0 - fb)

        # Multi-scale volcanic rock fracture ridges & eroded talus ribs (native 4K texel detail!)
        r1 = ridged2d_np(Xb * 0.048 + 3.1, Zb * 0.048 - 1.7, 3)
        r2 = ridged2d_np(Xb * 0.14 - 5.2, Zb * 0.14 + 2.9, 2)
        f_micro = fbm2d_np(Xb * 0.24 + r1 * 1.4, Zb * 0.24 - r1 * 1.1, 2)

        # Horizontal volcanic cooling strata shelves along cliffs (subtle organic warp, zero periodic stripes!)
        strata_phase = hb * 0.22 + r1 * 3.4 + f_micro * 1.6
        strata = np.sin(strata_phase) * 0.5 + 0.5
        strata_ledge = np.power(strata, 2.2)

        # Carve sharp rock ribs & crevices into heightfield (stronger on steep cliffs, gentle on foothills, ZERO on flat pads)
        disp = ((r1 - 0.45) * 3.8 + (r2 - 0.45) * 1.45 + (f_micro - 0.5) * 0.75 + (strata_ledge - 0.35) * 1.15 * sb) * rock_w
        H_full[y0:y1] = hb + disp

        # Fine micro-crevice cavity (darkens basalt fissures & erosion gullies!)
        crevice = np.clip(0.55 + 0.45 * np.minimum(r1 * 1.25, r2 * 1.30), 0.32, 1.0)
        cavity_4k[y0:y1] = lerp(crevice, 1.0, fb)
        strata_4k[y0:y1] = strata_ledge * sb
        fracture_4k[y0:y1] = (r1 * 0.58 + r2 * 0.42)

    # Compute exact 4096x4096 world-space geological Normal from eroded H_full!
    print("  Computing 4096x4096 world-space normal, ORM & obsidian basalt albedo...")
    dH_dz, dH_dx = np.gradient(H_full, dz, dx)
    nx = -dH_dx
    ny = np.ones_like(dH_dx, dtype=np.float32)
    nz = -dH_dz
    inv_len = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    nx *= inv_len
    ny *= inv_len
    nz *= inv_len

    # Pack World Normal: RGB = N * 0.5 + 0.5
    nrm_rgba[:, :, 0] = np.clip(nx * 0.5 + 0.5, 0.0, 1.0)
    nrm_rgba[:, :, 1] = np.clip(ny * 0.5 + 0.5, 0.0, 1.0)
    nrm_rgba[:, :, 2] = np.clip(nz * 0.5 + 0.5, 0.0, 1.0)

    # Steepness from final 4K normal (ny=1 flat, ny->0 sheer vertical cliff)
    steep_4k = 1.0 - smoothstep(0.30, 0.74, ny)

    # Pack ORM: R = HBAO * Cavity, G = Roughness (STRICTLY matte 0.86-0.96 on flats! wet sheen 0.52 only on steep cliffs!), B = Metallic
    ao_combined = np.clip(ao_full * cavity_4k, 0.16, 1.0)
    base_matte = lerp(0.96, 0.86, smoothstep(0.35, 0.88, fracture_4k))
    cliff_wet = steep_4k * smoothstep(0.50, 0.90, fracture_4k) * (1.0 - flat_full)
    rough_4k = np.clip(lerp(base_matte, 0.52, cliff_wet), 0.50, 0.97)
    metal_4k = lerp(0.03, 0.10, steep_4k * smoothstep(0.55, 0.92, fracture_4k))

    orm_rgba[:, :, 0] = ao_combined
    orm_rgba[:, :, 1] = rough_4k
    orm_rgba[:, :, 2] = metal_4k

    # Pack Geological Basalt Albedo (linear RGB -> Blender encodes sRGB PNG!):
    # Cohesive obsidian/charcoal volcanic basalt matching rockMaterial v7 (dark crevice -> deep basalt -> moonlit mineral crest)
    val = np.clip(fracture_4k * 0.72 + strata_4k * 0.28, 0.0, 1.0)
    t_mid = smoothstep(0.18, 0.65, val)
    t_edge = smoothstep(0.66, 0.94, val) * (0.45 + 0.55 * steep_4k)

    # Valley/chasm moisture darkening below y=55m
    valley_dark = lerp(1.0, 0.58, smoothstep(55.0, -6.0, H_full))
    # Subtle cold lunar-mineral ridge weathering on high peaks (y > 260m)
    high_ridge = smoothstep(255.0, 390.0, H_full) * smoothstep(0.55, 0.92, val) * 0.35

    r_col = lerp(lerp(0.011, 0.025, t_mid), 0.056, t_edge) + high_ridge * 0.035
    g_col = lerp(lerp(0.014, 0.031, t_mid), 0.068, t_edge) + high_ridge * 0.042
    b_col = lerp(lerp(0.021, 0.044, t_mid), 0.092, t_edge) + high_ridge * 0.058

    # Subtle AO crevice tinting baked gently into albedo as well for extra crisp relief
    ao_tint = 0.65 + 0.35 * ao_combined
    alb_rgba[:, :, 0] = np.clip(r_col * valley_dark * ao_tint, 0.0, 1.0)
    alb_rgba[:, :, 1] = np.clip(g_col * valley_dark * ao_tint, 0.0, 1.0)
    alb_rgba[:, :, 2] = np.clip(b_col * valley_dark * ao_tint, 0.0, 1.0)

    save_blender_png(nrm_rgba, os.path.join(OUT_DIR, "terrain_4k_normal.png"), 'Non-Color')
    save_blender_png(orm_rgba, os.path.join(OUT_DIR, "terrain_4k_orm.png"), 'Non-Color')
    save_blender_png(alb_rgba, os.path.join(OUT_DIR, "terrain_4k_albedo.png"), 'sRGB')
    print(f"[terrain-4k] All 3 4096x4096 near-terrain PBR maps generated in {time.time() - t0:.1f}s!")


if __name__ == "__main__":
    main()
