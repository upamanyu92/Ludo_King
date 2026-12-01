// What a player has done: the numbers behind the achievements and leaderboards of
// Google Play Games, and the small save that goes to the player's Google account.
//
// Everything is counted here, on the phone, so the game works the same offline, on
// the web, and before Play Games is set up. A "sink" (playgames.js) is told when an
// achievement is earned or a score is worth posting; without one nothing is sent.

const KEY = 'ludo-realms-progress';

/**
 * The achievements. `key` is the snake_case of the name given in Play Console
 * (Play turns "First Victory" into achievement_first_victory), `steps` makes it
 * incremental. play/GAMES.md lists them for creating in the console.
 */
export const ACHIEVEMENTS = [
  { key: 'first_victory', name: 'First Victory', text: 'Win a game.' },
  { key: 'first_capture', name: 'First Capture', text: "Send an opponent's token back to its yard." },
  { key: 'safe_at_home', name: 'Safe at Home', text: 'Bring a token all the way home.' },
  { key: 'lucky_sixes', name: 'Lucky Sixes', text: 'Roll three sixes in a row.' },
  { key: 'flawless_win', name: 'Flawless Win', text: 'Win a game without losing a token.' },
  { key: 'better_together', name: 'Better Together', text: 'Finish a Bluetooth game with a friend.' },
  { key: 'realm_hopper', name: 'Realm Hopper', text: 'Play a game in four different realms.' },
  { key: 'rising_champion', name: 'Rising Champion', text: 'Win 5 games.', steps: 5 },
  { key: 'ludo_legend', name: 'Ludo Legend', text: 'Win 25 games.', steps: 25 },
  { key: 'token_hunter', name: 'Token Hunter', text: 'Capture 25 tokens.', steps: 25 },
  { key: 'happy_feet', name: 'Happy Feet', text: 'Make an animal dance on a safe house 10 times.', steps: 10 },
];

/** The leaderboards; the quickest win is the smaller the better. */
export const LEADERBOARDS = [
  { key: 'total_wins', name: 'Total Wins', text: 'Games won. Larger is better.' },
  { key: 'quickest_win', name: 'Quickest Win', text: 'Turns taken to win a game. Smaller is better.' },
];

const COUNTERS = ['played', 'wins', 'captures', 'homes', 'dances', 'sixRuns', 'linkGames', 'flawless', 'best'];

/** The preferences that go to the cloud (not the picture settings, which depend on the phone). */
export const SYNCED = ['name', 'theme', 'teams', 'level', 'players', 'cpus', 'speed', 'sound', 'volume', 'music', 'haptics', 'chatter', 'autoMove'];

function fresh() {
  return { played: 0, wins: 0, captures: 0, homes: 0, dances: 0, sixRuns: 0, linkGames: 0, flawless: 0, best: 0, realms: [], done: [], prefsAt: 0 };
}

export class Progress {
  /** `store` is { get(), set(v) } (localStorage by default); `sink` receives unlock, progress, score. */
  constructor({ store = browserStore(), sink = null } = {}) {
    this.store = store;
    this.sink = sink;
    this.data = { ...fresh(), ...(store.get() || {}) };
    this.data.realms = [...(this.data.realms || [])];
    this.data.done = [...(this.data.done || [])];
  }

  save() {
    this.store.set(this.data);
  }

  unlock(key) {
    if (this.data.done.includes(key)) return;
    this.data.done.push(key);
    if (this.sink) this.sink.unlock(key);
  }

  /** Report progress on an incremental achievement. */
  step(key, steps = 1) {
    if (this.data.done.includes(key)) return;
    if (this.sink) this.sink.progress(key, steps);
    const a = ACHIEVEMENTS.find((x) => x.key === key);
    const have = { rising_champion: this.data.wins, ludo_legend: this.data.wins, token_hunter: this.data.captures, happy_feet: this.data.dances }[key] || 0;
    if (a && a.steps && have >= a.steps) this.data.done.push(key);
  }

  // ---- what happens in a game (only for the people on this phone) ----

  gameStarted({ theme }) {
    this.data.played++;
    if (theme && !this.data.realms.includes(theme)) this.data.realms.push(theme);
    if (this.data.realms.length >= 4) this.unlock('realm_hopper');
    this.save();
  }

  /** `run` is how many sixes in a row the player has rolled. */
  rolled(run) {
    if (run === 3) {
      this.data.sixRuns++;
      this.unlock('lucky_sixes');
      this.save();
    }
  }

  captured(count = 1) {
    this.data.captures += count;
    this.unlock('first_capture');
    this.step('token_hunter', count);
    this.save();
  }

  home() {
    this.data.homes++;
    this.unlock('safe_at_home');
    this.save();
  }

  danced() {
    this.data.dances++;
    this.step('happy_feet', 1);
    this.save();
  }

  /** A game is over. `win`: this phone's player won; `turns`: turns it took; `flawless`: no token of theirs was captured. */
  gameEnded({ win, turns = 0, link = false, flawless = false }) {
    if (link) {
      this.data.linkGames++;
      this.unlock('better_together');
    }
    if (win) {
      this.data.wins++;
      this.unlock('first_victory');
      this.step('rising_champion', 1);
      this.step('ludo_legend', 1);
      if (flawless) {
        this.data.flawless++;
        this.unlock('flawless_win');
      }
      if (this.sink) this.sink.score('total_wins', this.data.wins);
      if (turns > 0 && (this.data.best === 0 || turns < this.data.best)) this.data.best = turns;
      if (turns > 0 && this.sink) this.sink.score('quickest_win', turns);
    }
    this.save();
  }

  /**
   * Tell Play Games everything again: after signing in, so that what was earned before (offline,
   * signed out, or on another phone) is not lost. Unlocking and setting a step count are idempotent.
   */
  replay() {
    if (!this.sink) return;
    const d = this.data;
    for (const a of ACHIEVEMENTS) {
      if (d.done.includes(a.key)) this.sink.unlock(a.key);
      else if (a.steps) {
        const have = { rising_champion: d.wins, ludo_legend: d.wins, token_hunter: d.captures, happy_feet: d.dances }[a.key] || 0;
        if (have > 0) this.sink.setSteps(a.key, Math.min(have, a.steps - 1));
      }
    }
    if (d.wins > 0) this.sink.score('total_wins', d.wins);
    if (d.best > 0) this.sink.score('quickest_win', d.best);
  }

  // ---- the save that travels with the Google account ----

  /** Remember when the preferences last changed on this phone. */
  touchPrefs(at = Date.now()) {
    this.data.prefsAt = at;
    this.save();
  }

  /** The cloud save: counts, what is earned, and the preferences in `prefs` (see SYNCED). */
  snapshot(prefs = {}) {
    const d = this.data;
    const stats = {};
    for (const k of COUNTERS) stats[k] = d[k];
    const p = {};
    for (const k of SYNCED) if (prefs[k] !== undefined) p[k] = prefs[k];
    return { v: 1, at: d.prefsAt, stats, realms: [...d.realms], done: [...d.done], prefs: p };
  }

  /**
   * Fold a cloud save into this phone's numbers (the larger of each count, the union of what
   * is earned). Returns { prefs, at } when the cloud's preferences are newer than this phone's,
   * else null; once they are adopted, call touchPrefs(at).
   */
  merge(cloud) {
    if (!cloud || cloud.v !== 1 || typeof cloud !== 'object') return null;
    const d = this.data;
    for (const k of COUNTERS) {
      const v = Number(cloud.stats && cloud.stats[k]);
      if (!Number.isFinite(v) || v < 0) continue;
      if (k === 'best') d.best = d.best === 0 ? v : v === 0 ? d.best : Math.min(d.best, v);
      else d[k] = Math.max(d[k], Math.floor(v));
    }
    for (const r of cloud.realms || []) if (typeof r === 'string' && !d.realms.includes(r)) d.realms.push(r);
    for (const a of cloud.done || []) if (typeof a === 'string' && !d.done.includes(a)) d.done.push(a);
    this.save();
    if (!(Number(cloud.at) > d.prefsAt) || !cloud.prefs) return null;
    const prefs = {};
    for (const k of SYNCED) if (cloud.prefs[k] !== undefined) prefs[k] = cloud.prefs[k];
    return { prefs, at: Number(cloud.at) };
  }
}

function browserStore() {
  return {
    get() {
      try {
        const raw = window.localStorage.getItem(KEY);
        return raw ? JSON.parse(raw) : null;
      } catch {
        return null;
      }
    },
    set(v) {
      try {
        window.localStorage.setItem(KEY, JSON.stringify(v));
      } catch {
        /* storage can be missing or full */
      }
    },
  };
}
