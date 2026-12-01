// Vibration patterns. Durations are milliseconds; arrays alternate
// vibrate / pause. Android browsers and the Android app use the Vibration
// API. iPhones have no such API, so there a hidden switch control is toggled
// instead, which makes recent versions of iOS give a light tick.

export const PATTERNS = {
  tap: 8,
  roll: [10, 45, 10, 45, 10, 60, 14],
  land: 18,
  hop: 7,
  exit: [12, 30, 20],
  capture: [35, 45, 70],
  hit: [90, 40, 45],
  home: [15, 35, 15, 35, 45],
  six: [18, 30, 18, 30, 32],
  turn: 14,
  burn: [45, 60, 45],
  win: [40, 60, 40, 60, 40, 60, 150],
  lose: [130],
  error: [30, 40, 30],
  link: [20, 40, 20],
  // one feel per hero power, played when that hero captures
  power_lightning: [8, 20, 8, 20, 60],
  power_web: [12, 40, 12],
  power_flame: [20, 30, 20, 30, 20, 30, 20],
  power_blast: [70, 30, 25],
  power_slash: [10, 25, 10, 25, 10],
  power_roots: [25, 35, 45, 35, 60],
  power_psychic: [15, 60, 15, 60, 40],
  power_venom: [14, 30, 14, 30, 14],
  power_shock: [110, 50, 40],
  power_splash: [14, 30, 14, 30, 40],
  power_claw: [10, 20, 10, 20, 10, 20, 24],
  power_gust: [30, 40, 18, 40, 10],
  power_leaf: [8, 24, 8, 24, 8, 24, 30],
  // how an animal moves: a soft tap on a 1, firmer with every number up to 5, a rapid burst for the sprint on a 6,
  // a double pulse for the dance; `tick` is the die's later bounces
  step1: 4,
  step2: 6,
  step3: 8,
  step4: 11,
  step5: [9, 16, 9],
  tick: 6,
  sprint: [8, 14, 8, 14, 8, 14, 8, 14, 8],
  dance: [18, 50, 18],
};

export class Haptics {
  constructor(settings) {
    this.settings = settings;
    this.lastHop = 0;
    this.native = typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
    this.label = null;
    if (!this.native && typeof document !== 'undefined') this.buildSwitch();
  }

  /** True when the Vibration API is present. iOS ticks are best effort. */
  get supported() {
    return this.native;
  }

  buildSwitch() {
    try {
      const label = document.createElement('label');
      label.setAttribute('aria-hidden', 'true');
      label.style.cssText = 'position:fixed;left:-99px;top:-99px;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none';
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.setAttribute('switch', '');
      input.tabIndex = -1;
      label.appendChild(input);
      document.body.appendChild(label);
      this.label = label;
    } catch {
      this.label = null;
    }
  }

  tick() {
    try {
      if (this.label) this.label.click();
    } catch {
      /* ignore */
    }
  }

  fire(name) {
    if (!this.settings.get('haptics')) return;
    const pattern = PATTERNS[name];
    if (pattern === undefined) return;
    if (name === 'hop' || name.startsWith('step')) {
      const now = performance.now();
      if (now - this.lastHop < 45) return;
      this.lastHop = now;
    }
    if (this.native) {
      try {
        navigator.vibrate(pattern);
      } catch {
        /* blocked until the first tap; nothing to do */
      }
      return;
    }
    // iOS fallback: one tick per vibrate segment
    const list = Array.isArray(pattern) ? pattern : [pattern];
    let at = 0;
    list.forEach((ms, i) => {
      if (i % 2 === 0) {
        if (at === 0) this.tick();
        else setTimeout(() => this.tick(), at);
      }
      at += ms;
    });
  }

  stop() {
    if (this.native) {
      try {
        navigator.vibrate(0);
      } catch {
        /* ignore */
      }
    }
  }
}
