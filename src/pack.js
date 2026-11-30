// Hero packs: four teams of four characters, described by a teams.json and one
// picture per character. Two ship with the game:
//   custom  - Custom Hero Teams  (public/themes/custom-teams/)
//   legends - Hero Legends       (public/themes/hero-legends/)
//   wildlife - Wildlife & Aquatic (public/themes/wildlife/): sixteen animals in 3D
//
// The build inlines each default JSON and its SVGs, so the game always works
// (even as a single file). At run time it also looks for the folder's
// teams.json and for avatars named like the JSON says, in the order .png,
// .webp, then the declared file, so a person can drop their own artwork in and
// it is picked up without touching code. Edits made inside the game (names,
// quips, photos from the gallery) are laid over the result.

import { isAnimal } from './animal-info.js';

export const PACKS = {
  custom: { dir: 'themes/custom-teams/', name: 'Custom Hero Teams' },
  legends: { dir: 'themes/hero-legends/', name: 'Hero Legends' },
  wildlife: { dir: 'themes/wildlife/', name: 'Wildlife & Aquatic' },
};
export const PACK_IDS = Object.keys(PACKS);
export const isPackId = (id) => Object.prototype.hasOwnProperty.call(PACKS, id);

/** What a hero does to the one it captures. Drives the capture effect, sound and vibration. */
export const POWERS = ['blast', 'lightning', 'flame', 'web', 'slash', 'roots', 'psychic', 'venom', 'shock', 'splash', 'claw', 'gust', 'leaf'];
const POWER_DEFAULTS = ['blast', 'slash', 'lightning', 'shock'];
/** How a hero hurries on a 6: run, fly or swim. Left out, it follows from the power (see gait.js). */
export const FAST_MOVES = ['run', 'fly', 'swim'];
/** Which seat each team colour sits in on the board (clockwise from the corner at the bottom left). */
export const TEAM_SEAT_ORDER = ['red', 'green', 'yellow', 'blue'];
export const ROLE_DEFAULTS = ['Leader', 'Tank', 'Striker', 'Tech'];
const LINE_KINDS = ['rollSix', 'capture', 'captured', 'home'];
const MAX_LINE = 34;

const DEFAULT_COLORS = {
  red: ['#e5384f', '#ffd166'],
  green: ['#2fb86a', '#d6f56b'],
  yellow: ['#f5b82e', '#5a3fd1'],
  blue: ['#2f7bf5', '#8be9ff'],
};

/* build.mjs replaces this with { custom: {json, files}, legends: {json, files}, wildlife: {json, files} } */
/* global __PACKS__ */
const BUILT = typeof __PACKS__ !== 'undefined' ? __PACKS__ : {};
const builtJson = (id) => (BUILT[id] ? BUILT[id].json : null);
const builtFiles = (id) => (BUILT[id] && BUILT[id].files) || {};

const isColor = (v) => typeof v === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v.trim());
/** #abc becomes #aabbcc so every colour can take an alpha suffix. */
const fullHex = (v) => {
  const h = v.trim().toLowerCase();
  return h.length === 4 ? '#' + [...h.slice(1)].map((c) => c + c).join('') : h;
};
const text = (v, fallback, max = 40) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : fallback);

function cleanLines(raw) {
  const out = {};
  for (const kind of LINE_KINDS) {
    const list = raw && Array.isArray(raw[kind]) ? raw[kind] : [];
    out[kind] = list.filter((s) => typeof s === 'string' && s.trim()).map((s) => s.trim().slice(0, MAX_LINE));
  }
  return out;
}

/**
 * Turn the JSON from teams.json into a safe, complete pack: exactly four teams
 * (one per colour) with exactly four members each. Anything missing or broken
 * falls back to the fallback pack (or a plain default) instead of failing.
 */
export function normalizePack(raw, fallback = null, defaultName = 'Custom Hero Teams') {
  const list = raw && Array.isArray(raw.teams) ? raw.teams : [];
  const fb = fallback ? fallback.teams : {};
  const teams = {};
  for (const teamId of TEAM_SEAT_ORDER) {
    const src = list.find((t) => t && t.teamId === teamId) || {};
    const base = fb[teamId];
    const [defMain, defAccent] = DEFAULT_COLORS[teamId];
    const primaryColor = isColor(src.primaryColor) ? fullHex(src.primaryColor) : base ? base.primaryColor : defMain;
    const accentColor = isColor(src.accentColor) ? fullHex(src.accentColor) : base ? base.accentColor : defAccent;
    const members = [];
    for (let i = 0; i < 4; i++) {
      const m = (Array.isArray(src.members) ? src.members[i] : null) || {};
      const bm = base ? base.members[i] : null;
      const lines = cleanLines(m.lines);
      const fbLines = bm ? bm.lines : null;
      for (const kind of LINE_KINDS) if (!lines[kind].length && fbLines) lines[kind] = fbLines[kind].slice();
      members.push({
        id: text(m.id, bm ? bm.id : `${teamId}-${i + 1}`, 32),
        name: text(m.name, bm ? bm.name : `${teamId[0].toUpperCase()}${teamId.slice(1)} ${i + 1}`, 24),
        role: text(m.role, bm ? bm.role : ROLE_DEFAULTS[i], 16),
        avatar: text(m.avatar, bm ? bm.avatar : `avatars/${teamId}-${i + 1}.svg`, 120),
        power: POWERS.includes(m.power) ? m.power : bm ? bm.power : POWER_DEFAULTS[i],
        move: FAST_MOVES.includes(m.move) ? m.move : bm ? bm.move : null,
        // the 3D animal that stands for this hero (Wildlife & Aquatic only)
        animal: typeof m.animal === 'string' && isAnimal(m.animal) ? m.animal : bm ? bm.animal : null,
        lines,
        img: null,
      });
    }
    teams[teamId] = {
      teamId,
      teamName: text(src.teamName, base ? base.teamName : `${teamId[0].toUpperCase()}${teamId.slice(1)} Team`, 24),
      primaryColor,
      accentColor,
      teamLogo: text(src.teamLogo, base ? base.teamLogo : '', 120),
      members,
      logoImg: null,
    };
  }
  return { name: text(raw && raw.packName, fallback ? fallback.name : defaultName, 30), teams };
}

/** The pack that ships inside the build. */
export function builtInPack(id = 'custom') {
  const base = normalizePack(null, null, PACKS[id].name);
  return normalizePack(builtJson(id), base, PACKS[id].name);
}

/** Candidate URLs for one picture, best first: .png, .webp, then the declared file. */
export function avatarCandidates(declared) {
  const clean = String(declared || '').replace(/^\.?\//, '');
  const base = clean.replace(/\.[a-z0-9]+$/i, '');
  const list = [];
  for (const url of [`${base}.png`, `${base}.webp`, clean, `${base}.svg`]) if (url && !list.includes(url)) list.push(url);
  return list;
}

function loadImage(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img.naturalWidth > 0 ? img : null);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/**
 * Load a picture. Files beside the page win (a person's own .png or .webp),
 * so they are probed in order, but only when the page is served from a real
 * origin (the app or a web server): opened as a plain file the probes could
 * not succeed. The pictures built into the page are the last resort.
 */
export async function loadPicture(declared, served = true, packId = 'custom') {
  const candidates = avatarCandidates(declared);
  const files = builtFiles(packId);
  const builtAt = candidates.findIndex((rel) => files[rel]);
  if (served) {
    // only candidates ranked above the built-in one can improve on it
    const upto = builtAt < 0 ? candidates.length : builtAt;
    for (const rel of candidates.slice(0, upto)) {
      const img = await loadImage(PACKS[packId].dir + rel);
      if (img) return img;
    }
  }
  for (const rel of candidates) {
    if (!files[rel]) continue;
    const img = await loadImage(files[rel]);
    if (img) return img;
  }
  return null;
}

async function fetchJson(packId) {
  // opened as a plain file the browser forbids reading neighbours; the built-in copy is used
  if (typeof location !== 'undefined' && location.protocol === 'file:') return null;
  try {
    const res = await fetch(PACKS[packId].dir + 'teams.json', { cache: 'no-store' });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

// ------------------------------------------------------------- edits ---
// What a player changed inside the game: team names, hero names, quips and
// (kept apart, in IndexedDB) gallery portraits. This is plain data so it can
// be checked without a browser.

const QUIP_MAX = 34;

/** A safe copy of saved edits: only known teams, only strings, trimmed and capped. */
export function cleanEdits(raw) {
  const out = { teams: {}, members: {} };
  if (!raw || typeof raw !== 'object') return out;
  const teams = raw.teams && typeof raw.teams === 'object' ? raw.teams : {};
  for (const id of TEAM_SEAT_ORDER) {
    const t = teams[id];
    if (t && typeof t.name === 'string' && t.name.trim()) out.teams[id] = { name: t.name.trim().slice(0, 24) };
  }
  const members = raw.members && typeof raw.members === 'object' ? raw.members : {};
  for (const [id, m] of Object.entries(members)) {
    if (!m || typeof m !== 'object' || id.length > 32) continue;
    const e = {};
    if (typeof m.name === 'string' && m.name.trim()) e.name = m.name.trim().slice(0, 24);
    if (m.lines && typeof m.lines === 'object') {
      const lines = {};
      for (const kind of LINE_KINDS) {
        const list = Array.isArray(m.lines[kind]) ? m.lines[kind] : [];
        const clean = list.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim().slice(0, QUIP_MAX)).slice(0, 6);
        if (clean.length) lines[kind] = clean;
      }
      if (Object.keys(lines).length) e.lines = lines;
    }
    if (Object.keys(e).length) out.members[id] = e;
  }
  return out;
}

/** Lay edits over a pack (in place). Edits for heroes that are not in the pack are ignored. */
export function applyEdits(pack, edits) {
  const e = cleanEdits(edits);
  for (const team of Object.values(pack.teams)) {
    team.baseName = team.teamName; // what "reset" goes back to
    if (e.teams[team.teamId]) team.teamName = e.teams[team.teamId].name;
    for (const m of team.members) {
      m.base = { name: m.name, lines: Object.fromEntries(LINE_KINDS.map((k) => [k, m.lines[k].slice()])) };
      const me = e.members[m.id];
      if (!me) continue;
      if (me.name) m.name = me.name;
      if (me.lines) for (const kind of Object.keys(me.lines)) m.lines[kind] = me.lines[kind].slice();
      m.edited = true;
    }
  }
  return pack;
}

/** Read teams.json from disk (when it can be reached) and load every picture. */
export async function loadPack(packId = 'custom', edits = null, portraits = null) {
  const builtIn = builtInPack(packId);
  const raw = await fetchJson(packId);
  const pack = raw ? normalizePack(raw, builtIn, PACKS[packId].name) : builtIn;
  const jobs = [];
  for (const team of Object.values(pack.teams)) {
    for (const m of team.members) {
      const own = portraits && portraits.get ? portraits.get(m.id) : null;
      jobs.push((async () => {
        const original = await loadPicture(m.avatar, !!raw, packId);
        const photo = own ? await loadImage(own) : null;
        m.defaultImg = original;
        m.img = photo || original;
        m.ownPhoto = !!photo;
      })());
    }
    if (team.teamLogo) jobs.push(loadPicture(team.teamLogo, !!raw, packId).then((img) => (team.logoImg = img)));
  }
  await Promise.all(jobs);
  applyEdits(pack, edits);
  return pack;
}

/** Team ids in seat order for a default (unchanged) assignment. */
export const defaultAssignment = () => TEAM_SEAT_ORDER.slice();

/** Accept only a permutation of the four team ids; otherwise the default. */
export function cleanAssignment(order) {
  if (!Array.isArray(order) || order.length !== 4) return defaultAssignment();
  const seen = new Set(order);
  return seen.size === 4 && TEAM_SEAT_ORDER.every((id) => seen.has(id)) ? order.slice() : defaultAssignment();
}
