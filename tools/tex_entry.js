// Dev lab: every baked texture set, on a plane or a sphere, under the real lights.
import * as T from 'three';
import { TexGen, TEX_KINDS } from '../src/texgen.js';
import { makeEnvironment } from '../src/env.js';
const canvas = document.getElementById('c');
const gl = new T.WebGLRenderer({ canvas, antialias: true });
gl.setSize(1400, 1000, false);
gl.outputColorSpace = T.SRGBColorSpace;
gl.toneMapping = T.ACESFilmicToneMapping;
const scene = new T.Scene();
scene.background = new T.Color('#30363c');
scene.environment = makeEnvironment(gl);
window.envIsHdri = !!scene.environment.userData.hdri;
const sun = new T.DirectionalLight(0xfff0d8, 2.6); sun.position.set(-4, 8, 6); scene.add(sun);
const cam = new T.PerspectiveCamera(30, 1.4, 0.1, 100); cam.position.set(0, 9, 13); cam.lookAt(0, 0, 0);
const gen = new TexGen(gl, 1);
window.flat = (kind) => {
  // unlit, not tone mapped: what is in the albedo map
  const s = gen.set(kind, 512);
  const sc = new T.Scene(); const m = new T.Mesh(new T.PlaneGeometry(2, 2), new T.MeshBasicMaterial({ map: s.map, toneMapped: false }));
  sc.add(m); const c = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1); gl.render(sc, c);
};
window.sheet = (tint) => {
  const cols = 6;
  TEX_KINDS.forEach((k, i) => {
    const s = gen.set(k, 1024);
    const mat = new T.MeshStandardMaterial({ map: s.map, normalMap: s.normalMap, roughnessMap: s.ormMap, metalnessMap: s.ormMap, aoMap: s.ormMap, roughness: 1, metalness: 1, color: tint && i > 6 ? tint : '#ffffff' });
    const sphere = i > 5;
    const mesh = new T.Mesh(sphere ? new T.SphereGeometry(0.9, 48, 32) : new T.PlaneGeometry(1.9, 1.9), mat);
    if (!sphere) mesh.rotation.x = -Math.PI / 2;
    else { mesh.scale.set(0.8, 0.75, 1.15); mesh.rotation.y = 0.6; }
    mesh.position.set((i % cols - (cols - 1) / 2) * 2.2, sphere ? 0.7 : 0, (Math.floor(i / cols) - 1) * 2.4);
    scene.add(mesh);
  });
  gl.render(scene, cam);
  return gen.bytes;
};
window.ready = true;
