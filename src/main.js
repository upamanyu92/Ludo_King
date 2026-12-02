// Wires the pieces together: settings, renderer, sound, vibration, dice, UI,
// and the current game.

import { Settings, savedGame } from './settings.js';
import { Renderer } from './render.js';
import { Sound } from './audio.js';
import { Haptics } from './haptics.js';
import { Dice } from './dice.js';
import { UI, SEATS_FOR } from './ui.js';
import { Game } from './game.js';
import { Progress, SYNCED } from './progress.js';
import { playGames } from './playgames.js';
import { getTheme, THEME_IDS, TEAM_IDS, setCustomPack, assignCustomTeams, customOrder, isPackTheme } from './themes.js';
import { loadPack, PACK_IDS } from './pack.js';
import { loadEdits, loadPortraits } from './edits.js';
import { Link, BluetoothTransport, TabTransport, OnlineTransport, relayUrl, isNativeApp } from './net.js';

const canvas = document.getElementById('scene');

const app = {
  settings: new Settings(),
  game: null,
  link: null,
  lastConfig: null,

  init() {
    assignCustomTeams(this.settings.get('teams'));
    this.renderer = new Renderer(canvas);
    this.sound = new Sound(this.settings);
    this.haptics = new Haptics(this.settings);
    this.dice = new Dice();
    this.ui = new UI(this);
    this.renderer.setSlots(document.getElementById('board-slot'), document.getElementById('stage'));
    this.applySettings();
    this.setTheme(THEME_IDS.includes(this.settings.get('theme')) ? this.settings.get('theme') : 'wildlife');
    this.progress = new Progress({ sink: playGames });
    this.settings.onChange((key) => {
      // a preference changed on this phone: it is newer than the cloud's, and is saved there soon
      if (this.started && !this.restoring && SYNCED.includes(key)) {
        this.progress.touchPrefs();
        this.cloudSaveSoon();
      }
      if (key === 'effects' || key === 'speed' || key === 'camera') this.applySettings();
      if (key === 'effects') this.dice.setLook(this.renderer.theme, this.settings.get('effects') !== 'low');
    });
    this.bindInput();
    this.sound.setMusicWanted(true);
    this.ui.show('home');
    this.loadCustomPack();
    this.started = true;
    this.startPlayGames();
  },

  // ------------------------------------------------- Google Play Games ---

  /**
   * Sign in (the plugin does it by itself when it can), and when signed in take what is
   * earned and saved in the Google account. Does nothing on the web or before play/GAMES.md.
   */
  startPlayGames() {
    playGames.onChange((s) => {
      this.ui.syncGames();
      if (s.signedIn && !this.cloudRead) {
        this.cloudRead = true;
        this.cloudRestore();
      }
    });
    playGames.init().then(() => this.ui.syncGames());
  },

  async cloudRestore() {
    const cloud = await playGames.loadSave();
    const news = cloud ? this.progress.merge(cloud) : null;
    this.progress.replay();
    if (news && !(this.game && !this.game.dead)) {
      // this is a new phone, or the cloud's settings are newer: take them, then start afresh
      this.restoring = true;
      let changed = false;
      for (const [k, v] of Object.entries(news.prefs)) {
        if (JSON.stringify(this.settings.get(k)) !== JSON.stringify(v)) {
          this.settings.set(k, v);
          changed = true;
        }
      }
      this.restoring = false;
      this.progress.touchPrefs(news.at);
      if (changed) {
        try {
          window.location.reload();
        } catch {
          /* the new settings apply the next time the game opens */
        }
        return;
      }
    }
    this.cloudSave();
  },

  cloudSaveSoon() {
    clearTimeout(this.cloudTimer);
    this.cloudTimer = setTimeout(() => this.cloudSave(), 4000);
  },

  /** Put the numbers and preferences in the Google account (a no-op when not signed in). */
  cloudSave() {
    if (!playGames.ready || !playGames.state.signedIn) return;
    const prefs = {};
    for (const k of SYNCED) prefs[k] = this.settings.get(k);
    playGames.storeSave(this.progress.snapshot(prefs));
  },

  /**
   * Pick up each hero pack: teams.json and the avatars (including a person's own
   * PNG or WebP files), with the names, quips and gallery portraits saved on this phone.
   */
  async loadCustomPack() {
    await Promise.all(PACK_IDS.map((id) => this.reloadPack(id, false)));
    this.ui.buildRealmPickers();
    this.setTheme(this.settings.get('theme'));
  },

  async reloadPack(id, refresh = true) {
    try {
      setCustomPack(await loadPack(id, loadEdits(id), await loadPortraits(id)), id);
    } catch (err) {
      console.warn(`The ${id} hero pack could not be loaded`, err);
      return;
    }
    if (!refresh) return;
    this.ui.buildRealmPickers();
    this.setTheme(this.settings.get('theme'));
    if (this.ui.screen === 'setup') this.ui.renderSetup();
  },

  /** Choose which team plays in each seat (Custom Hero Teams). */
  applyTeams(order) {
    assignCustomTeams(order);
    this.settings.set('teams', customOrder());
    this.setTheme(this.settings.get('theme'));
  },

  /** Setup screen: give this seat the next team, swapping with the seat that had it. */
  cycleTeam(seat) {
    const order = customOrder();
    const next = TEAM_IDS[(TEAM_IDS.indexOf(order[seat]) + 1) % TEAM_IDS.length];
    const other = order.indexOf(next);
    [order[seat], order[other]] = [order[other], order[seat]];
    this.applyTeams(order);
  },

  applySettings() {
    this.renderer.setQuality(this.settings.get('effects'));
    this.renderer.setCamera(this.settings.get('camera'));
    this.renderer.speed = this.settings.get('speed') === 'fast' ? 1.8 : 1;
  },

  setTheme(id) {
    const theme = getTheme(id);
    this.settings.set('theme', theme.id);
    this.renderer.setTheme(theme.id);
    this.sound.setTheme(theme);
    this.ui.applyTheme(theme);
    this.ui.relayout();
  },

  tapFeedback() {
    this.sound.unlock();
    this.sound.play('tap');
    this.haptics.fire('tap');
  },

  // ------------------------------------------------------------ games ---

  hasSavedGame() {
    const s = savedGame.load();
    return !!(s && s.state && Array.isArray(s.seats) && s.state.phase === 'roll');
  },

  startGame(config, resumeState = null, rot = 0) {
    if (this.game) this.game.stop();
    this.ui.closeAllSheets();
    this.lastConfig = config;
    const game = new Game(this, config, resumeState);
    this.game = game;
    this.renderer.stopParty();
    this.renderer.startGame(game.seats.map((s) => !!s.kind), rot);
    this.renderer.layout(game.state, true);
    this.ui.show('game');
    this.ui.buildPlates(game);
    this.ui.setStatus('');
    this.ui.relayout();
    this.sound.setMusicWanted(true);
    if (game.humans > 0) this.progress.gameStarted({ theme: this.renderer.theme.id });
    game.run().catch((err) => {
      console.error(err);
      this.ui.toast('Something went wrong. Start a new game from the menu.');
    });
    return game;
  },

  newLocalGame() {
    this.startGame({ seats: this.ui.seatsFromSetup(), level: this.settings.get('level') });
  },

  resumeSaved() {
    this.resumeFrom(savedGame.load());
  },

  resumeFrom(s) {
    if (!s || !s.state || !Array.isArray(s.seats) || s.state.phase !== 'roll') return;
    if (s.teams) assignCustomTeams(s.teams);
    if (s.theme) this.setTheme(s.theme);
    this.startGame({ seats: s.seats.map((x) => ({ kind: x.kind })), level: s.level }, s.state);
  },

  playAgain() {
    if (this.link && this.link.open) {
      if (this.link.isHost) this.linkStart();
      return;
    }
    if (this.link) this.dropLink();
    const seats = (this.lastConfig ? this.lastConfig.seats : this.ui.seatsFromSetup()).map((s) => ({ kind: s.kind === 'remote' ? 'cpu' : s.kind }));
    this.startGame({ seats, level: this.lastConfig ? this.lastConfig.level : this.settings.get('level') });
  },

  goHome() {
    if (this.game) this.game.stop();
    this.game = null;
    this.dropLink();
    this.renderer.stopParty();
    this.renderer.fx.clear();
    this.renderer.paused = false;
    this.ui.closeAllSheets();
    this.ui.show('home');
  },

  rollTap() {
    if (this.game && !this.ui.sheetOpen) {
      this.sound.unlock();
      this.game.tapDice();
    }
  },

  /** A sheet opened or closed: pause local games while one is up. */
  onSheets() {
    const inGame = this.ui.screen === 'game' && this.game;
    const blocking = this.ui.sheets.some((id) => id !== 'sheet-result');
    this.renderer.paused = !!(inGame && blocking && !this.game.link);
  },

  // ------------------------------------------------------------- link ---

  openLinkLobby() {
    this.ui.renderLink('menu');
    this.ui.openSheet('sheet-link');
  },

  dropLink() {
    clearTimeout(this.linkAutoTimer);
    this.linkAutoTimer = null;
    const link = this.link;
    this.link = null;
    if (link) link.close().catch(() => {});
  },

  /** Close button or Cancel in the lobby. */
  linkCancel(backToMenu) {
    this.dropLink();
    if (backToMenu) this.ui.renderLink('menu');
    else this.ui.closeSheet('sheet-link');
  },

  /**
   * Open a group link. kind: 'bluetooth' | 'tab' | 'online'.
   * Online takes `how`: 'host' (private room), 'join' (with `code`) or 'quick' (random opponents).
   */
  async linkOpen(role, kind, how = {}) {
    this.dropLink();
    const myName = (this.settings.get('name') || 'Player').slice(0, 14);
    const transport =
      kind === 'tab' ? new TabTransport() : kind === 'online' ? new OnlineTransport(relayUrl(this.settings.get('server'))) : new BluetoothTransport();
    const link = new Link(transport, how.mode === 'quick' ? 'guest' : role, myName);
    this.link = link;
    const mine = () => this.link === link;
    const lobby = () => {
      if (!mine() || this.ui.screen === 'game' || link.closed) return;
      if (link.isHost) {
        if (link.peers.size) this.ui.renderLink('lobby-host', { names: link.names(), code: this.linkCode, auto: this.linkAuto });
        else this.ui.renderLink('hosting', { tab: kind === 'tab', online: kind === 'online', code: this.linkCode });
      } else {
        this.ui.renderLink('lobby-guest', { host: link.peerName, names: link.names(), online: kind === 'online' });
      }
    };
    this.linkCode = null;
    this.linkAuto = false;
    link.on('open', () => {
      this.sound.play('link');
      this.haptics.fire('link');
      lobby();
      // Quick match: the server already picked the players, so the host starts at once.
      if (mine() && link.isHost && this.linkAuto && !this.linkAutoTimer) {
        this.linkAutoTimer = setTimeout(() => {
          this.linkAutoTimer = null;
          if (mine() && this.ui.screen !== 'game') this.linkStart();
        }, 1500);
      }
    });
    link.on('roster', lobby);
    link.on('start', (info) => {
      if (mine() && !link.isHost) this.startLinkGame(link, info);
    });
    link.on('close', (reason) => {
      if (!mine()) return;
      if (this.game && this.game.link === link) {
        this.onLinkLost(this.game, reason);
      } else {
        this.link = null;
        this.ui.renderLink('error', { message: reason });
      }
    });
    if (kind === 'online') {
      transport.on('hosted', ({ code, auto }) => {
        link.role = 'host'; // a quick match only learns its seat at the table from the server
        link.peerName = 'Friend';
        this.linkCode = code;
        this.linkAuto = auto;
        if (mine() && !link.open) this.ui.renderLink(auto ? 'quick' : 'hosting', { online: true, code, waiting: 0 });
      });
      transport.on('queued', ({ waiting }) => mine() && this.ui.renderLink('quick', { waiting }));
      transport.on('fault', ({ message }) => {
        if (!mine()) return;
        this.link = null;
        transport.close().catch(() => {});
        this.sound.play('error');
        this.ui.renderLink('error', { message });
      });
    }
    transport.on('device', (d) => this.ui.addDevice(d));
    transport.on('scanDone', () => this.ui.scanDone());
    try {
      this.ui.renderLink('connecting', { peer: kind === 'tab' ? 'the other tab' : kind === 'online' ? 'the game server' : 'Bluetooth' });
      await transport.init();
      if (!mine()) return;
      if (kind === 'online') {
        if (how.mode === 'quick') {
          this.ui.renderLink('quick', { waiting: 1 });
          await transport.quick(myName);
        } else if (how.mode === 'join') {
          this.ui.renderLink('connecting', { peer: 'room ' + how.code });
          await transport.join(how.code, myName);
        } else {
          await transport.host(myName);
        }
      } else if (role === 'host') {
        await transport.host();
        if (mine() && !link.open) this.ui.renderLink('hosting', { tab: kind === 'tab' });
      } else if (kind === 'tab') {
        await transport.join();
        if (mine() && !link.open) this.ui.renderLink('connecting', { peer: 'the other tab' });
      } else {
        const devices = await transport.devices();
        if (!mine()) return;
        this.ui.renderLink('joining', { devices });
        await transport.scan();
      }
    } catch (err) {
      if (mine()) {
        this.link = null;
        transport.close().catch(() => {});
        this.sound.play('error');
        this.haptics.fire('error');
        this.ui.renderLink('error', { message: (err && err.message) || 'Could not start the connection.' });
      }
    }
  },

  linkScan() {
    if (this.link) this.link.transport.scan().catch(() => {});
  },

  async linkConnect(address, name) {
    const link = this.link;
    if (!link) return;
    this.ui.renderLink('connecting', { peer: name });
    try {
      await link.transport.join(address);
    } catch (err) {
      if (this.link === link) {
        this.link = null;
        link.transport.close().catch(() => {});
        this.ui.renderLink('error', { message: (err && err.message) || `Could not connect to ${name}.` });
      }
    }
  },

  /** Host only: seat everyone who has joined, tell them to begin, then begin. */
  linkStart() {
    const link = this.link;
    if (!link || !link.open || !link.isHost) return;
    const peers = link.peerList();
    if (!peers.length) return;
    link.transport.stopHosting();
    const used = SEATS_FOR[peers.length + 1];
    const names = [null, null, null, null];
    names[used[0]] = link.name;
    peers.forEach((p, i) => (names[used[i + 1]] = p.name));
    peers.forEach((p, i) => {
      // Only team ids and seat numbers travel; every phone draws the pictures itself.
      link.send('start', { seat: used[i + 1], used, names, theme: this.settings.get('theme'), teams: customOrder() }, p.id);
    });
    this.startLinkGame(link, { seat: used[0], used, names, peers });
  },

  /** Begin a linked game. The host passes what it worked out; a guest passes the host's message. */
  startLinkGame(link, info) {
    if (this.game) this.game.stop();
    link.reset();
    const used = Array.isArray(info.used) ? info.used.filter((n) => n >= 0 && n < 4) : [];
    const local = Number.isInteger(info.seat) && used.includes(info.seat) ? info.seat : used[0];
    const seats = [0, 1, 2, 3].map((seat) => {
      if (!used.includes(seat)) return { kind: null };
      const name = info.names && info.names[seat] ? String(info.names[seat]).slice(0, 18) : '';
      if (seat === local) return { kind: 'human', name };
      const peer = info.peers ? info.peers[used.indexOf(seat) - 1] : null;
      return { kind: 'remote', name, peer: peer ? peer.id : undefined };
    });
    if (!link.isHost && isPackTheme(info.theme)) {
      // the host plays a hero theme: use the same theme and the same teams in the same seats
      assignCustomTeams(info.teams);
      this.settings.set('teams', customOrder());
      this.setTheme(info.theme);
    }
    // Each board is turned so that the player's own corner is nearest.
    this.startGame({ seats, level: 'normal', link, local }, null, (4 - local) % 4);
  },

  onLinkLost(game, reason) {
    if (game !== this.game || !game.link) return;
    document.getElementById('lost-text').textContent = `${reason || 'Your friend is no longer connected.'} You can finish this game against the computer.`;
    this.sound.play('error');
    this.haptics.fire('error');
    this.ui.closeSheet('sheet-result');
    this.ui.openSheet('sheet-lost');
  },

  continueAfterLoss() {
    const game = this.game;
    this.dropLink();
    this.ui.closeSheet('sheet-lost');
    if (!game) return;
    if (game.state.phase === 'over') {
      this.lastConfig = { seats: game.seats.map((s) => ({ kind: s.kind === 'remote' ? 'cpu' : s.kind })), level: 'normal' };
      this.playAgain();
      return;
    }
    game.continueAlone();
    this.onSheets();
  },

  // ------------------------------------------------------------ input ---

  bindInput() {
    // Browsers only allow audio to start from a tap, click or key press.
    const unlock = () => this.sound.unlock();
    for (const type of ['pointerdown', 'pointerup', 'click', 'keydown']) window.addEventListener(type, unlock, { passive: true });

    window.addEventListener('pointerdown', (e) => {
      if (this.ui.sheetOpen) return;
      if (e.target.closest('button, input, a, .plate, .sheet')) return;
      const o = canvas.getBoundingClientRect();
      const x = e.clientX - o.left;
      const y = e.clientY - o.top;
      if (this.ui.screen === 'game' && this.game) {
        this.game.tapBoard(x, y);
      } else if (this.ui.screen === 'home') {
        const hit = this.renderer.tapStage(x, y);
        if (hit >= 0) {
          this.sound.play('hop', hit * 2);
          this.haptics.fire('tap');
        }
      }
    });

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        const top = this.ui.sheets[this.ui.sheets.length - 1];
        if (top === 'sheet-settings' || top === 'sheet-rules' || top === 'sheet-pause') this.ui.closeSheet(top);
        else if (top === 'sheet-link') this.linkCancel(false);
        else if (!top && this.ui.screen === 'game') this.ui.openSheet('sheet-pause');
        return;
      }
      if (this.ui.sheetOpen || this.ui.screen !== 'game' || !this.game) return;
      if (e.target instanceof HTMLElement && e.target.closest('input')) return;
      if (e.key === ' ' || e.key === 'Enter') {
        if (this.game.tapDice()) e.preventDefault();
      } else if (e.key >= '1' && e.key <= '4') {
        this.game.keyPick(Number(e.key) - 1);
      }
    });
  },

  /** State handed to the next version of the page when it is republished. */
  snapshot() {
    const g = this.game;
    if (!g || g.link || g.state.phase !== 'roll') return {};
    return { save: { seats: g.seats, level: g.level, state: g.state, theme: this.settings.get('theme'), teams: customOrder() } };
  },
};

function start(data) {
  app.init();
  if (data && data.save) app.resumeFrom(data.save);
}

window.__ludo = app;
const hot = window.claude && window.claude.hot;
if (hot && hot.snapshot) hot.snapshot(() => app.snapshot());
if (hot && hot.ready) hot.ready(start);
else start((hot && hot.data) || {});
