import test from 'node:test';
import assert from 'node:assert/strict';
import { TRACK, START, SAFE, HOME_COLUMN, pointOf, absIndex } from '../src/board.js';
import * as E from '../src/engine.js';
import { chooseMove } from '../src/ai.js';

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('track has 52 distinct cells that form a closed loop', () => {
  assert.equal(TRACK.length, 52);
  assert.equal(new Set(TRACK.map((c) => c.join(','))).size, 52);
  for (let i = 0; i < 52; i++) {
    const [x1, y1] = TRACK[i];
    const [x2, y2] = TRACK[(i + 1) % 52];
    assert.ok(Math.abs(x1 - x2) <= 1 && Math.abs(y1 - y2) <= 1, `gap after ${i}`);
    const inCross = (x1 >= 6 && x1 <= 8) || (y1 >= 6 && y1 <= 8);
    assert.ok(inCross, `cell ${i} lies outside the cross`);
  }
});

test('every corner enters its home column from the cell beside it', () => {
  for (let c = 0; c < 4; c++) {
    const [tx, ty] = TRACK[absIndex(c, 50)];
    const [hx, hy] = HOME_COLUMN[c][0];
    assert.equal(Math.abs(tx - hx) + Math.abs(ty - hy), 1, `corner ${c}`);
    const [lx, ly] = HOME_COLUMN[c][4];
    assert.equal(Math.abs(lx - 7) + Math.abs(ly - 7), 2, `corner ${c} column ends at the centre block`);
  }
  assert.deepEqual(START, [39, 0, 13, 26]);
  for (const s of START) assert.ok(SAFE.has(s));
  assert.deepEqual(pointOf(0, 0), [6.5, 13.5]);
  assert.deepEqual(pointOf(1, 0), [1.5, 6.5]);
});

test('a token leaves the yard only on a six', () => {
  const s = E.createState([true, false, true, false]);
  let r = E.roll(s, 3);
  assert.deepEqual(r.moves, []);
  assert.equal(s.turn, 2);
  r = E.roll(s, 6);
  assert.deepEqual(r.moves, [0, 1, 2, 3]);
  const m = E.move(s, 1);
  assert.equal(m.events[0].type, 'exit');
  assert.equal(s.tokens[2][1], 0);
  assert.equal(m.again, true);
  assert.equal(s.turn, 2);
});

test('the third six in a row burns the turn', () => {
  const s = E.createState([true, true, false, false]);
  E.roll(s, 6); E.move(s, 0);
  E.roll(s, 6); E.move(s, 0);
  const r = E.roll(s, 6);
  assert.equal(r.burned, true);
  assert.equal(s.turn, 1);
  assert.equal(s.tokens[0][0], 6);
});

test('landing on a lone rival captures it and earns another roll', () => {
  const s = E.createState([true, true, false, false]);
  // seat 1 token on absolute index 5; seat 0 token 3 cells behind it.
  s.tokens[1][0] = 5;                // abs (0 + 5) % 52 = 5
  s.tokens[0][0] = (5 - 39 + 52 - 3); // abs (39 + 15) % 52 = 2
  assert.equal(absIndex(0, s.tokens[0][0]), 2);
  E.roll(s, 3);
  const m = E.move(s, 0);
  const cap = m.events.find((e) => e.type === 'capture');
  assert.ok(cap);
  assert.equal(s.tokens[1][0], -1);
  assert.equal(m.again, true);
  assert.equal(s.turn, 0);
});

test('safe cells and pairs protect tokens', () => {
  const s = E.createState([true, true, false, false]);
  s.tokens[1][0] = 8; // star cell (abs 8)
  s.tokens[0][0] = 8 - 39 + 52 - 2; // abs 6
  E.roll(s, 2);
  let m = E.move(s, 0);
  assert.ok(!m.events.some((e) => e.type === 'capture'));
  assert.equal(s.tokens[1][0], 8);

  const p = E.createState([true, true, false, false]);
  p.tokens[1][0] = 5; p.tokens[1][1] = 5; // a pair on abs 5
  p.tokens[0][0] = 5 - 39 + 52 - 4;        // abs 1
  E.roll(p, 4);
  m = E.move(p, 0);
  assert.ok(!m.events.some((e) => e.type === 'capture'));
  assert.deepEqual(p.tokens[1].slice(0, 2), [5, 5]);
});

test('home needs the exact number, and finishing ends a two-player game', () => {
  const s = E.createState([true, false, true, false]);
  s.tokens[0] = [56, 56, 56, 53];
  let r = E.roll(s, 5);
  assert.deepEqual(r.moves, []);
  assert.equal(s.turn, 2);
  E.roll(s, 1); // seat 2 has nothing to move
  r = E.roll(s, 3);
  assert.deepEqual(r.moves, [3]);
  const m = E.move(s, 3);
  assert.deepEqual(m.events.map((e) => e.type), ['walk', 'home', 'finish', 'over']);
  assert.deepEqual(s.ranking, [0, 2]);
  assert.equal(s.phase, 'over');
});

test('simulated games always finish with a full ranking', () => {
  const setups = [
    [true, false, true, false],
    [true, true, true, false],
    [true, true, true, true],
  ];
  const levels = ['easy', 'normal', 'hard'];
  let games = 0;
  for (let g = 0; g < 240; g++) {
    const rand = rng(1000 + g);
    const active = setups[g % 3];
    const s = E.createState(active);
    let steps = 0;
    while (s.phase !== 'over') {
      assert.ok(++steps < 20000, 'game did not finish');
      const v = 1 + Math.floor(rand() * 6);
      const seat = s.turn;
      assert.ok(E.inPlay(s, seat));
      const r = E.roll(s, v);
      if (r.moves.length) {
        const k = chooseMove(s, levels[(g + seat) % 3], rand);
        assert.ok(r.moves.includes(k));
        E.move(s, k);
      }
      for (let a = 0; a < 4; a++) {
        for (const p of s.tokens[a]) assert.ok(p >= -1 && p <= 56);
        if (!active[a]) assert.deepEqual(s.tokens[a], [-1, -1, -1, -1]);
      }
    }
    const players = active.map((on, i) => (on ? i : -1)).filter((i) => i >= 0);
    assert.deepEqual(s.ranking.slice().sort(), players);
    assert.ok(s.tokens[s.ranking[0]].every((p) => p === 56));
    games++;
  }
  assert.equal(games, 240);
});

test('hard computer players beat easy ones more often than not', () => {
  let hardWins = 0;
  const n = 300;
  for (let g = 0; g < n; g++) {
    const rand = rng(77 + g);
    const s = E.createState([true, false, true, false]);
    const hardSeat = g % 2 === 0 ? 0 : 2;
    while (s.phase !== 'over') {
      const seat = s.turn;
      const r = E.roll(s, 1 + Math.floor(rand() * 6));
      if (r.moves.length) E.move(s, chooseMove(s, seat === hardSeat ? 'hard' : 'easy', rand));
    }
    if (s.ranking[0] === hardSeat) hardWins++;
  }
  assert.ok(hardWins / n > 0.58, `hard won ${hardWins} of ${n}`);
});

test('checksum changes with the state and survives a clone', () => {
  const s = E.createState([true, true, true, true]);
  const a = E.checksum(s);
  assert.equal(E.checksum(E.cloneState(s)), a);
  E.roll(s, 6); E.move(s, 0);
  assert.notEqual(E.checksum(s), a);
});
