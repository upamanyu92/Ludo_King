import test from 'node:test';
import assert from 'node:assert/strict';
import { CHARACTER_IDS } from '../src/characters.js';
import {
  ABILITY, FAST_MODES, MOVE_BY_POWER, fastModeOf, tierFor, newGait, steer, travel, tickGait, danceMove, poseOf,
} from '../src/gait.js';

test('every drawn character has a fast mode', () => {
  for (const id of CHARACTER_IDS) assert.ok(FAST_MODES.includes(ABILITY[id]), `${id} has no ability`);
  assert.ok(Object.values(ABILITY).includes('swim'));
  assert.ok(Object.values(ABILITY).includes('fly'));
});

test('dice 1 walks slowest, 2-5 speed up, 6 uses the fast mode', () => {
  const t = [1, 2, 3, 4, 5, 6].map((d) => tierFor(d, 'fly'));
  assert.equal(t[0].mode, 'walk');
  for (let i = 1; i < 5; i++) {
    assert.equal(t[i].mode, 'walk');
    assert.ok(t[i].stepTime < t[i - 1].stepTime, `dice ${i + 1} is not faster`);
  }
  assert.equal(t[5].mode, 'fly');
  assert.ok(t[5].stepTime < t[4].stepTime);
  assert.equal(tierFor(6, 'swim').mode, 'swim');
});

test('pack heroes take their move, or one derived from power', () => {
  const team = { custom: true, members: [{ move: 'swim' }, { power: 'blast' }, { power: 'web' }, {}] };
  assert.equal(fastModeOf(team, 0), 'swim');
  assert.equal(fastModeOf(team, 1), MOVE_BY_POWER.blast);
  assert.equal(fastModeOf(team, 2), 'run');
  assert.equal(fastModeOf(team, 3), 'run');
  assert.equal(fastModeOf({ char: 'goldie' }, 0), 'swim');
});

test('poses stay finite in every mode and while dancing', () => {
  for (const mode of ['walk', 'run', 'fly', 'swim']) {
    const g = newGait();
    steer(g, 1, 0.3);
    travel(g, tierFor(mode === 'walk' ? 3 : 6, mode));
    for (let i = 0; i < 60; i++) tickGait(g, 1 / 60);
    for (const mirror of [true, false]) {
      const p = poseOf(g, i2t(), mirror);
      for (const v of Object.values(p)) assert.ok(Number.isFinite(v), `${mode}: ${JSON.stringify(p)}`);
    }
  }
  const g = newGait();
  g.danceBoost = 2;
  for (let i = 0; i < 120; i++) tickGait(g, 1 / 60, true);
  assert.ok(g.dance > 0.9);
  for (const v of Object.values(poseOf(g, 1, true))) assert.ok(Number.isFinite(v));
});

test('a token that sits at home dances gently, then stops when it leaves', () => {
  const g = newGait();
  for (let i = 0; i < 120; i++) tickGait(g, 1 / 60, true);
  assert.ok(g.dance > 0.3 && g.dance < 0.6);
  for (let i = 0; i < 120; i++) tickGait(g, 1 / 60, false);
  assert.equal(g.dance, 0);
});

test('the dance cycles through four moves', () => {
  const seen = new Set([0, 1.2, 2.4, 3.6, 4.8].map(danceMove));
  assert.equal(seen.size, 4);
});

function i2t() { return 1.234; }
