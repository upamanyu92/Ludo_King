# Dev tool: play the capture effect of every hero power and save a contact sheet.
# usage: python3 tools/powers.py [theme]
import sys, pathlib
from playwright.sync_api import sync_playwright
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parent.parent
URL = (ROOT / 'www' / 'index.html').as_uri()
OUT = pathlib.Path('/tmp/ludo'); OUT.mkdir(exist_ok=True)
theme = sys.argv[1] if len(sys.argv) > 1 else 'legends'
POWERS = ['lightning', 'web', 'flame', 'blast', 'slash', 'roots', 'psychic', 'venom', 'shock']
errors = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'])
    pg = b.new_context(viewport={'width': 412, 'height': 915}, device_scale_factor=2, has_touch=True).new_page()
    pg.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.goto(URL); pg.wait_for_timeout(500)
    pg.evaluate(f"window.__ludo.setTheme('{theme}')")
    pg.click('#btn-play'); pg.click('#btn-start'); pg.wait_for_timeout(600)
    # stop the game loop from interfering: put tokens in place and fire the effect directly
    pg.evaluate("""() => { const a = window.__ludo; const st = a.game.state;
      st.tokens[0] = [3, 17, 56, -1]; st.tokens[1] = [9, 9, 30, -1]; a.renderer.layout(st, true); }""")
    shots = []
    for pw in POWERS:
        pg.evaluate(f"""() => {{ const a = window.__ludo; a.renderer.fx.clear();
          a.renderer.theme.teams[0].members[1].power = '{pw}';
          a.renderer.playCapture({{ seat: 0, k: 1, at: 17, victims: [{{ seat: 1, k: 2, from: 30 }}] }}); }}""")
        pg.wait_for_timeout(200)
        f = OUT / f'power-{pw}.png'
        pg.screenshot(path=str(f), clip={'x': 40, 'y': 290, 'width': 250, 'height': 260})
        shots.append(f)
        pg.wait_for_timeout(2600)
print('errors:', errors)
ims = [Image.open(f) for f in shots]
w, h = ims[0].size
sheet = Image.new('RGB', (w * 3, h * 3))
for i, im in enumerate(ims): sheet.paste(im, ((i % 3) * w, (i // 3) * h))
sheet = sheet.resize((w * 3 // 2, h * 3 // 2))
sheet.save(OUT / 'powers.png'); print('saved', OUT / 'powers.png')
