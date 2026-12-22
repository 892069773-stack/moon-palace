# 广寒 · 月下宫殿 — Independent AAA Quality Review #05 (Hard Recalibration & V2 Readiness Baseline)

- **Review Date**: 2026-12-22 11:25 CST
- **Reviewer**: Independent Review Panel (`orchestrator_1`)
- **Targets**:
  - Live WebGL dev server: `http://127.0.0.1:5173` (dedicated Chrome DevTools tab, `1920×1080`)
  - Round 5 updates: `terrain/rockMaterial.js` (`v6`), `terrain/cloudSea.js`, `terrain/pines.js`, `terrain/northShrine.js`, `terrain/valleyMist.js`, `plaza/pool.js`, `city/layout.js`, `tools/blender/render_poster.py`, `tools/export/export-scene.js`
  - **Calibration Reset & `docs/PLAN_V2.md` Baseline**: 100%-pixel close-up inspection across palace portico, plaza lanterns/flagstones, stair `牌坊`/lions/climbers, and Moon God interior
- **Recalibrated Steam AAA Readiness**: **2.2 / 5.0** | **Verdict: `NEEDS_WORK` (V2 Blender-Authored Detail & Lighting Overhaul Required)**

> ### Calibration & Recalibration Notice (Effective Immediately)
> Following direct review by the user (*"不接近 — 建模还是太过粗糙"*), our Round 2–4 scores (`3.8 → 4.4 / 5.0`) were **over-inflated** by judging wide atmospheric silhouettes rather than **100%-pixel close-up modelling density** against *Black Myth: Wukong*, *Ghost of Tsushima*, and *Elden Ring*.
> Starting with Round 5's closeout and strictly enforced in Round 6+: **any subsystem relying on primitive boxes/cylinders, flat painted grooves, un-bevelled edges, or flat unseparated lighting is capped at `≤ 2.0 / 5.0`**. V1 successfully proved composition, mood, gameplay, and frame-rate headroom (`47–103 FPS` on 10/11 views), and `docs/PLAN_V2.md` (`public/assets/<zone>/*.glb`, `ctx.assets`, GTAO, tight 600m 4096 hero shadow, PMREM sky env map) is the exact right engineering path forward.

---

## 1. Live Telemetry & Console Health (`window.__stats`)

### A. Default URL (2.2MP Dynamic Resolution Policy, `http://127.0.0.1:5173/`, `1920×1080`, Uncontended Tab)

> **Methodology Note**: Earlier during Round 5, two background WebGL tabs (`?shot&dpr=2` and `?shot&dpr=1&view=hero`) were sharing the Mac Metal GPU, dragging `hero` down to `22 FPS` and `city` to `20 FPS`. Once isolated to a single active WebGL tab, true uncontended V1 numbers are recorded below. Also note a `northShrine.js` `mergeGeometries` UV-attribute mismatch crashed `terrain` on boot at `10:57`, which `env` hotfixed by `10:59` (`✓ terrain 62ms`).

| View | R4 FPS | R5 FPS (2.2MP) | `resScale` | `pixelRatio` | Calls (≤1500) | Rendered Tris (≤12M V2) | Status |
|---|---:|---:|---:|---:|---:|---:|---|
| `hero` | 71 | **83** | 1.00 | 1.242 | 253 | 2,895,971 | **PASS** (`cloudSea` off: 87 FPS) |
| `overview` | 54 | **76** | 1.00 | 1.242 | 253 | 2,895,971 | **PASS** |
| `city` | 34 | **50** | 1.00 | 1.242 | 249 | 2,892,847 | **PASS** (R4 `34 → 50`) |
| `street` | 45 | **35–37** | 0.80 | 0.993 | 239 | 2,927,491 | **FAIL** on `/` settle (`?shot`: **79 FPS**) |
| `stairsBase` | 40 | **47** | 0.60 | 0.745 | 226 | 2,792,697 | **PASS** (4.5s settle; `43` at 2.3s) |
| `stairsMid` | 60 | **81** | 0.80 | 0.993 | 156 | 2,066,674 | **PASS** |
| `plaza` | 68 | **87** | 0.95 | 1.180 | 233 | 2,129,693 | **PASS** |
| `palace` | 58 | **83** | 1.00 | 1.242 | 98 | 997,887 | **PASS** |
| `goddess` | 31 | **49** | 1.00 | 1.242 | 229 | 2,736,746 | **PASS** (`pool.js` `210m` fix: `295 → 229` calls) |
| `goddessFace` | 48 | **53** | 1.00 | 1.242 | 92 | 939,505 | **PASS** |
| `moon` | 83 | **103** | 1.00 | 1.242 | 202 | 2,072,489 | **PASS** |

### B. Beauty Mode (`?shot&dpr=2`, Full Retina 2×)

| View | R4 `?dpr=2` FPS | R5 `?dpr=2` FPS | Calls / Tris |
|---|---:|---:|---|
| `hero` | 46 | **58** | 253 calls / 2,895,971 tris |
| `plaza` | 44 | **54** | 233 calls / 2,129,693 tris |
| `palace` | 40 | **50** | 98 calls / 997,887 tris |
| `moon` | 51 | **63** | 202 calls / 2,072,489 tris |
| `city` | 24 | **30** | 249 calls / 2,892,847 tris |
| `goddess` | 25 | **30** | 229 calls / 2,737,058 tris |

### C. Console, Asset & Invariant Status
- **Console**: **0 WebGL errors**, **0 shader errors**, **11/11 modules boot cleanly** (`✓ sky .. ✓ audio`).
- **Assets**: `public/models/` (`0` Tripo GLBs), `public/assets/` (`0` V2 Blender GLBs yet — `docs/PLAN_V2.md` just initialized).
- **Cycles Posters (`renders/`)**: `hero.png` (1.15 MB), `stairsMid.png` (1.24 MB), `plazaTele.png` (1.27 MB) unchanged since Dec 21 21:55; `tools/blender/render_poster.py` & `tools/export/export-scene.js` updated Dec 22 09:58.
- **Moonlight Raycast (`exposure.js`)**: Verified with `{ x, y, z }`:
  - `spawn(4, 1.72, 142)` → `lit: false`; `mainAve(0, 1.45, 220/280)` → `lit: false`; `ewShade(18, 1.45, 248)` → `lit: false`.
  - Torn canopy moonbeams `beam0(-2.2, 266)`, `beam1(56, 312.5)`, `ewRoad(38, 248)` → `lit: true`.
  - Stair invariant (`z = 118..-295`, `x ∈ [-28..28]`): **146/150 lit (`97.3%`)**; the 4 shadowed probes (`(-14,34)`, `(28,20)`, `(28,-78)`, `(28,-190)`) sit immediately behind `guardianLions` / `petrified` statues, confirming zero west-cliff overhang shadow.

---

## 2. Round 4 Closure Tracker

| ID | Priority | Target | R4 → R5 Status | Verification Evidence |
|---|---|---|---|---|
| `R4-P0-01` | P0 | `plaza`, `city`, `env` | **PARTIAL** | `city` (**34 → 50 FPS**), `goddess` (**31 → 49 FPS** via `pool.js` `210m` frustum cull), and settled `stairsBase` (**40 → 47 FPS**) now pass `≥ 45 FPS`, **but `street` regressed (`45 → 35–37 FPS` on `/` dynamic settle)** despite hitting 79 FPS on `?shot`. |
| `R4-P1-01` | P1 | `env` | **CLOSED** | `rockMaterial.js` (`triplanar-matte-basalt-v6`) eliminated all flat-ground white specular "cow-spot" puddles in `?view=hero` — valley floor now reads velvety dark matte basalt. |
| `R4-P2-01` | P2 | `city`, `story`, `blender` | **PARTIAL** | `stairsBase` bottom-left pale corner awning is **CLOSED** (removed). **OPEN**: `city` far-right waterfall zebra striping + `cloudSea` knife-edge slice, plus `public/models/` still at `0` Tripo GLBs. |

---

## 3. Deep Gameplay, Tour, Audio & Close-Up Audit

### A. Pilgrim Mode (`src/systems/pilgrim.js`, `exposure.js`, `ui/hud.js`)
- `enterPilgrim()` spawns safely in gate shadow (`pos: [4, 1.72, 142]`, `moonlit: false`, `exposure: 0`).
- Moving onto `登月阶` (`setPilgrimPosition(0, 108, 0, 0.25)`) flips `moonlit: true`, advances frost/cracks HUD (`月照 · 48s / 60s`), and auto-triggers petrification cleanly (`petrifiedCount`: **`447 → 448`**, `.gh-petrified-card` renders `月满一分 · 化为寒石 / 阶上又多一尊望月之人` with `R 再登月阶` and `ESC 自由观览`).
- **Polish Gap (`R5-P2-01`)**: In the Pilgrim frost vignette screenshot, the repeating radial frost-fern sprites around the viewport perimeter look like rigid geometric snowflake diagrams rather than organic crystalline ice rime.

### B. Cinematic Tour (`src/systems/tour.js`) & Audio (`src/audio/soundscape.js`)
- Tested `u = 0.05, 0.21, 0.40, 0.62, 0.84, 0.96`: all 7 poetic chapters (`晦城` → `影界` → `登月阶` → `月台` → `广寒` → `俯瞰` → `寒月`) smoothly sweep synchronized Catmull-Rom `pos/look/fov` curves.
- `audio` exposes full procedural state & triggers (`setMuted`, `isMuted`, `toggleMute`, `duck`, `getState`, `triggerBell`, `triggerChime`, `triggerClapper`), correctly tracking active zone weights (`uninitialized` before user gesture per browser autoplay policy).

### C. 100%-Pixel Close-Up Inspection (Why the User Rejected V1)
Inspecting 100%-pixel close-ups directly explains the user's rejection:
1. **Palace Portico Close-Up (`[16, 257, -646] → [6, 258, -674]`)**: `柱础` column bases are coarse low-poly frustums on sharp un-bevelled boxes; lattice doors (`格子门`) are flat 2D grid decals with zero mortise-and-tenon wood relief; columns are pitch-black cylinders lacking lacquer specular/grain; podium flagstones are flat navy planes with painted seams and **zero contact AO**.
2. **Plaza Lantern & Flagstone Close-Up (`[17, 243.5, -393] → [22, 242.8, -402]`)**: `月池` coping is a razor-sharp un-bevelled box slab; flagstones are flat 2D planes; lanterns are smooth lathe cylinders with an unpierced white cube core; far palace terrace balustrades read as flat slabs with dark painted vertical slots; `月桂` foliage is noisy sprite/blob puffs.
3. **Stair `牌坊` & Lion Close-Up (`[10, 8.5, 132] → [0, 6.0, 118]`)**: `牌坊` pillars are sharp flat prisms with blurry 2D procedural vein texture; guardian lion/pedestals are stacked un-bevelled boxes with sphere heads; stair treads lack individual granite block bevels/chipped edges; petrified climbers are thin primitive capsule/sphere-joint mannequins.
4. **Moon God Interior (`[0, 261, -678] → [0, 260, -700]`)**: Dramatic moonlight floor shafts and `玉璧` halo silhouette, but the deity face is a featureless bright white oval and the hall interior walls/rear screen are almost completely empty black voids with stray snow specks.

---

## 4. Recalibrated Workstream Scorecard (Round 5)

> Under the hard recalibration rule (`≤ 2.0` cap for any subsystem still using primitive boxes/cylinders, flat textures, missing bevels, or unseparated flat lighting in close-up), V1 scores reflect **modelling & PBR detail reality**, not just distant atmosphere.

| Workstream | Recalibrated Score | Summary (100%-Pixel Close-Up Reality) |
|---|---:|---|
| **Environment & Lighting (`env`)** | **2.0 / 5.0** | `rockMaterial` cow-spots fixed (`hero` matte floor clean) and `northShrine` + `pines` add nice distant silhouettes, **but** terrain slopes lack high-res baked detail/boulders, lacks tight ~600m hero shadow & PMREM sky env map, `cloudSea` slices through the waterfall (`city`) and adds a flat horizon smudge (`stairsMid`), and `stairsBase` right ridge has a sky-hole notch. |
| **Lower City & Bearers (`city`)** | **1.8 / 5.0** | Atmospheric dark misty roofs & amber pools at distance, **but** houses/bridges/walls are procedural boxes, far-right waterfall has wavy zebra UV striping, street canopy rim shows pale sliver, and cloaked bearers are coarse primitive cones/hoods (`public/models/bearer.glb` still absent). |
| **Great Stair & Petrified (`stairs`)** | **1.8 / 5.0** | Grand scale & 448 climbers, **but** close-up shows sharp-edged `牌坊` prisms with blurry 2D vein textures, stacked-box guardian lions, uniform un-bevelled stair treads, and primitive capsule/sphere-joint statues. |
| **Moon Plaza & Post-FX (`plaza`)** | **2.0 / 5.0** | `月池` mirror & Dual-Filter Bloom read well wide, **but** close-up shows flat 2D flagstone plane, razor-sharp un-bevelled pool coping, unpierced box-core lanterns, left-side checkerboard glare (`?view=plaza`), and **no GTAO/contact AO**. |
| **Palace Complex (`palace`)** | **2.0 / 5.0** | Roof curve & `斗拱` palette read well from `palace` view, **but** close-up reveals low-poly frustum `柱础`, dead-black un-textured columns, flat 2D lattice doors, flat marble podium balustrade slots, stark empty interior hall, and a small sky-hole clipping on the slope below `northShrine`. |
| **Deities, Gameplay & HUD (`story`)** | **2.2 / 5.0** | Solid 60s petrification loop, `exposure.js` raycast, tour & audio hooks; **but** Moon Goddess cape has sharp shadow seam (`goddess`), Moon God face is a flat white oval, frost fern overlay looks geometric, and `public/models/*.glb` remains empty. |
| **Blender / V2 Pipeline (`blender`)** | **2.2 / 5.0** | Cycles poster pipeline (`hero/stairsMid/plazaTele`) works well, **but** `tools/blender/lib/**`, `src/assets/**`, and `public/assets/**` (`0` GLBs) are only just starting under `PLAN_V2.md`. |
| **Performance & Integration** | **3.5 / 5.0** | 0 console/shader errors; 10/11 default views pass `47–103 FPS` uncontended (and `50–63 FPS` `?dpr=2` on hero/plaza/palace/moon), **but** `street` dips to `35–37 FPS` on `/` dynamic settle and `10:53` `northShrine` broke terrain until hotfixed. |

---

## 5. Prioritized Actionable Findings & V2 Transition Targets

### P0 — Blockers
#### `[R5-P0-01]` Close V2 Asset & Shading Gap (`PLAN_V2.md` Hero Architecture, Props & Lighting)
- **Target**: `blender` (`tools/blender/lib/**`, `src/assets/**`), `palace`, `plaza`, `stairs`, `city`, `env`
- **Evidence**: 100%-pixel close-ups (`palace` portico, `plaza` lantern/coping, `stairs` `牌坊`/lion/climbers) show primitive boxes, low-poly frustums, flat painted stone seams, missing bevels, and zero contact AO — failing the *Black Myth: Wukong* / *Ghost of Tsushima* detail bar (`<= 2.0 / 5.0`).
- **Pass Condition**: Ship `tools/blender/lib` + `ctx.assets` (`src/assets/loader.js`), swap priority hero/repeated sets (`palace`: `column_a`, `column_base`, `dougong`, `balustrade`, `door_lattice`, `roof_tile`; `plaza`: `lantern`, `flagstone`, `pool_coping`, `ding`, `osmanthus`; `stairs`: `step_blocks`, `lion`, `paifang`; `city`: house kit; `env`: boulders/basalt/4K terrain maps) with baked `normalMap` + `ORM` (`AO/roughness/metal`) GLBs in `public/assets/<zone>/`, **plus** half-res **GTAO**, **tight ~600m 4096 static hero shadow**, and **PMREM sky env map**, verified in Round 6+ 100%-pixel close-ups.

#### `[R5-P0-02]` Fix `street` Dynamic-Policy FPS Regression (`35–37 FPS < 45 FPS`) Under V1/V2 Budgets
- **Target**: `city`, `env` (`src/main.js` / `city` lights & culling)
- **Evidence**: On uncontended `/` (`2.2MP` dynamic policy), `street` settled at **`35–37 FPS`** (`resScale: 0.8`, `239 calls`, `2.93M tris`), down from `45 FPS` in R4 (`city: 50`, `goddess: 49`, `stairsBase: 47` now pass).
- **Pass Condition**: All 11 `VIEWS` (`street` included) sustain **`>= 45 FPS`** at default `/` (`2.2MP` policy) under `<= 1500 calls` and `<= 12M tris` (V2 budget).

### P1 — High (Visual Artifacts & Broken Silhouettes)
#### `[R5-P1-01]` Fix `cloudSea` Planar Knife-Edge Slice Through Waterfall (`city`) & Horizon Smudge (`stairsMid`)
- **Target**: `env` (`src/zones/terrain/cloudSea.js`)
- **Evidence**: In `?view=city`, `chasmCloudSea` (`y=48, 102`) terminates mid-air with a sharp visible planar edge slicing horizontally across the east frozen waterfall; in `?view=stairsMid`, `south basin rim mist` (`y=42, z=1440`) appears as a floating pale oval smudge above the city wall; in `?view=hero`, outer flanks show horizontal banding.
- **Pass Condition**: Soften `cityClear` / waterfall-zone radial falloff + vertical terrain intersection fade (or remove `y=42` south rim disc) so zero hard planar edges slice the waterfall or float over `晦城`.

#### `[R5-P1-02]` Fix Far-Right Frozen Waterfall Zebra Striping (`city`) & Terrain Ridge Sky-Holes (`stairsBase`, `palace`)
- **Target**: `env` (`src/zones/terrain/details.js`, `cliffs.js`, `farRanges.js`)
- **Evidence**: (1) `?view=city` far-right waterfall shows coarse wavy zebra stripes & blocky overhang behind it; (2) `?view=stairsBase` upper-right mountain ridge has a sky-showing triangular notch; (3) `?view=palace` right hill below `northShrine` shows a bright polygonal hole.
- **Pass Condition**: Smooth waterfall UV/shader foam detail (`city`), patch terrain/far-range ridge seam holes (`stairsBase`, `palace`), verified hole-free in `?shot` captures.

#### `[R5-P1-03]` Add Moon God Interior Detail & Fix Deity Face / Cape Seam (`story`, `palace`)
- **Target**: `story` (`src/characters/deities.js`, `public/models/*.glb`), `palace` (`src/zones/palace/`)
- **Evidence**: Moon God interior shot (`[0, 261, -678] → [0, 260, -700]`) shows stark pitch-black walls with stray snow particles and a flat white oval face on the deity; `?view=goddess` shows a sharp dark vertical clip edge on her translucent outer cloak.
- **Pass Condition**: Model/detail rear throne screen, interior colonnade/banners/braziers (or hall ceiling enclosure blocking exterior snow), refine Moon God sculpted features & Goddess cloak alpha blend, and integrate Tripo GLBs (`public/models/`) when ready.

### P2 — Medium (Material & UI Polish)
#### `[R5-P2-01]` Tone Down `plaza` Left-Wing Checkerboard Glare & Organic Frost Rime Overlay
- **Target**: `plaza` (`src/zones/plaza/`), `story` (`src/ui/hud.js`)
- **Evidence**: `?view=plaza` left foreground slabs flash bright checkerboard contrast (`roughness`/`albedo` delta); Pilgrim exposure vignette uses geometric diagram-like snowflake sprites.
- **Pass Condition**: Calibrate V2 `flagstone` roughness/albedo variation (`<= 0.08` tile-to-tile delta) and replace schematic SVG frost tufts with organic procedural ice-crystal border noise.

---

## 6. Per-Asset V2 Migration Baseline Table (For Round 6+ Tracking)

| Zone | V2 Asset Target (`public/assets/<zone>/`) | R5 Status | Close-Up Readiness Note |
|---|---|---|---|
| `blender` / Core | `tools/blender/lib/**`, `src/assets/loader.js` (`ctx.assets`) | **PENDING** | `public/assets/` empty (`0` GLBs) |
| `palace` | `column_a`, `column_base`, `dougong`, `roof_tile`, `ridge`/`chiwen`, `door_lattice`, `balustrade`, `yulu_dragon`, `chishou` | **PROCEDURAL (V1)** | Low-poly frustums & flat 2D door grids in close-up |
| `stairs` | `step_block_1..6`, `lion`, `paifang`, `balustrade`, `clock` | **PROCEDURAL (V1)** | Box lions, flat 2D-textured `牌坊`, un-bevelled treads |
| `plaza` | `lantern`, `flagstone_1..4`, `pool_coping`, `ding`, `jade_rabbit`, `osmanthus` | **PROCEDURAL (V1)** | Flat flagstones, unpierced lantern boxes, sharp coping |
| `city` | `house_kit_1..10`, `bridge`, `gate_tower`, `street_props` | **PROCEDURAL (V1)** | Box kits + wavy striped waterfall |
| `env` | `basalt_cliff`, `boulder`, `pine_1..3`, `terrain_4k_normal_color` | **PROCEDURAL (V1)** | Matte basalt fixed, but lacks baked 4K detail/boulders |
| `story` | `throne`, `moon_goddess.glb`, `moon_god.glb`, `bearer.glb`, `petrified_1..2.glb` | **PROCEDURAL (V1)** | `public/models/` empty (`0` GLBs); interior stark |
| `plaza` / `env` FX | Half-res **GTAO**, **~600m 4096 hero shadow**, **PMREM sky env** | **PENDING** | Zero contact AO under `柱础`/lanterns/lions today |
