"""Blender pass over the exported animals: tidy them and write the files the game loads.

usage:  python3 tools/blender/refine.py [src_dir] [out_dir]
        (defaults: assets/models-src  ->  public/models)

Runs with the `bpy` module (pip install bpy) or inside Blender:
        blender -b -P tools/blender/refine.py -- [src_dir] [out_dir]

Per animal it
  * imports the .glb from tools/export_glb.py (mesh, skeleton, textures, clips),
  * drops the helper objects the importer adds,
  * makes every clip a looping action of its own and keeps its name,
  * limits skin weights to four bones per vertex and normalises them,
  * re-exports a .glb with WebP textures, vertex colours and every clip,
  * and writes models.json: the shadow size, hover height, chest and eye names the game needs.
Edit the exported file in Blender first (sculpt, repaint, re-rig) and run this on the result:
the game takes whatever is in public/models.
"""
import sys, json, struct, pathlib

import bpy

ROOT = pathlib.Path(__file__).resolve().parents[2]
args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
SRC = pathlib.Path(args[0]) if len(args) > 0 else ROOT / 'assets' / 'models-src'
OUT = pathlib.Path(args[1]) if len(args) > 1 else ROOT / 'public' / 'models'
OUT.mkdir(parents=True, exist_ok=True)


def glb_extras(path):
    """The game's own numbers, stored on the root node of the exported file."""
    data = path.read_bytes()
    n = struct.unpack_from('<I', data, 12)[0]
    j = json.loads(data[20:20 + n])
    for node in j.get('nodes', []):
        if node.get('extras', {}).get('id'):
            return node['extras']
    return {}


def refine(src, dst):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(src))
    # the importer draws each bone with a little sphere object
    for o in list(bpy.data.objects):
        if o.type == 'MESH' and o.name.startswith('Icosphere'):
            bpy.data.objects.remove(o, do_unlink=True)
    tris = 0
    for o in bpy.data.objects:
        if o.type != 'MESH':
            continue
        tris += sum(len(p.vertices) - 2 for p in o.data.polygons)
        o.data.shade_smooth() if hasattr(o.data, 'shade_smooth') else None
        bpy.context.view_layer.objects.active = o
        o.select_set(True)
        if o.vertex_groups:
            bpy.ops.object.vertex_group_limit_total(group_select_mode='ALL', limit=4)
            bpy.ops.object.vertex_group_normalize_all(group_select_mode='ALL', lock_active=False)
        o.select_set(False)
    for a in bpy.data.actions:
        a.use_fake_user = True
        a.use_cyclic = True if hasattr(a, 'use_cyclic') else None
    bpy.ops.export_scene.gltf(
        filepath=str(dst), export_format='GLB', export_yup=True,
        export_image_format='WEBP', export_image_quality=90 if 'export_image_quality' in dir(bpy.types.Scene) else 90,
        export_materials='EXPORT', export_vertex_color='ACTIVE', export_extras=True,
        export_animations=True, export_animation_mode='ACTIONS', export_force_sampling=True,
        export_optimize_animation_size=False, export_skins=True, export_apply=False,
    )
    return tris, len(bpy.data.actions)


meta = {}
for src in sorted(SRC.glob('*.glb')):
    ex = glb_extras(src)
    dst = OUT / src.name
    tris, clips = refine(src, dst)
    meta[src.stem] = {'shadowR': ex.get('shadowR', 0.4), 'hover': ex.get('hover', 0), 'eyes': ex.get('eyes', []), 'chest': ex.get('chest', '')}
    print(f'{src.stem:12s} {tris:6d} tris  {clips} clips  {src.stat().st_size / 1e6:5.2f} -> {dst.stat().st_size / 1e6:5.2f} MB', flush=True)
(OUT / 'models.json').write_text(json.dumps(meta, indent=1))
