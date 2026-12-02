// Player preferences, kept in this browser's storage when it is available.

const KEY = 'ludo-realms-settings';
const SAVE_KEY = 'ludo-realms-save';

const reducedMotion = (() => {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
})();

export const DEFAULTS = {
  sound: true,
  volume: 0.6,
  music: true,
  haptics: true,
  effects: reducedMotion ? 'low' : 'ultra', // 'ultra' | 'high' (Balanced) | 'low' (Low-Power 2D)
  camera: 'iso', // 'iso' (tilted 3D view) | 'top' (straight down)
  chatter: true,
  autoMove: true,
  speed: 'normal', // 'normal' | 'fast'
  theme: 'wildlife',
  teams: null, // Custom Hero Teams: team id in each seat
  level: 'normal',
  players: 4,
  cpus: 3,
  name: '',
  server: '', // relay address override for online games; empty uses the built-in one
};

function read(key) {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function write(key, value) {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage can be missing or full; the game works without it */
  }
}

export class Settings {
  constructor() {
    this.values = { ...DEFAULTS, ...(read(KEY) || {}) };
    this.listeners = new Set();
  }

  get(key) {
    return this.values[key];
  }

  set(key, value) {
    if (this.values[key] === value) return;
    this.values[key] = value;
    write(KEY, this.values);
    for (const fn of this.listeners) fn(key, value);
  }

  onChange(fn) {
    this.listeners.add(fn);
  }
}

export const savedGame = {
  load: () => read(SAVE_KEY),
  store: (data) => write(SAVE_KEY, data),
  clear: () => write(SAVE_KEY, null),
};
