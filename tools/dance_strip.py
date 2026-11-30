# Dev tool: film a token dancing at home. usage: python3 tools/dance_strip.py [theme]
import sys, pathlib
from playwright.sync_api import sync_playwright
from PIL import Image
ROOT = pathlib.Path(__file__).resolve().parent.parent
theme = sys.argv[1] if len(sys.argv) > 1 else 'pirate'
OUT = pathlib.Path('/tmp/ludo'); OUT.mkdir(exist_ok=True)
errors = []; fr = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'])
    pg = b.new_context(viewport={'width': 412, 'height': 915}, device_scale_factor=2).new_page()
    pg.on('console', lambda m: errors.append(m.text) if m.type == 'error' and 'Failed to load' not in m.text else None)
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.goto((ROOT / 'www' / 'index.html').as_uri()); pg.wait_for_timeout(500)
    pg.evaluate(f"window.__ludo.setTheme('{theme}')")
    pg.click('#btn-play'); pg.click('#btn-start'); pg.wait_for_timeout(600)
    pg.evaluate("window.__ludo.game.stop()")
    pg.evaluate("""() => { const a = window.__ludo; const st = a.game.state; st.tokens[0] = [57, -1, -1, -1];
      a.renderer.layout(st, true); a.renderer.tok(0,0).gait.danceBoost = 2.4; }""")
    for i in range(8):
        pg.wait_for_timeout(300)
        pos = pg.evaluate("(() => { const r = window.__ludo.renderer; const t = r.tok(0,0); const [x, y] = r.toPx(t.x, t.y); const o = r.canvas.getBoundingClientRect(); return [x + o.left, y + o.top - r.cell * (t.lift + 0.3)]; })()")
        f = OUT / f'dance-{i}.png'
        pg.screenshot(path=str(f), clip={'x': max(0, pos[0] - 55), 'y': max(0, pos[1] - 55), 'width': 110, 'height': 110}); fr.append(f)
print('errors', errors)
w = 220; s = Image.new('RGB', (w * 4, w * 2))
for i, f in enumerate(fr): s.paste(Image.open(f), ((i % 4) * w, (i // 4) * w))
s.save(OUT / f'dance-{theme}.png'); print('saved')
