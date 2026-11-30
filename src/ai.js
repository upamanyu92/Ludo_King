// Computer players. Each legal move is tried on a copy of the state and
// scored on what it achieves and how exposed it leaves the token.

import { SAFE, TRACK_LEN, LAST_TRACK_POS, HOME_POS, YARD_POS, absIndex } from './board.js';
import { cloneState, move as applyMove, tokensAt } from './engine.js';

export const LEVELS = ['easy', 'normal', 'hard'];
const NOISE = { easy: 46, normal: 9, hard: 1.5 };

/** How many rival tokens could land on this token with one roll. */
function threats(state, seat, pos) {
  const idx = absIndex(seat, pos);
  if (idx < 0 || SAFE.has(idx)) return 0;
  if (tokensAt(state, seat, idx).length > 1) return 0; // shielded by a pair
  let n = 0;
  for (let s = 0; s < 4; s++) {
    if (s === seat || !state.active[s] || state.ranking.includes(s)) continue;
    for (const p of state.tokens[s]) {
      if (p < 0 || p > LAST_TRACK_POS) continue;
      const d = (idx - absIndex(s, p) + TRACK_LEN) % TRACK_LEN;
      if (d >= 1 && d <= 6 && p + d <= LAST_TRACK_POS) n++;
    }
  }
  return n;
}

/** How many lone rival tokens sit 1 to 6 cells ahead of this token. */
function targets(state, seat, pos) {
  const idx = absIndex(seat, pos);
  if (idx < 0) return 0;
  let n = 0;
  for (let s = 0; s < 4; s++) {
    if (s === seat || !state.active[s] || state.ranking.includes(s)) continue;
    for (const p of state.tokens[s]) {
      const j = absIndex(s, p);
      if (j < 0 || SAFE.has(j)) continue;
      const d = (j - idx + TRACK_LEN) % TRACK_LEN;
      if (d >= 1 && d <= 6 && pos + d <= LAST_TRACK_POS && tokensAt(state, s, j).length === 1) n++;
    }
  }
  return n;
}

function scoreMove(state, k) {
  const seat = state.turn;
  const dice = state.dice;
  const from = state.tokens[seat][k];
  const after = cloneState(state);
  const { events } = applyMove(after, k);
  const to = after.tokens[seat][k];
  let score = 0;

  for (const e of events) {
    if (e.type === 'capture') for (const v of e.victims) score += 62 + v.from * 1.1;
    if (e.type === 'home') score += 52;
    if (e.type === 'finish') score += 200;
  }

  if (from === YARD_POS) {
    const out = state.tokens[seat].filter((p) => p >= 0 && p < HOME_POS).length;
    score += out === 0 ? 50 : 26;
  }
  if (from <= LAST_TRACK_POS && to > LAST_TRACK_POS && to < HOME_POS) score += 20;

  const before = from >= 0 ? threats(state, seat, from) : 0;
  const exposed = threats(after, seat, to);
  score += before * 15 * (1 + Math.max(from, 0) / 40);
  score -= exposed * 17 * (1 + to / 40);

  const idx = absIndex(seat, to);
  if (idx >= 0) {
    if (SAFE.has(idx)) score += 9;
    else if (tokensAt(after, seat, idx).length > 1) score += 8;
    score += targets(after, seat, to) * 3;
  }

  // Leaving a pair exposes the token left behind.
  if (from >= 0 && from <= LAST_TRACK_POS) {
    const fromIdx = absIndex(seat, from);
    if (!SAFE.has(fromIdx) && tokensAt(state, seat, fromIdx).length === 2) {
      const mateK = tokensAt(after, seat, fromIdx)[0];
      if (mateK !== undefined) score -= threats(after, seat, after.tokens[seat][mateK]) * 10;
    }
  }

  score += dice * 0.6 + Math.max(from, 0) * 0.07;
  return score;
}

/** Pick a token for the current player. `state.phase` must be 'move'. */
export function chooseMove(state, level = 'normal', random = Math.random) {
  const moves = state.moves;
  if (moves.length === 1) return moves[0];
  const noise = NOISE[level] ?? NOISE.normal;
  let best = moves[0];
  let bestScore = -Infinity;
  for (const k of moves) {
    const s = scoreMove(state, k) + (random() - 0.5) * 2 * noise;
    if (s > bestScore) {
      bestScore = s;
      best = k;
    }
  }
  return best;
}
