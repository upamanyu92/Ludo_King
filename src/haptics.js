// Vibration patterns. Durations are milliseconds; arrays alternate
// vibrate / pause. Android browsers and the Android app use the Vibration
// API. iPhones have no such API, so there a hidden switch control is toggled
// instead, which makes recent versions of iOS give a light tick.

const PATTERNS = {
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
    if (name === 'hop') {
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
