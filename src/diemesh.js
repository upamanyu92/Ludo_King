// The die itself, shared by the small die in a player's plate (dice3d.js) and
// the big one that rolls across the board (world3d.js): a bevelled ivory cube
// with gold pips. The pips are flat discs carrying a normal map of a shallow
// bowl, so they catch the light as if they were drilled into the faces.
import {
  Group, Mesh, CircleGeometry, MeshPhysicalMaterial, MeshStandardMaterial, Color, Vector3, Quaternion, CanvasTexture, NoColorSpace, SRGBColorSpace,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

// Pip layout on a 3x3 grid.
export const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };

// Which way each value faces. Opposite faces add up to 7, as on a real die.
export const NORMAL = {
  1: new Vector3(0, 0, 1), 6: new Vector3(0, 0, -1), 3: new Vector3(1, 0, 0), 4: new Vector3(-1, 0, 0), 5: new Vector3(0, 1, 0), 2: new Vector3(0, -1, 0),
};
// Two axes spanning each face, to lay the pips out on it.
const FRAME = {
  1: [new Vector3(1, 0, 0), new Vector3(0, -1, 0)], 6: [new Vector3(-1, 0, 0), new Vector3(0, -1, 0)],
  3: [new Vector3(0, 0, -1), new Vector3(0, -1, 0)], 4: [new Vector3(0, 0, 1), new Vector3(0, -1, 0)],
  5: [new Vector3(1, 0, 0), new Vector3(0, 0, 1)], 2: [new Vector3(1, 0, 0), new Vector3(0, 0, -1)],
};

/** The rotation that turns the face showing `v` toward `dir`. */
export function faceQuat(v, dir) {
  return new Quaternion().setFromUnitVectors(NORMAL[v], dir);
}

let maps = null;
function pipMaps() {
  if (maps) return maps;
  const n = 64;
  const mk = () => {
    const c = document.createElement('canvas');
    c.width = c.height = n;
    return c;
  };
  const nc = mk();
  const sc = mk();
  const ng = nc.getContext('2d');
  const sg = sc.getContext('2d');
  const nd = ng.createImageData(n, n);
  const sd = sg.createImageData(n, n);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const dx = ((i + 0.5) / n) * 2 - 1;
      const dy = -(((j + 0.5) / n) * 2 - 1); // the texture's v runs up, the canvas runs down
      const r = Math.min(1, Math.hypot(dx, dy));
      // a bowl: the surface leans toward the middle, more steeply near the rim
      const k = 1.5 * r;
      let nx = -dx * k;
      let ny = -dy * k;
      const l = Math.hypot(nx, ny, 1);
      nx /= l;
      ny /= l;
      const o = (j * n + i) * 4;
      nd.data[o] = (nx * 0.5 + 0.5) * 255;
      nd.data[o + 1] = (ny * 0.5 + 0.5) * 255;
      nd.data[o + 2] = (1 / l) * 255;
      nd.data[o + 3] = 255;
      const shade = 255 * (1 - 0.55 * r ** 3);
      sd.data[o] = sd.data[o + 1] = sd.data[o + 2] = shade;
      sd.data[o + 3] = 255;
    }
  }
  ng.putImageData(nd, 0, 0);
  sg.putImageData(sd, 0, 0);
  const normal = new CanvasTexture(nc);
  normal.colorSpace = NoColorSpace;
  const shadeTex = new CanvasTexture(sc);
  shadeTex.colorSpace = SRGBColorSpace;
  maps = { normal, shade: shadeTex };
  return maps;
}

/** A die one unit across. `segments` rounds the bevel; `look(colours)` paints it. */
export function makeDie(segments = 6) {
  const group = new Group();
  const body = new MeshPhysicalMaterial({ roughness: 0.26, metalness: 0, clearcoat: 0.7, clearcoatRoughness: 0.14 });
  const m = pipMaps();
  const pip = new MeshStandardMaterial({ roughness: 0.3, metalness: 0.85, map: m.shade, normalMap: m.normal, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const cube = new Mesh(new RoundedBoxGeometry(1, 1, 1, segments, 0.14), body);
  cube.castShadow = true;
  group.add(cube);
  const disc = new CircleGeometry(0.095, 28);
  const front = new Vector3(0, 0, 1);
  for (let v = 1; v <= 6; v++) {
    const [u, w] = FRAME[v];
    for (const cell of PIPS[v]) {
      const p = new Mesh(disc, pip);
      p.position.copy(NORMAL[v]).multiplyScalar(0.5005).addScaledVector(u, ((cell % 3) - 1) * 0.27).addScaledVector(w, (Math.floor(cell / 3) - 1) * 0.27);
      p.quaternion.setFromUnitVectors(front, NORMAL[v]);
      group.add(p);
    }
  }
  const glow = new Color('#ffffff');
  return {
    group, body, pip, glow,
    /** Colours from a realm's dice theme: { face, edge, pip, glow }. */
    look(d) {
      body.color.set(d.face);
      body.emissive.set(d.edge);
      body.emissiveIntensity = 0.04;
      pip.color.set(d.pip);
      pip.emissive.set(d.glow);
      glow.set(d.glow);
    },
    /** Pip glow, 0 (resting) to 1 (just landed on a six). */
    setGlow(k) {
      pip.emissiveIntensity = k * 2.2;
    },
  };
}
