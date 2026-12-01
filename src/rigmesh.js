// Turns an animal built from dozens of small meshes into a few skinned meshes.
//
// The builders in animals.js assemble each animal from rounded parts hung on a
// tree of groups, and animate it by turning those groups. Drawn as they are,
// sixteen animals cost several hundred draw calls a frame. Here every object of
// that tree becomes a bone of one skeleton, the parts are merged by material,
// and each vertex follows its own part rigidly. The animation code is untouched
// (it still turns the same groups) but an animal now draws in two to four calls.
import { SkinnedMesh, Skeleton, BufferAttribute, Matrix4, Color } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const KEEP = ['position', 'normal', 'uv', 'color', 'skinIndex', 'skinWeight'];

/**
 * `classify(mesh)` says what a part is drawn with: { material, color } where
 * `color` becomes the part's vertex colour. Returns the skinned meshes, already
 * added to `root`; the source meshes stay in the tree as bones but are hidden.
 */
export function compileRig(root, classify) {
  root.updateMatrixWorld(true);
  const bones = [];
  const index = new Map();
  root.traverse((o) => {
    index.set(o, bones.length);
    bones.push(o);
  });
  const toRoot = new Matrix4().copy(root.matrixWorld).invert();
  const m = new Matrix4();
  const col = new Color();
  const buckets = new Map();
  const sources = [];
  root.traverse((o) => {
    if (!o.isMesh) return;
    sources.push(o);
    const { material, color } = classify(o);
    const g = o.geometry.clone();
    g.applyMatrix4(m.multiplyMatrices(toRoot, o.matrixWorld));
    const n = g.attributes.position.count;
    if (!g.index) {
      const idx = new Uint32Array(n);
      for (let i = 0; i < n; i++) idx[i] = i;
      g.setIndex(new BufferAttribute(idx, 1));
    } else if (!(g.index.array instanceof Uint32Array)) {
      g.setIndex(new BufferAttribute(new Uint32Array(g.index.array), 1));
    }
    if (m.determinant() < 0) {
      // a mirrored part (a left wing made from the right one): turn its triangles back to face outward
      const idx = g.index.array;
      for (let i = 0; i < idx.length; i += 3) {
        const t = idx[i];
        idx[i] = idx[i + 2];
        idx[i + 2] = t;
      }
    }
    col.set(color);
    const c = new Float32Array(n * 3);
    const si = new Uint16Array(n * 4);
    const sw = new Float32Array(n * 4);
    const b = index.get(o);
    for (let i = 0; i < n; i++) {
      c[i * 3] = col.r;
      c[i * 3 + 1] = col.g;
      c[i * 3 + 2] = col.b;
      si[i * 4] = b;
      sw[i * 4] = 1;
    }
    g.setAttribute('color', new BufferAttribute(c, 3));
    g.setAttribute('skinIndex', new BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new BufferAttribute(sw, 4));
    if (!g.attributes.uv) g.setAttribute('uv', new BufferAttribute(new Float32Array(n * 2), 2));
    for (const name of Object.keys(g.attributes)) if (!KEEP.includes(name)) g.deleteAttribute(name);
    if (!buckets.has(material)) buckets.set(material, []);
    buckets.get(material).push(g);
  });
  const skeleton = new Skeleton(bones);
  const meshes = [];
  for (const [material, list] of buckets) {
    const merged = mergeGeometries(list, false);
    for (const g of list) g.dispose();
    if (!merged) continue;
    const sm = new SkinnedMesh(merged, material);
    sm.frustumCulled = false; // the bones move it; its own bounds mean nothing
    sm.castShadow = !material.transparent;
    sm.receiveShadow = false;
    meshes.push(sm);
  }
  // the parts themselves are no longer drawn, only followed
  for (const o of sources) o.visible = false;
  for (const sm of meshes) {
    root.add(sm);
    sm.updateMatrixWorld(true);
    sm.bind(skeleton, sm.matrixWorld);
  }
  return { meshes, skeleton };
}
