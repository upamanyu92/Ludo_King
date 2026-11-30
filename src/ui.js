// Everything in the DOM: screens, player plates, setup, settings, sheets and
// the Bluetooth lobby. Drawing on the canvas belongs to the renderer.

import { THEMES, THEME_IDS, TEAM_IDS, getTheme, customOrder } from './themes.js';
import { HOME_POS } from './board.js';
import { clamp } from './util.js';

const $ = (id) => document.getElementById(id);
const ORDINAL = ['1st', '2nd', '3rd', '4th'];
const LEVEL_LABEL = { easy: 'Easy', normal: 'Normal', hard: 'Hard' };

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (v !== false && v !== null && v !== undefined) node.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children) if (c) node.append(c);
  return node;
}

/** Seats used for 2, 3 and 4 players. Two players sit opposite each other. */
export const SEATS_FOR = { 2: [0, 2], 3: [0, 1, 2], 4: [0, 1, 2, 3] };

export class UI {
  constructor(app) {
    this.app = app;
    this.root = $('app');
    this.status = $('status');
    this.table = $('table');
    this.toastEl = $('toast');
    this.plates = [...document.querySelectorAll('.plate')];
    this.sheets = [];
    this.toastTimer = 0;
    this.buildRealmPickers();
    this.buildSettings();
    this.buildSetup();
    this.bind();
  }

  // ---------------------------------------------------------- screens ---

  get screen() {
    return this.root.dataset.screen;
  }

  show(name) {
    const { renderer } = this.app;
    this.root.dataset.screen = name;
    renderer.scene = name === 'game' ? 'game' : 'menu';
    renderer.clearPortraits();
    if (name === 'setup') this.renderSetup();
    if (name === 'home') $('btn-resume').hidden = !this.app.hasSavedGame();
    this.relayout();
  }

  relayout() {
    this.layoutGame();
    this.app.renderer.resize();
    requestAnimationFrame(() => {
      this.layoutGame();
      this.app.renderer.resize();
    });
  }

  /** Size the board to the space the table has, and pick the plate layout. */
  layoutGame() {
    if (this.screen !== 'game') return;
    const r = this.table.getBoundingClientRect();
    if (r.width < 20 || r.height < 20) return;
    const wide = r.width >= 640 && r.width > r.height * 1.25;
    this.table.classList.toggle('wide', wide);
    let board;
    if (wide) {
      this.table.classList.remove('roomy');
      const plateW = clamp(Math.floor((r.width - r.height - 24) / 2), 150, 240);
      board = Math.min(r.height, r.width - plateW * 2 - 24);
      this.table.style.setProperty('--plate-w', plateW + 'px');
    } else {
      // tall screens get larger plates, faces and dice
      const roomy = r.height - r.width - 104 * 2 - 16 > 30;
      this.table.classList.toggle('roomy', roomy);
      board = Math.min(r.width, r.height - (roomy ? 104 : 82) * 2 - 16);
    }
    this.table.style.setProperty('--board', Math.floor(Math.max(140, board)) + 'px');
  }

  applyTheme(theme) {
    const s = document.documentElement.style;
    const u = theme.ui;
    s.setProperty('--bg0', u.bg[0]);
    s.setProperty('--bg1', u.bg[1]);
    s.setProperty('--ink', u.ink);
    s.setProperty('--soft', u.soft);
    s.setProperty('--panel', u.panel);
    s.setProperty('--edge', u.edge);
    s.setProperty('--accent', u.accent);
    s.setProperty('--accent-ink', u.accentInk);
    s.setProperty('--display', theme.font);
    theme.teams.forEach((tm, i) => s.setProperty('--t' + i, tm.color));
    s.setProperty('--dice-face', theme.dice.face);
    s.setProperty('--dice-edge', theme.dice.edge);
    s.setProperty('--dice-pip', theme.dice.pip);
    s.setProperty('--dice-glow', theme.dice.glow);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', u.bg[0]);
    const line = $('realm-line');
    line.textContent = '';
    line.append(el('b', { text: theme.name }), el('span', { text: theme.blurb }));
    $('realm-blurb').textContent = theme.blurb;
    for (const b of document.querySelectorAll('.realm')) b.setAttribute('aria-pressed', String(b.dataset.theme === theme.id));
    if (this.screen === 'setup') this.renderSetup();
    if (this.screen === 'game' && this.app.game) {
      this.buildPlates(this.app.game);
      this.setTurn(this.app.game, this.app.game.state.turn);
    }
  }

  buildRealmPickers() {
    for (const id of ['realm-strip', 'setup-realms', 'set-realms']) {
      const box = $(id);
      box.textContent = '';
      for (const tid of THEME_IDS) {
        const th = THEMES[tid];
        const dots = el('span', { class: 'dots', 'aria-hidden': 'true' });
        th.teams.forEach((tm) => dots.append(el('i', { style: `background:${tm.color}` })));
        const name = el('span', { class: 'realm-name' }, el('span', { text: th.name, style: `font-family:${th.font}` }), el('span', { class: 'genre', text: th.genre }));
        box.append(el('button', {
          class: 'realm', type: 'button', id: `${id}-${tid}`, 'data-theme': tid, 'aria-pressed': 'false',
          onclick: () => {
            this.app.tapFeedback();
            this.app.setTheme(tid);
          },
        }, dots, name));
      }
    }
  }

  // ------------------------------------------------------------ setup ---

  seg(box, options, current, onPick) {
    box.textContent = '';
    for (const [value, label] of options) {
      box.append(el('button', {
        type: 'button', id: `${box.id}-${value}`, text: label, 'aria-pressed': String(value === current),
        onclick: () => {
          this.app.tapFeedback();
          onPick(value);
        },
      }));
    }
  }

  buildSetup() {
    this.renderSetup();
  }

  renderSetup() {
    const { settings, renderer } = this.app;
    const theme = getTheme(settings.get('theme'));
    const players = clamp(settings.get('players'), 2, 4);
    const cpus = clamp(settings.get('cpus'), 0, players - 1);
    const humans = players - cpus;

    this.seg($('seg-players'), [[2, '2'], [3, '3'], [4, '4']], players, (v) => {
      const keepVsCpu = cpus === players - 1;
      settings.set('players', v);
      settings.set('cpus', keepVsCpu ? v - 1 : Math.min(cpus, v - 1));
      this.renderSetup();
    });
    const cpuOptions = [];
    for (let i = 0; i < players; i++) cpuOptions.push([i, i === 0 ? 'None' : String(i)]);
    this.seg($('seg-cpus'), cpuOptions, cpus, (v) => {
      settings.set('cpus', v);
      this.renderSetup();
    });
    $('cpu-hint').textContent =
      cpus === 0 ? 'Everyone shares this device and takes turns.'
      : humans === 1 ? 'Just you against the computer.'
      : `${humans} people share this device, plus ${cpus} computer ${cpus === 1 ? 'player' : 'players'}.`;

    $('field-level').hidden = cpus === 0;
    this.seg($('seg-level'), Object.entries(LEVEL_LABEL), settings.get('level'), (v) => {
      settings.set('level', v);
      this.renderSetup();
    });

    const used = SEATS_FOR[players];
    const list = $('seat-list');
    list.textContent = '';
    renderer.clearPortraits('setup');
    for (let seat = 0; seat < 4; seat++) {
      const order = used.indexOf(seat);
      const on = order >= 0;
      const human = on && order < humans;
      const role = !on ? 'Not playing' : human ? (humans === 1 ? 'You' : `Player ${order + 1}`) : 'Computer';
      const team = theme.teams[seat];
      const face = el('canvas', { class: 'face', style: `--team:${team.shades.light}`, 'aria-hidden': 'true' });
      const who = el('span', { class: 'who' }, el('span', { class: 'name', text: team.name }), el('span', { class: 'role', text: role }));
      if (!team.custom) {
        list.append(el('li', { class: 'seat' + (on ? '' : ' off') }, face, who));
      } else {
        // Custom Hero Teams: show the four heroes of the team and let a player pick another team
        const roster = el('span', { class: 'roster', 'aria-label': `${team.name} team: ${team.members.map((m) => m.name).join(', ')}` });
        for (const m of team.members) {
          roster.append(m.img ? el('img', { class: 'mini', src: m.img.src, alt: '', title: `${m.name}, ${m.role}`, style: `--team:${team.color}` })
            : el('i', { class: 'mini', title: m.name, text: m.name[0], style: `--team:${team.color}` }));
        }
        const swap = on ? el('button', {
          class: 'swap', type: 'button', text: 'Change team', 'aria-label': `Change the team for ${role}`,
          onclick: () => {
            this.app.tapFeedback();
            this.app.cycleTeam(seat);
          },
        }) : null;
        list.append(el('li', { class: 'seat custom' + (on ? '' : ' off') }, face, who, roster, swap));
      }
      if (this.screen === 'setup') renderer.addPortrait(face, seat, 'setup');
    }
  }

  /** The seat list for a local game, from the setup choices. */
  seatsFromSetup() {
    const { settings } = this.app;
    const players = clamp(settings.get('players'), 2, 4);
    const cpus = clamp(settings.get('cpus'), 0, players - 1);
    const used = SEATS_FOR[players];
    return [0, 1, 2, 3].map((seat) => {
      const order = used.indexOf(seat);
      if (order < 0) return { kind: null };
      return { kind: order < players - cpus ? 'human' : 'cpu' };
    });
  }

  // ------------------------------------------------------------- game ---

  seatOfCorner(corner) {
    return (corner - this.app.renderer.rot + 4) % 4;
  }

  plateOf(seat) {
    const corner = this.app.renderer.cornerOf(seat);
    return this.plates.find((p) => Number(p.dataset.corner) === corner);
  }

  roleText(game, seat) {
    const s = game.seats[seat];
    const rank = game.state.ranking.indexOf(seat);
    if (rank >= 0) return `Finished ${ORDINAL[rank]}`;
    if (s.kind === 'cpu') return 'Computer';
    if (s.kind === 'remote') return s.name || 'Friend';
    if (game.isYou(seat)) return 'You';
    const order = game.seats.filter((x, i) => x.kind === 'human' && i <= seat).length;
    return `Player ${order}`;
  }

  buildPlates(game) {
    const { renderer } = this.app;
    renderer.clearPortraits('game');
    for (const plate of this.plates) {
      const seat = this.seatOfCorner(Number(plate.dataset.corner));
      const s = game.seats[seat];
      plate.textContent = '';
      plate.className = 'plate' + (plate.dataset.corner === '2' || plate.dataset.corner === '3' ? ' right' : '');
      if (!s.kind) {
        plate.classList.add('empty');
        continue;
      }
      const team = renderer.theme.teams[seat];
      plate.style.setProperty('--team', team.color);
      plate.dataset.seat = String(seat);
      if (s.kind === 'human') plate.classList.add('human');
      const face = el('canvas', { class: 'face', style: `--team:${team.shades.light}`, 'aria-hidden': 'true' });
      const pips = el('span', { class: 'pips', 'aria-hidden': 'true' });
      for (let i = 0; i < 4; i++) pips.append(el('i'));
      plate.append(el('span', { class: 'head' }, el('span', { class: 'name', text: team.name }), el('span', { class: 'role' })), face,
        el('span', { class: 'info' }, pips),
        el('span', { class: 'dice-slot' }));
      renderer.addPortrait(face, seat, 'game');
    }
    this.refreshPlates(game);
  }

  refreshPlates(game) {
    for (const plate of this.plates) {
      if (plate.classList.contains('empty')) continue;
      const seat = Number(plate.dataset.seat);
      const home = game.state.tokens[seat].filter((p) => p === HOME_POS).length;
      plate.querySelectorAll('.pips i').forEach((dot, i) => dot.classList.toggle('on', i < home));
      plate.querySelector('.role').textContent = this.roleText(game, seat);
      plate.classList.toggle('done', game.state.ranking.includes(seat));
    }
  }

  setTurn(game, seat) {
    for (const plate of this.plates) {
      const on = !plate.classList.contains('empty') && Number(plate.dataset.seat) === seat && game.state.phase !== 'over';
      plate.classList.toggle('active', on);
      if (on) this.app.dice.mount(plate.querySelector('.dice-slot'));
    }
  }

  setStatus(text) {
    this.status.textContent = text;
  }

  toast(text) {
    this.toastEl.textContent = text;
    this.toastEl.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toastEl.classList.remove('show'), 2400);
  }

  showResult(game, ranking) {
    const { renderer } = this.app;
    const winner = ranking[0];
    $('result-title').textContent = game.isYou(winner) ? 'You win!' : `${game.name(winner)} wins!`;
    const list = $('podium');
    list.textContent = '';
    renderer.clearPortraits('result');
    const faces = [];
    ranking.forEach((seat, i) => {
      const team = renderer.theme.teams[seat];
      const face = el('canvas', { class: 'face', style: `--team:${team.shades.light}`, 'aria-hidden': 'true' });
      faces.push([face, seat, i]);
      const s = game.seats[seat];
      const role = s.kind === 'cpu' ? 'Computer' : s.kind === 'remote' ? s.name || 'Friend' : game.isYou(seat) ? 'You' : 'Player';
      list.append(el('li', {}, el('span', { class: 'rank', text: ORDINAL[i] }), face,
        el('span', { class: 'name', text: team.name }), el('span', { class: 'role', text: role })));
    });
    const again = $('btn-again');
    const guest = game.link && !game.link.isHost;
    again.disabled = !!guest;
    again.textContent = guest ? 'Waiting for the host to restart' : 'Play again';
    this.openSheet('sheet-result');
    for (const [face, seat, i] of faces) {
      const p = renderer.addPortrait(face, seat, 'result');
      p.mood = i === 0 ? 'cheer' : i === ranking.length - 1 ? 'sad' : 'idle';
      p.moodT = 600;
    }
  }

  // ----------------------------------------------------------- sheets ---

  openSheet(id) {
    const sheet = $(id);
    if (sheet.classList.contains('open')) return;
    sheet.classList.add('open');
    this.sheets.push(id);
    const focus = sheet.querySelector('.btn.primary, [data-close], button');
    if (focus) focus.focus({ preventScroll: true });
    this.app.onSheets();
  }

  closeSheet(id) {
    const sheet = $(id);
    if (!sheet.classList.contains('open')) return;
    sheet.classList.remove('open');
    this.sheets = this.sheets.filter((s) => s !== id);
    if (id === 'sheet-result') this.app.renderer.clearPortraits('result');
    this.app.onSheets();
  }

  closeAllSheets() {
    for (const id of [...this.sheets]) this.closeSheet(id);
  }

  get sheetOpen() {
    return this.sheets.length > 0;
  }

  // --------------------------------------------------------- settings ---

  buildSettings() {
    const { settings } = this.app;
    const switches = { 'set-sound': 'sound', 'set-music': 'music', 'set-haptics': 'haptics', 'set-chatter': 'chatter', 'set-auto': 'autoMove' };
    for (const [id, key] of Object.entries(switches)) {
      const sw = $(id);
      sw.setAttribute('aria-checked', String(!!settings.get(key)));
      sw.addEventListener('click', () => {
        const next = !settings.get(key);
        settings.set(key, next);
        sw.setAttribute('aria-checked', String(next));
        this.app.sound.unlock();
        this.app.tapFeedback();
      });
    }
    const vol = $('set-volume');
    vol.value = String(Math.round(settings.get('volume') * 100));
    vol.addEventListener('input', () => settings.set('volume', Number(vol.value) / 100));
    vol.addEventListener('change', () => this.app.sound.play('six'));
    const effects = () => this.seg($('set-effects'), [['high', 'High'], ['low', 'Low']], settings.get('effects'), (v) => {
      settings.set('effects', v);
      effects();
    });
    effects();
    const speed = () => this.seg($('set-speed'), [['normal', 'Normal'], ['fast', 'Fast']], settings.get('speed'), (v) => {
      settings.set('speed', v);
      speed();
    });
    speed();
    $('haptics-note').hidden = this.app.haptics.supported;
  }

  // ------------------------------------------------------ link lobby ---

  /** Draw one state of the Bluetooth lobby. */
  renderLink(view, data = {}) {
    const body = $('link-body');
    const app = this.app;
    this.linkView = view;
    body.textContent = '';
    const wait = (text) => el('p', { class: 'waiting' }, el('span', { class: 'spinner', 'aria-hidden': 'true' }), el('span', { text }));
    const hint = (text) => el('p', { class: 'hint', text });
    const btn = (text, onclick, cls = 'btn', id) => el('button', { class: cls, type: 'button', text, onclick, id });

    const roster = (names, theme) => {
      const used = SEATS_FOR[clamp(names.length, 2, 4)] || [];
      const list = el('ul', { class: 'devices roster-list', id: 'lobby-roster' });
      names.forEach((n, i) => {
        const team = theme && used[i] !== undefined ? theme.teams[used[i]] : null;
        list.append(el('li', { class: 'lobby-seat', style: team ? `--team:${team.color}` : '' },
          el('span', { class: 'swatch', 'aria-hidden': 'true' }), el('span', { class: 'who' }, n || 'Player', team ? el('small', { text: team.name }) : null)));
      });
      return list;
    };

    if (view === 'menu') {
      const name = el('input', { type: 'text', id: 'link-name', maxlength: '14', placeholder: 'Your name', value: app.settings.get('name') || '', autocomplete: 'off' });
      name.addEventListener('input', () => app.settings.set('name', name.value.trim()));
      body.append(
        hint('Up to four phones, one board. Turn Bluetooth on and open Ludo Realms on every phone. One of you hosts and up to three friends join.'),
        el('label', { for: 'link-name', class: 'hint', text: 'Name shown to your friends' }), name,
        el('div', { class: 'pair' },
          btn('Host a game', () => app.linkOpen('host', 'bluetooth'), 'btn primary', 'btn-link-host'),
          btn('Join a game', () => app.linkOpen('guest', 'bluetooth'), 'btn', 'btn-link-join')));
    } else if (view === 'web') {
      body.append(
        hint('Bluetooth play needs the Android app. A web browser cannot open a Bluetooth connection between phones.'),
        hint('Build the app from the android folder of the project, or download the APK that the project builds on GitHub. Then choose Bluetooth game on every phone.'),
        hint('You can try the same group link here between up to four tabs of this browser: host in one tab and join from the others.'),
        el('div', { class: 'pair' },
          btn('Host in this tab', () => app.linkOpen('host', 'tab'), 'btn', 'btn-tab-host'),
          btn('Join from this tab', () => app.linkOpen('guest', 'tab'), 'btn', 'btn-tab-join')));
    } else if (view === 'hosting') {
      body.append(wait('Waiting for friends to join.'),
        hint(data.tab ? 'Open this page in up to three more tabs and choose Join from this tab.' : 'Your phone is visible to nearby phones for two minutes. Ask your friends to choose Join a game.'),
        btn('Cancel', () => app.linkCancel(true)));
    } else if (view === 'joining') {
      const list = el('ul', { class: 'devices', id: 'device-list' });
      this.deviceList = list;
      this.deviceSeen = new Set();
      body.append(hint('Pick the host\'s phone. Phones you have paired with before are listed first.'), list,
        el('p', { class: 'waiting', id: 'scan-wait' }, el('span', { class: 'spinner', 'aria-hidden': 'true' }), el('span', { text: 'Looking for nearby phones.' })),
        el('div', { class: 'pair' }, btn('Search again', () => app.linkScan(), 'btn', 'btn-scan'), btn('Cancel', () => app.linkCancel(true))));
      for (const d of data.devices || []) this.addDevice(d, true);
    } else if (view === 'connecting') {
      body.append(wait(`Connecting to ${data.peer}.`), btn('Cancel', () => app.linkCancel(true)));
    } else if (view === 'lobby-host') {
      const names = data.names || [];
      const room = names.length < 4;
      body.append(hint(`${names.length} of 4 players are here.${room ? ' Up to ' + (4 - names.length) + ' more can still join, or start now.' : ' The table is full.'}`),
        roster(names, app.renderer.theme),
        btn('Start the game', () => app.linkStart(), 'btn primary big', 'btn-link-start'),
        btn('Disconnect', () => app.linkCancel(true)));
    } else if (view === 'lobby-guest') {
      const names = data.names && data.names.length ? data.names : [data.host, app.settings.get('name') || 'You'];
      body.append(wait(`Connected to ${data.host}. Waiting for them to start.`),
        roster(names, null),
        btn('Disconnect', () => app.linkCancel(true)));
    } else if (view === 'error') {
      body.append(el('p', { class: 'waiting' }, el('span', { text: data.message || 'Something went wrong.' })),
        btn('Back', () => app.linkCancel(true), 'btn primary'));
    }
  }

  addDevice(d, paired = false) {
    if (!this.deviceList || this.linkView !== 'joining' || !d || !d.address || this.deviceSeen.has(d.address)) return;
    this.deviceSeen.add(d.address);
    const b = el('button', { class: 'btn', type: 'button', onclick: () => this.app.linkConnect(d.address, d.name || d.address) },
      d.name || 'Unnamed phone', el('small', { text: paired ? 'Paired' : 'Nearby' }));
    this.deviceList.append(el('li', {}, b));
  }

  scanDone() {
    const w = $('scan-wait');
    if (w) w.hidden = true;
  }

  // --------------------------------------------------------- bindings ---

  bind() {
    const app = this.app;
    const on = (id, fn) => $(id).addEventListener('click', () => {
      app.tapFeedback();
      fn();
    });
    on('btn-play', () => this.show('setup'));
    on('btn-resume', () => app.resumeSaved());
    on('btn-rules', () => this.openSheet('sheet-rules'));
    on('btn-link', () => app.openLinkLobby());
    on('btn-settings-home', () => this.openSheet('sheet-settings'));
    on('btn-settings-game', () => this.openSheet('sheet-settings'));
    on('btn-setup-back', () => this.show('home'));
    on('btn-start', () => app.newLocalGame());
    on('btn-pause', () => this.openSheet('sheet-pause'));
    on('btn-resume-game', () => this.closeSheet('sheet-pause'));
    on('btn-pause-settings', () => this.openSheet('sheet-settings'));
    on('btn-pause-rules', () => this.openSheet('sheet-rules'));
    on('btn-quit', () => app.goHome());
    on('btn-again', () => app.playAgain());
    on('btn-home', () => app.goHome());
    on('btn-link-close', () => app.linkCancel(false));
    on('btn-lost-cpu', () => app.continueAfterLoss());
    on('btn-lost-home', () => app.goHome());

    for (const b of document.querySelectorAll('[data-close]')) {
      b.addEventListener('click', () => {
        app.tapFeedback();
        this.closeSheet(b.closest('.sheet').id);
      });
    }
    // tapping the dimmed backdrop closes sheets that are safe to dismiss
    for (const id of ['sheet-settings', 'sheet-rules', 'sheet-pause']) {
      $(id).addEventListener('pointerdown', (e) => {
        if (e.target === e.currentTarget) this.closeSheet(id);
      });
    }
    for (const plate of this.plates) {
      plate.addEventListener('click', () => {
        if (plate.classList.contains('active')) app.rollTap();
      });
    }
    window.addEventListener('resize', () => this.relayout());
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => this.relayout()).observe(document.body);
  }
}
