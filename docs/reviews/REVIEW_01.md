# 广寒 · 月下宫殿 — Independent AAA Quality Review #01

- **Review Date**: 2026-12-21 21:30 CST
- **Reviewer**: Independent Review Panel (`orchestrator_1`)
- **Target**: `http://127.0.0.1:5173` (live Vite dev server, 1920×1080 dedicated Chrome DevTools tab)
- **Overall Steam AAA Readiness**: **3.0 / 5.0** — Strong foundational atmosphere, layout fidelity, and modular craft, currently blocked from Steam AAA benchmark by **severe frame-rate bottleneck (10–15 FPS vs ≥45 FPS)**, a **broken city moonbeam exposure invariant**, **empty Blender Cycles `renders/`**, and **crushed-black architectural lighting / placeholder material flatness** in key hero views.

---

## 1. Live Telemetry & Console Health (`window.__stats`, 1920×1080, `dpr=2`)

| View | FPS (Target ≥45) | Draw Calls (Budget ≤1500) | Rendered Triangles (Budget ≤8M) | Notes |
|---|---:|---:|---:|---|
| `hero` | **10** | 334 | 4,886,834 | Post + 4K shadow map + `dpr=2` crushes frame time |
| `overview` | **10** | 519 | 11,839,204 *(pre-trim)* | High triangle count when full world + shadow pass in view |
| `city` | **11** | 519 | 11,839,204 *(pre-trim)* | 1.61M city geometry tris + 6 PointLights |
| `street` | **10–25** | 334 | 4,886,834 | Varies by frustum/post load; still <45 FPS |
| `stairsBase` | **11** | 514 | 11,836,796 *(pre-trim)* | Shadow + full stair/city frustum |
| `stairsMid` | **11** | 517 | 11,836,908 *(pre-trim)* | Foreground cliff spires + 490+ petrified statues |
| `plaza` | **13** | 372 | 4,682,896 | `Reflector` planar pass active (`y ≥ 240.15`) |
| `palace` | **12** | 235 | 3,414,606 | `Reflector` + deep eaves |
| `goddess` | **10–20** | 238 | 5,797,046 | Tighter frustum still GPU-bound by `dpr=2` post/shadows |
| `moon` | **15** | 297 | 4,401,920 | Procedural moon shader now compiles cleanly |

**Scene Geometry Breakdown (Live `window.__scene` Traversal)**:
- `sky`: 20,674 tris | `terrain`: 171,340 tris | `stairs`: 383,648 tris | `petrified`: 780,188 tris | `plaza`: 776,890 tris | `palace`: 918,784 tris | `city`: 1,616,778 tris | `bearers`: 276,640 tris | `deities`: 20,004 tris | `gameplay`: 1,124 tris.
- **Total Unique Scene Geometry**: **4,966,070 tris** (~4.97M), **11 PointLights** total (`plaza` 4 + `city` 6 + `deities` 1 + `gameplay` 1 inactive = within `≤ 12` budget).
- **Console Status (latest clean reload)**: 0 WebGL shader errors (prior `sky/moon.js` `float active` GLSL error resolved); 1 module warning (`THREE.BufferGeometry.toNonIndexed(): BufferGeometry is already non-indexed` during `sky` boot) + 2 engine-shell warnings (`THREE.Clock`, `PCFSoftShadowMap` in `main.js`).

**Diagnostic GPU Bottleneck Isolation (`hero` view, 1920×1080)**:
- Baseline (`dpr=2`, `AtmosGodRayPass` ON, `shadowMap.autoUpdate=true`): **14 FPS** (`334` calls, `4.89M` tris)
- `dpr=1`: **26 FPS** (~1.86× speedup — `AtmosGodRayPass` 28-step radial raymarch + 5-mip `UnrealBloomPass` at `3840×2160` is the #1 fragment bottleneck)
- `AtmosGodRayPass` disabled (`dpr=2`): **20 FPS**
- `shadowMap.autoUpdate = false`: drops `334 → 216` calls and `4.89M → 3.02M` tris.

---

## 2. Workstream Scorecard (Steam AAA Benchmark Rubric: 1–5)

| Workstream | Score | Summary Assessment |
|---|---:|---|
| **Environment & Post-FX (`env`)** | **3.5 / 5** | Colossal procedural moon + 22° ice halo + silver corona + stars + drifting motes look genuinely cinematic (`moon`, `hero`). Held back by `dpr=2` full-res raymarch tanking FPS, horizontal terrain terracing on east slopes, flat plateau cut-off, and faceted foreground cliff spires (`stairsMid`). |
| **Lower City & Bearers (`city`)** | **3.0 / 5** | Scale, covered corridors, arched canal bridges, swaying banners, chimney smoke, and diagonal street moonbeam look evocative (`city`, `street`). Hurt by broken `isMoonlit` raycast through `city_cloth_canopies` at the deadly moonbeam, uniform red window grids (`city`), and overly primitive cone-like bearer silhouettes (`street`). |
| **Great Stair & Petrified (`stairs`)** | **3.2 / 5** | Epic 400-step scale, 3 guardian lion landings, 5-bay 牌坊, 1-minute hourglass clock, and tragic density thinning to "The Last One" nail the lore (`stairsBase`, `stairsMid`). Needs better ambient/rim legibility on the 牌坊 gate & clock in `stairsBase`, plus less boxy limb joints on foreground statues. |
| **Moon Plaza (`plaza`)** | **3.4 / 5** | Reflecting pool mirror (`Reflector`) + flanking cold-fire lantern rows + wet flagstone sheen deliver strong `冷清肃穆` mood (`plaza`). Weakened by white "snow-pancake" osmanthus blossom pads on the `月桂` tree and a harsh left-side bloom/glare hotspot. |
| **Palace Complex (`palace`)** | **3.0 / 5** | Authentic silhouette (`重檐庑殿顶`, 5-story pagoda, `回廊`, `须弥座` dragon ramp, `廣寒宮` plaque) reads majestically in silhouette (`plaza`, `moon`), but in `palace` close-up the south facade, cinnabar columns, and `斗拱` crush into near-pure black. |
| **Deities, Gameplay & HUD (`story`)** | **3.3 / 5** | Minimal Song-typeface HUD, progressive frost needles + stone cracks + heartbeat (`steps/200`), and BVH-free `exposure.js` are super thoughtful. Procedural Goddess lacks front facial/crown light readability; Moon God's chest `玉璧` glows like an arc-reactor lamp; `public/models/` has no Tripo GLBs yet. |
| **Blender / Tripo Pipeline (`blender`)** | **2.0 / 5** | `prep_tripo.py` and `render_poster.py` are well-engineered and `exports/scene.glb` (41.8 MB) exists, but `renders/` is empty (no verified Cycles poster outputs yet) and `public/models/` is empty. |
| **Performance & Integration** | **2.0 / 5** | 10–15 FPS at 1080p fails the `≥ 45 FPS` Steam AAA / `PLAN.md §4.3` gate across every view. |

---

## 3. Prioritized Actionable Findings

### P0 — Blockers

#### `[R1-P0-01]` Real-Time FPS Far Below Budget (10–15 FPS vs ≥45 FPS)
- **Target**: `env` (`src/fx/post.js`, `src/fx/shaders.js`, `src/zones/sky.js`), `city` (`src/zones/city/buildings.js`), `palace` (`src/zones/palace/complex.js`)
- **Evidence**: Live `window.__stats` at 1920×1080 (`dpr=2`): `hero` 10 FPS, `plaza` 13 FPS, `palace` 12 FPS, `city` 11 FPS, `goddess` 10–20 FPS. Isolation proves `AtmosGodRayPass` + `UnrealBloomPass` running at `3840×2160` plus per-frame `4096×4096` `moonLight` shadow passes (`~1.86M` shadow tris, 118 shadow draw calls) starve the GPU.
- **Recommended Fixes**:
  1. `env` (`post.js`, `shaders.js`): Cap composer/post-processing resolution (e.g., render `AtmosGodRayPass` at half-resolution or cap `EffectComposer` pixel ratio to `Math.min(dpr, 1.25)`), reduce `AtmosGodRayShader` `NUM_SAMPLES` from `28` to `16` with existing IGN jitter, and tune `UnrealBloomPass` resolution to half-res.
  2. `env` (`sky.js`): Drop `moonLight.shadow.mapSize` from `4096×4096` to `2048×2048` (or throttle static shadow map updates since `moonLight` does not move; only dynamic actors move) and tighten shadow frustum.
  3. `city` / `palace` / `plaza`: Disable `castShadow` on small/distant city rooftops (`city` has 1.61M tris) and reduce segment tessellation on far repeating `InstancedMesh` parts so total rendered tris stay comfortably `≤ 6M` even with shadow + `Reflector` passes.
- **Pass Condition**: All 10 `VIEWS` report **`fps >= 45`** (minimum sustained ≥ 40 FPS on M-series Mac 1080p), `calls <= 1500`, and `triangles <= 8,000,000` in `window.__stats`.

#### `[R1-P0-02]` Deadly Street Moonbeam Blocked by Canopy Occluder (`isMoonlit` Returns `false`)
- **Target**: `city` (`src/zones/city/canopies.js`, `src/zones/city/layout.js`)
- **Evidence**: In `?view=street`, a dramatic volumetric moonbeam & stone victim appear at `(-2.8, 252)` and `bearers.js` routes around `avoidMoonbeam: { x: -2.8, z: 252, r: 4.6 }`. Yet `ctx.registry.gameplay.isMoonlit({ x: -2.8, y: 1.45, z: 252 }, { force: true })` returns **`false`**. Raycast trace confirms `MOON_DIR` hits `city_cloth_canopies` at `dist=9.91`, `[-7.03, 8.28, 245.97]` because `hitsMoonbeamRay()` in `canopies.js:34-46,335` checks only `pw * 0.46` / `pd * 0.46` at `y=0` without accounting for full canopy half-extents (`0.5 * w`, `0.5 * d`), tilt (`rx`/`rz`), and `y ∈ [0, 2.0]` pilgrim/victim height.
- **Pass Condition**: `gameplay.isMoonlit({ x: -2.8, y: 1.45, z: 252 }, { force: true })` and every `layout.moonbeams` coordinate returns **`true`**, while shadowed street centerline points like `(0, 1.45, 300)` return **`false`**.

#### `[R1-P0-03]` Blender Cycles Poster Pipeline Has Zero Rendered Outputs
- **Target**: `blender` (`tools/blender/render_poster.py`, `tools/export/capture_scene.mjs`)
- **Evidence**: `exports/scene.glb` (41.8 MB) and `exports/scene.meta.json` exist, and Blender ran `render_poster.py --views hero,stairsMid`, yet `renders/` remains completely empty (`0` files).
- **Pass Condition**: `node tools/export/capture_scene.mjs` + `/Applications/Blender.app/Contents/MacOS/Blender -b --python tools/blender/render_poster.py -- --views hero,stairsMid --res 1280x720 --samples 48` writes valid, visually verified PNGs into `renders/` matching live scene framing and moonlit mood.

---

### P1 — High Priority (Steam AAA Visual & Gameplay Fidelity)

#### `[R1-P1-01]` Main Hall Facade & Palace Details Crushed to Black in `?view=palace`
- **Target**: `palace` (`src/zones/palace/materials.js`, `src/zones/palace/complex.js`) + `env` (`src/zones/sky.js`)
- **Evidence**: In `?view=palace`, deep double-eave overhang places the entire south facade, cinnabar columns (`0x5a1414`), `斗拱` brackets, `廣寒宮` plaque, and `御路` ramp into near-pitch-black shadow (`#020306`), leaving only bright blue lattice screens visible.
- **Pass Condition**: Subtle upward cool-marble courtyard bounce / rim sheen on `lacquer`, `dougong`, plaque, and carved `御路` dragon relief so architectural craftsmanship reads crisply at close-to-mid range while preserving `冷清肃穆` night contrast.

#### `[R1-P1-02]` Terrain Horizontal Banding, Straight Plateau Shelf & Low-Poly Foreground Spires
- **Target**: `env` (`src/zones/terrain/noise.js`, `src/zones/terrain/landscape.js`, `src/zones/terrain/cliffs.js`)
- **Evidence**:
  - `?view=hero` & `?view=plaza`: Eastern mountain slopes exhibit unnatural parallel horizontal stair-stepped ridges; the main plateau lip reads as a rigid ruler-straight horizontal wall across the frame.
  - `?view=stairsMid`: Left foreground basalt spires (`spireGeo` 7-sided cylinder with sharp edges) look noticeably low-poly/blocky so close to the camera.
- **Pass Condition**: Break up horizontal slope banding and straight plateau edge with organic crag/erosion variation; soften or refine foreground cliff spire silhouettes near `stairsMid` without exceeding terrain draw-call/tri budgets.

#### `[R1-P1-03]` Moon Plaza Osmanthus Tree Reads as Snow Pads & Left-Side Glare Hotspot
- **Target**: `plaza` (`src/zones/plaza/tree.js`, `src/zones/plaza/lanterns.js`)
- **Evidence**: In `?view=plaza` and `?view=moon`, `月桂` tree blossom clusters (flattened `IcosahedronGeometry` pads) look like thick opaque white snow shelves rather than airy pale-gold/silver osmanthus blossoms. Additionally, `?view=plaza` shows an unnaturally bright bloom glare hotspot on the far-left courtyard (`x < -50`).
- **Pass Condition**: Replace pancake-like solid white pads with layered, semi-translucent/dappled blossom clusters (subtle pale silver-ivory + faint warm-cream core) showing dark gnarled branch silhouettes underneath; rebalance plaza `PointLight` / emissive intensities so there is no blown-out glare flare on the left side.

#### `[R1-P1-04]` Lower City Bearer Silhouettes & Uniform Red Window Grids
- **Target**: `city` (`src/characters/bearers/geometry.js`, `src/zones/city/buildings.js`)
- **Evidence**: In `?view=street`, foreground cloaked bearers read as simple dark cones with floating bright white-yellow spheres (missing clear hood silhouette, draped shoulder cape, bamboo pole readability, and warm amber paper-rib tone). In `?view=city`, building windows appear as uniform glowing orange-red grids rather than recessed, varied dim interior paper-lamp leaks.
- **Pass Condition**: Enhance bearer geometry silhouette (distinct pointed/draped hood, shoulder mantle separation, visible angled pole) and warm lantern rib contrast; vary city window emissive probability/intensity and warm hue (`#ff9a4a` dim leak, fewer lit panes per facade) so the city reads truly ancient, dim, and haunted (`晦城`).

#### `[R1-P1-05]` Deity Placeholder Readability & Missing Tripo GLB Assets
- **Target**: `story` (`src/characters/deities.js`, `src/systems/models.js`) & `blender` (`tools/blender/prep_tripo.py`)
- **Evidence**: `public/models/` is empty (`0` GLBs). In procedural placeholders:
  - `?view=goddess`: Moon Goddess's backlit translucent window silhouette is graceful, but her porcelain face/head reads dark and featureless from the front.
  - Moon God interior (`[0, 260, -678]`): The glowing disc on his chest reads as a bright white half-dome spotlight rather than an ancient carved jade `玉璧` pendant, and the throne screen behind him is nearly pitch black.
- **Pass Condition**: Tune Goddess's `skinMat`/`hairMat` front lunar bounce/rim so her serene face and crescent crown read clearly in `?view=goddess`; replace Moon God's over-bright chest orb with a carved ring-holed celadon-jade `玉璧` (`emissiveIntensity <= 0.2`) + subtle rim-lit throne relief. Process Tripo GLBs via `prep_tripo.py` into `public/models/` once raw GLBs land.

---

### P2 — Medium Priority (Polish & Gameplay Feel)

#### `[R1-P2-01]` `stairsBase` Shadow-Line Gate & Water/Sand Clock Readability
- **Target**: `stairs` (`src/zones/stairs/paifang.js`, `src/zones/stairs/clock.js`, `src/characters/petrified/poses.js`)
- **Evidence**: In `?view=stairsBase`, the monumental 5-bay `牌坊` gate and 1-minute clock sit in deep silhouette against the moonlit stair behind them, making carved details and the 1-minute sand/water flow hard to read at default camera distance. In `?view=stairsMid`, close petrified statues have slightly boxy block-like limb bends.
- **Pass Condition**: Add subtle cold-moonlit rim highlights on `牌坊` lintels/pillars and slightly clearer internal luminescence on the 1-minute water/sand clock; refine foreground statue limb silhouette smoothness where budget allows.

#### `[R1-P2-02]` Pilgrim Mode: Gate Shadow Spawn Guarantee & Handheld Lantern Presence
- **Target**: `story` (`src/systems/pilgrim.js`, `src/systems/exposure.js`)
- **Evidence**: Probing `(0, 1.45, 134)` and `(0, 1.45, 128)` returned `moonlit: true`; `findGateShadowSpawn` must guarantee the exact spawn position starts with `moonlit === false` (`影中 · 暂安`). Also, in Pilgrim mode (`exposure=46s`), the frost rime & cracks HUD look strong, while the handheld lantern's warm light pool on nearby granite steps is modest and `domElement.style.filter` stacks on top of `GradeFxaaShader`.
- **Pass Condition**: Verify `gp.enterPilgrim()` always spawns with `gp.moonlit === false`, boost handheld `PointLight` range/warmth slightly (within `1` PointLight budget) so nearby steps & petrified faces catch warm amber contrast, and ensure smooth desaturation without harsh CSS-filter banding.

#### `[R1-P2-03]` Clean Boot Console (`toNonIndexed()` Warning)
- **Target**: `env` (`src/zones/sky/*.js` or `src/zones/terrain/*.js`)
- **Evidence**: Boot log prints `[warn] THREE.BufferGeometry.toNonIndexed(): BufferGeometry is already non-indexed.` right after `sky`.
- **Pass Condition**: Guard `if (geo.index) geo = geo.toNonIndexed()` so module boot produces zero geometry warnings.

---

## 4. Next Review Cycle Focus
Upon coordinator routing, Round 2 (`REVIEW_02.md`) will re-verify all `P0` and `P1` items across all 10 `VIEWS`, confirm `fps >= 45` at 1080p, verify `isMoonlit` at the street moonbeam hole, inspect rendered `renders/*.png` from Blender Cycles, and check any newly landed `public/models/*.glb` Tripo integrations.
