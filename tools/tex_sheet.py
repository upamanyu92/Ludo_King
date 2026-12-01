# Dev tool: bake every texture set and photograph it. usage: python3 tools/tex_sheet.py
import subprocess, pathlib
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = pathlib.Path('/tmp/ludo/tex'); OUT.mkdir(parents=True, exist_ok=True)
subprocess.run(['node', 'tools/lab_build.mjs', 'tools/tex_entry.js', str(OUT / 'lab.js')], cwd=ROOT, check=True)
(OUT / 'lab.html').write_text('<body style="margin:0"><canvas id=c width=1400 height=1000></canvas><script src="lab.js"></script></body>')
errors = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    pg = b.new_page(viewport={'width': 1400, 'height': 1000})
    pg.on('console', lambda m: errors.append(m.text) if m.type in ('error', 'warning') and 'GPU stall' not in m.text else None)
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.goto(f'file://{OUT}/lab.html'); pg.wait_for_function('window.ready')
    print('hdri', pg.evaluate('window.envIsHdri'))
    pg.evaluate("window.flat('gold')"); pg.screenshot(path=str(OUT / 'flat.png'))
    print('bytes', pg.evaluate("window.sheet()")); pg.screenshot(path=str(OUT / 'sheet.png'))
print('errors', errors[:8])
