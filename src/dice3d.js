// The 3D die of the Wildlife & Aquatic realm: a rounded cube with glowing pips,
// drawn by three.js into a small canvas that sits inside the dice button. It
// tumbles, bounces and settles on the rolled face, and a 6 sends out a
// shockwave ring. If WebGL is not there (or is lost) the CSS cube stays.
import {
  WebGLRenderer, Scene, PerspectiveCamera, Mesh, Group, Color, Quaternion, Vector3, Euler,
  MeshStandardMaterial, MeshBasicMaterial, CylinderGeometry, RingGeometry, HemisphereLight,
  DirectionalLight, PointLight, SRGBColorSpace, AdditiveBlending, DoubleSide,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

// Pip layout on a 3x3 grid, as in the CSS die.
const PIPS = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

// Which way each value faces. Opposite faces add up to 7, as on a real die.
const NORMAL = {
  1: new Vector3(0, 0, 1),
  6: new Vector3(0, 0, -1),
  3: new Vector3(1, 0, 0),
  4: new Vector3(-1, 0, 0),
  5: new Vector3(0, 1, 0),
  2: new Vector3(0, -1, 0),
};
// Two axes spanning a face, so pips can be laid out on it.
const FRAME = {
  1: [new Vector3(1, 0, 0), new Vector3(0, -1, 0)],
  6: [new Vector3(-1, 0, 0), new Vector3(0, -1, 0)],
  3: [new Vector3(0, 0, -1), new Vector3(0, -1, 0)],
  4: [new Vector3(0, 0, 1), new Vector3(0, -1, 0)],
  5: [new Vector3(1, 0, 0), new Vector3(0, 0, 1)],
  2: [new Vector3(1, 0, 0), new Vector3(0, 0, -1)],
};

const HALF = 0.5; // the cube is 1 unit across
const TILT = new Quaternion().setFromEuler(new Euler(0.42, -0.5, 0, 'XYZ')); // looks down on three faces
const FRONT = new Vector3(0, 0, 1);
const ease = (t) => 1 - Math.pow(1 - t, 3);

export class Dice3D {
  static supported() {
    try {
      const c = document.createElement('canvas');
      return !!(c.getContext('webgl2') || c.getContext('webgl'));
    } catch {
      return false;
    }
  }

  constructor(host) {
    this.host = host; // the element the canvas goes into (the dice body)
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'dice-gl';
    this.canvas.setAttribute('aria-hidden', 'true');
    host.appendChild(this.canvas);
    this.ok = false;
    this.lost = false;
    try {
      this.gl = new WebGLRenderer({ canvas: this.canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
    } catch {
      this.canvas.remove();
      return;
    }
    this.gl.setClearColor(0x000000, 0);
    this.gl.outputColorSpace = SRGBColorSpace;
    this.canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.lost = true;
      this.onLost && this.onLost();
    });
    this.scene = new Scene();
    this.cam = new PerspectiveCamera(30, 1, 0.1, 30);
    this.cam.position.set(0, 0, 5.2);
    this.scene.add(new HemisphereLight(0xffffff, 0x6d7a99, 1.6));
    const key = new DirectionalLight(0xfff4e0, 2.6);
    key.position.set(-2, 3, 4);
    this.scene.add(key);
    this.glowLight = new PointLight(0xffffff, 0, 6, 1.6);
    this.glowLight.position.set(0, 0, 2.2);
    this.scene.add(this.glowLight);

    this.die = new Group();
    this.scene.add(this.die);
    this.bodyMat = new MeshStandardMaterial({ roughness: 0.32, metalness: 0.05 });
    this.pipMat = new MeshStandardMaterial({ roughness: 0.4, metalness: 0 });
    this.body = new Mesh(new RoundedBoxGeometry(1, 1, 1, 5, 0.13), this.bodyMat);
    this.die.add(this.body);
    const pipGeo = new CylinderGeometry(0.085, 0.085, 0.03, 20);
    for (let v = 1; v <= 6; v++) {
      const [u, w] = FRAME[v];
      for (const cell of PIPS[v]) {
        const gx = (cell % 3) - 1;
        const gy = Math.floor(cell / 3) - 1;
        const pip = new Mesh(pipGeo, this.pipMat);
        pip.position.copy(NORMAL[v]).multiplyScalar(HALF + 0.002).addScaledVector(u, gx * 0.27).addScaledVector(w, gy * 0.27);
        pip.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), NORMAL[v]);
        this.die.add(pip);
      }
    }
    this.ringMat = new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, side: DoubleSide });
    this.ring = new Mesh(new RingGeometry(0.8, 1, 56), this.ringMat);
    this.ring.position.z = -0.6;
    this.ring.visible = false;
    this.scene.add(this.ring);

    this.q = TILT.clone().multiply(this.faceQuat(1));
    this.die.quaternion.copy(this.q);
    this.glow = 0.5; // pip glow, 0 to 1
    this.shock = null;
    this.raf = 0;
    this.job = null;
    this.size = 0;
    this.ok = true;
    // the die moves between plates and the window can turn: redraw whenever the canvas changes size
    if (typeof ResizeObserver !== 'undefined') {
      this.ro = new ResizeObserver(() => this.paint());
      this.ro.observe(this.canvas);
    }
    this.look({ face: '#f4f7ff', edge: '#b7c3ff', pip: '#20174f', glow: '#7cf5ff' });
  }

  /** The rotation that turns the face showing `v` toward the camera. */
  faceQuat(v) {
    return new Quaternion().setFromUnitVectors(NORMAL[v], FRONT);
  }

  /** Colours from the realm's dice theme. */
  look(d) {
    if (!this.ok) return;
    this.bodyMat.color = new Color(d.face);
    this.bodyMat.emissive = new Color(d.edge);
    this.bodyMat.emissiveIntensity = 0.06;
    this.pipMat.color = new Color(d.pip);
    this.glowColor = new Color(d.glow);
    this.pipMat.emissive = this.glowColor.clone();
    this.ringMat.color = this.glowColor.clone();
    this.glowLight.color = this.glowColor.clone();
    this.paint();
  }

  /** Keep the canvas sharp at whatever size the dice button is. */
  fit() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const px = Math.max(1, Math.round(this.canvas.clientWidth * dpr));
    if (px === this.size) return;
    this.size = px;
    this.gl.setPixelRatio(1);
    this.gl.setSize(px, px, false);
  }

  /** Draw once with the current pose and glow. */
  paint() {
    if (!this.ok || this.lost) return;
    this.fit();
    if (this.size < 4) return;
    this.pipMat.emissiveIntensity = 0.15 + this.glow * 1.1;
    this.glowLight.intensity = this.glow * 1.6;
    this.die.quaternion.copy(this.q);
    // the ring: a shockwave rolling out from behind the die
    if (this.shock) {
      const k = Math.min(1, (performance.now() - this.shock.t0) / 650);
      this.ring.visible = k < 1;
      this.ring.scale.setScalar(0.8 + (1 - (1 - k) * (1 - k)) * 0.62); // out to the edge of the canvas
      this.ringMat.opacity = Math.min(1, (1 - k) * 1.3) * 0.9;
      this.glow = Math.max(this.glow, 1 - k * 0.5);
      if (k >= 1) this.shock = null;
    } else {
      this.ring.visible = false;
    }
    this.gl.render(this.scene, this.cam);
  }

  /** Show `v` without animating. */
  set(v) {
    if (!this.ok) return;
    this.q = TILT.clone().multiply(this.faceQuat(v));
    this.glow = 0.5;
    this.paint();
  }

  /** Tumble and land on `v`. Resolves when it has settled. */
  roll(v, ms) {
    if (!this.ok || this.lost) return Promise.resolve();
    cancelAnimationFrame(this.raf);
    const q0 = this.q.clone();
    const q1 = TILT.clone().multiply(this.faceQuat(v));
    const axis = new Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
    const turns = 2 + Math.floor(Math.random() * 2);
    const spin = new Quaternion();
    const t0 = performance.now();
    return new Promise((resolve) => {
      const step = () => {
        const k = Math.min(1, (performance.now() - t0) / ms);
        const e = ease(k);
        spin.setFromAxisAngle(axis, (1 - e) * turns * Math.PI * 2);
        this.q.copy(q0).slerp(q1, e).premultiply(spin);
        this.glow = 0.5 + 0.5 * Math.sin(k * Math.PI);
        if (k >= 1 && !landed) {
          landed = true;
          this.q.copy(q1);
          if (v === 6) this.shock = { t0: performance.now() }; // a 6 sends out a shockwave once
        }
        this.paint();
        if (k < 1 || this.shock) this.raf = requestAnimationFrame(step);
        else {
          this.glow = 0.5;
          this.paint();
        }
        if (landed && !settled) {
          settled = true;
          resolve();
        }
      };
      let landed = false;
      let settled = false;
      step();
    });
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    if (this.ro) this.ro.disconnect();
    if (this.ok) this.gl.dispose();
    this.canvas.remove();
    this.ok = false;
  }
}
