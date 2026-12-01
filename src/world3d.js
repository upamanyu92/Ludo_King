// The Three.js world: a tabletop diorama seen from a tilted or an overhead
// camera, lit by a real HDR sky and a sun with cast shadows, finished with
// bloom, anti-aliasing and a vignette (post.js).
//
// It renders into its own canvas and the 2D renderer draws that canvas into the
// frame, so speech bubbles, banners and the menus keep working on top. All of
// the game state stays in the 2D renderer's tokens; the world only reads it.
// That keeps Bluetooth play simple: what crosses the link is dice values and
// positions, and every phone draws its own 3D scene.

import {
  WebGLRenderer, Scene, PerspectiveCamera, DirectionalLight, HemisphereLight, Group, Mesh, InstancedMesh, Object3D,
  Shape, ExtrudeGeometry, PlaneGeometry, CircleGeometry, RingGeometry,
  MeshStandardMaterial, MeshBasicMaterial, ShaderMaterial, Color, Vector3, Quaternion, BufferGeometry, BufferAttribute, Points,
  SRGBColorSpace, ACESFilmicToneMapping, PCFSoftShadowMap, AdditiveBlending, DoubleSide,
} from 'three';
import { YARD_ORIGIN, pointOf } from './board.js';
import { buildAnimal, configureAnimals, ANIMALS } from './animals.js';
import { Models } from './models.js';
import { tickGait, danceMove } from './gait.js';
import { TexGen } from './texgen.js';
import { makeEnvironment } from './env.js';
import { Post } from './post.js';
import { Diorama, biomeOf, blobTexture, TOP } from './diorama.js';
import { makeDie, faceQuat } from './diemesh.js';

export { biomeOf };

const TAU = Math.PI * 2;
const { sin, cos, abs, max, min, PI, atan2, random } = Math;
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const rr = (a, b) => a + random() * (b - a);
const HALF = 7.5;
const BODY = 1.3; // animals are drawn a little over life size so they read on a phone
const FOV = 28;
const PITCH_ISO = 56 * (PI / 180);
const PITCH_TOP = 84 * (PI / 180);
const CENTER = new Vector3(0, 0.1, 0.15);
const UP = new Vector3(0, 1, 0);

// ----------------------------------------------------------- particles ---

const POINT_VS = `
attribute float size; attribute vec4 color; varying vec4 vColor; uniform float uScale;
void main(){ vColor = color; vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = max(0.0, size * uScale / -mv.z); gl_Position = projectionMatrix * mv; }`;
const POINT_FS = `
varying vec4 vColor;
void main(){ float r = length(gl_PointCoord - 0.5); float a = 1.0 - smoothstep(0.12, 0.5, r);
  gl_FragColor = vec4(vColor.rgb, vColor.a * a);
  #include <colorspace_fragment>
}`;

class SoftPoints {
  constructor(scene, max, additive) {
    this.max = max;
    this.list = Array.from({ length: max }, () => ({ life: 0, max: 1 }));
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 4);
    this.size = new Float32Array(max);
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(this.pos, 3));
    g.setAttribute('color', new BufferAttribute(this.col, 4));
    g.setAttribute('size', new BufferAttribute(this.size, 1));
    this.uniforms = { uScale: { value: 500 } };
    const m = new ShaderMaterial({
      uniforms: this.uniforms, vertexShader: POINT_VS, fragmentShader: POINT_FS, transparent: true, depthWrite: false,
    });
    if (additive) m.blending = AdditiveBlending;
    this.mesh = new Points(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = additive ? 12 : 11;
    scene.add(this.mesh);
    this.cursor = 0;
    this.tmp = new Color();
  }

  spawn(o) {
    for (let n = 0; n < this.max; n++) {
      const i = (this.cursor + n) % this.max;
      const p = this.list[i];
      if (p.life > 0) continue;
      this.cursor = (i + 1) % this.max;
      p.life = p.max = o.life;
      p.x = o.x; p.y = o.y; p.z = o.z;
      p.vx = o.vx || 0; p.vy = o.vy || 0; p.vz = o.vz || 0;
      p.g = o.g ?? 0; p.drag = o.drag ?? 0;
      p.s0 = o.s0; p.s1 = o.s1 ?? o.s0;
      p.c0 = new Color(o.c0);
      p.c1 = new Color(o.c1 ?? o.c0);
      p.a = o.a ?? 1;
      return;
    }
  }

  update(dt) {
    for (let i = 0; i < this.max; i++) {
      const p = this.list[i];
      if (p.life <= 0) {
        this.size[i] = 0;
        continue;
      }
      p.life -= dt;
      const k = 1 - clamp(p.life / p.max, 0, 1);
      p.vy -= p.g * dt;
      const dr = max(0, 1 - p.drag * dt);
      p.vx *= dr; p.vy *= dr; p.vz *= dr;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.y < TOP && p.g > 0) {
        p.y = TOP;
        p.vy *= -0.2;
      }
      this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z;
      this.tmp.copy(p.c0).lerp(p.c1, k);
      this.col[i * 4] = this.tmp.r; this.col[i * 4 + 1] = this.tmp.g; this.col[i * 4 + 2] = this.tmp.b;
      this.col[i * 4 + 3] = p.a * (k < 0.12 ? k / 0.12 : 1 - (k - 0.12) / 0.88);
      this.size[i] = lerp(p.s0, p.s1, k);
    }
    const g = this.mesh.geometry;
    g.attributes.position.needsUpdate = true;
    g.attributes.color.needsUpdate = true;
    g.attributes.size.needsUpdate = true;
  }

  clear() {
    for (const p of this.list) p.life = 0;
  }
}

/** Tumbling leaves, feathers and grass blades. */
class Bits {
  constructor(scene, max, shapeFn, doubleSided = true) {
    this.max = max;
    this.list = Array.from({ length: max }, () => ({ life: 0, max: 1 }));
    const geom = shapeFn();
    this.mesh = new InstancedMesh(geom, new MeshStandardMaterial({ roughness: 0.7, side: doubleSided ? DoubleSide : undefined }), max);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    this.dummy = new Object3D();
    this.col = new Color();
    for (let i = 0; i < max; i++) {
      this.dummy.scale.setScalar(0);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      this.mesh.setColorAt(i, this.col.set('#ffffff'));
    }
    scene.add(this.mesh);
    this.cursor = 0;
  }

  spawn(o) {
    for (let n = 0; n < this.max; n++) {
      const i = (this.cursor + n) % this.max;
      const p = this.list[i];
      if (p.life > 0) continue;
      this.cursor = (i + 1) % this.max;
      p.life = p.max = o.life;
      p.x = o.x; p.y = o.y; p.z = o.z;
      p.vx = o.vx || 0; p.vy = o.vy || 0; p.vz = o.vz || 0;
      p.g = o.g ?? 3; p.drag = o.drag ?? 0.8;
      p.size = o.size ?? 0.14;
      p.ax = rr(0, TAU); p.ay = rr(0, TAU); p.az = rr(0, TAU);
      p.sx = rr(-6, 6); p.sy = rr(-6, 6); p.sz = rr(-6, 6);
      p.flutter = o.flutter ?? 0;
      this.col.set(o.color);
      this.mesh.setColorAt(i, this.col);
      this.mesh.instanceColor.needsUpdate = true;
      return;
    }
  }

  update(dt, t) {
    const d = this.dummy;
    for (let i = 0; i < this.max; i++) {
      const p = this.list[i];
      if (p.life <= 0) {
        if (p.shown) {
          d.scale.setScalar(0);
          d.updateMatrix();
          this.mesh.setMatrixAt(i, d.matrix);
          p.shown = false;
        }
        continue;
      }
      p.life -= dt;
      const k = 1 - clamp(p.life / p.max, 0, 1);
      p.vy -= p.g * dt;
      if (p.flutter) p.vx += sin(t * 5 + i) * p.flutter * dt;
      const dr = max(0, 1 - p.drag * dt);
      p.vx *= dr; p.vy *= dr; p.vz *= dr;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.y < TOP + 0.01) {
        p.y = TOP + 0.01;
        p.vy = 0; p.vx *= 0.9; p.vz *= 0.9;
        p.sx *= 0.9; p.sy *= 0.9; p.sz *= 0.9;
      }
      p.ax += p.sx * dt; p.ay += p.sy * dt; p.az += p.sz * dt;
      d.position.set(p.x, p.y, p.z);
      d.rotation.set(p.ax, p.ay, p.az);
      d.scale.setScalar(p.size * (k < 0.1 ? k / 0.1 : k > 0.75 ? max(0, (1 - k) / 0.25) : 1));
      d.updateMatrix();
      this.mesh.setMatrixAt(i, d.matrix);
      p.shown = true;
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  clear() {
    for (const p of this.list) p.life = 0;
  }
}

function leafGeometry() {
  const s = new Shape();
  s.moveTo(0, -0.5);
  s.bezierCurveTo(0.45, -0.2, 0.4, 0.3, 0, 0.5);
  s.bezierCurveTo(-0.4, 0.3, -0.45, -0.2, 0, -0.5);
  const g = new ExtrudeGeometry(s, { depth: 0.01, bevelEnabled: false, curveSegments: 6 });
  return g;
}
function featherGeometry() {
  const s = new Shape();
  s.moveTo(0, -0.6);
  s.bezierCurveTo(0.25, -0.2, 0.22, 0.3, 0, 0.6);
  s.bezierCurveTo(-0.14, 0.3, -0.2, -0.1, 0, -0.6);
  return new ExtrudeGeometry(s, { depth: 0.008, bevelEnabled: false, curveSegments: 6 });
}
function bladeGeometry() {
  const s = new Shape();
  s.moveTo(-0.06, -0.5);
  s.lineTo(0.06, -0.5);
  s.lineTo(0, 0.5);
  s.closePath();
  return new ExtrudeGeometry(s, { depth: 0.006, bevelEnabled: false });
}

/** Flat rings that grow and fade: ripples, shock waves, gusts. */
class Rings {
  constructor(scene, count = 18) {
    const g = new RingGeometry(0.86, 1, 48);
    g.rotateX(-PI / 2);
    this.items = [];
    for (let i = 0; i < count; i++) {
      const m = new Mesh(g, new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false, side: DoubleSide }));
      m.visible = false;
      m.renderOrder = 8;
      scene.add(m);
      this.items.push({ m, life: 0, max: 1 });
    }
    this.cursor = 0;
  }

  spawn(x, y, z, o) {
    const it = this.items[this.cursor];
    this.cursor = (this.cursor + 1) % this.items.length;
    it.life = it.max = o.life ?? 0.6;
    it.r0 = o.r0 ?? 0.1;
    it.r1 = o.r1 ?? 1.2;
    it.a = o.a ?? 0.8;
    it.m.position.set(x, y, z);
    it.m.material.color.set(o.color ?? '#ffffff');
    it.m.material.blending = o.add ? AdditiveBlending : 1;
    it.m.visible = true;
    it.m.scale.setScalar(it.r0);
  }

  update(dt) {
    for (const it of this.items) {
      if (it.life <= 0) continue;
      it.life -= dt;
      if (it.life <= 0) {
        it.m.visible = false;
        continue;
      }
      const k = 1 - it.life / it.max;
      const e = 1 - (1 - k) * (1 - k);
      it.m.scale.setScalar(lerp(it.r0, it.r1, e));
      it.m.material.opacity = it.a * (1 - k) * min(1, k * 8);
    }
  }

  clear() {
    for (const it of this.items) {
      it.life = 0;
      it.m.visible = false;
    }
  }
}

/** Thin stretched quads: wind ribbons, speed lines, claw slashes. */
class Streaks {
  constructor(scene, count = 36) {
    const g = new PlaneGeometry(1, 1);
    this.items = [];
    for (let i = 0; i < count; i++) {
      const m = new Mesh(g, new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false, blending: AdditiveBlending, side: DoubleSide }));
      m.visible = false;
      m.renderOrder = 13;
      scene.add(m);
      this.items.push({ m, life: 0, max: 1 });
    }
    this.cursor = 0;
  }

  /**
   * A streak at (x,y,z). By default it lies flat along the board direction (dx,dz);
   * with face:'cam' it stands facing the camera and is turned by `roll` (claw slashes).
   */
  spawn(x, y, z, dx, dz, o) {
    const it = this.items[this.cursor];
    this.cursor = (this.cursor + 1) % this.items.length;
    it.life = it.max = o.life ?? 0.35;
    it.a = o.a ?? 0.8;
    it.len = o.len ?? 1.2;
    it.w = o.w ?? 0.05;
    it.vx = o.vx ?? 0;
    it.vz = o.vz ?? 0;
    it.grow = o.grow ?? 0;
    const m = it.m;
    m.position.set(x, y, z);
    m.rotation.order = 'YXZ';
    if (o.face === 'cam') m.rotation.set(0, 0, o.roll ?? 0);
    else m.rotation.set(-PI / 2, atan2(dx, dz), 0);
    m.material.color.set(o.color ?? '#ffffff');
    m.visible = true;
    m.scale.set(it.w, it.len, 1);
  }

  update(dt) {
    for (const it of this.items) {
      if (it.life <= 0) continue;
      it.life -= dt;
      if (it.life <= 0) {
        it.m.visible = false;
        continue;
      }
      const k = 1 - it.life / it.max;
      it.m.position.x += it.vx * dt;
      it.m.position.z += it.vz * dt;
      it.m.scale.y = it.len * (1 + it.grow * k);
      it.m.material.opacity = it.a * (k < 0.15 ? k / 0.15 : 1 - (k - 0.15) / 0.85);
    }
  }

  clear() {
    for (const it of this.items) {
      it.life = 0;
      it.m.visible = false;
    }
  }
}

// -------------------------------------------------------------- tokens ---

/** One animal on the board. */
class TokenView {
  constructor(world, tk, member, team) {
    this.world = world;
    this.tk = tk;
    this.rig = buildAnimal(member && member.animal);
    this.spec = this.rig.spec;
    this.root = new Group();
    this.root.add(this.rig.root);
    this.heading = 0;
    this.turn = 0;
    this.blob = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: blobTexture(), transparent: true, opacity: 0.8, depthWrite: false }));
    this.blob.rotation.x = -PI / 2;
    this.blob.renderOrder = 2;
    world.scene.add(this.blob);
    // a ring under a token that can be moved
    this.ring = new Mesh(new RingGeometry(0.52, 0.66, 40), new MeshBasicMaterial({ color: new Color(team.color).lerp(new Color('#ffffff'), 0.5), transparent: true, opacity: 0, depthWrite: false, blending: AdditiveBlending }));
    this.ring.rotation.x = -PI / 2;
    this.ring.renderOrder = 7;
    world.scene.add(this.ring);
    this.biome = this.spec.biome;
    if (this.biome === 'aquatic') {
      // swimmers carry a little pool with them when they are out on the stone
      this.pond = new Group();
      const disc = new Mesh(new CircleGeometry(0.66, 36), new MeshBasicMaterial({ color: '#6fd6f5', transparent: true, opacity: 0.45, depthWrite: false }));
      disc.rotation.x = -PI / 2;
      this.pond.add(disc);
      this.pondRings = [0, 1].map(() => {
        const r = new Mesh(new RingGeometry(0.9, 1, 36), new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.5, depthWrite: false }));
        r.rotation.x = -PI / 2;
        this.pond.add(r);
        return r;
      });
      this.pond.renderOrder = 3;
      world.scene.add(this.pond);
    }
    world.scene.add(this.root);
    this.state = { t: 0, amt: 0, speed: 0, mode: 'walk', ph: 0, lift: 0, turn: 0, dance: 0, danceT: 0, dm: 0, mood: 'idle' };
  }

  update(dt, t, danceSpot) {
    const tk = this.tk;
    const G = tk.gait;
    tickGait(G, dt, danceSpot);
    // face where it is going, and look at the camera when it stands still
    const moving = G.amt > 0.08 && G.target > 0;
    const want = moving ? atan2(G.tdx, G.tdy) : 0;
    let dh = want - this.heading;
    dh = atan2(sin(dh), cos(dh));
    const step = dh * min(1, dt * (moving ? 12 : 4));
    this.heading += step;
    this.turn += ((step / max(dt, 0.001)) - this.turn) * min(1, dt * 8);
    const s = this.state;
    s.t = t + tk.k * 1.7;
    s.amt = G.amt;
    s.speed = G.speed;
    s.mode = G.mode === 'idle' ? 'walk' : G.mode;
    s.ph = G.ph;
    s.lift = tk.lift;
    s.turn = this.turn;
    s.dance = G.dance;
    s.danceT = G.danceT;
    s.dm = danceMove(G.danceT);
    s.mood = tk.mood;
    this.rig.update(s, dt);
    const R = this.world.renderer2d;
    const movable = R.movable && R.movable.seat === tk.seat && R.movable.ks.includes(tk.k) && !tk.busy;
    const grow = (movable ? 1.1 + 0.03 * sin(t * 6) : 1) * tk.scale * BODY;
    let y = TOP + tk.lift;
    if (movable) y += abs(sin(t * 5 + tk.k)) * 0.14;
    if (tk.mood === 'cheer' && G.dance < 0.1) y += abs(sin(t * 10 + tk.k)) * 0.1;
    const x = tk.x - HALF;
    const z = tk.y - HALF;
    this.root.position.set(x, y, z);
    this.root.rotation.set(0, this.heading + tk.rot, 0);
    if (tk.mood === 'sad' && !tk.busy) this.root.rotation.x = 0.1;
    if (tk.mood === 'dizzy') this.root.rotation.z = sin(t * 14) * 0.2;
    else this.root.rotation.z = 0;
    this.root.scale.set(grow * tk.sqx, grow * tk.sqy, grow * tk.sqx);
    // contact shadow: smaller and fainter the higher the animal is
    const h = y - TOP + (this.rig.hover || 0);
    const k = clamp(1 - h * 0.35, 0.35, 1);
    const sr = (this.rig.shadowR || 0.4) * 1.35 * tk.scale * BODY * k;
    this.blob.position.set(x, TOP + 0.012, z);
    this.blob.scale.set(sr * 2, sr * 2, 1);
    this.blob.material.opacity = 0.7 * k;
    this.ring.position.set(x, TOP + 0.03, z);
    this.ring.scale.setScalar(tk.scale * BODY * (1 + 0.06 * sin(t * 6)));
    this.ring.material.opacity = movable ? 0.55 + 0.35 * sin(t * 6) : 0;
    if (this.pond) {
      // only out on the track: in the lagoon the water is already there
      const inYard = tk.pos < 0;
      this.pond.visible = !inYard && tk.pos !== 56;
      this.pond.position.set(x, TOP + 0.02, z);
      this.pond.scale.setScalar(tk.scale * BODY);
      this.pondRings.forEach((r, i) => {
        const ph = (t * 0.55 + i * 0.5 + tk.k * 0.2) % 1;
        r.scale.setScalar(0.45 + ph * 0.65);
        r.material.opacity = 0.5 * (1 - ph);
      });
      this.blob.visible = !inYard;
    }
  }

  dispose() {
    this.world.scene.remove(this.root, this.blob, this.ring);
    if (this.pond) this.world.scene.remove(this.pond);
    if (this.rig.dispose) this.rig.dispose();
  }
}

// ----------------------------------------------------------------- die ---

// When the die touches down (fractions of the roll) and how high each bounce goes.
const HIT = [0.36, 0.64, 0.84, 0.95];
const BOUNCE = [1.0, 0.34, 0.09];

/** The die that is thrown onto the middle of the board: it drops in, bounces three times and settles. */
class TableDie {
  constructor(world) {
    this.world = world;
    this.die = makeDie(8);
    this.size = 0.92;
    this.group = this.die.group;
    this.group.visible = false;
    this.group.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    world.scene.add(this.group);
    this.blob = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: blobTexture(), transparent: true, opacity: 0.7, depthWrite: false }));
    this.blob.rotation.x = -PI / 2;
    this.blob.renderOrder = 2;
    this.blob.visible = false;
    world.scene.add(this.blob);
    this.active = false;
    this.hold = 0;
    this.glow = 0;
    this.q1 = new Quaternion();
    this.spin = new Quaternion();
    this.axis = new Vector3(1, 0, 0);
    this.rest = TOP + 0.03 + this.size / 2;
  }

  look(d) {
    this.die.look(d);
    this.die.setGlow(0);
  }

  /** Throw the die from (sx, sz) toward the centre; resolves when it has settled on `value`. */
  roll(value, ms, sx, sz, onHit) {
    if (this.done) this.done();
    this.value = value;
    this.T = max(0.3, ms / 1000);
    this.t = 0;
    this.sx = sx;
    this.sz = sz;
    this.hits = 0;
    this.onHit = onHit;
    this.active = true;
    this.hold = 0;
    this.glow = 0.2;
    this.q1.setFromAxisAngle(UP, rr(-0.5, 0.5)).multiply(faceQuat(value, UP));
    // it rolls forward along its path, with a little sideways tumble
    const l = Math.hypot(sx, sz) || 1;
    this.axis.set(sz / l + rr(-0.3, 0.3), rr(-0.25, 0.25), -sx / l + rr(-0.3, 0.3)).normalize();
    this.turns = rr(2.2, 3.4);
    this.group.visible = true;
    this.blob.visible = true;
    this.group.scale.setScalar(this.size);
    return new Promise((resolve) => {
      this.done = () => {
        this.done = null;
        resolve();
      };
    });
  }

  update(dt) {
    if (!this.group.visible) return;
    const w = this.world;
    if (this.active) {
      this.t += dt;
      const u = min(1, this.t / this.T);
      let y = 0;
      if (u < HIT[0]) {
        const k = u / HIT[0];
        y = 3.6 * (1 - k * k); // the drop
      } else {
        for (let i = 0; i < 3; i++) {
          if (u < HIT[i + 1]) {
            const k = (u - HIT[i]) / (HIT[i + 1] - HIT[i]);
            y = BOUNCE[i] * 4 * k * (1 - k);
            break;
          }
        }
      }
      while (this.hits < 4 && u >= HIT[this.hits]) {
        const i = this.hits++;
        if (this.onHit) this.onHit(i);
        if (i < 2) {
          const e0 = 1 - (1 - min(1, HIT[i] / 0.84)) ** 2.2;
          w.rings.spawn(lerp(this.sx, 0, e0), TOP + 0.05, lerp(this.sz, 0, e0), { color: '#fff3cf', r0: 0.3, r1: 1.1 - i * 0.3, life: 0.35, a: 0.5 - i * 0.2 });
          if (i === 0) w.shake = 0.5;
        }
      }
      const e = 1 - (1 - min(1, u / 0.84)) ** 2.2;
      const s = 1 - (1 - min(1, u / 0.92)) ** 2;
      const left = (1 - s) * this.turns * TAU; // spin still to come
      this.spin.setFromAxisAngle(this.axis, left);
      this.group.quaternion.copy(this.spin).multiply(this.q1);
      // a spinning cube needs more room under it than one lying flat
      const clear = this.size * 0.34 * min(1, left / 0.9);
      this.group.position.set(lerp(this.sx, 0, e), this.rest + y + clear, lerp(this.sz, 0, e));
      if (u >= 1) {
        this.active = false;
        this.hold = 1.35;
        this.group.quaternion.copy(this.q1);
        if (this.value === 6) {
          this.glow = 1;
          w.celebrate(7.5, 7.5, '#' + this.die.glow.getHexString());
          w.pulse('six');
        }
        if (this.done) this.done();
      }
    } else {
      this.hold -= dt;
      if (this.hold < 0.25) this.group.scale.setScalar(this.size * max(0, this.hold / 0.25));
      if (this.hold <= 0) {
        this.group.visible = false;
        this.blob.visible = false;
      }
    }
    this.glow = max(0.12, this.glow - dt * 0.9);
    this.die.setGlow(this.glow);
    const h = this.group.position.y - this.rest;
    const k = clamp(1 - h * 0.25, 0.25, 1) * (this.group.scale.x / this.size);
    this.blob.position.set(this.group.position.x, TOP + 0.045, this.group.position.z);
    this.blob.scale.set(1.7 * k, 1.7 * k, 1);
    this.blob.material.opacity = 0.75 * k;
  }
}

// --------------------------------------------------------------- world ---

export class World3D {
  static supported() {
    try {
      return !!document.createElement('canvas').getContext('webgl2');
    } catch {
      return false;
    }
  }

  constructor(renderer2d) {
    this.renderer2d = renderer2d;
    this.canvas = document.createElement('canvas');
    this.ok = false;
    try {
      this.gl = new WebGLRenderer({ canvas: this.canvas, antialias: false, alpha: true, powerPreference: 'high-performance' });
    } catch {
      return;
    }
    const gl = this.gl;
    gl.setPixelRatio(1);
    gl.outputColorSpace = SRGBColorSpace;
    gl.toneMapping = ACESFilmicToneMapping;
    gl.toneMappingExposure = 1.0;
    gl.shadowMap.enabled = true;
    gl.shadowMap.type = PCFSoftShadowMap;
    gl.setClearColor(0x000000, 0);
    this.canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.ok = false;
    });
    this.canvas.addEventListener('webglcontextrestored', () => {
      // everything baked on the GPU is gone: bake it again
      this.ok = true;
      this.stale = true;
      this.key = '';
    });
    this.scene = new Scene();
    this.scene.background = new Color('#17110d');
    this.camera = new PerspectiveCamera(FOV, 1, 1, 90);

    // studio lighting: a warm sun that casts the shadows, a cool fill, a warm bounce and a rim from behind
    this.sun = new DirectionalLight(0xfff0d6, 2.4);
    this.sun.position.set(-7, 13, 8);
    this.sun.castShadow = true;
    const sc = this.sun.shadow.camera;
    sc.left = -10.5; sc.right = 10.5; sc.top = 10.5; sc.bottom = -10.5; sc.near = 2; sc.far = 40;
    this.sun.shadow.bias = -0.0003;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun);
    const fill = new DirectionalLight(0xa9c8ff, 0.55);
    fill.position.set(9, 6, 5);
    const bounce = new DirectionalLight(0xffd2a0, 0.4);
    bounce.position.set(2, 3, 11);
    const rim = new DirectionalLight(0xdcecff, 1.15);
    rim.position.set(5, 7, -11);
    this.scene.add(fill, bounce, rim, new HemisphereLight(0xcfe6ff, 0x5a4a3a, 0.3));
    this.scene.environment = makeEnvironment(gl);
    this.scene.environmentIntensity = 0.35;
    this.post = new Post(gl, this.scene, this.camera);

    this.soft = new SoftPoints(this.scene, 560, false);
    this.glow = new SoftPoints(this.scene, 420, true);
    this.leaves = new Bits(this.scene, 90, leafGeometry);
    this.feathers = new Bits(this.scene, 70, featherGeometry);
    this.blades = new Bits(this.scene, 90, bladeGeometry);
    this.rings = new Rings(this.scene);
    this.streaks = new Streaks(this.scene);
    this.die = new TableDie(this);
    this.views = new Map();
    this.board = null;
    this.tex = null;
    this.key = '';
    this.models = new Models();
    this.quality = 'ultra';
    this.density = 1;
    this.texScale = 1;
    this.vp = { x: 0, y: 0, w: 1, h: 1, S: 1 };
    this.px = 1;
    this.mode = 'iso';
    this.pitch = PITCH_ISO;
    this.fitPitch = -1;
    this.dist = 22;
    this.kick = 0;
    this.kickSide = 1;
    this.zoom = 0;
    this.shake = 0;
    this.focus = CENTER.clone();
    this.focusTarget = CENTER.clone();
    this.v = new Vector3();
    // dynamic resolution: the picture is drawn smaller when frames run long
    this.scale = 1;
    this.ceil = 1;
    this.lockScale = typeof navigator !== 'undefined' && !!navigator.webdriver; // no point adapting to a test browser
    this.acc = 0;
    this.n = 0;
    this.calm = 0;
    this.fps = 60;
    this.ok = true;
    this.time = 0;
  }

  /** 'ultra' (full-size maps, 2048 shadows, dense effects) or 'balanced' (half-size maps, 1024 shadows, half the particles). */
  setQuality(q) {
    q = q === 'ultra' ? 'ultra' : 'balanced';
    if (q === this.quality && this.tex) return;
    this.quality = q;
    const hi = q === 'ultra';
    this.sun.shadow.mapSize.set(hi ? 2048 : 1024, hi ? 2048 : 1024);
    if (this.sun.shadow.map) {
      this.sun.shadow.map.dispose();
      this.sun.shadow.map = null;
    }
    this.density = hi ? 1 : 0.5;
    this.texScale = hi ? 1 : 0.5;
    this.key = '';
  }

  /** 'iso' (the tilted tabletop view) or 'top' (straight down). The camera glides between them. */
  setCameraMode(mode) {
    this.mode = mode === 'top' ? 'top' : 'iso';
  }

  /** A brief camera accent: 'six', 'capture' or 'sprint'. */
  pulse(kind) {
    if (kind === 'sprint') {
      this.zoom = max(this.zoom, 0.7);
      return;
    }
    this.kick = kind === 'six' ? 1 : 0.8;
    this.zoom = max(this.zoom, kind === 'six' ? 0.5 : 1);
    this.kickSide = random() < 0.5 ? -1 : 1;
  }

  /** Make or rebuild the scenery when the theme, rotation, players or quality change. */
  ensure(r) {
    const key = `${r.theme.id}:${r.theme.rev || 0}:${r.rot}:${r.active.join('')}:${this.quality}`;
    if (key === this.key) return;
    this.key = key;
    if (this.board) {
      this.scene.remove(this.board.group);
      this.board.dispose();
    }
    for (const v of this.views.values()) v.dispose();
    this.views.clear();
    if (this.stale) {
      this.scene.environment = makeEnvironment(this.gl);
      if (this.tex) this.tex.dispose();
      this.tex = null;
      this.stale = false;
    }
    if (!this.tex || this.tex.scale !== this.texScale) {
      if (this.tex) this.tex.dispose();
      this.tex = new TexGen(this.gl, this.texScale);
    }
    // animals made as .glb files, when there are any (only the ones this game uses are fetched)
    if (this.quality === 'ultra') {
      const want = {};
      for (let i = 0; i < r.active.length; i++) {
        const team = r.active[i] && r.theme.teams[i];
        for (const m of (team && team.members) || []) if (m && m.animal && ANIMALS[m.animal]) want[m.animal] = ANIMALS[m.animal];
      }
      this.models.load(want).then((added) => {
        if (added) this.key = ''; // rebuild once they have arrived
      });
    }
    configureAnimals({ tex: this.tex, detail: this.quality === 'ultra' ? 1 : 0, models: this.quality === 'ultra' ? this.models : null });
    this.board = new Diorama(this, r.theme, r.rot, r.active);
    this.scene.add(this.board.group);
    this.die.look(r.theme.dice);
    this.soft.clear(); this.glow.clear(); this.leaves.clear(); this.feathers.clear(); this.blades.clear(); this.rings.clear(); this.streaks.clear();
  }

  /**
   * Size the picture. It is centred on the board and reaches past it along
   * whichever axis the screen has room, so more of the table shows.
   */
  resize(board, dpr, screenW, screenH) {
    const S = board.size * 1.14;
    const cx = board.x + board.size / 2;
    const cy = board.y + board.size / 2;
    const hw = Math.round(min(S * 0.7, cx, screenW - cx));
    const hh = Math.round(min(S * 0.7, cy, screenH - cy));
    const pw = max(64, Math.round(hw * 2 * dpr));
    const ph = max(64, Math.round(hh * 2 * dpr));
    this.vp = { x: cx - hw, y: cy - hh, w: hw * 2, h: hh * 2, S };
    if (this.canvas.width !== pw || this.canvas.height !== ph) {
      this.gl.setSize(pw, ph, false);
      this.setScale(this.scale, true);
    }
    this.camera.aspect = pw / ph;
    this.camera.updateProjectionMatrix();
    // fade out over the strip of table between the board and the edge of the picture
    const fx = clamp(((this.vp.w - S * 0.9) / 2 / this.vp.w) * 0.8, 0.012, 0.12);
    const fy = clamp(((this.vp.h - S * 0.8) / 2 / this.vp.h) * 0.8, 0.012, 0.14);
    this.post.setFade(fx, fx, fy, fy);
    this.fit();
  }

  /** Draw the scene at `s` times the canvas size (the last pass scales it back up). */
  setScale(s, force) {
    s = clamp(Math.round(s * 10) / 10, 0.6, 1);
    if (s === this.scale && !force) return;
    this.scale = s;
    const h = this.canvas.height * s;
    this.post.setSize(this.canvas.width * s, h);
    const u = h / (2 * Math.tan((FOV * PI) / 360));
    this.soft.uniforms.uScale.value = u;
    this.glow.uniforms.uScale.value = u;
  }

  aim(pitch, dist, focus, roll = 0) {
    const cam = this.camera;
    cam.position.set(focus.x, focus.y + sin(pitch) * dist, focus.z + cos(pitch) * dist);
    cam.up.copy(UP);
    cam.lookAt(focus);
    if (roll) cam.rotateZ(roll);
    cam.updateMatrixWorld(true);
  }

  /** The distance at which the board spans about 86% of its slot, for the current pitch. */
  fit() {
    const { w, h, S } = this.vp;
    let lo = 8;
    let hi = 80;
    const corners = [[-8.4, 0, -8.4], [8.4, 0, -8.4], [-8.4, 0, 8.4], [8.4, 0, 8.4], [-8.4, 0.3, -8.4], [8.4, 0.3, -8.4]];
    for (let i = 0; i < 22; i++) {
      const mid = (lo + hi) / 2;
      this.aim(this.pitch, mid, CENTER);
      let m = 0;
      for (const c of corners) {
        this.v.set(c[0], c[1], c[2]).project(this.camera);
        m = max(m, (abs(this.v.x) * w) / S, ((abs(this.v.y) * h) / S) * 1.05);
      }
      if (m > 0.86) lo = mid;
      else hi = mid;
    }
    this.dist = hi;
    this.fitPitch = this.pitch;
    this.px = this.vp.h / (2 * Math.tan((FOV * PI) / 360) * this.dist);
    this.aim(this.pitch, this.dist, this.focus);
  }

  /** Board position (grid units, height in cells) to a point on the 2D canvas, in css pixels. */
  project(gx, gy, h = 0) {
    this.v.set(gx - HALF, h, gy - HALF).project(this.camera);
    return [this.vp.x + (this.v.x * 0.5 + 0.5) * this.vp.w, this.vp.y + (1 - (this.v.y * 0.5 + 0.5)) * this.vp.h];
  }

  /** Throw the die for `seat`. Resolves when it has landed; `onHit(i)` fires at each bounce. */
  rollDie(value, ms, corner, onHit) {
    const [ox, oy] = YARD_ORIGIN[corner] || [6, 6];
    return this.die.roll(value, ms, (ox + 3 - HALF) * 0.75, (oy + 3 - HALF) * 0.75, onHit);
  }

  // ------------------------------------------------------------ frame ---

  update(r, dt) {
    this.time += dt;
    const t = this.time;
    // camera: glide between the two views, lean toward the player whose turn it is, and settle after an accent
    const top = this.mode === 'top';
    this.pitch += ((top ? PITCH_TOP : PITCH_ISO) - this.pitch) * (1 - Math.exp(-dt * 4.5));
    if (abs(this.pitch - this.fitPitch) > 0.0015) this.fit();
    const seat = r.activeSeat;
    const lean = top ? 0.02 : 0.08;
    if (seat >= 0 && r.active[seat]) {
      const [gx, gy] = pointOf(r.cornerOf(seat), -1, 0);
      this.focusTarget.set((gx - HALF) * lean, CENTER.y, (gy - HALF) * lean + (top ? 0 : 0.25));
    } else {
      this.focusTarget.set(0, CENTER.y, top ? 0 : 0.25);
    }
    this.focus.lerp(this.focusTarget, min(1, dt * 2.2));
    this.kick *= Math.exp(-dt * 2.4);
    this.zoom *= Math.exp(-dt * 3);
    this.shake *= Math.exp(-dt * 9);
    this.v.copy(this.focus);
    if (this.shake > 0.01) {
      this.v.x += sin(t * 71) * 0.05 * this.shake;
      this.v.z += cos(t * 83) * 0.05 * this.shake;
    }
    const f = this.v.clone();
    this.aim(this.pitch - this.kick * (top ? 0.03 : 0.085), this.dist * (1 - this.zoom * 0.045), f, this.kick * 0.012 * this.kickSide);
    const activeCorner = seat >= 0 ? r.cornerOf(seat) : -1;
    this.board.update(t, dt, activeCorner);
    for (const tk of r.tokens) {
      const id = tk.seat * 4 + tk.k;
      let v = this.views.get(id);
      if (!v) {
        const team = r.theme.teams[tk.seat];
        v = new TokenView(this, tk, team.members && team.members[tk.k], team);
        this.views.set(id, v);
      }
      v.tk = tk;
      v.update(dt, t, r.isDanceSpot(tk));
    }
    this.die.update(dt);
    this.soft.update(dt);
    this.glow.update(dt);
    this.leaves.update(dt, t);
    this.feathers.update(dt, t);
    this.blades.update(dt, t);
    this.rings.update(dt);
    this.streaks.update(dt);
    this.markDestinations(r, t);
  }

  markDestinations(r, t) {
    if (!this.dest) {
      this.dest = [0, 1, 2, 3].map(() => {
        const g = new Group();
        const disc = new Mesh(new CircleGeometry(0.34, 28), new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.5, depthWrite: false, blending: AdditiveBlending }));
        disc.rotation.x = -PI / 2;
        const ring = new Mesh(new RingGeometry(0.34, 0.42, 28), new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9, depthWrite: false }));
        ring.rotation.x = -PI / 2;
        g.add(disc, ring);
        g.renderOrder = 9;
        g.visible = false;
        this.scene.add(g);
        return g;
      });
    }
    const mv = r.movable;
    this.dest.forEach((g, i) => {
      if (!mv || !mv.dests[i]) {
        g.visible = false;
        return;
      }
      const [gx, gy] = mv.dests[i];
      g.visible = true;
      g.position.set(gx - HALF, TOP + 0.05, gy - HALF);
      const k = 0.5 + 0.5 * sin(t * 6);
      g.scale.setScalar(1 + k * 0.3);
      g.children[0].material.color.set(r.theme.teams[mv.seat].color).lerp(new Color('#ffffff'), 0.25);
    });
  }

  render(ctx) {
    if (!this.ok) return false;
    // keep an eye on the frame time and trade resolution for smoothness
    const now = performance.now();
    if (this.last) {
      const ms = now - this.last;
      if (ms < 500) {
        this.acc += ms;
        this.n++;
      }
    }
    this.last = now;
    if (this.n >= 45) {
      const avg = this.acc / this.n;
      this.acc = 0;
      this.n = 0;
      this.fps = 1000 / avg;
      if (!this.lockScale) {
        if (avg > 21.5 && this.scale > 0.6) {
          // an increase that did not hold is not tried again
          if (this.calm < 3 && this.raised) this.ceil = this.scale - 0.1;
          this.setScale(this.scale - 0.1);
          this.calm = 0;
          this.raised = false;
        } else if (avg < 18) {
          this.calm++;
          if (this.calm >= 14 && this.scale < this.ceil) {
            this.setScale(this.scale + 0.1);
            this.calm = 0;
            this.raised = true;
          }
        } else {
          this.calm = 0;
        }
      }
    }
    this.post.render();
    ctx.drawImage(this.canvas, this.vp.x, this.vp.y, this.vp.w, this.vp.h);
    return true;
  }

  // ------------------------------------------------------ particle FX ---

  /** Board point and token's biome for a gait mark. */
  viewOf(tk) {
    return this.views.get(tk.seat * 4 + tk.k);
  }

  /** The marks a gait leaves behind: once per cell (see Renderer.moveFx). */
  moveFx(tk, tier) {
    const v = this.viewOf(tk);
    if (!v) return;
    const k = this.density;
    const G = tk.gait;
    const x = tk.x - HALF;
    const z = tk.y - HALF;
    const bx = -G.tdx;
    const bz = -G.tdy;
    const sp = tier.speed;
    const fast = tier.mode !== 'walk' || sp > 0.55;
    const n = (c) => max(1, Math.round(c * k));
    const biome = v.biome;
    const lift = tk.lift + (v.rig.hover || 0);
    if (biome === 'aquatic') {
      this.rings.spawn(x, TOP + 0.03, z, { color: '#d6f6ff', r0: 0.25, r1: 1.0 + sp * 0.8, life: 0.7, a: 0.8 });
      for (let i = 0; i < n(3 + sp * 8); i++) {
        this.soft.spawn({ x: x + rr(-0.3, 0.3), y: TOP + 0.1, z: z + rr(-0.3, 0.3), vx: bx * rr(0.5, 2) + rr(-0.6, 0.6), vy: rr(1.4, 2.8 + sp * 2), vz: bz * rr(0.5, 2) + rr(-0.6, 0.6), g: 9, life: rr(0.5, 0.9), s0: 0.1, s1: 0.06, c0: '#ffffff', c1: '#7fd6ff', a: 0.9 });
      }
      if (sp > 0.8) for (let i = 0; i < n(3); i++) this.streaks.spawn(x + bx * 0.5 + rr(-0.3, 0.3), TOP + 0.2 + rr(0, 0.4), z + bz * 0.5, bx, bz, { color: '#bfefff', len: 1.4, w: 0.05, life: 0.3, a: 0.6 });
    } else if (biome === 'savanna') {
      for (let i = 0; i < n(2 + sp * 4); i++) {
        this.soft.spawn({ x: x + bx * 0.3 + rr(-0.2, 0.2), y: TOP + 0.05, z: z + bz * 0.3 + rr(-0.2, 0.2), vx: bx * rr(0.2, 1) + rr(-0.3, 0.3), vy: rr(0.4, 1), vz: bz * rr(0.2, 1) + rr(-0.3, 0.3), g: -0.4, drag: 1.5, life: rr(0.45, 0.8), s0: 0.2, s1: 0.5, c0: '#d9b86a', c1: '#c9a050', a: 0.55 });
      }
      for (let i = 0; i < n(1 + sp * 4); i++) this.blades.spawn({ x: x + bx * 0.3 + rr(-0.25, 0.25), y: TOP + 0.1, z: z + bz * 0.3 + rr(-0.25, 0.25), vx: bx * rr(0.5, 1.6), vy: rr(1.2, 2.6), vz: bz * rr(0.5, 1.6), g: 5, life: rr(0.7, 1.1), size: 0.16, color: '#e8c441' });
    } else if (biome === 'sky') {
      for (let i = 0; i < n(2 + sp * 3); i++) {
        const o = rr(-0.35, 0.35);
        this.streaks.spawn(x + bx * 0.45 - bz * o, TOP + lift * 1 + rr(0.0, 0.2), z + bz * 0.45 + bx * o, bx, bz, { color: i % 2 ? '#ffd6dc' : '#ffffff', len: 1.1 + sp * 1.4, w: 0.05, life: 0.4, a: 0.7, vx: bx * 0.8, vz: bz * 0.8 });
      }
      for (let i = 0; i < n(1 + sp * 3); i++) this.feathers.spawn({ x: x + rr(-0.2, 0.2), y: TOP + lift + 0.2, z: z + rr(-0.2, 0.2), vx: bx * rr(0.2, 1) + rr(-0.5, 0.5), vy: rr(0.3, 1.2), vz: bz * rr(0.2, 1) + rr(-0.5, 0.5), g: 0.9, drag: 1.2, flutter: 2.5, life: rr(1.0, 1.6), size: 0.2, color: i % 2 ? '#e5322d' : '#ff6b5e' });
    } else {
      for (let i = 0; i < n(1 + sp * 3); i++) this.leaves.spawn({ x: x + rr(-0.25, 0.25), y: TOP + 0.15, z: z + rr(-0.25, 0.25), vx: bx * rr(0.2, 1.2) + rr(-0.6, 0.6), vy: rr(1, 2.2), vz: bz * rr(0.2, 1.2) + rr(-0.6, 0.6), g: 3, drag: 0.9, flutter: 3, life: rr(0.9, 1.5), size: 0.17, color: i % 2 ? '#56c25a' : '#9be85a' });
      for (let i = 0; i < n(3 + sp * 4); i++) this.glow.spawn({ x: x + rr(-0.4, 0.4), y: TOP + lift + rr(0.1, 0.6), z: z + rr(-0.4, 0.4), vx: rr(-0.2, 0.2), vy: rr(0.2, 0.7), vz: rr(-0.2, 0.2), g: -0.1, life: rr(0.7, 1.3), s0: 0.12, s1: 0.04, c0: '#fff7a8', c1: '#ffffff', a: 0.9 });
    }
    if (fast && tier.mode === 'run' && biome !== 'aquatic') {
      for (let i = 0; i < 2; i++) this.streaks.spawn(x + bx * 0.6 + rr(-0.25, 0.25), TOP + 0.15 + rr(0, 0.3), z + bz * 0.6, bx, bz, { color: '#ffffff', len: 1.2, w: 0.04, life: 0.28, a: 0.5 });
    }
  }

  /** What a landing looks like in each biome. */
  landFx(tk, mode) {
    const v = this.viewOf(tk);
    if (!v) return;
    const x = tk.x - HALF;
    const z = tk.y - HALF;
    const n = (c) => max(1, Math.round(c * this.density));
    const big = mode !== 'walk' ? 1.25 : 1;
    switch (v.biome) {
      case 'aquatic':
        this.rings.spawn(x, TOP + 0.03, z, { color: '#e8fbff', r0: 0.2, r1: 1.6 * big, life: 0.75, a: 0.9 });
        this.rings.spawn(x, TOP + 0.03, z, { color: '#7fd6ff', r0: 0.1, r1: 1.0 * big, life: 0.55, a: 0.8 });
        for (let i = 0; i < n(14); i++) { const a = rr(0, TAU); this.soft.spawn({ x, y: TOP + 0.1, z, vx: cos(a) * rr(0.5, 1.8), vy: rr(2, 4.2), vz: sin(a) * rr(0.5, 1.8), g: 10, life: rr(0.6, 1), s0: 0.13, s1: 0.07, c0: '#ffffff', c1: '#8fdcff', a: 0.95 }); }
        break;
      case 'savanna':
        this.rings.spawn(x, TOP + 0.03, z, { color: '#e2c98a', r0: 0.2, r1: 1.3 * big, life: 0.55, a: 0.6 });
        for (let i = 0; i < n(10); i++) { const a = rr(0, TAU); this.soft.spawn({ x, y: TOP + 0.05, z, vx: cos(a) * rr(0.5, 1.6), vy: rr(0.3, 1), vz: sin(a) * rr(0.5, 1.6), g: -0.3, drag: 2, life: rr(0.5, 0.9), s0: 0.25, s1: 0.6, c0: '#d9b86a', c1: '#bfa060', a: 0.5 }); }
        for (let i = 0; i < n(4); i++) this.blades.spawn({ x: x + rr(-0.3, 0.3), y: TOP + 0.1, z: z + rr(-0.3, 0.3), vx: rr(-1, 1), vy: rr(1.5, 3), vz: rr(-1, 1), g: 5, life: 0.9, size: 0.16, color: '#e8c441' });
        break;
      case 'sky':
        this.rings.spawn(x, TOP + 0.4, z, { color: '#ffffff', r0: 0.3, r1: 1.7 * big, life: 0.6, a: 0.7, add: true });
        for (let i = 0; i < n(7); i++) { const a = rr(0, TAU); this.feathers.spawn({ x, y: TOP + 0.3, z, vx: cos(a) * rr(0.8, 2), vy: rr(0.5, 1.5), vz: sin(a) * rr(0.8, 2), g: 1, flutter: 2, life: rr(1, 1.6), size: 0.2, color: i % 2 ? '#e5322d' : '#ff6b5e' }); }
        break;
      default:
        this.rings.spawn(x, TOP + 0.04, z, { color: '#9be85a', r0: 0.2, r1: 1.4 * big, life: 0.55, a: 0.85 });
        this.rings.spawn(x, TOP + 0.04, z, { color: '#ffffff', r0: 0.1, r1: 0.8 * big, life: 0.4, a: 0.7 });
        for (let i = 0; i < n(8); i++) { const a = rr(0, TAU); this.leaves.spawn({ x, y: TOP + 0.15, z, vx: cos(a) * rr(0.5, 1.6), vy: rr(1.5, 3), vz: sin(a) * rr(0.5, 1.6), g: 4, flutter: 2, life: rr(0.8, 1.3), size: 0.16, color: i % 2 ? '#56c25a' : '#9be85a' }); }
        for (let i = 0; i < n(6); i++) this.glow.spawn({ x: x + rr(-0.3, 0.3), y: TOP + rr(0.1, 0.5), z: z + rr(-0.3, 0.3), vy: rr(0.3, 1), g: -0.1, life: rr(0.6, 1.1), s0: 0.14, s1: 0.04, c0: '#fff7a8', a: 0.9 });
    }
  }

  /** The capture effect of an animal's power, where the capture happened. */
  captureFx(power, gx, gy, towardX = 0, towardZ = -1) {
    const x = gx - HALF;
    const z = gy - HALF;
    const n = (c) => max(1, Math.round(c * this.density));
    switch (power) {
      case 'splash':
        this.rings.spawn(x, TOP + 0.04, z, { color: '#ffffff', r0: 0.2, r1: 3.4, life: 0.8, a: 0.95 });
        this.rings.spawn(x, TOP + 0.04, z, { color: '#4fc3f7', r0: 0.1, r1: 2.4, life: 0.65, a: 0.9 });
        this.rings.spawn(x, TOP + 0.04, z, { color: '#bfefff', r0: 0.3, r1: 4.2, life: 1.0, a: 0.6 });
        for (let i = 0; i < n(34); i++) { const a = rr(0, TAU); const sp = rr(0.8, 3.2); this.soft.spawn({ x, y: TOP + 0.2, z, vx: cos(a) * sp, vy: rr(3, 6.5), vz: sin(a) * sp, g: 12, life: rr(0.7, 1.3), s0: 0.17, s1: 0.08, c0: '#ffffff', c1: '#6fd0ff', a: 1 }); }
        break;
      case 'claw':
        for (let i = 0; i < 3; i++) {
          const off = (i - 1) * 0.36;
          this.streaks.spawn(x + off * 0.5, TOP + 0.8 + off * 0.3, z + off * 0.6, 1, 0.45, { color: i === 1 ? '#fff6c9' : '#ffd36b', len: 2.4, w: 0.12, life: 0.5, a: 1, face: 'cam', roll: 0.9, grow: 0.3 });
        }
        for (let i = 0; i < n(16); i++) { const a = rr(0, TAU); this.soft.spawn({ x, y: TOP + 0.1, z, vx: cos(a) * rr(1, 3), vy: rr(0.5, 2), vz: sin(a) * rr(1, 3), g: 3, drag: 1.5, life: rr(0.5, 1), s0: 0.3, s1: 0.7, c0: '#d9b86a', c1: '#b89850', a: 0.6 }); }
        for (let i = 0; i < n(8); i++) this.blades.spawn({ x, y: TOP + 0.2, z, vx: rr(-2, 2), vy: rr(2, 4), vz: rr(-2, 2), g: 6, life: 1, size: 0.18, color: '#e8c441' });
        for (let i = 0; i < n(10); i++) this.glow.spawn({ x, y: TOP + 0.8, z, vx: rr(-2, 2), vy: rr(-0.5, 2), vz: rr(-2, 2), g: 2, life: rr(0.3, 0.6), s0: 0.14, s1: 0.03, c0: '#ffffff', c1: '#ffd36b', a: 1 });
        break;
      case 'gust':
        this.rings.spawn(x, TOP + 0.5, z, { color: '#ffffff', r0: 0.3, r1: 3.2, life: 0.7, a: 0.9, add: true });
        this.rings.spawn(x, TOP + 0.3, z, { color: '#ffd6dc', r0: 0.2, r1: 2.2, life: 0.55, a: 0.9, add: true });
        for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; this.streaks.spawn(x + cos(a) * 0.5, TOP + 0.5, z + sin(a) * 0.5, cos(a), sin(a), { color: '#ffffff', len: 1.6, w: 0.07, life: 0.5, a: 0.8, vx: cos(a) * 3, vz: sin(a) * 3 }); }
        for (let i = 0; i < n(26); i++) { const a = rr(0, TAU); const sp = rr(1, 3.5); this.feathers.spawn({ x, y: TOP + 0.5, z, vx: cos(a) * sp, vy: rr(0.8, 3), vz: sin(a) * sp, g: 1.2, flutter: 3, life: rr(1.2, 2), size: 0.24, color: i % 3 === 0 ? '#ff6b5e' : i % 3 === 1 ? '#e5322d' : '#ffffff' }); }
        break;
      default: // leaf
        this.rings.spawn(x, TOP + 0.04, z, { color: '#9be85a', r0: 0.2, r1: 2.6, life: 0.7, a: 0.9 });
        for (let i = 0; i < n(30); i++) { const a = rr(0, TAU); const sp = rr(0.8, 3.2); this.leaves.spawn({ x, y: TOP + 0.3, z, vx: cos(a) * sp, vy: rr(2.5, 5), vz: sin(a) * sp, g: 6, flutter: 3, life: rr(1, 1.8), size: 0.2, color: i % 3 === 0 ? '#9be85a' : i % 3 === 1 ? '#56c25a' : '#2f9a45' }); }
        for (let i = 0; i < n(16); i++) this.glow.spawn({ x: x + rr(-0.5, 0.5), y: TOP + rr(0.2, 1), z: z + rr(-0.5, 0.5), vy: rr(0.5, 1.6), g: -0.2, life: rr(0.8, 1.4), s0: 0.16, s1: 0.04, c0: '#fff7a8', c1: '#ffffff', a: 1 });
    }
    void towardX; void towardZ;
  }

  /** A shock wave of light: a die that lands on 6, or a token reaching home. */
  celebrate(gx, gy, color = '#ffd36b') {
    const x = gx - HALF;
    const z = gy - HALF;
    this.rings.spawn(x, TOP + 0.05, z, { color, r0: 0.3, r1: 3.4, life: 0.9, a: 0.9, add: true });
    this.rings.spawn(x, TOP + 0.05, z, { color: '#ffffff', r0: 0.2, r1: 2.2, life: 0.6, a: 0.8, add: true });
    for (let i = 0; i < max(6, Math.round(24 * this.density)); i++) {
      const a = rr(0, TAU);
      this.glow.spawn({ x, y: TOP + 0.2, z, vx: cos(a) * rr(0.6, 2.4), vy: rr(2, 4.5), vz: sin(a) * rr(0.6, 2.4), g: 5, life: rr(0.8, 1.4), s0: 0.18, s1: 0.05, c0: '#ffffff', c1: color, a: 1 });
    }
  }

  /** A head-and-shoulders picture of an animal, for the portraits. Returns a canvas. */
  shoot(animalId, size = 256, yaw = 0.5) {
    if (!this.tex) this.tex = new TexGen(this.gl, this.texScale);
    configureAnimals({ tex: this.tex, detail: 1 });
    const rig = buildAnimal(animalId);
    const scene = new Scene();
    scene.add(new HemisphereLight(0xffffff, 0x6a7a8a, 0.7));
    const key = new DirectionalLight(0xfff2dd, 2.6);
    key.position.set(-2, 3, 4);
    const fill = new DirectionalLight(0x9fd0ff, 0.7);
    fill.position.set(3, 1, 2);
    const rim = new DirectionalLight(0xdcecff, 1.4);
    rim.position.set(2, 3, -4);
    scene.add(key, fill, rim);
    scene.environment = this.scene.environment;
    scene.environmentIntensity = 0.45;
    rig.root.rotation.y = yaw;
    rig.update({ t: 0.4, amt: 0, speed: 0, mode: 'walk', ph: 0, lift: 0, turn: 0, dance: 0, danceT: 0, dm: 0, mood: 'idle' }, 0.016);
    scene.add(rig.root);
    const cam = new PerspectiveCamera(24, 1, 0.1, 30);
    const frame = rig.spec.shot || { y: 0.4, d: 2.7, h: 0.4 };
    cam.position.set(0.6, frame.y + 0.55, frame.d);
    cam.lookAt(0, frame.h, 0);
    const prev = [this.canvas.width, this.canvas.height];
    this.gl.setRenderTarget(null);
    this.gl.setSize(size, size, false);
    this.gl.render(scene, cam);
    const out = document.createElement('canvas');
    out.width = out.height = size;
    out.getContext('2d').drawImage(this.canvas, 0, 0);
    this.gl.setSize(prev[0], prev[1], false);
    if (rig.dispose) rig.dispose();
    return out;
  }
}
