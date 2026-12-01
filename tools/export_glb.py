# Dev tool: export every animal as a .glb (mesh, skeleton, textures, animation clips).
# usage: python3 tools/export_glb.py [outdir]   (default: assets/models-src)
# The files are the starting point for Blender (tools/blender/refine.py).
import subprocess, pathlib, base64, sys
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / 'assets' / 'models-src'
OUT.mkdir(parents=True, exist_ok=True)
LAB = pathlib.Path('/tmp/ludo/glb'); LAB.mkdir(parents=True, exist_ok=True)
subprocess.run(['node', 'tools/lab_build.mjs', 'tools/glb_export_entry.js', str(LAB / 'lab.js')], cwd=ROOT, check=True)
(LAB / 'lab.html').write_text('<body><canvas id=c width=64 height=64></canvas><script src="lab.js"></script></body>')
errors = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    pg = b.new_page()
    pg.on('console', lambda m: errors.append(m.text) if m.type in ('error', 'warning') and 'GPU stall' not in m.text else None)
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.goto(f'file://{LAB}/lab.html'); pg.wait_for_function('window.ready')
    ids = pg.evaluate('window.ids')
    for id in ids:
        r = pg.evaluate(f"window.exportAnimal('{id}')")
        data = base64.b64decode(r['b64'])
        (OUT / f'{id}.glb').write_bytes(data)
        print(f'{id:12s} {len(data)/1e6:6.2f} MB  clips {len(r["clips"])}  tracks {r["clips"][0][1]}')
print('errors', errors[:8])
