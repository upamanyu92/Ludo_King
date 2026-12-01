// PBR texture sets, baked on the GPU when the 3D world starts.
//
// Nothing is downloaded: every map is a small fragment shader rendered once
// into a render target with mipmaps. A set is { map, normalMap, ormMap }:
//   map        albedo (sRGB)
//   normalMap  tangent-space normals, from the same height field as the albedo
//   ormMap     ambient occlusion (R), roughness (G), metalness (B): the layout
//              three.js reads aoMap, roughnessMap and metalnessMap from
//
// Flat kinds (wood, stone, gold, ground, moss) tile in both directions. Skin
// kinds are painted in 3D on the unit sphere and unwrapped with the same
// mapping SphereGeometry uses, so stripes, spots and scutes wrap an animal's
// rounded parts without seams.
import {
  WebGLRenderTarget, ShaderMaterial, RepeatWrapping, ClampToEdgeWrapping, LinearMipmapLinearFilter, LinearFilter,
  SRGBColorSpace, NoColorSpace, Vector2,
} from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

const LIB = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform int uOut; uniform vec2 uTexel; uniform float uBump;
#define TAU 6.2831853
#define PI 3.14159265
#define RGB(r,g,b) pow(vec3(r,g,b)/255.0, vec3(2.2))
// smoothstep that is also defined when the first edge is the larger one (the built-in is not)
float sst(float a, float b, float x){ float t = clamp((x-a)/(b-a), 0., 1.); return t*t*(3.-2.*t); }
float hash21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
vec2 hash22(vec2 p){ float n = hash21(p); return vec2(n, hash21(p + n + 17.17)); }
float hash31(vec3 p){ p = fract(p*vec3(.1031,.1030,.0973)); p += dot(p, p.yxz+33.33); return fract((p.x+p.y)*p.z); }
vec3 hash33(vec3 p){ p = fract(p*vec3(.1031,.1030,.0973)); p += dot(p, p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx); }
// value noise that repeats every 'per' cells, so flat textures tile
float pn(vec2 p, vec2 per){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  float a = hash21(mod(i, per)), b = hash21(mod(i+vec2(1,0), per)), c = hash21(mod(i+vec2(0,1), per)), d = hash21(mod(i+vec2(1,1), per));
  return mix(mix(a,b,f.x), mix(c,d,f.x), f.y); }
float pfbm(vec2 uv, vec2 per){ float s = 0., a = .5; for(int i=0;i<5;i++){ s += a*pn(uv*per, per); per *= 2.; a *= .5; } return s/.97; }
// tiling cell noise: x = distance to the nearest point, y = to the second, z = a random number per cell
vec3 pvor(vec2 p, vec2 per){ vec2 i = floor(p), f = fract(p); float d1 = 9., d2 = 9., id = 0.;
  for(int x=-1;x<=1;x++) for(int y=-1;y<=1;y++){ vec2 g = vec2(x,y); vec2 c = mod(i+g, per); float d = length(g + hash22(c) - f);
    if(d < d1){ d2 = d1; d1 = d; id = hash21(c+3.3); } else if(d < d2) d2 = d; }
  return vec3(d1, d2, id); }
float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(mix(hash31(i),hash31(i+vec3(1,0,0)),f.x), mix(hash31(i+vec3(0,1,0)),hash31(i+vec3(1,1,0)),f.x), f.y),
             mix(mix(hash31(i+vec3(0,0,1)),hash31(i+vec3(1,0,1)),f.x), mix(hash31(i+vec3(0,1,1)),hash31(i+vec3(1,1,1)),f.x), f.y), f.z); }
float fbm3(vec3 p){ float s = 0., a = .5; for(int i=0;i<4;i++){ s += a*n3(p); p = p*2.03+7.1; a *= .5; } return s/.94; }
vec3 vor3(vec3 p){ vec3 i = floor(p), f = fract(p); float d1 = 9., d2 = 9., id = 0.;
  for(int x=-1;x<=1;x++) for(int y=-1;y<=1;y++) for(int z=-1;z<=1;z++){ vec3 g = vec3(x,y,z); float d = length(g + hash33(i+g) - f);
    if(d < d1){ d2 = d1; d1 = d; id = hash31(i+g+3.3); } else if(d < d2) d2 = d; }
  return vec3(d1, d2, id); }
// where a texel of a SphereGeometry sits on the unit sphere (+y up, +z forward)
vec3 sph(vec2 uv){ float ph = uv.x*TAU, th = (1.0-uv.y)*PI; return vec3(-cos(ph)*sin(th), cos(th), sin(ph)*sin(th)); }
`;

const MAIN = /* glsl */ `
void main(){
  float h = H(vUv);
  if (uOut == 1) {
    float hx = H(vUv + vec2(uTexel.x, 0.)), hy = H(vUv + vec2(0., uTexel.y));
    vec3 n = normalize(vec3((h-hx)*uBump, (h-hy)*uBump, 1.0));
    gl_FragColor = vec4(n*.5+.5, 1.); return;
  }
  vec3 col; float rough = .6, metal = 0., ao = 1.;
  S(vUv, h, col, rough, metal, ao);
  gl_FragColor = uOut == 0 ? vec4(col, 1.) : vec4(ao, rough, metal, 1.);
}`;

// Each kind: H(uv) is the height (0..1) and S() the surface. `bump` scales the normals.
const KINDS = {
  // long planks with grooves between them: the tabletop
  planks: { bump: 5, glsl: /* glsl */ `
    float grain(vec2 q){ return .5*pn(q*vec2(6.,96.), vec2(6.,96.)) + .3*pn(q*vec2(12.,256.), vec2(12.,256.)) + .2*pn(q*vec2(24.,512.), vec2(24.,512.)); }
    vec4 plank(vec2 uv){ float py = uv.y*5.; float id = floor(py), fy = fract(py); float off = hash21(vec2(id, 7.));
      vec2 q = vec2(uv.x + off, uv.y); float fx = fract(q.x*2.);
      float gap = sst(.0,.02,fy)*sst(1.,.98,fy)*sst(.0,.003,fx)*sst(1.,.997,fx);
      return vec4(q, gap, hash21(vec2(id, floor(q.x*2.)))); }
    float H(vec2 uv){ vec4 k = plank(uv); float w = pn(k.xy*vec2(3.,10.), vec2(3.,10.));
      float rings = .5+.5*sin(TAU*(uv.y*15. + w*2.4)); return (.5 + .32*grain(k.xy) + .12*rings) * mix(.2, 1., k.z); }
    void S(vec2 uv, float h, out vec3 col, out float rough, out float metal, out float ao){ vec4 k = plank(uv);
      float g = grain(k.xy); float w = pn(k.xy*vec2(3.,10.), vec2(3.,10.)); float rings = .5+.5*sin(TAU*(uv.y*15. + w*2.4));
      col = mix(RGB(118,74,42), RGB(196,142,86), clamp(g*.75 + rings*.3, 0., 1.)) * (.82 + .32*k.w);
      col *= mix(.35, 1., k.z); rough = .38 + .3*(1.-g); metal = 0.; ao = mix(.45, 1., k.z); }` },
  // one continuous board of fine-grained hardwood: the frame
  wood: { bump: 4, glsl: /* glsl */ `
    float grain(vec2 q){ return .5*pn(q*vec2(4.,64.), vec2(4.,64.)) + .3*pn(q*vec2(8.,192.), vec2(8.,192.)) + .2*pn(q*vec2(16.,512.), vec2(16.,512.)); }
    float fig(vec2 uv){ float w = pn(uv*vec2(2.,6.), vec2(2.,6.)); return .5+.5*sin(TAU*(uv.y*7. + w*3.)); }
    float H(vec2 uv){ return .5 + .34*grain(uv) + .12*fig(uv); }
    void S(vec2 uv, float h, out vec3 col, out float rough, out float metal, out float ao){ float g = grain(uv), f = fig(uv);
      col = mix(RGB(150,96,56), RGB(226,170,108), clamp(g*.7 + f*.35, 0., 1.)); rough = .3 + .3*(1.-g); metal = 0.; ao = .85 + .15*g; }` },
  // honed stone for the tiles; nearly white, so each tile's own colour tints it
  stone: { bump: 3, glsl: /* glsl */ `
    float pit(vec2 uv){ return sst(.2, .0, pvor(uv*56., vec2(56.)).x) * step(.6, pvor(uv*56., vec2(56.)).z); }
    float H(vec2 uv){ return .62 + .3*pfbm(uv, vec2(10.)) - .3*pit(uv); }
    void S(vec2 uv, float h, out vec3 col, out float rough, out float metal, out float ao){ float f = pfbm(uv, vec2(6.));
      float v = abs(sin(PI*(uv.x*3. + uv.y*2. + pfbm(uv, vec2(4.))*2.6))); float vein = sst(.07, .0, v) * sst(.35, .6, pfbm(uv+.37, vec2(3.)));
      float sp = pn(uv*220., vec2(220.));
      col = vec3(.9 + .1*f) * (.96 + .08*sp); col = mix(col, vec3(.66,.64,.62), vein*.55); col *= 1. - .25*pit(uv);
      rough = .32 + .22*f + .2*pit(uv); metal = 0.; ao = 1. - .45*pit(uv); }` },
  // brushed gold for the inlays
  gold: { bump: 2.2, glsl: /* glsl */ `
    float br(vec2 uv){ return .55*pn(uv*vec2(6.,300.), vec2(6.,300.)) + .45*pn(uv*vec2(14.,700.), vec2(14.,700.)); }
    float H(vec2 uv){ return br(uv); }
    void S(vec2 uv, float h, out vec3 col, out float rough, out float metal, out float ao){
      col = mix(RGB(232,170,60), RGB(255,226,140), h); rough = .2 + .22*h; metal = 1.; ao = 1.; }` },
  // dry cracked earth with pebbles; pale, so it can be tinted gold or red
  ground: { bump: 6, glsl: /* glsl */ `
    float crack(vec2 uv){ vec3 v = pvor(uv*6. + .15*pfbm(uv, vec2(8.)), vec2(6.)); return sst(.0, .05, v.y - v.x); }
    float peb(vec2 uv){ vec3 v = pvor(uv*34., vec2(34.)); return sst(.3, .05, v.x) * step(.72, v.z); }
    float H(vec2 uv){ return (.45 + .35*pfbm(uv, vec2(8.))) * mix(.35, 1., crack(uv)) + .35*peb(uv); }
    void S(vec2 uv, float h, out vec3 col, out float rough, out float metal, out float ao){ float f = pfbm(uv, vec2(5.)); float c = crack(uv), p = peb(uv);
      col = mix(vec3(.72,.66,.56), vec3(.98,.94,.84), f) * mix(.55, 1., c); col = mix(col, vec3(.78,.76,.74) * (.8 + .4*hash21(floor(uv*34.))), p);
      col *= .93 + .14*pn(uv*180., vec2(180.)); rough = .92 - .2*p; metal = 0.; ao = mix(.55, 1., c); }` },
  // clumpy moss
  moss: { bump: 7, glsl: /* glsl */ `
    float clump(vec2 uv){ return 1. - pvor(uv*26. + .3*pfbm(uv, vec2(9.)), vec2(26.)).x; }
    float H(vec2 uv){ return .3*pfbm(uv, vec2(5.)) + .5*clump(uv) + .2*pn(uv*150., vec2(150.)); }
    void S(vec2 uv, float h, out vec3 col, out float rough, out float metal, out float ao){ float f = pfbm(uv, vec2(4.)); float c = clump(uv);
      col = mix(RGB(34,92,40), RGB(96,170,62), clamp(c*.8 + f*.4 - .2, 0., 1.)); col = mix(col, RGB(170,196,84), sst(.8, .98, pn(uv*90., vec2(90.)))*.6);
      col = mix(col, RGB(40,70,36), sst(.55, .3, f)*.5); rough = .95; metal = 0.; ao = .55 + .45*c; }` },
  // ---- skins on the sphere ----
  // soft fur: only light and dark strands, the animal's own colours show through
  fur: { sphere: true, bump: 3.2, glsl: /* glsl */ `
    float H(vec2 uv){ vec3 p = sph(uv); vec3 q = vec3(p.x*52., p.y*52. + p.z*9., p.z*8.); return .6*n3(q) + .4*n3(q*2.3+3.); }
    void S(vec2 uv, float h, out vec3 col, out float rough, out float metal, out float ao){ vec3 p = sph(uv);
      col = vec3(.8 + .3*h) * (.93 + .12*n3(p*4.)); rough = .86; metal = 0.; ao = .75 + .25*h; }` },
  tiger: { sphere: true, bump: 3, glsl: /* glsl */ `
    float H(vec2 uv){ vec3 p = sph(uv); vec3 q = vec3(p.x*52., p.y*52. + p.z*9., p.z*8.); return .6*n3(q) + .4*n3(q*2.3+3.); }
    void S(vec2 uv, float h, out vec3 col, out float rough, out float metal, out float ao){ vec3 p = sph(uv);
      float belly = sst(-.3, -.62, p.y + .12*n3(p*5.));
      vec3 base = mix(mix(RGB(206,98,22), RGB(244,150,48), sst(-.3, .7, p.y)), RGB(252,240,220), belly);
      float w = fbm3(p*2.2)*1.1; float s = sin((p.z*8.5 + w + abs(p.x)*.9)*PI);
      float st = sst(.45 + .35*n3(p*3.+9.), .9, s) * sst(-.75, -.3, p.y);
      col = mix(base, RGB(24,17,14), st) * (.84 + .26*h); rough = .84; metal = 0.; ao = .78 + .22*h; }` },
  cheetah: { sphere: true, bump: 3, glsl: /* glsl */ `
    float H(vec2 uv){ vec3 p = sph(uv); vec3 q = vec3(p.x*52., p.y*52. + p.z*9., p.z*8.); return .6*n3(q) + .4*n3(q*2.3+3.); }
    void S(vec2 uv, float h, out vec3 col, out float rough, out float metal, out float ao){ vec3 p = sph(uv);
      float belly = sst(-.3, -.65, p.y + .1*n3(p*5.));
      vec3 base = mix(mix(RGB(206,146,70), RGB(238,190,112), sst(-.3, .7, p.y)), RGB(250,240,222), belly);
      vec3 v = vor3(p*7.5 + .4*n3(p*3.)); float spot = sst(.27, .2, v.x) * step(.25, v.z) * (1. - belly*.85);
      col = mix(base, RGB(26,20,16), spot) * (.84 + .26*h); rough = .84; metal = 0.; ao = .78 + .22*h; }` },
  // sleek wet skin: dark back, pale belly
  dolphin: { sphere: true, bump: .5, glsl: /* glsl */ `
    float H(vec2 uv){ return fbm3(sph(uv)*9.); }
    void S(vec2 uv, float h, out vec3 col, out float rough, out float metal, out float ao){ vec3 p = sph(uv);
      float b = sst(.15, -.5, p.y + .1*fbm3(p*3.));
      col = mix(mix(RGB(58,92,128), RGB(108,146,178), sst(.9, .0, p.y)), RGB(236,240,244), b) * (.92 + .14*h); rough = .22; metal = 0.; ao = 1.; }` },
  orca: { sphere: true, bump: .5, glsl: /* glsl */ `
    float H(vec2 uv){ return fbm3(sph(uv)*9.); }
    void S(vec2 uv, float h, out vec3 col, out float rough, out float metal, out float ao){ vec3 p = sph(uv);
      float b = sst(-.18, -.3, p.y + .14*fbm3(p*2.4));
      float saddle = sst(.55, .8, p.y) * sst(.1, -.5, p.z) * .35;
      col = mix(mix(RGB(14,16,22), RGB(120,130,142), saddle), RGB(246,248,250), b) * (.94 + .1*h); rough = .18; metal = 0.; ao = 1.; }` },
  manta: { sphere: true, bump: .8, glsl: /* glsl */ `
    float H(vec2 uv){ return fbm3(sph(uv)*14.); }
    void S(vec2 uv, float h, out vec3 col, out float rough, out float metal, out float ao){ vec3 p = sph(uv);
      float b = sst(-.02, -.2, p.y);
      vec3 v = vor3(p*5. + 2.); float fleck = sst(.2, .1, v.x) * step(.6, v.z) * .5;
      vec3 back = mix(RGB(26,44,78), RGB(66,96,140), fbm3(p*2.2)); back = mix(back, RGB(190,208,226), fleck);
      col = mix(back, RGB(240,244,248), b) * (.92 + .14*h); rough = .26; metal = 0.; ao = 1.; }` },
  // turtle shell: scutes with growth rings and dark seams
  shell: { sphere: true, bump: 5, glsl: /* glsl */ `
    vec3 sc(vec3 p){ return vor3(vec3(p.x*2.6, p.y*1.2, p.z*2.6) + 5.); }
    float H(vec2 uv){ vec3 v = sc(sph(uv)); float seam = sst(.0, .09, v.y - v.x);
      return seam * (.55 + .35*(1. - v.x) + .1*sin(v.x*46.)); }
    void S(vec2 uv, float h, out vec3 col, out float rough, out float metal, out float ao){ vec3 p = sph(uv); vec3 v = sc(p);
      float seam = sst(.0, .09, v.y - v.x); float ring = .5 + .5*sin(v.x*46.);
      vec3 a = mix(RGB(60,96,50), RGB(120,150,70), v.z); a = mix(a, RGB(170,160,84), ring*.35*(1. - v.x));
      col = mix(RGB(26,40,24), a, seam); col = mix(col, RGB(226,214,150), sst(-.35, -.6, p.y));
      rough = .3 + .3*ring; metal = 0.; ao = mix(.5, 1., seam); }` },
  // reptile skin: small pale-edged scales; tinted by the animal's colour
  scales: { sphere: true, bump: 4, glsl: /* glsl */ `
    float H(vec2 uv){ vec3 v = vor3(sph(uv)*11.); return sst(.0, .12, v.y - v.x) * (.6 + .4*(1. - v.x)); }
    void S(vec2 uv, float h, out vec3 col, out float rough, out float metal, out float ao){ vec3 v = vor3(sph(uv)*11.);
      float e = sst(.0, .12, v.y - v.x); col = mix(vec3(1.25, 1.25, 1.05), vec3(.72 + .3*v.z), e); rough = .45; metal = 0.; ao = .7 + .3*e; }` },
  // overlapping feathers, like roof tiles; tinted by the bird's colours
  feather: { sphere: true, bump: 4.5, glsl: /* glsl */ `
    vec3 fe(vec2 uv){ vec2 g = vec2(uv.x*30., uv.y*17.); g.x += .5*mod(floor(g.y), 2.); vec2 f = vec2(fract(g.x) - .5, fract(g.y));
      float inside = 1. - sst(.4, .5, length(vec2(f.x, max(0., .42 - f.y)*1.15))); return vec3(f, inside); }
    float H(vec2 uv){ vec3 k = fe(uv); float barb = .5 + .5*sin(abs(k.x)*70. + k.y*30.);
      return mix(.12, 1. - .8*k.y + .06*barb + .12*sst(.05, .0, abs(k.x)), k.z); }
    void S(vec2 uv, float h, out vec3 col, out float rough, out float metal, out float ao){ vec3 k = fe(uv);
      col = vec3(mix(.55, 1.12 - .42*k.y, k.z)); rough = .62; metal = 0.; ao = mix(.5, 1. - .35*k.y, k.z); }` },
  frog: { sphere: true, bump: 3.5, glsl: /* glsl */ `
    float wart(vec3 p){ vec3 v = vor3(p*15.); return sst(.34, .08, v.x) * step(.45, v.z); }
    float H(vec2 uv){ vec3 p = sph(uv); return .4*fbm3(p*8.) + .6*wart(p) * sst(-.3, .1, p.y); }
    void S(vec2 uv, float h, out vec3 col, out float rough, out float metal, out float ao){ vec3 p = sph(uv);
      float belly = sst(-.15, -.5, p.y + .1*n3(p*5.));
      vec3 v = vor3(p*4.6 + 1.5); float spot = sst(.34, .26, v.x) * step(.4, v.z) * (1. - belly);
      vec3 back = mix(RGB(58,150,44), RGB(126,206,70), fbm3(p*3.));
      col = mix(mix(back, RGB(24,84,36), spot*.8), RGB(240,240,196), belly); col *= .92 + .16*wart(p); rough = .16 + .1*belly; metal = 0.; ao = 1.; }` },
  // insect shell: fine grooves and pits; tinted by the insect's colour
  chitin: { sphere: true, bump: 2.5, glsl: /* glsl */ `
    float H(vec2 uv){ vec3 p = sph(uv); float gr = .5 + .5*cos(p.x*58.); float pits = sst(.3, .1, vor3(p*30.).x);
      return .55 + .35*gr*sst(-.2, .3, p.y) - .3*pits; }
    void S(vec2 uv, float h, out vec3 col, out float rough, out float metal, out float ao){ vec3 p = sph(uv);
      float pits = sst(.3, .1, vor3(p*30.).x); col = vec3(.86 + .2*h) * (1. - .25*pits); rough = .2 + .25*pits; metal = 0.; ao = 1. - .3*pits; }` },
  // weathered rock: strata, cracks and grit; grey, so cliffs, pebbles and boulders tint it
  rock: { sphere: true, bump: 6, glsl: /* glsl */ `
    float H(vec2 uv){ vec3 p = sph(uv); vec3 v = vor3(p*3.2 + fbm3(p*2.)); float crack = sst(.0, .07, v.y - v.x);
      float strata = .5 + .5*sin(p.y*26. + fbm3(p*3.)*6.); return (.45 + .3*fbm3(p*7.) + .14*strata) * mix(.3, 1., crack); }
    void S(vec2 uv, float h, out vec3 col, out float rough, out float metal, out float ao){ vec3 p = sph(uv);
      vec3 v = vor3(p*3.2 + fbm3(p*2.)); float crack = sst(.0, .07, v.y - v.x); float strata = .5 + .5*sin(p.y*26. + fbm3(p*3.)*6.);
      col = vec3(.66 + .3*fbm3(p*5.)) * (.85 + .2*strata) * mix(.5, 1., crack) * (.92 + .16*n3(p*60.));
      col = mix(col, col*vec3(.8,.95,.7), sst(.2, .8, p.y)*sst(.5, .7, fbm3(p*4.+3.))*.5);
      rough = .9; metal = 0.; ao = mix(.5, 1., crack); }` },
};

export const TEX_KINDS = Object.keys(KINDS);

const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

export class TexGen {
  /** `gl` is a THREE.WebGLRenderer. `scale` is 1 for full-size maps and 0.5 for half. */
  constructor(gl, scale = 1) {
    this.gl = gl;
    this.scale = scale;
    this.sets = new Map();
    this.quad = new FullScreenQuad(null);
    this.aniso = Math.min(8, gl.capabilities.getMaxAnisotropy());
    this.bytes = 0;
  }

  /** A baked set { map, normalMap, ormMap }. `size` is the width at full scale (sphere skins are half as tall). */
  set(kind, size = 1024, { orm = true } = {}) {
    const hit = this.sets.get(kind);
    if (hit) return hit;
    const def = KINDS[kind];
    if (!def) throw new Error('unknown texture kind ' + kind);
    const w = Math.max(64, Math.round(size * this.scale));
    const h = def.sphere ? w / 2 : w;
    const mat = new ShaderMaterial({
      vertexShader: VS, fragmentShader: LIB + def.glsl + MAIN, depthTest: false, depthWrite: false,
      uniforms: { uOut: { value: 0 }, uTexel: { value: new Vector2(1 / w, 1 / h) }, uBump: { value: def.bump * (w / 512) } },
    });
    this.quad.material = mat;
    const bake = (out, srgb, tw, th) => {
      const rt = new WebGLRenderTarget(tw, th, {
        depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter,
        wrapS: RepeatWrapping, wrapT: def.sphere ? ClampToEdgeWrapping : RepeatWrapping,
        colorSpace: srgb ? SRGBColorSpace : NoColorSpace, anisotropy: this.aniso,
      });
      mat.uniforms.uOut.value = out;
      this.gl.setRenderTarget(rt);
      this.quad.render(this.gl);
      this.bytes += tw * th * 4 * 1.34;
      rt.texture.userData.rt = rt;
      return rt.texture;
    };
    const set = { map: bake(0, true, w, h), normalMap: bake(1, false, w, h), ormMap: orm ? bake(2, false, w / 2, h / 2) : null };
    this.gl.setRenderTarget(null);
    mat.dispose();
    this.sets.set(kind, set);
    return set;
  }

  dispose() {
    for (const s of this.sets.values()) for (const t of [s.map, s.normalMap, s.ormMap]) if (t) t.userData.rt.dispose();
    this.sets.clear();
    this.quad.dispose();
  }
}
