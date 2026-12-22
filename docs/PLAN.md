# 广寒 · 月下宫殿 — Art & Build Bible

> Read this whole file before you touch anything. It is the single source of truth for the swarm.
> Coordinator owns this file, `src/main.js`, `src/config/world.js`, `package.json`, `index.html`.

## 1. The picture we are making

A colossal full moon hangs high in a black-blue sky. Beneath it, on a mountain plateau, stands
**广寒宫** — a Tang/Nara-style palace (Chinese structure, Japanese restraint: deep overhanging
eaves, 斗拱 bracket sets, white-stone 须弥座 podiums, blue-black glazed tiles, faded cinnabar
columns gone grey-violet in moonlight). In front of it lies a **vast, empty moon plaza**, paved in
pale stone, lined by **two rows of lit lanterns** burning with *cold* blue-white moon-fire. Nothing
moves there. The mood: **冷清、肃穆、孤寂** — immaculate, silent, inhumanly clean.

A **gigantic grey granite stair (登月阶)**, 64 m wide and ~400 giant steps high, falls from the
plaza down the cliff to the valley. The stair is **fully moonlit**. On it: **hundreds of petrified
people**, frozen mid-climb in desperate, contorted poses — clawing, reaching, crawling, one dragging
another, a mother lifting a child up — denser near the bottom (most die early), thinning towards
the top, and **one** figure frozen with a hand on the very last step.

At the foot of the stair sprawls **晦城 (Hui-cheng), the city of the dim**: an enormous, dark,
ancient city whose streets are roofed over by layered eaves, black lacquered awnings, cloth canopies
and covered bridges, so moonlight barely reaches the ground. Warm, weak amber light leaks from
paper lanterns. Its people wear **deep hooded cloaks and carry lanterns on poles (挑灯)**.

**THE RULE:** *Anyone touched by moonlight for more than one minute turns to stone.* Climbing the
stair takes far longer than a minute. Everyone knows. People still climb.

Inside the palace lives **月神 (the Moon God)** — ancient, seated, unmoving on a throne deep in the
main hall; and on the front edge of the podium stands **月之女神 (the Moon Goddess)** — icy, noble,
pure, gazing down the stair at the stone pilgrims, possibly the reason they climb.

## 2. Signature details (put these in — they make the piece)

| Where | Detail | Owner |
|---|---|---|
| Sky | Moon with real crater/mare texture (procedural), soft halo + 22° ice halo ring, thin cloud bands passing in front of it, slow star twinkle, occasional falling silver **osmanthus (桂花) motes** drifting down from the moon direction | env |
| Sky | Volumetric god-rays from the moon; height fog pooling in the valley so the city sits *under* mist; colour grade: cold blue mids, almost-black shadows, silver highlights | env |
| Terrain | Sheer basalt cliffs either side of the stair cut, with ancient carved reliefs/niches; distant mountain ranges in layered silhouette (水墨 ink-wash depth); a frozen waterfall or dry cascade | env |
| Stair | **The shadow line**: at the foot, a monumental 牌坊 gate (stone, 5 bays) — its shadow is the last safe place. A huge **water/sand clock** at the gate that measures one minute. Stone balustrades with lotus posts; 3 landings each with a pair of colossal guardian statues (stone 狻猊/lions) facing *down*. Weathered, chipped steps; moss only in the cracks. | stairs |
| Stair | **Petrified climbers**: 300–600 instanced statues, ~10–14 distinct procedural poses (see §5), each slightly varied (scale/rotation/lean), stone material with lichen + cracks, a few with dropped lanterns (extinguished) and cloaks blown back, some half-crumbled. Long moon-shadows cast down-slope. | stairs |
| Plaza | Mirror-still **reflecting pool** (月池) on the axis reflecting the moon; the two lantern rows (石灯笼 / 宮灯 hybrid, ~7 m tall) with cold flicker; flagstones with subtle moonlit specular; a giant ancient **月桂 osmanthus tree** off-axis with pale glowing blossoms and **吴刚's axe** embedded in the trunk; a jade-rabbit (玉兔) stone mortar statue; huge bronze incense burner with a thin cold smoke column | plaza |
| Palace | Main hall (重檐庑殿顶, double eaves), two side halls, covered corridors (回廊) wrapping the plaza's far end, a tall pagoda/tower behind, wind bells hanging from eave corners (gently swinging), translucent paper screens with faint cool interior glow, white marble triple podium with carved balustrades and dragon ramp (御路) on the axis | palace |
| City | Thousands of buildings of varied type (houses, shops, temples, a drum tower, walls, watchtowers), crooked alleys, roofed streets, canals with black water, laundry lines, cloth canopies with **holes letting thin deadly moonbeams** fall to the street (a stone figure stands in one of them); warm lantern glow seams; chimney smoke | city |
| City | **Lantern bearers**: hundreds of hooded, cloaked figures moving slowly along streets with swaying pole-lanterns (instanced, animated sway + walk bob, flickering point-light budget via a few real lights + emissive sprites). A procession heading toward the stair gate. | city |
| Story | Petrification mechanic (moon-exposure timer via raycast to the moon), first-person **pilgrim mode**, cinematic **camera tour**, minimal Song-typeface HUD | story |

## 3. Architecture

```
src/main.js              engine shell, module registry, render loop   (coordinator)
src/config/world.js      LAYOUT CONTRACT: zone boxes, moon dir, palette, camera views (coordinator)
src/zones/sky.js         moon, stars, clouds, moon light, halo, motes          (env)
src/zones/terrain.js     valley, plateau, cliffs, far ranges                    (env)
src/fx/post.js           post-processing chain                                  (env)
src/zones/stairs.js      the great stair, gate, landings, balustrades, guardians(stairs)
src/characters/petrified.js  petrified climbers                                 (stairs)
src/zones/plaza.js       moon plaza, lantern rows, pool, tree, props            (plaza)
src/zones/palace.js      palace complex                                         (palace)
src/zones/city.js        dark lower city                                        (city)
src/characters/bearers.js    cloaked lantern bearers                            (city)
src/characters/deities.js    moon god & goddess (placeholders → Tripo GLB)     (story)
src/systems/*.js         gameplay, pilgrim mode, tour, model loader             (story)
src/ui/*                 HUD                                                    (story)
public/models/*.glb      Tripo models dropped here by the user                  (story wires them)
```

Each worker may create **new helper files only inside a subfolder named after itself**, e.g.
`src/zones/palace/roof.js`, `src/zones/city/houses.js`, `src/systems/...` (story). Never edit
another worker's files. If you need something from another zone, ask that worker by name on the board.

### Module contract
```js
export async function build(ctx) {
  // ctx = { THREE, scene, camera, renderer, controls, world, views, moonDir, params,
  //         registry, events, ui, setView, cameraDriver }
  return { group /*Object3D*/, update(dt, t) {}, api: { /* exposed as ctx.registry.<name> */ } };
}
```
- `src/main.js` adds `group` to the scene, calls `update` every frame, exposes `api`.
- Module order: sky → terrain → stairs → petrified → plaza → palace → city → bearers → deities → gameplay.
- **Required APIs:** `ctx.registry.stairs.heightAt(x, z)` (walkable surface height on the stair);
  `ctx.registry.sky.moonLight` (the DirectionalLight); everyone: set `mesh.userData.occluder = true`
  on big solid meshes that should block moonlight for the petrification raycast (roofs, canopies,
  walls, gate). Don't flag tiny props.

### URL flags (shared dev server: http://127.0.0.1:5173)
- `?view=hero|overview|city|street|stairsBase|stairsMid|plaza|palace|goddess|moon`
- `?only=sky,terrain,palace` — build only those modules (fast iteration on your zone)
- `?shot` — hide UI/boot log (for screenshots); `?debug` — keep boot log
- `window.__setView(name)`, `window.__stats` → `{fps, calls, triangles}`, `window.__ctx`, `window.__scene`

## 4. Technical rules (non-negotiable)

1. **Three.js r188 only**, plus anything in `three/examples/jsm/*`. No new npm packages without asking @coordinator.
2. **Everything procedural** (geometry + textures via canvas / shaders / noise). No downloading
   assets from the internet. The only external assets are Tripo GLBs the user drops into `public/models/`.
3. **Performance budget (whole scene, hero view, M-series Mac, 1080p):** ≥ 45 fps, ≤ 1500 draw calls,
   ≤ 8M triangles. Use `InstancedMesh` and `BufferGeometryUtils.mergeGeometries` aggressively —
   repeated things (steps, tiles, brackets, columns, houses, statues, lanterns) must be instanced or merged.
   Per-zone budget: palace ≤ 250 calls, plaza ≤ 150, city ≤ 350, bearers ≤ 60, stairs+petrified ≤ 200,
   sky+terrain ≤ 120, post ≤ 15 passes worth.
4. **Real lights are scarce**: ≤ 12 PointLights scene-wide (story/plaza/city share: plaza 4, city 6, story 2).
   Everything else glows via emissive materials + bloom.
5. The renderer uses `logarithmicDepthBuffer: true`. Custom `ShaderMaterial`s must include
   `#include <logdepthbuf_pars_vertex>` / `<logdepthbuf_vertex>` / `<logdepthbuf_pars_fragment>` /
   `<logdepthbuf_fragment>` chunks (or use `onBeforeCompile` on built-in materials).
6. Shadows: only the moon DirectionalLight casts. Set `castShadow`/`receiveShadow` deliberately.
7. Stay inside your box in `world.js`. Coordinates there are law.
8. Do **not** run `git commit` / `git add` — the coordinator checkpoints the repo. Do not start
   another dev server; the coordinator runs one on :5173 (Vite HMR picks up your edits).
9. Check your work visually (chrome-devtools MCP: navigate to the dev server, `take_screenshot`) from
   at least two views before you post `[done]`, and report `window.__stats` for `?only=<your modules>`.

## 5. Petrified pose list (for procedural statues and for Tripo)
1 clawing upward, chest flat on steps, one arm reaching far · 2 kneeling, both arms raised to the moon ·
3 crawling on all fours, head down · 4 half-standing, mid-stride, one hand on knee · 5 fallen backward,
arm shielding eyes · 6 dragging a second body by the wrist · 7 mother holding child overhead ·
8 two figures, one pushing the other up · 9 curled in a ball under a cloak · 10 reaching back down
to someone · 11 sprinting, cloak streaming · 12 praying prostrate (五体投地) · 13 screaming, hands on face ·
14 the last one: lying on the top step, one hand on the plaza edge.

## 6. Colour / light keys
- Moonlight `#dfe8ff`, ambient sky `#22304f`, fog `#0b1222`, sky `#05070f`.
- Plaza lanterns: cold moon-fire `#bfe3ff` (emissive + bloom), very slow flicker.
- City lanterns: warm `#ff9a4a`, dim, faster flicker — the *only* warm colour in the frame.
- Stone stair `#8a8d93` (moonlit it reads silver-grey), palace marble `#e6ebf0`, roofs `#1a2030`, columns `#5a1414`.
