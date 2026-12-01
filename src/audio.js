// All sound is synthesised with the Web Audio API, so there are no audio
// files to load. Levels are deliberately gentle: short envelopes, soft
// waveforms, a touch of reverb, and a compressor on the way out.

const midi = (m) => 440 * Math.pow(2, (m - 69) / 12);
const PENTA = [0, 2, 4, 7, 9];

export class Sound {
  constructor(settings) {
    this.settings = settings;
    this.ctx = null;
    this.theme = null;
    this.musicTimer = null;
    this.step = 0;
    this.nextTime = 0;
    this.wantMusic = false;
    settings.onChange((key) => {
      if (key === 'volume' || key === 'sound') this.applyLevels();
      if (key === 'music') this.syncMusic();
    });
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (!this.ctx) return;
        if (document.hidden) this.ctx.suspend().catch(() => {});
        else this.ctx.resume().catch(() => {});
      });
    }
  }

  /** Must be called from a tap or key press: browsers block audio until then. */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      const ctx = new AC();
      this.ctx = ctx;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -20;
      comp.knee.value = 18;
      comp.ratio.value = 5;
      comp.attack.value = 0.004;
      comp.release.value = 0.2;
      this.master = ctx.createGain();
      this.master.gain.value = 0.85;
      this.master.connect(comp).connect(ctx.destination);

      this.reverb = ctx.createConvolver();
      this.reverb.buffer = this.impulse(1.7);
      const wet = ctx.createGain();
      wet.gain.value = 0.5;
      this.reverb.connect(wet).connect(this.master);

      this.sfx = ctx.createGain();
      this.sfx.connect(this.master);
      const sfxSend = ctx.createGain();
      sfxSend.gain.value = 0.22;
      this.sfx.connect(sfxSend).connect(this.reverb);

      this.music = ctx.createGain();
      this.music.connect(this.master);
      const musicSend = ctx.createGain();
      musicSend.gain.value = 0.5;
      this.music.connect(musicSend).connect(this.reverb);

      this.noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

      this.applyLevels();
      this.syncMusic();
    } catch {
      this.ctx = null;
    }
  }

  impulse(seconds) {
    const ctx = this.ctx;
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6);
    }
    return buf;
  }

  applyLevels() {
    if (!this.ctx) return;
    const on = this.settings.get('sound');
    const vol = this.settings.get('volume');
    this.sfx.gain.setTargetAtTime(on ? 0.5 * vol : 0, this.ctx.currentTime, 0.03);
    this.music.gain.setTargetAtTime(0.2 * vol, this.ctx.currentTime, 0.2);
  }

  setTheme(theme) {
    this.theme = theme;
    this.step = 0;
  }

  get ready() {
    return !!this.ctx && this.settings.get('sound');
  }

  // ------------------------------------------------------- primitives ---

  tone({ type = 'sine', f, f2, t = 0, dur = 0.2, vol = 0.2, attack = 0.006, bus, lp }) {
    const ctx = this.ctx;
    const t0 = ctx.currentTime + t;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f, t0);
    if (f2) osc.frequency.exponentialRampToValueAtTime(f2, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    let node = osc;
    if (lp) {
      const filt = ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.value = lp;
      node.connect(filt);
      node = filt;
    }
    node.connect(g).connect(bus || this.sfx);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  noise({ t = 0, dur = 0.1, vol = 0.2, kind = 'bandpass', f = 2000, f2, q = 1.2, bus }) {
    const ctx = this.ctx;
    const t0 = ctx.currentTime + t;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const filt = ctx.createBiquadFilter();
    filt.type = kind;
    filt.frequency.setValueAtTime(f, t0);
    if (f2) filt.frequency.exponentialRampToValueAtTime(f2, t0 + dur);
    filt.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filt).connect(g).connect(bus || this.sfx);
    src.start(t0, Math.random() * 0.5);
    src.stop(t0 + dur + 0.05);
  }

  bell(m, t = 0, vol = 0.1, dur = 0.5) {
    const f = midi(m);
    this.tone({ f, t, dur, vol });
    this.tone({ f: f * 2.76, t, dur: dur * 0.5, vol: vol * 0.28 });
    this.tone({ f: f * 5.4, t, dur: dur * 0.25, vol: vol * 0.1 });
  }

  note(deg) {
    const m = this.theme ? this.theme.music : { root: 48, scale: [0, 2, 4, 5, 7, 9, 11] };
    const n = m.scale.length;
    return m.root + m.scale[((deg % n) + n) % n] + 12 * Math.floor(deg / n);
  }

  // ----------------------------------------------------------- sounds ---

  play(name, arg) {
    if (!this.ready) return;
    try {
      this[name](arg);
    } catch {
      /* a failed sound must never break the game */
    }
  }

  tap() {
    this.tone({ f: 720, f2: 520, dur: 0.06, vol: 0.1, type: 'triangle' });
  }

  roll() {
    let t = 0;
    for (let i = 0; i < 8; i++) {
      this.noise({ t, dur: 0.035, vol: 0.2 - i * 0.012, f: 1700 + Math.random() * 1800, q: 3 });
      this.tone({ type: 'triangle', f: 240 + Math.random() * 160, t, dur: 0.04, vol: 0.06 });
      t += 0.05 + i * 0.012 + Math.random() * 0.02;
    }
  }

  /** The die bouncing on the board: a wooden knock and a click, quieter with each bounce (i = 0, 1, 2, 3). */
  clatter(i = 0) {
    const v = [0.2, 0.13, 0.08, 0.04][Math.min(3, i)];
    this.tone({ type: 'sine', f: 190 - i * 12, f2: 95, dur: 0.09, vol: v * 1.1 });
    this.tone({ type: 'triangle', f: 520 + Math.random() * 120, f2: 300, dur: 0.045, vol: v * 0.5 });
    this.noise({ dur: 0.03, vol: v, f: 2600 + Math.random() * 900, q: 2.5 });
    if (i === 0) this.noise({ t: 0.02, dur: 0.07, vol: v * 0.4, kind: 'lowpass', f: 700 });
  }

  land() {
    this.noise({ dur: 0.05, vol: 0.2, f: 1400, q: 2 });
    this.tone({ type: 'triangle', f: 210, f2: 150, dur: 0.11, vol: 0.2 });
  }

  six() {
    const base = this.note(7) + 12;
    [0, 4, 7, 12].forEach((s, i) => this.bell(base + s, i * 0.065, 0.085, 0.45));
  }

  hop(i = 0) {
    const kind = this.theme ? this.theme.sound.hop : 'pop';
    const root = (this.theme ? this.theme.music.root : 48) + 24;
    const m = root + PENTA[i % 5] + 12 * Math.floor(i / 5);
    const f = midi(m);
    if (kind === 'chime') {
      this.bell(m, 0, 0.075, 0.28);
    } else if (kind === 'wood') {
      this.tone({ type: 'triangle', f: f * 0.5, f2: f * 0.44, dur: 0.08, vol: 0.17 });
      this.noise({ dur: 0.02, vol: 0.07, f: 2600, q: 2 });
    } else if (kind === 'blip') {
      this.tone({ type: 'triangle', f: f * 0.9, f2: f, dur: 0.09, vol: 0.12 });
      this.tone({ f: f * 2, dur: 0.06, vol: 0.03 });
    } else {
      this.tone({ f: f * 1.3, f2: f * 0.8, dur: 0.07, vol: 0.14 });
    }
  }

  /**
   * A footfall that matches how an animal moves. Soft, and quieter than the
   * board sounds. { kind, speed } where speed runs 0 (a slow step) to 1 (a sprint).
   */
  step({ kind = 'paw', speed = 0 } = {}) {
    const v = 0.05 + 0.04 * speed;
    const rnd = (a, b) => a + Math.random() * (b - a);
    switch (kind) {
      case 'splash':
        this.noise({ dur: 0.14, vol: v * 1.4, f: rnd(900, 1400), f2: 400, q: 0.9 });
        if (speed > 0.7) this.noise({ dur: 0.1, vol: v, kind: 'highpass', f: 3500 });
        break;
      case 'flap':
        this.noise({ dur: 0.12, vol: v * 1.1, f: 600, f2: 1400, q: 0.8 });
        this.noise({ t: 0.07, dur: 0.08, vol: v * 0.7, f: 900, f2: 500, q: 0.8 });
        break;
      case 'croak':
        this.tone({ type: 'triangle', f: rnd(150, 200), f2: rnd(240, 320), dur: 0.1, vol: v * 1.5 });
        break;
      case 'flutter':
        this.noise({ dur: 0.07, vol: v * 0.9, f: 2400, q: 1.5 });
        this.noise({ t: 0.05, dur: 0.06, vol: v * 0.7, f: 2000, q: 1.5 });
        break;
      case 'hum': // a beetle's wings: a short low buzz
        this.tone({ type: 'sawtooth', f: rnd(150, 175), f2: rnd(185, 210), dur: 0.11, vol: v * 0.5, lp: 900 });
        this.tone({ type: 'sawtooth', f: rnd(300, 340), dur: 0.08, vol: v * 0.2, lp: 1400 });
        break;
      case 'chitter':
        [0, 0.04, 0.08].forEach((t) => this.noise({ t, dur: 0.025, vol: v * 0.8, f: rnd(3000, 4500), q: 3 }));
        break;
      default: // paw
        this.tone({ type: 'sine', f: rnd(110, 150), f2: 70, dur: 0.1, vol: v * 3 });
        this.noise({ dur: 0.05, vol: v, kind: 'lowpass', f: 900 });
    }
  }

  /** A short rising rush when an animal goes all out on a 6. */
  sprint() {
    this.noise({ dur: 0.3, vol: 0.05, f: 400, f2: 2800, q: 0.8 });
  }

  /** A bright little jingle for dancing in the safe house. */
  dance() {
    const base = this.note(0) + 24;
    [0, 4, 7, 4, 9].forEach((s, i) => this.bell(base + s, i * 0.09, 0.06, 0.3));
  }

  exit() {
    this.noise({ dur: 0.26, vol: 0.09, f: 500, f2: 2600, q: 1.5 });
    this.bell(this.note(4) + 12, 0.05, 0.08, 0.3);
    this.bell(this.note(7) + 12, 0.14, 0.08, 0.35);
  }

  capture() {
    const kind = this.theme ? this.theme.sound.capture : 'punch';
    if (kind === 'laser') {
      this.tone({ type: 'sawtooth', f: 1500, f2: 170, dur: 0.3, vol: 0.11, lp: 2600 });
      this.noise({ dur: 0.12, vol: 0.1, f: 3200, q: 1 });
    } else if (kind === 'poof') {
      this.noise({ dur: 0.34, vol: 0.2, kind: 'lowpass', f: 1300, f2: 300 });
      [12, 9, 5].forEach((s, i) => this.bell(this.note(0) + 24 + s, i * 0.07, 0.07, 0.4));
    } else if (kind === 'splash') {
      this.noise({ dur: 0.5, vol: 0.2, f: 1500, f2: 350, q: 0.8 });
      this.noise({ t: 0.05, dur: 0.3, vol: 0.1, kind: 'highpass', f: 3000 });
    } else {
      this.noise({ dur: 0.07, vol: 0.2, kind: 'highpass', f: 1800 });
      this.tone({ type: 'square', f: 300, f2: 90, dur: 0.14, vol: 0.12, lp: 1200 });
    }
    this.tone({ f: 105, f2: 48, dur: 0.26, vol: 0.34 });
  }

  /**
   * The capture sound of a hero power. Short, soft and low in level: the same
   * quiet thud sits under every one so the game's loudness stays even.
   */
  power(kind = 'shock') {
    const rnd = (a, b) => a + Math.random() * (b - a);
    switch (kind) {
      case 'lightning':
        this.noise({ dur: 0.09, vol: 0.14, kind: 'highpass', f: 4200, f2: 1800 });
        this.tone({ type: 'sawtooth', f: 1900, f2: 220, dur: 0.18, vol: 0.05, lp: 3000 });
        this.tone({ f: 90, f2: 48, dur: 0.32, vol: 0.14 });
        break;
      case 'web':
        this.tone({ type: 'sine', f: 480, f2: 1700, dur: 0.08, vol: 0.09 });
        this.noise({ dur: 0.06, vol: 0.05, f: 3200, q: 2 });
        this.tone({ type: 'triangle', f: 1300, f2: 900, t: 0.09, dur: 0.1, vol: 0.04 });
        this.tone({ f: 100, f2: 60, dur: 0.16, vol: 0.1 });
        break;
      case 'flame':
        this.noise({ dur: 0.45, vol: 0.13, kind: 'lowpass', f: 1000, f2: 280 });
        for (let i = 0; i < 4; i++) this.noise({ t: rnd(0.05, 0.4), dur: 0.03, vol: 0.06, f: rnd(2200, 4200), q: 3 });
        this.tone({ f: 95, f2: 55, dur: 0.24, vol: 0.12 });
        break;
      case 'blast':
        this.tone({ type: 'square', f: 900, f2: 140, dur: 0.22, vol: 0.06, lp: 2400 });
        this.noise({ dur: 0.07, vol: 0.1, kind: 'highpass', f: 2400 });
        this.tone({ f: 80, f2: 44, dur: 0.3, vol: 0.18 });
        break;
      case 'slash':
        [0, 0.07, 0.14].forEach((t) => {
          this.noise({ t, dur: 0.08, vol: 0.09, kind: 'highpass', f: 3400, f2: 6200 });
          this.tone({ type: 'triangle', f: 1800, f2: 900, t, dur: 0.07, vol: 0.035 });
        });
        this.tone({ f: 110, f2: 62, t: 0.14, dur: 0.16, vol: 0.1 });
        break;
      case 'roots':
        this.noise({ dur: 0.42, vol: 0.1, kind: 'lowpass', f: 420, f2: 950, q: 0.8 });
        this.tone({ type: 'triangle', f: 110, f2: 170, dur: 0.3, vol: 0.1 });
        for (let i = 0; i < 3; i++) this.noise({ t: rnd(0.05, 0.35), dur: 0.03, vol: 0.06, f: rnd(900, 1600), q: 4 });
        break;
      case 'psychic':
        this.tone({ type: 'sine', f: 620, f2: 300, dur: 0.42, vol: 0.06, attack: 0.08 });
        [0, 4].forEach((s, i) => this.bell(this.note(s) + 36, i * 0.09, 0.05, 0.5));
        this.tone({ f: 90, f2: 55, dur: 0.22, vol: 0.09 });
        break;
      case 'venom':
        this.noise({ dur: 0.32, vol: 0.05, kind: 'highpass', f: 5200 });
        [0.03, 0.13, 0.24].forEach((t) => this.tone({ type: 'sine', f: rnd(380, 520), f2: rnd(700, 900), t, dur: 0.06, vol: 0.05 }));
        this.tone({ type: 'sine', f: 300, f2: 120, dur: 0.34, vol: 0.08 });
        this.tone({ f: 95, f2: 55, dur: 0.2, vol: 0.1 });
        break;
      case 'splash': // a wave and a few drops
        this.noise({ dur: 0.45, vol: 0.12, f: 1500, f2: 380, q: 0.8 });
        this.noise({ t: 0.04, dur: 0.3, vol: 0.05, kind: 'highpass', f: 3400 });
        [0.08, 0.17, 0.26].forEach((t) => this.tone({ type: 'sine', f: rnd(500, 700), f2: rnd(900, 1300), t, dur: 0.06, vol: 0.04 }));
        this.tone({ f: 95, f2: 50, dur: 0.24, vol: 0.1 });
        break;
      case 'claw': // three quick swipes
        [0, 0.05, 0.1].forEach((t) => this.noise({ t, dur: 0.07, vol: 0.09, kind: 'highpass', f: 3600, f2: 1800 }));
        this.tone({ type: 'sawtooth', f: 520, f2: 140, dur: 0.16, vol: 0.04, lp: 1800 });
        this.tone({ f: 100, f2: 55, dur: 0.18, vol: 0.1 });
        break;
      case 'gust': // a rush of air and a flutter
        this.noise({ dur: 0.4, vol: 0.1, f: 500, f2: 2400, q: 0.7 });
        [0.1, 0.17, 0.24, 0.31].forEach((t) => this.noise({ t, dur: 0.05, vol: 0.05, f: 1200, q: 1.5 }));
        this.tone({ f: 120, f2: 70, dur: 0.16, vol: 0.07 });
        break;
      case 'leaf': // rustle and a soft pop
        this.noise({ dur: 0.34, vol: 0.07, kind: 'highpass', f: 4200 });
        [0.05, 0.14, 0.2].forEach((t) => this.noise({ t, dur: 0.05, vol: 0.05, f: rnd(2500, 4000), q: 2 }));
        this.tone({ type: 'sine', f: 280, f2: 520, dur: 0.1, vol: 0.07 });
        this.tone({ f: 100, f2: 60, dur: 0.14, vol: 0.08 });
        break;
      default: // shock
        this.tone({ f: 90, f2: 38, dur: 0.46, vol: 0.3 });
        this.noise({ dur: 0.34, vol: 0.18, kind: 'lowpass', f: 650, f2: 150 });
        this.noise({ dur: 0.05, vol: 0.12, kind: 'highpass', f: 1800 });
    }
  }

  home() {
    const base = this.note(0) + 24;
    [0, 4, 7, 12, 16].forEach((s, i) => this.bell(base + s, i * 0.08, 0.09, 0.6));
    this.noise({ t: 0.1, dur: 0.6, vol: 0.03, kind: 'highpass', f: 6000 });
  }

  finish() {
    const base = this.note(0) + 12;
    [[0, 0], [4, 0.12], [7, 0.24], [12, 0.36], [7, 0.54], [12, 0.66], [16, 0.9]].forEach(([s, t]) => {
      this.tone({ type: 'triangle', f: midi(base + s), t, dur: 0.3, vol: 0.14 });
      this.bell(base + s + 12, t, 0.05, 0.4);
    });
    [0, 4, 7].forEach((s) => this.tone({ f: midi(base + s - 12), t: 0.9, dur: 1.2, vol: 0.07, attack: 0.05 }));
  }

  lose() {
    const base = this.note(0) + 12;
    [[7, 0], [4, 0.2], [0, 0.4]].forEach(([s, t]) => this.tone({ type: 'triangle', f: midi(base + s), t, dur: 0.4, vol: 0.1 }));
  }

  turn() {
    this.tone({ f: midi(this.note(4) + 24), dur: 0.09, vol: 0.045 });
    this.tone({ f: midi(this.note(7) + 24), t: 0.07, dur: 0.12, vol: 0.045 });
  }

  noMove() {
    this.tone({ type: 'triangle', f: 330, f2: 230, dur: 0.2, vol: 0.09 });
  }

  burn() {
    [0, -3, -7].forEach((s, i) => this.tone({ type: 'triangle', f: midi(64 + s), t: i * 0.11, dur: 0.18, vol: 0.1 }));
  }

  link() {
    this.bell(72, 0, 0.09, 0.3);
    this.bell(79, 0.1, 0.09, 0.4);
  }

  error() {
    this.tone({ type: 'triangle', f: 220, f2: 160, dur: 0.22, vol: 0.1 });
  }

  // ------------------------------------------------------------ music ---

  setMusicWanted(on) {
    this.wantMusic = on;
    this.syncMusic();
  }

  syncMusic() {
    const on = this.ctx && this.wantMusic && this.settings.get('music');
    if (on && !this.musicTimer) {
      this.nextTime = this.ctx.currentTime + 0.15;
      this.musicTimer = setInterval(() => this.schedule(), 110);
    } else if (!on && this.musicTimer) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  schedule() {
    if (!this.ctx || !this.theme || this.ctx.state !== 'running') return;
    const m = this.theme.music;
    const stepDur = 60 / m.bpm / 2;
    if (this.nextTime < this.ctx.currentTime) this.nextTime = this.ctx.currentTime + 0.05;
    while (this.nextTime < this.ctx.currentTime + 0.5) {
      this.musicStep(this.step, this.nextTime - this.ctx.currentTime, stepDur, m);
      this.nextTime += stepDur;
      this.step++;
    }
  }

  musicStep(step, t, stepDur, m) {
    const pos = step % 8;
    const bar = Math.floor(step / 8) % m.chords.length;
    const deg = m.chords[bar];
    const bus = this.music;
    const late = pos % 2 ? m.swing * stepDur : 0;
    if (pos === 0) {
      // pad chord for the whole bar
      [0, 2, 4].forEach((d, i) => {
        this.tone({ type: m.pad, f: midi(this.note(deg + d) + 12), t, dur: stepDur * 8.5, vol: 0.05 - i * 0.008, attack: stepDur * 2, bus, lp: 900 });
      });
    }
    if (pos === 0 || pos === 5) {
      this.tone({ f: midi(this.note(deg) - 12), t, dur: stepDur * 2.4, vol: 0.11, attack: 0.02, bus });
    }
    const pattern = [0, 2, 4, 2, 7, 4, 2, 4];
    const play = pos === 0 || pos === 2 || pos === 3 || pos === 5 || pos === 6 || (pos === 7 && (step >> 3) % 2 === 1);
    if (play) {
      const d = deg + pattern[pos] + (Math.floor(step / 32) % 2 === 1 && pos === 6 ? 1 : 0);
      const f = midi(this.note(d) + 24);
      this.tone({ type: m.lead, f, t: t + late, dur: stepDur * 1.6, vol: m.lead === 'square' ? 0.022 : 0.045, bus, lp: 2400 });
    }
  }
}
