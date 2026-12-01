// The small die in a player's plate, in 3D realms: the same ivory die with gold
// pips that rolls across the board (diemesh.js), drawn by three.js into a small
// canvas inside the dice button. It tumbles and settles on the rolled face, and
// a 6 sends out a shockwave ring. If WebGL is not there (or is lost) the CSS
// cube stays.
import {
  WebGLRenderer, Scene, PerspectiveCamera, Mesh, Quaternion, Vector3, Euler, MeshBasicMaterial, RingGeometry, HemisphereLight,
  DirectionalLight, PointLight, SRGBColorSpace, AdditiveBlending, DoubleSide,
} from 'three';
import { makeDie, faceQuat } from './diemesh.js';

const TILT = new Quaternion().setFromEuler(new Euler(0.42, -0.5, 0, 'XYZ')); // looks down on three faces
const FRONT = new Vector3(0, 0, 1);
const ease = (t) => 1 - Math.pow(1 - t, 3);

export class Dice3D {
  static supported() {
    try {
      return !!document.createElement('canvas').getContext('webgl2');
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
    this.scene.add(new HemisphereLight(0xffffff, 0x8d7f6a, 1.5));
    const key = new DirectionalLight(0xfff4e0, 2.8);
    key.position.set(-2, 3, 4);
    this.scene.add(key);
    const rim = new DirectionalLight(0xcfe4ff, 1.2);
    rim.position.set(3, 1, -2);
    this.scene.add(rim);
    this.glowLight = new PointLight(0xffffff, 0, 6, 1.6);
    this.glowLight.position.set(0, 0, 2.2);
    this.scene.add(this.glowLight);
    this.die = makeDie(5);
    this.scene.add(this.die.group);
    this.ringMat = new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, side: DoubleSide });
    this.ring = new Mesh(new RingGeometry(0.8, 1, 56), this.ringMat);
    this.ring.position.z = -0.6;
    this.ring.visible = false;
    this.scene.add(this.ring);
    this.q = TILT.clone().multiply(faceQuat(1, FRONT));
    this.glow = 0.15; // pip glow, 0 to 1
    this.shock = null;
    this.raf = 0;
    this.size = 0;
    this.ok = true;
    // the die moves between plates and the window can turn: redraw whenever the canvas changes size
    if (typeof ResizeObserver !== 'undefined') {
      this.ro = new ResizeObserver(() => this.paint());
      this.ro.observe(this.canvas);
    }
    this.look({ face: '#f8f0dc', edge: '#e0c898', pip: '#b9801f', glow: '#ffd166' });
  }

  /** Colours from the realm's dice theme. */
  look(d) {
    if (!this.ok) return;
    this.die.look(d);
    this.ringMat.color.set(d.glow);
    this.glowLight.color.set(d.glow);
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
    // the ring: a shockwave rolling out from behind the die
    if (this.shock) {
      const k = Math.min(1, (performance.now() - this.shock.t0) / 650);
      this.ring.visible = k < 1;
      this.ring.scale.setScalar(0.8 + (1 - (1 - k) * (1 - k)) * 0.62); // out to the edge of the canvas
      this.ringMat.opacity = Math.min(1, (1 - k) * 1.3) * 0.9;
      this.glow = Math.max(this.glow, 1 - k * 0.7);
      if (k >= 1) this.shock = null;
    } else {
      this.ring.visible = false;
    }
    this.die.setGlow(this.glow);
    this.glowLight.intensity = this.glow * 1.6;
    this.die.group.quaternion.copy(this.q);
    this.gl.render(this.scene, this.cam);
  }

  /** Show `v` without animating. */
  set(v) {
    if (!this.ok) return;
    this.q = TILT.clone().multiply(faceQuat(v, FRONT));
    this.glow = 0.15;
    this.paint();
  }

  /** Tumble and land on `v`. Resolves when it has settled. */
  roll(v, ms) {
    if (!this.ok || this.lost) return Promise.resolve();
    cancelAnimationFrame(this.raf);
    const q0 = this.q.clone();
    const q1 = TILT.clone().multiply(faceQuat(v, FRONT));
    const axis = new Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
    const turns = 2 + Math.floor(Math.random() * 2);
    const spin = new Quaternion();
    const t0 = performance.now();
    return new Promise((resolve) => {
      let landed = false;
      let settled = false;
      const step = () => {
        const k = Math.min(1, (performance.now() - t0) / ms);
        const e = ease(k);
        spin.setFromAxisAngle(axis, (1 - e) * turns * Math.PI * 2);
        this.q.copy(q0).slerp(q1, e).premultiply(spin);
        this.glow = 0.15 + 0.4 * Math.sin(k * Math.PI);
        if (k >= 1 && !landed) {
          landed = true;
          this.q.copy(q1);
          if (v === 6) this.shock = { t0: performance.now() }; // a 6 sends out a shockwave once
        }
        this.paint();
        if (k < 1 || this.shock) this.raf = requestAnimationFrame(step);
        else {
          this.glow = 0.15;
          this.paint();
        }
        if (landed && !settled) {
          settled = true;
          resolve();
        }
      };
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
