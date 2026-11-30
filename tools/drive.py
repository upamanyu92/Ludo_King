# Dev tool: drive the built game in headless Chrome and save screenshots.
# usage: python3 tools/drive.py <scenario> [theme] [width] [height]
import sys, pathlib
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
URL = (ROOT / 'www' / 'index.html').as_uri()
OUT = pathlib.Path('/tmp/ludo')
OUT.mkdir(exist_ok=True)

scenario = sys.argv[1] if len(sys.argv) > 1 else 'home'
theme = sys.argv[2] if len(sys.argv) > 2 else 'space'
W = int(sys.argv[3]) if len(sys.argv) > 3 else 412
H = int(sys.argv[4]) if len(sys.argv) > 4 else 915

errors = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--autoplay-policy=no-user-gesture-required'])
    ctx = b.new_context(viewport={'width': W, 'height': H}, device_scale_factor=2, has_touch=True)
    pg = ctx.new_page()
    pg.on('console', lambda m: errors.append('console: ' + m.text) if m.type == 'error' else None)
    pg.on('pageerror', lambda e: errors.append('pageerror: ' + str(e)))
    pg.goto(URL)
    pg.wait_for_timeout(500)
    pg.evaluate(f"window.__ludo.setTheme('{theme}')")
    pg.wait_for_timeout(700)

    def shot(name):
        pg.screenshot(path=str(OUT / f'{name}.png'))
        print('saved', OUT / f'{name}.png')

    if scenario == 'home':
        shot(f'home-{theme}')
    elif scenario == 'setup':
        pg.click('#btn-play')
        pg.wait_for_timeout(600)
        shot(f'setup-{theme}')
    elif scenario == 'game':
        # one person against three computers; play a few turns by script
        pg.click('#btn-play')
        pg.click('#btn-start')
        pg.wait_for_timeout(900)
        shot(f'game-start-{theme}')
        pg.evaluate("""() => {
          const a = window.__ludo; const st = a.game.state;
          st.tokens[0] = [3, 17, 56, -1]; st.tokens[1] = [9, 9, 30, -1]; st.tokens[2] = [22, 52, 54, 56]; st.tokens[3] = [41, 5, -1, -1];
          a.renderer.layout(st, true); a.ui.refreshPlates(a.game);
        }""")
        pg.wait_for_timeout(500)
        shot(f'game-mid-{theme}')
    elif scenario == 'capture':
        pg.click('#btn-play')
        pg.click('#btn-start')
        pg.wait_for_timeout(600)
        pg.evaluate("""() => {
          const a = window.__ludo; const g = a.game; const st = g.state;
          st.tokens[0] = [3, 17, 56, -1]; st.tokens[1] = [9, 9, 30, -1]; st.tokens[2] = [22, 52, 54, 56]; st.tokens[3] = [41, 5, -1, -1];
          a.renderer.layout(st, true);
          a.renderer.playCapture({ seat: 0, k: 1, at: 17, victims: [{ seat: 1, k: 2, from: 30 }] });
          a.renderer.say(0, 1, 'Target down!');
        }""")
        pg.wait_for_timeout(430)
        shot(f'capture-{theme}')
    elif scenario == 'settings':
        pg.click('#btn-settings-home')
        pg.wait_for_timeout(500)
        shot(f'settings-{theme}')
    elif scenario == 'link':
        pg.click('#btn-link')
        pg.wait_for_timeout(500)
        shot(f'link-{theme}')
    elif scenario == 'pick':
        # stop at a human choice with several movable tokens
        pg.click('#btn-play')
        pg.click('#btn-start')
        pg.wait_for_timeout(600)
        pg.evaluate("""() => {
          const a = window.__ludo; const g = a.game; const st = g.state;
          st.tokens[0] = [3, 17, 40, -1]; st.tokens[1] = [9, 9, 30, -1]; st.tokens[2] = [22, 52, 54, 56]; st.tokens[3] = [41, 5, -1, -1];
          st.turn = 0; st.phase = 'move'; st.dice = 6; st.moves = [0, 1, 2, 3];
          a.renderer.layout(st, true);
          a.renderer.setMovable(0, st.moves, st);
          a.dice.roll(6, 10);
          a.ui.setStatus('Pick a token to move 6.');
        }""")
        pg.wait_for_timeout(500)
        shot(f'pick-{theme}')
    elif scenario == 'auto':
        # four computer players at high speed, played to the end
        pg.evaluate("""() => {
          const a = window.__ludo;
          a.settings.set('sound', false);
          a.startGame({ seats: [{kind:'cpu'},{kind:'cpu'},{kind:'cpu'},{kind:'cpu'}], level: 'hard' });
          a.renderer.speed = 40;
        }""")
        for i in range(400):
            pg.wait_for_timeout(500)
            st = pg.evaluate("() => ({ phase: window.__ludo.game.state.phase, turns: window.__ludo.game.state.turnCount, sheet: window.__ludo.ui.sheets.join(',') })")
            if i % 20 == 0:
                print(st)
            if i == 12:
                shot(f'auto-mid-{theme}')
            if st['phase'] == 'over' and 'sheet-result' in st['sheet']:
                break
        print('final', st, pg.evaluate("() => window.__ludo.game.state.ranking"))
        pg.wait_for_timeout(600)
        shot(f'auto-result-{theme}')
    elif scenario == 'human':
        # one person against one computer, driven by real taps
        pg.evaluate("""() => {
          const a = window.__ludo;
          a.settings.set('players', 2); a.settings.set('cpus', 1); a.settings.set('autoMove', false);
        }""")
        pg.click('#btn-play')
        pg.click('#btn-start')
        pg.evaluate("() => { window.__ludo.renderer.speed = 30; }")
        taps = 0
        for i in range(1500):
            info = pg.evaluate("""() => {
              const a = window.__ludo; const g = a.game; const p = g.pending;
              const out = { phase: g.state.phase, pending: p ? p.type : null, turns: g.state.turnCount, sheets: a.ui.sheets.join(',') };
              if (p && p.type === 'move') {
                const k = g.state.moves[Math.floor(Math.random() * g.state.moves.length)];
                const tk = a.renderer.tok(g.state.turn, k);
                const [x, y] = a.renderer.toPx(tk.x, tk.y);
                const o = a.renderer.canvas.getBoundingClientRect();
                out.x = x + o.left; out.y = y + o.top - a.renderer.cell * 0.2;
              }
              return out;
            }""")
            if info['phase'] == 'over' and 'sheet-result' in info['sheets']:
                break
            if info['pending'] == 'roll':
                pg.click('#dice')
                taps += 1
            elif info['pending'] == 'move':
                pg.mouse.click(info['x'], info['y'])
                taps += 1
            pg.wait_for_timeout(60)
        print('final', info, 'taps', taps, pg.evaluate("() => window.__ludo.game.state.ranking"))
        pg.wait_for_timeout(500)
        shot(f'human-result-{theme}')
        pg.click('#btn-again')
        pg.wait_for_timeout(500)
        print('after again:', pg.evaluate("() => ({ screen: window.__ludo.ui.screen, phase: window.__ludo.game.state.phase, sheets: window.__ludo.ui.sheets.join(',') })"))
        pg.click('#btn-pause')
        pg.wait_for_timeout(300)
        shot(f'pause-{theme}')
        pg.click('#btn-quit')
        pg.wait_for_timeout(400)
        print('after quit:', pg.evaluate("() => ({ screen: window.__ludo.ui.screen, game: !!window.__ludo.game, resume: !document.getElementById('btn-resume').hidden })"))
    elif scenario == 'sound':
        # call every sound directly so a broken one throws instead of being swallowed
        pg.mouse.click(200, 300)
        res = pg.evaluate("""async () => {
          const a = window.__ludo; a.sound.unlock();
          const names = ['tap','roll','land','six','exit','capture','home','finish','lose','turn','noMove','burn','link','error'];
          const out = { state: a.sound.ctx && a.sound.ctx.state, failed: [] };
          for (const id of ['space','wizard','pirate','hero']) {
            a.setTheme(id);
            for (const n of names) { try { a.sound[n](); } catch (e) { out.failed.push(id + ':' + n + ':' + e.message); } }
            for (let i = 0; i < 8; i++) { try { a.sound.hop(i); } catch (e) { out.failed.push(id + ':hop:' + e.message); } }
            try { for (let s = 0; s < 64; s++) a.sound.musicStep(s, 0.1 + s * 0.01, 0.2, a.sound.theme.music); } catch (e) { out.failed.push(id + ':music:' + e.message); }
          }
          a.sound.setMusicWanted(true);
          await new Promise(r => setTimeout(r, 700));
          out.musicTimer = !!a.sound.musicTimer; out.step = a.sound.step;
          const pats = ['tap','roll','land','hop','exit','capture','hit','home','six','turn','burn','win','lose','error','link'];
          out.haptics = a.haptics.supported;
          for (const n of pats) { try { a.haptics.fire(n); } catch (e) { out.failed.push('haptic:' + n + ':' + e.message); } }
          return out;
        }""")
        print(res)
    elif scenario == 'link2':
        # two tabs linked through the tab transport; both sides driven by taps
        import http.server, threading, functools
        handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(ROOT / 'www'))
        handler.log_message = lambda *a, **k: None
        srv = http.server.ThreadingHTTPServer(('127.0.0.1', 8765), handler)
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        pages = []
        for i in range(2):
            q = ctx.new_page()
            q.on('console', lambda m, i=i: errors.append(f'p{i} console: ' + m.text) if m.type == 'error' else None)
            q.on('pageerror', lambda e, i=i: errors.append(f'p{i} pageerror: ' + str(e)))
            q.goto('http://127.0.0.1:8765/index.html')
            q.wait_for_timeout(400)
            q.evaluate("() => { window.__ludo.settings.set('sound', false); window.__ludo.settings.set('autoMove', true); }")
            pages.append(q)
        host, guest = pages
        guest.evaluate("() => window.__ludo.setTheme('pirate')")
        host.click('#btn-link'); host.click('#btn-tab-host')
        host.wait_for_timeout(300)
        guest.click('#btn-link'); guest.click('#btn-tab-join')
        host.wait_for_selector('#btn-link-start', timeout=5000)
        guest.wait_for_timeout(300)
        guest.screenshot(path=str(OUT / 'link-lobby-guest.png'))
        host.click('#btn-link-start')
        host.wait_for_timeout(600)
        for q in pages:
            q.evaluate("() => { window.__ludo.renderer.speed = 30; }")
        probe = """() => {
          const a = window.__ludo; const g = a.game; const p = g.pending;
          const out = { phase: g.state.phase, pending: p ? p.type : null, turns: g.state.turnCount, sheets: a.ui.sheets.join(','), sum: JSON.stringify(g.state.tokens) };
          if (p && p.type === 'move') {
            const k = g.state.moves[0]; const tk = a.renderer.tok(g.state.turn, k);
            const [x, y] = a.renderer.toPx(tk.x, tk.y); const o = a.renderer.canvas.getBoundingClientRect();
            out.x = x + o.left; out.y = y + o.top - a.renderer.cell * 0.2;
          }
          return out;
        }"""
        shot_done = False
        for i in range(2500):
            done = 0
            for q in pages:
                info = q.evaluate(probe)
                if info['phase'] == 'over' and 'sheet-result' in info['sheets']:
                    done += 1
                elif info['pending'] == 'roll':
                    q.click('#dice')
                elif info['pending'] == 'move':
                    q.mouse.click(info['x'], info['y'])
            if i == 150 and not shot_done:
                host.screenshot(path=str(OUT / 'link-host-mid.png'))
                guest.screenshot(path=str(OUT / 'link-guest-mid.png'))
                shot_done = True
            if done == 2:
                break
            host.wait_for_timeout(40)
        hi = host.evaluate(probe); gi = guest.evaluate(probe)
        print('host ', hi['phase'], hi['turns'], hi['sheets'], host.evaluate("() => window.__ludo.game.state.ranking"))
        print('guest', gi['phase'], gi['turns'], gi['sheets'], guest.evaluate("() => window.__ludo.game.state.ranking"))
        print('states equal:', hi['sum'] == gi['sum'])
        # rematch from the host, then the guest leaves mid-game
        host.click('#btn-again')
        host.wait_for_timeout(700)
        print('rematch:', host.evaluate("() => window.__ludo.game.state.phase"), guest.evaluate("() => ({ phase: window.__ludo.game.state.phase, sheets: window.__ludo.ui.sheets.join(',') })"))
        guest.click('#btn-pause'); guest.click('#btn-quit')
        host.wait_for_timeout(700)
        print('host after guest left:', host.evaluate("() => window.__ludo.ui.sheets.join(',')"), '|', host.evaluate("() => document.getElementById('lost-text').textContent"))
        host.click('#btn-lost-cpu')
        host.wait_for_timeout(400)
        print('host continues:', host.evaluate("() => ({ kinds: window.__ludo.game.seats.map(s => s.kind), link: !!window.__ludo.game.link, running: window.__ludo.game.running, sheets: window.__ludo.ui.sheets.join(',') })"))
        srv.shutdown()
    for e in errors:
        print('ERR', e)
    b.close()
