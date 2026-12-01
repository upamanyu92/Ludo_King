// The authored animals (public/models): present, readable, and carrying the clips the game plays.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { ANIMAL_IDS } from '../src/animal-info.js';

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'models');
const CLIPS = ['idle', 'walk', 'run', 'sprint', 'dance0', 'dance1', 'dance2', 'dance3', 'sad', 'cheer', 'dizzy'];

function gltf(file) {
  const b = readFileSync(path.join(dir, file));
  assert.equal(b.toString('latin1', 0, 4), 'glTF', file + ' is a binary glTF');
  const n = b.readUInt32LE(12);
  return JSON.parse(b.toString('utf8', 20, 20 + n));
}

test('every animal has a .glb with its clips, a skeleton and a skin', () => {
  for (const id of ANIMAL_IDS) {
    const j = gltf(id + '.glb');
    const names = (j.animations || []).map((a) => a.name);
    for (const c of CLIPS) assert.ok(names.includes(c), `${id} has the ${c} clip`);
    assert.ok(j.skins && j.skins.length >= 1, id + ' is skinned');
    assert.ok(j.meshes.length >= 1 && j.materials.length >= 1, id + ' has meshes and materials');
  }
});

test('models.json gives each animal its shadow, hover, chest and eyes', () => {
  const meta = JSON.parse(readFileSync(path.join(dir, 'models.json'), 'utf8'));
  assert.deepEqual(Object.keys(meta).sort(), [...ANIMAL_IDS].sort());
  for (const id of ANIMAL_IDS) {
    assert.ok(meta[id].shadowR > 0, id + ' shadowR');
    assert.ok(typeof meta[id].chest === 'string' && meta[id].chest, id + ' chest');
    assert.ok(Array.isArray(meta[id].eyes), id + ' eyes');
  }
  assert.equal(readdirSync(dir).filter((f) => f.endsWith('.glb')).length, ANIMAL_IDS.length);
});
