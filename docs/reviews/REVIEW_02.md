# 广寒 · 月下宫殿 — Independent AAA Quality Review #02

- **Review Date**: 2026-12-21 21:50 CST
- **Reviewer**: Independent Review Panel (`orchestrator_1`)
- **Targets**:
  - Live WebGL dev server: `http://127.0.0.1:5173` (dedicated Chrome DevTools tab, 1920×743 viewport)
  - Baseline: default `dpr=1.5`, static shadow maps (`autoUpdate = false` + `requestShadowUpdate`), updated `VIEWS.hero` & `VIEWS.goddess` (`over-the-shoulder`) + `VIEWS.goddessFace`
  - Beauty capture check: `?dpr=2` measured separately
  - Offline Cycles renders: `renders/hero.png`, `renders/stairsMid.png`
- **Overall Steam AAA Readiness**: **3.8 / 5.0** — Massive leap across every visual and gameplay workstream (`R1-P0-02` street moonbeam, `R1-P1-04` city/bearers, `R1-P2-01` 牌坊/clock, `R1-P2-02` pilgrim spawn, `R1-P2-03` boot warnings all **CLOSED**; FPS more than **doubled** from 10–15 → **23–32 FPS**; Cycles `renders/` now populated). **Verdict: `NEEDS_WORK`** — held short of `AAA_PASS` by remaining post-FX fill-rate bottleneck (`23–32 FPS` vs `≥45 FPS` at `dpr=1.5`), Cycles poster material color issues (`renders/stairsMid.png` white canopies & `renders/hero.png` pink palace tint), `VIEWS.hero` cropping the lower city, floating cliff rim wedges, and specular glare streaks.

---

## 1. Live Telemetry & Console Health (`window.__stats`)

### A. Default Baseline (`dpr=1.5`, 1920×743 viewport)

| View | R1 FPS | R2 FPS (`dpr=1.5`) | Target | Draw Calls (≤1500) | Rendered Tris (≤8M) | Notes |
|---|---:|---:|---:|---:|---:|---|
| `hero` | 10 | **23** | ≥45 | 215 | 3,989,279 | 2.3× faster, still below 45 FPS |
| `overview` | 10 | **32** | ≥45 | 225 | 3,995,579 | Strong geometry reduction (11.8M → 4.0M) |
| `city` | 11 | **25** | ≥45 | 225 | 3,996,523 | Canal moonbeam + victim crisp |
| `street` | 10–25 | **29** | ≥45 | 225 | 3,996,523 | Hooded bearers + beam shaft crisp |
| `stairsBase` | 11 | **25** | ≥45 | 222 | 3,992,381 | 5-bay 牌坊 & hourglass clock legible |
| `stairsMid` | 11 | **24** | ≥45 | 133 | 3,078,501 | Petrified climbers & lions crisp |
| `plaza` | 13 | **23** | ≥45 | 237 | 2,397,267 | `Reflector` active; osmanthus tree fixed |
| `palace` | 12 | **28** | ≥45 | 105 | 1,172,617 | Facade & `廣寒宮` plaque now legible |
| `goddess` | 10–20 | **23** | ≥45 | 280 | 4,889,203 | New over-the-shoulder vista (`world.js:116`) |
| `moon` | 15 | **31** | ≥45 | 208 | 2,340,095 | Craters, maria, 22° halo crisp |

### B. Beauty Mode Comparison (`?dpr=2` vs `dpr=1.0` Diagnostic)

| View | `dpr=1.0` FPS | `dpr=1.5` FPS (Default) | `?dpr=2` FPS (Beauty) | `?dpr=2` Calls / Tris |
|---|---:|---:|---:|---|
| `hero` | **83** | 23 | **15** | 214 calls / 3,893,653 tris |
| `plaza` | **69** | 23 | **17** | 235 calls / 2,204,127 tris |
| `palace` | — | 28 | **12** | 104 calls / 1,076,047 tris |
| `moon` | — | 31 | **12** | 206 calls / 2,146,837 tris |

**Key Performance Proof**: Even in `palace` with only `104` calls and `1.07M` tris, `?dpr=2` runs at `12 FPS`, while `dpr=1.0` runs `hero` at **83 FPS** and `plaza` at **69 FPS**. Thus geometry/draw-calls are already well under control — the remaining bottleneck is **100% full-screen `HalfFloat` post-processing fill-rate above `1920px` width** (`OutputPass` + `AtmosCompositeShader` + `GradeFxaaShader` running at `2880px` wide at `dpr=1.5`).

### C. Console, Light Budget & Gameplay Invariants
- **Console**: `0` WebGL errors, `0` module `toNonIndexed()` warnings (only 2 coordinator-owned `main.js` warnings: `THREE.Clock` and `PCFSoftShadowMap`).
- **City Deadly Moonbeams (`gameplay.isMoonlit`)**: **ALL 5 `city.moonbeams` sites** (`(-2.2, 266)`, `(56, 312.5)`, `(38, 248)`, `(-58, 248)`, `(-112, 432)`) now return **`true`** at both `y = 0.2` and `y = 1.45`; shadowed street `(0, 1.45, 300)` returns **`false`**.
- **Pilgrim Spawn (`gp.enterPilgrim()`)**: Spawns at `[4, 1.72, 142]` with **`moonlitAtSpawn: false`**, **`exposureAtSpawn: 0`**.
- **Tripo GLBs (`public/models/`)**: Still empty (`0` `.glb` files landed yet).

---

## 2. Round 1 Closure Tracker

| ID | Priority | Target | R1 → R2 Status | Verification Evidence |
|---|---|---|---|---|
| `R1-P0-01` | P0 | `env`, `city`, `palace`, `plaza` | **PARTIAL** | FPS rose `10–15 → 23–32` (`dpr=1.5`), calls `519 → 105–280`, tris `11.8M → 1.17M–4.89M`; still `< 45 FPS` due to `dpr=1.5` post-FX RT bandwidth (`dpr=1.0` hits `69–83 FPS`). |
| `R1-P0-02` | P0 | `city` | **CLOSED** | All 5 `city.moonbeams` return `isMoonlit === true` at `y=0.2` and `y=1.45`; `(0, 1.45, 300)` returns `false`. |
| `R1-P0-03` | P0 | `blender` | **CLOSED** | `renders/hero.png` (991 KB) and `renders/stairsMid.png` (1.28 MB) rendered cleanly via Cycles. (See `R2-P1-04` for Cycles shader color defects.) |
| `R1-P1-01` | P1 | `palace`, `env` | **CLOSED** | `?view=palace` clearly shows `廣寒宮` plaque, `斗拱` brackets, columns, triple podium, and `御路` dragon ramp. |
| `R1-P1-02` | P1 | `env` | **PARTIAL** | Eastern slope contour-stepping banding is gone, but detached-looking bright rock wedges protrude along plateau rim in `hero` / `city`. |
| `R1-P1-03` | P1 | `plaza` | **PARTIAL** | `月桂` tree blossoms now read cleanly as airy silver sprays with dark branches; however, a bright pool corner glare hotspot remains in `plaza` and roof bloom streak in `moon`. |
| `R1-P1-04` | P1 | `city` | **CLOSED** | Bearers in `street` read with clear hoods, shoulder capes, poles, and ribbed warm lanterns; `city` windows are subdued dim amber leaks. |
| `R1-P1-05` | P1 | `story`, `blender` | **PARTIAL** | Procedural Goddess (`goddessFace`) & Moon God (carved celadon `玉璧`) read cleanly; `public/models/` still has `0` Tripo GLBs. |
| `R1-P2-01` | P2 | `stairs` | **CLOSED** | `stairsBase` 5-bay `牌坊`, `登月阶` plaque, hourglass clock, and shadow line read cleanly. |
| `R1-P2-02` | P2 | `story` | **CLOSED** | `enterPilgrim()` spawns safely in gate shadow (`moonlit: false, exposure: 0`). |
| `R1-P2-03` | P2 | `env` | **CLOSED** | Zero `toNonIndexed()` warnings during boot. |

---

## 3. Workstream Scorecard (Round 2)

| Workstream | R1 → R2 | Summary |
|---|---:|---|
| **Environment & Post-FX (`env`)** | 3.5 → **3.8** | Gorgeous moon, 22° halo, smoother distant ranges, half-res godrays/bloom. Needs final post-RT optimization (`dpr=1.5` ≥45 FPS) and grounding of protruding cliff rim wedges. |
| **Lower City & Bearers (`city`)** | 3.0 → **4.4** | Huge upgrade: true moonbeam raycast holes (`isMoonlit` verified on all 5 sites), hooded/caped bearers, subdued warm window leaks, glittering black canals. |
| **Great Stair & Petrified (`stairs`)** | 3.2 → **4.3** | Monumental `登月阶` 牌坊, glowing hourglass clock, dramatic climbing silhouettes & guardian lions read cleanly in both `stairsBase` and `stairsMid`. |
| **Moon Plaza (`plaza`)** | 3.4 → **4.1** | Airy silver `月桂` tree, crisp reflecting pool (`Reflector`), wet flagstone pools. Needs tightening of pool corner specular glare. |
| **Palace Complex (`palace`)** | 3.0 → **4.1** | Authentic Tang/Nara silhouette, legible `廣寒宮` plaque, `斗拱`, `御路` dragon relief. Needs taming of west-corridor roof specular bloom streak. |
| **Deities, Gameplay & HUD (`story`)** | 3.3 → **4.0** | Strong procedural Goddess & Moon God (`玉璧`), clean Pilgrim shadow spawn, Song HUD + frost/cracks. Awaiting Tripo GLBs in `public/models/`. |
| **Blender / Tripo Pipeline (`blender`)** | 2.0 → **3.2** | `renders/hero.png` & `renders/stairsMid.png` working end-to-end; needs material fixes for bright white city canopies (`stairsMid.png`) and pinkish palace screen glow (`hero.png`). |
| **Performance & Integration** | 2.0 → **3.2** | Calls/tris cleanly inside budget (`105–280` calls, `1.17M–4.89M` tris), but `dpr=1.5` is `23–32 FPS` vs `≥45 FPS`. |

---

## 4. Round 2 Prioritized Actionable Findings

### P0 — Blockers

#### `[R2-P0-01]` Push Default `dpr=1.5` Frame Rate from 23–32 FPS to ≥ 45 FPS
- **Target**: `env` (`src/fx/post.js`, `src/fx/shaders.js`)
- **Evidence**: At default `dpr=1.5` (1920×743), `hero` runs at `23 FPS`, `plaza` `23 FPS`, `goddess` `23 FPS`, `stairsMid` `24 FPS`, `city` `25 FPS`, `palace` `28 FPS`. At `dpr=1.0` on the exact same build, `hero` hits **`83 FPS`** and `plaza` hits **`69 FPS`**. Running 5 full-screen `HalfFloatType` passes (`RenderPass` → `AtmosCompositeShader` → `UnrealBloomPass` → `OutputPass` → `GradeFxaaShader`) at `2880px` width exceeds Apple Silicon tile/memory bandwidth.
- **Recommended Fixes**:
  1. Merge `OutputPass` (ACESFilmic tone mapping + linear-to-sRGB) directly into the end of `GradeFxaaShader` (removing an entire full-screen `HalfFloat` pass).
  2. Cap `EffectComposer` internal render-target pixel ratio / width to `<= 1920px` (e.g., `const postDpr = Math.min(dpr, 1920 / Math.max(size.x, 1))`, or keep `composer` at `1.0` while `post` runs FXAA) so `dpr=1.5` stays in fast GPU tile cache without losing silhouette crispness.
- **Pass Condition**: All 10 `VIEWS` report **`fps >= 45`** at default URL (`dpr=1.5`, 1080p), with `calls <= 1500` and `triangles <= 8M`.

---

### P1 — High Priority

#### `[R2-P1-01]` `VIEWS.hero` Framing Crops Out the Dark Lower City (`晦城`)
- **Target**: `coordinator` (`src/config/world.js` — flagged for coordinator; review panel does not edit)
- **Evidence**: In both live `?view=hero` (`dpr=1.5`) and `renders/hero.png`, the updated `VIEWS.hero` (`pos: [110, 290, 700], target: [-20, 360, -500]`) pitches too high, cutting off `晦城` below the bottom edge (only one corner tower roof tip appears at bottom-left). `PLAN.md §1` defines the signature 4-act composition: Moon → Palace/Plaza → Great Stair → Dim Lower City below.
- **Pass Condition**: Lowering `VIEWS.hero` pitch slightly (e.g., `target: [-20, 295, -450]`, `fov: 58–60`) keeps the giant moon + palace framed cleanly in the upper two-thirds while showing `晦城`'s dim warm lantern avenues anchoring the bottom 15–20%.

#### `[R2-P1-02]` Floating / Detached Pale Rock Wedges Along Plateau Rim
- **Target**: `env` (`src/zones/terrain/cliffs.js`, `src/zones/terrain/details.js`)
- **Evidence**: In `?view=hero` and `?view=city`, several light-catching triangular rock wedges (`basaltColumns` / `mountainSpires`) along the `z ≈ -292` plateau escarpment appear visibly detached/floating in front of the dark cliff wall, and flanking mounds in `?view=stairsBase` show chunky low-poly facets.
- **Pass Condition**: Sink escarpment column bases deeper into the cliff slope, match weathering darkness on south-facing cliff faces, and smooth/refine foreground rock silhouettes near `stairsBase` so zero outcrops look floating or pasted-on.

#### `[R2-P1-03]` Specular Bloom Hotspots on Glazed Roofs & Reflecting Pool Corner
- **Target**: `palace` (`src/zones/palace/materials.js`), `city` (`src/zones/city/textures.js`), `plaza` (`src/zones/plaza/pool.js`)
- **Evidence**:
  - `?view=moon`: Bright white horizontal glare streak over the west corridor/side-hall roof.
  - `?view=stairsBase`: Harsh white bloom streak on the left flanking city watchtower eave.
  - `?view=plaza`: Large bright white glare smudge in the south-left corner of the reflecting pool (`月池`).
- **Pass Condition**: Increase minimum glazed-tile roughness slightly (`>= 0.28`) or clamp `moonLight` grazing specular below bloom threshold (`0.90`), and tighten `LunarMirrorShader` `specSoft` / `moonDiscRefl` lobe so pool & roof highlights read as crisp wet moon-sheen without white bloom smears.

#### `[R2-P1-04]` Blender Cycles Poster Shader Defects (`renders/stairsMid.png` White Canopies & `renders/hero.png` Pink Palace)
- **Target**: `blender` (`tools/blender/render_poster.py`, `tools/export/export-scene.js`)
- **Evidence**:
  - `renders/stairsMid.png`: `city_cloth_canopies` render as **bright pale white/cream strips** across the dark city! In `scene.meta.json`, `city_cloth_canopies` has `tag: "cloak", subtag: "city"`, and `add_base_color_chain(..., use_vcol)` picks up bright `instanceColor` (`0.44..0.72` HSL lightness) / `preserved_img` instead of deep dark soot-charcoal!
  - `renders/hero.png`: Palace facade & podium glow **warm pinkish-lavender** instead of cold icy silver-blue (`#cfdcff` / `#dfe8ff`).
- **Pass Condition**: In `render_poster.py`, force `is_canopy` (`"canopy"` in `orig_name` or `subtag in ("city", "cityCanopy")` under `tag == "cloak"`) to ignore `use_vcol` and use matte soot-black `#090c12` so `晦城` canopies stay dark in `renders/stairsMid.png`; audit `palaceScreen` / `lacquer` / `AgX` tinting so `renders/hero.png` renders the palace in cold silver-indigo moonlight with zero pink cast.

---

### P2 — Medium Priority (Polish & Asset Completion)

#### `[R2-P2-01]` Complete Tripo GLB Integration & Minor Palace Under-Eave Legibility
- **Target**: `story` / `blender` (`public/models/*.glb`, `tools/blender/prep_tripo.py`) & `palace` (`src/zones/palace/materials.js`)
- **Evidence**: `public/models/` remains empty (`0` GLBs). In `?view=palace`, the right-side upper `斗拱` brackets under the double eaves still sit very dark, and `src/ui/hud.js` lacks a button for the newly added `VIEWS.goddessFace` preset if desired for face inspection.
- **Pass Condition**: Process any landed Tripo GLBs via `prep_tripo.py` into `public/models/`, and give `palace` under-eave timber/brackets a subtle `+10%` sky-bounce readability without flattening night contrast.

---

## 5. Next Review Cycle Focus
Upon Round 2 fixes, Round 3 (`REVIEW_03.md`) will verify `fps >= 45` across all 10 `VIEWS` at `dpr=1.5`, inspect updated `renders/hero.png` & `renders/stairsMid.png`, verify plateau cliff grounding & glare elimination, and test any landed Tripo GLBs.
