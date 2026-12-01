# Dev tool: play the game from a local web server with the .glb animals and photograph it.
# usage: python3 tools/glb_check.py [models|procedural]
import sys, pathlib, subprocess, time
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent
mode = sys.argv[1] if len(sys.argv) > 1 else 'models'
OUT = pathlib.Path('/tmp/ludo/glb'); OUT.mkdir(parents=True, exist_ok=True)
srv = subprocess.Popen(['python3', '-m', 'http.server', '8765', '--directory', str(ROOT / 'www')], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
errors = []
try:
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'])
        ctx = b.new_context(viewport={'width': 412, 'height': 915}, device_scale_factor=2, has_touch=True)
        pg = ctx.new_page()
        pg.on('console', lambda m: errors.append(m.text) if m.type in ('error', 'warning') and 'GPU stall' not in m.text else None)
        pg.on('pageerror', lambda e: errors.append('pageerror ' + str(e)))
        if mode == 'procedural':
            pg.route('**/models/**', lambda r: r.abort())
        pg.goto('http://localhost:8765/index.html'); pg.wait_for_timeout(600)
        pg.click('#btn-play'); pg.click('#btn-start'); pg.wait_for_timeout(1500)
        pg.evaluate("""() => { const a = window.__ludo; const st = a.game.state;
          st.tokens[0] = [3, 17, 56, -1]; st.tokens[1] = [9, 9, 30, -1]; st.tokens[2] = [22, 52, 54, 56]; st.tokens[3] = [41, 5, -1, -1];
          a.renderer.layout(st, true); a.ui.refreshPlates(a.game); }""")
        if mode == 'models': pg.wait_for_function('window.__ludo.renderer.world.models.size >= 16', timeout=60000)
        pg.wait_for_timeout(3000)
        print('models used', pg.evaluate("() => window.__ludo.renderer.world ? window.__ludo.renderer.world.models.size : -1"))
        pg.screenshot(path=str(OUT / f'game-{mode}.png'))
        # a six: the sprint clips and a dance at a safe house
        pg.evaluate("() => { const a = window.__ludo; a.renderer.playWalk && 0; }")
finally:
    srv.terminate()
print('errors', errors[:8])
