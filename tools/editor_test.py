# Dev tool: exercise the Customize sheet end to end in headless Chrome, served over http.
# usage: python3 tools/editor_test.py [theme]
import sys, pathlib, threading, http.server, socketserver, functools, io, json
from playwright.sync_api import sync_playwright
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parent.parent
theme = sys.argv[1] if len(sys.argv) > 1 else 'legends'
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a, **k):
        pass
Handler = functools.partial(Quiet, directory=str(ROOT / 'www'))
srv = socketserver.TCPServer(('127.0.0.1', 0), Handler)
port = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = f'http://127.0.0.1:{port}/index.html'

# a wide, non-square test photo: left half red, right half blue
img = Image.new('RGB', (900, 500), (200, 30, 30))
for x in range(450, 900):
    for y in range(500):
        img.putpixel((x, y), (30, 60, 200))
buf = io.BytesIO(); img.save(buf, 'PNG')
PHOTO = pathlib.Path('/tmp/ludo/test-photo.png'); PHOTO.parent.mkdir(exist_ok=True); PHOTO.write_bytes(buf.getvalue())

errors = []
checks = []
def check(name, ok, extra=''):
    checks.append(ok); print(('PASS ' if ok else 'FAIL ') + name + (f'  [{extra}]' if extra and not ok else ''))

IDB_COUNT = """async () => new Promise((res) => { const r = indexedDB.open('ludo-realms', 1);
  r.onsuccess = () => { try { const t = r.result.transaction('portraits'); const q = t.objectStore('portraits').getAllKeys();
    q.onsuccess = () => res(q.result); } catch (e) { res(['err:' + e.message]); } };
  r.onerror = () => res(['err']); })"""

with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'])
    ctx = b.new_context(viewport={'width': 412, 'height': 915}, device_scale_factor=2, has_touch=True)
    pg = ctx.new_page()
    pg.on('console', lambda m: errors.append(m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.goto(URL); pg.wait_for_timeout(800)
    pg.evaluate(f"window.__ludo.setTheme('{theme}')")
    pg.click('#btn-play'); pg.wait_for_timeout(500)

    first_name = pg.evaluate("window.__ludo.renderer.theme.teams[0].members[0].name")
    team_name = pg.evaluate("window.__ludo.renderer.theme.teams[0].name")
    pg.locator('.seat-actions .swap', has_text='Customize').first.click()
    pg.wait_for_timeout(400)
    check('editor sheet opens', pg.evaluate("document.getElementById('sheet-team').classList.contains('open')"))
    check('four hero sections', pg.locator('.ed-hero').count() == 4)
    pg.screenshot(path='/tmp/ludo/editor-open.png')

    # edits
    pg.locator('.ed-field input').first.fill('Rust Crew')
    hero = pg.locator('.ed-hero').first
    hero.locator('.ed-who input[type=text]').fill('Bolt Baron')
    hero.locator('summary').click()
    hero.locator('details input').nth(0).fill('Boom | Pow!')
    hero.locator('.ed-file').set_input_files(str(PHOTO))
    pg.wait_for_function("document.querySelector('.ed-hero .ed-photo img') && document.querySelector('.ed-hero .ed-photo img').src.startsWith('data:image/')", timeout=5000)
    dims = pg.evaluate("(() => { const i = document.querySelector('.ed-hero .ed-photo img'); return [i.naturalWidth, i.naturalHeight, i.src.slice(0, 22)]; })()")
    check('photo cropped to a 256 square', dims[0] == 256 and dims[1] == 256, str(dims))
    # the left of the crop should be red, the right blue (middle square of a 900x500 picture: x 200..700)
    px = pg.evaluate("""(() => { const i = document.querySelector('.ed-hero .ed-photo img'); const c = document.createElement('canvas'); c.width = c.height = 256;
      const g = c.getContext('2d'); g.drawImage(i, 0, 0); return [Array.from(g.getImageData(10, 128, 1, 1).data), Array.from(g.getImageData(245, 128, 1, 1).data)]; })()""")
    check('crop is the middle square (red left, blue right)', px[0][0] > 150 and px[1][2] > 150, str(px))
    pg.screenshot(path='/tmp/ludo/editor-filled.png')
    pg.locator('#team-body .btn.primary').click()
    pg.wait_for_function("!document.getElementById('sheet-team').classList.contains('open')", timeout=5000)
    pg.wait_for_timeout(600)

    st = pg.evaluate("""(() => { const t = window.__ludo.renderer.theme.teams[0]; return { team: t.name, hero: t.members[0].name, six: t.members[0].quips.six, own: t.members[0].ownPhoto, src: t.members[0].img && t.members[0].img.src.slice(0, 15) }; })()""")
    check('team renamed', st['team'] == 'Rust Crew', str(st))
    check('hero renamed', st['hero'] == 'Bolt Baron', str(st))
    check('quips replaced with two lines', st['six'] == ['Boom', 'Pow!'], str(st))
    check('portrait is the gallery picture', st['own'] is True and st['src'].startswith('data:image/'), str(st))
    check('roster shows new name', pg.locator('.seat .name').first.inner_text() == 'Rust Crew')
    keys = pg.evaluate(IDB_COUNT)
    check('portrait saved in IndexedDB', keys == [f'{theme}/{pg.evaluate("window.__ludo.renderer.theme.teams[0].members[0].id")}'], str(keys))
    check('text edits saved in localStorage', 'Bolt Baron' in (pg.evaluate(f"localStorage.getItem('ludo-realms-edits-{theme}')") or ''))
    pg.screenshot(path='/tmp/ludo/editor-saved-setup.png')

    # persists over a reload
    pg.reload(); pg.wait_for_timeout(1200)
    pg.evaluate(f"window.__ludo.setTheme('{theme}')")
    st = pg.evaluate("""(() => { const t = window.__ludo.renderer.theme.teams[0]; return { team: t.name, hero: t.members[0].name, own: t.members[0].ownPhoto }; })()""")
    check('edits survive a reload', st == {'team': 'Rust Crew', 'hero': 'Bolt Baron', 'own': True}, str(st))

    # the edited hero is used in a game: banner name + speech
    pg.click('#btn-play'); pg.click('#btn-start'); pg.wait_for_timeout(700)
    pg.evaluate("""() => { const a = window.__ludo; const st = a.game.state;
      st.tokens[0] = [3, 17, 56, -1]; st.tokens[1] = [9, 9, 30, -1]; a.renderer.layout(st, true);
      a.renderer.playCapture({ seat: 0, k: 0, at: 17, victims: [{ seat: 1, k: 2, from: 30 }] }); }""")
    pg.wait_for_timeout(500)
    pg.screenshot(path='/tmp/ludo/editor-game-banner.png')
    pg.wait_for_timeout(2500)
    pg.evaluate("window.__ludo.goHome()"); pg.wait_for_timeout(500)

    # Original photo, then save: the IndexedDB record goes
    pg.click('#btn-play'); pg.wait_for_timeout(400)
    pg.locator('.seat-actions .swap', has_text='Customize').first.click(); pg.wait_for_timeout(400)
    pg.locator('.ed-hero').first.locator('.ed-btns .swap', has_text='Original').click()
    pg.locator('#team-body .btn.primary').click()
    pg.wait_for_function("!document.getElementById('sheet-team').classList.contains('open')", timeout=5000); pg.wait_for_timeout(600)
    own = pg.evaluate("window.__ludo.renderer.theme.teams[0].members[0].ownPhoto")
    check('original picture is back', own is False)
    check('IndexedDB record deleted', pg.evaluate(IDB_COUNT) == [])
    check('name edit kept', pg.evaluate("window.__ludo.renderer.theme.teams[0].members[0].name") == 'Bolt Baron')

    # Reset team
    pg.locator('.seat-actions .swap', has_text='Customize').first.click(); pg.wait_for_timeout(400)
    reset = pg.locator('#team-body .stack-btns .btn:not(.primary)')
    reset.click(); reset.click()
    pg.wait_for_function("!document.getElementById('sheet-team').classList.contains('open')", timeout=5000); pg.wait_for_timeout(600)
    st = pg.evaluate("""(() => { const t = window.__ludo.renderer.theme.teams[0]; return [t.name, t.members[0].name]; })()""")
    check('reset restores the originals', st == [team_name, first_name], str(st))
    check('no edits left in localStorage', pg.evaluate(f"localStorage.getItem('ludo-realms-edits-{theme}')") is None)

    # a bad file is refused politely
    pg.locator('.seat-actions .swap', has_text='Customize').first.click(); pg.wait_for_timeout(400)
    bad = pathlib.Path('/tmp/ludo/not-a-picture.png'); bad.write_bytes(b'this is not an image')
    pg.locator('.ed-hero').first.locator('.ed-file').set_input_files(str(bad)); pg.wait_for_timeout(700)
    check('a broken picture shows a message', 'picture' in pg.evaluate("document.getElementById('toast').textContent").lower() or 'read' in pg.evaluate("document.getElementById('toast').textContent").lower(), pg.evaluate("document.getElementById('toast').textContent"))
    pg.screenshot(path='/tmp/ludo/editor-bad.png')

print('console errors:', errors)
ok = all(checks) and not errors
print('ALL GOOD' if ok else 'PROBLEMS'); sys.exit(0 if ok else 1)
