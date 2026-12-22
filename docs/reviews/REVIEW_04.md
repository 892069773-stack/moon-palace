# 广寒 · 月下宫殿 — Independent AAA Quality Review #04

- **Review Date**: 2026-12-21 22:25 CST
- **Reviewer**: Independent Review Panel (`orchestrator_1`)
- **Targets**:
  - Live WebGL dev server: `http://127.0.0.1:5173` (dedicated Chrome DevTools tab, 1920×743 viewport)
  - New Single-RT Dual-Filter Bloom + `FinalCompositeShader` (`src/fx/post.js`, `src/fx/shaders.js`)
  - Default 2.2MP Dynamic Resolution Policy (without `?shot`) + `?shot` visual captures + `?dpr=2` beauty pass
- **Overall Steam AAA Readiness**: **4.4 / 5.0** | **Verdict: `NEEDS_WORK` (Final Polish & 3-View Perf Gate)** — Round 4 **closed the P0 black-screen regression (`R3-P0-01`)**, **`stairsMid` east-city pale wash (`R3-P1-02`)**, and **`goddessFace` front lighting (`R3-P1-03`)**, while the new Single-RT Dual-Filter Bloom + `FinalCompositeShader` delivered **3–4× `?dpr=2` speedups** (`hero` 46 FPS, `moon` 51 FPS at `dpr=2`!) and silky atmospheric glow. Only **two focused gaps** remain before `AAA_PASS`: (1) bringing `city` (34 FPS), `stairsBase` (40 FPS), and `goddess` (31 FPS) up to `≥ 45 FPS`, and (2) fixing `rockMaterial.js` flat-ground specular "cow-spot" blotches (`R3-P1-01`).

---

## 1. Live Telemetry & Console Health (`window.__stats`)

### A. Default URL (2.2MP Dynamic Resolution Policy, `http://127.0.0.1:5173/`, 1920×743)

| View | R3 FPS | R4 FPS | `resScale` | `pixelRatio` | Calls (≤1500) | Rendered Tris (≤8M) | Status |
|---|---:|---:|---:|---:|---:|---:|---|
| `hero` | 62 | **71** | 0.65 | 0.807 | 245 | 3,115,899 | **PASS** (`?shot` `resScale=1`: **63 FPS**) |
| `overview` | 47 | **54** | 0.75 | 0.931 | 245 | 3,115,899 | **PASS** |
| `city` | 38 | **34** | 0.75 | 0.931 | 241 | 3,112,775 | **FAIL** (`< 45 FPS`; `?shot`: 38 FPS) |
| `street` | 47 | **45** | 0.65 | 0.807 | 227 | 3,037,595 | **PASS** (`?shot` `resScale=1`: **60 FPS**!) |
| `stairsBase` | 41 | **40** | 0.65 | 0.807 | 216 | 3,012,119 | **FAIL** (`< 45 FPS`; `?shot`: 36 FPS) |
| `stairsMid` | 57 | **60** | 0.65 | 0.807 | 150 | 2,288,274 | **PASS** |
| `plaza` | 57 | **68** | 0.75 | 0.931 | 225 | 2,038,297 | **PASS** |
| `palace` | 77 | **58** | 0.85 | 1.056 | 91 | 908,059 | **PASS** (`?shot` `resScale=1`: **72 FPS**!) |
| `goddess` | 42 | **31** | 0.80 | 0.993 | 295 | 3,768,102 | **FAIL** (`< 45 FPS`; `?shot`: 38 FPS) |
| `goddessFace` | 61 | **48** | 0.70 | 0.869 | 85 | 849,677 | **PASS** (`?shot`: 42 FPS) |
| `moon` | 84 | **83** | 0.75 | 0.931 | 194 | 1,981,093 | **PASS** (`?shot` `resScale=1`: **70 FPS**!) |

### B. Beauty Mode (`?shot&dpr=2`, Full Retina 2×)

| View | R2 `?dpr=2` FPS | R4 `?dpr=2` FPS | Calls / Tris |
|---|---:|---:|---|
| `hero` | 15 | **46** | 245 calls / 3,136,251 tris |
| `plaza` | 17 | **44** | 225 calls / 2,058,649 tris |
| `palace` | 12 | **40** | 91 calls / 928,411 tris |
| `moon` | 12 | **51** | 194 calls / 2,001,445 tris |
| `city` | — | **24** | 241 calls / 3,133,127 tris |
| `goddess` | — | **25** | 295 calls / 3,788,454 tris |

### C. Console & Asset Status
- **Console**: **0 WebGL errors**, **0 shader errors**, **0 module warnings** (11/11 modules boot cleanly).
- **Tripo GLBs (`public/models/`)**: Still empty (`0` `.glb` files).

---

## 2. Round 3 Closure Tracker

| ID | Priority | Target | R3 → R4 Status | Verification Evidence |
|---|---|---|---|---|
| `R3-P0-01` | P0 | `env` | **CLOSED** | Single-RT Dual-Filter Bloom + `FinalCompositeShader` compiles with **0 WebGL errors** and renders cleanly across all views. |
| `R3-P0-02` | P0 | `env`, `city`, `plaza` | **PARTIAL** | 8/11 views pass at **45–83 FPS** (and `?dpr=2` hit 40–51 FPS on `hero/plaza/palace/moon`), but `city` (**34**), `stairsBase` (**40**), and `goddess` (**31**) dip below `45 FPS`. |
| `R3-P1-01` | P1 | `env` | **OPEN** | `rockMaterial.js` untouched since `21:56`; valley floor left of city in `?view=hero` still shows bright white specular "cow-spot" puddles. |
| `R3-P1-02` | P1 | `city`, `env` | **CLOSED** | `?view=stairsMid` now renders the entire `晦城` uniformly dark & misty with crisp amber embers (zero east-side grey wash). |
| `R3-P1-03` | P1 | `story` | **CLOSED** | `?view=goddessFace` now renders the Moon Goddess luminous, ice-pure, and crisp against the open main hall & Moon God. |
| `R3-P2-01` | P2 | `env`, `city`, `story`, `blender` | **PARTIAL** | `stairsBase` corner awning patch & `city` far-right scaffold artifact remain; `public/models/` still awaits Tripo GLBs. |

---

## 3. Workstream Scorecard (Round 4)

| Workstream | R3 → R4 | Summary |
|---|---:|---|
| **Environment & Post-FX (`env` / `plaza` post)** | 3.8 → **4.4** | Dual-Filter Bloom + `FinalCompositeShader` looks silky and slashes `?dpr=2` cost 3–4×. Only `rockMaterial.js` flat-ground specular puddles (`R3-P1-01`) remain. |
| **Lower City & Bearers (`city`)** | 4.4 → **4.6** | `stairsMid` dark misty city + warm amber procession + `street` volumetric moonbeam (`60 FPS`!) look fantastic. Needs light/overdraw trim so `?view=city` clears 45 FPS. |
| **Great Stair & Petrified (`stairs`)** | 4.3 → **4.5** | Iconic `登月阶` scale, 牌坊, clock, guardian lions, and 490+ climbers read crisply across `stairsBase` & `stairsMid`. |
| **Moon Plaza (`plaza`)** | 4.1 → **4.6** | `plaza` (`68 FPS`!), `月池` reflection, cold lantern rows, `月桂` tree, and Dual-Filter Bloom look genuinely AAA. Tighten `Reflector` range so `goddess` skips unnecessary planar pass. |
| **Palace Complex (`palace`)** | 4.1 → **4.6** | `palace` (`58–72 FPS`) shows crisp Tang/Nara eaves, polychrome `斗拱`, `廣寒宮` plaque, and carved `御路` dragon relief. |
| **Deities, Gameplay & HUD (`story`)** | 4.0 → **4.4** | Both `goddess` (over-the-shoulder vista) and `goddessFace` (luminous front portrait + Moon God `玉璧`) read cleanly; awaiting Tripo GLBs in `public/models/`. |
| **Blender / Tripo Pipeline (`blender`)** | 3.2 → **4.4** | `renders/hero.png`, `renders/stairsMid.png`, `renders/plazaTele.png` are clean & poster-grade; `prep_tripo.py` awaits raw GLBs. |
| **Performance & Integration** | 3.2 → **4.0** | 8/11 views pass `45–83 FPS` and `?dpr=2` hits `40–51 FPS`; `city` (34), `stairsBase` (40), and `goddess` (31) need final push. |

---

## 4. Remaining Actionable Findings for `AAA_PASS`

### P0 — Blocker

#### `[R4-P0-01]` Bring `city` (34 FPS), `stairsBase` (40 FPS), and `goddess` (31 FPS) Above ≥ 45 FPS
- **Target**: `plaza` (`src/zones/plaza/pool.js`), `city` (`src/zones/city/canopies.js`, `src/zones/city/buildings.js`), `env` (`src/zones/terrain/valleyMist.js`)
- **Evidence**:
  - `goddess` (`31 FPS`, `295 calls`, `3.77M tris`) stands at `z = -648.5` (`223m` from pool center `-425`) looking south, triggering `plaza-pool`'s planar `Reflector` pass (`distSq > 480*480` check passes!) while simultaneously rendering the entire stair + `city` + `bearers` (`3.77M tris`)!
  - `city` (`34 FPS`, `241 calls`, `3.11M tris`) & `stairsBase` (`40 FPS`, `216 calls`, `3.01M tris`) pay heavy fragment overdraw from 6 real `PointLight`s across `city` + 2 giant `2400×1800` `valleyMist` sheets (4-octave FBM each) + dense far-city building triangles.
- **Recommended Fixes**:
  1. `plaza/pool.js`: Tighten `Reflector` active distance from `480m` down to `210m` (covers `?view=plaza` at `z=-310`, `dist=115m` cleanly while disabling the redundant planar reflection pass in `?view=goddess` at `223m` where the pool is small in the mid-ground!).
  2. `env` (`valleyMist.js`): Use 1 clean mist sheet (or 3-octave FBM instead of 4) to halve valley-mist fragment cost in `city` and `stairsBase`.
  3. `city`: Trim far-block `PointLight` influence distance slightly (`40m → 28m`) or reduce `city` triangle density on secondary alley trim/roofs so `city` clears 45+ FPS smoothly.
- **Pass Condition**: All 11 views (`hero`, `overview`, `city`, `street`, `stairsBase`, `stairsMid`, `plaza`, `palace`, `goddess`, `goddessFace`, `moon`) report **`fps >= 45`** at default URL (`2.2MP` dynamic policy).

---

### P1 — High Priority

#### `[R4-P1-01]` Eliminate Terrain Flat-Ground Specular "Cow-Spot" Blotches (`rockMaterial.js`)
- **Target**: `env` (`src/zones/terrain/rockMaterial.js:137-158`)
- **Evidence**: Unchanged since `21:56` (carries `R3-P1-01`). In `?view=hero` (valley floor left of city), bright silver-white blotchy specular patches cover the flat valley terrain because `roughnessFactor` drops to `0.24–0.28` on `wetVein`/`edgeSharp` flat-plane pixels.
- **Pass Condition**: Restrict low roughness (`< 0.55`) to steep cliff faces (`abs(wn.y) < 0.55`), keep flat valley/plateau surfaces matte (`roughness >= 0.72`), and attenuate `dFdx/dFdy` bump with camera distance so `?view=hero` valley floor reads dark, cohesive, and blotch-free.

---

### P2 — Medium / Polish

#### `[R4-P2-01]` Clean Up Minor Corner Artifacts (`stairsBase` Awning, `city` Far-Right Cliff Rib) & Tripo GLBs
- **Target**: `city` / `env` / `story` / `blender`
- **Evidence**:
  - `?view=stairsBase`: Bottom-left watchtower roof/awning corner still catches a flat pale-grey patch.
  - `?view=city`: Far-right background behind the frozen waterfall shows a faint vertical scaffold/rib lattice (`x > 180`).
  - `public/models/`: `0` Tripo GLBs landed yet (`moon_goddess.glb`, `moon_god.glb`, `bearer.glb`, `petrified_1.glb`, `petrified_2.glb`).
- **Pass Condition**: Darken/seat the `stairsBase` corner awning and clean up the far-right `city`/cliff silhouette; process any Tripo GLBs via `prep_tripo.py` if supplied before freeze.

---

## 5. Next Review Cycle Focus
Round 5 (`REVIEW_05.md`) will verify `R4-P0-01` (all 11 views `>= 45 FPS`), `R4-P1-01` (blotch-free valley terrain in `?view=hero`), and `R4-P2-01`, targeting **`AAA_PASS`**.
