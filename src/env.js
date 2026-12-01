// The sky the scene is lit and reflected by: a real HDR photograph (Poly Haven
// "Quarry 01", CC0), built into the bundle and filtered with PMREM so rough and
// glossy materials both pick up believable highlights.
import { DataTexture, RGBAFormat, LinearFilter, LinearSRGBColorSpace, EquirectangularReflectionMapping, PMREMGenerator, Scene, FloatType, HalfFloatType, DataUtils } from 'three';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import hdr from '../assets/env/quarry_01_1k.hdr';

const MAX = 24; // the sun in the photograph is thousands of times brighter than the sky; cap it so glints stay soft

/** A PMREM environment texture for `gl` (a THREE.WebGLRenderer). Falls back to a studio room if the HDR cannot be read. */
export function makeEnvironment(gl) {
  const pm = new PMREMGenerator(gl);
  try {
    const d = new RGBELoader().setDataType(FloatType).parse(hdr.buffer.slice(hdr.byteOffset, hdr.byteOffset + hdr.byteLength));
    const half = new Uint16Array(d.data.length);
    for (let i = 0; i < half.length; i++) half[i] = DataUtils.toHalfFloat(Math.min(d.data[i], MAX));
    const tex = new DataTexture(half, d.width, d.height, RGBAFormat, HalfFloatType);
    tex.colorSpace = LinearSRGBColorSpace;
    tex.minFilter = tex.magFilter = LinearFilter;
    tex.generateMipmaps = false;
    tex.flipY = true;
    tex.mapping = EquirectangularReflectionMapping;
    tex.needsUpdate = true;
    // rendered as a backdrop and blurred a touch, so the sun reflects as a round highlight and not as one square texel
    const sky = new Scene();
    sky.background = tex;
    const env = pm.fromScene(sky, 0.03).texture;
    tex.dispose();
    pm.dispose();
    env.userData.hdri = true;
    return env;
  } catch {
    const env = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    pm.dispose();
    return env;
  }
}
