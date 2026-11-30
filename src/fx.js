// Particles, shock rings, floating words and confetti. All positions are in
// CSS pixels on the main canvas.

import { TAU, rand, pick, ease, clamp } from './util.js';

const sprites = new Map();

/** A soft round glow in one colour, cached as a small bitmap. */
function glowSprite(color) {
  let s = sprites.get(color);
  if (s) return s;
  s = document.createElement('canvas');
  s.width = s.height = 64;
  const g = s.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.25, color);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.globalAlpha = 1;
  g.fillStyle = grad;
  g.beginPath();
  g.arc(32, 32, 32, 0, TAU);
  g.fill();
  // fade the outer colour stop smoothly
  g.globalCompositeOperation = 'destination-in';
  const fade = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  fade.addColorStop(0, 'rgba(0,0,0,1)');
  fade.addColorStop(0.3, 'rgba(0,0,0,0.75)');
  fade.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = fade;
  g.fillRect(0, 0, 64, 64);
  sprites.set(color, s);
  return s;
}

export class Fx {
  constructor() {
    this.parts = [];
    this.rings = [];
    this.words = [];
    this.lines = [];
    this.flashes = [];
    this.quality = 'high';
    this.additive = true;
  }

  get scale() {
    return this.quality === 'high' ? 1 : 0.35;
  }

  clear() {
    this.parts.length = 0;
    this.rings.length = 0;
    this.words.length = 0;
    this.lines.length = 0;
    this.flashes.length = 0;
  }

  /**
   * Emit particles from a point.
   * shape: 'glow' | 'dot' | 'star' | 'square' | 'coin' | 'bubble' | 'smoke'
   */
  burst(x, y, o = {}) {
    const count = Math.max(1, Math.round((o.count ?? 16) * this.scale));
    const colors = o.colors || ['#ffffff'];
    const [s0, s1] = o.speed || [60, 220];
    const [l0, l1] = o.life || [0.5, 1.0];
    const [z0, z1] = o.size || [3, 7];
    const spread = o.spread ?? TAU;
    const angle = o.angle ?? 0;
    for (let i = 0; i < count; i++) {
      const ang = angle + (Math.random() - 0.5) * spread;
      const sp = rand(s0, s1);
      this.parts.push({
        x: x + rand(-1, 1) * (o.jitter ?? 2),
        y: y + rand(-1, 1) * (o.jitter ?? 2),
        vx: Math.cos(ang) * sp,
        vy: Math.sin(ang) * sp,
        g: o.gravity ?? 260,
        drag: o.drag ?? 1.6,
        life: 0,
        max: rand(l0, l1),
        size: rand(z0, z1),
        rot: rand(TAU),
        vr: rand(-6, 6),
        color: pick(colors),
        shape: o.shape || 'glow',
        grow: o.grow ?? 0,
      });
    }
    if (this.parts.length > 900) this.parts.splice(0, this.parts.length - 900);
  }

  ring(x, y, o = {}) {
    this.rings.push({ x, y, life: 0, max: o.life ?? 0.5, r0: o.r0 ?? 4, r1: o.r1 ?? 60, color: o.color || '#ffffff', width: o.width ?? 4 });
  }

  /**
   * A line that fades out. With `grow` it is drawn from its start to its end in
   * the first part of its life, like a bolt or a thread shooting out.
   */
  line(pts, o = {}) {
    this.lines.push({ pts, life: 0, max: o.life ?? 0.4, color: o.color || '#ffffff', core: o.core || '#ffffff', width: o.width ?? 4, grow: o.grow ?? 0.3, glow: o.glow !== false });
  }

  /** A jagged line from one point to another (lightning, roots). */
  bolt(x1, y1, x2, y2, o = {}) {
    const len = Math.hypot(x2 - x1, y2 - y1) || 1;
    const segs = Math.max(3, Math.round(len / (o.step ?? 22)));
    const nx = -(y2 - y1) / len;
    const ny = (x2 - x1) / len;
    const amp = o.jag ?? 14;
    const pts = [[x1, y1]];
    for (let i = 1; i < segs; i++) {
      const t = i / segs;
      const j = rand(-amp, amp);
      pts.push([x1 + (x2 - x1) * t + nx * j, y1 + (y2 - y1) * t + ny * j]);
    }
    pts.push([x2, y2]);
    this.line(pts, o);
  }

  /** A full-screen colour wash that fades quickly. */
  flash(color, o = {}) {
    if (this.quality !== 'high' && !o.always) return;
    this.flashes.push({ color, life: 0, max: o.life ?? 0.22, alpha: o.alpha ?? 0.7 });
  }

  word(x, y, text, o = {}) {
    this.words.push({
      x, y, text, life: 0, max: o.life ?? 1.1,
      size: o.size ?? 34, font: o.font || 'sans-serif',
      color: o.color || '#ffffff', stroke: o.stroke || '#1d1233',
      rise: o.rise ?? 34, tilt: o.tilt ?? rand(-0.16, 0.16),
    });
  }

  /** Confetti falling across the whole width. */
  confetti(w, colors, count = 90) {
    const n = Math.round(count * this.scale);
    for (let i = 0; i < n; i++) {
      this.parts.push({
        x: rand(w), y: rand(-260, -10),
        vx: rand(-40, 40), vy: rand(80, 220),
        g: 60, drag: 0.4, life: 0, max: rand(2.6, 4.2),
        size: rand(5, 10), rot: rand(TAU), vr: rand(-9, 9),
        color: pick(colors), shape: 'square', grow: 0, sway: rand(2, 5),
      });
    }
  }

  update(dt) {
    const ps = this.parts;
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i];
      p.life += dt;
      if (p.life >= p.max) {
        ps[i] = ps[ps.length - 1];
        ps.pop();
        continue;
      }
      const d = Math.max(0, 1 - p.drag * dt);
      p.vx *= d;
      p.vy = p.vy * d + p.g * dt;
      p.x += p.vx * dt + (p.sway ? Math.sin(p.life * p.sway + p.rot) * 30 * dt : 0);
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      p.size += p.grow * dt;
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life += dt;
      if (r.life >= r.max) this.rings.splice(i, 1);
    }
    for (let i = this.words.length - 1; i >= 0; i--) {
      const w = this.words[i];
      w.life += dt;
      if (w.life >= w.max) this.words.splice(i, 1);
    }
    for (let i = this.lines.length - 1; i >= 0; i--) {
      const l = this.lines[i];
      l.life += dt;
      if (l.life >= l.max) this.lines.splice(i, 1);
    }
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i];
      f.life += dt;
      if (f.life >= f.max) this.flashes.splice(i, 1);
    }
  }

  /** Stroke a polyline from its start up to a fraction (0..1) of its length. */
  strokePath(ctx, pts, frac) {
    let total = 0;
    for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    let left = total * frac;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length && left > 0; i++) {
      const seg = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      if (seg <= left) {
        ctx.lineTo(pts[i][0], pts[i][1]);
        left -= seg;
      } else {
        const t = left / (seg || 1);
        ctx.lineTo(pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t);
        left = 0;
      }
    }
    ctx.stroke();
  }

  draw(ctx, viewW = 0, viewH = 0) {
    // glows first, blended additively on dark themes
    const add = this.additive && this.quality === 'high';
    if (add) ctx.globalCompositeOperation = 'lighter';
    for (const p of this.parts) {
      if (p.shape !== 'glow') continue;
      const k = p.life / p.max;
      const s = p.size * (1 - k * 0.5) * 2.6;
      ctx.globalAlpha = clamp(1 - k * k);
      ctx.drawImage(glowSprite(p.color), p.x - s, p.y - s, s * 2, s * 2);
    }
    ctx.globalCompositeOperation = 'source-over';

    for (const p of this.parts) {
      if (p.shape === 'glow') continue;
      const k = p.life / p.max;
      ctx.globalAlpha = clamp(k > 0.7 ? (1 - k) / 0.3 : 1);
      ctx.fillStyle = p.color;
      switch (p.shape) {
        case 'square': {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.scale(1, Math.cos(p.life * 7 + p.rot));
          ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.66);
          ctx.restore();
          break;
        }
        case 'star': {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          const r = p.size * (1 - k * 0.4);
          ctx.beginPath();
          for (let i = 0; i < 8; i++) {
            const rr = i % 2 ? r * 0.38 : r;
            ctx.lineTo(Math.cos((i * Math.PI) / 4) * rr, Math.sin((i * Math.PI) / 4) * rr);
          }
          ctx.closePath();
          ctx.fill();
          ctx.restore();
          break;
        }
        case 'coin': {
          ctx.beginPath();
          ctx.ellipse(p.x, p.y, p.size, p.size * Math.abs(Math.cos(p.life * 9 + p.rot)) + 0.6, 0, 0, TAU);
          ctx.fill();
          ctx.lineWidth = 1;
          ctx.strokeStyle = 'rgba(90,50,0,0.6)';
          ctx.stroke();
          break;
        }
        case 'bubble': {
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, TAU);
          ctx.globalAlpha *= 0.35;
          ctx.fill();
          ctx.globalAlpha = clamp(1 - k);
          ctx.lineWidth = 1.2;
          ctx.strokeStyle = '#ffffff';
          ctx.stroke();
          break;
        }
        case 'smoke': {
          ctx.globalAlpha = clamp(1 - k) * 0.5;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, TAU);
          ctx.fill();
          break;
        }
        default: {
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * (1 - k * 0.5), 0, TAU);
          ctx.fill();
        }
      }
    }
    ctx.globalAlpha = 1;

    for (const r of this.rings) {
      const k = ease.outCubic(r.life / r.max);
      ctx.globalAlpha = 1 - k;
      ctx.lineWidth = r.width * (1 - k) + 0.5;
      ctx.strokeStyle = r.color;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r0 + (r.r1 - r.r0) * k, 0, TAU);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    for (const l of this.lines) {
      const k = l.life / l.max;
      const frac = l.grow > 0 ? Math.min(1, k / l.grow) : 1;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.globalAlpha = clamp(1 - Math.max(0, (k - l.grow) / (1 - l.grow + 0.001)));
      if (l.glow) {
        ctx.strokeStyle = l.color;
        ctx.globalAlpha *= 0.5;
        ctx.lineWidth = l.width * 2.6;
        this.strokePath(ctx, l.pts, frac);
        ctx.globalAlpha = clamp(1 - Math.max(0, (k - l.grow) / (1 - l.grow + 0.001)));
      }
      ctx.strokeStyle = l.core;
      ctx.lineWidth = l.width;
      this.strokePath(ctx, l.pts, frac);
    }
    ctx.globalAlpha = 1;

    for (const f of this.flashes) {
      const k = f.life / f.max;
      ctx.globalAlpha = clamp(f.alpha * (1 - k) * (1 - k));
      ctx.fillStyle = f.color;
      ctx.fillRect(-20, -20, (viewW || ctx.canvas.width) + 40, (viewH || ctx.canvas.height) + 40);
    }
    ctx.globalAlpha = 1;

    for (const w of this.words) {
      const k = w.life / w.max;
      const pop = k < 0.22 ? ease.outBack(k / 0.22) : 1;
      ctx.save();
      ctx.translate(w.x, w.y - w.rise * ease.out(k));
      ctx.rotate(w.tilt);
      ctx.scale(pop, pop);
      ctx.globalAlpha = k > 0.75 ? (1 - k) / 0.25 : 1;
      ctx.font = `${w.size}px ${w.font}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(4, w.size * 0.2);
      ctx.strokeStyle = w.stroke;
      ctx.strokeText(w.text, 0, 0);
      ctx.fillStyle = w.color;
      ctx.fillText(w.text, 0, 0);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }
}

export { glowSprite };
