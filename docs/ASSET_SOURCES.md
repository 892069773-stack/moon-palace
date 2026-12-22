# External Asset Sources & Licenses — 广寒 · 月下宫殿

All third-party photorealistic PBR texture sets and HDRI environment maps in `public/textures/pbr/` are sourced from **Poly Haven** under the **CC0 1.0 Universal (Public Domain)** license.

## Poly Haven CC0 Real-Scanned PBR Texture Kits (`public/textures/pbr/`) & Night HDRI

- **Generator Script**: `tools/fetch_polyhaven.py`
- **Channel Convention**: `diff.webp` (sRGB Albedo), `nor.webp` (Linear Tangent-Space OpenGL `+Y`, unit-renormalized), `rough.webp` (Linear ARM: `R=AO`, `G=Roughness`, `B=Metalness` — works directly as Three.js `roughnessMap` + `aoMap`).
- **Total Disk Size**: `3.08 MB` (`3157 KB`) across 7 shared PBR kits + 1K Night HDRI.
- **Total Estimated GPU VRAM**: **`32.00 MB`** (RGBA8+mipmaps for all 21 shared PBR maps + ~4.0 MB PMREM cubemap; within `<= 35 MB` budget).

| Slot | Poly Haven Asset | Resolution | Disk (KB) | Est. VRAM (MB) | License | Attribution URL | Intended Scene Usage |
|---|---|---:|---:|---:|---|---|---|
| `granite` | `granite_tile_02` (Granite Tile 02) | `512×512` (from `1k`) | 137.4 | 4.00 | CC0 1.0 | https://polyhaven.com/a/granite_tile_02 | Great Stair granite treads, landings & Moon Plaza flagstones |
| `marble` | `marble_01` (Marble 01) | `512×512` (from `1k`) | 47.4 | 4.00 | CC0 1.0 | https://polyhaven.com/a/marble_01 | Palace Hanbaiyu white marble podium, balustrades & carved reliefs |
| `cliff` | `cliff_side` (Cliff Side) | `512×512` (from `1k`) | 259.3 | 4.00 | CC0 1.0 | https://polyhaven.com/a/cliff_side | Flanking basalt mountain cliffs, escarpment & stair rock-spine causeway |
| `roof` | `grey_roof_tiles_02` (Grey Roof Tiles 02) | `512×512` (from `1k`) | 193.0 | 4.00 | CC0 1.0 | https://polyhaven.com/a/grey_roof_tiles_02 | Palace glazed roof tiles & Lower City dark slate roofs |
| `wood` | `wood_planks_grey` (Wood Planks Grey) | `512×512` (from `1k`) | 169.3 | 4.00 | CC0 1.0 | https://polyhaven.com/a/wood_planks_grey | Ancient weathered timber beams, city shopfronts & canopies |
| `cobble` | `cobblestone_floor_001` (Cobblestone Floor 001) | `512×512` (from `1k`) | 288.0 | 4.00 | CC0 1.0 | https://polyhaven.com/a/cobblestone_floor_001 | Dark Lower City (晦城) cobblestone avenues, alleys & forecourt |
| `moss_rock` | `lichen_rock` (Lichen Rock) | `512×512` (from `1k`) | 358.7 | 4.00 | CC0 1.0 | https://polyhaven.com/a/lichen_rock | Petrified statues, weathered stone micro-relief & cliff frost/lichen breakup |
| `night_sky` | `dikhololo_night` (Dikhololo Night) | `1k` `.hdr` (PMREM) | 1704.2 | 4.00 | CC0 1.0 | https://polyhaven.com/a/dikhololo_night | Nocturnal starry sky HDRI blended with directional Moon peak for PMREM IBL |
