# 广寒 · 月下宫殿 — Independent AAA Quality Review #03

- **Review Date**: 2026-12-21 22:08 CST
- **Reviewer**: Independent Review Panel (`orchestrator_1`)
- **Targets**:
  - Live WebGL dev server: `http://127.0.0.1:5173` (dedicated Chrome DevTools tab, 1920×743 viewport)
  - Default 2.2MP Dynamic Resolution Policy (measured without `?shot`) + `?shot` clean screenshots + `?dpr=2` beauty check
  - Offline Cycles renders: `renders/hero.png`, `renders/stairsMid.png`, `renders/plazaTele.png`
- **Overall Steam AAA Readiness**: **4.1 / 5.0 (Visual & Cycles Benchmark)** | **Live Runtime Status: `NEEDS_WORK` (P0 Shader Regression at 22:06)** — Round 3 achieved **dramatic breakthroughs** across `VIEWS.hero` 4-act framing (`R2-P1-01` **CLOSED**), plateau columnar basalt cliffs (`R2-P1-02` **CLOSED**), glare/hotspot removal in `plaza` & `moon` (`R2-P1-03` **CLOSED**), Cycles poster color/canopy fidelity (`R2-P1-04` **CLOSED** — `renders/plazaTele.png` is genuinely Steam-AAA!), and 47–84 FPS on 8/11 views under 2.2MP dynamic resolution. However, an **immediate P0 shader compile regression landed at 22:06** in `src/fx/shaders.js:209` (`RRTAndODTFit` redefinition crashes `OutputGradeFxaaShader`, rendering the live canvas black), alongside 3 remaining views `< 45 FPS` (`city` 38, `stairsBase` 41, `goddess` 42) and terrain specular blotchiness (`rockMaterial.js`).

---

## 1. Live Telemetry & Console Health (`window.__stats`)

### A. Default URL (2.2MP Dynamic Resolution Policy, `http://127.0.0.1:5173/`, pre-22:06 shader edit)

| View | FPS (Target ≥45) | `resScale` | Effective `pixelRatio` | Calls (≤1500) | Rendered Tris (≤8M) | Status |
|---|---:|---:|---:|---:|---:|---|
| `hero` | **62** | 0.70 | 0.869 | 224 | 3,462,457 | PASS (`?shot` `resScale=1`: **60 FPS**) |
| `overview` | **47** | 0.75 | 0.931 | 224 | 3,462,457 | PASS (`?shot` `resScale=1`: **56 FPS**) |
| `city` | **38** | 0.65 | 0.807 | 224 | 3,462,457 | FAIL (`< 45 FPS`; `?shot`: 26 FPS) |
| `street` | **47** | 0.60 | 0.745 | 224 | 3,462,457 | PASS (`?shot`: 18 FPS) |
| `stairsBase` | **41** | 0.60 | 0.745 | 221 | 3,458,315 | FAIL (`< 45 FPS`; `?shot`: 23 FPS) |
| `stairsMid` | **57** | 0.60 | 0.745 | 130 | 2,635,157 | PASS (`?shot`: 25 FPS) |
| `plaza` | **57** | 0.60 | 0.745 | 130 | 2,635,157 | PASS (`?shot`: **45 FPS**) |
| `palace` | **77** | 0.65 | 0.807 | 104 | 1,099,299 | PASS (`?shot`: **67 FPS**) |
| `goddess` | **42** | 0.60 | 0.745 | 278 | 4,258,277 | FAIL (`< 45 FPS`; `?shot`: **46 FPS**) |
| `goddessFace` | **61** | 0.60 | 0.745 | 98 | 1,040,917 | PASS (`?shot`: 35 FPS) |
| `moon` | **84** | 0.70 | 0.869 | 207 | 2,172,333 | PASS (`?shot`: **72 FPS**) |

### B. Beauty Mode (`?dpr=2` measured after 22:06 `post.js` edit — *note: `OutputGradeFxaaShader` failed compile so pass skipped*)
- `hero`: **23 FPS** (`225 calls`, `3.47M tris`, `pixelRatio: 2`)
- `plaza`: **23 FPS** (`225 calls`, `3.47M tris`, `pixelRatio: 2`)
- `palace`: **21 FPS** (`103 calls`, `1.10M tris`, `pixelRatio: 2`)
- `moon`: **27 FPS** (`206 calls`, `2.17M tris`, `pixelRatio: 2`)
*(Requires re-measurement in Round 4 once `OutputGradeFxaaShader` compiles cleanly.)*

### C. Console & Terrain/Gameplay Invariants
- **Console (22:06 regression)**: `THREE.WebGLProgram: Shader Error 0 - VALIDATE_STATUS false — ERROR: 0:170: 'RRTAndODTFit' : function already has a body` in `OutputGradeFxaaShader` (`src/fx/shaders.js:209`). Live screen currently renders **pure black**!
- **Stair Moonlight Invariant (`75` grid points across `z ∈ [-290..115]`, `x ∈ [-28, -14, 0, 14, 28]`)**:
  - West edges `x = -28, -14` and center `x = 0, +14`: **100% moonlit** (`0` west-cliff shadows cast onto treads).
  - East landing edges `(28, 30)` and `(28, -90)` returned `false` due strictly to `guardianLionsEast` (`dist: 10.8m`) and `guardianPedestals` (`dist: 1.72m`) — authentic architectural cover behind the colossal guardian lions.
- **City Moonbeams**: All 5 `city.moonbeams` (`(-2.2, 266)`, `(56, 312.5)`, `(38, 248)`, `(-58, 248)`, `(-112, 432)`) verified `isMoonlit === true` at `y = 1.45`.
- **Audio Module**: `audio` (`src/audio/soundscape.js`) booted cleanly in `4ms` with zero errors.
- **Tripo GLBs (`public/models/`)**: Still empty (`0` `.glb` files).

---

## 2. Round 2 Closure Tracker

| ID | Priority | Target | R2 → R3 Status | Verification Evidence |
|---|---|---|---|---|
| `R2-P0-01` | P0 | `env` | **PARTIAL / REGRESSED** | 2.2MP dynamic scaler pushed 8/11 views to `47–84 FPS` (`city` 38, `stairsBase` 41, `goddess` 42 still `<45`); `@env` merged `OutputPass` at 22:06 (`post.js`) but triggered `RRTAndODTFit` compile error (`R3-P0-01`). |
| `R2-P1-01` | P1 | `coordinator` | **CLOSED** | Updated `VIEWS.hero` (`[130, 360, 1050] -> [-20, 300, -500]`) cleanly frames all 4 acts in both WebGL & `renders/hero.png`. |
| `R2-P1-02` | P1 | `env` | **CLOSED** | Floating rim wedges replaced with grounded columnar basalt cliffs & rock-spine causeway. |
| `R2-P1-03` | P1 | `palace`, `city`, `plaza` | **CLOSED** | West corridor roof glare (`moon`) and pool corner smudge (`plaza`) are completely eliminated. |
| `R2-P1-04` | P1 | `blender` | **CLOSED** | `renders/stairsMid.png` canopies are dark charcoal; `renders/hero.png` palace is cold silver-blue; `renders/plazaTele.png` looks stellar. |
| `R2-P2-01` | P2 | `story`, `blender`, `palace` | **PARTIAL** | Palace under-eave polychrome `斗拱` brackets are now subtly legible in `palace`; `public/models/` still awaits Tripo GLBs. |

---

## 3. Round 3 Prioritized Actionable Findings

### P0 — Blockers

#### `[R3-P0-01]` Live Canvas Black Screen — `RRTAndODTFit` GLSL Redefinition in `OutputGradeFxaaShader`
- **Target**: `env` (`src/fx/shaders.js:209`)
- **Evidence**: At `22:06`, `OutputGradeFxaaShader` introduced `vec3 RRTAndODTFit(vec3 v)`, which collides with Three.js r188's automatically injected `tonemapping_pars_fragment` symbol `RRTAndODTFit`. Console logs `ERROR: 0:170: 'RRTAndODTFit' : function already has a body`, and `take_screenshot` confirms the live WebGL viewport renders completely black.
- **Pass Condition**: Rename `RRTAndODTFit` → `ghRRTAndODTFit` (or remove duplicate definition and use Three.js built-in function) so `OutputGradeFxaaShader` compiles with **0 WebGL errors** and restores full scene rendering across all views.

#### `[R3-P0-02]` Hold ≥ 45 FPS Across All 10 `VIEWS` (incl. `city` 38, `stairsBase` 41, `goddess` 42)
- **Target**: `env` (`src/fx/post.js`, `src/fx/shaders.js`) & `city` (`src/zones/city/*.js`)
- **Evidence**: Under default 2.2MP dynamic resolution, `city` (38 FPS), `stairsBase` (41 FPS), and `goddess` (42 FPS) remained `< 45 FPS` even at `resScale = 0.60–0.65`. With `R3-P0-01` fixed (4-pass `OutputGradeFxaaPass` + `1920px` post-RT cap), re-verify whether all 11 views clear `>= 45 FPS` cleanly without excessive `0.60` softness.
- **Pass Condition**: After fixing `R3-P0-01`, all 10 `VIEWS` + `goddessFace` sustain **`fps >= 45`** at default URL (`2.2MP` policy), and `?dpr=2` beauty metrics are re-verified cleanly.

---

### P1 — High Priority (Visual Regressions & Polish Toward Steam AAA)

#### `[R3-P1-01]` Terrain `rockMaterial` Specular "Cow-Spot" Blotches & Ridge Sparkle Aliasing
- **Target**: `env` (`src/zones/terrain/rockMaterial.js`)
- **Evidence**: In `?view=hero` (valley floor left of city), `?view=overview` (plateau top behind palace), `?view=plaza` (right mountain slope), and `?view=stairsBase` (flanking canyon slopes):
  - `rockMaterial.js:137-140` drops `roughnessFactor` to `0.24–0.28` across `wetVein` (`0.045` scale) patches on flat terrain, producing distracting high-contrast white/silver "cow-spot" specular puddles across the valley floor and plateau.
  - `rockMaterial.js:146-158` applies strong `dFdx/dFdy` screen-space bump (`triGrad * 2.15`) + low roughness (`0.24`) at all distances, causing noisy bright pixel sparkles on distant ridges (`plaza`, `stairsBase`).
- **Pass Condition**: Keep flat valley/plateau roughness matte (`>= 0.68`, restricting wet sheen to steep vertical basalt cliff faces and deep chasms), and fade `dFdx/dFdy` bump strength smoothly with camera distance so flat terrain has zero specular cow-spots and distant ridges are smooth and sparkle-free.

#### `[R3-P1-02]` `stairsMid` East Lower City Washed in Pale Grey Sheen
- **Target**: `city` (`src/zones/city/textures.js`, `src/zones/city/canopies.js`) & `env` (`src/zones/terrain/valleyMist.js`)
- **Evidence**: In Round 3 `?view=stairsMid`, the left (east, `x > 40`) half of `晦城` reads bright pale grey, washing out rooftop contrast compared to Round 2 (`renders/stairsMid.png` nails the desired uniformly dark misty city with warm amber street seams).
- **Pass Condition**: Unify dark roof/cobble albedo & grazing roughness in `city` + soften east-side `valleyMist` brightness so both halves of `晦城` read cohesively dark and atmospheric from `stairsMid`.

#### `[R3-P1-03]` `goddessFace` Front Illumination Regressed Too Dark
- **Target**: `story` (`src/characters/deities.js`)
- **Evidence**: In `?view=goddessFace`, the Moon Goddess's front-facing silk gown and porcelain face now sit noticeably dim (dark indigo-grey front dress against bright backlit halo/train), whereas her back in `?view=goddess` is bright moon-white.
- **Pass Condition**: Restore subtle front/rim lunar bounce on Goddess `robeMat` & `skinMat` so her face, crescent diadem, and front pleated white-silver silk read luminous and ice-pure in `?view=goddessFace`.

---

### P2 — Medium Priority

#### `[R3-P2-01]` Minor Polish: Distant Ridges in `plazaTele.png`, `stairsBase` Left Awning & Tripo GLBs
- **Target**: `env`, `city`, `story`, `blender`
- **Evidence**:
  - `renders/plazaTele.png`: Flanking mountain silhouettes left/right of the palace look slightly smooth/polygonal next to the richly fluted palace roofs.
  - `?view=stairsBase`: Bottom-left watchtower awning/eave catches a flat pale-grey patch.
  - `public/models/`: Still `0` Tripo GLBs landed (`moon_goddess.glb`, `moon_god.glb`, `bearer.glb`, `petrified_1.glb`, `petrified_2.glb`).
- **Pass Condition**: Add subtle micro-ridge detail or atmospheric mist softening to distant `plazaTele` mountains, darken the `stairsBase` corner watchtower awning, and process Tripo GLBs via `prep_tripo.py` once supplied.

---

## 4. Next Review Cycle Focus
Round 4 (`REVIEW_04.md`) will immediately verify closure of the `RRTAndODTFit` black-screen shader error (`R3-P0-01`), measure full `OutputGradeFxaaPass` FPS across all 11 views + `?dpr=2`, and inspect fixes for `rockMaterial` blotchiness (`R3-P1-01`), `stairsMid` east city wash (`R3-P1-02`), and `goddessFace` front lighting (`R3-P1-03`).
