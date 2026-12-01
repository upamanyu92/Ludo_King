// Animals made as .glb files (public/models, from tools/export_glb.py and tools/blender/refine.py).
//
// When they are there the game uses them in place of the animals it builds in
// code: the same sixteen creatures, but with the mesh, skins and animation
// clips of the file, so an artist can sculpt, repaint and re-animate them in
// Blender. When a file is missing or will not load, that animal is simply
// built the old way, so nothing depends on them.
//
// A file carries clips named idle, walk, run, sprint, dance0..3, sad, cheer
// and dizzy. The state a token is in (how fast it moves, whether it dances, its
// mood) sets how much of each clip is mixed in, and the stride follows the
// gait's own phase so the feet keep step with the ground.
import { AnimationMixer, MeshPhysicalMaterial, Color, Vector2 } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { tierFor } from './gait.js';
import { TAU, clamp } from './util.js';

const MOODS = { sad: 'sad', cheer: 'cheer', dizzy: 'dizzy' };

/** What the code-built animal does that the file cannot carry (material extras the glTF exporter drops). */
function dress(mat, spec) {
  const n = mat.name || '';
  const o = {};
  const keep = ['color', 'map', 'normalMap', 'roughness', 'metalness', 'vertexColors', 'side', 'transparent', 'opacity', 'alphaTest', 'emissive', 'emissiveIntensity', 'depthWrite', 'name'];
  for (const k of keep) if (mat[k] !== undefined) o[k] = mat[k];
  const m = new MeshPhysicalMaterial(o);
  if (mat.normalScale) m.normalScale = mat.normalScale.clone();
  const wet = spec.skin === 'wet';
  if (n.startsWith('wing')) Object.assign(m, { iridescence: 0.5, iridescenceIOR: 1.4 });
  else if (n.startsWith('glass')) Object.assign(m, { iridescence: 0.8, iridescenceIOR: 1.5, depthWrite: false });
  else if (n.startsWith('shell')) Object.assign(m, { clearcoat: 1, clearcoatRoughness: 0.06, iridescence: 1, iridescenceIOR: 1.8, iridescenceThicknessRange: [200, 620], envMapIntensity: 1.8, normalScale: new Vector2(0.5, 0.5) });
  else if (n.startsWith('gloss')) Object.assign(m, { clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1.6 });
  else if (n.startsWith('coat') || n.startsWith('skin')) {
    if (wet) Object.assign(m, { clearcoat: 1, clearcoatRoughness: 0.1, envMapIntensity: 1.3 });
    else if (spec.skin === 'chitin') Object.assign(m, { clearcoat: 0.8, clearcoatRoughness: 0.15 });
    else if (spec.pattern === 'shell' && n.startsWith('coat')) Object.assign(m, { clearcoat: 0.6, clearcoatRoughness: 0.2 });
    else if (spec.skin === 'fur' || spec.skin === 'feather') Object.assign(m, { sheen: 0.7, sheenRoughness: 0.55, sheenColor: new Color(0xfff0d8) });
  }
  mat.dispose();
  return m;
}

export class Models {
  constructor() {
    this.items = new Map();
    this.meta = {};
    this.asked = new Set();
  }

  get size() {
    return this.items.size;
  }

  /** Fetch models.json and the animals in `specs` ({ id: spec }) not asked for yet. Missing files are skipped. Resolves to how many were added. */
  async load(specs, base = 'models/') {
    const ids = Object.keys(specs).filter((id) => !this.asked.has(id));
    if (!ids.length) return 0;
    for (const id of ids) this.asked.add(id);
    if (!this.metaP) {
      this.metaP = fetch(base + 'models.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
    }
    this.meta = await this.metaP;
    const loader = new GLTFLoader();
    const before = this.items.size;
    await Promise.all(ids.map(async (id) => {
      if (!this.meta[id]) return;
      try {
        const r = await fetch(`${base}${id}.glb`);
        if (!r.ok) return;
        const gltf = await loader.parseAsync(await r.arrayBuffer(), base);
        gltf.scene.traverse((o) => {
          if (o.isMesh) {
            o.material = dress(o.material, specs[id]);
            o.frustumCulled = false;
            o.castShadow = !o.material.transparent;
            o.receiveShadow = false;
          }
        });
        this.items.set(id, gltf);
      } catch (err) {
        console.warn('model', id, err && err.message);
      }
    }));
    return this.items.size - before;
  }

  has(id) {
    return this.items.has(id);
  }

  /** The same thing buildAnimal returns: { root, update(state, dt), spec, shadowR, hover, dispose }. */
  build(id, spec) {
    const gltf = this.items.get(id);
    const meta = this.meta[id];
    const root = clone(gltf.scene);
    const mixer = new AnimationMixer(root);
    const clips = {};
    const w = {};
    for (const c of gltf.animations) {
      const a = mixer.clipAction(c);
      a.play();
      a.setEffectiveWeight(0);
      a.timeScale = 0; // the poses are set from the state below, not run by the clock
      clips[c.name] = { a, dur: c.duration, tracks: new Set(c.tracks.map((t) => t.name)) };
      w[c.name] = 0;
    }
    // the stride rate each gait clip was recorded at
    const cadOf = (n) => {
      const t = tierFor(n === 'walk' ? 1 : n === 'run' ? 4 : 6, spec.fast, spec.base);
      return (TAU / t.stepTime) * (t.mode === 'swim' ? 0.4 : 0.5);
    };
    const cad = { walk: cadOf('walk'), run: cadOf('run'), sprint: cadOf('sprint') };
    const eyes = (meta.eyes || []).map((n) => root.getObjectByName(n)).filter(Boolean);
    const chest = meta.chest && root.getObjectByName(meta.chest);
    const chestBase = chest ? chest.scale.clone() : null;
    const chestMoves = chest && clips.idle && clips.idle.tracks.has(chest.name + '.scale');
    let first = true; // the first pose is taken as it is, not eased into
    let blink = 1.5 + Math.random() * 3;
    let shut = 0;
    const seed = Math.random() * 5;
    const rig = {
      root, spec, shadowR: meta.shadowR, hover: meta.hover || 0, model: true,
      update(s, dt = 0.016) {
        const dance = clamp(s.dance, 0, 1);
        const rest = 1 - dance;
        const loco = s.amt * rest;
        const still = (1 - s.amt) * rest;
        const fast = s.mode !== spec.base ? 1 : clamp((s.speed - 0.8) / 0.2, 0, 1);
        const run = clamp(s.speed / 0.8, 0, 1);
        const mood = MOODS[s.mood];
        const target = {
          idle: mood ? 0 : still, sad: 0, cheer: 0, dizzy: 0,
          walk: loco * (1 - fast) * (1 - run), run: loco * (1 - fast) * run, sprint: loco * fast,
          dance0: 0, dance1: 0, dance2: 0, dance3: 0,
        };
        if (mood) target[mood] = still;
        target['dance' + clamp(Math.round(s.dm), 0, 3)] = dance;
        const k = first ? 1 : Math.min(1, dt * 12);
        first = false;
        for (const name in clips) {
          const c = clips[name];
          w[name] += ((target[name] || 0) - w[name]) * k;
          c.a.setEffectiveWeight(w[name] < 0.002 ? 0 : w[name]);
          const t = cad[name] ? s.ph / cad[name] : name.startsWith('dance') ? s.danceT : s.t + seed;
          c.a.time = ((t % c.dur) + c.dur) % c.dur;
        }
        mixer.update(0);
        // life that every animal shares: it breathes, and it blinks
        if (chest) {
          const b = Math.sin(s.t * 2.3) * 0.02 * (1 - 0.6 * s.amt);
          if (!chestMoves) chest.scale.copy(chestBase);
          chest.scale.x *= 1 + b * 0.6;
          chest.scale.y *= 1 + b;
        }
        blink -= dt;
        if (blink <= 0) {
          blink = 2.2 + Math.random() * 3.6;
          shut = 0.13;
        }
        shut -= dt;
        const lid = shut > 0 ? 0.1 : s.mood === 'sad' || s.mood === 'dizzy' ? 0.55 : 1;
        for (const e of eyes) e.scale.y = lid;
      },
      dispose() {
        mixer.stopAllAction();
        mixer.uncacheRoot(root);
      },
    };
    return rig;
  }
}
