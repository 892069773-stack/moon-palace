# PLAN V2 — Fidelity Overhaul ("加大工程量")

> The user looked at the live scene and rejected it: **modelling is still too rough**. The 4.4/5 internal
> scores were inflated. V1 proved layout, mood, gameplay and performance. V2 is about **detail density**:
> real modelled assets with bevels, carved relief, baked normal/AO maps, and lighting that reveals them.
> Benchmark = close-up frames that could sit next to *Black Myth: Wukong* / *Ghost of Tsushima* screenshots.

## 1. Core change: Blender-authored assets → baked GLB → instanced in Three.js

Procedural `BoxGeometry`/`CylinderGeometry` kits have hit their ceiling. From now on every **hero / repeated
module** is authored as a **Python-generated Blender asset**:

1. **High-poly** in Blender (bevel modifiers, subdivision, boolean carving, displacement from procedural
   textures for chips/erosion/relief, curve-profile mouldings, array modifiers).
2. **Low-poly** game mesh (decimate / retopo-lite, keep silhouette), UV unwrap (smart project or
   lightmap pack), **bake** high→low: normal (OpenGL, +Y), AO, curvature/cavity (packed in ORM:
   R=AO, G=roughness, B=metal), base colour from a procedural Blender material.
3. Export **GLB** (Draco off, meshopt optional) + 2K textures (1K for small props) to
   `public/assets/<zone>/<asset>.glb`.
4. In the zone module, load with `ctx.assets` and **instance** the geometry (InstancedMesh per
   sub-mesh/material). Keep procedural placement logic; swap the geometry.

Polycount guidance (low-poly game mesh): column 2–4k, 斗拱 set 6–10k, roof tile strip 1 m 300–600,
balustrade panel 2–4k, lion 25–40k, lantern 6–10k, house kit piece 3–8k, step block 400–1k.
Total scene budget raised: **≤ 12 M tris, ≤ 1500 draw calls, ≥ 45 fps** at the 2.2 MP default.

## 2. Ownership (new)

| Path | Owner |
|---|---|
| `tools/blender/lib/**` (shared: material library, bevel/carve helpers, bake + export pipeline, CLI) | **blender** |
| `src/assets/**` (runtime `createAssetLibrary(ctx)` → `ctx.assets`) | **blender** |
| `tools/blender/assets/<zone>/**`, `public/assets/<zone>/**` | the zone's owner (palace / plaza / stairs / city / env / story) |
| `src/fx/**` | plaza |
| everything else | unchanged (see PLAN.md §3) |

`ctx.assets` API (blender implements; zones code against it):
```js
const a = await ctx.assets.load('palace/column_a');   // cached; returns { scene, meshes:[{geometry, material, name}], bbox }
const im = ctx.assets.instanced('palace/column_a', matrices, { castShadow:true }); // Group of InstancedMeshes, one per sub-mesh
```
Missing asset → returns `null`; the zone keeps its procedural fallback (never break the scene).

## 3. Asset lists (each zone owner authors these)

- **palace**: carved stone column base 柱础 (lotus/drum), lacquered column with entasis & cracked lacquer,
  full Tang 斗拱 set (柱头/补间/转角), 筒瓦+板瓦 tile strip module with 瓦当/滴水 faces, ridge segments, 鸱吻,
  脊兽 set, lattice door panel (deep relief 格心/裙板), white-marble balustrade panel + 望柱 (carved cloud/lotus),
  螭首 waterspout, 御路 dragon relief slab (displacement), plaque frame.
- **stairs**: 6 granite step-block variants (chipped arrises, worn nosing, pitting), balustrade panel/post,
  guardian lion (Tang, chiselled planes, ≥25k tris — sculpt via displacement layers), 牌坊 column/beam/roof
  modules with carved 雀替 and 额枋 relief, clock.
- **plaza**: stone/bronze palace lantern (pierced bronze lattice, carved stone cap), 鼎 burner with 饕餮 relief,
  玉兔 statue, flagstone tile set (4 bevelled slab variants), balustrade, osmanthus tree (Blender
  geometry-nodes or curve-based trunk with bark displacement + leaf cards).
- **city**: 8–10 house-kit pieces (wall bays with timber frames & plaster, shopfront with shutters, tiled
  roof modules with real tile rows & ridges, balcony, stair, gate tower, bridge), lantern, banner, cart/barrel props.
- **env**: hero cliff/rock modules (columnar basalt clusters, boulders, ledges) with baked detail;
  terrain itself: bake a 4K normal map + 4K detail colour for the near terrain from a Blender
  displaced high-res mesh; pines as proper branch/needle-card trees.
- **story**: throne, deity props; characters still wait for Tripo (see tripo_prompts.md).

## 4. Lighting & rendering upgrade (so the detail actually reads)

- **plaza (fx)**: add GTAO/SSAO (three/examples GTAOPass or a custom half-res GTAO folded into the composite),
  contact-shadow-strength AO on everything; keep ≤ 12 post calls.
- **env (lights)**: a second, TIGHT static shadow light for the hero area (stair top + plaza + palace,
  ~600 m frustum, 4096) in addition to the wide one; PMREM environment map from the night sky
  (for glaze/bronze/marble reflections); retune key/fill so carved relief reads (no flat navy).
- Every asset material: MeshStandardMaterial with **normalMap + aoMap(ORM) + roughnessMap**, correct
  `normalScale`, no flat colours.

## 5. Order of work

1. blender: ship `tools/blender/lib` + `src/assets/loader.js` + one fully worked reference asset
   (`palace/column_a`) end-to-end within the first pass, post the recipe to the board.
2. Zone owners start authoring immediately in parallel using the lib as it lands (they may write their
   own Blender scripts first and adopt the lib after).
3. Swap in assets zone by zone; critic + review panel judge **close-ups at 100% pixels**.
