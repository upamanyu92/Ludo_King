import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { normalizePack, avatarCandidates, cleanAssignment, TEAM_SEAT_ORDER } from '../src/pack.js';

const packDir = new URL('../public/themes/custom-teams/', import.meta.url);
const shipped = JSON.parse(await readFile(new URL('teams.json', packDir), 'utf8'));

test('the shipped teams.json describes four teams of four distinct characters', () => {
  const pack = normalizePack(shipped);
  assert.deepEqual(Object.keys(pack.teams).sort(), [...TEAM_SEAT_ORDER].sort());
  const ids = new Set();
  for (const team of Object.values(pack.teams)) {
    assert.equal(team.members.length, 4);
    assert.match(team.primaryColor, /^#[0-9a-f]{6}$/);
    for (const m of team.members) {
      ids.add(m.id);
      assert.ok(m.name && m.role);
      for (const kind of ['rollSix', 'capture', 'captured', 'home']) assert.ok(m.lines[kind].length > 0, `${m.id} has no ${kind} lines`);
    }
  }
  assert.equal(ids.size, 16);
});

test('every avatar named in teams.json exists as a file', async () => {
  const files = new Set(await readdir(new URL('avatars/', packDir)));
  for (const team of shipped.teams) {
    for (const m of team.members) assert.ok(files.has(m.avatar.replace('avatars/', '')), `${m.avatar} is missing`);
    assert.ok(files.has(team.teamLogo.replace('avatars/', '')), `${team.teamLogo} is missing`);
  }
});

test('missing or broken entries fall back instead of failing', () => {
  const builtIn = normalizePack(shipped);
  const broken = normalizePack({ teams: [{ teamId: 'red', teamName: '  ', primaryColor: 'blue-ish', members: [{ name: 'Only One' }] }, { teamId: 'nope' }] }, builtIn);
  assert.equal(broken.teams.red.teamName, builtIn.teams.red.teamName);
  assert.equal(broken.teams.red.primaryColor, builtIn.teams.red.primaryColor);
  assert.equal(broken.teams.red.members[0].name, 'Only One');
  assert.equal(broken.teams.red.members[0].lines.home.length > 0, true);
  assert.equal(broken.teams.red.members[3].name, builtIn.teams.red.members[3].name);
  assert.equal(broken.teams.blue.members.length, 4);
  assert.equal(normalizePack(null).teams.green.members.length, 4);
});

test('short hex colours are expanded and lines are trimmed', () => {
  const p = normalizePack({ teams: [{ teamId: 'green', primaryColor: '#0f0', accentColor: '#FFF', members: [{ lines: { home: ['x'.repeat(90)] } }] }] });
  assert.equal(p.teams.green.primaryColor, '#00ff00');
  assert.equal(p.teams.green.accentColor, '#ffffff');
  assert.ok(p.teams.green.members[0].lines.home[0].length <= 34);
});

test('avatars are looked for as png, then webp, then the declared file', () => {
  assert.deepEqual(avatarCandidates('avatars/red-1.svg'), ['avatars/red-1.png', 'avatars/red-1.webp', 'avatars/red-1.svg']);
  assert.deepEqual(avatarCandidates('./avatars/a.webp'), ['avatars/a.png', 'avatars/a.webp', 'avatars/a.svg']);
  assert.deepEqual(avatarCandidates('avatars/b.png'), ['avatars/b.png', 'avatars/b.webp', 'avatars/b.svg']);
});

test('only a permutation of the four team ids is accepted as a seat assignment', () => {
  assert.deepEqual(cleanAssignment(['blue', 'red', 'green', 'yellow']), ['blue', 'red', 'green', 'yellow']);
  assert.deepEqual(cleanAssignment(['blue', 'blue', 'green', 'yellow']), TEAM_SEAT_ORDER);
  assert.deepEqual(cleanAssignment(null), TEAM_SEAT_ORDER);
  assert.deepEqual(cleanAssignment(['red']), TEAM_SEAT_ORDER);
});
