// The post-processing stack of the 3D world.
//
//   scene (linear HDR, half-float) -> bloom -> tone mapping + sRGB -> finish
//
// "finish" is one pass that does three small jobs: FXAA anti-aliasing, a light
// vignette, and a soft fade at the edges of the picture so the tabletop melts
// into the 2D backdrop behind it instead of ending in a hard rectangle.
import { Vector2, Vector4 } from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

const FinishShader = {
  uniforms: {
    tDiffuse: { value: null },
    uPx: { value: new Vector2(1 / 512, 1 / 512) }, // one texel of the input
    uVignette: { value: 0.3 },
    uFade: { value: new Vector4(0.05, 0.05, 0.05, 0.05) }, // left, right, bottom, top (fractions of the picture)
    uAA: { value: 1 },
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: /* glsl */ `
    precision highp float;
    uniform sampler2D tDiffuse; uniform vec2 uPx; uniform float uVignette; uniform vec4 uFade; uniform float uAA;
    varying vec2 vUv;
    float luma(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
    // FXAA, the short five-tap form: find the edge direction from the corner lumas and blur along it
    vec3 fxaa(){
      vec3 m = texture2D(tDiffuse, vUv).rgb;
      if (uAA < 0.5) return m;
      float lNW = luma(texture2D(tDiffuse, vUv + vec2(-1., -1.)*uPx).rgb), lNE = luma(texture2D(tDiffuse, vUv + vec2(1., -1.)*uPx).rgb);
      float lSW = luma(texture2D(tDiffuse, vUv + vec2(-1., 1.)*uPx).rgb), lSE = luma(texture2D(tDiffuse, vUv + vec2(1., 1.)*uPx).rgb);
      float lM = luma(m);
      float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE))), lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
      vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), (lNW + lSW) - (lNE + lSE));
      float reduce = max((lNW + lNE + lSW + lSE) * 0.03125, 0.0078125);
      dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + reduce), -8., 8.) * uPx;
      vec3 a = 0.5 * (texture2D(tDiffuse, vUv + dir*(1./3. - .5)).rgb + texture2D(tDiffuse, vUv + dir*(2./3. - .5)).rgb);
      vec3 b = a*0.5 + 0.25 * (texture2D(tDiffuse, vUv - dir*.5).rgb + texture2D(tDiffuse, vUv + dir*.5).rgb);
      float lB = luma(b);
      return (lB < lMin || lB > lMax) ? a : b;
    }
    void main(){
      vec3 c = fxaa();
      vec2 q = vUv - 0.5;
      c *= 1.0 - uVignette * smoothstep(0.18, 0.62, dot(q, q));
      float a = smoothstep(0., uFade.x, vUv.x) * smoothstep(0., uFade.y, 1. - vUv.x) * smoothstep(0., uFade.z, vUv.y) * smoothstep(0., uFade.w, 1. - vUv.y);
      gl_FragColor = vec4(c * a, a); // premultiplied, as the canvas expects
    }`,
};

export class Post {
  constructor(gl, scene, camera) {
    this.gl = gl;
    this.composer = new EffectComposer(gl);
    this.composer.addPass(new RenderPass(scene, camera));
    this.bloom = new UnrealBloomPass(new Vector2(256, 256), 0.45, 0.5, 1.2);
    // One glint off the water can be thousands of times brighter than the picture; left alone, the blur
    // spreads it into a visible square. Cap what the bloom is fed (the picture itself keeps the glint).
    const hp = this.bloom.materialHighPassFilter;
    hp.fragmentShader = hp.fragmentShader.replace('texture2D( tDiffuse, vUv )', 'min( texture2D( tDiffuse, vUv ), vec4( 4.0 ) )');
    hp.needsUpdate = true;
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.finish = new ShaderPass(FinishShader);
    this.composer.addPass(this.finish);
    this.w = 0;
    this.h = 0;
  }

  /** Size of the internal picture, which may be smaller than the canvas (dynamic resolution). */
  setSize(w, h) {
    w = Math.max(32, Math.round(w));
    h = Math.max(32, Math.round(h));
    if (w === this.w && h === this.h) return;
    this.w = w;
    this.h = h;
    this.composer.setSize(w, h);
    this.finish.uniforms.uPx.value.set(1 / w, 1 / h);
  }

  /** How far the picture fades at each edge, as fractions of its width and height. */
  setFade(left, right, bottom, top) {
    this.finish.uniforms.uFade.value.set(left, right, bottom, top);
  }

  set bloomOn(on) {
    this.bloom.enabled = on;
  }

  render(dt) {
    this.composer.render(dt);
  }

  dispose() {
    this.composer.dispose();
  }
}
