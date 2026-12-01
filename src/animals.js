// Sixteen procedural 3D animals for the Wildlife & Aquatic realm.
//
// Every animal is a small tree of Three.js primitives (head, torso, legs,
// wings, fins, tail), so nothing is downloaded and it all works offline. Each
// one returns a rig: `rig.root` goes into the scene and `rig.update(s)` poses
// the joints for one frame.
//
// The animals face +z (toward the camera when they are idle). Lengths are in
// board cells: one cell is one unit, and every animal fits inside about one.
//
// `s` is the pose state the renderer passes in each frame:
//   t        seconds, for idling
//   amt      0..1, how much the animal is travelling (eased)
//   speed    0 (dice 1) .. 1 (dice 6)
//   mode     'walk' | 'run' | 'fly' | 'swim'
//   ph       gait phase in radians (advances faster with speed)
//   lift     height above the ground in cells, set by the move tween
//   turn     turning rate, radians per second (for banking)
//   dance    0..1 how much it is dancing, danceT its clock, dm the move 0..3

import {
  Group, Mesh, SphereGeometry, ConeGeometry, CylinderGeometry, TorusGeometry, MeshStandardMaterial, MeshPhysicalMaterial,
  Shape, ShapeGeometry, DoubleSide, FrontSide, CanvasTexture, SRGBColorSpace, Vector2, Color,
} from 'three';
import { INFO, ANIMAL_IDS } from './animal-info.js';
import { compileRig } from './rigmesh.js';

const TAU = Math.PI * 2;
const { sin, cos, abs, max, min, PI } = Math;
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// ------------------------------------------------------------ helpers ---

// Ellipsoids come in three sizes of mesh, picked by the size of the part: a
// torso gets a smooth sphere, a toe or a pupil only needs a few triangles.
// `detail` 1 is the full-quality set, 0 the lighter one.
function makeGeo(detail) {
  return detail
    ? { sphere: new SphereGeometry(1, 30, 20), sphereM: new SphereGeometry(1, 20, 13), sphereS: new SphereGeometry(1, 12, 8), cone: new ConeGeometry(1, 1, 20), cyl: new CylinderGeometry(1, 1, 1, 16), torus: (arc) => new TorusGeometry(1, 0.07, 8, 24, arc) }
    : { sphere: new SphereGeometry(1, 18, 12), sphereM: new SphereGeometry(1, 12, 8), sphereS: new SphereGeometry(1, 8, 6), cone: new ConeGeometry(1, 1, 12), cyl: new CylinderGeometry(1, 1, 1, 10), torus: (arc) => new TorusGeometry(1, 0.07, 6, 18, arc) };
}
let geo = makeGeo(1);
let geoDetail = 1;

const mats = new Map();
function mat(color, o = {}) {
  const key = `${color}|${o.rough ?? ''}|${o.metal ?? ''}|${o.emissive ?? ''}|${o.alpha ?? ''}|${o.side ?? ''}`;
  let m = mats.get(key);
  if (!m) {
    m = new MeshStandardMaterial({
      color,
      roughness: o.rough ?? 0.62,
      metalness: o.metal ?? 0.02,
      emissive: o.emissive ?? 0x000000,
      emissiveIntensity: o.ei ?? 1,
      transparent: o.alpha != null,
      opacity: o.alpha ?? 1,
    });
    if (o.side !== undefined) m.side = o.side;
    m.userData.src = { color, ...o }; // what the part is, for the skinned version (see paint())
    mats.set(key, m);
  }
  return m;
}

function part(parent, g, color, sx, sy, sz, x = 0, y = 0, z = 0, o) {
  const m = new Mesh(g, color && color.isMaterial ? color : mat(color, o));
  m.scale.set(sx, sy, sz);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}
const ell = (p, c, sx, sy, sz, x, y, z, o) => {
  const r = max(sx, sy, sz);
  return part(p, r < 0.05 ? geo.sphereS : r < 0.11 ? geo.sphereM : geo.sphere, c, sx, sy, sz, x, y, z, o);
};
const cyl = (p, c, rx, h, rz, x, y, z, o) => part(p, geo.cyl, c, rx, h, rz, x, y, z, o);

function grp(parent, x = 0, y = 0, z = 0) {
  const g = new Group();
  g.position.set(x, y, z);
  if (parent) parent.add(g);
  return g;
}

/** A cone whose tip points along +z (a beak, a snout, a horn). */
function beak(parent, color, r, len, x, y, z, o) {
  const m = part(parent, geo.cone, color, r, len, r, x, y, z + len / 2, o);
  m.rotation.x = PI / 2;
  return m;
}

function eye(parent, x, y, z, r, yaw = 0, white = 0xffffff, pupil = 0x16102a) {
  const g = grp(parent, x, y, z);
  g.rotation.y = yaw;
  ell(g, white, r, r, r * 0.85, 0, 0, 0, { rough: 0.3 });
  ell(g, pupil, r * 0.62, r * 0.66, r * 0.5, 0, 0, r * 0.55, { rough: 0.2 });
  ell(g, 0xffffff, r * 0.2, r * 0.2, r * 0.2, r * 0.2, r * 0.25, r * 0.88, { rough: 0.1, emissive: 0xffffff });
  if (built) built.eyes.push(g);
  return g;
}
function eyes(parent, x, y, z, r, yaw = 0) {
  return [eye(parent, -x, y, z, r, -yaw), eye(parent, x, y, z, r, yaw)];
}

let built = null; // what the animal being built registers: its eyes, for blinking

/** Call fn(sign) for the left (-1) and right (+1) side. */
const pair = (fn) => [fn(-1), fn(1)];

function rand(seed) {
  let s = seed * 9301 + 49297;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

/** The shared dance poses: bounce, twirl, sway, shimmy. */
function dancePose(s, out) {
  out.y = 0; out.yaw = 0; out.roll = 0; out.sq = 0; out.on = s.dance > 0.01;
  if (!out.on) return out;
  const d = s.dance;
  const T = s.danceT;
  const lt = (T % 1.15) / 1.15;
  const m = d < 0.8 && s.dm === 1 ? 2 : s.dm;
  if (m === 0) {
    out.y = abs(sin(T * TAU * 1.5)) * 0.2;
    out.sq = cos(T * TAU * 3) * 0.06;
  } else if (m === 1) {
    out.yaw = lt * lt * (3 - 2 * lt) * TAU;
    out.y = sin(lt * PI) * 0.18;
  } else if (m === 2) {
    out.roll = sin(T * TAU * 1.8) * 0.3;
    out.y = abs(sin(T * TAU * 0.9)) * 0.05;
  } else {
    out.yaw = sin(T * TAU * 5) * 0.32;
    out.y = abs(sin(T * TAU * 2.5)) * 0.07;
    out.sq = sin(T * TAU * 5) * 0.05;
  }
  out.y *= d;
  out.roll *= d;
  out.sq *= d;
  if (m !== 1) out.yaw *= d;
  return out;
}
const DP = { y: 0, yaw: 0, roll: 0, sq: 0, on: false };

// ------------------------------------------------------- four-legged ---

function quad(o) {
  const root = grp();
  const body = grp(root);
  const L = o.legLen;
  const bh = o.bh;
  const bl = o.bl;
  const bw = o.bw;
  const bodyY = L + bh * 0.6;
  const furC = o.color;
  const belly = o.belly || furC;
  ell(body, furC, bw, bh, bl, 0, bodyY, 0);
  if (o.belly) ell(body, belly, bw * 0.86, bh * 0.62, bl * 0.9, 0, bodyY - bh * 0.34, 0.02);
  if (o.shoulder) ell(body, furC, bw * 1.06, bh * 1.08, bl * 0.46, 0, bodyY + bh * 0.08, bl * 0.42);
  const legs = [];
  const lr = o.lr;
  for (const [i, [sx, sz]] of [[-1, 1], [1, 1], [-1, -1], [1, -1]].entries()) {
    const leg = grp(body, sx * bw * 0.62, L, sz * bl * 0.62);
    cyl(leg, furC, lr, L, lr * 0.9, 0, -L / 2, 0);
    ell(leg, o.paw || furC, lr * 1.3, lr * 0.85, lr * 1.6, 0, -L + lr * 0.3, lr * 0.5);
    for (const tx of [-0.7, 0, 0.7]) ell(leg, o.paw || furC, lr * 0.46, lr * 0.4, lr * 0.5, tx * lr, -L + lr * 0.22, lr * 1.75);
    legs[i] = leg;
  }
  const head = grp(body, 0, bodyY + bh * 0.45, bl * 0.9);
  const hr = o.hr;
  ell(head, o.headColor || furC, hr, hr * 0.92, hr, 0, 0, 0);
  ell(head, o.snoutColor || belly, hr * 0.55, hr * 0.42, hr * 0.55, 0, -hr * 0.3, hr * 0.8);
  ell(head, 0x2a1a22, hr * 0.17, hr * 0.12, hr * 0.12, 0, -hr * 0.1, hr * 1.3, { rough: 0.3 });
  eyes(head, hr * 0.42, hr * 0.2, hr * 0.82, hr * 0.17);
  pair((sg) => {
    const ear = ell(head, o.earColor || furC, hr * 0.28, hr * 0.28, hr * 0.14, sg * hr * 0.62, hr * 0.78, -hr * 0.05);
    ear.rotation.z = sg * 0.3;
    if (o.earInner) ell(head, o.earInner, hr * 0.17, hr * 0.17, hr * 0.1, sg * hr * 0.62, hr * 0.78, hr * 0.04);
  });
  if (o.mane) {
    const r = rand(7);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * TAU;
      ell(head, o.mane, hr * 0.42, hr * 0.42, hr * 0.42, cos(a) * hr * 0.92, sin(a) * hr * 0.92, -hr * 0.28 - r() * 0.02);
    }
    ell(head, o.mane, hr * 1.12, hr * 1.12, hr * 0.7, 0, 0, -hr * 0.45);
    // more layers: a darker ruff behind, a paler fringe in front, and a bib on the chest
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU + 0.26;
      ell(head, o.maneDark, hr * 0.46, hr * 0.5, hr * 0.5, cos(a) * hr * 1.08, sin(a) * hr * 1.08, -hr * 0.62 - r() * 0.02);
    }
    for (let i = 0; i < 9; i++) {
      const a = PI * 0.08 + (i / 8) * PI * 0.84;
      ell(head, o.maneLight, hr * 0.3, hr * 0.34, hr * 0.3, cos(a) * hr * 0.8, sin(a) * hr * 0.8, -hr * 0.05);
    }
    ell(body, o.mane, bw * 0.8, bh * 0.75, bl * 0.4, 0, bodyY - bh * 0.35, bl * 0.72);
    ell(body, o.maneDark, bw * 1.0, bh * 1.0, bl * 0.34, 0, bodyY + bh * 0.2, bl * 0.56);
  }
  if (o.cheeks) pair((sg) => ell(head, o.cheeks, hr * 0.3, hr * 0.26, hr * 0.28, sg * hr * 0.82, -hr * 0.28, hr * 0.28));
  const tail = [];
  let tp = grp(body, 0, bodyY + bh * 0.3, -bl * 0.92);
  for (let i = 0; i < 3; i++) {
    const len = o.tailLen / 3;
    cyl(tp, i === 2 && o.tailTip ? o.tailTip : furC, o.tailR * (1 - i * 0.12), len, o.tailR * (1 - i * 0.12), 0, 0, -len / 2).rotation.x = PI / 2;
    tail.push(tp);
    tp = grp(tp, 0, 0, -len);
  }
  if (o.tailTip) ell(tp, o.tailTip, o.tailR * 1.3, o.tailR * 1.3, o.tailR * 1.5, 0, 0, -0.01);
  // markings
  if (o.stripes && !CFG.tex) {
    const arc = geo.torus(PI * 1.15);
    for (let i = 0; i < o.stripes; i++) {
      const z = lerp(-bl * 0.7, bl * 0.65, i / (o.stripes - 1));
      const f = Math.sqrt(max(0, 1 - (z / bl) ** 2));
      const m = new Mesh(arc, mat(o.stripeColor || 0x2b1a12, { rough: 0.8 }));
      m.scale.set(bw * f * 1.02, bh * f * 1.02, 1);
      m.position.set(0, bodyY, z);
      m.rotation.z = PI * 0.43;
      m.scale.z = 1.0;
      body.add(m);
    }
    for (let i = 0; i < 4; i++) {
      const z = lerp(-bl * 0.4, bl * 0.4, i / 3);
      pair((sg) => {
        const m = ell(legs[0].parent, o.stripeColor || 0x2b1a12, 0.012, 0.05, 0.08, sg * bw * 0.98, bodyY + bh * 0.1, z);
        m.rotation.z = sg * 0.25;
      });
    }
  }
  if (o.spots && !CFG.tex) {
    const r = rand(o.spots);
    for (let i = 0; i < 34; i++) {
      const a = r() * PI * 1.1 - PI * 0.05;
      const zf = r() * 1.7 - 0.85;
      const f = Math.sqrt(1 - zf * zf);
      ell(body, 0x2a1a12, 0.022, 0.022, 0.022, cos(a) * bw * f * 0.99 * (r() < 0.5 ? -1 : 1), bodyY + sin(a) * bh * f * 0.99, zf * bl * 0.95, { rough: 0.9 });
    }
    pair((sg) => cyl(head, 0x2a1a12, hr * 0.03, hr * 0.5, hr * 0.03, sg * hr * 0.36, -hr * 0.08, hr * 0.86).rotation.x = 0.1);
  }

  const crouch = o.crouch || 0;
  const sway = o.sway || 0;
  const stretch = o.stretch || 0;
  return {
    root,
    shadowR: bw * 1.5,
    paint: [furC, belly, o.headColor, o.snoutColor, o.earColor, o.paw],
    update(s) {
      const w = s.amt;
      const sp = s.speed;
      const run = s.mode === 'run';
      const dp = dancePose(s, DP);
      const cyc = s.ph;
      const amp = (run ? lerp(0.78, 1.15 + stretch * 0.3, sp) : lerp(0.3, 0.75, sp)) * w;
      const phs = run ? [0, 0.38, PI * 0.95, PI * 0.95 + 0.38] : [0, PI, PI, 0];
      const upFront = dp.on ? s.dance * (s.dm === 0 || s.dm === 2 ? 1 : 0.2) : 0;
      for (let i = 0; i < 4; i++) {
        const a = cyc + phs[i];
        let rx = sin(a) * amp;
        if (i < 2 && upFront > 0) rx = lerp(rx, -1.05 + sin(s.danceT * 10 + i * 2) * 0.35, upFront);
        legs[i].rotation.x = rx;
        legs[i].position.y = L + max(0, cos(a)) * (run ? 0.085 : 0.04) * w;
      }
      const bob = abs(sin(cyc)) * (run ? 0.09 : 0.035) * w;
      const low = crouch * (1 - sp) * w;
      body.position.y = bob + dp.y - low * 0.07;
      body.rotation.x = (run ? sin(cyc) * 0.09 : -sp * 0.04) * w + (s.mode === 'run' ? -0.04 * stretch : 0) + low * 0.08;
      body.rotation.z = sin(cyc) * 0.05 * sway * w + dp.roll;
      body.rotation.y = dp.yaw;
      body.scale.set(1 - dp.sq * 0.5, 1 + dp.sq, 1 + (run ? stretch * 0.08 * sin(cyc) : 0));
      const idle = 1 - w;
      head.rotation.y = sin(s.t * 0.6 + o.seed) * 0.28 * idle + (dp.on ? sin(s.danceT * 8) * 0.25 * s.dance : 0);
      head.rotation.x = -body.rotation.x * 0.7 + sin(s.t * 1.1) * 0.03 + (s.mood === 'sad' ? 0.35 : 0);
      for (let i = 0; i < 3; i++) {
        tail[i].rotation.y = sin(s.t * 2.2 + i * 0.9) * (0.22 + (dp.on ? 0.45 * s.dance : 0)) + sin(cyc * 0.5 + i) * 0.2 * w;
        tail[i].rotation.x = (run ? -0.35 : -0.12) * w - (dp.on ? 0.3 * s.dance : 0) + (i === 0 ? 0.3 : 0);
      }
      body.scale.y *= 1 + sin(s.t * 2.2) * 0.012 * idle;
    },
  };
}

function makeLion() {
  return quad({
    color: 0xdba14f, belly: 0xf2d9a4, legLen: 0.2, bh: 0.2, bl: 0.4, bw: 0.2, lr: 0.058, hr: 0.19, tailLen: 0.38, tailR: 0.03,
    tailTip: 0x7a3d17, mane: 0x8a4a1e, maneDark: 0x5e2f12, maneLight: 0xb9702c, seed: 1, earColor: 0xdba14f, earInner: 0xf2c29a, snoutColor: 0xf2d9a4, paw: 0xc98a3a, shoulder: true, sway: 1,
  });
}
function makeTiger() {
  return quad({
    color: 0xf08a24, belly: 0xfff1de, legLen: 0.17, bh: 0.19, bl: 0.43, bw: 0.19, lr: 0.058, hr: 0.18, tailLen: 0.42, tailR: 0.03,
    tailTip: 0x2b1a12, seed: 2, stripes: 5, cheeks: 0xfff1de, earColor: 0xf08a24, earInner: 0xfff1de, crouch: 1, sway: 0.6, shoulder: true,
  });
}
function makeCheetah() {
  return quad({
    color: 0xe9c070, belly: 0xfff0cf, legLen: 0.25, bh: 0.15, bl: 0.43, bw: 0.14, lr: 0.044, hr: 0.14, tailLen: 0.5, tailR: 0.024,
    tailTip: 0x2a1a12, seed: 3, spots: 11, earColor: 0xe9c070, earInner: 0x3a2a1e, stretch: 1, paw: 0xe9c070,
  });
}
function makeBear() {
  return quad({
    color: 0x7b4a2a, belly: 0x8f5c38, legLen: 0.15, bh: 0.26, bl: 0.38, bw: 0.26, lr: 0.085, hr: 0.2, tailLen: 0.09, tailR: 0.05,
    seed: 4, earColor: 0x6b3d20, earInner: 0xc49a6c, snoutColor: 0xc9a074, sway: 2.2, shoulder: true, paw: 0x5e3419,
  });
}

// -------------------------------------------------------------- birds ---

function wing(parent, sign, o, x, y, z) {
  const sh = grp(parent, x, y, z);
  sh.scale.x = sign;
  ell(sh, o.wing, o.wl * 0.5, 0.028, o.ww, o.wl * 0.5, 0, 0);
  const outer = grp(sh, o.wl * 0.95, 0, 0);
  ell(outer, o.tip || o.wing, o.wl * 0.46, 0.022, o.ww * 0.8, o.wl * 0.42, 0, -o.ww * 0.1);
  if (o.band) ell(outer, o.band, o.wl * 0.16, 0.026, o.ww * 0.7, o.wl * 0.2, 0.004, -o.ww * 0.05);
  // layers of feathers: coverts over the arm, secondaries behind it, primaries fanned at the hand
  ell(sh, o.covert || o.wing, o.wl * 0.36, 0.022, o.ww * 0.5, o.wl * 0.42, 0.014, o.ww * 0.2);
  for (let i = 0; i < 4; i++) {
    const f = ell(sh, o.wing, o.wl * 0.11, 0.011, o.ww * 0.62, o.wl * (0.16 + i * 0.22), -0.01, -o.ww * 0.62);
    f.rotation.y = -0.1 * i;
  }
  for (let i = 0; i < 5; i++) {
    const f = ell(outer, o.tip || o.wing, o.wl * 0.085, 0.009, o.ww * 0.62, o.wl * (0.1 + i * 0.17), -0.008, -o.ww * (0.56 - i * 0.05));
    f.rotation.y = -0.22 - 0.15 * i;
  }
  return { sh, outer };
}

function bird(o) {
  const root = grp();
  const body = grp(root, 0, o.hover0 ?? 0.34, 0);
  const trunk = grp(body);
  trunk.rotation.x = -0.25;
  ell(trunk, o.body, o.bw, o.bw * 0.92, o.bl, 0, 0, 0);
  if (o.belly) ell(trunk, o.belly, o.bw * 0.82, o.bw * 0.7, o.bl * 0.92, 0, -o.bw * 0.3, o.bl * 0.06);
  // neck and head
  const neck = [];
  let np = grp(trunk, 0, o.bw * 0.2, o.bl * 0.82);
  const nseg = o.neck || 1;
  for (let i = 0; i < nseg; i++) {
    const len = o.neckLen / nseg;
    cyl(np, o.neckColor || o.body, o.neckR, len, o.neckR, 0, len / 2, 0);
    neck.push(np);
    np = grp(np, 0, len, 0);
  }
  const head = np;
  ell(head, o.head || o.body, o.hr, o.hr * 0.95, o.hr * 1.05, 0, 0.01, 0.02);
  if (o.mask) ell(head, o.mask, o.hr * 0.7, o.hr * 0.55, o.hr * 0.6, 0, -o.hr * 0.12, o.hr * 0.6);
  if (o.facePatch) pair((sg) => ell(head, o.facePatch, o.hr * 0.4, o.hr * 0.42, o.hr * 0.3, sg * o.hr * 0.55, o.hr * 0.05, o.hr * 0.55));
  eyes(head, o.hr * 0.55, o.hr * 0.18, o.hr * 0.6, o.hr * 0.24, 0.4);
  const bk = o.beak;
  if (bk.bent) {
    beak(head, bk.color, o.hr * 0.38, bk.len * 0.6, 0, -o.hr * 0.12, o.hr * 0.8);
    const bend = grp(head, 0, -o.hr * 0.12, o.hr * 0.8 + bk.len * 0.6);
    bend.rotation.x = 0.8;
    beak(bend, bk.tip || bk.color, o.hr * 0.3, bk.len * 0.55, 0, 0, 0);
  } else {
    beak(head, bk.color, o.hr * 0.42, bk.len, 0, -o.hr * 0.12, o.hr * 0.85);
    if (bk.hook) ell(head, bk.hook, o.hr * 0.22, o.hr * 0.3, o.hr * 0.22, 0, -o.hr * 0.42, o.hr * 0.85 + bk.len);
  }
  if (o.crest) {
    const c = part(head, geo.cone, o.crest, o.hr * 0.5, o.hr * 1.3, o.hr * 0.3, 0, o.hr * 0.95, -o.hr * 0.35);
    c.rotation.x = -0.55;
  }
  // tail fan
  const tail = grp(trunk, 0, 0, -o.bl * 0.85);
  const feathers = [];
  const tn = o.tail.count;
  for (let i = 0; i < tn; i++) {
    const a = tn === 1 ? 0 : lerp(-o.tail.spread, o.tail.spread, i / (tn - 1));
    const f = grp(tail);
    f.rotation.y = a;
    ell(f, i % 2 && o.tail.alt ? o.tail.alt : o.tail.color, o.tail.w, 0.014, o.tail.len / 2, 0, 0, -o.tail.len / 2);
    if (o.tail.tip) ell(f, o.tail.tip, o.tail.w * 0.9, 0.016, o.tail.len * 0.18, 0, 0.002, -o.tail.len * 0.9);
    feathers.push(f);
  }
  // legs
  const legs = pair((sg) => {
    const lg = grp(trunk, sg * o.bw * 0.4, -o.bw * 0.7, 0);
    const ll = o.legLen || 0.1;
    cyl(lg, o.legColor || 0xe0a030, 0.012, ll, 0.012, 0, -ll / 2, 0);
    if (o.legLen > 0.2) {
      const knee = grp(lg, 0, -ll, 0);
      cyl(knee, o.legColor, 0.011, ll, 0.011, 0, -ll / 2, 0);
      ell(knee, o.legColor, 0.04, 0.01, 0.06, 0, -ll, 0.02);
      lg.userData.knee = knee;
    } else {
      ell(lg, o.legColor || 0xe0a030, 0.03, 0.012, 0.045, 0, -ll, 0.015);
    }
    return lg;
  });
  const wings = pair((sg) => wing(trunk, sg, o, sg * o.bw * 0.8, o.bw * 0.5, o.bl * 0.15));

  let wp = 0;
  const jitter = o.dart || 0;
  return {
    root,
    shadowR: o.wl * 0.9,
    paint: null,
    hover: o.hover0 ?? 0.34,
    update(s, dt = 0.016) {
      const w = s.amt;
      const sp = s.speed;
      const dp = dancePose(s, DP);
      // wingbeat: lazy while hovering, quick when it travels, quickest on a 6
      const freq = (o.soar ? lerp(2.2, 4.2, sp * w) : lerp(5.5, 13, sp * w)) * (1 + jitter * 0.3);
      wp += dt * (dp.on ? max(freq, 9 * s.dance) : freq);
      const flap = sin(wp * TAU * 0.5);
      const amp = o.soar ? lerp(0.16, 0.3, w) : lerp(0.5, 0.95, 0.4 + 0.6 * sp * w);
      const base = o.soar ? 0.12 : 0.1;
      for (let i = 0; i < 2; i++) {
        const wg = wings[i];
        let up = base + flap * amp;
        if (dp.on && s.dm !== 1) up = lerp(up, 0.6 + sin(s.danceT * TAU * 2.2) * 0.55, s.dance);
        wg.sh.rotation.z = up;
        wg.outer.rotation.z = -flap * amp * 0.7 - 0.1;
        wg.sh.rotation.y = -0.08 * w;
      }
      const bobY = sin(wp * TAU * 0.5 + 0.8) * (o.soar ? 0.02 : 0.035) * (0.6 + w);
      body.position.y = (o.hover0 ?? 0.34) + bobY + dp.y;
      const pitch = (o.soar ? 0.05 : 0.14) * w + sp * w * 0.3;
      trunk.rotation.x = -0.25 + pitch;
      const bank = clamp(-s.turn * (o.soar ? 0.18 : 0.1), -0.55, 0.55);
      body.rotation.z = bank + dp.roll;
      body.rotation.y = dp.yaw;
      body.scale.set(1 - dp.sq * 0.4, 1 + dp.sq, 1);
      const idle = 1 - w;
      head.rotation.y = sin(s.t * 0.9 + o.seed) * 0.35 * idle + (jitter ? sin(s.t * 6 + o.seed) * 0.25 * idle : 0);
      head.rotation.x = -pitch * 0.6 + (s.mood === 'sad' ? 0.4 : 0);
      for (let i = 0; i < neck.length; i++) {
        const k = o.neckBend ? o.neckBend[i] : 0;
        neck[i].rotation.x = k * (1 - 0.6 * w) + (o.neckBend ? 0 : 0.25 * (1 - w)) + sin(s.t * 1.3 + i) * 0.04;
      }
      const lk = 0.25 + 0.95 * w;
      for (let i = 0; i < 2; i++) {
        legs[i].rotation.x = lk;
        if (legs[i].userData.knee) legs[i].userData.knee.rotation.x = -0.3 - 0.8 * w;
      }
      for (let i = 0; i < feathers.length; i++) {
        feathers[i].rotation.x = -0.1 * w + sin(wp * TAU * 0.5 + i) * 0.04;
        feathers[i].rotation.z = (i - feathers.length / 2) * 0.03 * (1 + w);
      }
      tail.rotation.x = 0.25 - 0.4 * w + sin(s.t * 2) * 0.05;
    },
  };
}

function makeMacaw() {
  return bird({
    body: 0xe5322d, belly: 0xf24a3f, bw: 0.15, bl: 0.2, hr: 0.11, neckLen: 0.06, neckR: 0.07, wl: 0.32, ww: 0.13,
    wing: 0xd92a28, tip: 0x2368d8, band: 0xffd23f, facePatch: 0xfff3e0,
    beak: { color: 0xf3e9d4, len: 0.1, hook: 0x2a2a2a }, tail: { count: 3, spread: 0.2, len: 0.42, w: 0.04, color: 0xd92a28, alt: 0x2368d8, tip: 0x2368d8 },
    legLen: 0.08, legColor: 0x555555, seed: 1,
  });
}
function makeCardinal() {
  return bird({
    body: 0xd6262b, belly: 0xe84a4a, bw: 0.12, bl: 0.14, hr: 0.1, neckLen: 0.04, neckR: 0.06, wl: 0.2, ww: 0.1, wing: 0xb81f24,
    mask: 0x1b1316, beak: { color: 0xf59a2b, len: 0.07 }, crest: 0xd6262b, tail: { count: 3, spread: 0.14, len: 0.26, w: 0.04, color: 0xb81f24 },
    legLen: 0.07, legColor: 0x8a6a50, seed: 2, dart: 1,
  });
}
function makeHawk() {
  return bird({
    body: 0x7c5230, belly: 0xeadcc3, bw: 0.15, bl: 0.2, hr: 0.1, neckLen: 0.05, neckR: 0.07, wl: 0.4, ww: 0.17, wing: 0x7c5230, tip: 0x3a2818, band: 0xc9b393,
    beak: { color: 0x2a2a2a, len: 0.06, hook: 0x2a2a2a }, mask: 0x5b3a20, tail: { count: 5, spread: 0.22, len: 0.26, w: 0.05, color: 0xb5472a, tip: 0xeadcc3 },
    legLen: 0.1, legColor: 0xf0c030, seed: 3, soar: true,
  });
}
function makeFlamingo() {
  return bird({
    body: 0xff7aa8, belly: 0xff9bbd, bw: 0.13, bl: 0.2, hr: 0.075, neck: 4, neckLen: 0.46, neckR: 0.032, neckBend: [0.25, -0.7, 0.55, 0.45],
    wl: 0.34, ww: 0.14, wing: 0xff7aa8, tip: 0xff4f86, band: 0x222222, beak: { color: 0xf5cfd9, len: 0.1, bent: true, tip: 0x222222 },
    tail: { count: 3, spread: 0.12, len: 0.18, w: 0.04, color: 0xff8cb4 }, legLen: 0.3, legColor: 0xff9bbd, seed: 4, hover0: 0.5,
  });
}

// ---------------------------------------------------------- swimmers ---

function finEll(p, c, sx, sy, sz, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = ell(p, c, sx, sy, sz, x, y, z);
  m.rotation.set(rx, ry, rz);
  return m;
}

function swimmer(o) {
  const root = grp();
  const body = grp(root, 0, o.hover0 ?? 0.16, 0);
  const seg = [];
  let parent = body;
  let prev = null;
  for (const [i, sgm] of o.segs.entries()) {
    const z = prev ? -(prev.rz + sgm.rz) * 0.86 : 0;
    const p = grp(parent, 0, 0, z);
    ell(p, sgm.color || o.top, sgm.rx, sgm.ry, sgm.rz, 0, 0, 0);
    if (o.belly) ell(p, o.belly, sgm.rx * 0.9, sgm.ry * 0.62, sgm.rz * 0.97, 0, -sgm.ry * 0.38, 0);
    seg.push(p);
    parent = p;
    prev = sgm;
    sgm.i = i;
  }
  const front = seg[0];
  const s0 = o.segs[0];
  const s1 = o.segs[1];
  // head details
  if (o.beak) ell(front, o.beak.color || o.top, o.beak.rx, o.beak.ry, o.beak.rz, 0, -s0.ry * 0.3, s0.rz + o.beak.rz * 0.5);
  pair((sg) => eye(front, sg * s0.rx * 0.78, s0.ry * 0.18, s0.rz * 0.62, o.eyeR, sg * 1.2));
  if (o.eyePatch) pair((sg) => finEll(front, 0xffffff, 0.016, 0.03, 0.06, sg * s0.rx * 0.9, s0.ry * 0.38, s0.rz * 0.52, 0, 0, sg * 0.3));
  if (o.saddle) ell(seg[2], o.saddle, o.segs[2].rx * 1.02, o.segs[2].ry * 0.5, o.segs[2].rz * 0.5, 0, o.segs[2].ry * 0.55, 0);
  // dorsal fin
  const dorsal = grp(seg[1], 0, s1.ry * 0.8, -s1.rz * 0.1);
  const df = part(dorsal, geo.cone, o.fin || o.top, o.dorsal[0], o.dorsal[1], o.dorsal[2], 0, o.dorsal[1] / 2, 0);
  df.rotation.x = -0.55;
  // pectoral fins
  const pecs = pair((sg) => {
    const f = grp(front, sg * s0.rx * 0.85, -s0.ry * 0.45, s0.rz * 0.2);
    finEll(f, o.fin || o.top, o.pec[0], 0.014, o.pec[1], sg * o.pec[0] * 0.8, 0, -o.pec[1] * 0.5, 0, sg * -0.5, sg * 0.35);
    return f;
  });
  // tail flukes
  const last = seg[seg.length - 1];
  const fl = o.segs[o.segs.length - 1];
  const flukes = grp(last, 0, 0, -fl.rz * 0.9);
  pair((sg) => finEll(flukes, o.fin || o.top, o.fluke[0], 0.016, o.fluke[1], sg * o.fluke[0] * 0.85, 0, -o.fluke[1] * 0.3, 0, sg * -0.45, 0));
  ell(flukes, o.fin || o.top, 0.035, 0.02, 0.06, 0, 0, 0);

  const amps = o.amps;
  return {
    root,
    shadowR: 0.4,
    paint: [o.top, o.belly, o.fin, o.beak && o.beak.color],
    hover: o.hover0 ?? 0.16,
    update(s) {
      const w = s.amt;
      const sp = s.speed;
      const dp = dancePose(s, DP);
      const rate = o.glide ? 0.8 : 1;
      const a = s.ph * rate;
      const idleWave = sin(s.t * 1.6);
      for (let i = 0; i < seg.length; i++) {
        const k = amps[i] || 0.1;
        const phase = a - i * 0.95;
        let rot = sin(phase) * k * (0.35 + 0.8 * sp) * w + sin(s.t * 1.7 - i * 0.8) * k * 0.28 * (1 - w);
        if (dp.on) rot += sin(s.danceT * TAU * 2.4 - i * 0.9) * k * 1.5 * s.dance;
        seg[i].rotation.x = rot;
      }
      // arching dives: the whole body rises and falls along an arc
      const arcAmp = (o.arch || 0.1) * (0.4 + 1.3 * sp) * w;
      const arc = sin(a * 0.5);
      const fast = sp > 0.85 ? 1 : 0;
      const breach = o.breach ? max(0, arc) ** 1.4 * o.breach * fast * w : 0;
      body.position.y = (o.hover0 ?? 0.16) + arc * arcAmp * 0.5 + breach + sin(s.t * 1.3) * 0.02 * (1 - w) + dp.y;
      body.rotation.x = -cos(a * 0.5) * (o.arch ? 0.35 : 0.1) * (0.3 + sp) * w;
      body.rotation.z = clamp(-s.turn * 0.12, -0.5, 0.5) + dp.roll + idleWave * 0.03 * (1 - w);
      body.rotation.y = dp.yaw;
      body.scale.set(1 - dp.sq * 0.4, 1 + dp.sq, 1);
      const flap = sin(a * 1.3) * 0.35 * w + sin(s.t * 1.8) * 0.12 + (dp.on ? sin(s.danceT * TAU * 2) * 0.7 * s.dance : 0);
      pecs[0].rotation.z = -0.3 - flap;
      pecs[1].rotation.z = 0.3 + flap;
      flukes.rotation.x = sin(a - 1.8) * 0.3 * w;
      dorsal.rotation.z = clamp(-s.turn * 0.04, -0.3, 0.3);
    },
  };
}

function makeDolphin() {
  return swimmer({
    top: 0x6f8fb3, belly: 0xe9f1fa, hover0: 0.16, eyeR: 0.02,
    segs: [{ rx: 0.15, ry: 0.15, rz: 0.24 }, { rx: 0.14, ry: 0.14, rz: 0.22 }, { rx: 0.1, ry: 0.1, rz: 0.2 }, { rx: 0.06, ry: 0.06, rz: 0.15 }],
    beak: { color: 0x86a3c2, rx: 0.045, ry: 0.04, rz: 0.1 }, dorsal: [0.03, 0.15, 0.11], pec: [0.12, 0.09], fluke: [0.13, 0.06],
    amps: [0.04, 0.1, 0.22, 0.4], arch: 0.28, breach: 0.5,
  });
}
function makeOrca() {
  return swimmer({
    top: 0x1d2330, belly: 0xf5f7fa, hover0: 0.18, eyeR: 0.02, eyePatch: true, saddle: 0x8f98a6, glide: true,
    segs: [{ rx: 0.18, ry: 0.17, rz: 0.26 }, { rx: 0.17, ry: 0.17, rz: 0.24 }, { rx: 0.12, ry: 0.12, rz: 0.2 }, { rx: 0.07, ry: 0.07, rz: 0.15 }],
    beak: { color: 0x1d2330, rx: 0.07, ry: 0.05, rz: 0.06 }, dorsal: [0.045, 0.3, 0.14], pec: [0.16, 0.14], fluke: [0.15, 0.07],
    amps: [0.03, 0.07, 0.16, 0.3], arch: 0.1,
  });
}

function makeTurtle() {
  const root = grp();
  const body = grp(root, 0, 0.17, 0);
  const shellC = 0x4f9a4a;
  ell(body, shellC, 0.31, 0.19, 0.38, 0, 0.09, 0);
  ell(body, 0xe8d79a, 0.29, 0.07, 0.35, 0, -0.04, 0);
  const rr = rand(11);
  for (const [x, z] of CFG.tex ? [] : [[0, 0.02], [-0.14, 0.14], [0.14, 0.14], [-0.15, -0.12], [0.15, -0.12], [0, -0.25], [0, 0.26]]) {
    const y = 0.09 + 0.19 * Math.sqrt(max(0, 1 - (x / 0.31) ** 2 - (z / 0.38) ** 2)) - 0.005;
    ell(body, rr() < 0.5 ? 0x2f6e35 : 0x3b7f3d, 0.075, 0.03, 0.085, x, y, z, { rough: 0.5 });
  }
  const neck = grp(body, 0, 0.04, 0.34);
  cyl(neck, 0x9bc46a, 0.045, 0.14, 0.045, 0, 0, 0.05).rotation.x = PI / 2;
  const head = grp(neck, 0, 0.02, 0.15);
  ell(head, 0x9bc46a, 0.085, 0.075, 0.1, 0, 0, 0.02);
  eyes(head, 0.06, 0.03, 0.06, 0.028, 0.6);
  ell(head, 0x7aa84c, 0.035, 0.02, 0.03, 0, -0.025, 0.1);
  const fl = [];
  for (const [sx, sz, big] of [[-1, 1, 1], [1, 1, 1], [-1, -1, 0], [1, -1, 0]]) {
    const f = grp(body, sx * 0.27, 0.0, sz * 0.2);
    const L = big ? 0.26 : 0.14;
    finEll(f, 0x7aa84c, L * 0.5, 0.02, big ? 0.09 : 0.06, sx * L * 0.5, 0, big ? -0.04 : -0.02, 0, 0, 0);
    f.userData = { sx, big };
    fl.push(f);
  }
  const tl = grp(body, 0, 0.02, -0.4);
  ell(tl, 0x7aa84c, 0.025, 0.02, 0.06, 0, 0, -0.03);
  return {
    root,
    shadowR: 0.4,
    paint: [shellC, 0xe8d79a],
    hover: 0.17,
    update(s) {
      const w = s.amt;
      const sp = s.speed;
      const dp = dancePose(s, DP);
      const a = s.ph * 0.9;
      for (const f of fl) {
        const { sx, big } = f.userData;
        const stroke = sin(a + (big ? 0 : PI)) * (big ? 0.7 : 0.4) * (0.4 + 0.7 * sp);
        const idle = sin(s.t * 1.6 + (big ? 0 : 1)) * 0.2;
        const d = dp.on ? sin(s.danceT * TAU * 2 + (big ? 0 : 1)) * 0.8 * s.dance : 0;
        f.rotation.z = sx * (-0.1 - (w * stroke + (1 - w) * idle + d) * 0.9);
        f.rotation.y = sx * (big ? -1 : 1) * cos(a) * 0.5 * w;
      }
      body.position.y = 0.17 + sin(a) * 0.03 * w + sin(s.t * 1.4) * 0.015 + dp.y;
      body.rotation.x = -0.06 * w * sp + sin(a * 0.5) * 0.03 * w;
      body.rotation.z = sin(a) * 0.05 * w + clamp(-s.turn * 0.08, -0.3, 0.3) + dp.roll;
      body.rotation.y = dp.yaw;
      body.scale.set(1 - dp.sq * 0.4, 1 + dp.sq, 1);
      neck.rotation.x = -0.1 * w + (s.mood === 'sad' ? 0.3 : 0);
      head.rotation.y = sin(s.t * 0.8) * 0.3 * (1 - w);
      tl.rotation.y = sin(a) * 0.3 * w;
    },
  };
}

function makeManta() {
  const root = grp();
  const body = grp(root, 0, 0.2, 0);
  const top = 0x35506e;
  ell(body, top, 0.2, 0.065, 0.3, 0, 0, 0);
  ell(body, 0xf4f7fb, 0.17, 0.04, 0.26, 0, -0.035, 0.01);
  ell(body, 0xffffff, 0.04, 0.012, 0.05, -0.07, 0.06, 0.12);
  ell(body, 0xffffff, 0.04, 0.012, 0.05, 0.07, 0.06, 0.12);
  eyes(body, 0.13, 0.03, 0.22, 0.022, 1.0);
  const lobes = pair((sg) => {
    const l = grp(body, sg * 0.07, -0.01, 0.3);
    const m = part(l, geo.cone, top, 0.04, 0.16, 0.025, 0, 0, 0.06);
    m.rotation.x = PI / 2 - 0.2;
    return l;
  });
  const wings = pair((sg) => {
    const inner = grp(body, sg * 0.14, 0, 0.02);
    inner.scale.x = sg;
    ell(inner, top, 0.22, 0.03, 0.2, 0.2, 0, 0);
    const outer = grp(inner, 0.4, 0, 0.02);
    ell(outer, 0x2a405a, 0.2, 0.022, 0.13, 0.12, 0, -0.04);
    return { inner, outer };
  });
  const tail = [];
  let tp = grp(body, 0, 0, -0.3);
  for (let i = 0; i < 4; i++) {
    const len = 0.13;
    const m = part(tp, geo.cone, top, 0.028 * (1 - i * 0.18), len, 0.028 * (1 - i * 0.18), 0, 0, -len / 2);
    m.rotation.x = -PI / 2;
    tail.push(tp);
    tp = grp(tp, 0, 0, -len * 0.95);
  }
  return {
    root,
    paint: [top, 0xf4f7fb],
    shadowR: 0.5,
    hover: 0.2,
    update(s) {
      const w = s.amt;
      const sp = s.speed;
      const dp = dancePose(s, DP);
      const a = s.ph * 0.9;
      const f = lerp(0.18, 0.5, sp * w);
      for (let i = 0; i < 2; i++) {
        let up = sin(a) * f * w + sin(s.t * 1.8) * 0.12 * (1 - w);
        if (dp.on) up = lerp(up, sin(s.danceT * TAU * 2) * 0.7, s.dance);
        wings[i].inner.rotation.z = up;
        wings[i].outer.rotation.z = sin(a - 1.0) * f * 1.5 * w + sin(s.t * 1.8 - 1) * 0.2 * (1 - w) + (dp.on ? sin(s.danceT * TAU * 2 - 1) * 0.8 * s.dance : 0);
      }
      // swoops: rises and dips along a long wave
      body.position.y = 0.2 + sin(a * 0.5) * 0.12 * (0.5 + sp) * w + sin(s.t * 1.2) * 0.02 + dp.y;
      body.rotation.x = -cos(a * 0.5) * 0.22 * (0.4 + sp) * w;
      body.rotation.z = clamp(-s.turn * 0.14, -0.55, 0.55) + dp.roll;
      body.rotation.y = dp.yaw;
      body.scale.set(1 - dp.sq * 0.4, 1 + dp.sq, 1);
      for (let i = 0; i < tail.length; i++) tail[i].rotation.y = sin(a * 1.2 - i * 0.9) * 0.28 * (0.4 + w) + sin(s.t * 1.5 - i) * 0.1;
      for (let i = 0; i < 2; i++) lobes[i].rotation.z = (i ? 1 : -1) * (0.1 + 0.08 * sin(s.t * 3));
    },
  };
}

// ---------------------------------------- amphibians and small insects ---

function leg2(parent, color, x, y, z, upper, lower, r) {
  const hip = grp(parent, x, y, z);
  cyl(hip, color, r, upper, r, 0, -upper / 2, 0);
  const knee = grp(hip, 0, -upper, 0);
  cyl(knee, color, r * 0.85, lower, r * 0.85, 0, -lower / 2, 0);
  return { hip, knee };
}

function makeFrog() {
  const root = grp();
  const body = grp(root, 0, 0.17, 0);
  const green = 0x4cc24a;
  ell(body, green, 0.22, 0.16, 0.26, 0, 0.02, 0);
  ell(body, 0xdff5a8, 0.17, 0.1, 0.2, 0, -0.06, 0.03);
  const head = grp(body, 0, 0.1, 0.2);
  ell(head, green, 0.18, 0.1, 0.14, 0, 0, 0.02);
  pair((sg) => {
    ell(head, green, 0.07, 0.07, 0.07, sg * 0.1, 0.09, 0.0);
    eye(head, sg * 0.1, 0.11, 0.04, 0.05, sg * 0.5, 0xfff4b0);
  });
  const mouth = part(head, geo.torus(PI * 0.9), 0x1f4a22, 0.12, 0.05, 1, 0, -0.01, 0.12);
  mouth.rotation.z = PI * 1.05;
  const sac = ell(head, 0xcfee8a, 0.06, 0.04, 0.05, 0, -0.06, 0.08);
  for (const [x, y, z] of CFG.tex ? [] : [[-0.1, 0.12, -0.08], [0.1, 0.12, -0.04], [0, 0.15, -0.12], [-0.06, 0.1, 0.06]]) ell(body, 0x2f9a35, 0.045, 0.02, 0.045, x, y, z);
  const fronts = pair((sg) => leg2(body, green, sg * 0.14, -0.02, 0.15, 0.1, 0.1, 0.028));
  const hinds = pair((sg) => {
    const hip = grp(body, sg * 0.18, 0.0, -0.12);
    ell(hip, green, 0.07, 0.09, 0.11, 0, -0.03, -0.02);
    const knee = grp(hip, 0, -0.03, -0.06);
    cyl(knee, green, 0.026, 0.17, 0.026, 0, -0.07, 0).rotation.x = 0.4;
    const foot = grp(knee, 0, -0.15, -0.04);
    ell(foot, green, 0.05, 0.015, 0.09, 0, -0.01, 0.05);
    return { hip, knee, foot };
  });
  return {
    root,
    paint: [green, 0xdff5a8],
    shadowR: 0.32,
    hover: 0,
    update(s) {
      const w = s.amt;
      const dp = dancePose(s, DP);
      const air = clamp(s.lift / 0.7, 0, 1) * w; // 0 crouched on the ground .. 1 at the top of the hop
      const stretch = s.mode === 'run' ? 1.3 : 1;
      const crouch = (1 - air) * w;
      for (const h of hinds) {
        h.hip.rotation.x = lerp(-0.45 * (1 - w) * 0.3, lerp(0.25, -0.35, air) * stretch, w);
        h.knee.rotation.x = lerp(0.1, lerp(0.9, -0.3, air), w);
        h.foot.rotation.x = lerp(0, lerp(0.4, -0.5, air), w);
      }
      for (const f of fronts) {
        f.hip.rotation.x = lerp(0.1, lerp(0.3, -0.9, air), w) + (dp.on ? -1.2 * s.dance * (0.5 + 0.5 * sin(s.danceT * 8)) : 0);
        f.knee.rotation.x = 0.2 * air;
      }
      body.position.y = 0.17 - crouch * 0.05 + dp.y;
      body.rotation.x = -air * 0.55 * w + crouch * 0.1;
      body.rotation.z = dp.roll;
      body.rotation.y = dp.yaw;
      body.scale.set(1 - dp.sq * 0.4, 1 + dp.sq - crouch * 0.06, 1 + air * 0.12);
      sac.scale.y = 0.04 + (sin(s.t * 3.2) * 0.5 + 0.5) * 0.04 * (1 - w) + (dp.on ? 0.03 : 0);
      head.rotation.y = sin(s.t * 0.7) * 0.2 * (1 - w);
    },
  };
}

function wingShape(w, h) {
  const sh = new Shape();
  sh.moveTo(0, 0);
  sh.bezierCurveTo(w * 0.2, h * 0.9, w * 0.95, h * 1.05, w, h * 0.55);
  sh.bezierCurveTo(w * 1.02, h * 0.1, w * 0.7, -h * 0.25, w * 0.35, -h * 0.5);
  sh.bezierCurveTo(w * 0.15, -h * 0.35, 0.02, -h * 0.15, 0, 0);
  const g = new ShapeGeometry(sh, 14);
  // stretch the UVs over the whole wing so the vein texture fits it
  g.computeBoundingBox();
  const b = g.boundingBox;
  const uv = g.attributes.uv;
  const pos = g.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (pos.getX(i) - b.min.x) / (b.max.x - b.min.x), (pos.getY(i) - b.min.y) / (b.max.y - b.min.y));
  return g;
}

function makeButterfly() {
  const root = grp();
  const body = grp(root, 0, 0.42, 0);
  const green = 0x56d65c;
  const tilt = grp(body);
  tilt.rotation.x = 0.25;
  cyl(tilt, 0x23301f, 0.022, 0.26, 0.022, 0, 0, 0).rotation.x = PI / 2;
  ell(tilt, 0x2b3a24, 0.034, 0.034, 0.05, 0, 0, 0.15);
  eyes(tilt, 0.02, 0.01, 0.185, 0.014);
  pair((sg) => {
    const a = grp(tilt, sg * 0.015, 0.02, 0.19);
    a.rotation.set(-0.7, 0, sg * 0.5);
    cyl(a, 0x23301f, 0.004, 0.18, 0.004, 0, 0.09, 0);
    ell(a, 0xffd23f, 0.014, 0.014, 0.014, 0, 0.18, 0);
  });
  const big = wingShape(0.34, 0.28);
  const small = wingShape(0.24, 0.2);
  const dark = mat(0x1d3a1d, { side: DoubleSide, rough: 0.7 });
  const wings = pair((sg) => {
    const root2 = grp(tilt, sg * 0.02, 0.02, 0.03);
    root2.scale.x = sg;
    const fw = new Mesh(big, mat(green, { side: DoubleSide, rough: 0.55, emissive: 0x0f3d12 }));
    fw.userData.wing = true;
    fw.rotation.x = -PI / 2;
    fw.rotation.z = 0.35;
    root2.add(fw);
    const spot = new Mesh(wingShape(0.16, 0.13), mat(0xfff7a8, { side: DoubleSide }));
    spot.rotation.x = -PI / 2;
    spot.rotation.z = 0.3;
    spot.position.set(0.1, 0.002, 0.05);
    root2.add(spot);
    const edge = new Mesh(wingShape(0.345, 0.285), dark);
    edge.rotation.x = -PI / 2;
    edge.rotation.z = 0.35;
    edge.position.y = -0.003;
    root2.add(edge);
    const hw = new Mesh(small, mat(0x3bbd49, { side: DoubleSide, rough: 0.55, emissive: 0x0f3d12 }));
    hw.userData.wing = true;
    hw.rotation.x = -PI / 2;
    hw.rotation.z = -0.55;
    hw.position.set(0, -0.001, -0.05);
    root2.add(hw);
    return root2;
  });
  let wp = 0;
  return {
    root,
    shadowR: 0.3,
    hover: 0.42,
    update(s, dt = 0.016) {
      const w = s.amt;
      const sp = s.speed;
      const dp = dancePose(s, DP);
      wp += dt * lerp(7, 15, sp * w) * (dp.on ? 1.3 : 1);
      const flap = sin(wp * TAU * 0.5);
      for (let i = 0; i < 2; i++) wings[i].rotation.z = 0.15 + flap * (0.9 + 0.2 * sp) + (dp.on ? 0.2 : 0);
      // flutters along a bobbing path
      body.position.y = 0.42 + sin(wp * TAU * 0.25) * 0.07 + sin(s.t * 1.1) * 0.02 + dp.y;
      body.rotation.x = 0.1 * w + sin(wp * TAU * 0.5) * 0.06;
      body.rotation.z = sin(wp * TAU * 0.125) * 0.18 * w + clamp(-s.turn * 0.1, -0.4, 0.4) + dp.roll;
      body.rotation.y = dp.yaw;
    },
  };
}

function makeBeetle() {
  const root = grp();
  const body = grp(root, 0, 0.11, 0);
  const shellMat = new MeshStandardMaterial({ color: 0x18c07a, roughness: 0.22, metalness: 0.75, emissive: 0x0a5a3a, emissiveIntensity: 0.6 });
  const halves = pair((sg) => {
    const h = grp(body, sg * 0.012, 0.04, -0.02);
    ell(h, shellMat, 0.14, 0.11, 0.25, sg * 0.125, 0.0, 0);
    return h;
  });
  ell(body, 0x0a3d28, 0.2, 0.05, 0.12, 0, -0.03, 0.12, { rough: 0.5 });
  const head = grp(body, 0, -0.01, 0.25);
  ell(head, 0x0e5a3a, 0.09, 0.075, 0.08, 0, 0, 0.02, { rough: 0.35, metal: 0.4 });
  eyes(head, 0.06, 0.03, 0.06, 0.027, 0.7);
  pair((sg) => {
    const m = part(head, geo.cone, 0x23301f, 0.012, 0.09, 0.012, sg * 0.04, -0.01, 0.1);
    m.rotation.set(PI / 2, 0, sg * -0.5);
    const a = grp(head, sg * 0.03, 0.04, 0.07);
    a.rotation.set(-0.6, 0, sg * 0.6);
    cyl(a, 0x23301f, 0.005, 0.16, 0.005, 0, 0.08, 0);
    ell(a, 0x23301f, 0.014, 0.014, 0.014, 0, 0.16, 0);
  });
  // six legs: three on each side, two segments each
  const legs = [];
  for (const sg of [-1, 1]) {
    for (const [i, z] of [0.12, 0, -0.14].entries()) {
      const l = leg2(body, 0x1a2a20, sg * 0.15, -0.03, z, 0.07, 0.09, 0.012);
      l.sg = sg;
      l.i = i;
      l.hip.rotation.z = sg * 0.9;
      legs.push(l);
    }
  }
  const wingl = pair((sg) => {
    const w = grp(body, sg * 0.08, 0.1, -0.1);
    w.scale.x = sg;
    ell(w, 0xdff7ee, 0.14, 0.008, 0.06, 0.14, 0, -0.04, { alpha: 0.55, rough: 0.2 });
    return w;
  });
  return {
    root,
    shadowR: 0.3,
    hover: 0,
    update(s) {
      const w = s.amt;
      const sp = s.speed;
      const dp = dancePose(s, DP);
      // a quick scurry: opposite tripods of legs swing together, much faster than a walk
      const a = s.ph * 2.4;
      for (const l of legs) {
        const tri = (l.i + (l.sg > 0 ? 1 : 0)) % 2 ? PI : 0;
        const sw = sin(a + tri) * (0.35 + 0.35 * sp) * w;
        l.hip.rotation.x = sw + (dp.on ? sin(s.danceT * TAU * 2 + tri) * 0.4 * s.dance : 0);
        l.knee.rotation.z = -l.sg * 0.5;
        l.hip.position.y = -0.03 + max(0, cos(a + tri)) * 0.02 * w;
      }
      body.position.y = 0.11 + abs(sin(a)) * 0.012 * w + dp.y;
      body.rotation.z = sin(a) * 0.04 * w + dp.roll;
      body.rotation.y = dp.yaw + sin(a * 2) * 0.05 * w;
      body.scale.set(1 - dp.sq * 0.4, 1 + dp.sq, 1);
      shellMat.emissiveIntensity = 0.5 + 0.45 * (0.5 + 0.5 * sin(s.t * 2.2 + (w > 0.1 ? a : 0)));
      const open = dp.on ? s.dance * (0.3 + 0.25 * sin(s.danceT * 9)) : 0;
      halves[0].rotation.z = open;
      halves[1].rotation.z = -open;
      head.rotation.y = sin(s.t * 1.6) * 0.3 * (1 - w);
      for (let i = 0; i < 2; i++) wingl[i].rotation.z = open * 1.3;
    },
  };
}

function makeGrasshopper() {
  const root = grp();
  const body = grp(root, 0, 0.19, 0);
  const g = 0x8bd23a;
  const tilt = grp(body);
  tilt.rotation.x = -0.12;
  ell(tilt, g, 0.06, 0.065, 0.12, 0, 0, 0.14);
  ell(tilt, g, 0.075, 0.075, 0.17, 0, 0.0, -0.04);
  ell(tilt, 0x5a9a22, 0.06, 0.05, 0.17, 0, 0.045, -0.05);
  ell(tilt, 0xdff0a0, 0.06, 0.03, 0.15, 0, -0.045, -0.04);
  ell(tilt, g, 0.06, 0.055, 0.14, 0, -0.01, -0.2);
  const head = grp(tilt, 0, 0.02, 0.26);
  ell(head, g, 0.065, 0.075, 0.075, 0, 0, 0);
  eyes(head, 0.055, 0.035, 0.035, 0.032, 0.5);
  pair((sg) => {
    const a = grp(head, sg * 0.025, 0.06, 0.04);
    a.rotation.set(-0.9, 0, sg * 0.35);
    cyl(a, 0x3a4a1a, 0.005, 0.28, 0.005, 0, 0.14, 0);
  });
  const mids = pair((sg) => leg2(tilt, g, sg * 0.06, -0.04, 0.1, 0.1, 0.1, 0.014));
  const hinds = pair((sg) => {
    const hip = grp(tilt, sg * 0.075, 0.0, -0.1);
    ell(hip, g, 0.032, 0.03, 0.15, 0, 0.01, -0.12).rotation.x = 0.1;
    const knee = grp(hip, 0, 0.02, -0.26);
    cyl(knee, g, 0.012, 0.3, 0.012, 0, -0.15, 0).rotation.x = -0.1;
    const foot = grp(knee, 0, -0.3, 0);
    ell(foot, 0x5a9a22, 0.02, 0.012, 0.05, 0, 0, 0.02);
    return { hip, knee, foot };
  });
  const wingsG = pair((sg) => {
    const w = grp(tilt, sg * 0.04, 0.09, -0.1);
    ell(w, 0xb9e36a, 0.026, 0.01, 0.2, 0, 0, -0.1, { alpha: 0.9 });
    return w;
  });
  return {
    root,
    shadowR: 0.3,
    hover: 0,
    update(s) {
      const w = s.amt;
      const dp = dancePose(s, DP);
      const air = clamp(s.lift / 0.6, 0, 1) * w; // spring-loaded: coiled on the ground, stretched in the air
      const coil = (1 - air) * w;
      for (const h of hinds) {
        h.hip.rotation.x = lerp(-0.2, lerp(-0.95, 0.35, air), w);
        h.knee.rotation.x = lerp(0.2, lerp(1.7, 0.15, air), w);
        h.foot.rotation.x = lerp(0, lerp(-0.7, 0.4, air), w);
      }
      for (const m of mids) {
        m.hip.rotation.x = lerp(0.2, lerp(0.5, -0.5, air), w) + (dp.on ? sin(s.danceT * 9) * 0.3 * s.dance : 0);
        m.knee.rotation.x = 0.3;
      }
      for (let i = 0; i < 2; i++) wingsG[i].rotation.z = (i ? 1 : -1) * (-0.05 + air * 0.3 + (dp.on ? 0.3 * s.dance * (0.5 + 0.5 * sin(s.danceT * 20)) : 0));
      body.position.y = 0.19 - coil * 0.07 + dp.y;
      body.rotation.x = -air * 0.65 * w + coil * 0.14;
      body.rotation.z = dp.roll;
      body.rotation.y = dp.yaw;
      body.scale.set(1 - dp.sq * 0.4, 1 + dp.sq, 1 + air * 0.1);
      head.rotation.y = sin(s.t * 1.4) * 0.35 * (1 - w);
    },
  };
}

// ----------------------------------------------------------- registry ---

const MAKERS = {
  dolphin: makeDolphin, orca: makeOrca, turtle: makeTurtle, manta: makeManta,
  lion: makeLion, tiger: makeTiger, cheetah: makeCheetah, bear: makeBear,
  macaw: makeMacaw, cardinal: makeCardinal, hawk: makeHawk, flamingo: makeFlamingo,
  frog: makeFrog, butterfly: makeButterfly, beetle: makeBeetle, grasshopper: makeGrasshopper,
};
export { INFO as ANIMALS, ANIMAL_IDS };

const CFG = { tex: null, detail: 1, models: null };
/**
 * Called by the 3D world before it builds animals: `tex` is the texture baker
 * (texgen.js) their skins come from, `detail` the level of mesh detail (1 or 0),
 * `models` the authored .glb animals (models.js) to use in place of the built ones.
 */
export function configureAnimals(o) {
  Object.assign(CFG, o);
  if (CFG.detail !== geoDetail) {
    geoDetail = CFG.detail;
    geo = makeGeo(geoDetail);
  }
}

let wingTex = null;
/** A butterfly wing: pale cells between dark veins, a dark margin with light spots. White, so the wing's colour tints it. */
function wingTexture() {
  if (wingTex) return wingTex;
  const n = 256;
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(255,255,255,0.84)';
  g.fillRect(0, 0, n, n);
  const rx = 0;
  const ry = n * 0.68; // the wing's root: left edge, a third of the way up
  const edge = g.createRadialGradient(rx, ry, n * 0.55, rx, ry, n * 1.05);
  edge.addColorStop(0, 'rgba(10,40,16,0)');
  edge.addColorStop(0.55, 'rgba(10,40,16,0.85)');
  edge.addColorStop(1, 'rgba(6,24,10,1)');
  g.fillStyle = edge;
  g.fillRect(0, 0, n, n);
  g.strokeStyle = 'rgba(14,52,22,0.95)';
  g.lineCap = 'round';
  for (let i = 0; i < 10; i++) {
    const a = -1.25 + (i / 9) * 2.1;
    g.lineWidth = i % 3 === 0 ? 3.2 : 1.8;
    g.beginPath();
    g.moveTo(rx, ry);
    g.quadraticCurveTo(rx + cos(a + 0.2) * n * 0.5, ry + sin(a + 0.2) * n * 0.5, rx + cos(a) * n * 1.1, ry + sin(a) * n * 1.1);
    g.stroke();
  }
  g.lineWidth = 1.4;
  for (const rad of [0.36, 0.62]) {
    g.beginPath();
    g.arc(rx, ry, n * rad, -1.3, 0.9);
    g.stroke();
  }
  g.fillStyle = 'rgba(255,250,200,0.95)';
  for (let i = 0; i < 9; i++) {
    const a = -1.15 + (i / 8) * 1.95;
    g.beginPath();
    g.arc(rx + cos(a) * n * 0.9, ry + sin(a) * n * 0.9, 5, 0, TAU);
    g.fill();
  }
  wingTex = new CanvasTexture(c);
  wingTex.colorSpace = SRGBColorSpace;
  wingTex.anisotropy = 4;
  return wingTex;
}

// One set of skin materials per texture baker (so per WebGL context and per quality).
const SKINS = new WeakMap();
function skin(key, make) {
  let m = SKINS.get(CFG.tex);
  if (!m) SKINS.set(CFG.tex, (m = new Map()));
  if (!m.has(key)) {
    const mat = make();
    mat.name = key.replace(/[:.]/g, '_');
    m.set(key, mat);
  }
  return m.get(key);
}

/**
 * Says what each part of an animal is drawn with once its parts are merged
 * (rigmesh.js). Parts keep their own colour as a vertex colour; what changes
 * is the surface: the family's fur, feathers, scales or shell; a painted coat
 * on the body of the animals that have one; wet skin, glossy eyes, glass wings.
 */
function painter(rig, spec) {
  const T = CFG.tex;
  const hi = CFG.detail > 0;
  const wet = spec.skin === 'wet';
  const coat = spec.pattern && rig.paint ? new Set(rig.paint.filter((c) => c != null)) : null;
  return (mesh) => {
    const mm = mesh.material;
    const src = mm.userData.src || { color: mm.color.getHex(), rough: mm.roughness, metal: mm.metalness };
    const side = src.side === DoubleSide ? DoubleSide : FrontSide;
    const sk = side === DoubleSide ? ':2' : '';
    const color = src.color;
    if (mesh.userData.wing) {
      return { color, material: skin('wing', () => new MeshPhysicalMaterial({ vertexColors: true, map: wingTexture(), side: DoubleSide, roughness: 0.35, transparent: true, opacity: 0.97, alphaTest: 0.02, emissive: 0x1c5a22, emissiveIntensity: 0.3, iridescence: 0.5, iridescenceIOR: 1.4 })) };
    }
    if (src.alpha != null) {
      return { color, material: skin('glass' + src.alpha + sk, () => new MeshPhysicalMaterial({ vertexColors: true, transparent: true, opacity: src.alpha, roughness: 0.12, side, depthWrite: false, iridescence: 0.8, iridescenceIOR: 1.5 })) };
    }
    if ((src.metal ?? 0) > 0.3) {
      // a beetle's wing cases: lacquered metal that shifts colour with the angle
      return { color, material: skin('shell', () => {
        const c = T.set('chitin', 1024, { orm: false });
        return new MeshPhysicalMaterial({ vertexColors: true, metalness: 0.85, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.06, iridescence: 1, iridescenceIOR: 1.8, iridescenceThicknessRange: [200, 620], normalMap: c.normalMap, normalScale: new Vector2(0.5, 0.5), envMapIntensity: 1.8, emissive: 0x0a5a3a, emissiveIntensity: 0.25 });
      }) };
    }
    if (src.emissive) {
      return { color, material: skin('glow' + src.emissive + sk, () => new MeshStandardMaterial({ vertexColors: true, emissive: src.emissive, emissiveIntensity: 1.5, roughness: 0.2, side })) };
    }
    if ((src.rough ?? 0.62) <= 0.35) {
      // eyes, noses, beaks: wet and shiny
      return { color, material: skin('gloss' + sk, () => new MeshPhysicalMaterial({ vertexColors: true, roughness: 0.1, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1.6, side })) };
    }
    if (coat && coat.has(color)) {
      return { color: 0xffffff, material: skin('coat:' + spec.pattern + sk, () => {
        const p = T.set(spec.pattern, 1024, { orm: false });
        const o = { vertexColors: true, map: p.map, normalMap: p.normalMap, side };
        if (wet) return new MeshPhysicalMaterial({ ...o, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1.3 });
        if (spec.pattern === 'shell') return new MeshPhysicalMaterial({ ...o, roughness: 0.4, clearcoat: 0.6, clearcoatRoughness: 0.2 });
        return hi ? new MeshPhysicalMaterial({ ...o, roughness: 0.85, sheen: 0.7, sheenRoughness: 0.55, sheenColor: new Color(0xfff0d8) }) : new MeshStandardMaterial({ ...o, roughness: 0.85 });
      }) };
    }
    return { color, material: skin('skin:' + spec.skin + sk, () => {
      if (wet) return new MeshPhysicalMaterial({ vertexColors: true, roughness: 0.24, clearcoat: 1, clearcoatRoughness: 0.1, envMapIntensity: 1.3, side });
      const d = T.set(spec.skin, 1024, { orm: false });
      const o = { vertexColors: true, map: d.map, normalMap: d.normalMap, side };
      if (spec.skin === 'chitin') return new MeshPhysicalMaterial({ ...o, roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.15 });
      if (spec.skin === 'scales') return new MeshStandardMaterial({ ...o, roughness: 0.5 });
      const rough = spec.skin === 'feather' ? 0.62 : 0.86;
      return hi ? new MeshPhysicalMaterial({ ...o, roughness: rough, sheen: 0.7, sheenRoughness: 0.55, sheenColor: new Color(0xfff0d8) }) : new MeshStandardMaterial({ ...o, roughness: rough });
    }) };
  };
}

/**
 * Build the rig of an animal: { root, update(state, dt), spec, shadowR, hover }.
 * Unknown ids give a plain beetle rather than nothing. With a texture baker
 * configured the parts are skinned and merged; without one (the portrait and
 * test tools) they stay as plain meshes.
 */
export function buildAnimal(id) {
  const key = MAKERS[id] ? id : 'beetle';
  const spec = INFO[key];
  if (CFG.models && CFG.models.has(key)) return CFG.models.build(key, spec);
  built = { eyes: [] };
  const rig = MAKERS[key]();
  const eyeList = built.eyes;
  built = null;
  rig.spec = spec;
  rig.eyes = eyeList;
  if (CFG.tex) {
    const { meshes, skeleton } = compileRig(rig.root, painter(rig, spec));
    rig.dispose = () => {
      for (const m of meshes) m.geometry.dispose();
      skeleton.dispose();
    };
  } else {
    rig.root.traverse((m) => {
      if (m.isMesh) {
        m.castShadow = max(m.scale.x, m.scale.y, m.scale.z) >= 0.05;
        m.receiveShadow = false;
      }
    });
  }
  // life that every animal shares: it breathes, and it blinks
  const act = rig.update;
  rig.raw = act; // the pose alone, without the breathing and blinking: what the .glb exporter records
  const chest = rig.root.children[0];
  let blink = 1.5 + Math.random() * 3;
  let shut = 0;
  rig.update = (s, dt = 0.016) => {
    chest.scale.set(1, 1, 1);
    act(s, dt);
    const b = sin(s.t * 2.3) * 0.02 * (1 - 0.6 * s.amt);
    chest.scale.x *= 1 + b * 0.6;
    chest.scale.y *= 1 + b;
    blink -= dt;
    if (blink <= 0) {
      blink = 2.2 + Math.random() * 3.6;
      shut = 0.13;
    }
    shut -= dt;
    const lid = shut > 0 ? 0.1 : s.mood === 'sad' || s.mood === 'dizzy' ? 0.55 : 1;
    for (const e of eyeList) e.scale.y = lid;
  };
  return rig;
}
