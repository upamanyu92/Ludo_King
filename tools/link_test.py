# Dev tool: play a whole group game between N browser tabs (the tab transport
# stands in for Bluetooth), check every tab ends with the same board, play a
# rematch, then drop one player mid-game and check the game carries on.
# usage: python3 tools/link_test.py [players=4] [theme=custom]
import sys, pathlib, functools, http.server, threading
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
N = int(sys.argv[1]) if len(sys.argv) > 1 else 4
THEME = sys.argv[2] if len(sys.argv) > 2 else 'custom'
OUT = pathlib.Path('/tmp/ludo'); OUT.mkdir(exist_ok=True)

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a, **k):
        pass
    def log_error(self, *a, **k):
        pass
handler = functools.partial(Quiet, directory=str(ROOT / 'www'))
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 8766), handler)
threading.Thread(target=srv.serve_forever, daemon=True).start()

errors = []
PROBE = """() => {
  const a = window.__ludo; const g = a.game; if (!g) return { phase: 'none', sheets: '' };
  const p = g.pending;
  const out = { phase: g.state.phase, pending: p ? p.type : null, turns: g.state.turnCount, sheets: a.ui.sheets.join(','), sum: JSON.stringify(g.state.tokens), turn: g.state.turn, local: g.local, kinds: g.seats.map(s => s.kind) };
  if (p && p.type === 'move') {
    const k = g.state.moves[0]; const tk = a.renderer.tok(g.state.turn, k);
    const [x, y] = a.renderer.toPx(tk.x, tk.y); const o = a.renderer.canvas.getBoundingClientRect();
    out.x = x + o.left; out.y = y + o.top - a.renderer.cell * 0.2;
  }
  return out;
}"""

def drive(pages, until, limit=30000):
    for i in range(limit):
        infos = [q.evaluate(PROBE) for q in pages]
        if until(infos):
            return infos
        for q, info in zip(pages, infos):
            if info['pending'] == 'roll':
                q.click('#dice')
            elif info['pending'] == 'move':
                q.mouse.click(info['x'], info['y'])
        pages[0].wait_for_timeout(30)
    return [q.evaluate(PROBE) for q in pages]

with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox', '--autoplay-policy=no-user-gesture-required'])
    ctx = b.new_context(viewport={'width': 412, 'height': 915}, device_scale_factor=1, has_touch=True)
    pages = []
    for i in range(N):
        q = ctx.new_page()
        q.on('console', lambda m, i=i: errors.append(f'p{i} console: ' + m.text) if m.type == 'error' and 'Failed to load resource' not in m.text else None)
        q.on('pageerror', lambda e, i=i: errors.append(f'p{i} pageerror: ' + str(e)))
        q.goto('http://127.0.0.1:8766/index.html')
        q.wait_for_timeout(500)
        q.evaluate("() => { const a = window.__ludo; a.settings.set('sound', false); a.settings.set('music', false); a.settings.set('autoMove', true); a.settings.set('name', 'P' + Math.floor(Math.random()*90+10)); }")
        pages.append(q)
    host, guests = pages[0], pages[1:]
    host.evaluate(f"() => window.__ludo.setTheme('{THEME}')")
    # guests start on a different realm: the host's custom teams must carry over
    for g in guests:
        g.evaluate("() => window.__ludo.setTheme('pirate')")
    host.click('#btn-link'); host.click('#btn-tab-host'); host.wait_for_timeout(300)
    for i, g in enumerate(guests):
        g.click('#btn-link'); g.click('#btn-tab-join')
        host.wait_for_function(f"() => document.querySelectorAll('#lobby-roster li').length === {i + 2}", timeout=6000)
    guests[0].wait_for_timeout(400)
    print('host lobby :', host.evaluate("() => [...document.querySelectorAll('#lobby-roster li')].map(li => li.textContent)"))
    print('guest lobby:', guests[-1].evaluate("() => [...document.querySelectorAll('#lobby-roster li')].map(li => li.textContent)"))
    host.screenshot(path=str(OUT / 'link4-lobby-host.png'))
    host.click('#btn-link-start')
    host.wait_for_timeout(900)
    for q in pages:
        q.evaluate("() => { window.__ludo.renderer.speed = 30; }")
    print('themes     :', [q.evaluate("() => window.__ludo.settings.get('theme')") for q in pages])
    print('team names :', [q.evaluate("() => window.__ludo.renderer.theme.teams.map(t => t.name).join('/')") for q in pages][:2])
    print('seats      :', [q.evaluate("() => window.__ludo.game.local") for q in pages])
    print('kinds host :', host.evaluate("() => window.__ludo.game.seats.map(s => s.kind)"))
    print('rot        :', [q.evaluate("() => window.__ludo.renderer.rot") for q in pages])

    def all_over(infos):
        return all(i['phase'] == 'over' and 'sheet-result' in i['sheets'] for i in infos)
    shot = {'done': False}
    def until(infos):
        if not shot['done'] and infos[0]['turns'] and infos[0]['turns'] > 25:
            shot['done'] = True
            for i, q in enumerate(pages):
                q.screenshot(path=str(OUT / f'link4-mid-{i}.png'))
        return all_over(infos)
    # after a few dozen real turns, move everyone close to the end (the same edit on every tab)
    drive(pages, lambda infos: bool(infos[0]['turns']) and infos[0]['turns'] >= 40, 3000)
    for q in pages:
        q.evaluate("""() => { const a = window.__ludo; const st = a.game.state;
          [[56, 56, 55, 40], [56, 56, 56, 44], [56, 56, 56, 47], [56, 56, 56, 30]].forEach((t, i) => { if (st.active[i]) st.tokens[i] = t; });
          a.renderer.layout(st, true); }""")
    infos = drive(pages, until)
    print('after game1: phases', [i['phase'] for i in infos], 'turns', [i['turns'] for i in infos])
    print('  states equal:', len({i['sum'] for i in infos}) == 1)
    print('  rankings    :', [q.evaluate("() => window.__ludo.game.state.ranking.join('')") for q in pages])

    # rematch
    host.click('#btn-again'); host.wait_for_timeout(800)
    infos = [q.evaluate(PROBE) for q in pages]
    print('rematch    :', [i['phase'] for i in infos], [i['sheets'] for i in infos])

    # play a little, then the last guest leaves mid-game
    drive(pages, lambda infos: bool(infos[0]["turns"]) and infos[0]["turns"] >= 12, 600)
    leaver = pages[-1]; rest = pages[:-1]
    leaver.click('#btn-pause'); leaver.click('#btn-quit')
    host.wait_for_timeout(800)
    print('after a guest left:')
    print('  host kinds :', host.evaluate("() => window.__ludo.game.seats.map(s => s.kind)"))
    print('  guest kinds:', [q.evaluate("() => window.__ludo.game.seats.map(s => s.kind)") for q in rest[1:]])
    print('  host sheets:', host.evaluate("() => window.__ludo.ui.sheets.join(',')"))
    host.screenshot(path=str(OUT / 'link4-after-drop.png'))
    # move everyone close to the end (the same edit on every tab) so the game finishes quickly
    for q in rest:
        q.evaluate("""() => { const a = window.__ludo; const st = a.game.state;
          [[56, 56, 56, 40], [56, 56, 56, 44], [56, 56, 56, 47], [-1, -1, -1, -1]].forEach((t, i) => { if (st.active[i]) st.tokens[i] = t; });
          a.renderer.layout(st, true); }""")
    infos = drive(rest, all_over, 6000)
    print('after game2: phases', [i['phase'] for i in infos], 'turns', [i['turns'] for i in infos])
    print('  states equal:', len({i['sum'] for i in infos}) == 1)
    print('  rankings    :', [q.evaluate("() => window.__ludo.game.state.ranking.join('')") for q in rest])
    srv.shutdown()
    for e in errors:
        print('ERR', e)
    b.close()
