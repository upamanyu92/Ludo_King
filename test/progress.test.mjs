// Achievements, leaderboards and the cloud save (progress.js), with no phone and no Play Games.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Progress, ACHIEVEMENTS, LEADERBOARDS, SYNCED } from '../src/progress.js';

function make() {
  let saved = null;
  const log = [];
  const sink = {
    unlock: (k) => log.push(['unlock', k]),
    progress: (k, n) => log.push(['progress', k, n]),
    setSteps: (k, n) => log.push(['steps', k, n]),
    score: (k, n) => log.push(['score', k, n]),
  };
  const store = { get: () => saved, set: (v) => (saved = JSON.parse(JSON.stringify(v))) };
  return { p: new Progress({ store, sink }), log, store, sink, saved: () => saved };
}

test('a first win unlocks its achievement once and posts the scores', () => {
  const { p, log } = make();
  p.gameEnded({ win: true, turns: 71, flawless: false });
  p.gameEnded({ win: true, turns: 80, flawless: false });
  assert.equal(log.filter((l) => l[0] === 'unlock' && l[1] === 'first_victory').length, 1);
  assert.deepEqual(log.filter((l) => l[0] === 'score' && l[1] === 'total_wins').map((l) => l[2]), [1, 2]);
  assert.equal(p.data.best, 71, 'the quickest win is kept');
});

test('a loss changes no score', () => {
  const { p, log } = make();
  p.gameEnded({ win: false, turns: 90 });
  assert.equal(log.filter((l) => l[0] === 'score').length, 0);
  assert.equal(p.data.wins, 0);
});

test('flawless wins, three sixes in a row and the first capture', () => {
  const { p, log } = make();
  p.rolled(1); p.rolled(2);
  assert.ok(!log.some((l) => l[1] === 'lucky_sixes'));
  p.rolled(3);
  p.captured(2);
  p.home();
  p.gameEnded({ win: true, turns: 50, flawless: true });
  for (const k of ['lucky_sixes', 'first_capture', 'safe_at_home', 'flawless_win']) assert.ok(log.some((l) => l[0] === 'unlock' && l[1] === k), k);
  assert.equal(p.data.captures, 2);
});

test('incremental achievements count steps and finish', () => {
  const { p, log } = make();
  for (let i = 0; i < 5; i++) p.gameEnded({ win: true, turns: 60 });
  assert.equal(log.filter((l) => l[0] === 'progress' && l[1] === 'rising_champion').length, 5);
  assert.ok(p.data.done.includes('rising_champion'));
  p.gameEnded({ win: true, turns: 60 });
  assert.equal(log.filter((l) => l[0] === 'progress' && l[1] === 'rising_champion').length, 5, 'no steps after it is done');
  for (let i = 0; i < 10; i++) p.danced();
  assert.ok(p.data.done.includes('happy_feet'));
});

test('playing in four realms unlocks Realm Hopper; a Bluetooth game unlocks Better Together', () => {
  const { p, log } = make();
  for (const theme of ['space', 'wizard', 'wildlife', 'space', 'pirate']) p.gameStarted({ theme });
  assert.ok(log.some((l) => l[1] === 'realm_hopper'));
  p.gameEnded({ win: false, link: true });
  assert.ok(log.some((l) => l[1] === 'better_together'));
});

test('replay sends everything again, and step counts below the goal', () => {
  const a = make();
  a.p.gameEnded({ win: true, turns: 44 });
  a.p.captured(3);
  const b = make();
  b.p.merge(a.p.snapshot());
  b.log.length = 0;
  b.p.replay();
  assert.ok(b.log.some((l) => l[0] === 'unlock' && l[1] === 'first_victory'));
  assert.ok(b.log.some((l) => l[0] === 'steps' && l[1] === 'token_hunter' && l[2] === 3));
  assert.ok(b.log.some((l) => l[0] === 'score' && l[1] === 'quickest_win' && l[2] === 44));
});

test('merging a cloud save keeps the larger counts, all that is earned and the quicker win', () => {
  const a = make();
  a.p.gameEnded({ win: true, turns: 60 });
  a.p.gameEnded({ win: true, turns: 90 });
  const b = make();
  b.p.gameEnded({ win: true, turns: 50 });
  b.p.captured(7);
  b.p.merge(a.p.snapshot());
  assert.equal(b.p.data.wins, 2);
  assert.equal(b.p.data.captures, 7);
  assert.equal(b.p.data.best, 50);
  assert.ok(b.p.data.done.includes('first_victory'));
});

test('the cloud preferences are offered only when newer, and only the synced ones', () => {
  const a = make();
  a.p.touchPrefs(2000);
  const snap = a.p.snapshot({ theme: 'space', volume: 0.2, effects: 'low', camera: 'top' });
  assert.equal(snap.prefs.effects, undefined, 'picture settings stay on the phone');
  assert.equal(snap.prefs.theme, 'space');
  const fresh = make();
  const news = fresh.p.merge(snap);
  assert.deepEqual(news, { prefs: { theme: 'space', volume: 0.2 }, at: 2000 });
  fresh.p.touchPrefs(2000);
  assert.equal(fresh.p.merge(snap), null, 'not offered again once adopted');
  const newer = make();
  newer.p.touchPrefs(5000);
  assert.equal(newer.p.merge(snap), null, 'this phone changed them later');
});

test('a damaged or foreign cloud save is ignored', () => {
  const { p } = make();
  for (const bad of [null, 'x', 5, {}, { v: 2 }, { v: 1, stats: { wins: -3, played: 'many' }, done: [1, {}], realms: 'x' }]) {
    p.merge(bad);
  }
  assert.equal(p.data.wins, 0);
  assert.equal(p.data.played, 0);
  assert.deepEqual(p.data.done, []);
});

test('the lists match the console resources of the Android app', async () => {
  const { readFileSync } = await import('node:fs');
  const xml = readFileSync(new URL('../android/app/src/main/res/values/games_ids.xml', import.meta.url), 'utf8');
  for (const a of ACHIEVEMENTS) assert.ok(xml.includes(`name="achievement_${a.key}"`), 'achievement_' + a.key);
  for (const l of LEADERBOARDS) assert.ok(xml.includes(`name="leaderboard_${l.key}"`), 'leaderboard_' + l.key);
  assert.ok(xml.includes('name="app_id"'));
  for (const k of ['name', 'theme']) assert.ok(SYNCED.includes(k));
});
