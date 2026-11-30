// Where a player's own changes to a hero pack are kept.
//
//  - Names and quips are small, so they live in localStorage (one key per pack).
//  - Portraits from the gallery are cropped to a small square and kept in
//    IndexedDB, one record per hero. If IndexedDB is not available (private
//    windows, some embedded browsers) they are kept for this visit only.
//
// Only team ids, hero ids and token numbers ever travel over Bluetooth, never
// anything from here, so every phone shows its own edits.

import { cleanEdits } from './pack.js';

const EDIT_KEY = (packId) => `ludo-realms-edits-${packId}`;
const DB_NAME = 'ludo-realms';
const STORE = 'portraits';
export const PORTRAIT_SIZE = 256;

const memoryEdits = new Map(); // used only when storage refuses the write

export function loadEdits(packId) {
  if (memoryEdits.has(packId)) return memoryEdits.get(packId);
  try {
    const raw = window.localStorage.getItem(EDIT_KEY(packId));
    return cleanEdits(raw ? JSON.parse(raw) : null);
  } catch {
    return cleanEdits(null);
  }
}

export function saveEdits(packId, edits) {
  const clean = cleanEdits(edits);
  try {
    memoryEdits.delete(packId);
    if (!Object.keys(clean.teams).length && !Object.keys(clean.members).length) window.localStorage.removeItem(EDIT_KEY(packId));
    else window.localStorage.setItem(EDIT_KEY(packId), JSON.stringify(clean));
  } catch {
    /* storage can be missing or full; the edit lasts for this visit */
    memoryEdits.set(packId, clean);
  }
  return clean;
}

// ---------------------------------------------------------- portraits ---

const memory = new Map(); // fallback: key -> data URL
let dbPromise = null;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    try {
      if (typeof indexedDB === 'undefined') return resolve(null);
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

function tx(db, mode, work) {
  return new Promise((resolve, reject) => {
    try {
      const t = db.transaction(STORE, mode);
      const out = work(t.objectStore(STORE));
      t.oncomplete = () => resolve(out && 'result' in out ? out.result : undefined);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    } catch (err) {
      reject(err);
    }
  });
}

const key = (packId, heroId) => `${packId}/${heroId}`;

/** Map of hero id to data URL for every saved portrait of one pack. */
export async function loadPortraits(packId) {
  const out = new Map();
  const prefix = packId + '/';
  for (const [k, v] of memory) if (k.startsWith(prefix)) out.set(k.slice(prefix.length), v);
  const db = await openDb();
  if (!db) return out;
  try {
    const keys = await tx(db, 'readonly', (store) => store.getAllKeys());
    const vals = await tx(db, 'readonly', (store) => store.getAll());
    keys.forEach((k, i) => {
      if (typeof k === 'string' && k.startsWith(prefix) && typeof vals[i] === 'string') out.set(k.slice(prefix.length), vals[i]);
    });
  } catch {
    /* unreadable: just the in-memory ones */
  }
  return out;
}

export async function savePortrait(packId, heroId, dataUrl) {
  memory.set(key(packId, heroId), dataUrl);
  const db = await openDb();
  if (!db) return false;
  try {
    await tx(db, 'readwrite', (store) => store.put(dataUrl, key(packId, heroId)));
    memory.delete(key(packId, heroId));
    return true;
  } catch {
    return false;
  }
}

export async function deletePortrait(packId, heroId) {
  memory.delete(key(packId, heroId));
  const db = await openDb();
  if (!db) return;
  try {
    await tx(db, 'readwrite', (store) => store.delete(key(packId, heroId)));
  } catch {
    /* nothing to delete */
  }
}

// --------------------------------------------------------------- crop ---

function readImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('That file is not a picture the game can read.'));
    };
    img.src = url;
  });
}

/** The square (sx, sy, side) cut from the middle of a w x h picture. */
export function centerSquare(w, h) {
  const side = Math.min(w, h);
  return { sx: Math.round((w - side) / 2), sy: Math.round((h - side) / 2), side };
}

/**
 * Turn a gallery picture into a small square portrait: cut from the middle,
 * scaled to size x size, returned as a data URL (WebP where the browser can,
 * otherwise PNG).
 */
export async function cropPortrait(file, size = PORTRAIT_SIZE) {
  if (!file || !/^image\//.test(file.type || 'image/')) throw new Error('Pick a picture from the gallery.');
  if (file.size > 25 * 1024 * 1024) throw new Error('That picture is too large. Pick one under 25 MB.');
  const img = await readImage(file);
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  if (!w || !h) throw new Error('That picture is empty.');
  const { sx, sy, side } = centerSquare(w, h);
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, sx, sy, side, side, 0, 0, size, size);
  const webp = c.toDataURL('image/webp', 0.9);
  return webp.startsWith('data:image/webp') ? webp : c.toDataURL('image/png');
}
