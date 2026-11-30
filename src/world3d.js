// The Three.js world: a tilted 3D board with PBR materials, a sun with real
// cast shadows, glowing safe tiles, biome yards, articulated animals and
// particle effects.
//
// It renders into its own canvas and the 2D renderer draws that canvas into the
// frame, so speech bubbles, banners and the menus keep working on top. All of
// the game state stays in the 2D renderer's tokens; the world only reads it.
// That keeps Bluetooth play simple: what crosses the link is dice values and
// positions, and every phone draws its own 3D scene.

import {
  WebGLRenderer, Scene, PerspectiveCamera, DirectionalLight, HemisphereLight, Group, Mesh, InstancedMesh, Object3D,
  Shape, ExtrudeGeometry, PlaneGeometry, CircleGeometry, RingGeometry, OctahedronGeometry, CylinderGeometry, SphereGeometry, ConeGeometry,
  MeshStandardMaterial, MeshBasicMaterial, ShaderMaterial, Color, Vector3, BufferGeometry, BufferAttribute, Points,
  CanvasTexture, SRGBColorSpace, ACESFilmicToneMapping, PCFSoftShadowMap, AdditiveBlending, DoubleSide, PMREMGenerator, RepeatWrapping,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { TRACK, HOME_COLUMN, START, STAR_CELLS, YARD_ORIGIN, pointOf } from './board.js';
import { buildAnimal, ANIMALS } from './animals.js';
import { tickGait, danceMove } from './gait.js';

const TAU = Math.PI * 2;
const { sin, cos, abs, max, min, PI, atan2, random } = Math;
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const rr = (a, b) => a + random() * (b - a);
const HALF = 7.5;
const TOP = 0.12; // height of the tiles; everything stands on this
const BODY = 1.3; // animals are drawn a little over life size so they read on a phone
const FOV = 28;
const PITCH = 56 * (PI / 180);

/** Biome of a team: what its first animal says. */
export function biomeOf(team) {
  const m = team && team.members && team.members[0];
  const a = m && ANIMALS[m.animal];
  return a ? a.biome : 'savanna';
}

// ------------------------------------------------------------ helpers ---

function roundRect(w, h, r) {
  const s = new Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

/** A rounded slab lying flat: top at y = depth, bottom at 0. */
function slab(w, h, r, depth, bevel = 0.03) {
  const g = new ExtrudeGeometry(roundRect(w, h, r), {
    depth: depth - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 6,
  });
  g.rotateX(-PI / 2);
  g.translate(0, bevel, 0);
  return g;
}

function ringSlab(wo, wi, r, depth) {
  const s = roundRect(wo, wo, r);
  s.holes.push(roundRect(wi, wi, Math.max(0.05, r - (wo - wi) / 2)));
  const g = new ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 2, curveSegments: 6 });
  g.rotateX(-PI / 2);
  return g;
}

function starShape(R, r, n = 5) {
  const s = new Shape();
  for (let i = 0; i < n * 2; i++) {
    const rad = i % 2 ? r : R;
    const a = (i * PI) / n - PI / 2;
    if (i === 0) s.moveTo(cos(a) * rad, sin(a) * rad);
    else s.lineTo(cos(a) * rad, sin(a) * rad);
  }
  s.closePath();
  return s;
}

function canvasTex(w, h, draw, repeat = 0) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  if (repeat) {
    t.wrapS = t.wrapT = RepeatWrapping;
    t.repeat.set(repeat, repeat);
  }
  t.anisotropy = 4;
  return t;
}

let glowTex = null;
function glowTexture() {
  if (!glowTex) {
    glowTex = canvasTex(128, 128, (g, w, h) => {
      const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      gr.addColorStop(0, 'rgba(255,255,255,1)');
      gr.addColorStop(0.35, 'rgba(255,255,255,0.45)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
    });
  }
  return glowTex;
}

let blobTex = null;
function blobTexture() {
  if (!blobTex) {
    blobTex = canvasTex(64, 64, (g, w, h) => {
      const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      gr.addColorStop(0, 'rgba(0,0,0,0.55)');
      gr.addColorStop(0.6, 'rgba(0,0,0,0.25)');
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
    });
  }
  return blobTex;
}

const tint = (hex, amt) => new Color(hex).lerp(new Color(amt > 0 ? '#ffffff' : '#000000'), abs(amt));
const gray = (hex, k = 0.75) => {
  const c = new Color(hex);
  const l = c.r * 0.3 + c.g * 0.59 + c.b * 0.11;
  return c.lerp(new Color(l, l, l), k);
};

// ----------------------------------------------------------- particles ---

const POINT_VS = `
attribute float size; attribute vec4 color; varying vec4 vColor; uniform float uScale;
void main(){ vColor = color; vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = max(0.0, size * uScale / -mv.z); gl_Position = projectionMatrix * mv; }`;
const POINT_FS = `
varying vec4 vColor;
void main(){ float r = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.12, r);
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

// ------------------------------------------------------------ the world ---

const WATER_VS = `
varying vec2 vUv; varying float vH; uniform float uTime;
void main(){ vUv = uv; vec3 p = position; float h = sin(p.x*2.3+uTime*1.7)*0.5 + sin(p.y*2.9-uTime*1.4)*0.5;
  p.z += h*0.012; vH = h; gl_Position = projectionMatrix*modelViewMatrix*vec4(p,1.0); }`;
const WATER_FS = `
varying vec2 vUv; varying float vH; uniform float uTime; uniform vec3 uDeep; uniform vec3 uShallow;
void main(){
  vec2 q = vUv*9.0;
  float c = sin(q.x + uTime*1.1 + sin(q.y*1.3 + uTime)) * sin(q.y*1.1 - uTime*0.9 + sin(q.x*1.7));
  c = pow(abs(c), 3.0);
  float edge = min(min(vUv.x, 1.0-vUv.x), min(vUv.y, 1.0-vUv.y));
  float foam = smoothstep(0.07, 0.0, edge + 0.012*sin(vUv.x*60.0+uTime*2.0));
  vec3 col = mix(uDeep, uShallow, 0.3 + 0.3*vH + 0.3*smoothstep(0.0, 0.25, edge));
  col += vec3(0.55, 0.85, 0.95) * c * 0.3;
  col = mix(col, vec3(1.0), foam*0.5);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

/** The mix of tiles, yards and decoration that makes up one board. */
class Board {
  constructor(world, theme, rot, active) {
    this.world = world;
    this.group = new Group();
    this.uniforms = { uTime: { value: 0 } };
    this.sway = { uTime: this.uniforms.uTime };
    this.stars = [];
    this.pulses = [];
    this.yardGlow = [];
    this.gem = null;
    this.waters = [];
    this.build(theme, rot, active);
  }

  build(theme, rot, active) {
    const G = this.group;
    const B = theme.board;
    const seatOf = (corner) => (corner - rot + 4) % 4;
    const teamOf = (corner) => theme.teams[seatOf(corner)];
    const live = (corner) => !!active[seatOf(corner)];
    const colorOf = (corner) => (live(corner) ? new Color(teamOf(corner).color) : gray(teamOf(corner).color, 0.82).lerp(new Color('#cfd5da'), 0.3));

    // soft shadow on the table under the board
    const sh = new Mesh(new PlaneGeometry(21, 21), new MeshBasicMaterial({ map: blobTexture(), transparent: true, opacity: 0.8, depthWrite: false }));
    sh.rotation.x = -PI / 2;
    sh.position.y = -0.62;
    G.add(sh);

    // base slab and raised frame
    const base = new Mesh(slab(16.2, 16.2, 0.8, 0.5, 0.06), new MeshStandardMaterial({ color: B.frame[1], roughness: 0.55, metalness: 0.15 }));
    base.position.y = -0.5;
    base.receiveShadow = true;
    base.castShadow = true;
    G.add(base);
    const floor = new Mesh(slab(15.7, 15.7, 0.55, 0.14, 0.02), new MeshStandardMaterial({ color: tint(B.base, 0), roughness: 0.9 }));
    floor.position.y = -0.14 + 0.0;
    floor.receiveShadow = true;
    G.add(floor);
    const rim = new Mesh(ringSlab(16.2, 15.5, 0.8, 0.34), new MeshStandardMaterial({ color: B.frame[0], roughness: 0.4, metalness: 0.35 }));
    rim.position.y = -0.04;
    rim.castShadow = true;
    rim.receiveShadow = true;
    G.add(rim);
    const gold = new Mesh(ringSlab(15.5, 15.3, 0.7, 0.05), new MeshStandardMaterial({ color: B.rim, roughness: 0.25, metalness: 0.7, emissive: B.rim, emissiveIntensity: 0.12 }));
    gold.position.y = 0.06;
    G.add(gold);

    // the cross: every cell of the track and home columns as its own tile
    const tileGeo = slab(0.9, 0.9, 0.16, TOP, 0.03);
    const cells = [];
    const starSet = new Set(STAR_CELLS);
    const tintOf = (corner) => colorOf(corner);
    const startCell = new Map(START.map((idx, corner) => [idx, corner]));
    TRACK.forEach(([cx, cy], idx) => {
      let c = new Color(B.tile[idx % 2 ? 1 : 0]);
      if (startCell.has(idx)) c = tintOf(startCell.get(idx)).clone().lerp(new Color('#ffffff'), 0.25);
      else if (starSet.has(idx)) c = new Color(B.tile[0]).lerp(new Color(B.star), 0.2);
      cells.push({ cx, cy, c });
    });
    HOME_COLUMN.forEach((col, corner) => col.forEach(([cx, cy], i) => cells.push({ cx, cy, c: tintOf(corner).clone().lerp(new Color('#ffffff'), 0.08 + i * 0.07) })));
    const tiles = new InstancedMesh(tileGeo, new MeshStandardMaterial({ roughness: 0.62, metalness: 0.04 }), cells.length);
    const d = new Object3D();
    cells.forEach((c, i) => {
      d.position.set(c.cx + 0.5 - HALF, 0, c.cy + 0.5 - HALF);
      d.updateMatrix();
      tiles.setMatrixAt(i, d.matrix);
      tiles.setColorAt(i, c.c);
    });
    tiles.castShadow = true;
    tiles.receiveShadow = true;
    G.add(tiles);

    // safe-house stars: a gold star on a glowing pad
    const starGeo = new ExtrudeGeometry(starShape(0.32, 0.14), { depth: 0.05, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.015, bevelSegments: 1 });
    starGeo.rotateX(-PI / 2);
    for (const idx of STAR_CELLS) {
      const [cx, cy] = TRACK[idx];
      const x = cx + 0.5 - HALF;
      const z = cy + 0.5 - HALF;
      const star = new Mesh(starGeo, new MeshStandardMaterial({ color: B.star, roughness: 0.25, metalness: 0.6, emissive: B.star, emissiveIntensity: 0.55 }));
      star.position.set(x, TOP, z);
      star.castShadow = true;
      G.add(star);
      const glow = new Mesh(new PlaneGeometry(1.9, 1.9), new MeshBasicMaterial({ map: glowTexture(), color: B.star, transparent: true, opacity: 0.55, depthWrite: false, blending: AdditiveBlending }));
      glow.rotation.x = -PI / 2;
      glow.position.set(x, TOP + 0.02, z);
      glow.renderOrder = 5;
      G.add(glow);
      this.stars.push({ star, glow, phase: random() * TAU });
    }

    // centre: four coloured wedges and a gem
    const wedges = [
      [[6, 9], [9, 9]], [[6, 6], [6, 9]], [[6, 6], [9, 6]], [[9, 6], [9, 9]],
    ];
    wedges.forEach(([a, b], corner) => {
      const s = new Shape();
      s.moveTo(0, 0);
      s.lineTo(a[0] - 7.5, -(a[1] - 7.5));
      s.lineTo(b[0] - 7.5, -(b[1] - 7.5));
      s.closePath();
      const g = new ExtrudeGeometry(s, { depth: TOP, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.03, bevelSegments: 1 });
      g.rotateX(-PI / 2);
      g.scale(0.97, 1, 0.97);
      const m = new Mesh(g, new MeshStandardMaterial({ color: colorOf(corner), roughness: 0.5 }));
      m.receiveShadow = true;
      m.castShadow = true;
      G.add(m);
    });
    const gemMat = new MeshStandardMaterial({ color: '#ffffff', emissive: B.rim, emissiveIntensity: 0.6, roughness: 0.12, metalness: 0.2, flatShading: true });
    const gem = new Mesh(new OctahedronGeometry(0.42), gemMat);
    gem.scale.y = 1.5;
    gem.position.set(0, 1.0, 0);
    gem.castShadow = true;
    G.add(gem);
    const gemGlow = new Mesh(new PlaneGeometry(3.2, 3.2), new MeshBasicMaterial({ map: glowTexture(), color: B.rim, transparent: true, opacity: 0.55, depthWrite: false, blending: AdditiveBlending }));
    gemGlow.rotation.x = -PI / 2;
    gemGlow.position.y = TOP + 0.03;
    gemGlow.renderOrder = 5;
    G.add(gemGlow);
    this.gem = gem;
    this.gemGlow = gemGlow;

    // the four yards, each in the style of its team's biome
    for (let corner = 0; corner < 4; corner++) {
      const team = teamOf(corner);
      const [ox, oy] = YARD_ORIGIN[corner];
      const cx = ox + 3 - HALF;
      const cz = oy + 3 - HALF;
      const yard = new Group();
      yard.position.set(cx, 0, cz);
      G.add(yard);
      const col = colorOf(corner);
      const frame = new Mesh(ringSlab(6.02, 5.4, 0.6, 0.3), new MeshStandardMaterial({ color: col, roughness: 0.45, metalness: 0.1 }));
      frame.castShadow = true;
      frame.receiveShadow = true;
      yard.add(frame);
      const glow = new Mesh(ringSlab(6.2, 5.35, 0.7, 0.02), new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false, blending: AdditiveBlending }));
      glow.position.y = 0.33;
      glow.renderOrder = 6;
      yard.add(glow);
      this.yardGlow.push(glow);
      this.biome(yard, biomeOf(team), col, live(corner), B);
      // a pad for each token
      for (let k = 0; k < 4; k++) {
        const [px, py] = pointOf(corner, -1, k);
        if (biomeOf(team) !== 'aquatic') {
          const pad = new Mesh(new CylinderGeometry(0.62, 0.66, 0.04, 32), new MeshStandardMaterial({ color: col.clone().lerp(new Color('#ffffff'), 0.3), roughness: 0.55 }));
          pad.position.set(px - HALF - cx, 0.1, py - HALF - cz);
          pad.receiveShadow = true;
          yard.add(pad);
        }
        const ring = new Mesh(new RingGeometry(0.5, 0.58, 32), new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.55, depthWrite: false }));
        ring.rotation.x = -PI / 2;
        ring.position.set(px - HALF - cx, 0.125, py - HALF - cz);
        yard.add(ring);
      }
    }
  }

  /** The floor and the scenery of one yard. `yard` is centred on the yard. */
  biome(yard, kind, teamColor, live, B) {
    const dim = live ? 1 : 0.45;
    const floorY = 0.1;
    const add = (m) => yard.add(m);
    if (kind === 'aquatic') {
      const geo = new PlaneGeometry(5.3, 5.3, 40, 40);
      geo.rotateX(0);
      const mat = new ShaderMaterial({
        uniforms: { uTime: this.uniforms.uTime, uDeep: { value: new Color(live ? '#0b5fa5' : '#4d6a80') }, uShallow: { value: new Color(live ? '#5fd0ee' : '#9bb4c2') } },
        vertexShader: WATER_VS, fragmentShader: WATER_FS,
      });
      const w = new Mesh(geo, mat);
      w.rotation.x = -PI / 2;
      w.position.y = 0.108;
      add(w);
      this.waters.push(w);
      // stones around the pool
      const rr2 = rand(5);
      for (let i = 0; i < 9; i++) {
        const a = rr2() * TAU;
        const r = 2.35 + rr2() * 0.3;
        const s = new Mesh(new SphereGeometry(1, 10, 8), new MeshStandardMaterial({ color: tint('#8fa3ad', rr2() * 0.3 - 0.1), roughness: 0.85 }));
        s.scale.set(0.2 + rr2() * 0.18, 0.12 + rr2() * 0.1, 0.2 + rr2() * 0.18);
        s.position.set(cos(a) * r, 0.3, sin(a) * r);
        s.castShadow = true;
        add(s);
      }
    } else if (kind === 'savanna') {
      const tex = canvasTex(256, 256, (g, w, h) => {
        g.fillStyle = '#d8b04a';
        g.fillRect(0, 0, w, h);
        const r = rand(9);
        for (let i = 0; i < 900; i++) {
          g.fillStyle = r() < 0.5 ? 'rgba(168,120,40,0.35)' : 'rgba(255,230,140,0.3)';
          g.fillRect(r() * w, r() * h, 2 + r() * 3, 2 + r() * 3);
        }
      }, 1);
      const f = new Mesh(slab(5.4, 5.4, 0.45, floorY, 0.01), new MeshStandardMaterial({ map: tex, color: new Color('#ffffff').multiplyScalar(dim), roughness: 0.95 }));
      f.receiveShadow = true;
      add(f);
      this.grass(yard, live ? '#e8c441' : '#a79b6a', 520, 2.5);
      // a little acacia in the corner furthest from the board's centre
      const sx = yard.position.x < 0 ? -1 : 1;
      const sz = yard.position.z < 0 ? -1 : 1;
      const tr = new Group();
      tr.position.set(sx * 2.2, 0.1, sz * 2.2);
      const trunk = new Mesh(new CylinderGeometry(0.06, 0.09, 0.9, 8), new MeshStandardMaterial({ color: '#6a4426', roughness: 0.9 }));
      trunk.position.y = 0.45;
      trunk.castShadow = true;
      tr.add(trunk);
      const can = new Mesh(new SphereGeometry(1, 14, 8), new MeshStandardMaterial({ color: live ? '#6f9a3c' : '#7b8566', roughness: 0.85 }));
      can.scale.set(0.62, 0.17, 0.62);
      can.position.y = 0.98;
      can.castShadow = true;
      tr.add(can);
      add(tr);
      this.pulses.push({ obj: can, kind: 'sway', phase: random() * TAU });
    } else if (kind === 'sky') {
      const tex = canvasTex(256, 256, (g, w, h) => {
        const gr = g.createLinearGradient(0, 0, 0, h);
        gr.addColorStop(0, '#bfe4ff');
        gr.addColorStop(1, '#ffe3e6');
        g.fillStyle = gr;
        g.fillRect(0, 0, w, h);
        const r = rand(4);
        for (let i = 0; i < 30; i++) {
          g.fillStyle = 'rgba(255,255,255,0.35)';
          g.beginPath();
          g.ellipse(r() * w, r() * h, 18 + r() * 30, 8 + r() * 12, 0, 0, TAU);
          g.fill();
        }
      }, 1);
      const f = new Mesh(slab(5.4, 5.4, 0.45, floorY, 0.01), new MeshStandardMaterial({ map: tex, color: new Color('#ffffff').multiplyScalar(dim), roughness: 0.8 }));
      f.receiveShadow = true;
      add(f);
      // puffy clouds that bob slowly
      const cm = new MeshStandardMaterial({ color: '#ffffff', roughness: 1, emissive: '#ffd6dc', emissiveIntensity: 0.12 });
      const r3 = rand(3);
      for (let c = 0; c < 6; c++) {
        const cg = new Group();
        const a = r3() * TAU;
        const rad = 1.7 + r3() * 0.8;
        cg.position.set(cos(a) * rad, 0.35 + r3() * 0.1, sin(a) * rad);
        for (let j = 0; j < 4; j++) {
          const s = new Mesh(new SphereGeometry(1, 12, 10), cm);
          const sc = 0.2 + r3() * 0.14;
          s.scale.set(sc * 1.3, sc, sc * 1.1);
          s.position.set((j - 1.5) * 0.2, r3() * 0.05, r3() * 0.12 - 0.06);
          s.castShadow = true;
          cg.add(s);
        }
        add(cg);
        this.pulses.push({ obj: cg, kind: 'bob', phase: r3() * TAU, y: cg.position.y });
      }
    } else {
      // foliage: moss, lily pads and flowers
      const tex = canvasTex(256, 256, (g, w, h) => {
        g.fillStyle = '#2f8f45';
        g.fillRect(0, 0, w, h);
        const r = rand(6);
        for (let i = 0; i < 700; i++) {
          g.fillStyle = r() < 0.5 ? 'rgba(20,90,40,0.4)' : 'rgba(150,220,110,0.35)';
          g.fillRect(r() * w, r() * h, 2 + r() * 4, 2 + r() * 4);
        }
      }, 1);
      const f = new Mesh(slab(5.4, 5.4, 0.45, floorY, 0.01), new MeshStandardMaterial({ map: tex, color: new Color('#ffffff').multiplyScalar(dim), roughness: 0.95 }));
      f.receiveShadow = true;
      add(f);
      const r4 = rand(8);
      const padMat = new MeshStandardMaterial({ color: live ? '#47b85a' : '#7a9a80', roughness: 0.6, side: DoubleSide });
      for (let i = 0; i < 9; i++) {
        const a = r4() * TAU;
        const rad = 1.4 + r4() * 1.1;
        const pad = new Mesh(new CircleGeometry(0.3 + r4() * 0.16, 20, 0.35, TAU - 0.7), padMat);
        pad.rotation.x = -PI / 2;
        pad.rotation.z = r4() * TAU;
        pad.position.set(cos(a) * rad, 0.13 + i * 0.001, sin(a) * rad);
        pad.receiveShadow = true;
        add(pad);
      }
      const petal = ['#ff7aa8', '#ffd23f', '#ffffff', '#c78bff'];
      for (let i = 0; i < 12; i++) {
        const a = r4() * TAU;
        const rad = 1.3 + r4() * 1.3;
        const fl = new Group();
        fl.position.set(cos(a) * rad, 0.12, sin(a) * rad);
        const stem = new Mesh(new CylinderGeometry(0.012, 0.012, 0.28, 5), new MeshStandardMaterial({ color: '#2f7a3a' }));
        stem.position.y = 0.14;
        fl.add(stem);
        const head = new Mesh(new SphereGeometry(0.07, 8, 6), new MeshStandardMaterial({ color: petal[i % 4], roughness: 0.5, emissive: petal[i % 4], emissiveIntensity: 0.15 }));
        head.position.y = 0.3;
        head.castShadow = true;
        fl.add(head);
        add(fl);
        this.pulses.push({ obj: fl, kind: 'sway', phase: r4() * TAU });
      }
      this.grass(yard, live ? '#3fae52' : '#7a9a80', 260, 2.4, 0.22);
    }
  }

  /** Swaying grass: blades are instanced and bent in the vertex shader. */
  grass(yard, color, count, spread, height = 0.34) {
    const g = new ExtrudeGeometry((() => {
      const s = new Shape();
      s.moveTo(-0.03, 0);
      s.lineTo(0.03, 0);
      s.lineTo(0, 1);
      s.closePath();
      return s;
    })(), { depth: 0.004, bevelEnabled: false });
    const m = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.8, side: DoubleSide });
    const uniforms = this.uniforms;
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = uniforms.uTime;
      sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         float bend = position.y * position.y;
         transformed.x += sin(uTime*2.0 + instanceMatrix[3].x*1.7 + instanceMatrix[3].z*1.3) * 0.12 * bend * ${(height * 2.2).toFixed(2)};
         transformed.z += cos(uTime*1.7 + instanceMatrix[3].z*1.9) * 0.07 * bend;`
      );
    };
    m.customProgramCacheKey = () => 'grass' + height;
    const mesh = new InstancedMesh(g, m, count);
    const d = new Object3D();
    const r = rand(count);
    const c = new Color();
    for (let i = 0; i < count; i++) {
      const x = (r() * 2 - 1) * spread;
      const z = (r() * 2 - 1) * spread;
      d.position.set(x, 0.1, z);
      d.rotation.set(0, r() * TAU, (r() - 0.5) * 0.3);
      d.scale.set(1, height * (0.6 + r() * 0.8), 1);
      d.updateMatrix();
      mesh.setMatrixAt(i, d.matrix);
      mesh.setColorAt(i, c.set(color).offsetHSL((r() - 0.5) * 0.04, 0, (r() - 0.5) * 0.14));
    }
    mesh.receiveShadow = true;
    yard.add(mesh);
  }

  update(t, dt, activeCorner) {
    this.uniforms.uTime.value = t;
    for (const s of this.stars) {
      const k = 0.5 + 0.5 * sin(t * 2.2 + s.phase);
      s.glow.material.opacity = 0.3 + 0.4 * k;
      s.star.rotation.y = t * 0.8 + s.phase;
      s.star.material.emissiveIntensity = 0.4 + 0.5 * k;
    }
    for (const p of this.pulses) {
      if (p.kind === 'bob') p.obj.position.y = p.y + sin(t * 0.8 + p.phase) * 0.05;
      else p.obj.rotation.z = sin(t * 1.6 + p.phase) * 0.08;
    }
    this.gem.rotation.y = t * 0.9;
    this.gem.position.y = 1.0 + sin(t * 1.6) * 0.08;
    this.gemGlow.material.opacity = 0.35 + 0.2 * sin(t * 2.1);
    this.gem.material.emissiveIntensity = 0.45 + 0.3 * sin(t * 2.1);
    this.yardGlow.forEach((g, corner) => {
      g.material.opacity = corner === activeCorner ? 0.35 + 0.35 * sin(t * 4) : 0;
    });
  }

  dispose() {
    this.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material && !o.material.userData.shared) o.material.dispose();
    });
  }
}

function rand(seed) {
  let s = seed * 9301 + 49297;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

/** One animal on the board. */
class TokenView {
  constructor(world, tk, member, team) {
    this.world = world;
    this.tk = tk;
    this.rig = buildAnimal(member && member.animal);
    // Balanced quality: the flat blob under each animal stands in for its shadow
    if (world.quality !== 'high') this.rig.root.traverse((m) => { if (m.isMesh) m.castShadow = false; });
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
      this.pond = new Group();
      const disc = new Mesh(new CircleGeometry(0.66, 36), new MeshBasicMaterial({ color: '#6fd6f5', transparent: true, opacity: 0.45, depthWrite: false }));
      disc.rotation.x = -PI / 2;
      this.pond.add(disc);
      this.pondRings = [0, 1].map((i) => {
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
    this.lastStep = 0;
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
    // ground shadow: smaller and fainter the higher the animal is
    const h = y - TOP + (this.rig.hover || 0);
    const k = clamp(1 - h * 0.35, 0.35, 1);
    const sr = (this.rig.shadowR || 0.4) * 1.35 * tk.scale * BODY * k;
    this.blob.position.set(x, TOP + 0.012, z);
    this.blob.scale.set(sr * 2, sr * 2, 1);
    this.blob.material.opacity = 0.75 * k;
    this.ring.position.set(x, TOP + 0.03, z);
    this.ring.scale.setScalar(tk.scale * BODY * (1 + 0.06 * sin(t * 6)));
    this.ring.material.opacity = movable ? 0.55 + 0.35 * sin(t * 6) : 0;
    if (this.pond) {
      this.pond.position.set(x, TOP + 0.02, z);
      this.pond.scale.setScalar(tk.scale * BODY);
      this.pondRings.forEach((r, i) => {
        const ph = (t * 0.55 + i * 0.5 + tk.k * 0.2) % 1;
        r.scale.setScalar(0.45 + ph * 0.65);
        r.material.opacity = 0.5 * (1 - ph);
      });
      this.pond.visible = tk.pos !== 56;
    }
  }

  dispose() {
    this.world.scene.remove(this.root, this.blob, this.ring);
    if (this.pond) this.world.scene.remove(this.pond);
  }
}

export class World3D {
  static supported() {
    try {
      const c = document.createElement('canvas');
      return !!(c.getContext('webgl2') || c.getContext('webgl'));
    } catch {
      return false;
    }
  }

  constructor(renderer2d) {
    this.renderer2d = renderer2d;
    this.canvas = document.createElement('canvas');
    this.ok = false;
    try {
      this.gl = new WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    } catch {
      return;
    }
    const gl = this.gl;
    gl.outputColorSpace = SRGBColorSpace;
    gl.toneMapping = ACESFilmicToneMapping;
    gl.toneMappingExposure = 1.08;
    gl.shadowMap.enabled = true;
    gl.shadowMap.type = PCFSoftShadowMap;
    gl.setClearColor(0x000000, 0);
    this.canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.ok = false;
    });
    this.canvas.addEventListener('webglcontextrestored', () => {
      this.ok = true;
      this.key = '';
    });
    this.scene = new Scene();
    this.camera = new PerspectiveCamera(FOV, 1, 1, 80);
    this.sun = new DirectionalLight(0xfff0d8, 2.7);
    this.sun.position.set(-6, 12, 8);
    this.sun.castShadow = true;
    this.sun.shadow.camera.left = -10;
    this.sun.shadow.camera.right = 10;
    this.sun.shadow.camera.top = 10;
    this.sun.shadow.camera.bottom = -10;
    this.sun.shadow.camera.near = 2;
    this.sun.shadow.camera.far = 36;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun);
    this.scene.add(new HemisphereLight(0xcfe8ff, 0x4d5c3a, 1.0));
    const rim = new DirectionalLight(0x9fd8ff, 0.9);
    rim.position.set(7, 5, -9);
    this.scene.add(rim);
    try {
      const pm = new PMREMGenerator(gl);
      this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
      this.scene.environmentIntensity = 0.45;
      pm.dispose();
    } catch {
      /* the lights alone are enough */
    }
    this.soft = new SoftPoints(this.scene, 520, false);
    this.glow = new SoftPoints(this.scene, 360, true);
    this.leaves = new Bits(this.scene, 90, leafGeometry);
    this.feathers = new Bits(this.scene, 70, featherGeometry);
    this.blades = new Bits(this.scene, 90, bladeGeometry);
    this.rings = new Rings(this.scene);
    this.streaks = new Streaks(this.scene);
    this.views = new Map();
    this.board = null;
    this.key = '';
    this.quality = 'high';
    this.vp = { x: 0, y: 0, size: 0 };
    this.px = 1;
    this.focus = new Vector3(0, 0.2, 0.3);
    this.focusTarget = new Vector3(0, 0.2, 0.3);
    this.dist = 22;
    this.v = new Vector3();
    this.ok = true;
    this.time = 0;
  }

  setQuality(q) {
    this.quality = q;
    const high = q === 'high';
    this.gl.shadowMap.enabled = true;
    this.sun.shadow.mapSize.set(high ? 2048 : 1024, high ? 2048 : 1024);
    if (this.sun.shadow.map) {
      this.sun.shadow.map.dispose();
      this.sun.shadow.map = null;
    }
    this.density = high ? 1 : 0.45;
    this.key = '';
  }

  /** Make or rebuild the board when the theme, rotation or players change. */
  ensure(r) {
    const key = `${r.theme.id}:${r.theme.rev || 0}:${r.rot}:${r.active.join('')}:${this.quality}`;
    if (key === this.key) return;
    this.key = key;
    if (this.board) {
      this.scene.remove(this.board.group);
      this.board.dispose();
    }
    this.board = new Board(this, r.theme, r.rot, r.active);
    this.scene.add(this.board.group);
    for (const v of this.views.values()) v.dispose();
    this.views.clear();
    this.soft.clear(); this.glow.clear(); this.leaves.clear(); this.feathers.clear(); this.blades.clear(); this.rings.clear(); this.streaks.clear();
  }

  /** Size the canvas for the board and place the camera so the whole board fits. */
  resize(board, dpr) {
    const size = Math.round(board.size * 1.14);
    const px = Math.max(64, Math.round(size * dpr));
    if (this.canvas.width !== px || this.vp.size !== size || this.dpr !== dpr) {
      this.dpr = dpr;
      this.gl.setPixelRatio(1);
      this.gl.setSize(px, px, false);
    }
    this.vp = { x: board.x + board.size / 2 - size / 2, y: board.y + board.size / 2 - size / 2, size };
    const uScale = px / (2 * Math.tan((FOV * PI) / 360));
    this.soft.uniforms.uScale.value = uScale;
    this.glow.uniforms.uScale.value = uScale;
    this.fit();
  }

  /** Move the camera back until the board spans about 88% of the canvas. */
  fit() {
    const cam = this.camera;
    const dir = new Vector3(0, sin(PITCH), cos(PITCH));
    let lo = 8;
    let hi = 60;
    const corners = [[-8.1, 0, -8.1], [8.1, 0, -8.1], [-8.1, 0, 8.1], [8.1, 0, 8.1]];
    for (let i = 0; i < 22; i++) {
      const mid = (lo + hi) / 2;
      cam.position.copy(this.focus).addScaledVector(dir, mid);
      cam.lookAt(this.focus);
      cam.updateMatrixWorld(true);
      cam.updateProjectionMatrix();
      let m = 0;
      for (const c of corners) {
        this.v.set(c[0], c[1], c[2]).project(cam);
        m = max(m, abs(this.v.x), abs(this.v.y) * 1.05);
      }
      if (m > 0.86) lo = mid;
      else hi = mid;
    }
    this.dist = hi;
    this.dir = dir;
    this.placeCamera();
    this.px = this.vp.size / (2 * Math.tan((FOV * PI) / 360) * this.dist);
  }

  placeCamera() {
    const cam = this.camera;
    cam.position.copy(this.focus).addScaledVector(this.dir, this.dist);
    cam.lookAt(this.focus);
    cam.updateMatrixWorld(true);
  }

  /** Board position (grid units, height in cells) to a point on the 2D canvas, in css pixels. */
  project(gx, gy, h = 0) {
    this.v.set(gx - HALF, h, gy - HALF).project(this.camera);
    const s = this.vp.size;
    return [this.vp.x + (this.v.x * 0.5 + 0.5) * s, this.vp.y + (1 - (this.v.y * 0.5 + 0.5)) * s];
  }

  /** Pixels per cell near a board point. */
  unitAt(gx, gy) {
    const [x0, y0] = this.project(gx, gy, 0);
    const [x1] = this.project(gx + 1, gy, 0);
    void y0;
    return abs(x1 - x0);
  }

  // ------------------------------------------------------------ frame ---

  update(r, dt) {
    this.time += dt;
    const t = this.time;
    // ease the camera toward the active player's side of the board
    const seat = r.activeSeat;
    if (seat >= 0 && r.active[seat]) {
      const [gx, gy] = pointOf(r.cornerOf(seat), -1, 0);
      this.focusTarget.set((gx - HALF) * 0.08, 0.2, (gy - HALF) * 0.08 + 0.25);
    } else {
      this.focusTarget.set(0, 0.2, 0.25);
    }
    this.focus.lerp(this.focusTarget, min(1, dt * 2.2));
    this.placeCamera();
    const activeCorner = seat >= 0 ? r.cornerOf(seat) : -1;
    this.board.update(t, dt, activeCorner);
    // tokens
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
    // particles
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
      g.position.set(gx - HALF, TOP + 0.04, gy - HALF);
      const k = 0.5 + 0.5 * sin(t * 6);
      g.scale.setScalar(1 + k * 0.3);
      const col = new Color(r.theme.teams[mv.seat].color).lerp(new Color('#ffffff'), 0.25);
      g.children[0].material.color.copy(col);
    });
  }

  render(ctx) {
    if (!this.ok) return false;
    const gl = this.gl;
    gl.render(this.scene, this.camera);
    ctx.drawImage(this.canvas, this.vp.x, this.vp.y, this.vp.size, this.vp.size);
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
    const rig = buildAnimal(animalId);
    const scene = new Scene();
    scene.add(new HemisphereLight(0xffffff, 0x6a7a8a, 1.5));
    const key = new DirectionalLight(0xfff2dd, 3);
    key.position.set(-2, 3, 4);
    scene.add(key);
    const fill = new DirectionalLight(0x9fd0ff, 0.8);
    fill.position.set(3, 1, 2);
    scene.add(fill);
    scene.environment = this.scene.environment;
    scene.environmentIntensity = 0.5;
    rig.root.rotation.y = yaw;
    rig.update({ t: 0.4, amt: 0, speed: 0, mode: 'walk', ph: 0, lift: 0, turn: 0, dance: 0, danceT: 0, dm: 0, mood: 'idle' }, 0.016);
    scene.add(rig.root);
    const cam = new PerspectiveCamera(24, 1, 0.1, 30);
    const frame = rig.spec.shot || { y: 0.4, d: 2.7, h: 0.4 };
    cam.position.set(0.6, frame.y + 0.55, frame.d);
    cam.lookAt(0, frame.h, 0);
    const prevSize = [this.canvas.width, this.canvas.height];
    this.gl.setSize(size, size, false);
    this.gl.render(scene, cam);
    const out = document.createElement('canvas');
    out.width = out.height = size;
    out.getContext('2d').drawImage(this.canvas, 0, 0);
    this.gl.setSize(prevSize[0], prevSize[1], false);
    return out;
  }
}
