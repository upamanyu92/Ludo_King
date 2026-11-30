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

import { POWERS, applyEdits, cleanEdits, isPackId, PACK_IDS } from '../src/pack.js';
import { centerSquare } from '../src/edits.js';

test('a hero keeps a known power and falls back to one when it is missing or wrong', () => {
  const raw = { teams: [{ teamId: 'red', members: [{ name: 'A', power: 'flame' }, { name: 'B', power: 'laser-eyes' }, { name: 'C' }] }] };
  const pack = normalizePack(raw);
  const powers = pack.teams.red.members.map((m) => m.power);
  assert.equal(powers[0], 'flame');
  for (const p of powers) assert.ok(POWERS.includes(p));
  assert.equal(pack.teams.blue.members.length, 4);
});

test('the hero packs are known and any other id is not', () => {
  assert.deepEqual(PACK_IDS.sort(), ['custom', 'legends', 'wildlife']);
  assert.ok(isPackId('wildlife'));
  assert.ok(isPackId('legends'));
  assert.ok(!isPackId('space'));
  assert.ok(!isPackId('toString'));
});

test('saved edits are cleaned: strings only, trimmed, capped, known teams only', () => {
  const e = cleanEdits({
    teams: { red: { name: '  Iron Crew  ' }, purple: { name: 'Nope' }, blue: { name: 42 } },
    members: {
      'red-1': { name: 'X'.repeat(80), lines: { rollSix: ['  Six!  ', '', 7, 'L'.repeat(60)], capture: 'not a list', home: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] } },
      'red-2': { name: '   ' },
      'bad': null,
    },
  });
  assert.deepEqual(Object.keys(e.teams), ['red']);
  assert.equal(e.teams.red.name, 'Iron Crew');
  assert.equal(e.members['red-1'].name.length, 24);
  assert.deepEqual(e.members['red-1'].lines.rollSix, ['Six!', 'L'.repeat(34)]);
  assert.ok(!('capture' in e.members['red-1'].lines));
  assert.equal(e.members['red-1'].lines.home.length, 6);
  assert.ok(!('red-2' in e.members));
  assert.deepEqual(cleanEdits(null), { teams: {}, members: {} });
  assert.deepEqual(cleanEdits('junk'), { teams: {}, members: {} });
});

test('edits are laid over a pack and the originals are remembered for reset', () => {
  const pack = normalizePack({ teams: [{ teamId: 'red', teamName: 'Steel', members: [{ id: 'red-1', name: 'Arc', lines: { rollSix: ['Six!'] } }] }] });
  applyEdits(pack, { teams: { red: { name: 'Rust' } }, members: { 'red-1': { name: 'Bolt', lines: { rollSix: ['Zap!', 'Zip!'] } }, 'ghost-9': { name: 'Nobody' } } });
  const red = pack.teams.red;
  assert.equal(red.teamName, 'Rust');
  assert.equal(red.baseName, 'Steel');
  assert.equal(red.members[0].name, 'Bolt');
  assert.deepEqual(red.members[0].lines.rollSix, ['Zap!', 'Zip!']);
  assert.equal(red.members[0].base.name, 'Arc');
  assert.deepEqual(red.members[0].base.lines.rollSix, ['Six!']);
  assert.ok(red.members[0].edited);
  assert.ok(!red.members[1].edited);
});

test('the portrait crop takes the middle square of any picture', () => {
  assert.deepEqual(centerSquare(1000, 600), { sx: 200, sy: 0, side: 600 });
  assert.deepEqual(centerSquare(600, 1000), { sx: 0, sy: 200, side: 600 });
  assert.deepEqual(centerSquare(500, 500), { sx: 0, sy: 0, side: 500 });
});

const legendsDir = new URL('../public/themes/hero-legends/', import.meta.url);
const legends = JSON.parse(await readFile(new URL('teams.json', legendsDir), 'utf8'));

test('Hero Legends has sixteen distinct heroes, each with a power, a picture and short lines', async () => {
  const pack = normalizePack(legends);
  const files = new Set(await readdir(new URL('avatars/', legendsDir)));
  const names = new Set();
  let count = 0;
  for (const team of Object.values(pack.teams)) {
    assert.equal(team.members.length, 4);
    assert.ok(files.has(team.teamLogo.replace('avatars/', '')), `${team.teamName} logo exists`);
    for (const m of team.members) {
      count++;
      names.add(m.name.toLowerCase());
      assert.ok(POWERS.includes(m.power), `${m.name} has a known power`);
      assert.ok(files.has(m.avatar.replace('avatars/', '')), `${m.name} picture exists`);
      for (const kind of ['rollSix', 'capture', 'captured', 'home']) {
        assert.ok(m.lines[kind].length >= 1, `${m.name} has ${kind} lines`);
        for (const line of m.lines[kind]) assert.ok(line.length <= 34, `${m.name}: "${line}" fits a bubble`);
      }
    }
  }
  assert.equal(count, 16);
  assert.equal(names.size, 16);
});

test('Hero Legends uses original names, never the names of existing franchise characters', () => {
  const blocked = ['iron man', 'captain america', 'thor', 'hulk', 'wolverine', 'cyclops', 'storm', 'jean grey', 'phoenix', 'star-lord', 'gamora', 'groot', 'rocket', 'spider-man', 'miles morales', 'human torch', 'the thing', 'avengers', 'x-men', 'guardians', 'fantastic four', 'marvel'];
  const text = JSON.stringify(legends).toLowerCase();
  const names = Object.values(normalizePack(legends).teams).flatMap((t) => [t.teamName, ...t.members.map((m) => m.name)]).map((n) => n.toLowerCase());
  for (const b of blocked) assert.ok(!names.includes(b), `${b} is not a hero or team name`);
  for (const b of ['marvel', 'avengers', 'x-men', 'spider-man', 'iron man']) assert.ok(!text.includes(b), `${b} appears nowhere in the pack`);
});
