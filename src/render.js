// The canvas renderer: scenery, board, animated tokens, effects, speech
// bubbles and the big "cameo" ribbon. It owns the frame loop and a small
// tween queue that every game animation runs on, so one speed setting scales
// everything.

import { pointOf, absIndex, YARD_POS, HOME_POS, LAST_TRACK_POS, YARD_ORIGIN, STAR_CELLS, TRACK } from './board.js';
import { drawBoard, boardMetrics } from './boardart.js';
import { Backdrop } from './backdrop.js';
import { Fx } from './fx.js';
import { drawCharacter, drawPortrait, newAnim, tickAnim } from './characters.js';
import { drawAvatar, drawAvatarPortrait } from './avatar.js';
import { newGait, tierFor, fastModeOf, baseModeOf, animalOf, steer, travel, tickGait, poseOf } from './gait.js';
import { World3D } from './world3d.js';
import { TAU, clamp, lerp, ease, rgba, rand, roundRectPath } from './util.js';
import { getTheme, UI_FONT_STACK } from './themes.js';

const INK = '#1d1233';
const YARD_SCALE = 1.28;
const HOME_SCALE = 0.62;
const TOKEN_UNIT = 1.08; // character unit size, in cells
const STACKS = {
  2: { s: 0.8, at: [[-0.2, 0], [0.2, 0]] },
  3: { s: 0.72, at: [[-0.22, 0.12], [0.22, 0.12], [0, -0.16]] },
  4: { s: 0.66, at: [[-0.2, -0.16], [0.2, -0.16], [-0.2, 0.16], [0.2, 0.16]] },
};
// Round portraits are wider than the drawn characters, so they fan out further.
const AVATAR_UNIT = 0.92;
const AVATAR_STACKS = {
  2: { s: 0.78, at: [[-0.3, 0.02], [0.3, 0.02]] },
  3: { s: 0.7, at: [[-0.3, 0.16], [0.3, 0.16], [0, -0.2]] },
  4: { s: 0.62, at: [[-0.3, -0.2], [0.3, -0.2], [-0.3, 0.2], [0.3, 0.2]] },
};

class Tweens {
  constructor() {
    this.list = [];
  }
  /** Run fn(eased, raw) every frame for `dur` seconds. Resolves when done. */
  add(dur, fn, easing) {
    return new Promise((resolve) => {
      this.list.push({ t: 0, dur: Math.max(0.0001, dur), fn, easing, resolve });
    });
  }
  wait(dur) {
    return this.add(dur, null);
  }
  update(dt) {
    const list = this.list;
    for (let i = 0; i < list.length; i++) {
      const tw = list[i];
      tw.t += dt;
      const p = Math.min(1, tw.t / tw.dur);
      if (tw.fn) tw.fn(tw.easing ? tw.easing(p) : p, p);
      if (p >= 1) {
        list.splice(i--, 1);
        tw.resolve();
      }
    }
  }
  /** Jump every running tween to its end. */
  flush() {
    const list = this.list.splice(0);
    for (const tw of list) {
      if (tw.fn) tw.fn(1, 1);
      tw.resolve();
    }
  }
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.fx = new Fx();
    this.backdrop = new Backdrop();
    this.tweens = new Tweens();
    this.theme = getTheme('space');
    this.quality = 'high';
    this.speed = 1;
    this.scene = 'menu';
    this.time = 0;
    this.w = 0;
    this.h = 0;
    this.dpr = 1;
    this.board = { x: 0, y: 0, size: 0 };
    this.stage = null;
    this.boardLayer = document.createElement('canvas');
    this.boardKey = '';
    this.boardPad = 0;
    this.rot = 0;
    this.active = [true, true, true, true];
    this.tokens = [];
    this.movable = null;
    this.activeSeat = -1;
    this.bubbles = [];
    this.cameo = null;
    this.shakeAmt = 0;
    this.party = null;
    this.cast = [];
    this.portraits = [];
    this.frameNo = 0;
    this.paused = false;
    this.slots = { board: null, stage: null };
    this.world = null; // the 3D board (world3d.js), made when a 3D theme is first shown
    this.gfx = 'ultra'; // graphics preset: 'ultra' | 'high' | 'low'
    this.cameraMode = 'iso'; // 'iso' | 'top'
    this.worldFailed = false;
    this.w3 = false; // true while the 3D board is the one being drawn
    this.buildCast();
    this.last = performance.now();
    const loop = (now) => {
      this.frame(now);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  // ------------------------------------------------------------ setup ---

  setTheme(id) {
    this.theme = getTheme(id);
    this.fx.additive = this.theme.fx.additive;
    this.boardKey = '';
    this.buildCast();
    this.resize();
  }

  /**
   * The graphics preset: 'ultra' and 'high' (shown as Balanced) use the 3D
   * engine in 3D realms; 'low' is the low-power 2D board everywhere.
   */
  setQuality(q) {
    this.gfx = q === 'ultra' || q === 'low' ? q : 'high';
    this.quality = q === 'low' ? 'low' : 'high'; // what the 2D effects go by
    this.fx.quality = this.quality;
    if (this.world) this.world.setQuality(this.gfx);
    this.resize();
  }

  /** DOM elements whose boxes say where the board and menu stage go. */
  setSlots(boardEl, stageEl) {
    this.slots = { board: boardEl, stage: stageEl };
    this.resize();
  }

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, this.quality === 'high' ? 2.5 : 1.5);
    if (w !== this.w || h !== this.h || dpr !== this.dpr) {
      this.w = w;
      this.h = h;
      this.dpr = dpr;
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
    }
    this.backdrop.setup(this.theme, w, h, dpr);
    const origin = this.canvas.getBoundingClientRect();
    const box = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return r.width > 4 && r.height > 4 ? { x: r.left - origin.left, y: r.top - origin.top, w: r.width, h: r.height } : null;
    };
    const b = box(this.slots.board);
    if (b) {
      const size = Math.floor(Math.min(b.w, b.h));
      this.board = { x: b.x + (b.w - size) / 2, y: b.y + (b.h - size) / 2, size };
    }
    this.stage = box(this.slots.stage);
    for (const p of this.portraits) this.sizePortrait(p);
    this.sizeWorld();
  }

  sizeWorld() {
    const w = this.world;
    if (w && w.ok && this.board.size > 20) w.resize(this.board, Math.min(this.dpr, this.gfx === 'ultra' ? 2 : 1.5), this.w, this.h);
  }

  /**
   * True when this frame is drawn with the 3D board: a 3D theme, in a game, on a
   * phone that can do WebGL. Otherwise the 2D board and portrait tokens are used.
   */
  useWorld() {
    if (this.scene !== 'game' || !this.theme.world3d || this.gfx === 'low') return false;
    if (!this.world && !this.worldFailed) this.makeWorld();
    return !!(this.world && this.world.ok && this.board.size >= 20);
  }

  makeWorld() {
    if (!World3D.supported()) {
      this.worldFailed = true;
      return null;
    }
    const w = new World3D(this);
    if (!w.ok) {
      this.worldFailed = true;
      return null;
    }
    this.world = w;
    w.setQuality(this.gfx);
    w.setCameraMode(this.cameraMode);
    this.sizeWorld();
    return w;
  }

  /** The camera of the 3D board: 'iso' (tilted) or 'top' (straight down). */
  setCamera(mode) {
    this.cameraMode = mode === 'top' ? 'top' : 'iso';
    if (this.world) this.world.setCameraMode(this.cameraMode);
  }

  /** Throw the big die onto the 3D board. Resolves at once when the board is not in 3D. */
  rollDie(value, ms, seat, onHit) {
    if (!this.w3 || ms < 260) return Promise.resolve(false);
    return this.world.rollDie(value, ms, this.cornerOf(seat), onHit).then(() => true);
  }

  /** A picture of an animal for the portraits (see tools/gen_wildlife.py). */
  shoot(animal, size = 256, yaw = 0.5) {
    const w = this.world || this.makeWorld();
    return w ? w.shoot(animal, size, yaw) : null;
  }

  cornerOf(seat) {
    return (seat + this.rot) % 4;
  }

  get cell() {
    return this.w3 ? this.world.px : boardMetrics(this.board.size).cell;
  }

  /** Grid units to canvas pixels. On the 3D board this is the point at a token's chest height. */
  toPx(gx, gy, h = 0.45) {
    if (this.w3) return this.world.project(gx, gy, h);
    const { margin, cell } = boardMetrics(this.board.size);
    return [this.board.x + margin + gx * cell, this.board.y + margin + gy * cell];
  }

  ensureBoardLayer() {
    const size = this.board.size;
    if (size < 20) return false;
    const key = `${this.theme.id}:${this.theme.rev || 0}:${size}:${this.rot}:${this.active.join('')}:${this.dpr}`;
    if (key === this.boardKey) return true;
    this.boardKey = key;
    const pad = Math.round(size * 0.06);
    this.boardPad = pad;
    const L = this.boardLayer;
    L.width = Math.round((size + pad * 2) * this.dpr);
    L.height = L.width;
    const g = L.getContext('2d');
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.clearRect(0, 0, size + pad * 2, size + pad * 2);
    // soft drop shadow, baked in
    g.save();
    g.shadowColor = 'rgba(0,0,0,0.5)';
    g.shadowBlur = pad * 0.8;
    g.shadowOffsetY = pad * 0.3;
    roundRectPath(g, pad, pad, size, size, size * 0.055);
    g.fillStyle = '#000';
    g.fill();
    g.restore();
    g.translate(pad, pad);
    drawBoard(g, size, this.theme, this.rot, this.active);
    return true;
  }

  // ----------------------------------------------------------- tokens ---

  startGame(active, rot = 0) {
    this.active = active.slice();
    this.rot = rot;
    this.boardKey = '';
    this.tokens = [];
    this.bubbles = [];
    this.cameo = null;
    this.party = null;
    this.movable = null;
    this.activeSeat = -1;
    this.fx.clear();
    this.tweens.flush();
    for (let seat = 0; seat < 4; seat++) {
      if (!active[seat]) continue;
      for (let k = 0; k < 4; k++) {
        const [x, y] = pointOf(this.cornerOf(seat), YARD_POS, k);
        this.tokens.push({
          seat, k, x, y, tx: x, ty: y, scale: YARD_SCALE, ts: YARD_SCALE,
          lift: 0, sqx: 1, sqy: 1, rot: 0, flap: 0, busy: false,
          mood: 'idle', moodT: 0, anim: newAnim(), pos: YARD_POS, gait: newGait(),
        });
      }
    }
  }

  /** Token size in cells: round portraits are a little smaller than the drawn characters. */
  unitOf(seat) {
    if (this.theme.world3d) return 1;
    return this.theme.teams[seat].custom ? AVATAR_UNIT : TOKEN_UNIT;
  }

  tok(seat, k) {
    return this.tokens.find((t) => t.seat === seat && t.k === k);
  }

  /** Set every token's resting place from the game state. */
  layout(state, snap = false) {
    const groups = new Map();
    for (const tk of this.tokens) {
      const pos = state.tokens[tk.seat][tk.k];
      tk.pos = pos;
      const [gx, gy] = pointOf(this.cornerOf(tk.seat), pos, tk.k);
      tk.gx = gx;
      tk.gy = gy;
      tk.gs = pos === YARD_POS ? YARD_SCALE : pos === HOME_POS ? HOME_SCALE : 1;
      let key = null;
      if (pos >= 0 && pos <= LAST_TRACK_POS) key = 't' + absIndex(tk.seat, pos);
      else if (pos > LAST_TRACK_POS && pos < HOME_POS) key = 'h' + tk.seat + ':' + pos;
      if (key) {
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(tk);
      }
    }
    for (const g of groups.values()) {
      const n = g.length;
      if (n < 2) continue;
      const preset = (this.theme.teams[g[0].seat].custom && !this.theme.world3d ? AVATAR_STACKS : STACKS)[n];
      g.forEach((tk, i) => {
        if (preset) {
          tk.gx += preset.at[i][0];
          tk.gy += preset.at[i][1];
          tk.gs = preset.s;
        } else {
          const ang = (i / n) * TAU;
          tk.gx += Math.cos(ang) * 0.26;
          tk.gy += Math.sin(ang) * 0.2;
          tk.gs = 0.56;
        }
      });
    }
    for (const tk of this.tokens) {
      if (tk.busy) continue;
      tk.tx = tk.gx;
      tk.ty = tk.gy;
      tk.ts = tk.gs;
      if (snap) {
        tk.x = tk.tx;
        tk.y = tk.ty;
        tk.scale = tk.ts;
      }
    }
  }

  setMood(seat, mood, seconds = 1.5, k = -1) {
    for (const tk of this.tokens) {
      if (tk.seat === seat && (k < 0 || tk.k === k)) {
        tk.mood = mood;
        tk.moodT = seconds;
      }
    }
    for (const p of this.portraits) {
      if (p.seat === seat && p.group === 'game') {
        p.mood = mood;
        p.moodT = seconds;
      }
    }
  }

  /** Highlight the tokens the current player may move. */
  setMovable(seat, ks, state) {
    if (!ks || !ks.length) {
      this.movable = null;
      return;
    }
    const dests = ks.map((k) => {
      const pos = state.tokens[seat][k];
      const to = pos === YARD_POS ? 0 : pos + state.dice;
      return pointOf(this.cornerOf(seat), to, k);
    });
    this.movable = { seat, ks: ks.slice(), dests };
  }

  /** Which movable token is under this canvas point? Returns k or -1. */
  pick(px, py) {
    if (!this.movable) return -1;
    const cell = this.cell;
    let best = -1;
    let bestD = Infinity;
    for (const k of this.movable.ks) {
      const tk = this.tok(this.movable.seat, k);
      const [x, y] = this.toPx(tk.x, tk.y);
      const u = cell * this.unitOf(tk.seat) * tk.scale;
      const d = Math.hypot(px - x, py - (this.w3 ? y : y - u * 0.25));
      if (d < Math.max(26, u * 0.85) && d < bestD) {
        bestD = d;
        best = k;
      }
    }
    return best;
  }

  // ------------------------------------------------------- animations ---

  wait(seconds) {
    return this.tweens.wait(seconds);
  }

  shake(amount) {
    if (this.quality === 'high') this.shakeAmt = Math.max(this.shakeAmt, amount);
  }

  squash(tk, amount) {
    this.tweens.add(0.2, (e) => {
      tk.sqy = 1 - amount * (1 - e);
      tk.sqx = 1 + amount * (1 - e);
    }, ease.outBack);
  }

  dust(tk, count = 5) {
    const [x, y] = this.toPx(tk.x, tk.y);
    const cell = this.cell;
    this.fx.burst(x, y + cell * 0.36, {
      count, colors: [rgba('#ffffff', 0.7), rgba(this.theme.teams[tk.seat].shades.pale, 0.8)],
      speed: [20, 70], life: [0.25, 0.5], size: [2, 4.5], gravity: -30, spread: Math.PI, angle: -Math.PI / 2, shape: 'smoke', grow: 6,
    });
  }

  /** A star tile or the home triangle: where a token dances. */
  isDanceSpot(tk) {
    if (tk.pos === HOME_POS) return true;
    return tk.pos >= 0 && tk.pos <= LAST_TRACK_POS && STAR_CELLS.includes(absIndex(this.cornerOf(tk.seat), tk.pos));
  }

  /** Does moving to relative position `pos` end on a star tile (a safe house)? */
  landsOnStar(seat, pos) {
    return pos >= 0 && pos <= LAST_TRACK_POS && STAR_CELLS.includes(absIndex(this.cornerOf(seat), pos));
  }

  /** What a landing leaves behind: dust on the flat board, a biome effect on the 3D one. */
  land(tk, mode, count = 6) {
    if (this.w3) this.world.landFx(tk, mode);
    else this.dust(tk, count);
  }

  async playExit(seat, k, onLand) {
    const tk = this.tok(seat, k);
    tk.busy = true;
    tk.flap = 1;
    const [x1, y1] = pointOf(this.cornerOf(seat), 0, k);
    const { x: x0, y: y0, scale: s0 } = tk;
    // leaving the yard takes a 6, so it goes in the character's fast mode
    const tier = tierFor(6, fastModeOf(this.theme.teams[seat], k), baseModeOf(this.theme.teams[seat], k));
    steer(tk.gait, x1 - x0, y1 - y0);
    travel(tk.gait, tier);
    this.moveFx(tk, tier, 1);
    await this.tweens.add(0.36, (e, p) => {
      tk.x = lerp(x0, x1, e);
      tk.y = lerp(y0, y1, e);
      tk.scale = lerp(s0, 1, e);
      tk.lift = Math.sin(p * Math.PI) * 1.4;
      tk.sqy = 1 + Math.sin(p * Math.PI) * 0.14;
      tk.sqx = 2 - tk.sqy;
    }, ease.inOut);
    tk.lift = 0;
    travel(tk.gait, null);
    this.squash(tk, 0.26);
    this.land(tk, 'run', 8);
    const [px, py] = this.toPx(tk.x, tk.y);
    if (!this.w3) this.fx.ring(px, py, { color: this.theme.teams[seat].shades.light, r1: this.cell * 1.3, life: 0.4, width: 3 });
    if (onLand) onLand();
    tk.busy = false;
  }

  /**
   * Walk a token along the track. The dice value sets the gait: a 1 is a slow
   * walk, 2 to 5 walk faster each time, a 6 is the character's own fast mode
   * (run, fly or swim). See gait.js.
   */
  async playWalk(seat, k, from, to, onStep, dice = 3) {
    const tk = this.tok(seat, k);
    const corner = this.cornerOf(seat);
    const team = this.theme.teams[seat];
    const tier = tierFor(dice, fastModeOf(team, k), baseModeOf(team, k));
    const prof = animalOf(team, k); // an animal of the wildlife realm, or null
    if (this.w3 && tier.dice === 6) this.world.pulse('sprint'); // a small zoom as it takes off
    const g = tk.gait;
    const n = Math.max(1, to - from);
    tk.busy = true;
    travel(g, tier);
    for (let p = from + 1; p <= to; p++) {
      const [x1, y1] = pointOf(corner, p, k);
      const { x: x0, y: y0, scale: s0 } = tk;
      const s1 = p === HOME_POS ? HOME_SCALE : 1;
      const last = p === to;
      const i = p - from - 1;
      steer(g, x1 - x0, y1 - y0);
      tk.flap = tier.mode === 'walk' ? 0.4 + tier.speed * 0.5 : 1;
      this.moveFx(tk, tier, i);
      await this.tweens.add(tier.stepTime, (e, q) => {
        tk.x = lerp(x0, x1, e);
        tk.y = lerp(y0, y1, e);
        tk.scale = lerp(s0, s1, e);
        if (prof && prof.hop) {
          // frogs and grasshoppers jump from cell to cell, higher and longer when they sprint
          tk.lift = Math.sin(q * Math.PI) * (tier.mode === 'run' ? 1 : 0.45 + 0.25 * tier.speed);
        } else if (tier.mode === 'fly') {
          // climb over the first stretch, glide, come down on the last
          const t = (i + q) / n;
          const edge = clamp(Math.min(t, 1 - t) * 4, 0, 1);
          tk.lift = (prof ? 0.5 : 0.95) * edge * edge * (3 - 2 * edge);
        } else if (tier.mode === 'swim' || prof) {
          tk.lift = 0; // swimmers arch and dive inside their own animation; walkers use their legs
        } else if (tier.mode === 'run') {
          tk.lift = Math.sin(q * Math.PI) * 0.3;
        } else {
          tk.lift = Math.sin(q * Math.PI) * (0.55 - 0.22 * tier.speed);
        }
      });
      tk.lift = 0;
      if (last) {
        this.squash(tk, prof && !prof.hop ? 0.06 : tier.mode === 'fly' ? 0.3 : 0.2);
        this.land(tk, tier.mode, tier.mode === 'swim' ? 3 : 6);
        // a safe house: a short dance on arrival, and a gentler one for as long as it stays
        if (this.landsOnStar(seat, p)) {
          g.danceBoost = this.quality === 'high' ? 1.5 : 0.8;
          g.note = 0;
          if (this.w3) this.world.celebrate(tk.x, tk.y, this.theme.teams[seat].shades.light);
        }
      }
      if (onStep) onStep(p - from, last);
    }
    travel(g, null);
    tk.busy = false;
  }

  /** The marks a gait leaves behind, once per cell: dust, wind, wake or bubbles. */
  moveFx(tk, tier, i) {
    if (this.w3) {
      this.world.moveFx(tk, tier);
      return;
    }
    if (this.quality !== 'high' && tier.mode === 'walk') return;
    const cell = this.cell;
    const [x, y] = this.toPx(tk.x, tk.y);
    const g = tk.gait;
    const sh = this.theme.teams[tk.seat].shades;
    const bx = -g.tdx;
    const by = -g.tdy; // behind the token
    const feet = y + cell * 0.36;
    const fast = tier.speed;
    if (tier.mode === 'run') {
      this.dust(tk, 3);
      for (let j = 0; j < 3; j++) {
        const o = (j - 1) * cell * 0.3;
        this.fx.line([[x + bx * cell * 0.5 - by * o, y + by * cell * 0.5 + bx * o - cell * 0.2], [x + bx * cell * 1.6 - by * o, y + by * cell * 1.6 + bx * o - cell * 0.2]], { color: '#ffffff', core: '#ffffff', width: 2, life: 0.28, grow: 0.3, glow: false });
      }
    } else if (tier.mode === 'fly') {
      const lift = cell * 0.6;
      this.fx.burst(x, y - lift, { count: 5, colors: [sh.light, '#ffffff', sh.pale], speed: [20, 70], life: [0.3, 0.7], size: [3, 6], gravity: 0, drag: 2 });
      for (let j = 0; j < 3; j++) {
        const o = (j - 1) * cell * 0.34;
        this.fx.line([[x + bx * cell * 0.4 - by * o, y - lift + by * cell * 0.4 + bx * o], [x + bx * cell * 1.9 - by * o, y - lift + by * cell * 1.9 + bx * o]], { color: sh.light, core: '#ffffff', width: 2.2, life: 0.32, grow: 0.3, glow: false });
      }
    } else if (tier.mode === 'swim') {
      this.fx.ring(x, feet, { color: rgba('#bfefff', 0.9), r0: cell * 0.2, r1: cell * 1.1, life: 0.55, width: 3 });
      this.fx.burst(x, feet - cell * 0.2, { count: 4, colors: ['#ffffff', '#bfefff'], speed: [10, 50], life: [0.5, 0.9], size: [2, 4.5], shape: 'bubble', gravity: -40 });
    } else if (fast > 0.55 && i % 2 === 0) {
      this.dust(tk, 2);
    }
  }

  async flyToYard(seat, k) {
    const tk = this.tok(seat, k);
    tk.busy = true;
    tk.mood = 'dizzy';
    tk.moodT = 99;
    const [x1, y1] = pointOf(this.cornerOf(seat), YARD_POS, k);
    const { x: x0, y: y0, scale: s0 } = tk;
    await this.tweens.add(0.66, (e, p) => {
      tk.x = lerp(x0, x1, e);
      tk.y = lerp(y0, y1, e);
      tk.scale = lerp(s0, YARD_SCALE, e);
      tk.lift = Math.sin(p * Math.PI) * 2.6;
      tk.rot = p * TAU * 2;
    }, ease.inOut);
    tk.rot = 0;
    tk.lift = 0;
    tk.mood = 'sad';
    tk.moodT = 2;
    this.squash(tk, 0.3);
    this.land(tk, 'walk', 8);
    tk.busy = false;
  }

  async playCapture(e, onHit) {
    const atk = this.tok(e.seat, e.k);
    const [px, py] = this.toPx(atk.x, atk.y);
    const cell = this.cell;
    const fxT = this.theme.fx;
    if (onHit) onHit();
    this.shake(9);
    if (!this.w3) {
      this.fx.ring(px, py, { color: '#ffffff', r1: cell * 2.4, life: 0.45, width: 5 });
      this.fx.ring(px, py, { color: this.theme.teams[e.seat].shades.light, r1: cell * 1.6, life: 0.6, width: 3 });
    }
    this.fx.burst(px, py, { count: 26, colors: fxT.sparks, speed: [90, 340], life: [0.4, 0.9], size: [3, 7], gravity: 120 });
    this.fx.burst(px, py, { count: 12, colors: fxT.sparks, speed: [60, 240], life: [0.5, 1], size: [4, 8], shape: 'star', gravity: 200 });
    if (this.quality !== 'high') this.fx.word(px, py - cell * 1.1, fxT.capture, { font: this.theme.font, size: Math.max(26, cell * 1.5), color: this.theme.ui.accent });
    this.setMood(e.seat, 'cheer', 1.8);
    for (const v of e.victims) this.setMood(v.seat, 'sad', 2.2);
    const jobs = e.victims.map((v) => this.flyToYard(v.seat, v.k));
    const teamA = this.theme.teams[e.seat];
    if (teamA.custom) {
      const power = teamA.members[e.k].power;
      if (this.w3 && ['splash', 'claw', 'gust', 'leaf'].includes(power)) {
        this.world.captureFx(power, atk.x, atk.y); // a 3D wave, slash, gust or leaf burst
        this.world.pulse('capture'); // the camera leans in for a moment
        this.shake(8);
      } else {
        this.powerFx(power, px, py, e.seat);
      }
      const v = e.victims[0];
      const vm = this.theme.teams[v.seat].members[v.k];
      jobs.push(this.playCameo(e.seat, teamA.members[e.k].name, { k: e.k, sub: 'knocked out', victim: { seat: v.seat, k: v.k, name: vm.name, extra: e.victims.length - 1 } }));
    } else {
      jobs.push(this.playCameo(e.seat, fxT.capture));
    }
    await Promise.all(jobs);
  }

  /**
   * The capture effect of a hero's power, played where the capture happened.
   * lightning: sky bolts and a white flash   web: threads and a web
   * flame: fire and smoke   blast: a beam and a bright burst   slash: three claw cuts
   * roots: vines and leaves   psychic: rings pulled inward   venom: drips and bubbles
   * shock: a heavy ground slam with rubble
   */
  powerFx(power, px, py, seat) {
    const cell = this.cell;
    const fx = this.fx;
    const team = this.theme.teams[seat];
    const sh = team.shades;
    const accent = team.accent || sh.light;
    const [bx, by] = this.toPx(7.5, 7.5);
    const toward = Math.atan2(by - py, bx - px);
    const from = (dist, spread = 0) => [px + Math.cos(toward + spread) * dist, py + Math.sin(toward + spread) * dist];
    switch (power) {
      case 'lightning': {
        fx.flash('#eaf6ff', { alpha: 0.65, life: 0.24 });
        for (let i = 0; i < 3; i++) fx.bolt(px + rand(-cell, cell), py - cell * rand(4, 6), px + rand(-0.2, 0.2) * cell, py, { color: '#8fd3ff', core: '#ffffff', width: 4 - i, life: 0.45, jag: cell * 0.45, step: cell * 0.5 });
        fx.burst(px, py, { count: 18, colors: ['#ffffff', '#bfe9ff', '#ffe36b'], speed: [120, 380], life: [0.3, 0.7], size: [2, 5], shape: 'star', gravity: 60 });
        this.shake(11);
        break;
      }
      case 'web': {
        const r = cell * 2.1;
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * TAU;
          fx.line([[px, py], [px + Math.cos(a) * r, py + Math.sin(a) * r]], { color: '#ffffff', core: '#f4f6ff', width: 2, life: 0.9, grow: 0.18, glow: false });
        }
        for (const k of [0.45, 0.8, 1.1]) {
          const pts = [];
          for (let i = 0; i <= 10; i++) {
            const a = (i / 10) * TAU;
            const rr = r * k * (i % 2 ? 0.9 : 1);
            pts.push([px + Math.cos(a) * rr, py + Math.sin(a) * rr]);
          }
          fx.line(pts, { color: '#ffffff', core: '#f4f6ff', width: 2, life: 0.9, grow: 0.3, glow: false });
        }
        fx.burst(px, py, { count: 12, colors: ['#ffffff', accent], speed: [60, 200], life: [0.4, 0.8], size: [2, 4], gravity: 0 });
        this.shake(6);
        break;
      }
      case 'flame': {
        fx.burst(px, py, { count: 34, colors: ['#ff7a1f', '#ffb52e', '#ffe36b', '#ff4d2e'], speed: [60, 260], life: [0.5, 1.1], size: [5, 11], gravity: -170, drag: 1.2, angle: -Math.PI / 2, spread: Math.PI * 1.2 });
        fx.burst(px, py, { count: 10, colors: ['#4a3a3a', '#6b5a5a'], speed: [20, 90], life: [0.8, 1.4], size: [8, 14], gravity: -60, shape: 'smoke', angle: -Math.PI / 2, spread: Math.PI, grow: 14 });
        fx.ring(px, py, { color: '#ffb52e', r1: cell * 2.2, life: 0.5, width: 6 });
        fx.flash('#ff8a2e', { alpha: 0.28, life: 0.3 });
        this.shake(7);
        break;
      }
      case 'blast': {
        const [sx, sy] = from(cell * 4.2);
        fx.line([[sx, sy], [px, py]], { color: accent, core: '#ffffff', width: cell * 0.34, life: 0.38, grow: 0.22 });
        fx.ring(px, py, { color: accent, r0: 2, r1: cell * 2.6, life: 0.5, width: 8 });
        fx.burst(px, py, { count: 22, colors: [accent, '#ffffff'], speed: [100, 380], life: [0.3, 0.7], size: [3, 7], gravity: 30 });
        fx.flash('#ffffff', { alpha: 0.4, life: 0.16 });
        this.shake(9);
        break;
      }
      case 'slash': {
        for (let i = 0; i < 3; i++) {
          const off = (i - 1) * cell * 0.5;
          fx.line([[px - cell * 1.1 + off, py - cell * 1.3], [px + cell * 1.1 + off, py + cell * 1.3]], { color: '#ffffff', core: accent, width: 7, life: 0.5, grow: 0.2 });
        }
        fx.burst(px, py, { count: 14, colors: ['#ffffff', '#ffd9d9'], speed: [100, 300], life: [0.3, 0.6], size: [2, 4], gravity: 80 });
        this.shake(8);
        break;
      }
      case 'roots': {
        for (let i = 0; i < 5; i++) {
          const a = -Math.PI / 2 + rand(-1.2, 1.2);
          fx.bolt(px + rand(-cell, cell) * 0.6, py + cell * 1.4, px + Math.cos(a) * cell * 1.6, py + Math.sin(a) * cell * 1.8, { color: '#3d8f3d', core: '#8bd14f', width: 5, life: 0.8, grow: 0.35, jag: cell * 0.3, step: cell * 0.45 });
        }
        fx.burst(px, py, { count: 18, colors: ['#4fa04a', '#8bd14f', '#d6f56b'], speed: [60, 220], life: [0.6, 1.1], size: [4, 7], shape: 'square', gravity: 160 });
        this.shake(8);
        break;
      }
      case 'psychic': {
        for (let i = 0; i < 3; i++) fx.ring(px, py, { color: i % 2 ? '#ffcf4d' : '#d58cff', r0: cell * (3.2 - i * 0.5), r1: cell * 0.4, life: 0.5 + i * 0.12, width: 5 });
        fx.ring(px, py, { color: '#ffffff', r0: 4, r1: cell * 2.6, life: 0.55, width: 4 });
        fx.burst(px, py, { count: 16, colors: ['#d58cff', '#ffcf4d', '#ffffff'], speed: [40, 180], life: [0.7, 1.3], size: [3, 6], shape: 'star', gravity: -80 });
        fx.flash('#c79bff', { alpha: 0.25, life: 0.3 });
        this.shake(5);
        break;
      }
      case 'venom': {
        fx.burst(px, py, { count: 20, colors: ['#9be85a', '#c37bff', '#6a2fb0'], speed: [50, 220], life: [0.6, 1.2], size: [4, 8], gravity: 320 });
        fx.burst(px, py, { count: 10, colors: ['#9be85a', '#ffffff'], speed: [30, 120], life: [0.8, 1.4], size: [5, 9], shape: 'bubble', gravity: -70 });
        fx.ring(px, py, { color: '#9be85a', r1: cell * 2, life: 0.55, width: 5 });
        fx.line([[px - cell * 0.9, py - cell * 1.1], [px, py]], { color: '#9be85a', core: '#e9ffd0', width: 4, life: 0.4, grow: 0.25 });
        this.shake(6);
        break;
      }
      default: { // shock: a heavy slam
        fx.ring(px, py, { color: '#ffffff', r1: cell * 3.2, life: 0.55, width: 10 });
        fx.ring(px, py, { color: accent, r1: cell * 2.2, life: 0.7, width: 6 });
        fx.burst(px, py, { count: 16, colors: ['#8a7f73', '#b5aba0', '#6b6258'], speed: [90, 300], life: [0.5, 1], size: [3, 7], shape: 'square', gravity: 520 });
        fx.burst(px, py, { count: 8, colors: ['#d9d2c8'], speed: [30, 120], life: [0.7, 1.2], size: [8, 14], shape: 'smoke', gravity: -20, grow: 12 });
        this.shake(15);
      }
    }
  }

  async playHome(seat, k) {
    const tk = this.tok(seat, k);
    const [px, py] = this.toPx(tk.x, tk.y);
    const cell = this.cell;
    const shades = this.theme.teams[seat].shades;
    const fxT = this.theme.fx;
    this.fx.ring(px, py, { color: shades.light, r1: cell * 2.6, life: 0.6, width: 5 });
    this.fx.burst(px, py, { count: 30, colors: [shades.light, shades.pale, '#ffffff', ...fxT.sparks], speed: [80, 300], life: [0.6, 1.2], size: [3, 7], gravity: 180, angle: -Math.PI / 2, spread: Math.PI * 1.3 });
    this.fx.burst(px, py, { count: 14, colors: fxT.sparks, speed: [60, 260], life: [0.7, 1.3], size: [4, 8], shape: this.theme.id === 'pirate' ? 'coin' : 'star', gravity: 260, angle: -Math.PI / 2, spread: Math.PI });
    if (this.quality !== 'high') this.fx.word(px, py - cell * 1.2, fxT.home, { font: this.theme.font, size: Math.max(22, cell * 1.2), color: '#ffffff' });
    if (this.w3) this.world.celebrate(tk.x, tk.y, shades.light);
    this.setMood(seat, 'cheer', 2);
    // arriving in the safe house: a full dance, then a gentler one that keeps going
    tk.busy = true;
    const dance = this.quality === 'high' ? 2.4 : 1;
    tk.gait.danceBoost = dance;
    tk.gait.note = 0;
    const teamH = this.theme.teams[seat];
    const homeCameo = teamH.custom ? this.playCameo(seat, teamH.members[k].name, { k, sub: 'is home!' }) : this.playCameo(seat, fxT.home);
    await Promise.all([this.tweens.wait(dance), homeCameo]);
    tk.lift = 0;
    tk.busy = false;
  }

  /** A slanted ribbon with a big character and a word, across the board. */
  async playCameo(seat, text, opts = {}) {
    if (this.quality !== 'high') return;
    const cameo = { seat, text, k: 0, anim: newAnim(), mk: opts.k || 0, sub: opts.sub || '', victim: opts.victim || null, vanim: newAnim() };
    cameo.anim.mood = 'cheer';
    cameo.vanim.mood = 'dizzy';
    this.cameo = cameo;
    await this.tweens.add(1.05, (e, p) => {
      cameo.k = p;
    });
    if (this.cameo === cameo) this.cameo = null;
  }

  startParty(seat, seconds = 6) {
    this.party = { until: this.time + seconds, next: 0, seat };
    this.setMood(seat, 'cheer', seconds);
  }

  stopParty() {
    this.party = null;
  }

  /** A speech bubble over a token. */
  say(seat, k, text) {
    const tk = this.tok(seat, k);
    if (!tk) return;
    this.bubbles = this.bubbles.filter((b) => b.tk !== tk).slice(-2);
    this.bubbles.push({ tk, text, life: 0, max: 1.9 });
  }

  /** Sparkles at a point given in canvas pixels (used for the dice). */
  sparkle(x, y, colors, count = 14) {
    this.fx.burst(x, y, { count, colors, speed: [50, 200], life: [0.4, 0.9], size: [3, 6], shape: 'star', gravity: 120 });
    this.fx.burst(x, y, { count: Math.round(count * 0.7), colors, speed: [30, 150], life: [0.4, 0.8], size: [3, 6], gravity: 60 });
  }

  // ------------------------------------------------------- menu stage ---

  buildCast() {
    this.cast = this.theme.teams.map((tm, i) => ({
      i, team: tm, anim: newAnim(), lift: 0, sqy: 1, mood: 'idle', moodT: 0, next: 1.5 + i * 0.9 + Math.random(), bubble: null,
    }));
  }

  castHop(c, quip = false) {
    c.mood = 'cheer';
    c.moodT = 1.1;
    c.hopT = 0;
    if (quip) {
      const lines = c.team.custom ? c.team.members[c.i].quips.home.concat(c.team.members[c.i].quips.six) : c.team.lines.out.concat(c.team.lines.six);
      if (lines.length) c.bubble = { text: lines[Math.floor(Math.random() * lines.length)], life: 0, max: 1.8 };
    }
  }

  /** Tap on the menu stage. Returns the seat index that was hit, or -1. */
  tapStage(px, py) {
    if (!this.stage || this.scene !== 'menu') return -1;
    const s = this.stage;
    if (px < s.x || px > s.x + s.w || py < s.y || py > s.y + s.h) return -1;
    const i = clamp(Math.floor(((px - s.x) / s.w) * 4), 0, 3);
    this.castHop(this.cast[i], true);
    return i;
  }

  drawStage(ctx, dt) {
    const s = this.stage;
    if (!s) return;
    const u = Math.min((s.w / 4) * 1.04, s.h * 0.56);
    const baseY = Math.min(s.y + s.h / 2 + u * 0.62, s.y + s.h * 0.9);
    for (const c of this.cast) {
      c.next -= dt;
      if (c.next <= 0) {
        c.next = 3.5 + Math.random() * 5;
        this.castHop(c, Math.random() < 0.35);
      }
      if (c.hopT !== undefined) {
        c.hopT += dt;
        const p = c.hopT / 0.5;
        c.lift = p < 1 ? Math.sin(p * Math.PI) * 0.42 : 0;
        c.sqy = p < 1 ? 1 + Math.sin(p * Math.PI) * 0.12 : 1;
        if (p >= 1) c.hopT = undefined;
      }
      if (c.moodT > 0) {
        c.moodT -= dt;
        if (c.moodT <= 0) c.mood = 'idle';
      }
      tickAnim(c.anim, this.time, dt);
      c.anim.mood = c.mood;
      c.anim.flap = c.lift > 0 ? 1 : 0;
      const x = s.x + (s.w * (c.i + 0.5)) / 4;
      const sh = c.team.shades;
      // shadow and pedestal
      ctx.fillStyle = 'rgba(0,0,0,0.32)';
      ctx.beginPath();
      ctx.ellipse(x, baseY + u * 0.1, u * 0.5 * (1 - c.lift * 0.4), u * 0.14 * (1 - c.lift * 0.4), 0, 0, TAU);
      ctx.fill();
      this.pedestal(ctx, x, baseY, u * 1.16, sh);
      ctx.save();
      ctx.translate(x, baseY - u * 0.06 - c.lift * u);
      ctx.scale(2 - c.sqy, c.sqy);
      if (c.team.custom) drawAvatar(ctx, c.team, c.i, 0, 0, u * 0.92, c.anim, sh);
      else drawCharacter(ctx, c.team.char, 0, 0, u, c.anim, sh);
      ctx.restore();
      if (c.bubble) {
        c.bubble.life += dt;
        this.drawBubble(ctx, x, baseY - u * 1.5 - c.lift * u, c.bubble);
        if (c.bubble.life >= c.bubble.max) c.bubble = null;
      }
    }
  }

  // -------------------------------------------------------- portraits ---

  /** Register a small canvas that shows one seat's character face. */
  addPortrait(canvas, seat, group = '', k = 0) {
    const p = { canvas, seat, group, k, anim: newAnim(), mood: 'idle', moodT: 0 };
    this.portraits.push(p);
    this.sizePortrait(p);
    return p;
  }

  /** Forget portraits in one group, or all of them. */
  clearPortraits(group) {
    this.portraits = group === undefined ? [] : this.portraits.filter((p) => p.group !== group);
  }

  sizePortrait(p) {
    const r = p.canvas.getBoundingClientRect();
    const d = Math.min(window.devicePixelRatio || 1, 2.5);
    const w = Math.max(8, Math.round(r.width * d));
    const h = Math.max(8, Math.round(r.height * d));
    if (p.canvas.width !== w || p.canvas.height !== h) {
      p.canvas.width = w;
      p.canvas.height = h;
    }
  }

  drawPortraits(dt) {
    for (const p of this.portraits) {
      if (p.moodT > 0) {
        p.moodT -= dt;
        if (p.moodT <= 0) p.mood = 'idle';
      }
      tickAnim(p.anim, this.time, dt);
      p.anim.mood = p.mood;
      const g = p.canvas.getContext('2d');
      const W = p.canvas.width;
      const H = p.canvas.height;
      g.clearRect(0, 0, W, H);
      const team = this.theme.teams[p.seat];
      if (team.custom) drawAvatarPortrait(g, team, p.k || 0, W, H, p.anim, team.shades);
      else drawPortrait(g, team.char, W, H, p.anim, team.shades);
    }
  }

  // ---------------------------------------------------------- drawing ---

  pedestal(ctx, x, y, u, sh) {
    const rx = u * 0.4;
    const ry = u * 0.15;
    ctx.lineWidth = Math.max(1, u * 0.04);
    ctx.strokeStyle = INK;
    ctx.beginPath();
    ctx.ellipse(x, y + u * 0.03, rx, ry, 0, 0, TAU);
    ctx.fillStyle = sh.deep;
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(x, y - u * 0.035, rx, ry, 0, 0, TAU);
    const g = ctx.createLinearGradient(x - rx, y, x + rx, y);
    g.addColorStop(0, sh.light);
    g.addColorStop(1, sh.main);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(x, y - u * 0.035, rx * 0.68, ry * 0.62, 0, 0, TAU);
    ctx.lineWidth = Math.max(0.8, u * 0.022);
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.stroke();
  }

  drawBubble(ctx, x, y, b) {
    const k = b.life / b.max;
    const pop = k < 0.12 ? ease.outBack(k / 0.12) : k > 0.85 ? (1 - k) / 0.15 : 1;
    if (pop <= 0.01) return;
    ctx.save();
    ctx.font = `700 13px ${UI_FONT_STACK}`;
    const tw = ctx.measureText(b.text).width;
    const w = tw + 18;
    const h = 24;
    const bx = clamp(x, w / 2 + 6, this.w - w / 2 - 6);
    ctx.translate(bx, y);
    ctx.scale(pop, pop);
    ctx.beginPath();
    ctx.moveTo(clamp(x - bx, -w / 2 + 10, w / 2 - 10) - 5, -1);
    ctx.lineTo(x - bx, 8);
    ctx.lineTo(clamp(x - bx, -w / 2 + 10, w / 2 - 10) + 5, -1);
    ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.stroke();
    roundRectPath(ctx, -w / 2, -h, w, h, 10);
    ctx.stroke();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(clamp(x - bx, -w / 2 + 10, w / 2 - 10) - 4, -2);
    ctx.lineTo(x - bx, 6.5);
    ctx.lineTo(clamp(x - bx, -w / 2 + 10, w / 2 - 10) + 4, -2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = INK;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(b.text, 0, -h / 2 + 1);
    ctx.restore();
  }

  drawToken(ctx, tk, dt) {
    const cell = this.cell;
    const [x, y] = this.toPx(tk.x, tk.y);
    const u = cell * this.unitOf(tk.seat) * tk.scale;
    const team = this.theme.teams[tk.seat];
    const sh = team.shades;
    const movable = this.movable && this.movable.seat === tk.seat && this.movable.ks.includes(tk.k);
    let lift = tk.lift;
    let grow = 1;
    if (movable && !tk.busy) {
      lift += Math.abs(Math.sin(this.time * 5 + tk.k)) * 0.16;
      grow = 1.12;
    }
    // the gait pose: lean, stride squash, turning, dancing (see gait.js)
    const G = tk.gait;
    tickGait(G, dt, this.isDanceSpot(tk));
    const pose = poseOf(G, this.time, !team.custom);
    lift += pose.up * (u / cell);
    const feetY = y + cell * 0.36 * tk.scale;
    const py = feetY - lift * cell;

    // shadow on the board: smaller and fainter the higher the token is
    const sk = clamp(1 - lift * 0.22, 0.4, 1) * clamp(pose.shadow, 0.35, 1);
    ctx.fillStyle = `rgba(0,0,0,${0.28 * clamp(1 - lift * 0.18, 0.5, 1)})`;
    ctx.beginPath();
    ctx.ellipse(x, feetY + u * 0.05, u * 0.42 * sk, u * 0.15 * sk, 0, 0, TAU);
    ctx.fill();
    if (G.mode === 'swim' && G.amt > 0.05) {
      // water under a swimmer
      ctx.strokeStyle = `rgba(190,239,255,${0.7 * G.amt})`;
      ctx.lineWidth = Math.max(1.5, u * 0.05);
      for (let r = 0; r < 2; r++) {
        const w = 0.5 + r * 0.22 + Math.sin(this.time * 6 + r) * 0.04;
        ctx.beginPath();
        ctx.ellipse(x, feetY + u * 0.05, u * w, u * w * 0.34, 0, 0, TAU);
        ctx.stroke();
      }
    }

    if (movable && !tk.busy) {
      const pulse = 0.5 + Math.sin(this.time * 6) * 0.5;
      ctx.save();
      ctx.translate(x, feetY);
      ctx.scale(1, 0.42);
      ctx.rotate(this.time * 2);
      ctx.setLineDash([u * 0.22, u * 0.14]);
      ctx.lineWidth = Math.max(2, u * 0.09);
      ctx.strokeStyle = '#ffffff';
      ctx.shadowColor = sh.main;
      ctx.shadowBlur = this.quality === 'high' ? 8 + pulse * 8 : 0;
      ctx.beginPath();
      ctx.arc(0, 0, u * (0.62 + pulse * 0.06), 0, TAU);
      ctx.stroke();
      ctx.restore();
    }

    this.pedestal(ctx, x, py, u * grow, sh);

    // a dancing token throws out the odd music note
    if (G.dance > 0.3 && this.quality === 'high') {
      G.note -= dt;
      if (G.note <= 0) {
        G.note = 0.55 + Math.random() * 0.5;
        this.fx.word(x + (Math.random() - 0.5) * u * 0.8, py - u * 1.35, Math.random() < 0.5 ? '\u266a' : '\u266b', {
          size: Math.max(14, u * 0.5), color: sh.light, life: 1, rise: u * 0.9, tilt: (Math.random() - 0.5) * 0.4, font: 'sans-serif',
        });
      }
    }

    const a = tk.anim;
    tickAnim(a, this.time, dt);
    a.mood = G.dance > 0.3 ? 'cheer' : tk.mood;
    a.flap = Math.max(tk.flap, G.mode === 'fly' ? G.amt : 0, G.dance > 0.3 ? 0.6 : 0);
    a.mode = G.mode;
    a.moveAmt = G.amt;

    const body = (c) => {
      c.rotate(tk.rot + pose.rot);
      if (pose.skew) c.transform(1, 0, pose.skew, 1, 0, 0);
      c.scale(tk.sqx * grow * pose.sx * pose.persp * pose.turn, tk.sqy * grow * pose.sy * pose.persp);
      if (team.custom) drawAvatar(c, team, tk.k, 0, 0, u, a, sh, this.quality === 'high');
      else drawCharacter(c, team.char, 0, 0, u, a, sh);
    };
    const ay = py - u * 0.05;
    if (this.quality === 'high' && u > 8) {
      this.drawShaded(ctx, x, ay, u, body);
    } else {
      ctx.save();
      ctx.translate(x, ay);
      body(ctx);
      ctx.restore();
    }
  }

  /**
   * Draw a figure with a light-from-above shading pass so it reads as a solid
   * 3D object: a bright top left, a darker bottom right, a soft darkening
   * toward the edge and a small highlight. The figure is drawn on a scratch
   * canvas first so the shading only touches its own pixels.
   */
  drawShaded(ctx, x, y, u, body) {
    const S = Math.ceil(u * 3.2);
    const px = Math.ceil(S * this.dpr);
    if (!this.scratch) this.scratch = document.createElement('canvas');
    const sc = this.scratch;
    if (sc.width < px || sc.height < px) sc.width = sc.height = Math.max(px, 128);
    const g = sc.getContext('2d');
    const ox = S / 2;
    const oy = S * 0.76;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, sc.width, sc.height);
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.save();
    g.translate(ox, oy);
    g.lineJoin = 'round';
    g.lineCap = 'round';
    body(g);
    g.restore();
    g.globalCompositeOperation = 'source-atop';
    const lg = g.createLinearGradient(ox - u * 0.55, oy - u * 1.4, ox + u * 0.55, oy + u * 0.1);
    lg.addColorStop(0, 'rgba(255,255,255,0.3)');
    lg.addColorStop(0.45, 'rgba(255,255,255,0)');
    lg.addColorStop(1, 'rgba(24,8,64,0.36)');
    g.fillStyle = lg;
    g.fillRect(0, 0, S, S);
    const ao = g.createRadialGradient(ox, oy - u * 0.62, u * 0.38, ox, oy - u * 0.62, u * 1.0);
    ao.addColorStop(0, 'rgba(12,4,40,0)');
    ao.addColorStop(1, 'rgba(12,4,40,0.26)');
    g.fillStyle = ao;
    g.fillRect(0, 0, S, S);
    const sp = g.createRadialGradient(ox - u * 0.2, oy - u * 1.0, 0, ox - u * 0.2, oy - u * 1.0, u * 0.34);
    sp.addColorStop(0, 'rgba(255,255,255,0.28)');
    sp.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = sp;
    g.fillRect(0, 0, S, S);
    g.globalCompositeOperation = 'source-over';
    ctx.drawImage(sc, 0, 0, px, px, x - ox, y - oy, S, S);
  }

  drawCameo(ctx) {
    const c = this.cameo;
    if (!c) return;
    const b = this.board;
    const team = this.theme.teams[c.seat];
    const sh = team.shades;
    const k = c.k;
    const slide = k < 0.22 ? ease.outBack(k / 0.22) - 1 : k > 0.8 ? ease.inOut((k - 0.8) / 0.2) : 0;
    const hgt = b.size * 0.25;
    const cy = b.y + b.size / 2;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, b.y - 40, this.w, b.size + 80);
    ctx.clip();
    ctx.translate(b.x + b.size / 2 + slide * this.w * 1.2, cy);
    ctx.rotate(-0.07);
    const W = Math.max(this.w, b.size) * 1.3;
    const g = ctx.createLinearGradient(-W / 2, 0, W / 2, 0);
    g.addColorStop(0, sh.dark);
    g.addColorStop(0.5, sh.main);
    g.addColorStop(1, sh.dark);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(-W / 2, -hgt / 2 + 6, W, hgt);
    ctx.fillStyle = g;
    ctx.fillRect(-W / 2, -hgt / 2, W, hgt);
    // speed lines
    ctx.save();
    ctx.beginPath();
    ctx.rect(-W / 2, -hgt / 2, W, hgt);
    ctx.clip();
    ctx.strokeStyle = rgba('#ffffff', 0.22);
    ctx.lineWidth = 3;
    for (let i = 0; i < 12; i++) {
      const y = -hgt / 2 + ((i * 37) % 100) / 100 * hgt;
      const off = ((this.time * 900 + i * 173) % (W * 1.2)) - W * 0.6;
      ctx.beginPath();
      ctx.moveTo(off, y);
      ctx.lineTo(off + 70 + (i % 3) * 40, y);
      ctx.stroke();
    }
    ctx.restore();
    ctx.lineWidth = 3;
    ctx.strokeStyle = INK;
    ctx.beginPath();
    ctx.moveTo(-W / 2, -hgt / 2);
    ctx.lineTo(W / 2, -hgt / 2);
    ctx.moveTo(-W / 2, hgt / 2);
    ctx.lineTo(W / 2, hgt / 2);
    ctx.stroke();
    // character
    c.anim.t = this.time;
    c.anim.flap = 1;
    const u = hgt * 0.86;
    if (team.custom) {
      this.drawCustomCameo(ctx, c, team, b, hgt, u);
      ctx.restore();
      return;
    }
    drawCharacter(ctx, team.char, -b.size * 0.27, hgt * 0.56, u, c.anim, sh);
    // word
    const size = Math.min(hgt * 0.46, (b.size * 0.52) / Math.max(3, c.text.length) * 1.7);
    ctx.font = `${size}px ${this.theme.font}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(5, size * 0.2);
    ctx.strokeStyle = INK;
    ctx.strokeText(c.text, b.size * 0.14, 2);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(c.text, b.size * 0.14, 2);
    ctx.restore();
  }

  /** The banner for the custom teams: who did it, and to whom. */
  drawCustomCameo(ctx, c, team, b, hgt, u) {
    const sh = team.shades;
    const vTeam = c.victim ? this.theme.teams[c.victim.seat] : null;
    c.anim.t = this.time;
    drawAvatar(ctx, team, c.mk, -b.size * 0.37, hgt * 0.56, u, c.anim, sh);
    if (vTeam) {
      c.vanim.t = this.time;
      ctx.save();
      ctx.translate(b.size * 0.37, hgt * 0.56);
      ctx.rotate(0.12);
      drawAvatar(ctx, vTeam, c.victim.k, 0, 0, u * 0.9, c.vanim, vTeam.shades);
      ctx.restore();
    }
    const room = b.size * (vTeam ? 0.4 : 0.62);
    const cx = vTeam ? 0 : b.size * 0.12;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    const line = (str, base, y, fill) => {
      ctx.font = `${base}px ${this.theme.font}`;
      const w = ctx.measureText(str).width;
      const size = w > room ? base * (room / w) : base;
      ctx.font = `${size}px ${this.theme.font}`;
      ctx.lineWidth = Math.max(4, size * 0.2);
      ctx.strokeStyle = INK;
      ctx.strokeText(str, cx, y);
      ctx.fillStyle = fill;
      ctx.fillText(str, cx, y);
    };
    line(c.text, hgt * 0.34, -hgt * 0.24, '#ffffff');
    line(c.sub, hgt * 0.22, hgt * 0.02, this.theme.ui.accent);
    if (vTeam) line(c.victim.name + (c.victim.extra > 0 ? ` +${c.victim.extra}` : '') + '!', hgt * 0.34, hgt * 0.28, '#ffffff');
  }

  /** Ease tokens toward their resting places and let moods wear off. */
  stepTokens(dtReal) {
    const f = 1 - Math.exp(-dtReal * 14 * Math.max(1, this.speed));
    for (const tk of this.tokens) {
      if (!tk.busy) {
        tk.x += (tk.tx - tk.x) * f;
        tk.y += (tk.ty - tk.y) * f;
        tk.scale += (tk.ts - tk.scale) * f;
      }
      if (tk.moodT > 0 && tk.moodT < 90) {
        tk.moodT -= dtReal;
        if (tk.moodT <= 0) tk.mood = tk.pos === HOME_POS ? 'happy' : 'idle';
      }
      tk.flap = Math.max(0, tk.flap - dtReal * 3);
    }
  }

  /** The 3D board and animals, then the speech bubbles on top. */
  drawWorld(ctx, dtReal) {
    const w = this.world;
    w.ensure(this);
    this.stepTokens(dtReal);
    w.update(this, dtReal);
    if (!w.render(ctx)) return;
    for (let i = this.bubbles.length - 1; i >= 0; i--) {
      const bb = this.bubbles[i];
      bb.life += dtReal;
      if (bb.life >= bb.max) {
        this.bubbles.splice(i, 1);
        continue;
      }
      const [x, y] = w.project(bb.tk.x, bb.tk.y, bb.tk.lift + 1.35);
      this.drawBubble(ctx, x, y, bb);
    }
  }

  drawGame(ctx, dtReal) {
    if (this.w3) {
      this.drawWorld(ctx, dtReal);
      return;
    }
    if (!this.ensureBoardLayer()) return;
    const b = this.board;
    const { margin, cell } = boardMetrics(b.size);
    const pad = this.boardPad;
    ctx.drawImage(this.boardLayer, b.x - pad, b.y - pad, b.size + pad * 2, b.size + pad * 2);

    const t = this.time;
    // glints on the star cells
    if (this.quality === 'high') {
      ctx.fillStyle = '#ffffff';
      STAR_CELLS.forEach((idx, i) => {
        const a = Math.max(0, Math.sin(t * 1.8 + i * 1.7));
        if (a < 0.05) return;
        const [gx, gy] = TRACK[idx];
        const [px, py] = this.toPx(gx + 0.72, gy + 0.28);
        const r = cell * 0.2 * a;
        ctx.globalAlpha = a;
        ctx.beginPath();
        ctx.moveTo(px, py - r);
        ctx.quadraticCurveTo(px, py, px + r, py);
        ctx.quadraticCurveTo(px, py, px, py + r);
        ctx.quadraticCurveTo(px, py, px - r, py);
        ctx.quadraticCurveTo(px, py, px, py - r);
        ctx.fill();
      });
      ctx.globalAlpha = 1;
    }

    // pulse around the active player's yard
    if (this.activeSeat >= 0 && this.active[this.activeSeat]) {
      const [ox, oy] = YARD_ORIGIN[this.cornerOf(this.activeSeat)];
      const [px, py] = this.toPx(ox, oy);
      const pulse = 0.5 + Math.sin(t * 4) * 0.5;
      const inset = cell * 0.16;
      roundRectPath(ctx, px + inset, py + inset, cell * 6 - inset * 2, cell * 6 - inset * 2, cell * 0.75);
      ctx.lineWidth = cell * (0.1 + pulse * 0.08);
      ctx.strokeStyle = rgba('#ffffff', 0.5 + pulse * 0.45);
      ctx.stroke();
    }

    // where each movable token would land
    if (this.movable) {
      const sh = this.theme.teams[this.movable.seat].shades;
      const pulse = 0.5 + Math.sin(t * 6) * 0.5;
      for (const [gx, gy] of this.movable.dests) {
        const [px, py] = this.toPx(gx, gy);
        ctx.beginPath();
        ctx.arc(px, py, cell * (0.24 + pulse * 0.1), 0, TAU);
        ctx.fillStyle = rgba(sh.main, 0.55);
        ctx.fill();
        ctx.lineWidth = Math.max(1.5, cell * 0.07);
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();
      }
    }

    // tokens, back to front
    this.stepTokens(dtReal);
    const order = this.tokens.slice().sort((p, q) => (p.busy - q.busy) || (p.y - q.y) || (p.x - q.x));
    for (const tk of order) this.drawToken(ctx, tk, dtReal);

    for (let i = this.bubbles.length - 1; i >= 0; i--) {
      const bb = this.bubbles[i];
      bb.life += dtReal;
      if (bb.life >= bb.max) {
        this.bubbles.splice(i, 1);
        continue;
      }
      const [x, y] = this.toPx(bb.tk.x, bb.tk.y);
      const u = cell * this.unitOf(bb.tk.seat) * bb.tk.scale;
      this.drawBubble(ctx, x, y - u * 1.45 - bb.tk.lift * cell, bb);
    }
    void margin;
  }

  frame(now) {
    const dtReal = clamp((now - this.last) / 1000, 0, 0.05);
    this.last = now;
    this.time += dtReal;
    this.frameNo++;
    this.w3 = this.useWorld();
    if (!this.paused) this.tweens.update(dtReal * this.speed);
    this.fx.update(dtReal);

    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.backdrop.draw(ctx, this.time, dtReal, this.quality);

    ctx.save();
    if (this.shakeAmt > 0.2) {
      ctx.translate(rand(-1, 1) * this.shakeAmt, rand(-1, 1) * this.shakeAmt);
      this.shakeAmt *= Math.pow(0.002, dtReal);
    } else {
      this.shakeAmt = 0;
    }
    if (this.scene === 'game') this.drawGame(ctx, dtReal);
    else this.drawStage(ctx, dtReal);
    ctx.restore();

    if (this.party) {
      if (this.time > this.party.until) {
        this.party = null;
      } else if (this.time > this.party.next) {
        this.party.next = this.time + 0.7;
        const sh = this.theme.teams[this.party.seat].shades;
        this.fx.confetti(this.w, [sh.main, sh.light, '#ffffff', ...this.theme.fx.sparks], 44);
      }
    }
    if (this.scene === 'game') this.drawCameo(ctx);
    this.fx.draw(ctx, this.w, this.h);
    if (this.frameNo % 2 === 0) this.drawPortraits(dtReal * 2);
  }
}
