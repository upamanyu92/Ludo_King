# Dev tool: turn the brand SVGs into Android launcher icons, the Play Store icon,
# the feature graphic and phone screenshots.  usage: node tools/brand/make-assets.mjs && python3 tools/brand/render.py
import pathlib, subprocess, base64, io
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent.parent
B = ROOT / 'tools' / 'brand'
RES = ROOT / 'android/app/src/main/res'
PLAY = ROOT / 'play'; (PLAY / 'screenshots').mkdir(parents=True, exist_ok=True)

def svg_png(svg, size):
    out = subprocess.run(['rsvg-convert', '-w', str(size), '-h', str(size), str(svg)], capture_output=True, check=True).stdout
    return Image.open(io.BytesIO(out)).convert('RGBA')

def mask(im, shape):
    s = im.size[0]; m = Image.new('L', (s * 4, s * 4), 0); d = ImageDraw.Draw(m)
    if shape == 'round': d.ellipse((0, 0, s * 4 - 1, s * 4 - 1), fill=255)
    else: d.rounded_rectangle((0, 0, s * 4 - 1, s * 4 - 1), radius=s * 4 * 0.22, fill=255)
    m = m.resize((s, s), Image.LANCZOS); out = Image.new('RGBA', im.size, (0, 0, 0, 0)); out.paste(im, (0, 0), m); return out

# launcher icons
for dens, legacy, fg in [('mdpi', 48, 108), ('hdpi', 72, 162), ('xhdpi', 96, 216), ('xxhdpi', 144, 324), ('xxxhdpi', 192, 432)]:
    d = RES / f'mipmap-{dens}'
    svg_png(B / 'icon-foreground.svg', fg).save(d / 'ic_launcher_foreground.png')
    full = svg_png(B / 'icon-full.svg', legacy)
    mask(full, 'square').save(d / 'ic_launcher.png')
    mask(full, 'round').save(d / 'ic_launcher_round.png')
(RES / 'values' / 'ic_launcher_background.xml').write_text('<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#1A1250</color>\n</resources>\n')
# Play Store icon: 512 x 512, full bleed, no transparency (Play applies its own corner mask)
svg_png(B / 'icon-full.svg', 512).convert('RGB').save(PLAY / 'icon-512.png')
print('icons done')

def font(name, f): return f"@font-face{{font-family:'{name}';src:url(data:font/woff2;base64,{base64.b64encode(open(ROOT/'node_modules'/f,'rb').read()).decode()})}}"
FONTS = font('Bangers', '@fontsource/bangers/files/bangers-latin-400-normal.woff2') + font('Baloo 2', '@fontsource-variable/baloo-2/files/baloo-2-latin-wght-normal.woff2')

with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--autoplay-policy=no-user-gesture-required'])
    # feature graphic 1024 x 500
    pg = b.new_page(viewport={'width': 1024, 'height': 500})
    pg.set_content(f"<style>{FONTS} body{{margin:0}}</style>" + (B / 'feature.svg').read_text())
    pg.wait_for_timeout(400)
    pg.screenshot(path=str(PLAY / 'feature-graphic-1024x500.png'))
    pg.close()
    # phone screenshots 1080 x 1920 (360 x 640 at 3x)
    ctx = b.new_context(viewport={'width': 360, 'height': 640}, device_scale_factor=3, has_touch=True)
    pg = ctx.new_page(); pg.goto((ROOT / 'www' / 'index.html').as_uri()); pg.wait_for_timeout(700)
    S = PLAY / 'screenshots'
    def shot(n): pg.screenshot(path=str(S / f'{n}.png'))
    PLACE = """() => { const a = window.__ludo; const st = a.game.state;
      st.tokens[0] = [3, 17, 56, -1]; st.tokens[1] = [9, 9, 30, -1]; st.tokens[2] = [22, 52, 54, 56]; st.tokens[3] = [41, 5, -1, -1];
      a.renderer.layout(st, true); a.ui.refreshPlates(a.game); }"""
    pg.evaluate("window.__ludo.setTheme('legends')"); pg.wait_for_timeout(600)
    shot('1-home')
    pg.click('#btn-play'); pg.wait_for_timeout(700); shot('2-choose-your-team')
    pg.click('#btn-start'); pg.wait_for_timeout(700); pg.evaluate(PLACE); pg.wait_for_timeout(500); shot('3-hero-legends-board')
    pg.evaluate("""() => { const a = window.__ludo; a.renderer.theme.teams[0].members[1].power = 'lightning';
      a.renderer.playCapture({ seat: 0, k: 1, at: 17, victims: [{ seat: 1, k: 2, from: 30 }] }); }""")
    pg.wait_for_timeout(260); shot('4-power-capture'); pg.wait_for_timeout(2600)
    for i, th in enumerate(['space', 'pirate']):
        pg.evaluate("window.__ludo.goHome()"); pg.wait_for_timeout(300)
        pg.evaluate(f"window.__ludo.setTheme('{th}')"); pg.wait_for_timeout(400)
        pg.click('#btn-play'); pg.click('#btn-start'); pg.wait_for_timeout(700); pg.evaluate(PLACE); pg.wait_for_timeout(500)
        shot(f'{5 + i}-{th}-realm')
    pg.evaluate("window.__ludo.goHome()"); pg.wait_for_timeout(300)
    pg.click('#btn-settings-home'); pg.wait_for_timeout(500); shot('7-settings')
    b.close()
print('store graphics done')
