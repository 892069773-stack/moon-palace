"""
Shared V2 Blender Asset Pipeline Library — 广寒 · 月下宫殿
==========================================================
Import in any zone asset script (`tools/blender/assets/<zone>/<name>.py`):

    import sys
    from pathlib import Path
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
    from lib import geo, materials, bake, preview
"""

from . import bake, geo, lock, materials, preview
from .lock import acquire_process_blender_lock, blender_exclusive_lock
from .bake import bake_high_to_low, build_baked_pbr_material, configure_bake_cycles, export_asset_glb
from .geo import (
    add_bevel,
    add_subsurf,
    apply_transforms,
    assign_material,
    bake_modifiers,
    boolean_carve,
    chip_edges,
    displace_procedural,
    join_objects,
    lathe_profile,
    make_bevelled_box,
    make_lowpoly_copy,
    mesh_tri_count,
    new_collection,
    normalize_asset,
    radial_array,
    recalc_normals,
    reset_scene,
    shade_smooth_auto,
    smart_uv_unwrap,
    sweep_profile,
)
from .materials import (
    aged_timber,
    bronze_patina,
    cinnabar_lacquer,
    get_material,
    glazed_tile,
    granite,
    hex_rgba,
    plaster,
    qinglv_paint,
    white_marble,
)
from .preview import render_asset_preview

__all__ = [
    "geo",
    "materials",
    "bake",
    "preview",
    "reset_scene",
    "new_collection",
    "assign_material",
    "apply_transforms",
    "bake_modifiers",
    "shade_smooth_auto",
    "recalc_normals",
    "add_bevel",
    "add_subsurf",
    "displace_procedural",
    "boolean_carve",
    "chip_edges",
    "lathe_profile",
    "sweep_profile",
    "make_bevelled_box",
    "radial_array",
    "join_objects",
    "mesh_tri_count",
    "make_lowpoly_copy",
    "smart_uv_unwrap",
    "normalize_asset",
    "granite",
    "white_marble",
    "cinnabar_lacquer",
    "qinglv_paint",
    "glazed_tile",
    "bronze_patina",
    "aged_timber",
    "plaster",
    "get_material",
    "hex_rgba",
    "configure_bake_cycles",
    "bake_high_to_low",
    "build_baked_pbr_material",
    "export_asset_glb",
    "render_asset_preview",
]
