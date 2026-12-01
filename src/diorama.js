// The tabletop diorama: a wooden table, the crafted board (mitred hardwood
// frame, recessed stone tiles, brushed-gold inlays) and a miniature biome in
// each yard: a lagoon, a savanna, a red cliffside and a lily pond.
//
// Everything here is static scenery or shader-driven motion; the animals and
// the particles live in world3d.js. Small props are merged into a few meshes
// per yard so a whole diorama costs only a handful of draw calls.
import {
  Group, Mesh, InstancedMesh, Object3D, Shape, ExtrudeGeometry, PlaneGeometry, RingGeometry, CylinderGeometry,
  SphereGeometry, ConeGeometry, TorusGeometry, BoxGeometry, MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial, Color, BufferAttribute,
  CanvasTexture, SRGBColorSpace, AdditiveBlending, DoubleSide, Vector2,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TRACK, HOME_COLUMN, START, STAR_CELLS, YARD_ORIGIN, pointOf } from './board.js';
import { INFO } from './animal-info.js';

const TAU = Math.PI * 2;
const { sin, cos, abs, max, PI, random } = Math;
const HALF = 7.5;
export const TOP = 0.12; // height of the tiles; everything stands on this
export const TABLE_Y = -0.42;

/** Biome of a team: what its first animal says. */
export function biomeOf(team) {
  const m = team && team.members && team.members[0];
  const a = m && INFO[m.animal];
  return a ? a.biome : 'savanna';
}

function rand(seed) {
  let s = seed * 9301 + 49297;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

// ------------------------------------------------------------- shapes ---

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

/** A shape laid flat and given thickness: bottom at y = 0, top at y = depth, with rounded (bevelled) edges. */
function plate(shape, depth, bevel = 0.03, segs = 3, curve = 8) {
  const g = new ExtrudeGeometry(shape, {
    depth: max(0.001, depth - bevel * 2), bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: segs, curveSegments: curve,
  });
  g.rotateX(-PI / 2);
  g.translate(0, bevel, 0);
  return g;
}

const slab = (w, h, r, depth, bevel, segs) => plate(roundRect(w, h, r), depth, bevel, segs);

function ring(wo, wi, r, depth, bevel = 0.03, segs = 3) {
  const s = roundRect(wo, wo, r);
  s.holes.push(roundRect(wi, wi, max(0.04, r - (wo - wi) / 2)));
  return plate(s, depth, bevel, segs);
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

function scaleUV(g, su, sv = su, ou = 0, ov = 0) {
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su + ou, uv.getY(i) * sv + ov);
  return g;
}

/** A lumpy boulder: a sphere pushed in and out by a few waves, flat underneath. */
function boulder(seed) {
  const W = 18;
  const H = 12;
  const g = new SphereGeometry(1, W, H);
  const p = g.attributes.position;
  const k = seed * 1.7;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const d = 1 + 0.2 * sin(x * 2.3 + k) * cos(y * 2.9 + k * 1.3) + 0.14 * sin(z * 3.7 + k * 0.7) * cos(x * 4.1 - k) + 0.08 * sin((x + y + z) * 7.3 + k * 2.1);
    p.setXYZ(i, x * d, max(y * d, -0.45), z * d);
  }
  g.computeVertexNormals();
  // the two columns of vertices along the seam must share their normals, or the seam shows
  const n = g.attributes.normal;
  for (let iy = 0; iy <= H; iy++) {
    const a = iy * (W + 1);
    const b = a + W;
    const nx = n.getX(a) + n.getX(b);
    const ny = n.getY(a) + n.getY(b);
    const nz = n.getZ(a) + n.getZ(b);
    const l = Math.hypot(nx, ny, nz) || 1;
    n.setXYZ(a, nx / l, ny / l, nz / l);
    n.setXYZ(b, nx / l, ny / l, nz / l);
  }
  return g;
}

// ----------------------------------------------------- merged scenery ---

const dummy = new Object3D();
function at(x, y, z, sx = 1, sy = sx, sz = sx, rx = 0, ry = 0, rz = 0) {
  dummy.position.set(x, y, z);
  dummy.scale.set(sx, sy, sz);
  dummy.rotation.set(rx, ry, rz);
  dummy.updateMatrix();
  return dummy.matrix.clone();
}

/** Collects static props and merges them into one mesh per material; each prop keeps its own colour. */
class Batch {
  constructor() {
    this.lists = new Map();
    this.col = new Color();
  }

  add(material, geometry, matrix, color = '#ffffff') {
    const g = geometry.clone().applyMatrix4(matrix);
    if (!g.index) {
      const idx = new Uint32Array(g.attributes.position.count);
      for (let i = 0; i < idx.length; i++) idx[i] = i;
      g.setIndex(new BufferAttribute(idx, 1));
    } else if (!(g.index.array instanceof Uint32Array)) {
      g.setIndex(new BufferAttribute(new Uint32Array(g.index.array), 1));
    }
    const n = g.attributes.position.count;
    const c = new Float32Array(n * 3);
    this.col.set(color);
    for (let i = 0; i < n; i++) {
      c[i * 3] = this.col.r;
      c[i * 3 + 1] = this.col.g;
      c[i * 3 + 2] = this.col.b;
    }
    g.setAttribute('color', new BufferAttribute(c, 3));
    if (!g.attributes.uv) g.setAttribute('uv', new BufferAttribute(new Float32Array(n * 2), 2));
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(name)) g.deleteAttribute(name);
    if (!this.lists.has(material)) this.lists.set(material, []);
    this.lists.get(material).push(g);
  }

  build(parent, shadows = true) {
    for (const [material, list] of this.lists) {
      const merged = mergeGeometries(list, false);
      for (const g of list) g.dispose();
      if (!merged) continue;
      const m = new Mesh(merged, material);
      m.castShadow = shadows && !material.transparent;
      m.receiveShadow = true;
      parent.add(m);
    }
    this.lists.clear();
  }
}

// ----------------------------------------------------------- textures ---

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

let softTex = null;
/** A soft round spot, white in the middle: glows and mist. */
export function softTexture() {
  if (!softTex) {
    softTex = canvasTex(128, 128, (g, w, h) => {
      const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      gr.addColorStop(0, 'rgba(255,255,255,1)');
      gr.addColorStop(0.35, 'rgba(255,255,255,0.45)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
    });
  }
  return softTex;
}

let blobTex = null;
/** A soft dark spot: the contact shadow under animals, props and the board. */
export function blobTexture() {
  if (!blobTex) {
    blobTex = canvasTex(64, 64, (g, w, h) => {
      const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      gr.addColorStop(0, 'rgba(0,0,0,0.6)');
      gr.addColorStop(0.55, 'rgba(0,0,0,0.3)');
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
    });
  }
  return blobTex;
}

let padTex = null;
function lilyTexture() {
  if (!padTex) {
    padTex = canvasTex(256, 256, (g, w, h) => {
      const gr = g.createRadialGradient(w / 2, h / 2, 6, w / 2, h / 2, w / 2);
      gr.addColorStop(0, '#9bdc6a');
      gr.addColorStop(0.7, '#4fae4e');
      gr.addColorStop(1, '#2c7a3a');
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(210,245,170,0.55)';
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * TAU;
        g.lineWidth = i % 2 ? 1.2 : 2.4;
        g.beginPath();
        g.moveTo(w / 2, h / 2);
        g.quadraticCurveTo(w / 2 + cos(a + 0.12) * w * 0.3, h / 2 + sin(a + 0.12) * h * 0.3, w / 2 + cos(a) * w * 0.5, h / 2 + sin(a) * h * 0.5);
        g.stroke();
      }
    });
  }
  return padTex;
}

let fernTex = null;
function fernTexture() {
  if (!fernTex) {
    fernTex = canvasTex(128, 512, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      g.strokeStyle = '#3d7a2e';
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(w / 2, h);
      g.lineTo(w / 2, 8);
      g.stroke();
      for (let i = 0; i < 22; i++) {
        const y = h - 20 - i * 21;
        const len = (w * 0.47) * sin(((i + 2) / 25) * PI) ** 0.7;
        for (const sg of [-1, 1]) {
          g.fillStyle = i % 2 ? '#4f9e3a' : '#63b548';
          g.beginPath();
          g.ellipse(w / 2 + sg * len * 0.5, y - 6, len * 0.52, 8.5, sg * -0.35, 0, TAU);
          g.fill();
        }
      }
    });
  }
  return fernTex;
}

// ----------------------------------------------------------- materials ---

/** A PBR material from a baked set { map, normalMap, ormMap }. */
function pbr(set, o = {}, physical = false) {
  const m = new (physical ? MeshPhysicalMaterial : MeshStandardMaterial)({ map: set.map, normalMap: set.normalMap, roughness: 1, metalness: set.ormMap ? 1 : 0, ...o });
  if (set.ormMap) m.roughnessMap = m.metalnessMap = m.aoMap = set.ormMap;
  return m;
}

/** Shift the texture of each instance by its position, so no two tiles show the same veins. */
function perInstanceUV(material) {
  material.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
      #ifdef USE_INSTANCING
        vec2 iOff = fract(instanceMatrix[3].xz * 0.37 + instanceMatrix[3].zx * 0.11);
        #ifdef USE_MAP
          vMapUv += iOff;
        #endif
        #ifdef USE_NORMALMAP
          vNormalMapUv += iOff;
        #endif
        #ifdef USE_AOMAP
          vAoMapUv += iOff;
        #endif
        #ifdef USE_ROUGHNESSMAP
          vRoughnessMapUv += iOff;
        #endif
        #ifdef USE_METALNESSMAP
          vMetalnessMapUv += iOff;
        #endif
      #endif`);
  };
  material.customProgramCacheKey = () => 'tile-uv';
  return material;
}

const WATER_HEAD = /* glsl */ `
uniform float uTime; uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uBed; uniform float uCaustic; uniform float uClear;
varying vec2 vWuv; varying vec2 vWpos;
float sst(float a, float b, float x){ float t = clamp((x-a)/(b-a), 0., 1.); return t*t*(3.-2.*t); }
float wh(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float wn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(wh(i),wh(i+vec2(1,0)),f.x), mix(wh(i+vec2(0,1)),wh(i+vec2(1,1)),f.x), f.y); }
// drifting cells: the bright seams between them are the caustic lines on the bed
float wcell(vec2 p, float t){ vec2 i = floor(p), f = fract(p); float d1 = 9., d2 = 9.;
  for(int x=-1;x<=1;x++) for(int y=-1;y<=1;y++){ vec2 g = vec2(x,y); vec2 c = i+g; vec2 o = .5 + .42*sin(t + 6.2831*vec2(wh(c), wh(c+7.7)));
    float d = length(g+o-f); if(d < d1){ d2 = d1; d1 = d; } else if(d < d2) d2 = d; }
  return d2 - d1; }
float wave(vec2 p, float t){ return sin(p.x*2.1+t*1.6)*.35 + sin(p.y*2.7-t*1.3)*.35 + sin((p.x+p.y)*4.3+t*2.1)*.15 + wn(p*3.+t*.4)*.3; }
`;

/**
 * Animated water as a PBR surface: the sandy bed seen through it (bent by the
 * waves), moving caustics, foam where it laps the bank, sparkles, and real
 * reflections of the sky and the sun from the standard lighting.
 */
function waterMaterial(time, o) {
  const uniforms = {
    uTime: time, uDeep: { value: new Color(o.deep) }, uShallow: { value: new Color(o.shallow) }, uBed: { value: new Color(o.bed) },
    uCaustic: { value: o.caustic ?? 1 }, uClear: { value: o.clear ?? 1 },
  };
  const m = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.06, metalness: 0, envMapIntensity: 2.4 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime; varying vec2 vWuv; varying vec2 vWpos;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vWuv = uv; vWpos = position.xy;
        transformed.z += (sin(position.x*2.1+uTime*1.6) + sin(position.y*2.7-uTime*1.3)) * 0.007;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + WATER_HEAD)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float wEdge = min(min(vWuv.x, 1.-vWuv.x), min(vWuv.y, 1.-vWuv.y));
        float wDepth = sst(0., .34, wEdge + .05*wn(vWpos*1.3));
        vec2 wG = vec2(wave(vWpos+vec2(.06,0.),uTime)-wave(vWpos-vec2(.06,0.),uTime), wave(vWpos+vec2(0.,.06),uTime)-wave(vWpos-vec2(0.,.06),uTime)) / .12;
        vec2 wR = vWpos + wG*.05*(.4+wDepth) + .16*vec2(wn(vWpos*1.9 + uTime*.15), wn(vWpos*1.9 + 7.3 - uTime*.13));
        float wSand = (.8 + .2*wn(wR*9.)) * (.92 + .08*sin(wR.x*13. + wn(wR*2.)*6.));
        float wCa = pow(1. - sst(0., .16, wcell(wR*3.3, uTime*.9)), 6.) * .22 + pow(1. - sst(0., .14, wcell(wR*5.2+3.1, uTime*1.2+2.)), 6.) * .16;
        vec3 wCol = mix(uShallow, uDeep, wDepth);
        wCol = mix(wCol, uBed*wSand, mix(.5, .06, wDepth) * uClear);
        float wFoam = sst(.035, .0, wEdge - .02*wn(vWpos*6.+uTime*.6) - .006*sin(uTime*1.7 + vWpos.x*5.));
        wFoam = max(wFoam, .3*sst(.014, .0, abs(wEdge - .08 - .03*sin(uTime*.9 + wn(vWpos*2.)*6.2831))) * (1.-wDepth));
        wCol = mix(wCol, vec3(1.), wFoam*.85);
        diffuseColor.rgb = wCol;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = normalize((viewMatrix * vec4(normalize(vec3(-wG.x*.3, 1., wG.y*.3)), 0.)).xyz);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        // sun glints: now and then one small spot of a wave catches the light
        vec2 wS = vWpos*9. + wG*.4; vec2 wI = floor(wS); vec2 wF = fract(wS) - .5 - .3*(vec2(wh(wI+1.), wh(wI+2.)) - .5);
        float wTw = pow(max(0., sin(uTime*(1.2 + 2.*wh(wI+9.)) + 6.2831*wh(wI+5.))), 14.) * step(.55, wh(wI+3.)) * sst(.13, .0, length(wF));
        totalEmissiveRadiance += wCa * uCaustic * mix(1., .3, wDepth) * (1.-wFoam) * vec3(.7,.95,1.) + wTw * (1.-wFoam) * 2.6 * uCaustic;`);
  };
  m.customProgramCacheKey = () => 'water';
  return m;
}

/** Grass and fern fronds: instanced, bent by the wind in the vertex shader, darker at the root. */
function swayMaterial(time, o) {
  const m = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.75, side: DoubleSide, map: o.map || null, alphaTest: o.map ? 0.5 : 0 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = time;
    sh.vertexShader = ('uniform float uTime; varying float vRise;\n' + sh.vertexShader).replace('#include <begin_vertex>', `#include <begin_vertex>
      float rise = position.y; vRise = rise;
      float bend = rise * rise;
      transformed.x += sin(uTime*${o.speed.toFixed(2)} + instanceMatrix[3].x*1.7 + instanceMatrix[3].z*1.3) * ${o.amp.toFixed(3)} * bend;
      transformed.z += cos(uTime*${(o.speed * 0.85).toFixed(2)} + instanceMatrix[3].z*1.9) * ${(o.amp * 0.6).toFixed(3)} * bend + ${(o.droop || 0).toFixed(3)} * bend;`);
    sh.fragmentShader = ('varying float vRise;\n' + sh.fragmentShader).replace('#include <color_fragment>', `#include <color_fragment>
      diffuseColor.rgb *= mix(0.45, 1.12, clamp(vRise, 0., 1.));`);
  };
  m.customProgramCacheKey = () => 'sway' + o.speed + o.amp + (o.droop || 0) + (o.map ? 'm' : '');
  return m;
}

// ------------------------------------------------------------ diorama ---

export class Diorama {
  constructor(world, theme, rot, active) {
    this.world = world;
    this.group = new Group();
    this.time = { value: 0 };
    this.stars = null;
    this.yardGlow = [];
    this.drift = []; // mist and floating pads
    this.ambient = []; // per-yard ambient particle sources
    this.own = []; // materials and geometries to free
    this.build(theme, rot, active);
  }

  build(theme, rot, active) {
    const G = this.group;
    const B = theme.board;
    const T = this.world.tex;
    const hi = this.world.quality === 'ultra';
    const seatOf = (corner) => (corner - rot + 4) % 4;
    const teamOf = (corner) => theme.teams[seatOf(corner)];
    const live = (corner) => !!active[seatOf(corner)];
    const dimmed = (hex) => {
      const c = new Color(hex);
      const l = c.r * 0.3 + c.g * 0.59 + c.b * 0.11;
      return c.lerp(new Color(l, l, l), 0.8).lerp(new Color('#b9c0c6'), 0.3);
    };
    const colorOf = (corner) => (live(corner) ? new Color(teamOf(corner).color) : dimmed(teamOf(corner).color));

    const planks = T.set('planks', 2048);
    const wood = T.set('wood', 1024);
    const stone = T.set('stone', 1024);
    const gold = T.set('gold', 512);

    // ---- the table ----
    const tableGeo = new PlaneGeometry(64, 64);
    tableGeo.rotateX(-PI / 2);
    scaleUV(tableGeo, 7);
    const table = new Mesh(tableGeo, pbr(planks, { color: '#8f7566' }));
    table.position.y = TABLE_Y;
    table.receiveShadow = true;
    G.add(table);
    // a soft pool of shade around the board, on top of the cast shadow
    const shade = new Mesh(new PlaneGeometry(25, 25), new MeshBasicMaterial({ map: blobTexture(), transparent: true, opacity: 0.75, depthWrite: false }));
    shade.rotation.x = -PI / 2;
    shade.position.y = TABLE_Y + 0.01;
    shade.renderOrder = 1;
    G.add(shade);

    // ---- frame: four mitred lengths of hardwood, the grain running along each ----
    const O = 8.38; // half the outer width
    const W = 0.8; // width of the frame
    const sh = new Shape();
    sh.moveTo(-O, 0);
    sh.lineTo(O, 0);
    sh.lineTo(O - W, W);
    sh.lineTo(-O + W, W);
    sh.closePath();
    const frameH = 0.22 - TABLE_Y;
    const frameGeo = plate(sh, frameH, 0.07, 4, 2);
    scaleUV(frameGeo, 1 / 7, 1 / 1.6);
    frameGeo.translate(0, TABLE_Y, O);
    const frameMat = pbr(wood, { color: '#c98f6a', clearcoat: 0.55, clearcoatRoughness: 0.28, normalScale: new Vector2(0.8, 0.8) }, true);
    for (let i = 0; i < 4; i++) {
      const f = new Mesh(frameGeo, frameMat);
      f.rotation.y = (i * PI) / 2;
      f.castShadow = true;
      f.receiveShadow = true;
      G.add(f);
    }
    // gold: a line let into the frame, a trim where it meets the field, and a boss on each corner
    const goldMat = pbr(gold, { color: new Color(B.rim).lerp(new Color('#ffffff'), 0.35), emissive: B.rim, emissiveIntensity: 0.1, envMapIntensity: 0.9 });
    const brass = new Batch();
    brass.add(goldMat, scaleUV(ring(16.06, 15.86, 0.2, 0.02, 0.006, 1), 1 / 4), at(0, 0.215, 0));
    brass.add(goldMat, scaleUV(ring(15.3, 15.12, 0.12, 0.05, 0.015, 2), 1 / 4), at(0, 0.05, 0));
    const boss = new CylinderGeometry(0.2, 0.24, 0.05, 28);
    const dome = new SphereGeometry(1, 20, 12);
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      brass.add(goldMat, boss, at(sx * 7.98, 0.245, sz * 7.98));
      brass.add(goldMat, dome, at(sx * 7.98, 0.265, sz * 7.98, 0.13, 0.06, 0.13));
    }

    // ---- the field: a dark bed with every cell set into it as its own stone tile ----
    const bed = new Mesh(scaleUV(slab(15.14, 15.14, 0.1, 0.1, 0.01, 1), 1 / 5), pbr(stone, { color: '#332b27' }));
    bed.position.y = -0.1;
    bed.receiveShadow = true;
    G.add(bed);
    const tileGeo = scaleUV(slab(0.94, 0.94, 0.09, TOP, 0.028, 3), 0.3);
    const cells = [];
    const starSet = new Set(STAR_CELLS);
    const startCell = new Map(START.map((idx, corner) => [idx, corner]));
    const ivory = [new Color(B.tile[0]), new Color(B.tile[1])];
    TRACK.forEach(([cx, cy], idx) => {
      let c = ivory[idx % 2].clone();
      if (startCell.has(idx)) c = colorOf(startCell.get(idx)).clone().lerp(new Color('#ffffff'), 0.22);
      else if (starSet.has(idx)) c = ivory[0].clone().lerp(new Color(B.star), 0.16);
      cells.push({ cx, cy, c });
    });
    HOME_COLUMN.forEach((col, corner) => col.forEach(([cx, cy], i) => cells.push({ cx, cy, c: colorOf(corner).clone().lerp(new Color('#ffffff'), 0.06 + i * 0.07) })));
    const tiles = new InstancedMesh(tileGeo, perInstanceUV(pbr(stone, { envMapIntensity: 0.8 })), cells.length);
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

    // ---- inlays: stars on the safe houses, rings on the start tiles, chevrons up the home paths ----
    const inlayMat = pbr(gold, { color: new Color(B.star).lerp(new Color('#ffffff'), 0.3), emissive: B.star, emissiveIntensity: 0.12, envMapIntensity: 0.9 });
    const starMat = pbr(gold, { color: new Color(B.star).lerp(new Color('#ffffff'), 0.3), emissive: B.star, emissiveIntensity: 0.6, envMapIntensity: 0.9 });
    const starGeo = scaleUV(plate(starShape(0.34, 0.15), 0.03, 0.012, 2, 1), 1.2);
    const starBatch = new Batch();
    const ringGeo = new RingGeometry(0.385, 0.43, 40);
    ringGeo.rotateX(-PI / 2);
    const glowGeo = new PlaneGeometry(2, 2);
    glowGeo.rotateX(-PI / 2);
    const glows = new InstancedMesh(glowGeo, new MeshBasicMaterial({ map: softTexture(), color: B.star, transparent: true, opacity: 0.5, depthWrite: false, blending: AdditiveBlending }), STAR_CELLS.length + 1);
    this.starPoints = [];
    STAR_CELLS.forEach((idx, i) => {
      const [cx, cy] = TRACK[idx];
      const x = cx + 0.5 - HALF;
      const z = cy + 0.5 - HALF;
      starBatch.add(starMat, starGeo, at(x, TOP - 0.004, z));
      brass.add(inlayMat, ringGeo, at(x, TOP + 0.004, z));
      d.position.set(x, TOP + 0.02, z);
      d.updateMatrix();
      glows.setMatrixAt(i, d.matrix);
      this.starPoints.push([x, z]);
    });
    d.position.set(0, TOP + 0.03, 0);
    d.scale.setScalar(1.7);
    d.updateMatrix();
    d.scale.setScalar(1);
    glows.setMatrixAt(STAR_CELLS.length, d.matrix);
    glows.renderOrder = 5;
    G.add(glows);
    const starGroup = new Group();
    starBatch.build(starGroup, false);
    G.add(starGroup);
    this.stars = { mat: starMat, glow: glows.material };
    const startRing = new RingGeometry(0.27, 0.33, 36);
    startRing.rotateX(-PI / 2);
    START.forEach((idx) => {
      const [cx, cy] = TRACK[idx];
      brass.add(inlayMat, startRing, at(cx + 0.5 - HALF, TOP + 0.004, cy + 0.5 - HALF));
    });
    const chev = new Shape();
    chev.moveTo(-0.2, -0.08);
    chev.lineTo(0, 0.1);
    chev.lineTo(0.2, -0.08);
    chev.lineTo(0.2, -0.17);
    chev.lineTo(0, 0.01);
    chev.lineTo(-0.2, -0.17);
    chev.closePath();
    const chevGeo = scaleUV(plate(chev, 0.02, 0.006, 1, 1), 1.5);
    const chevRot = [0, -PI / 2, PI, PI / 2];
    HOME_COLUMN.forEach((col, corner) => col.forEach(([cx, cy]) => brass.add(inlayMat, chevGeo, at(cx + 0.5 - HALF, TOP - 0.004, cy + 0.5 - HALF, 1, 1, 1, 0, chevRot[corner], 0))));

    // ---- the centre: four polished wedges, gold dividers and a medallion the die lands on ----
    const wedges = [[[6, 9], [9, 9]], [[6, 6], [6, 9]], [[6, 6], [9, 6]], [[9, 6], [9, 9]]];
    wedges.forEach(([a, b], corner) => {
      const s = new Shape();
      s.moveTo(0, 0);
      s.lineTo(a[0] - 7.5, -(a[1] - 7.5));
      s.lineTo(b[0] - 7.5, -(b[1] - 7.5));
      s.closePath();
      const g = scaleUV(plate(s, TOP, 0.02, 2, 1), 0.3, 0.3, corner * 0.23, corner * 0.31);
      g.scale(0.985, 1, 0.985);
      const m = new Mesh(g, pbr(stone, { color: colorOf(corner).clone().lerp(new Color('#ffffff'), 0.1), envMapIntensity: 0.9 }));
      m.receiveShadow = true;
      G.add(m);
    });
    const bar = new BoxGeometry(4.2, 0.02, 0.07);
    brass.add(inlayMat, bar, at(0, TOP + 0.006, 0, 1, 1, 1, 0, PI / 4, 0));
    brass.add(inlayMat, bar, at(0, TOP + 0.006, 0, 1, 1, 1, 0, -PI / 4, 0));
    brass.add(inlayMat, new CylinderGeometry(0.6, 0.64, 0.03, 44), at(0, TOP + 0.012, 0));
    brass.add(starMat, scaleUV(plate(starShape(0.5, 0.2, 8), 0.02, 0.008, 1, 1), 1), at(0, TOP + 0.026, 0));
    brass.build(G, false);

    // ---- the four yards ----
    for (let corner = 0; corner < 4; corner++) {
      const team = teamOf(corner);
      const [ox, oy] = YARD_ORIGIN[corner];
      const cx = ox + 3 - HALF;
      const cz = oy + 3 - HALF;
      const yard = new Group();
      yard.position.set(cx, 0, cz);
      G.add(yard);
      const col = colorOf(corner);
      // a lacquered rim in the team's colour, trimmed with gold
      const rim = new Mesh(ring(6.06, 5.34, 0.5, 0.31, 0.06, 4), new MeshPhysicalMaterial({ color: col, roughness: 0.32, clearcoat: 0.9, clearcoatRoughness: 0.18, normalMap: wood.normalMap, normalScale: new Vector2(0.25, 0.25) }));
      scaleUV(rim.geometry, 1 / 4, 1 / 1.2);
      rim.castShadow = true;
      rim.receiveShadow = true;
      yard.add(rim);
      const trim = new Mesh(scaleUV(ring(5.44, 5.3, 0.42, 0.02, 0.006, 1), 1 / 3), goldMat);
      trim.position.y = 0.3;
      yard.add(trim);
      const glow = new Mesh(ring(6.2, 5.3, 0.6, 0.02, 0, 1), new MeshBasicMaterial({ color: col.clone().lerp(new Color('#ffffff'), 0.6), transparent: true, opacity: 0, depthWrite: false, blending: AdditiveBlending }));
      glow.position.y = 0.335;
      glow.renderOrder = 6;
      yard.add(glow);
      this.yardGlow.push(glow);
      const spots = [0, 1, 2, 3].map((k) => {
        const [px, py] = pointOf(corner, -1, k);
        return [px - HALF - cx, py - HALF - cz];
      });
      // the outer corner of the yard: scenery piles up there, away from the track
      const out = [cx < 0 ? -1 : 1, cz < 0 ? -1 : 1];
      this.biome(yard, biomeOf(team), { live: live(corner), spots, out, hi, seed: corner + 1, wx: cx, wz: cz });
    }
  }

  /** The terrain and scenery of one yard. `yard` is centred on the yard; the floor is at y = 0.1. */
  biome(yard, kind, { live, spots, out, hi, seed, wx, wz }) {
    const T = this.world.tex;
    const r = rand(seed * 7 + 3);
    const rr = (a, b) => a + r() * (b - a);
    const tone = (hex) => {
      if (live) return new Color(hex);
      const c = new Color(hex);
      const l = c.r * 0.3 + c.g * 0.59 + c.b * 0.11;
      return c.lerp(new Color(l, l, l), 0.75);
    };
    const F = 0.1; // floor height
    const batch = new Batch();
    const rockSet = T.set('rock', 1024, { orm: false });
    const rockMat = new MeshStandardMaterial({ map: rockSet.map, normalMap: rockSet.normalMap, roughness: 0.88, vertexColors: true });
    const plain = new MeshStandardMaterial({ roughness: 0.7, vertexColors: true });
    const rocks = [boulder(seed), boulder(seed + 5), boulder(seed + 9)];
    const rock = (x, z, s, color, h = 0.7, y = F) => batch.add(rockMat, rocks[Math.floor(r() * 3)], at(x, y + s * h * 0.4, z, s * rr(0.85, 1.2), s * h, s * rr(0.85, 1.2), 0, r() * TAU, 0), tone(color));
    const floor = (set, color, uv = 1 / 5.4) => {
      const f = new Mesh(scaleUV(slab(5.42, 5.42, 0.4, F, 0.01, 1), uv, uv, 0.5, 0.5), pbr(set, { color: tone(color) }));
      f.receiveShadow = true;
      yard.add(f);
    };
    const water = (o) => {
      const w = new Mesh(new PlaneGeometry(5.42, 5.42, 36, 36), waterMaterial(this.time, { ...o, deep: tone(o.deep), shallow: tone(o.shallow), bed: tone(o.bed) }));
      w.rotation.x = -PI / 2;
      w.position.y = F + 0.012;
      w.receiveShadow = true;
      yard.add(w);
    };
    const clearOf = (x, z, d) => spots.every(([sx, sz]) => Math.hypot(x - sx, z - sz) > d);
    const ox = out[0];
    const oz = out[1];

    if (kind === 'aquatic') {
      water({ deep: '#0a57a8', shallow: '#4fd2ea', bed: '#f1dfae', caustic: 1, clear: 1 });
      // stones along the shore, a sandbar with a starfish, and reeds
      for (let i = 0; i < 16; i++) {
        const side = i % 4;
        const t = rr(-2.45, 2.45);
        const e = 2.42 + rr(-0.08, 0.1);
        const [x, z] = side === 0 ? [t, e] : side === 1 ? [t, -e] : side === 2 ? [e, t] : [-e, t];
        rock(x, z, rr(0.13, 0.26), i % 3 ? '#9aa7ad' : '#7f9388', 0.6);
      }
      const sandSet = T.set('ground', 1024);
      const sandMat = pbr(sandSet, { vertexColors: true });
      batch.add(sandMat, new SphereGeometry(1, 24, 12), at(ox * 2.05, F - 0.03, oz * 2.05, 1.15, 0.2, 1.0, 0, 0.6, 0), tone('#f6e2ae'));
      batch.add(plain, plate(starShape(0.16, 0.07), 0.035, 0.012, 1, 1), at(ox * 1.9, F + 0.13, oz * 2.1, 1, 1, 1, 0, 0.5, 0.1 * ox), tone('#ff8a4c'));
      batch.add(plain, new SphereGeometry(1, 12, 8), at(ox * 2.3, F + 0.12, oz * 1.75, 0.07, 0.045, 0.06), tone('#fbe9f0'));
      rock(ox * 2.25, oz * 2.3, 0.3, '#8fa0a6', 0.75);
      rock(-ox * 2.2, oz * 2.25, 0.34, '#93a3a8', 0.8);
      rock(-ox * 1.85, oz * 2.38, 0.2, '#7f9388', 0.7);
      this.reeds(yard, -ox * 2.15, -oz * 2.15, hi ? 16 : 9, live);
      this.reeds(yard, ox * 2.3, -oz * 1.2, hi ? 9 : 5, live);
      this.ambient.push({ kind: 'spray', x: wx, z: wz, rate: 0.7 });
    } else if (kind === 'savanna') {
      floor(T.set('ground', 1024), '#e6b85a');
      for (const [sx, sz] of spots) batch.add(rockMat, new CylinderGeometry(0.6, 0.66, 0.06, 28), at(sx, F + 0.03, sz), tone('#e2c08a'));
      // warm boulders and an acacia in the outer corner
      rock(ox * 2.1, oz * 2.15, 0.46, '#c98f58', 0.8);
      rock(ox * 1.55, oz * 2.3, 0.3, '#d8a468', 0.7);
      rock(ox * 2.3, oz * 1.5, 0.26, '#b9814e', 0.75);
      rock(-ox * 2.25, oz * 2.3, 0.22, '#cf9a5e', 0.6);
      rock(ox * 2.3, -oz * 2.25, 0.2, '#c98f58', 0.6);
      rock(-ox * 0.1, oz * 2.35, 0.14, '#d8a468', 0.6);
      const bark = tone('#6a4628');
      const tx = ox * 1.75;
      const tz = oz * 1.6;
      batch.add(plain, new CylinderGeometry(0.05, 0.085, 0.75, 8), at(tx, F + 0.36, tz, 1, 1, 1, 0, 0, ox * 0.12), bark);
      batch.add(plain, new CylinderGeometry(0.03, 0.045, 0.5, 6), at(tx - ox * 0.2, F + 0.82, tz, 1, 1, 1, 0, 0, ox * 0.75), bark);
      batch.add(plain, new CylinderGeometry(0.03, 0.045, 0.45, 6), at(tx + ox * 0.12, F + 0.86, tz - oz * 0.12, 1, 1, 1, oz * 0.5, 0, -ox * 0.5), bark);
      const leafSet = T.set('moss', 1024);
      const leafMat = pbr(leafSet, { vertexColors: true });
      const canopy = new SphereGeometry(1, 18, 10);
      batch.add(leafMat, canopy, at(tx - ox * 0.3, F + 1.06, tz, 0.62, 0.13, 0.55), tone('#c9d67a'));
      batch.add(leafMat, canopy, at(tx + ox * 0.22, F + 1.12, tz - oz * 0.2, 0.5, 0.11, 0.46), tone('#b4c868'));
      batch.add(leafMat, canopy, at(tx - ox * 0.05, F + 1.2, tz + oz * 0.12, 0.36, 0.09, 0.34), tone('#d6dc86'));
      // dry shrubs
      const spike = new ConeGeometry(0.02, 0.3, 5);
      for (let b = 0; b < 4; b++) {
        const bx = rr(-2.3, 2.3);
        const bz = rr(-2.3, 2.3);
        if (!clearOf(bx, bz, 0.85)) continue;
        for (let i = 0; i < 7; i++) batch.add(plain, spike, at(bx, F + 0.12, bz, 1, 1, 1, rr(-0.7, 0.7), 0, rr(-0.7, 0.7)), tone(i % 2 ? '#a8843c' : '#8a6a30'));
      }
      this.grass(yard, { count: hi ? 1300 : 560, color: tone('#f0c94a'), tip: tone('#fff0a8'), height: 0.38, spread: 2.55, clearOf, amp: 0.3, speed: 2.1 });
      this.ambient.push({ kind: 'dust', x: wx, z: wz, rate: 1.4 });
    } else if (kind === 'sky') {
      floor(T.set('ground', 1024), '#c8735c');
      for (const [sx, sz] of spots) batch.add(rockMat, rocks[0], at(sx, F + 0.02, sz, 0.62, 0.09, 0.62, 0, r() * TAU, 0), tone('#d0584a'));
      // crimson spires stacked in the outer corner, and boulders along the far edges
      const spire = (x, z, s, h) => {
        let y = F;
        for (let i = 0; i < h; i++) {
          const k = s * (1 - i * 0.2);
          batch.add(rockMat, rocks[i % 3], at(x + rr(-0.05, 0.05), y + k * 0.42, z + rr(-0.05, 0.05), k, k * rr(0.75, 0.95), k, 0, r() * TAU, rr(-0.08, 0.08)), tone(i % 2 ? '#b8392f' : '#cf4a3a'));
          y += k * 0.72;
        }
        return y;
      };
      const top = spire(ox * 2.0, oz * 2.05, 0.52, 3);
      spire(ox * 1.25, oz * 2.3, 0.34, 2);
      spire(ox * 2.3, oz * 1.2, 0.3, 2);
      spire(-ox * 2.2, oz * 2.25, 0.3, 2);
      spire(ox * 2.25, -oz * 2.2, 0.26, 1);
      rock(-ox * 0.4, oz * 2.38, 0.16, '#b8392f', 0.7);
      rock(ox * 2.4, -oz * 0.5, 0.15, '#cf4a3a', 0.7);
      rock(-ox * 2.35, -oz * 2.3, 0.18, '#a8342c', 0.6);
      // a nest with two eggs on the tallest spire
      batch.add(plain, new TorusGeometry(0.13, 0.045, 8, 18), at(ox * 2.0, top + 0.01, oz * 2.05, 1, 1, 1, PI / 2, 0, 0), tone('#8a6a40'));
      const egg = new SphereGeometry(1, 12, 10);
      batch.add(plain, egg, at(ox * 2.0 - 0.04, top + 0.05, oz * 2.05, 0.045, 0.06, 0.045), tone('#f4ede0'));
      batch.add(plain, egg, at(ox * 2.0 + 0.05, top + 0.05, oz * 2.05 + 0.02, 0.045, 0.06, 0.045), tone('#e9f1f4'));
      this.grass(yard, { count: hi ? 260 : 120, color: tone('#b8744a'), tip: tone('#f0c090'), height: 0.2, spread: 2.5, clearOf, amp: 0.45, speed: 3.4 });
      // mist drifting across on the wind
      const mistMat = new MeshBasicMaterial({ map: softTexture(), color: tone('#ffe9e4'), transparent: true, opacity: 0.2, depthWrite: false });
      const mistGeo = new PlaneGeometry(1, 1);
      mistGeo.rotateX(-PI / 2);
      for (let i = 0; i < (hi ? 7 : 4); i++) {
        const m = new Mesh(mistGeo, mistMat);
        m.scale.set(rr(1.8, 3), 1, rr(1, 1.7));
        m.position.set(rr(-2.4, 2.4), F + rr(0.2, 0.75), rr(-2.2, 2.2));
        m.renderOrder = 10;
        yard.add(m);
        this.drift.push({ m, kind: 'mist', v: rr(0.18, 0.4), y: m.position.y, ph: r() * TAU });
      }
      this.ambient.push({ kind: 'wind', x: wx, z: wz, rate: 0.5 });
    } else {
      // foliage: a lily pond with mossy banks in the corners
      water({ deep: '#0e4a3c', shallow: '#48b98a', bed: '#8fae6a', caustic: 0.45, clear: 0.5 });
      const mossSet = T.set('moss', 1024);
      const mossMat = pbr(mossSet, { vertexColors: true });
      const mound = new SphereGeometry(1, 24, 12);
      for (const [mx, mz, s] of [[ox, oz, 1.25], [-ox, oz, 0.85], [ox, -oz, 0.85], [-ox, -oz, 0.6]]) {
        batch.add(mossMat, mound, at(mx * 2.3, F - 0.02, mz * 2.3, s, 0.26 * s, s, 0, r() * TAU, 0), tone('#ffffff'));
      }
      for (let i = 0; i < 12; i++) {
        const a = r() * TAU;
        const x = cos(a) * 2.45 * rr(0.86, 1.0);
        const z = sin(a) * 2.45 * rr(0.86, 1.0);
        if (abs(x) < 1.5 && abs(z) < 1.5) continue;
        rock(x, z, rr(0.1, 0.2), i % 2 ? '#8f9a84' : '#6f8a68', 0.6);
      }
      // lily pads: a big one under each animal, and small ones that drift
      const padMat = new MeshStandardMaterial({ map: lilyTexture(), roughness: 0.45, vertexColors: true });
      const padShape = new Shape();
      padShape.moveTo(0, 0);
      padShape.absarc(0, 0, 1, 0.22, TAU - 0.22, false);
      padShape.lineTo(0, 0);
      const padGeo = scaleUV(plate(padShape, 0.03, 0.012, 2, 28), 0.5, 0.5, 0.5, 0.5);
      for (const [sx, sz] of spots) batch.add(padMat, padGeo, at(sx, F + 0.014, sz, 0.66, 1, 0.66, 0, r() * TAU, 0), tone('#ffffff'));
      const petal = new SphereGeometry(1, 10, 8);
      for (let i = 0; i < (hi ? 8 : 5); i++) {
        let x = 0;
        let z = 0;
        for (let tries = 0; tries < 12; tries++) {
          x = rr(-2.0, 2.0);
          z = rr(-2.0, 2.0);
          if (clearOf(x, z, 1.0) && Math.hypot(x - ox * 2.3, z - oz * 2.3) > 1.5) break;
        }
        const s = rr(0.2, 0.34);
        const pad = new Group();
        pad.position.set(x, F + 0.016, z);
        pad.rotation.y = r() * TAU;
        const b2 = new Batch();
        b2.add(padMat, padGeo, at(0, 0, 0, s, 1, s), tone(i % 2 ? '#e8ffd8' : '#ffffff'));
        if (i % 2 === 0) {
          // a lotus: two rings of petals around a gold heart
          const pc = tone(i % 4 ? '#ff9ec4' : '#fff4fa');
          for (let ringI = 0; ringI < 2; ringI++) {
            for (let p = 0; p < 7; p++) {
              const a = (p / 7) * TAU + ringI * 0.45;
              const rad = ringI ? 0.05 : 0.1;
              b2.add(plain, petal, at(cos(a) * rad, 0.06 + ringI * 0.035, sin(a) * rad, 0.03, 0.02, 0.075, ringI ? -0.9 : -0.45, -a + PI / 2, 0), pc);
            }
          }
          b2.add(plain, petal, at(0, 0.08, 0, 0.035, 0.03, 0.035), tone('#ffd23f'));
        }
        b2.build(pad);
        yard.add(pad);
        this.drift.push({ m: pad, kind: 'pad', y: pad.position.y, ph: r() * TAU, x, z });
      }
      // mushrooms and ferns on the banks
      for (const [mx, mz] of [[ox * 2.05, oz * 1.55], [ox * 1.6, oz * 2.2], [-ox * 2.2, oz * 2.0]]) {
        batch.add(plain, new CylinderGeometry(0.02, 0.028, 0.14, 8), at(mx, F + 0.3, mz), tone('#f4ead8'));
        batch.add(plain, new SphereGeometry(1, 14, 8, 0, TAU, 0, PI / 2), at(mx, F + 0.36, mz, 0.075, 0.06, 0.075), tone('#e23b3b'));
      }
      this.ferns(yard, [[ox * 2.2, oz * 2.2, 9], [-ox * 2.3, oz * 2.25, 6], [ox * 2.3, -oz * 2.25, 6], [-ox * 2.3, -oz * 2.3, 4]], live);
      this.grass(yard, { count: hi ? 360 : 160, color: tone('#3fae52'), tip: tone('#b6f07a'), height: 0.24, spread: 2.6, clearOf: (x, z) => abs(x) > 1.75 && abs(z) > 1.75 && Math.hypot(abs(x) - 2.3, abs(z) - 2.3) < 0.85, amp: 0.2, speed: 1.6 });
      this.ambient.push({ kind: 'pollen', x: wx, z: wz, rate: 2.2 });
    }
    batch.build(yard);
  }

  /** Swaying blades, scattered where `clearOf(x, z, distance)` allows. */
  grass(yard, o) {
    const blade = new PlaneGeometry(0.075, 1, 1, 4);
    blade.translate(0, 0.5, 0);
    const p = blade.attributes.position;
    for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) * (1 - p.getY(i) * 0.9));
    const mesh = new InstancedMesh(blade, swayMaterial(this.time, { amp: o.amp, speed: o.speed }), o.count);
    const d = new Object3D();
    const r = rand(o.count + 11);
    const c = new Color();
    let n = 0;
    for (let i = 0; i < o.count * 3 && n < o.count; i++) {
      // blades grow in tufts
      const tx = (r() * 2 - 1) * o.spread;
      const tz = (r() * 2 - 1) * o.spread;
      if (!o.clearOf(tx, tz, 0.72)) continue;
      const tuft = 2 + Math.floor(r() * 4);
      for (let j = 0; j < tuft && n < o.count; j++) {
        d.position.set(tx + (r() - 0.5) * 0.16, 0.1, tz + (r() - 0.5) * 0.16);
        d.rotation.set((r() - 0.5) * 0.5, r() * TAU, (r() - 0.5) * 0.5);
        d.scale.set(1 + r() * 0.6, o.height * (0.55 + r() * 0.9), 1);
        d.updateMatrix();
        mesh.setMatrixAt(n, d.matrix);
        mesh.setColorAt(n, c.copy(o.color).lerp(o.tip, r() * 0.6).offsetHSL((r() - 0.5) * 0.03, 0, 0));
        n++;
      }
    }
    mesh.count = n;
    mesh.receiveShadow = true;
    yard.add(mesh);
  }

  /** Reeds with cattail heads, standing in the shallows. */
  reeds(yard, x, z, count, live) {
    const stalk = new CylinderGeometry(0.006, 0.014, 1, 5);
    stalk.translate(0, 0.5, 0);
    const mesh = new InstancedMesh(stalk, swayMaterial(this.time, { amp: 0.16, speed: 1.4 }), count);
    const head = new CylinderGeometry(0.028, 0.028, 0.16, 8);
    const b = new Batch();
    const plain = new MeshStandardMaterial({ roughness: 0.9, vertexColors: true });
    const d = new Object3D();
    const r = rand(count * 3 + 1);
    const c = new Color();
    for (let i = 0; i < count; i++) {
      const px = x + (r() - 0.5) * 0.7;
      const pz = z + (r() - 0.5) * 0.7;
      const h = 0.5 + r() * 0.5;
      d.position.set(px, 0.1, pz);
      d.rotation.set((r() - 0.5) * 0.16, r() * TAU, (r() - 0.5) * 0.16);
      d.scale.set(1, h, 1);
      d.updateMatrix();
      mesh.setMatrixAt(i, d.matrix);
      mesh.setColorAt(i, c.set(live ? '#6fae4a' : '#8a9a84').offsetHSL(0, 0, (r() - 0.5) * 0.12));
      if (i % 3 === 0) b.add(plain, head, at(px, 0.1 + h * 0.78, pz), live ? '#6a4326' : '#777777');
    }
    mesh.castShadow = true;
    yard.add(mesh);
    b.build(yard);
  }

  /** Clumps of fern fronds: textured cards that arch outward and sway. */
  ferns(yard, clumps, live) {
    const total = clumps.reduce((s, c) => s + c[2], 0);
    const frond = new PlaneGeometry(0.3, 1, 1, 6);
    frond.translate(0, 0.5, 0);
    const mesh = new InstancedMesh(frond, swayMaterial(this.time, { amp: 0.1, speed: 1.3, droop: 0.42, map: fernTexture() }), total);
    const d = new Object3D();
    const r = rand(total + 5);
    const c = new Color();
    let n = 0;
    for (const [x, z, count] of clumps) {
      for (let i = 0; i < count; i++) {
        const a = (i / count) * TAU + r() * 0.5;
        d.position.set(x + cos(a) * 0.05, 0.2, z + sin(a) * 0.05);
        d.rotation.set(0, 0, 0);
        d.rotateY(-a + PI / 2);
        d.rotateX(0.55 + r() * 0.45);
        d.scale.set(1, 0.6 + r() * 0.35, 1);
        d.updateMatrix();
        mesh.setMatrixAt(n, d.matrix);
        mesh.setColorAt(n, c.set(live ? '#ffffff' : '#a8a8a8').offsetHSL(0, 0, -r() * 0.12));
        n++;
      }
    }
    mesh.castShadow = true;
    yard.add(mesh);
  }

  update(t, dt, activeCorner) {
    this.time.value = t;
    const k = 0.5 + 0.5 * sin(t * 2.2);
    this.stars.mat.emissiveIntensity = 0.45 + 0.9 * k;
    this.stars.glow.opacity = 0.28 + 0.34 * k;
    this.yardGlow.forEach((g, corner) => {
      g.material.opacity = corner === activeCorner ? 0.3 + 0.3 * sin(t * 4) : 0;
    });
    for (const dft of this.drift) {
      if (dft.kind === 'mist') {
        dft.m.position.x += dft.v * dt;
        if (dft.m.position.x > 2.9) dft.m.position.x = -2.9;
        dft.m.position.y = dft.y + sin(t * 0.5 + dft.ph) * 0.06;
        dft.m.visible = abs(dft.m.position.x) < 2.6;
      } else {
        dft.m.position.y = dft.y + sin(t * 1.3 + dft.ph) * 0.006;
        dft.m.position.x = dft.x + sin(t * 0.25 + dft.ph) * 0.08;
        dft.m.position.z = dft.z + cos(t * 0.2 + dft.ph * 1.3) * 0.08;
        dft.m.rotation.y += dt * 0.06 * sin(dft.ph);
      }
    }
    // ambient life: pollen, dust, spray and wind
    const w = this.world;
    for (const a of this.ambient) {
      a.acc = (a.acc || 0) + dt * a.rate * w.density;
      while (a.acc >= 1) {
        a.acc -= 1;
        const x = a.x + (random() * 2 - 1) * 2.4;
        const z = a.z + (random() * 2 - 1) * 2.4;
        if (a.kind === 'pollen') w.glow.spawn({ x, y: TOP + 0.15 + random() * 0.5, z, vx: (random() - 0.5) * 0.15, vy: 0.08 + random() * 0.12, vz: (random() - 0.5) * 0.15, life: 2.6 + random() * 1.6, s0: 0.05, s1: 0.03, c0: '#fff7a8', c1: '#d8ff9a', a: 0.85 });
        else if (a.kind === 'dust') w.soft.spawn({ x, y: TOP + 0.1 + random() * 0.3, z, vx: 0.2 + random() * 0.2, vy: 0.03, vz: (random() - 0.5) * 0.1, life: 2.2 + random(), s0: 0.05, s1: 0.09, c0: '#fff0c0', c1: '#e8cf8a', a: 0.35 });
        else if (a.kind === 'spray') w.glow.spawn({ x, y: TOP + 0.05, z, vy: 0.5 + random() * 0.5, g: 2.5, life: 0.6, s0: 0.05, s1: 0.02, c0: '#ffffff', c1: '#bfefff', a: 0.8 });
        else w.streaks.spawn(a.x - 2.4, TOP + 0.3 + random() * 0.7, z, 1, 0, { color: '#fff0ee', len: 1.0 + random(), w: 0.025, life: 0.9, a: 0.3, vx: 3.2 });
      }
    }
  }

  dispose() {
    this.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material && o.material.dispose) o.material.dispose();
    });
  }
}
