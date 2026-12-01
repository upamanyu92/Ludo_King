# Dev tool: photograph the .glb animals next to the code-built ones (idle, walk, sprint, dance). usage: python3 tools/glb_anim.py
import subprocess, pathlib, time
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent
LAB = pathlib.Path('/tmp/ludo/glb'); LAB.mkdir(parents=True, exist_ok=True)
subprocess.run(['node', 'tools/lab_build.mjs', 'tools/glb_anim_entry.js', str(ROOT / 'www' / 'lab.js')], cwd=ROOT, check=True)
(ROOT / 'www' / 'lab.html').write_text('<body style="margin:0"><canvas id=c width=1600 height=900></canvas><script src="lab.js"></script></body>')
srv = subprocess.Popen(['python3', '-m', 'http.server', '8766', '--directory', str(ROOT / 'www')], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
errors = []
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
        pg = b.new_page(viewport={'width': 1600, 'height': 900})
        pg.on('console', lambda m: errors.append(m.text) if m.type in ('error', 'warning') and 'GPU stall' not in m.text else None)
        pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.goto('http://localhost:8766/lab.html'); pg.wait_for_timeout(500)
        print('models', pg.evaluate('window.run()'))
        pg.screenshot(path=str(LAB / 'anim.png'))
finally:
    srv.terminate()
    for f in ('lab.js', 'lab.html'):
        (ROOT / 'www' / f).unlink(missing_ok=True)
print('errors', errors[:6])
