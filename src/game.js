// One match from first roll to results. Runs as an async loop: each turn
// waits for a roll (tap, computer, or linked player), shows it, waits for a
// move, then plays the resulting events as animation, sound and vibration.

import * as E from './engine.js';
import { chooseMove } from './ai.js';
import { savedGame } from './settings.js';
import { pick } from './util.js';
import { customOrder } from './themes.js';
import { animalOf } from './gait.js';

function rollDie() {
  try {
    const a = new Uint32Array(1);
    crypto.getRandomValues(a);
    return 1 + (a[0] % 6);
  } catch {
    return 1 + Math.floor(Math.random() * 6);
  }
}

const ORDINAL = ['1st', '2nd', '3rd', '4th'];

export class Game {
  /**
   * config: { seats: [{ kind, name, peer }], level, link, local }
   *   kind  - 'human' | 'cpu' | 'remote' | null (empty seat)
   *   peer  - host only: the friend who plays a 'remote' seat
   *   link  - a Link for games with friends on other phones, otherwise null
   *   local - this device's seat in a linked game
   * In a linked game the host is in charge: it rolls every die (computer
   * players' too) and plays the computer's moves, and tells everyone.
   */
  constructor(app, config, resumeState = null) {
    this.app = app;
    this.seats = config.seats;
    this.level = config.level || 'normal';
    this.link = config.link || null;
    this.local = config.local ?? -1;
    this.state = resumeState || E.createState(this.seats.map((s) => !!s.kind));
    this.dead = false;
    this.pending = null;
    this.lastSeat = -1;
    this.humans = this.seats.filter((s) => s.kind === 'human').length;
    this.hadPeople = this.seats.some((s) => s.kind === 'human' || s.kind === 'remote');
    // what the people on this phone do, for the achievements (progress.js)
    this.sixRun = 0;
    this.tokensLost = 0;
    this.resumed = !!resumeState;
    if (this.link) {
      const offs = [
        this.link.on('resync', (m) => {
          if (this.link && this.link.isHost) this.link.send('state', { s: this.state }, m.from);
        }),
      ];
      if (this.link.isHost) {
        offs.push(this.link.on('peerlost', (info) => this.peerLost(info)));
      } else {
        offs.push(this.link.on('drop', (m) => this.seatDropped(m.seat)));
      }
      this.offResync = () => offs.forEach((off) => off());
    }
  }

  /** Seats are named after the current realm's characters. */
  name(seat) {
    return this.app.renderer.theme.teams[seat].name;
  }

  /** The name of one token's character; the team name for the built-in realms. */
  charName(seat, k) {
    const team = this.app.renderer.theme.teams[seat];
    return team.custom ? team.members[k].name : team.name;
  }

  get custom() {
    return !!this.app.renderer.theme.teams[0].custom;
  }

  isYou(seat) {
    if (this.link) return seat === this.local;
    return this.humans === 1 && this.seats[seat].kind === 'human';
  }

  label(seat) {
    return this.isYou(seat) ? 'You' : this.name(seat);
  }

  // ------------------------------------------------------------ input ---

  waitFor(type) {
    return new Promise((resolve) => {
      this.pending = {
        type,
        resolve: (v) => {
          this.pending = null;
          resolve(v);
        },
      };
    });
  }

  /** The dice or the active player's plate was tapped. */
  tapDice() {
    if (this.pending && this.pending.type === 'roll') {
      this.pending.resolve(true);
      return true;
    }
    return false;
  }

  /** The board was tapped at canvas coordinates (x, y). */
  tapBoard(x, y) {
    if (!this.pending || this.pending.type !== 'move') return false;
    const k = this.app.renderer.pick(x, y);
    if (k < 0) return false;
    this.pending.resolve(k);
    return true;
  }

  /** Pick the n-th movable token from the keyboard (n starts at 0). */
  keyPick(n) {
    if (!this.pending || this.pending.type !== 'move') return false;
    const ks = this.state.moves;
    if (n < 0 || n >= ks.length) return false;
    this.pending.resolve(ks[n]);
    return true;
  }

  stop() {
    this.dead = true;
    if (this.offResync) this.offResync();
    if (this.pending) this.pending.resolve(null);
    this.app.renderer.setMovable(-1, null);
    this.app.renderer.tweens.flush();
  }

  // ------------------------------------------------------------- loop ---

  async run() {
    this.running = true;
    while (!this.dead && this.state.phase !== 'over') {
      try {
        await this.turn();
      } catch (err) {
        if (this.dead) {
          this.running = false;
          return;
        }
        // A friend dropped while we waited for them: the seat is now the computer's. Go again.
        if (err && err.message === 'peerlost') continue;
        this.running = false;
        if (err && (err.message === 'closed' || err.message === 'reset')) {
          this.app.onLinkLost(this);
          return;
        }
        throw err;
      }
    }
    this.running = false;
    if (!this.dead) await this.finish();
  }

  /** Host: a friend left. A computer player takes their seat for everyone. */
  peerLost({ peer, name }) {
    this.seats.forEach((s, seat) => {
      if (s.kind === 'remote' && s.peer === peer) {
        s.kind = 'cpu';
        if (this.link) this.link.send('drop', { seat });
        this.afterDrop(s.name || name);
      }
    });
  }

  /** Guest: the host says a friend left. */
  seatDropped(seat) {
    const s = this.seats[seat];
    if (!s || s.kind !== 'remote') return;
    s.kind = 'cpu';
    this.afterDrop(s.name);
  }

  afterDrop(name) {
    this.app.ui.toast(`${name || 'A friend'} left. The computer takes over.`);
    this.app.ui.refreshPlates(this);
    if (this.state.phase !== 'over') this.app.ui.setTurn(this, this.state.turn);
  }

  /** Carry on against the computer after a linked player has left. */
  continueAlone() {
    for (const s of this.seats) if (s.kind === 'remote') s.kind = 'cpu';
    if (this.offResync) this.offResync();
    this.link = null;
    this.humans = this.seats.filter((s) => s.kind === 'human').length;
    this.app.ui.buildPlates(this);
    this.app.ui.setTurn(this, this.state.turn);
    if (!this.running) this.run();
  }

  async turn() {
    const { renderer, ui } = this.app;
    const st = this.state;
    const seat = st.turn;
    const kind = this.seats[seat].kind;
    this.beginTurn(seat);

    if (st.phase === 'roll') {
      const value = await this.obtainRoll(seat, kind);
      if (this.dead) return;
      const res = E.roll(st, value);
      if (kind === 'human') {
        this.sixRun = value === 6 ? this.sixRun + 1 : 0;
        this.app.progress.rolled(this.sixRun);
      }
      await this.showRoll(seat, value, res);
      if (this.dead) return;
      if (!res.moves.length) {
        await this.afterAction();
        return;
      }
    }

    const k = await this.obtainMove(seat, this.seats[seat].kind, st.moves);
    if (this.dead) return;
    if (st.dice === 6 && this.custom) this.quip(seat, k, 'six', 0.8);
    const out = E.move(st, k);
    await this.animate(out.events);
    if (this.dead) return;
    renderer.layout(st);
    ui.refreshPlates(this);
    await this.afterAction();
  }

  beginTurn(seat) {
    const { renderer, ui, sound, dice } = this.app;
    renderer.activeSeat = seat;
    ui.setTurn(this, seat);
    dice.setState('idle');
    if (seat !== this.lastSeat) {
      if (this.lastSeat >= 0) sound.play('turn');
      this.lastSeat = seat;
    }
  }

  async obtainRoll(seat, kind) {
    const { renderer, ui, dice, haptics } = this.app;
    if (kind === 'human') {
      ui.setStatus(this.isYou(seat) ? 'Your turn. Tap the dice.' : `${this.name(seat)}, tap the dice.`);
      dice.setState('ready');
      haptics.fire('turn');
      const ok = await this.waitFor('roll');
      if (ok === null) return 0;
      dice.setState('rolling');
      const link = this.link; // read after the wait: the link may have dropped
      if (link && !link.isHost) {
        link.send('rollReq');
        return (await link.expect('roll')).v;
      }
      const v = rollDie();
      if (link) link.send('roll', { v });
      return v;
    }
    const link = this.link;
    if (kind === 'cpu') {
      ui.setStatus(`${this.name(seat)} is rolling.`);
      if (link && !link.isHost) return (await link.expect('roll')).v;
      await renderer.wait(0.5);
      const v = rollDie();
      if (link) link.send('roll', { v });
      return v;
    }
    if (!link) throw new Error('closed');
    ui.setStatus(`Waiting for ${this.name(seat)}.`);
    if (link.isHost) {
      await link.expect('rollReq', this.seats[seat].peer);
      const v = rollDie();
      link.send('roll', { v });
      return v;
    }
    return (await link.expect('roll')).v;
  }

  async showRoll(seat, value, res) {
    const { renderer, ui, dice, sound, haptics } = this.app;
    haptics.fire('roll');
    // in a 3D realm the die is thrown onto the board and clatters as it bounces; elsewhere it rattles in the plate
    const thrown = renderer.rollDie(value, 1050 / renderer.speed, seat, (i) => {
      sound.play('clatter', i);
      haptics.fire(i ? 'tick' : 'land');
    });
    if (!renderer.w3) sound.play('roll');
    const [onBoard] = await Promise.all([thrown, dice.roll(value, 720 / renderer.speed)]);
    if (this.dead) return;
    if (!onBoard) {
      sound.play('land');
      haptics.fire('land');
    }
    if (res.burned) {
      ui.setStatus('Three sixes in a row. Turn lost.');
      sound.play('burn');
      haptics.fire('burn');
      renderer.setMood(seat, 'sad', 1.6);
      await renderer.wait(1);
      return;
    }
    if (value === 6) {
      sound.play('six');
      haptics.fire('six');
      const [cx, cy] = dice.centre();
      const o = renderer.canvas.getBoundingClientRect();
      renderer.sparkle(cx - o.left, cy - o.top, renderer.theme.fx.sparks);
      renderer.setMood(seat, 'cheer', 1.2);
      if (!this.custom) this.quip(seat, res.moves[0] ?? 0, 'six', 0.4);
    }
    if (!res.moves.length) {
      ui.setStatus(res.again ? 'No move for that six. Roll again.' : `No move for a ${value}.`);
      if (!res.again) sound.play('noMove');
      await renderer.wait(0.65);
    }
  }

  async obtainMove(seat, kind, moves) {
    const { renderer, ui, settings } = this.app;
    const st = this.state;
    if (kind === 'human') {
      const seen = new Set();
      const distinct = moves.filter((k) => {
        const p = st.tokens[seat][k];
        if (seen.has(p)) return false;
        seen.add(p);
        return true;
      });
      let k;
      if (distinct.length === 1 && settings.get('autoMove')) {
        await renderer.wait(0.2);
        k = distinct[0];
      } else {
        ui.setStatus(`${this.isYou(seat) ? 'Pick' : this.name(seat) + ', pick'} a token to move ${st.dice}.`);
        renderer.setMovable(seat, moves, st);
        k = await this.waitFor('move');
        renderer.setMovable(-1, null);
        if (k === null) return -1;
        this.app.sound.play('tap');
        this.app.haptics.fire('tap');
      }
      if (this.link) this.link.send('move', { k });
      return k;
    }
    const link = this.link;
    if (kind === 'cpu') {
      ui.setStatus(`${this.name(seat)} is thinking.`);
      if (link && !link.isHost) {
        const m = await link.expect('move');
        return moves.includes(m.k) ? m.k : moves[0];
      }
      await renderer.wait(0.45);
      const k = chooseMove(st, this.level);
      if (link) link.send('move', { k });
      return k;
    }
    if (!link) throw new Error('closed');
    ui.setStatus(`Waiting for ${this.name(seat)}.`);
    const m = await link.expect('move', link.isHost ? this.seats[seat].peer : null);
    return moves.includes(m.k) ? m.k : moves[0];
  }

  quip(seat, k, kind, chance = 0.5) {
    const { renderer, settings } = this.app;
    if (!settings.get('chatter') || Math.random() > chance) return;
    const team = renderer.theme.teams[seat];
    const lines = team.custom ? team.members[k].quips[kind] : team.lines[kind];
    if (lines && lines.length) renderer.say(seat, k, pick(lines));
  }

  async animate(events) {
    const { renderer, ui, sound, haptics } = this.app;
    for (const e of events) {
      if (this.dead) return;
      if (e.type === 'exit') {
        sound.play('exit');
        await renderer.playExit(e.seat, e.k, () => haptics.fire('exit'));
        this.quip(e.seat, e.k, 'out', 0.45);
      } else if (e.type === 'walk') {
        // animals have their own footfalls: paws, splashes, wingbeats, croaks and chitters
        const beast = this.custom ? animalOf(renderer.theme.teams[e.seat], e.k) : null;
        const sprint = !!beast && e.dice >= 6;
        if (sprint) {
          sound.play('sprint');
          haptics.fire('sprint');
        }
        await renderer.playWalk(e.seat, e.k, e.from, e.to, (i) => {
          if (beast) {
            sound.play('step', { kind: beast.sound, speed: (e.dice - 1) / 5 });
            if (!sprint) haptics.fire('step' + Math.min(5, Math.max(1, e.dice)));
          } else {
            sound.play('hop', i - 1);
            haptics.fire('hop');
          }
        }, e.dice);
        if (beast && renderer.landsOnStar(e.seat, e.to)) {
          sound.play('dance');
          haptics.fire('dance');
          if (this.seats[e.seat].kind === 'human') this.app.progress.danced();
        }
      } else if (e.type === 'capture') {
        const hitMe = e.victims.some((v) => this.seats[v.seat].kind === 'human') && this.seats[e.seat].kind !== 'human';
        if (this.seats[e.seat].kind === 'human') this.app.progress.captured(e.victims.length);
        this.tokensLost += e.victims.filter((v) => this.seats[v.seat].kind === 'human').length;
        this.quip(e.seat, e.k, 'capture', 0.9);
        for (const v of e.victims) this.quip(v.seat, v.k, 'hit', 0.8);
        if (this.custom) {
          const who = e.victims.map((v) => this.charName(v.seat, v.k)).join(' and ');
          ui.setStatus(`${this.charName(e.seat, e.k)} knocked out ${who}!`);
        } else {
          ui.setStatus(`${this.label(e.seat)} sent ${e.victims.map((v) => this.label(v.seat)).join(' and ')} back to the yard.`);
        }
        // heroes capture with their own power: its sound, and its vibration unless this phone's player was hit
        const power = this.custom ? this.app.renderer.theme.teams[e.seat].members[e.k].power : null;
        await renderer.playCapture(e, () => {
          if (power) sound.play('power', power);
          else sound.play('capture');
          haptics.fire(hitMe ? 'hit' : power ? `power_${power}` : 'capture');
        });
      } else if (e.type === 'home') {
        if (this.seats[e.seat].kind === 'human') this.app.progress.home();
        sound.play('home');
        haptics.fire('home');
        if (this.custom && animalOf(renderer.theme.teams[e.seat], e.k)) setTimeout(() => sound.play('dance'), 350);
        this.quip(e.seat, e.k, 'home', 0.9);
        if (this.custom) ui.setStatus(`${this.charName(e.seat, e.k)} made it home!`);
        ui.refreshPlates(this);
        await renderer.playHome(e.seat, e.k);
      } else if (e.type === 'finish') {
        if (this.state.phase !== 'over') {
          ui.toast(`${this.label(e.seat)} finished ${ORDINAL[e.rank - 1]}.`);
          sound.play('finish');
          haptics.fire('win');
          renderer.startParty(e.seat, 3);
          await renderer.wait(1.2);
        }
      }
    }
  }

  async afterAction() {
    const st = this.state;
    const link = this.link;
    if (link) {
      if (link.isHost) {
        link.send('sum', { c: E.checksum(st) });
      } else {
        const m = await link.expect('sum');
        if (m.c !== E.checksum(st)) await this.resync();
      }
    }
    // When only computer players are left, rank them by progress and stop.
    if (this.hadPeople && st.phase !== 'over') {
      const people = E.seatsInPlay(st).filter((s) => this.seats[s].kind !== 'cpu');
      if (!people.length) E.finishByProgress(st);
    }
    if (!link && st.phase === 'roll') {
      savedGame.store({ seats: this.seats, level: this.level, state: st, theme: this.app.settings.get('theme'), teams: customOrder() });
    }
  }

  /** Guest only: ask the host for its state and adopt it. */
  resync() {
    return new Promise((resolve) => {
      const off = this.link.on('state', (m) => {
        off();
        Object.assign(this.state, m.s);
        this.app.renderer.layout(this.state, true);
        this.app.ui.refreshPlates(this);
        resolve();
      });
      this.link.send('resync');
    });
  }

  async finish() {
    const { renderer, ui, sound, haptics, dice } = this.app;
    const ranking = this.state.ranking;
    const winner = ranking[0];
    const winnerKind = this.seats[winner].kind;
    const localWin = winnerKind === 'human';
    const someoneLocal = this.humans > 0;
    // one person on this phone, so a win here is theirs (pass-and-play wins do not count)
    this.app.progress.gameEnded({
      win: localWin && this.humans === 1,
      turns: this.state.turnCount || 0,
      link: !!this.link,
      flawless: !this.resumed && this.tokensLost === 0,
    });
    this.app.cloudSave();
    renderer.activeSeat = -1;
    renderer.setMovable(-1, null);
    dice.setState('idle');
    savedGame.clear();
    sound.play(localWin || !someoneLocal ? 'finish' : 'lose');
    haptics.fire(localWin || !someoneLocal ? 'win' : 'lose');
    renderer.startParty(winner, 9);
    for (const s of ranking.slice(1)) renderer.setMood(s, s === ranking[ranking.length - 1] ? 'sad' : 'idle', 6);
    ui.setStatus(`${this.label(winner)} ${this.isYou(winner) ? 'win' : 'wins'}!`);
    await renderer.wait(1.3);
    if (!this.dead) ui.showResult(this, ranking);
  }
}
