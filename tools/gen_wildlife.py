# Dev tool: renders the 16 Wildlife & Aquatic portraits from the 3D models.
# Run `node tools/gen-wildlife.mjs && npm run build` first, then:
#   python3 tools/gen_wildlife.py
# Writes public/themes/wildlife/avatars/<team>-<n>.png (square; the game crops them round).
import base64, io, json, pathlib
from PIL import Image, ImageDraw, ImageFilter
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
URL = (ROOT / 'www' / 'index.html').as_uri()
PACK = ROOT / 'public' / 'themes' / 'wildlife'
SIZE = 256
GL = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']


def hex_rgb(h):
    h = h.lstrip('#')
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def mix(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def backdrop(primary, accent):
    """A soft radial wash in the team colour, so each face reads against its team."""
    base = hex_rgb(primary)
    light = mix(base, (255, 255, 255), 0.55)
    dark = mix(base, (0, 0, 0), 0.25)
    im = Image.new('RGB', (SIZE, SIZE), dark)
    px = im.load()
    cx, cy = SIZE * 0.5, SIZE * 0.42
    for y in range(SIZE):
        for x in range(SIZE):
            d = min(1.0, ((x - cx) ** 2 + (y - cy) ** 2) ** 0.5 / (SIZE * 0.72))
            px[x, y] = mix(light, dark, d ** 1.3)
    return im


def main():
    data = json.loads((PACK / 'teams.json').read_text())
    (PACK / 'avatars').mkdir(exist_ok=True)
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=GL + ['--no-sandbox'])
        pg = b.new_context(viewport={'width': 412, 'height': 915}, device_scale_factor=1).new_page()
        errors = []
        pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.goto(URL)
        pg.wait_for_timeout(600)
        for team in data['teams']:
            for i, m in enumerate(team['members']):
                url = pg.evaluate(
                    "([a, s]) => { const c = window.__ludo.renderer.shoot(a, s, 0.55); return c ? c.toDataURL('image/png') : null; }",
                    [m['animal'], SIZE * 2],
                )
                if not url:
                    raise SystemExit('WebGL is not available: cannot render ' + m['animal'])
                fg = Image.open(io.BytesIO(base64.b64decode(url.split(',', 1)[1]))).convert('RGBA').resize((SIZE, SIZE), Image.LANCZOS)
                bg = backdrop(team['primaryColor'], team['accentColor']).convert('RGBA')
                # a soft ground shadow under the animal
                sh = Image.new('RGBA', (SIZE, SIZE), (0, 0, 0, 0))
                ImageDraw.Draw(sh).ellipse((SIZE * 0.22, SIZE * 0.78, SIZE * 0.78, SIZE * 0.9), fill=(0, 0, 0, 70))
                bg.alpha_composite(sh.filter(ImageFilter.GaussianBlur(6)))
                bg.alpha_composite(fg)
                out = PACK / 'avatars' / f"{team['teamId']}-{i + 1}.png"
                bg.convert('RGB').save(out, optimize=True)
                print('wrote', out.name, m['animal'])
        b.close()
        for e in errors:
            print('ERR', e)


main()
