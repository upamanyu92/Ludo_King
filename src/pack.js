// The Custom Hero Teams pack: four teams of four characters, described by
// public/themes/custom-teams/teams.json and one picture per character.
//
// The build inlines the default JSON and the placeholder SVGs, so the game
// always works (even as a single file). At run time it also looks for
// themes/custom-teams/teams.json and for avatars named like the JSON says, in
// the order .png, .webp, then the declared file, so a person can drop their
// own artwork in and it is picked up without touching code.

export const PACK_DIR = 'themes/custom-teams/';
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

/* build.mjs replaces these two with the files in public/themes/custom-teams */
/* global __PACK_JSON__, __PACK_FILES__ */
const BUILT_JSON = typeof __PACK_JSON__ !== 'undefined' ? __PACK_JSON__ : null;
const BUILT_FILES = typeof __PACK_FILES__ !== 'undefined' ? __PACK_FILES__ : {};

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
export function normalizePack(raw, fallback = null) {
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
  return { name: text(raw && raw.packName, 'Custom Hero Teams', 30), teams };
}

/** The pack that ships inside the build. */
export function builtInPack() {
  const base = normalizePack(null);
  return normalizePack(BUILT_JSON, base);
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
export async function loadPicture(declared, served = true) {
  const candidates = avatarCandidates(declared);
  const builtAt = candidates.findIndex((rel) => BUILT_FILES[rel]);
  if (served) {
    // only candidates ranked above the built-in one can improve on it
    const upto = builtAt < 0 ? candidates.length : builtAt;
    for (const rel of candidates.slice(0, upto)) {
      const img = await loadImage(PACK_DIR + rel);
      if (img) return img;
    }
  }
  for (const rel of candidates) {
    if (!BUILT_FILES[rel]) continue;
    const img = await loadImage(BUILT_FILES[rel]);
    if (img) return img;
  }
  return null;
}

async function fetchJson() {
  // opened as a plain file the browser forbids reading neighbours; the built-in copy is used
  if (typeof location !== 'undefined' && location.protocol === 'file:') return null;
  try {
    const res = await fetch(PACK_DIR + 'teams.json', { cache: 'no-store' });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

/** Read teams.json from disk (when it can be reached) and load every picture. */
export async function loadPack() {
  const builtIn = builtInPack();
  const raw = await fetchJson();
  const pack = raw ? normalizePack(raw, builtIn) : builtIn;
  const jobs = [];
  for (const team of Object.values(pack.teams)) {
    for (const m of team.members) jobs.push(loadPicture(m.avatar, !!raw).then((img) => (m.img = img)));
    if (team.teamLogo) jobs.push(loadPicture(team.teamLogo, !!raw).then((img) => (team.logoImg = img)));
  }
  await Promise.all(jobs);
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
