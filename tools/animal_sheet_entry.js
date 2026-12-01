// Dev harness: renders every animal in a grid. Bundled by tools/animal_sheet.py.
import { WebGLRenderer, Scene, PerspectiveCamera, DirectionalLight, HemisphereLight, Mesh, PlaneGeometry, MeshStandardMaterial, Color } from 'three';
import { ACESFilmicToneMapping } from 'three';
import { ANIMAL_IDS, buildAnimal, configureAnimals } from '../src/animals.js';
import { TexGen } from '../src/texgen.js';
import { makeEnvironment } from '../src/env.js';

const params = new URLSearchParams(location.search);
const pose = params.get('pose') || 'idle';
const cols = 4, W = 1000, H = 1000;
const canvas = document.getElementById('c');
canvas.width = W; canvas.height = H;
const r = new WebGLRenderer({ canvas, antialias: true });
r.setSize(W, H, false);
r.shadowMap.enabled = true;
r.toneMapping = ACESFilmicToneMapping;
configureAnimals({ tex: new TexGen(r, 1), detail: params.get('detail') === '0' ? 0 : 1 });
r.setScissorTest(true);
const scene = new Scene();
scene.background = new Color(0x2d6a5a);
scene.environment = makeEnvironment(r);
scene.environmentIntensity = 0.35;
const sun = new DirectionalLight(0xfff2d8, 2.4);
sun.position.set(-3, 6, 4);
scene.add(sun, new HemisphereLight(0xbfe8ff, 0x3a5a40, 0.4));
const rimL = new DirectionalLight(0xdcecff, 1.15); rimL.position.set(5, 7, -11); scene.add(rimL);
const floor = new Mesh(new PlaneGeometry(200, 200), new MeshStandardMaterial({ color: 0xe8d9a8 }));
floor.rotation.x = -Math.PI / 2; floor.position.set(20,0,20); scene.add(floor);
const rigs = ANIMAL_IDS.map((id) => { const g = buildAnimal(id); scene.add(g.root); return g; });
const cam = new PerspectiveCamera(30, 1, 0.1, 50);
const S = (t, extra) => Object.assign({ t, amt: 0, speed: 0, mode: 'walk', ph: 0, lift: 0, turn: 0, dance: 0, danceT: 0, dm: 0, mood: 'idle' }, extra);
window.render = (t) => {
  rigs.forEach((g, i) => {
    const sp = g.spec;
    const cx = (i % cols) * 14, cz = Math.floor(i / cols) * 14;
    g.root.position.set(cx, 0, cz);
    g.root.rotation.y = pose === 'side' ? Math.PI / 2 : pose === 'run' ? 0.7 : 0.35;
    let s;
    if (pose === 'idle' || pose === 'side') s = S(t);
    else if (pose === 'walk') s = S(t, { amt: 1, speed: 0.4, mode: sp.base, ph: t * 7, lift: sp.hop ? 0.3 * Math.abs(Math.sin(t * 7)) : 0 });
    else if (pose === 'run') s = S(t, { amt: 1, speed: 1, mode: sp.fast, ph: t * 16, lift: sp.hop ? 0.6 * Math.abs(Math.sin(t * 8)) : 0 });
    else s = S(t, { dance: 1, danceT: t, dm: Math.floor(t / 1.15) % 4 });
    g.update(s, 1 / 60);
    g.root.position.y = (sp.hop ? s.lift : 0);
  });
  r.setClearColor(0x2d6a5a);
  rigs.forEach((g, i) => {
    const x = (i % cols) * (W / cols), y = H - (Math.floor(i / cols) + 1) * (H / 4);
    r.setViewport(x, y, W / cols, H / 4); r.setScissor(x, y, W / cols, H / 4);
    const cx = (i % cols) * 14, cz = Math.floor(i / cols) * 14;
    cam.position.set(cx + 0.2, 1.2, cz + 2.5); cam.lookAt(cx, 0.3, cz); cam.aspect = 1; cam.updateProjectionMatrix();
    r.render(scene, cam);
  });
};
window.ready = true;
