# Dev tool: film a token walking with dice 1, 3, 6 and save a contact sheet.
# usage: python3 tools/gait_strip.py [theme] [seat]
import sys, pathlib
from playwright.sync_api import sync_playwright
from PIL import Image
ROOT = pathlib.Path(__file__).resolve().parent.parent
theme = sys.argv[1] if len(sys.argv) > 1 else 'pirate'
k = 0
seat = int(sys.argv[2]) if len(sys.argv) > 2 else 0
OUT = pathlib.Path('/tmp/ludo'); OUT.mkdir(exist_ok=True)
errors = []
rows = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'])
    pg = b.new_context(viewport={'width': 412, 'height': 915}, device_scale_factor=2, has_touch=True).new_page()
    pg.on('console', lambda m: errors.append(m.text) if m.type == 'error' and 'Failed to load' not in m.text else None)
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.goto((ROOT / 'www' / 'index.html').as_uri()); pg.wait_for_timeout(500)
    pg.evaluate(f"window.__ludo.setTheme('{theme}')")
    pg.click('#btn-play'); pg.click('#btn-start'); pg.wait_for_timeout(600)
    pg.evaluate("window.__ludo.game.stop()")
    for dice in (1, 3, 6):
        pg.evaluate(f"""() => {{ const a = window.__ludo; const st = a.game.state; st.tokens[{seat}] = [2, -1, -1, -1];
          a.renderer.layout(st, true); window.__walk = a.renderer.playWalk({seat}, {k}, 2, 8, null, {dice}); }}""")
        frames = []
        for i in range(6):
            pg.wait_for_timeout(110 if dice < 6 else 70)
            pos = pg.evaluate(f"(() => {{ const r = window.__ludo.renderer; const t = r.tok({seat}, {k}); const [x, y] = r.toPx(t.x, t.y); const o = r.canvas.getBoundingClientRect(); return [x + o.left, y + o.top - r.cell * (t.lift + 0.4)]; }})()")
            f = OUT / f'gait-{dice}-{i}.png'
            pg.screenshot(path=str(f), clip={'x': max(0, pos[0] - 55), 'y': max(0, pos[1] - 50), 'width': 110, 'height': 110})
            frames.append(f)
        pg.wait_for_timeout(1500)
        rows.append(frames)
print('errors', errors)
w = 220
sheet = Image.new('RGB', (w * 6, w * 3), '#222')
for r, fr in enumerate(rows):
    for c, f in enumerate(fr): sheet.paste(Image.open(f), (c * w, r * w))
sheet.save(OUT / f'gait-{theme}-{seat}.png'); print('saved')
