// Ludo rules engine. Pure and deterministic: no DOM, no timers, no randomness.
// Dice values are passed in, so two devices that apply the same rolls and
// moves always reach the same state.
//
// Rules
//  - Roll a 6 to bring a token out of the yard.
//  - A token needs the exact number to reach home.
//  - Landing on a lone rival token sends it back to its yard, except on the
//    eight safe cells (starts and stars).
//  - Two or more tokens of one colour on the same cell shield each other.
//  - A 6, a capture, or bringing a token home earns another roll.
//  - A third 6 in a row ends the turn without a move.

import { SAFE, START, TRACK_LEN, LAST_TRACK_POS, HOME_POS, YARD_POS, absIndex } from './board.js';

export { HOME_POS, YARD_POS };

export function createState(active) {
  return {
    active: active.slice(),
    tokens: [0, 1, 2, 3].map(() => [YARD_POS, YARD_POS, YARD_POS, YARD_POS]),
    turn: active.indexOf(true),
    phase: 'roll', // 'roll' | 'move' | 'over'
    dice: 0,
    sixes: 0,
    moves: [],
    ranking: [],
    turnCount: 0,
  };
}

export function cloneState(s) {
  return {
    active: s.active.slice(),
    tokens: s.tokens.map((t) => t.slice()),
    turn: s.turn,
    phase: s.phase,
    dice: s.dice,
    sixes: s.sixes,
    moves: s.moves.slice(),
    ranking: s.ranking.slice(),
    turnCount: s.turnCount,
  };
}

export function inPlay(state, seat) {
  return state.active[seat] && !state.ranking.includes(seat);
}

export function seatsInPlay(state) {
  return [0, 1, 2, 3].filter((s) => inPlay(state, s));
}

export function legalMoves(state, seat, dice) {
  const out = [];
  state.tokens[seat].forEach((pos, k) => {
    if (pos === YARD_POS) {
      if (dice === 6) out.push(k);
    } else if (pos < HOME_POS && pos + dice <= HOME_POS) {
      out.push(k);
    }
  });
  return out;
}

/** Tokens of `seat` standing on absolute track index `idx`. */
export function tokensAt(state, seat, idx) {
  const out = [];
  state.tokens[seat].forEach((pos, k) => {
    if (absIndex(seat, pos) === idx) out.push(k);
  });
  return out;
}

function advance(state) {
  state.sixes = 0;
  state.dice = 0;
  state.moves = [];
  state.phase = 'roll';
  state.turnCount++;
  for (let i = 1; i <= 4; i++) {
    const s = (state.turn + i) % 4;
    if (inPlay(state, s)) {
      state.turn = s;
      return;
    }
  }
}

/**
 * Apply a dice value for the current player.
 * Returns { moves, burned, again }:
 *   moves  - token indices that may move (empty when the turn passes)
 *   burned - true when this was the third 6 in a row
 *   again  - true when no move is possible but the same player rolls again
 */
export function roll(state, value) {
  if (state.phase !== 'roll') throw new Error('roll: not in roll phase');
  if (!(value >= 1 && value <= 6)) throw new Error('roll: bad dice value ' + value);
  const seat = state.turn;
  state.dice = value;
  state.sixes = value === 6 ? state.sixes + 1 : 0;
  if (state.sixes === 3) {
    advance(state);
    return { moves: [], burned: true, again: false };
  }
  const moves = legalMoves(state, seat, value);
  if (!moves.length) {
    if (value === 6) return { moves, burned: false, again: true };
    advance(state);
    return { moves, burned: false, again: false };
  }
  state.moves = moves;
  state.phase = 'move';
  return { moves, burned: false, again: false };
}

/**
 * Move token `k` of the current player by the rolled value.
 * Returns { events, again }. Events describe what happened, in order, so the
 * renderer can animate it:
 *   { type: 'exit',    seat, k, dice }
 *   { type: 'walk',    seat, k, from, to, dice }
 *   { type: 'capture', seat, k, at, victims: [{ seat, k, from }] }
 *   { type: 'home',    seat, k }
 *   { type: 'finish',  seat, rank }
 *   { type: 'over',    ranking }
 */
export function move(state, k) {
  if (state.phase !== 'move') throw new Error('move: not in move phase');
  if (!state.moves.includes(k)) throw new Error('move: token ' + k + ' cannot move');
  const seat = state.turn;
  const dice = state.dice;
  const from = state.tokens[seat][k];
  const events = [];
  let to;
  let bonus = false;
  let finished = false;

  if (from === YARD_POS) {
    to = 0;
    events.push({ type: 'exit', seat, k, dice });
  } else {
    to = from + dice;
    events.push({ type: 'walk', seat, k, from, to, dice });
  }
  state.tokens[seat][k] = to;

  const idx = absIndex(seat, to);
  if (idx >= 0 && !SAFE.has(idx)) {
    const victims = [];
    for (let s = 0; s < 4; s++) {
      if (s === seat || !state.active[s]) continue;
      const here = tokensAt(state, s, idx);
      if (here.length === 1) victims.push({ seat: s, k: here[0], from: state.tokens[s][here[0]] });
    }
    if (victims.length) {
      for (const v of victims) state.tokens[v.seat][v.k] = YARD_POS;
      events.push({ type: 'capture', seat, k, at: to, victims });
      bonus = true;
    }
  }

  if (to === HOME_POS) {
    events.push({ type: 'home', seat, k });
    bonus = true;
    if (state.tokens[seat].every((p) => p === HOME_POS)) {
      state.ranking.push(seat);
      finished = true;
      events.push({ type: 'finish', seat, rank: state.ranking.length });
    }
  }

  const left = seatsInPlay(state);
  if (left.length <= 1) {
    if (left.length === 1) state.ranking.push(left[0]);
    state.phase = 'over';
    state.moves = [];
    events.push({ type: 'over', ranking: state.ranking.slice() });
    return { events, again: false };
  }

  const again = !finished && (dice === 6 || bonus);
  if (again) {
    state.phase = 'roll';
    state.moves = [];
  } else {
    advance(state);
  }
  return { events, again };
}

/** How far a seat has travelled in total (0 to 228). */
export function progress(state, seat) {
  return state.tokens[seat].reduce((sum, p) => sum + (p === YARD_POS ? 0 : p + 1), 0);
}

/** End the game now, ranking everyone still playing by progress. */
export function finishByProgress(state) {
  const left = seatsInPlay(state).sort((a, b) => progress(state, b) - progress(state, a));
  state.ranking.push(...left);
  state.phase = 'over';
  state.moves = [];
  return state.ranking.slice();
}

/** Remove a seat from play (used when a linked player leaves). */
export function dropSeat(state, seat) {
  if (!inPlay(state, seat)) return;
  state.active[seat] = false;
  state.tokens[seat] = [YARD_POS, YARD_POS, YARD_POS, YARD_POS];
  if (state.turn === seat && state.phase !== 'over') advance(state);
}

/** Small stable checksum used to detect drift between two linked devices. */
export function checksum(state) {
  let h = 2166136261;
  const mix = (n) => {
    h ^= n & 0xff;
    h = Math.imul(h, 16777619);
  };
  for (const row of state.tokens) for (const p of row) mix(p + 2);
  mix(state.turn);
  mix(state.sixes);
  mix(state.phase === 'roll' ? 1 : state.phase === 'move' ? 2 : 3);
  mix(state.ranking.length);
  return (h >>> 0).toString(36);
}

export { SAFE, START, TRACK_LEN, LAST_TRACK_POS, absIndex };
