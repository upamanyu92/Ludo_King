// Dev lab: the .glb animals against the code-built ones, in the same poses. Driven by tools/glb_anim.py.
import * as T from 'three';
import { TexGen } from '../src/texgen.js';
import { makeEnvironment } from '../src/env.js';
import { buildAnimal, configureAnimals, ANIMALS } from '../src/animals.js';
import { Models } from '../src/models.js';
import { tierFor } from '../src/gait.js';

const W = 1600, H = 900;
const canvas = document.getElementById('c');
const gl = new T.WebGLRenderer({ canvas, antialias: true });
gl.setSize(W, H, false);
gl.outputColorSpace = T.SRGBColorSpace;
gl.toneMapping = T.ACESFilmicToneMapping;
const scene = new T.Scene();
scene.background = new T.Color('#3a4a44');
scene.environment = makeEnvironment(gl);
scene.environmentIntensity = 0.35;
const sun = new T.DirectionalLight(0xfff0d8, 2.4); sun.position.set(-3, 6, 4); scene.add(sun);
const cam = new T.PerspectiveCamera(26, W / H, 0.1, 50);
const tex = new TexGen(gl, 1);
const models = new Models();
const ids = ['lion', 'macaw', 'dolphin', 'frog'];
const specs = Object.fromEntries(ids.map((i) => [i, ANIMALS[i]]));

const base = { t: 1.3, amt: 0, speed: 0, mode: 'walk', ph: 0, lift: 0, turn: 0, dance: 0, danceT: 0, dm: 0, mood: 'idle' };
function gait(spec, dice, ph) {
  const t = tierFor(dice, spec.fast, spec.base);
  return { ...base, amt: 1, speed: t.speed, mode: t.mode, ph };
}
const STATES = {
  idle: () => base,
  walk: (spec) => gait(spec, 2, 2.1),
  sprint: (spec) => gait(spec, 6, 2.1),
  dance: () => ({ ...base, mood: 'cheer', dance: 1, danceT: 0.45, dm: 1 }),
};

window.run = async () => {
  await models.load(specs);
  const out = [];
  const names = Object.keys(STATES);
  scene.children.filter((o) => o.userData.tmp).forEach((o) => scene.remove(o));
  gl.setClearColor(0x000000, 0);
  gl.autoClear = false;
  gl.clear();
  ids.forEach((id, r) => {
    [false, true].forEach((glb, side) => {
      configureAnimals({ tex, detail: 1, models: glb ? models : null });
      names.forEach((n, c) => {
        const rig = buildAnimal(id);
        const g = new T.Group(); g.add(rig.root); g.rotation.y = 0.9;
        rig.update(STATES[n](rig.spec), 0.016);
        rig.update(STATES[n](rig.spec), 0.016);
        scene.add(g);
        const cw = W / (names.length * 2), ch = H / ids.length;
        const x = (c * 2 + side) * cw, y = H - (r + 1) * ch;
        gl.setViewport(x, y, cw, ch); gl.setScissor(x, y, cw, ch); gl.setScissorTest(true);
        const f = rig.spec.shot || { y: 0.3, d: 2.4, h: 0.4 };
        cam.position.set(0.7, f.y + 0.7, f.d * 1.5); cam.lookAt(0, f.h * 0.8, 0);
        cam.aspect = cw / ch; cam.updateProjectionMatrix();
        gl.render(scene, cam);
        scene.remove(g);
        if (rig.dispose) rig.dispose();
      });
    });
  });
  return models.size;
};
