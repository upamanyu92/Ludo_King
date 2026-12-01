// Dev lab: builds each animal with its real skins and exports it as a .glb with its
// textures and its animation clips (idle, walk, run, sprint, four dances, three moods).
// Driven by tools/export_glb.py.
import * as T from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { TexGen } from '../src/texgen.js';
import { buildAnimal, configureAnimals, ANIMAL_IDS, ANIMALS } from '../src/animals.js';
import { tierFor } from '../src/gait.js';

const gl = new T.WebGLRenderer({ canvas: document.getElementById('c'), antialias: false });
gl.setSize(64, 64, false);

/** A texture baker whose maps are read back from the GPU as ordinary images, which a .glb can hold. */
class ExportGen extends TexGen {
  set(kind, size, opts) {
    if (this.sets.has(kind)) return this.sets.get(kind);
    const s = super.set(kind, size, opts);
    const conv = (t, srgb) => {
      if (!t) return null;
      const rt = t.userData.rt;
      const w = rt.width, h = rt.height;
      const buf = new Uint8Array(w * h * 4);
      this.gl.readRenderTargetPixels(rt, 0, 0, w, h, buf);
      const img = new ImageData(w, h);
      for (let y = 0; y < h; y++) img.data.set(buf.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
      for (let i = 3; i < img.data.length; i += 4) img.data[i] = 255;
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      c.getContext('2d').putImageData(img, 0, 0);
      const ct = new T.CanvasTexture(c);
      ct.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace;
      ct.wrapS = ct.wrapT = T.RepeatWrapping;
      return ct;
    };
    const out = { map: conv(s.map, true), normalMap: conv(s.normalMap, false), ormMap: conv(s.ormMap, false) };
    this.sets.set(kind, out);
    return out;
  }
  dispose() {}
}

const gen = new ExportGen(gl, 1);
configureAnimals({ tex: gen, detail: 1, models: null });

const FPS = 24;
const TAU = Math.PI * 2;

/** State of an animal for the poses of the clips. `cad` is the stride rate (rad/s) of a gait. */
function gaitState(tier, tau) {
  const cad = (TAU / Math.max(0.05, tier.stepTime)) * (tier.mode === 'swim' ? 0.4 : 0.5);
  return { t: tau, amt: 1, speed: tier.speed, mode: tier.mode, ph: cad * tau, lift: 0, turn: 0, dance: 0, danceT: 0, dm: 0, mood: 'idle', cad };
}
const idleState = (tau, mood = 'idle') => ({ t: tau, amt: 0, speed: 0, mode: 'walk', ph: 2.2 * tau, lift: 0, turn: 0, dance: 0, danceT: 0, dm: 0, mood });
const danceState = (dm) => (tau) => ({ ...idleState(tau, 'cheer'), dance: 1, danceT: tau, dm });

function clipsFor(spec) {
  const base = spec.base, fast = spec.fast;
  const walk = tierFor(1, fast, base), run = tierFor(4, fast, base), sprint = tierFor(6, fast, base);
  const loop = (tier) => {
    const cad = (TAU / tier.stepTime) * (tier.mode === 'swim' ? 0.4 : 0.5);
    return Math.max(1, Math.round((1.6 * cad) / TAU)) * (TAU / cad); // whole strides, so the loop closes
  };
  return [
    { name: 'idle', dur: 6, at: (tau) => idleState(tau) },
    { name: 'walk', dur: loop(walk), at: (tau) => gaitState(walk, tau) },
    { name: 'run', dur: loop(run), at: (tau) => gaitState(run, tau) },
    { name: 'sprint', dur: loop(sprint), at: (tau) => gaitState(sprint, tau) },
    { name: 'dance0', dur: 4, at: danceState(0) },
    { name: 'dance1', dur: 4, at: danceState(1) },
    { name: 'dance2', dur: 4, at: danceState(2) },
    { name: 'dance3', dur: 4, at: danceState(3) },
    { name: 'sad', dur: 3, at: (tau) => idleState(tau, 'sad') },
    { name: 'cheer', dur: 3, at: (tau) => idleState(tau, 'cheer') },
    { name: 'dizzy', dur: 3, at: (tau) => idleState(tau, 'dizzy') },
  ];
}

/**
 * The parts of an animal are also its joints, and carry the shape scale of the part (an ellipsoid).
 * A .glb pipeline (Blender in particular) wants joints without scale, so the scale of every joint is
 * folded into the offsets of its children: `fold` is the scale of the joint's parent chain at rest.
 * Animated scale stays, as the ratio to the rest scale.
 */
function foldOf(nodes) {
  const acc = new Map();
  const fold = new Map();
  const one = new T.Vector3(1, 1, 1);
  for (const o of nodes) {
    const up = (o.parent && acc.get(o.parent)) || one;
    fold.set(o, up);
    acc.set(o, up.clone().multiply(o.scale));
  }
  return fold;
}

/** Record the clips by posing the rig and reading every node's local transform. */
function bake(rig, nodes, fold) {
  const s0 = nodes.map((o) => o.scale.clone());
  const pose = () => nodes.map((o, k) => ({
    p: o.position.clone().multiply(fold.get(o)),
    q: o.quaternion.clone(),
    s: new T.Vector3(o.scale.x / (s0[k].x || 1), o.scale.y / (s0[k].y || 1), o.scale.z / (s0[k].z || 1)),
  }));
  const rest = pose();
  const clips = clipsFor(rig.spec);
  const raw = clips.map((c) => {
    const n = Math.max(2, Math.round(c.dur * FPS));
    const fade = Math.min(1.0, c.dur * 0.2); // the last stretch blends into the start, so the loop has no pop
    const frames = [];
    for (let i = 0; i < n; i++) {
      const tau = (i / n) * c.dur;
      rig.raw(c.at(tau), 1 / FPS);
      const a = pose();
      if (tau > c.dur - fade) {
        const w = (tau - (c.dur - fade)) / fade;
        rig.raw(c.at(tau - c.dur), 1 / FPS);
        const b = pose();
        for (let k = 0; k < a.length; k++) {
          a[k].p.lerp(b[k].p, w);
          a[k].s.lerp(b[k].s, w);
          a[k].q.slerp(b[k].q, w);
        }
      }
      frames.push(a);
    }
    return { c, n, frames };
  });
  // nodes that never move in any clip are left out
  const moves = nodes.map(() => ({ p: false, q: false, s: false }));
  for (const { frames } of raw) {
    for (const f of frames) {
      f.forEach((x, k) => {
        const r = rest[k], m = moves[k];
        if (!m.p && x.p.distanceTo(r.p) > 1e-4) m.p = true;
        if (!m.q && Math.abs(x.q.dot(r.q)) < 1 - 1e-7) m.q = true;
        if (!m.s && x.s.distanceTo(r.s) > 1e-4) m.s = true;
      });
    }
  }
  // leave the joints at rest, with their scale folded away
  nodes.forEach((o, k) => { o.position.copy(rest[k].p); o.quaternion.copy(rest[k].q); o.scale.set(1, 1, 1); });
  return raw.map(({ c, n, frames }) => {
    const times = Float32Array.from({ length: n }, (_, i) => i / FPS);
    const tracks = [];
    nodes.forEach((o, k) => {
      const m = moves[k];
      if (m.p) tracks.push(new T.VectorKeyframeTrack(`${o.name}.position`, times, Float32Array.from(frames.flatMap((f) => f[k].p.toArray()))));
      if (m.q) {
        const v = new Float32Array(n * 4);
        let prev = null;
        frames.forEach((f, i) => {
          const q = f[k].q.clone();
          if (prev && q.dot(prev) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
          prev = q;
          q.toArray(v, i * 4);
        });
        tracks.push(new T.QuaternionKeyframeTrack(`${o.name}.quaternion`, times, v));
      }
      if (m.s) tracks.push(new T.VectorKeyframeTrack(`${o.name}.scale`, times, Float32Array.from(frames.flatMap((f) => f[k].s.toArray()))));
    });
    return new T.AnimationClip(c.name, (n) / FPS, tracks);
  });
}

function toBase64(buf) {
  const u = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
  return btoa(s);
}

window.ids = ANIMAL_IDS;
window.exportAnimal = async (id) => {
  const rig = buildAnimal(id);
  const nodes = [];
  rig.root.traverse((o) => nodes.push(o));
  // every node gets a name the animation tracks can find it by
  const skinned = [];
  nodes.forEach((o, i) => {
    if (o.isSkinnedMesh) { o.name = 'skin' + skinned.length; skinned.push(o); } else o.name = (o.isMesh ? 'part' : 'bone') + i;
  });
  const bones = nodes.filter((o) => !o.isSkinnedMesh);
  // the parts that were merged into the skinned meshes stay only as joints: nothing to draw
  for (const o of bones) if (o.isMesh) { o.geometry = new T.BufferGeometry(); o.visible = true; o.material = new T.MeshBasicMaterial(); }
  const eyes = (rig.eyes || []).map((e) => e.name);
  const fold = foldOf(bones);
  const clips = bake(rig, bones, fold);
  rig.root.updateMatrixWorld(true);
  for (const sm of skinned) sm.skeleton.calculateInverses();
  const chest = rig.root.children[0].name;
  rig.root.userData = { id, shadowR: rig.shadowR, hover: rig.hover || 0, eyes, chest, spec: { base: rig.spec.base, fast: rig.spec.fast } };
  const out = await new GLTFExporter().parseAsync(rig.root, { binary: true, animations: clips, onlyVisible: false, maxTextureSize: 1024 });
  if (rig.dispose) rig.dispose();
  return { b64: toBase64(out), clips: clips.map((c) => [c.name, c.tracks.length, +c.duration.toFixed(2)]) };
};
window.ready = true;
