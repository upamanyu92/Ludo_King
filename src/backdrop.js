// Animated scenery behind the board. A static layer is painted once per
// theme and size; a handful of moving pieces are drawn on top each frame.

import { TAU, rgba, seeded, rand } from './util.js';
import { glowSprite } from './fx.js';

export class Backdrop {
  constructor() {
    this.layer = document.createElement('canvas');
    this.key = '';
    this.items = [];
    this.shoot = null;
  }

  setup(theme, w, h, dpr) {
    const key = `${theme.id}:${theme.rev || 0}:${w}x${h}@${dpr}`;
    if (key === this.key) return;
    this.key = key;
    this.theme = theme;
    this.w = w;
    this.h = h;
    const scale = Math.min(dpr, 2);
    this.layer.width = Math.max(1, Math.round(w * scale));
    this.layer.height = Math.max(1, Math.round(h * scale));
    const g = this.layer.getContext('2d');
    g.setTransform(scale, 0, 0, scale, 0, 0);
    const sky = g.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, theme.ui.bg[0]);
    sky.addColorStop(1, theme.ui.bg[1]);
    g.fillStyle = sky;
    g.fillRect(0, 0, w, h);
    const rnd = seeded(theme.id.charCodeAt(0) * 31 + 7);
    this.items = [];
    this[theme.look || theme.id](g, w, h, rnd);
  }

  blob(g, x, y, r, color, alpha) {
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, rgba(color, alpha));
    grad.addColorStop(1, rgba(color, 0));
    g.fillStyle = grad;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // ---------------------------------------------------------- space ---
  space(g, w, h, rnd) {
    const R = Math.max(w, h);
    this.blob(g, w * 0.15, h * 0.2, R * 0.5, '#ff4fd8', 0.2);
    this.blob(g, w * 0.9, h * 0.55, R * 0.55, '#3fb6ff', 0.2);
    this.blob(g, w * 0.3, h * 0.95, R * 0.5, '#7c4dff', 0.28);
    for (let i = 0; i < 170; i++) {
      g.fillStyle = rgba('#ffffff', 0.2 + rnd() * 0.6);
      g.beginPath();
      g.arc(rnd() * w, rnd() * h, 0.4 + rnd() * 1.1, 0, TAU);
      g.fill();
    }
    // ringed planet, half off the top-right corner
    const px = w * 0.9;
    const py = h * 0.07;
    const pr = Math.min(w, h) * 0.16;
    const pg = g.createRadialGradient(px - pr * 0.4, py - pr * 0.4, pr * 0.1, px, py, pr);
    pg.addColorStop(0, '#ffb86b');
    pg.addColorStop(1, '#c2478a');
    g.save();
    g.translate(px, py);
    g.rotate(-0.4);
    g.strokeStyle = rgba('#ffe9a8', 0.55);
    g.lineWidth = pr * 0.1;
    g.beginPath();
    g.ellipse(0, 0, pr * 1.7, pr * 0.42, 0, Math.PI, TAU);
    g.stroke();
    g.restore();
    g.fillStyle = pg;
    g.beginPath();
    g.arc(px, py, pr, 0, TAU);
    g.fill();
    g.save();
    g.translate(px, py);
    g.rotate(-0.4);
    g.strokeStyle = rgba('#ffe9a8', 0.8);
    g.lineWidth = pr * 0.1;
    g.beginPath();
    g.ellipse(0, 0, pr * 1.7, pr * 0.42, 0, 0, Math.PI);
    g.stroke();
    g.restore();
    for (let i = 0; i < 34; i++) {
      this.items.push({ x: rnd() * w, y: rnd() * h, r: 3 + rnd() * 6, sp: 0.6 + rnd() * 2.2, ph: rnd() * TAU, color: rnd() < 0.3 ? '#7cf5ff' : '#ffffff' });
    }
  }

  // --------------------------------------------------------- wizard ---
  wizard(g, w, h, rnd) {
    const R = Math.max(w, h);
    this.blob(g, w * 0.2, h * 0.12, R * 0.45, '#ffd36b', 0.16);
    this.blob(g, w * 0.85, h * 0.7, R * 0.5, '#8e5bff', 0.22);
    // moon
    const mr = Math.min(w, h) * 0.11;
    g.fillStyle = '#fff3c4';
    g.beginPath();
    g.arc(w * 0.16, h * 0.1, mr, 0, TAU);
    g.fill();
    g.fillStyle = rgba('#e3cf8a', 0.6);
    g.beginPath();
    g.arc(w * 0.16 - mr * 0.3, h * 0.1 - mr * 0.2, mr * 0.18, 0, TAU);
    g.arc(w * 0.16 + mr * 0.25, h * 0.1 + mr * 0.3, mr * 0.12, 0, TAU);
    g.fill();
    for (let i = 0; i < 90; i++) {
      g.fillStyle = rgba('#ffffff', 0.15 + rnd() * 0.5);
      g.beginPath();
      g.arc(rnd() * w, rnd() * h * 0.8, 0.4 + rnd(), 0, TAU);
      g.fill();
    }
    // castle silhouette
    const base = h;
    g.fillStyle = '#150b2c';
    let x = -10;
    while (x < w + 20) {
      const tw = 22 + rnd() * 30;
      const th = h * (0.05 + rnd() * 0.11);
      g.fillRect(x, base - th, tw, th);
      if (rnd() < 0.6) {
        g.beginPath();
        g.moveTo(x - 3, base - th);
        g.lineTo(x + tw / 2, base - th - tw * (0.8 + rnd() * 0.8));
        g.lineTo(x + tw + 3, base - th);
        g.closePath();
        g.fill();
      } else {
        for (let b = 0; b < tw; b += 8) g.fillRect(x + b, base - th - 5, 5, 5);
      }
      if (rnd() < 0.8) {
        g.fillStyle = rgba('#ffd36b', 0.85);
        g.fillRect(x + tw * 0.4, base - th * (0.4 + rnd() * 0.4), 4, 6);
        g.fillStyle = '#150b2c';
      }
      x += tw + rnd() * 8;
    }
    for (let i = 0; i < 26; i++) {
      this.items.push({ x: rnd() * w, y: rnd() * h, r: 4 + rnd() * 7, sp: 6 + rnd() * 14, ph: rnd() * TAU, color: rnd() < 0.75 ? '#ffd36b' : '#c59bff' });
    }
  }

  // --------------------------------------------------------- pirate ---
  pirate(g, w, h, rnd) {
    const R = Math.max(w, h);
    this.blob(g, w * 0.78, h * 0.12, R * 0.5, '#ffcf5c', 0.3);
    g.fillStyle = '#ffe7a3';
    g.beginPath();
    g.arc(w * 0.78, h * 0.1, Math.min(w, h) * 0.085, 0, TAU);
    g.fill();
    // far island with a palm
    const iy = h * 0.2;
    g.fillStyle = rgba('#062436', 0.55);
    g.beginPath();
    g.ellipse(w * 0.2, iy, w * 0.2, h * 0.025, 0, Math.PI, TAU);
    g.fill();
    g.strokeStyle = rgba('#062436', 0.55);
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(w * 0.2, iy - h * 0.02);
    g.quadraticCurveTo(w * 0.21, iy - h * 0.05, w * 0.235, iy - h * 0.07);
    g.stroke();
    for (let i = 0; i < 5; i++) {
      g.beginPath();
      g.moveTo(w * 0.235, iy - h * 0.07);
      const ang = -2.6 + i * 0.55;
      g.quadraticCurveTo(w * 0.235 + Math.cos(ang) * 16, iy - h * 0.07 + Math.sin(ang) * 16 - 6, w * 0.235 + Math.cos(ang) * 30, iy - h * 0.07 + Math.sin(ang) * 22 + 6);
      g.stroke();
    }
    for (let i = 0; i < 5; i++) {
      this.items.push({ kind: 'cloud', x: rnd() * w, y: h * (0.03 + rnd() * 0.2), r: 26 + rnd() * 34, sp: 3 + rnd() * 6 });
    }
    for (let i = 0; i < 16; i++) {
      this.items.push({ kind: 'glint', x: rnd() * w, y: h * (0.25 + rnd() * 0.75), r: 3 + rnd() * 4, sp: 1 + rnd() * 2, ph: rnd() * TAU });
    }
  }

  // ----------------------------------------------------------- hero ---
  hero(g, w, h, rnd) {
    const R = Math.max(w, h);
    this.blob(g, w * 0.5, h * 1.02, R * 0.7, '#ff7a3d', 0.42);
    this.blob(g, w * 0.1, h * 0.1, R * 0.4, '#5d6bff', 0.25);
    // halftone fade from the top-left
    for (let y = 6; y < h * 0.6; y += 12) {
      for (let x = ((y / 12) % 2) * 6; x < w; x += 12) {
        const d = Math.hypot(x, y) / (R * 0.75);
        const r = 3.4 * (1 - d);
        if (r > 0.4) {
          g.fillStyle = rgba('#ffffff', 0.07);
          g.beginPath();
          g.arc(x, y, r, 0, TAU);
          g.fill();
        }
      }
    }
    // skyline
    this.windows = [];
    let x = -6;
    while (x < w + 10) {
      const bw = 26 + rnd() * 34;
      const bh = h * (0.06 + rnd() * 0.15);
      g.fillStyle = '#120d2e';
      g.fillRect(x, h - bh, bw, bh);
      if (rnd() < 0.35) g.fillRect(x + bw * 0.45, h - bh - 14, 3, 14);
      for (let wy = h - bh + 6; wy < h - 6; wy += 9) {
        for (let wx = x + 5; wx < x + bw - 6; wx += 8) {
          if (rnd() < 0.42) {
            g.fillStyle = rgba('#ffe14d', 0.5 + rnd() * 0.4);
            g.fillRect(wx, wy, 4, 5);
            if (rnd() < 0.08) this.windows.push({ x: wx, y: wy, ph: rnd() * TAU });
          }
        }
      }
      x += bw + 2;
    }
    this.items.push({ kind: 'beam', x: w * 0.22, sp: 0.5, ph: 0.4 }, { kind: 'beam', x: w * 0.8, sp: 0.37, ph: 2.2 });
  }

  // ------------------------------------------------------- wildlife ---
  wildlife(g, w, h, rnd) {
    const R = Math.max(w, h);
    this.blob(g, w * 0.82, h * 0.12, R * 0.42, '#ffe9a8', 0.5);
    this.blob(g, w * 0.1, h * 0.9, R * 0.5, '#2fd0a0', 0.18);
    // layered hills, far to near
    const layers = [['#2a7f6a', 0.8, 0.06], ['#1f6b55', 0.87, 0.07], ['#155742', 0.94, 0.08]];
    layers.forEach(([c, y0, amp], li) => {
      g.fillStyle = c;
      g.globalAlpha = 0.7 + li * 0.1;
      g.beginPath();
      g.moveTo(0, h);
      const ph = rnd() * TAU;
      for (let x = 0; x <= w + 10; x += 10) g.lineTo(x, h * y0 + Math.sin(x / (w * 0.18) + ph) * h * amp * 0.5 + Math.sin(x / (w * 0.07) + ph * 2) * h * amp * 0.2);
      g.lineTo(w, h);
      g.closePath();
      g.fill();
    });
    g.globalAlpha = 1;
    for (let i = 0; i < 6; i++) this.items.push({ kind: 'cloud', x: rnd() * w, y: h * (0.06 + rnd() * 0.5), r: 26 + rnd() * 40, sp: 5 + rnd() * 9 });
    for (let i = 0; i < 3; i++) this.items.push({ kind: 'bird', x: rnd() * w, y: h * (0.1 + rnd() * 0.35), r: 7 + rnd() * 5, sp: 14 + rnd() * 12, ph: rnd() * TAU });
  }

  draw(ctx, t, dt, quality) {
    const { w, h, theme } = this;
    if (!theme) return;
    ctx.drawImage(this.layer, 0, 0, w, h);
    if (quality !== 'high') return;
    const id = theme.look || theme.id;

    if (id === 'space') {
      ctx.globalCompositeOperation = 'lighter';
      for (const s of this.items) {
        ctx.globalAlpha = 0.25 + 0.75 * Math.abs(Math.sin(t * s.sp * 0.5 + s.ph));
        ctx.drawImage(glowSprite(s.color), s.x - s.r, s.y - s.r, s.r * 2, s.r * 2);
      }
      // an occasional shooting star
      if (!this.shoot && Math.random() < dt * 0.16) {
        this.shoot = { x: rand(w * 0.2, w), y: rand(0, h * 0.4), life: 0 };
      }
      if (this.shoot) {
        const s = this.shoot;
        s.life += dt;
        const k = s.life / 0.8;
        const x = s.x - k * w * 0.5;
        const y = s.y + k * w * 0.26;
        const grad = ctx.createLinearGradient(x, y, x + 60, y - 31);
        grad.addColorStop(0, 'rgba(255,255,255,0.9)');
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.globalAlpha = Math.sin(Math.min(1, k) * Math.PI);
        ctx.strokeStyle = grad;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + 60, y - 31);
        ctx.stroke();
        if (k >= 1) this.shoot = null;
      }
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
    } else if (id === 'wizard') {
      ctx.globalCompositeOperation = 'lighter';
      for (const s of this.items) {
        s.y -= s.sp * dt;
        s.x += Math.sin(t * 0.8 + s.ph) * 8 * dt;
        if (s.y < -20) {
          s.y = h + 20;
          s.x = Math.random() * w;
        }
        ctx.globalAlpha = 0.35 + 0.5 * Math.abs(Math.sin(t * 1.7 + s.ph));
        ctx.drawImage(glowSprite(s.color), s.x - s.r, s.y - s.r, s.r * 2, s.r * 2);
      }
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
    } else if (id === 'pirate') {
      for (const s of this.items) {
        if (s.kind === 'cloud') {
          s.x += s.sp * dt;
          if (s.x - s.r * 2 > w) s.x = -s.r * 2;
          ctx.fillStyle = 'rgba(255,255,255,0.12)';
          ctx.beginPath();
          ctx.ellipse(s.x, s.y, s.r * 1.5, s.r * 0.42, 0, 0, TAU);
          ctx.ellipse(s.x + s.r * 0.6, s.y - s.r * 0.22, s.r * 0.8, s.r * 0.36, 0, 0, TAU);
          ctx.fill();
        } else {
          const a = Math.max(0, Math.sin(t * s.sp + s.ph));
          ctx.globalAlpha = a * 0.55;
          ctx.strokeStyle = '#d9f6ff';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(s.x - s.r * 3, s.y);
          ctx.quadraticCurveTo(s.x, s.y - s.r, s.x + s.r * 3, s.y);
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
      }
      // rolling waves along the bottom
      const bands = [
        { y: h * 0.9, amp: 7, len: 90, sp: 0.7, color: 'rgba(63,160,200,0.45)' },
        { y: h * 0.935, amp: 9, len: 120, sp: -0.5, color: 'rgba(20,110,160,0.6)' },
        { y: h * 0.968, amp: 6, len: 70, sp: 0.9, color: 'rgba(8,60,100,0.8)' },
      ];
      for (const b of bands) {
        ctx.fillStyle = b.color;
        ctx.beginPath();
        ctx.moveTo(0, h);
        for (let x = 0; x <= w + 12; x += 12) {
          ctx.lineTo(x, b.y + Math.sin(x / b.len * TAU + t * b.sp * 2) * b.amp);
        }
        ctx.lineTo(w, h);
        ctx.closePath();
        ctx.fill();
      }
    } else if (id === 'wildlife') {
      for (const s of this.items) {
        s.x += s.sp * dt;
        if (s.x - s.r * 3 > w) s.x = -s.r * 3;
        if (s.kind === 'cloud') {
          ctx.fillStyle = 'rgba(255,255,255,0.14)';
          ctx.beginPath();
          ctx.ellipse(s.x, s.y, s.r * 1.5, s.r * 0.42, 0, 0, TAU);
          ctx.ellipse(s.x + s.r * 0.6, s.y - s.r * 0.22, s.r * 0.8, s.r * 0.36, 0, 0, TAU);
          ctx.fill();
        } else {
          const flap = Math.sin(t * 7 + s.ph);
          ctx.strokeStyle = 'rgba(20,50,50,0.5)';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(s.x - s.r, s.y - flap * s.r * 0.35);
          ctx.quadraticCurveTo(s.x - s.r * 0.4, s.y - s.r * 0.5, s.x, s.y);
          ctx.quadraticCurveTo(s.x + s.r * 0.4, s.y - s.r * 0.5, s.x + s.r, s.y - flap * s.r * 0.35);
          ctx.stroke();
        }
      }
    } else if (id === 'hero') {
      for (const s of this.items) {
        const ang = -Math.PI / 2 + Math.sin(t * s.sp + s.ph) * 0.55;
        const len = h * 0.95;
        const spread = 0.085;
        const grad = ctx.createLinearGradient(s.x, h, s.x + Math.cos(ang) * len, h + Math.sin(ang) * len);
        grad.addColorStop(0, 'rgba(255,255,220,0.22)');
        grad.addColorStop(1, 'rgba(255,255,220,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(s.x, h);
        ctx.lineTo(s.x + Math.cos(ang - spread) * len, h + Math.sin(ang - spread) * len);
        ctx.lineTo(s.x + Math.cos(ang + spread) * len, h + Math.sin(ang + spread) * len);
        ctx.closePath();
        ctx.fill();
      }
      for (const wd of this.windows || []) {
        if (Math.sin(t * 0.9 + wd.ph) > 0.6) {
          ctx.fillStyle = '#120d2e';
          ctx.fillRect(wd.x, wd.y, 4, 5);
        }
      }
    }
  }
}
