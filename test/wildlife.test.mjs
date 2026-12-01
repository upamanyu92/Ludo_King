import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import { INFO, ANIMAL_IDS, isAnimal } from '../src/animal-info.js';
import { POWERS, normalizePack } from '../src/pack.js';
import { animalOf, fastModeOf, baseModeOf, tierFor, FAST_MODES } from '../src/gait.js';
import { THEME_IDS, THEMES } from '../src/themes.js';
import { TEX_KINDS } from '../src/texgen.js';
import { PIPS, NORMAL } from '../src/diemesh.js';
import { DEFAULTS } from '../src/settings.js';

const packUrl = new URL('../public/themes/wildlife/', import.meta.url);
const teamsJson = async () => JSON.parse(await readFile(new URL('teams.json', packUrl), 'utf8'));

test('sixteen animals in four biomes, four each', () => {
  assert.equal(ANIMAL_IDS.length, 16);
  const biomes = {};
  for (const id of ANIMAL_IDS) biomes[INFO[id].biome] = (biomes[INFO[id].biome] || 0) + 1;
  assert.deepEqual(biomes, { aquatic: 4, savanna: 4, sky: 4, foliage: 4 });
  assert.ok(isAnimal('lion'));
  assert.ok(!isAnimal('toString'));
  assert.ok(!isAnimal('dragon'));
});

test('every animal has a gait, a footfall sound, a power the game knows and a portrait frame', () => {
  for (const id of ANIMAL_IDS) {
    const a = INFO[id];
    assert.ok(FAST_MODES.includes(a.fast), `${id} fast`);
    assert.ok(['walk', 'swim', 'fly'].includes(a.base), `${id} base`);
    assert.ok(['splash', 'paw', 'flap', 'croak', 'flutter', 'hum', 'chitter'].includes(a.sound), `${id} sound`);
    assert.ok(POWERS.includes(a.power), `${id} power`);
    assert.ok(['splash', 'claw', 'gust', 'leaf'].includes(a.power), `${id} 3D power`);
    assert.ok(a.shot && a.shot.d > 0, `${id} shot`);
  }
});

test('every footfall sound is implemented in the audio engine', async () => {
  const src = await readFile(new URL('../src/audio.js', import.meta.url), 'utf8');
  const kinds = new Set(ANIMAL_IDS.map((id) => INFO[id].sound));
  for (const k of kinds) assert.ok(src.includes(`case '${k}'`) || k === 'paw', `no sound for ${k}`);
});

test('the Wildlife pack: four teams of four animals, one biome per team, valid art and short lines', async () => {
  const raw = await teamsJson();
  assert.equal(raw.teams.length, 4);
  const seen = new Set();
  for (const t of raw.teams) {
    assert.equal(t.members.length, 4);
    const biome = INFO[t.members[0].animal].biome;
    for (const m of t.members) {
      assert.ok(isAnimal(m.animal), `${m.name}: unknown animal ${m.animal}`);
      assert.equal(INFO[m.animal].biome, biome, `${m.name} is in the wrong team`);
      assert.equal(m.power, INFO[m.animal].power, `${m.name} power`);
      assert.equal(m.move, INFO[m.animal].fast, `${m.name} move`);
      assert.ok(!seen.has(m.animal), `${m.animal} twice`);
      seen.add(m.animal);
      await access(new URL(m.avatar, packUrl)); // the portrait is there
      for (const list of Object.values(m.lines)) {
        assert.ok(list.length >= 2);
        for (const line of list) assert.ok(line.length <= 34, `"${line}" is too long`);
      }
    }
  }
  assert.equal(seen.size, 16);
  // the four realms the plan asks for
  const byTeam = Object.fromEntries(raw.teams.map((t) => [t.teamId, INFO[t.members[0].animal].biome]));
  assert.deepEqual(byTeam, { red: 'sky', green: 'foliage', yellow: 'savanna', blue: 'aquatic' });
});

test('a pack keeps a known animal and drops an unknown one', () => {
  const pack = normalizePack({ teams: [{ teamId: 'red', members: [{ animal: 'hawk' }, { animal: 'unicorn' }, { animal: 42 }, {}] }] });
  const m = pack.teams.red.members;
  assert.equal(m[0].animal, 'hawk');
  assert.equal(m[1].animal, null);
  assert.equal(m[2].animal, null);
  assert.equal(m[3].animal, null);
});

test('animals swim, fly or walk on a 1 to 5 and use their fast mode on a 6', () => {
  const team = { custom: true, members: [{ animal: 'dolphin' }, { animal: 'macaw' }, { animal: 'lion' }, { animal: 'frog' }] };
  assert.equal(baseModeOf(team, 0), 'swim');
  assert.equal(baseModeOf(team, 1), 'fly');
  assert.equal(baseModeOf(team, 2), 'walk');
  assert.equal(fastModeOf(team, 0), 'swim');
  assert.equal(fastModeOf(team, 2), 'run');
  assert.equal(animalOf(team, 3).hop, true);
  for (const k of [0, 1, 2, 3]) {
    const fast = fastModeOf(team, k);
    const base = baseModeOf(team, k);
    for (let d = 1; d <= 5; d++) assert.equal(tierFor(d, fast, base).mode, base);
    assert.equal(tierFor(6, fast, base).mode, fast);
  }
  // other heroes and plain teams are unchanged
  assert.equal(baseModeOf({ custom: true, members: [{ power: 'blast' }] }, 0), 'walk');
  assert.equal(animalOf({ char: 'x' }, 0), null);
});

test('speed ramps up with the dice: slowest on a 1, fastest on a 6', () => {
  for (const [fast, base] of [['swim', 'swim'], ['fly', 'fly'], ['run', 'walk']]) {
    const t = [1, 2, 3, 4, 5, 6].map((d) => tierFor(d, fast, base));
    for (let i = 1; i < 6; i++) assert.ok(t[i].stepTime < t[i - 1].stepTime && t[i].speed > t[i - 1].speed);
  }
});

test('Wildlife & Aquatic is the default 3D realm and the Bluetooth theme list knows it', () => {
  assert.equal(THEME_IDS[0], 'wildlife');
  assert.equal(THEMES.wildlife.world3d, true);
  assert.equal(THEMES.wildlife.name, 'Wildlife & Aquatic');
  for (const id of THEME_IDS) if (id !== 'wildlife') assert.ok(!THEMES[id].world3d, `${id} should stay 2D`);
});

test('every animal has a surface the texture baker can make, and a coat only if one is painted', () => {
  for (const id of ANIMAL_IDS) {
    const a = INFO[id];
    assert.ok(['fur', 'feather', 'wet', 'scales', 'chitin'].includes(a.skin), `${id} skin`);
    if (a.skin !== 'wet') assert.ok(TEX_KINDS.includes(a.skin), `${id}: no ${a.skin} texture`);
    if (a.pattern) assert.ok(TEX_KINDS.includes(a.pattern), `${id}: no ${a.pattern} texture`);
  }
  // the board and the biomes need these sets
  for (const k of ['planks', 'wood', 'stone', 'gold', 'ground', 'moss', 'rock']) assert.ok(TEX_KINDS.includes(k), k);
});

test('the die is a real die: each face has its number of pips and opposite faces add up to seven', () => {
  for (let v = 1; v <= 6; v++) {
    assert.equal(PIPS[v].length, v);
    assert.equal(NORMAL[v].clone().add(NORMAL[7 - v]).length(), 0);
  }
});

test('graphics default to Ultra with the tilted camera, and the presets are the three the settings offer', async () => {
  assert.ok(['ultra', 'low'].includes(DEFAULTS.effects)); // low only when the device asks for reduced motion
  assert.equal(DEFAULTS.camera, 'iso');
  const ui = await readFile(new URL('../src/ui.js', import.meta.url), 'utf8');
  for (const v of ["'ultra'", "'high'", "'low'", "'iso'", "'top'"]) assert.ok(ui.includes(v), v);
});

test('vibration grows with the dice: five step patterns, a sprint burst and a double pulse for the dance', async () => {
  const src = await readFile(new URL('../src/haptics.js', import.meta.url), 'utf8');
  const steps = [1, 2, 3, 4].map((n) => Number(new RegExp(`step${n}: (\\d+)`).exec(src)[1]));
  for (let i = 1; i < steps.length; i++) assert.ok(steps[i] > steps[i - 1]);
  for (const k of ['step5:', 'sprint:', 'dance:', 'tick:']) assert.ok(src.includes(k), k);
});
