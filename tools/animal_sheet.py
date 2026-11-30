# Dev tool: render every animal in a grid. usage: python3 tools/animal_sheet.py [idle|walk|run|dance|side] [t]
import sys, subprocess, pathlib
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent
pose = sys.argv[1] if len(sys.argv) > 1 else 'idle'
t = float(sys.argv[2]) if len(sys.argv) > 2 else 1.0
OUT = pathlib.Path('/tmp/ludo/sheet'); OUT.mkdir(parents=True, exist_ok=True)
subprocess.run(['npx', 'esbuild', 'tools/animal_sheet_entry.js', '--bundle', '--format=iife', f'--outfile={OUT}/sheet.js', '--log-level=error'], cwd=ROOT, check=True)
(OUT / 'sheet.html').write_text('<body style="margin:0"><canvas id=c></canvas><script src="sheet.js"></script></body>')
errors = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    pg = b.new_page(viewport={'width': 1000, 'height': 1000})
    pg.on('console', lambda m: errors.append(m.text) if m.type in ('error', 'warning') else None)
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.goto(f'file://{OUT}/sheet.html?pose={pose}'); pg.wait_for_function('window.ready')
    pg.evaluate(f'window.render({t})')
    pg.screenshot(path=str(OUT / f'{pose}.png'))
print('errors', errors[:6]); print(OUT / f'{pose}.png')
