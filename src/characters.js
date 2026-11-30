// Sixteen original characters, drawn with canvas paths so they stay sharp at
// any size and can blink, look around, cheer and sulk.
//
// Each character is drawn in its own unit space: the origin is between its
// feet, x runs right, y runs down (so the body sits at negative y). A
// character is roughly 0.9 wide and 1.3 tall.
//
// `a` is the animation state:
//   t      seconds since start
//   phase  per-token offset so idles do not move in lockstep
//   blink  0 open .. 1 closed
//   lookX, lookY  pupil offset, -1 .. 1
//   mood   'idle' | 'happy' | 'cheer' | 'sad' | 'dizzy'
//   flap   0 .. 1, how hard the character is moving (wings, jets, capes)
// `c` is the team colour palette: main, light, pale, dark, deep.

import { TAU } from './util.js';

const INK = '#1d1233';
const WHITE = '#ffffff';
const paths = new Map();

function P(d) {
  let p = paths.get(d);
  if (!p) {
    p = new Path2D(d);
    paths.set(d, p);
  }
  return p;
}

function shape(ctx, d, fill, lw = 0.045, stroke = INK) {
  const p = P(d);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill(p);
  }
  if (lw) {
    ctx.lineWidth = lw;
    ctx.strokeStyle = stroke;
    ctx.stroke(p);
  }
}

/** Like shape(), for path data that changes every frame (never cached). */
function live(ctx, d, fill, lw = 0.045, stroke = INK) {
  const p = new Path2D(d);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill(p);
  }
  if (lw) {
    ctx.lineWidth = lw;
    ctx.strokeStyle = stroke;
    ctx.stroke(p);
  }
}

function ell(ctx, x, y, rx, ry, fill, lw = 0.045, rot = 0, stroke = INK) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rot, 0, TAU);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (lw) {
    ctx.lineWidth = lw;
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}

function box(ctx, x, y, w, h, r, fill, lw = 0.045, stroke = INK) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (lw) {
    ctx.lineWidth = lw;
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}

/** A thick rounded limb with an outline. */
function limb(ctx, x1, y1, x2, y2, color, w = 0.1) {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.lineWidth = w + 0.08;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.lineWidth = w;
  ctx.strokeStyle = color;
  ctx.stroke();
}

function curve(ctx, x1, y1, cx, cy, x2, y2, color, w = 0.1, outline = true) {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.quadraticCurveTo(cx, cy, x2, y2);
  if (outline) {
    ctx.lineWidth = w + 0.08;
    ctx.strokeStyle = INK;
    ctx.stroke();
  }
  ctx.lineWidth = w;
  ctx.strokeStyle = color;
  ctx.stroke();
}

function stroke(ctx, pts, color = INK, w = 0.04) {
  ctx.beginPath();
  ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  ctx.lineWidth = w;
  ctx.strokeStyle = color;
  ctx.stroke();
}

function shine(ctx, x, y, rx, ry, rot = -0.5, alpha = 0.45) {
  ctx.save();
  ctx.globalAlpha *= alpha;
  ell(ctx, x, y, rx, ry, WHITE, 0, rot);
  ctx.restore();
}

function glow(ctx, x, y, r, color, alpha = 0.5) {
  ctx.save();
  ctx.fillStyle = color;
  for (let i = 3; i >= 1; i--) {
    ctx.globalAlpha = (alpha / 3) * (4 - i) * 0.6;
    ctx.beginPath();
    ctx.arc(x, y, (r * i) / 1.6, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

function star(ctx, x, y, r, fill, lw = 0.03, rot = 0, points = 5, inner = 0.46) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const rad = i % 2 === 0 ? r : r * inner;
    const ang = rot - Math.PI / 2 + (i * Math.PI) / points;
    const px = x + Math.cos(ang) * rad;
    const py = y + Math.sin(ang) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (lw) {
    ctx.lineWidth = lw;
    ctx.strokeStyle = INK;
    ctx.stroke();
  }
}

function flame(ctx, x, y, size, a) {
  const f = 0.8 + Math.sin(a.t * 30 + x * 9) * 0.2;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size, size * f);
  shape(ctx, 'M-0.5 0 Q-0.55 0.7 0 1.5 Q0.55 0.7 0.5 0 Z', '#ff9a3c', 0);
  shape(ctx, 'M-0.26 0 Q-0.3 0.4 0 0.9 Q0.3 0.4 0.26 0 Z', '#fff2a8', 0);
  ctx.restore();
}

function eye(ctx, a, x, y, r, side = 1, white = WHITE, line = INK) {
  const mood = a.mood;
  ctx.lineCap = 'round';
  if (mood === 'dizzy') {
    const k = r * 0.62;
    stroke(ctx, [x - k, y - k, x + k, y + k], line, 0.055);
    stroke(ctx, [x + k, y - k, x - k, y + k], line, 0.055);
    return;
  }
  if (mood === 'happy' || a.blink > 0.8) {
    ctx.beginPath();
    ctx.arc(x, y + r * 0.3, r * 0.78, Math.PI * 1.12, Math.PI * 1.88);
    ctx.lineWidth = 0.055;
    ctx.strokeStyle = line;
    ctx.stroke();
    return;
  }
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, 1 - a.blink * 0.85);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.fillStyle = white;
  ctx.fill();
  ctx.lineWidth = 0.035;
  ctx.strokeStyle = INK;
  ctx.stroke();
  const px = a.lookX * r * 0.3;
  const py = a.lookY * r * 0.26 + (mood === 'sad' ? r * 0.18 : 0);
  ctx.beginPath();
  ctx.arc(px, py, r * 0.58, 0, TAU);
  ctx.fillStyle = INK;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(px - r * 0.2, py - r * 0.22, r * 0.2, 0, TAU);
  ctx.fillStyle = WHITE;
  ctx.fill();
  if (mood === 'cheer') {
    ctx.beginPath();
    ctx.arc(px + r * 0.22, py + r * 0.2, r * 0.11, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
  if (mood === 'sad') {
    stroke(ctx, [x - side * r * 1.0, y - r * 1.0, x + side * r * 0.5, y - r * 1.55], line, 0.045);
  }
}

function eyes(ctx, a, x, y, dx, r, white, line) {
  eye(ctx, a, x - dx, y, r, 1, white, line);
  eye(ctx, a, x + dx, y, r, -1, white, line);
}

function mouth(ctx, a, x, y, w, line = INK) {
  const m = a.mood;
  ctx.lineWidth = 0.042;
  ctx.strokeStyle = line;
  ctx.lineCap = 'round';
  if (m === 'cheer' || m === 'happy') {
    ctx.beginPath();
    ctx.moveTo(x - w, y);
    ctx.quadraticCurveTo(x, y + w * 1.6, x + w, y);
    ctx.closePath();
    ctx.fillStyle = '#7a1f3d';
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(x, y + w * 0.5, w * 0.42, w * 0.2, 0, 0, TAU);
    ctx.fillStyle = '#ff8fa3';
    ctx.fill();
  } else if (m === 'sad') {
    ctx.beginPath();
    ctx.arc(x, y + w * 0.95, w * 0.8, Math.PI * 1.22, Math.PI * 1.78);
    ctx.stroke();
  } else if (m === 'dizzy') {
    ctx.beginPath();
    ctx.moveTo(x - w, y + 0.02);
    ctx.quadraticCurveTo(x - w * 0.5, y - 0.04, x, y + 0.02);
    ctx.quadraticCurveTo(x + w * 0.5, y + 0.08, x + w, y + 0.02);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(x, y - w * 0.35, w * 0.95, Math.PI * 0.2, Math.PI * 0.8);
    ctx.stroke();
  }
}

function cheeks(ctx, x, y, dx, r = 0.055) {
  ctx.save();
  ctx.globalAlpha *= 0.45;
  ell(ctx, x - dx, y, r * 1.3, r, '#ff6f91', 0);
  ell(ctx, x + dx, y, r * 1.3, r, '#ff6f91', 0);
  ctx.restore();
}

const sway = (a, speed = 2, amp = 1) => Math.sin(a.t * speed + a.phase) * amp;
const cheering = (a) => a.mood === 'cheer';

// ---------------------------------------------------------------- space ---

function nova(ctx, a, c) {
  const bob = sway(a, 2.2, 0.012);
  // jetpack
  box(ctx, -0.3, -0.58, 0.6, 0.36, 0.08, '#8f9bb3');
  if (a.flap > 0.05) {
    flame(ctx, -0.23, -0.22, 0.14 * a.flap, a);
    flame(ctx, 0.23, -0.22, 0.14 * a.flap, a);
  }
  // boots and suit
  box(ctx, -0.21, -0.14, 0.18, 0.14, 0.05, c.deep);
  box(ctx, 0.03, -0.14, 0.18, 0.14, 0.05, c.deep);
  box(ctx, -0.24, -0.52, 0.48, 0.42, 0.14, c.main);
  shine(ctx, -0.14, -0.4, 0.04, 0.1, 0.2, 0.3);
  box(ctx, -0.11, -0.4, 0.22, 0.13, 0.03, '#f4f7ff', 0.03);
  const blinkOn = Math.floor(a.t * 3 + a.phase) % 3;
  ['#ff5d73', '#ffd23f', '#5dfdcb'].forEach((col, i) => {
    ell(ctx, -0.06 + i * 0.06, -0.335, 0.02, 0.02, i === blinkOn ? col : '#9aa3c0', 0);
  });
  // arms
  if (cheering(a)) {
    limb(ctx, -0.24, -0.42, -0.4, -0.66, c.main, 0.11);
    limb(ctx, 0.24, -0.42, 0.4, -0.66, c.main, 0.11);
    ell(ctx, -0.42, -0.7, 0.07, 0.07, '#f4f7ff');
    ell(ctx, 0.42, -0.7, 0.07, 0.07, '#f4f7ff');
  } else {
    limb(ctx, -0.25, -0.42, -0.34, -0.26, c.main, 0.11);
    limb(ctx, 0.25, -0.42, 0.34, -0.26, c.main, 0.11);
    ell(ctx, -0.35, -0.22, 0.065, 0.065, '#f4f7ff');
    ell(ctx, 0.35, -0.22, 0.065, 0.065, '#f4f7ff');
  }
  // helmet
  ctx.save();
  ctx.translate(0, bob);
  box(ctx, -0.4, -0.84, 0.1, 0.16, 0.04, c.dark);
  box(ctx, 0.3, -0.84, 0.1, 0.16, 0.04, c.dark);
  ell(ctx, 0, -0.78, 0.35, 0.33, '#f4f7ff');
  ell(ctx, 0, -0.76, 0.27, 0.23, '#182a57');
  ctx.save();
  ctx.globalAlpha *= 0.35;
  ell(ctx, 0, -0.7, 0.25, 0.16, c.main, 0);
  ctx.restore();
  eyes(ctx, a, 0, -0.78, 0.105, 0.075);
  mouth(ctx, a, 0, -0.67, 0.05, '#f4f7ff');
  ctx.beginPath();
  ctx.arc(0, -0.76, 0.215, Math.PI * 1.08, Math.PI * 1.4);
  ctx.lineWidth = 0.035;
  ctx.strokeStyle = 'rgba(255,255,255,0.7)';
  ctx.stroke();
  // antenna
  stroke(ctx, [0.2, -1.05, 0.27, -1.2], INK, 0.05);
  const pulse = 0.5 + Math.sin(a.t * 5 + a.phase) * 0.5;
  glow(ctx, 0.27, -1.22, 0.08, c.light, 0.3 + pulse * 0.5);
  ell(ctx, 0.27, -1.22, 0.045, 0.045, c.light, 0.03);
  ctx.restore();
}

function glorp(ctx, a, c) {
  const w = 1 + sway(a, 3, 0.035);
  ctx.save();
  ctx.scale(w, 2 - w);
  // antennae
  const s = sway(a, 2.4, 0.05);
  curve(ctx, -0.14, -0.9, -0.24 + s, -1.12, -0.28 + s, -1.2, c.dark, 0.05);
  curve(ctx, 0.14, -0.9, 0.24 + s, -1.12, 0.28 + s, -1.2, c.dark, 0.05);
  glow(ctx, -0.28 + s, -1.22, 0.07, '#fff27a', 0.5);
  glow(ctx, 0.28 + s, -1.22, 0.07, '#fff27a', 0.5);
  ell(ctx, -0.28 + s, -1.22, 0.05, 0.05, '#fff27a', 0.03);
  ell(ctx, 0.28 + s, -1.22, 0.05, 0.05, '#fff27a', 0.03);
  // arms
  const lift = cheering(a) ? -0.26 : 0;
  ell(ctx, -0.38, -0.36 + lift, 0.08, 0.13, c.main, 0.045, cheering(a) ? -0.5 : 0.5);
  ell(ctx, 0.38, -0.36 + lift, 0.08, 0.13, c.main, 0.045, cheering(a) ? 0.5 : -0.5);
  // body
  shape(ctx, 'M-0.36 0 C-0.46 -0.3 -0.36 -0.96 0 -0.98 C0.36 -0.96 0.46 -0.3 0.36 0 C0.2 0.05 -0.2 0.05 -0.36 0 Z', c.main);
  ell(ctx, 0, -0.2, 0.22, 0.16, c.light, 0);
  ell(ctx, -0.24, -0.3, 0.035, 0.035, c.dark, 0);
  ell(ctx, 0.26, -0.22, 0.045, 0.045, c.dark, 0);
  ell(ctx, 0.2, -0.82, 0.03, 0.03, c.dark, 0);
  shine(ctx, -0.2, -0.76, 0.05, 0.12, 0.5);
  // three eyes
  eye(ctx, a, -0.23, -0.6, 0.085, 1);
  eye(ctx, a, 0.23, -0.6, 0.085, -1);
  eye(ctx, a, 0, -0.68, 0.14, 1);
  mouth(ctx, a, 0, -0.42, 0.11);
  if (a.mood === 'idle') box(ctx, -0.02, -0.365, 0.045, 0.05, 0.01, WHITE, 0.02);
  ctx.restore();
}

function bolt(ctx, a, c) {
  // treads
  box(ctx, -0.32, -0.13, 0.64, 0.13, 0.065, '#3b4256');
  for (let i = -1; i <= 1; i++) ell(ctx, i * 0.2, -0.065, 0.035, 0.035, '#8f9bb3', 0.02);
  // arms
  const up = cheering(a);
  limb(ctx, -0.22, -0.4, -0.38, up ? -0.6 : -0.3, '#8f9bb3', 0.07);
  limb(ctx, 0.22, -0.4, 0.38, up ? -0.6 : -0.3, '#8f9bb3', 0.07);
  const snap = 0.5 + Math.sin(a.t * 6 + a.phase) * 0.25 * (up ? 2 : 1);
  [-1, 1].forEach((sd) => {
    const hx = sd * 0.4;
    const hy = up ? -0.66 : -0.26;
    ctx.beginPath();
    ctx.arc(hx, hy, 0.075, sd > 0 ? -snap : Math.PI + snap, sd > 0 ? Math.PI + snap * 0.2 : -snap * 0.2 + TAU, sd < 0);
    ctx.lineWidth = 0.055;
    ctx.strokeStyle = INK;
    ctx.stroke();
  });
  // body
  box(ctx, -0.22, -0.5, 0.44, 0.4, 0.08, c.main);
  box(ctx, -0.22, -0.2, 0.44, 0.1, 0.05, c.dark, 0.045);
  ell(ctx, 0, -0.34, 0.09, 0.09, '#f4f7ff', 0.035);
  const needle = a.t * 2 + a.phase;
  stroke(ctx, [0, -0.34, Math.cos(needle) * 0.06, -0.34 + Math.sin(needle) * 0.06], '#ff5d73', 0.03);
  ell(ctx, -0.16, -0.44, 0.018, 0.018, INK, 0);
  ell(ctx, 0.16, -0.44, 0.018, 0.018, INK, 0);
  // neck and head
  box(ctx, -0.07, -0.6, 0.14, 0.12, 0.02, '#8f9bb3');
  const tilt = sway(a, 1.6, 0.04);
  ctx.save();
  ctx.translate(0, -0.58);
  ctx.rotate(tilt);
  box(ctx, -0.41, -0.3, 0.08, 0.16, 0.03, '#8f9bb3');
  box(ctx, 0.33, -0.3, 0.08, 0.16, 0.03, '#8f9bb3');
  box(ctx, -0.34, -0.44, 0.68, 0.44, 0.12, c.main);
  shine(ctx, -0.24, -0.38, 0.06, 0.025, 0, 0.5);
  box(ctx, -0.27, -0.37, 0.54, 0.3, 0.08, '#122033', 0.035);
  // LED face
  const led = '#7cf5ff';
  ctx.fillStyle = led;
  ctx.strokeStyle = led;
  ctx.lineWidth = 0.045;
  ctx.lineCap = 'round';
  [-1, 1].forEach((sd) => {
    const ex = sd * 0.12 + a.lookX * 0.02;
    const ey = -0.25 + a.lookY * 0.015;
    if (a.mood === 'dizzy') {
      stroke(ctx, [ex - 0.04, ey - 0.04, ex + 0.04, ey + 0.04], led, 0.04);
      stroke(ctx, [ex + 0.04, ey - 0.04, ex - 0.04, ey + 0.04], led, 0.04);
    } else if (a.mood === 'happy' || a.blink > 0.8) {
      ctx.beginPath();
      ctx.arc(ex, ey + 0.02, 0.05, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
    } else if (a.mood === 'sad') {
      stroke(ctx, [ex - 0.05, ey + sd * 0.025, ex + 0.05, ey - sd * 0.025], led, 0.05);
    } else {
      box(ctx, ex - 0.045, ey - 0.06 * (1 - a.blink), 0.09, 0.12 * (1 - a.blink) + 0.01, 0.03, led, 0);
    }
  });
  if (cheering(a) || a.mood === 'happy') {
    ctx.beginPath();
    ctx.arc(0, -0.15, 0.07, 0.1, Math.PI - 0.1);
    ctx.stroke();
  } else if (a.mood === 'sad') {
    ctx.beginPath();
    ctx.arc(0, -0.08, 0.06, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
  } else {
    for (let i = -2; i <= 2; i++) box(ctx, i * 0.035 - 0.011, -0.145, 0.022, 0.03, 0.005, led, 0);
  }
  // antenna
  stroke(ctx, [0, -0.44, -0.04, -0.52, 0.04, -0.58, 0, -0.66], INK, 0.045);
  const pulse = 0.5 + Math.sin(a.t * 7 + a.phase) * 0.5;
  glow(ctx, 0, -0.69, 0.08, '#ff5d73', 0.25 + pulse * 0.5);
  ell(ctx, 0, -0.69, 0.045, 0.045, '#ff5d73', 0.03);
  ctx.restore();
}

function orbi(ctx, a, c) {
  const tilt = -0.28 + sway(a, 1.4, 0.06);
  const cy = -0.52 + sway(a, 2.4, 0.015);
  const ring = (from, to) => {
    ctx.save();
    ctx.translate(0, cy);
    ctx.rotate(tilt);
    ctx.beginPath();
    ctx.ellipse(0, 0, 0.56, 0.17, 0, from, to);
    ctx.lineWidth = 0.13;
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.lineWidth = 0.075;
    ctx.strokeStyle = '#ffe9a8';
    ctx.stroke();
    ctx.restore();
  };
  const moon = (front) => {
    const ang = a.t * 1.6 + a.phase;
    if (Math.sin(ang) > 0 !== front) return;
    ctx.save();
    ctx.translate(0, cy);
    ctx.rotate(tilt);
    ell(ctx, Math.cos(ang) * 0.56, Math.sin(ang) * 0.17, 0.06, 0.06, '#f4f7ff', 0.035);
    ctx.restore();
  };
  ring(Math.PI, TAU);
  moon(false);
  // feet
  ell(ctx, -0.14, -0.05, 0.1, 0.06, c.deep);
  ell(ctx, 0.14, -0.05, 0.1, 0.06, c.deep);
  // planet body with bands
  ell(ctx, 0, cy, 0.4, 0.4, c.main);
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, cy, 0.38, 0, TAU);
  ctx.clip();
  ctx.globalAlpha *= 0.55;
  ell(ctx, 0.05, cy - 0.3, 0.5, 0.09, c.light, 0, -0.15);
  ell(ctx, -0.05, cy + 0.3, 0.5, 0.08, c.dark, 0, -0.15);
  ell(ctx, 0.2, cy + 0.14, 0.12, 0.04, c.light, 0, -0.15);
  ctx.restore();
  shine(ctx, -0.2, cy - 0.22, 0.05, 0.1, 0.6);
  eyes(ctx, a, 0, cy - 0.05, 0.14, 0.11);
  cheeks(ctx, 0, cy + 0.07, 0.25);
  mouth(ctx, a, 0, cy + 0.1, 0.07);
  // little star sprout
  stroke(ctx, [0, cy - 0.4, 0.03, cy - 0.52], INK, 0.04);
  star(ctx, 0.04, cy - 0.58, 0.07 + Math.sin(a.t * 4 + a.phase) * 0.01, '#fff27a', 0.03, a.t * 0.8);
  ring(0, Math.PI);
  moon(true);
}

// --------------------------------------------------------------- wizard ---

function ember(ctx, a, c) {
  const up = cheering(a);
  // wand arm (behind robe)
  const wx = up ? 0.46 : 0.5;
  const wy = up ? -1.02 : -0.72;
  limb(ctx, 0.2, -0.44, up ? 0.34 : 0.36, up ? -0.66 : -0.4, c.dark, 0.1);
  stroke(ctx, [up ? 0.34 : 0.36, up ? -0.66 : -0.4, wx, wy], '#6b3f1d', 0.045);
  const tw = 0.8 + Math.sin(a.t * 6 + a.phase) * 0.25;
  glow(ctx, wx, wy, 0.1 * tw, '#fff27a', 0.55);
  star(ctx, wx, wy, 0.075 * tw, '#fff27a', 0.025, a.t * 1.5, 4, 0.4);
  // robe
  shape(ctx, 'M-0.17 -0.56 L0.17 -0.56 Q0.33 -0.22 0.36 -0.02 Q0 0.07 -0.36 -0.02 Q-0.33 -0.22 -0.17 -0.56 Z', c.main);
  shape(ctx, 'M-0.345 -0.1 Q0 -0.02 0.345 -0.1 L0.36 -0.02 Q0 0.07 -0.36 -0.02 Z', c.deep, 0.035);
  stroke(ctx, [0, -0.54, 0, -0.06], '#ffd36b', 0.035);
  star(ctx, 0, -0.34, 0.05, '#ffd36b', 0.02, 0);
  limb(ctx, -0.2, -0.44, -0.32, -0.26, c.dark, 0.1);
  ell(ctx, -0.33, -0.22, 0.05, 0.05, '#f6c9a0', 0.035);
  // head
  ell(ctx, 0, -0.74, 0.26, 0.25, '#f6c9a0');
  shape(ctx, 'M-0.27 -0.76 Q-0.3 -0.56 -0.2 -0.56 Q-0.24 -0.7 -0.16 -0.86 Q0 -0.78 0.16 -0.86 Q0.24 -0.7 0.2 -0.56 Q0.3 -0.56 0.27 -0.76 Q0.2 -1 0 -1 Q-0.2 -1 -0.27 -0.76 Z', '#ff8a3d', 0.04);
  eyes(ctx, a, 0, -0.72, 0.1, 0.065);
  cheeks(ctx, 0, -0.63, 0.17);
  mouth(ctx, a, 0, -0.6, 0.055);
  // hat
  const tip = sway(a, 2, 0.04);
  ctx.save();
  ctx.translate(0, -0.93);
  ctx.rotate(sway(a, 1.3, 0.03));
  shape(ctx, 'M-0.24 0 Q-0.14 -0.3 0.06 -0.5 Q0.24 -0.56 0.34 -0.44 Q0.18 -0.42 0.24 0 Z', c.main);
  ell(ctx, 0, 0, 0.4, 0.085, c.deep);
  shape(ctx, 'M-0.24 -0.02 Q0 -0.1 0.24 -0.02 L0.235 -0.1 Q0 -0.17 -0.225 -0.1 Z', '#ffd36b', 0.03);
  star(ctx, -0.02 + tip * 0.2, -0.27, 0.055, '#ffd36b', 0.02, 0.3);
  ctx.restore();
}

function bramble(ctx, a, c) {
  // staff with a glowing bud
  stroke(ctx, [0.42, -0.02, 0.44, -1.0], INK, 0.085);
  stroke(ctx, [0.42, -0.02, 0.44, -1.0], '#8a5a2b', 0.045);
  const pulse = 0.5 + Math.sin(a.t * 3 + a.phase) * 0.5;
  glow(ctx, 0.44, -1.06, 0.11, '#b6ff7a', 0.3 + pulse * 0.4);
  ell(ctx, 0.44, -1.06, 0.07, 0.075, '#d9ff9e', 0.035);
  // legs
  ell(ctx, -0.3, -0.1, 0.16, 0.1, c.dark, 0.045, 0.3);
  ell(ctx, 0.3, -0.1, 0.16, 0.1, c.dark, 0.045, -0.3);
  // body
  const breathe = 1 + sway(a, 2.2, 0.03);
  ell(ctx, 0, -0.3, 0.34 * breathe, 0.29, c.main);
  ell(ctx, 0, -0.24, 0.22 * breathe, 0.2, '#f1ffd2', 0);
  // hands
  if (cheering(a)) {
    limb(ctx, -0.28, -0.4, -0.42, -0.62, c.main, 0.09);
    ell(ctx, -0.43, -0.65, 0.06, 0.06, c.light, 0.035);
  } else {
    ell(ctx, -0.2, -0.22, 0.06, 0.05, c.light, 0.035);
  }
  ell(ctx, 0.36, -0.36, 0.06, 0.06, c.light, 0.035);
  // head
  ctx.save();
  ctx.translate(0, sway(a, 2.2, 0.012));
  ell(ctx, -0.2, -0.88, 0.15, 0.15, c.main);
  ell(ctx, 0.2, -0.88, 0.15, 0.15, c.main);
  ell(ctx, 0, -0.66, 0.4, 0.27, c.main);
  ctx.save();
  ctx.globalAlpha *= 0.5;
  ell(ctx, 0, -0.56, 0.3, 0.13, c.light, 0);
  ctx.restore();
  eye(ctx, a, -0.2, -0.88, 0.1, 1);
  eye(ctx, a, 0.2, -0.88, 0.1, -1);
  cheeks(ctx, 0, -0.6, 0.28);
  // wide mouth
  ctx.lineWidth = 0.042;
  ctx.strokeStyle = INK;
  ctx.beginPath();
  if (a.mood === 'cheer' || a.mood === 'happy') {
    ctx.moveTo(-0.22, -0.6);
    ctx.quadraticCurveTo(0, -0.36, 0.22, -0.6);
    ctx.closePath();
    ctx.fillStyle = '#7a1f3d';
    ctx.fill();
  } else if (a.mood === 'sad' || a.mood === 'dizzy') {
    ctx.moveTo(-0.2, -0.52);
    ctx.quadraticCurveTo(0, -0.62, 0.2, -0.52);
  } else {
    ctx.moveTo(-0.24, -0.6);
    ctx.quadraticCurveTo(0, -0.48, 0.24, -0.6);
  }
  ctx.stroke();
  // leaf hat
  ctx.save();
  ctx.translate(0, -0.9);
  ctx.rotate(-0.25 + sway(a, 1.8, 0.08));
  shape(ctx, 'M0 0.02 Q-0.2 -0.12 -0.02 -0.36 Q0.2 -0.14 0 0.02 Z', '#8ee06a');
  stroke(ctx, [0, 0, -0.01, -0.28], INK, 0.025);
  ctx.restore();
  ctx.restore();
}

function hoot(ctx, a, c) {
  const flap = cheering(a) ? 0.6 + Math.sin(a.t * 14) * 0.3 : a.flap * (0.5 + Math.sin(a.t * 16) * 0.3);
  // feet and tail
  shape(ctx, 'M-0.12 -0.04 L0 0.05 L0.12 -0.04 Z', c.deep);
  ell(ctx, -0.12, -0.02, 0.08, 0.04, '#ff9a3c', 0.035);
  ell(ctx, 0.12, -0.02, 0.08, 0.04, '#ff9a3c', 0.035);
  // wings
  [-1, 1].forEach((sd) => {
    ctx.save();
    ctx.translate(sd * 0.3, -0.56);
    ctx.rotate(sd * (-0.15 - flap * 1.3));
    ell(ctx, sd * 0.06, 0.18, 0.11, 0.25, c.dark);
    ctx.restore();
  });
  // body
  shape(ctx, 'M0 -1.02 C0.34 -1.02 0.42 -0.7 0.4 -0.42 C0.38 -0.12 0.22 0 0 0 C-0.22 0 -0.38 -0.12 -0.4 -0.42 C-0.42 -0.7 -0.34 -1.02 0 -1.02 Z', c.main);
  ell(ctx, 0, -0.3, 0.24, 0.24, c.pale, 0);
  ctx.lineWidth = 0.03;
  ctx.strokeStyle = c.dark;
  for (let r = 0; r < 3; r++) {
    for (let i = -1; i <= 1; i++) {
      const fx = i * 0.11 + (r % 2 ? 0.055 : 0);
      const fy = -0.4 + r * 0.1;
      if (Math.abs(fx) > 0.19) continue;
      ctx.beginPath();
      ctx.arc(fx, fy, 0.04, 0.15, Math.PI - 0.15);
      ctx.stroke();
    }
  }
  // ear tufts
  shape(ctx, 'M-0.3 -0.9 L-0.36 -1.14 L-0.14 -1 Z', c.dark);
  shape(ctx, 'M0.3 -0.9 L0.36 -1.14 L0.14 -1 Z', c.dark);
  // face discs
  ell(ctx, -0.15, -0.72, 0.17, 0.17, c.pale, 0.035);
  ell(ctx, 0.15, -0.72, 0.17, 0.17, c.pale, 0.035);
  eyes(ctx, a, 0, -0.72, 0.15, 0.11);
  shape(ctx, 'M-0.05 -0.64 L0.05 -0.64 L0 -0.52 Z', '#ff9a3c', 0.035);
  // monocle
  ctx.beginPath();
  ctx.arc(0.15, -0.72, 0.135, 0, TAU);
  ctx.lineWidth = 0.03;
  ctx.strokeStyle = '#b8862b';
  ctx.stroke();
  curve(ctx, 0.27, -0.66, 0.36, -0.5, 0.3, -0.36, '#b8862b', 0.018, false);
  // mortarboard
  ctx.save();
  ctx.translate(0, -1.0);
  ctx.rotate(sway(a, 1.5, 0.04));
  box(ctx, -0.16, -0.08, 0.32, 0.1, 0.03, '#2b2140');
  shape(ctx, 'M-0.4 -0.1 L0 -0.2 L0.4 -0.1 L0 0 Z', '#3a2d57');
  ell(ctx, 0, -0.1, 0.03, 0.02, '#ffd36b', 0.02);
  const sw = sway(a, 3, 0.06);
  curve(ctx, 0, -0.1, 0.24, -0.08, 0.3 + sw, 0.1, '#ffd36b', 0.025, false);
  ell(ctx, 0.3 + sw, 0.13, 0.03, 0.045, '#ffd36b', 0.02);
  ctx.restore();
}

function frost(ctx, a, c) {
  // tail
  const tw = sway(a, 2.5, 0.05);
  curve(ctx, 0.2, -0.14, 0.52, -0.06 + tw, 0.5, -0.36 + tw, c.main, 0.1);
  live(ctx, `M${0.5} ${-0.36} l-0.09 -0.02 l0.09 -0.15 l0.09 0.15 Z`, c.light, 0.035);
  // wings
  const beat = Math.sin(a.t * (3 + a.flap * 14) + a.phase) * (0.18 + a.flap * 0.5 + (cheering(a) ? 0.4 : 0));
  [-1, 1].forEach((sd) => {
    ctx.save();
    ctx.translate(sd * 0.2, -0.5);
    ctx.scale(sd, 1);
    ctx.rotate(-0.3 - beat);
    shape(ctx, 'M0 0 Q0.16 -0.36 0.42 -0.32 Q0.35 -0.2 0.37 -0.06 Q0.27 -0.11 0.23 0.02 Q0.15 -0.05 0.08 0.1 Z', c.light);
    ctx.restore();
  });
  // feet and body
  ell(ctx, -0.15, -0.04, 0.11, 0.06, c.dark);
  ell(ctx, 0.15, -0.04, 0.11, 0.06, c.dark);
  ell(ctx, 0, -0.3, 0.27, 0.29, c.main);
  ell(ctx, 0, -0.26, 0.17, 0.21, c.pale, 0);
  ctx.lineWidth = 0.025;
  ctx.strokeStyle = c.light;
  for (let i = 0; i < 3; i++) stroke(ctx, [-0.12, -0.34 + i * 0.09, 0.12, -0.34 + i * 0.09], c.light, 0.025);
  ell(ctx, -0.24, -0.34, 0.055, 0.08, c.main, 0.04, 0.4);
  ell(ctx, 0.24, -0.34, 0.055, 0.08, c.main, 0.04, -0.4);
  // head
  ctx.save();
  ctx.translate(0, sway(a, 2.3, 0.014));
  shape(ctx, 'M-0.2 -0.94 L-0.26 -1.14 L-0.1 -1 Z', '#fff6dc');
  shape(ctx, 'M0.2 -0.94 L0.26 -1.14 L0.1 -1 Z', '#fff6dc');
  shape(ctx, 'M-0.3 -0.8 L-0.48 -0.84 L-0.34 -0.66 Z', c.dark);
  shape(ctx, 'M0.3 -0.8 L0.48 -0.84 L0.34 -0.66 Z', c.dark);
  ell(ctx, 0, -0.76, 0.34, 0.28, c.main);
  shine(ctx, -0.17, -0.92, 0.04, 0.08, 0.7, 0.35);
  ell(ctx, 0, -0.63, 0.15, 0.09, c.light, 0.035);
  ell(ctx, -0.045, -0.66, 0.014, 0.018, INK, 0);
  ell(ctx, 0.045, -0.66, 0.014, 0.018, INK, 0);
  eyes(ctx, a, 0, -0.84, 0.16, 0.1);
  cheeks(ctx, 0, -0.68, 0.26);
  mouth(ctx, a, 0, -0.6, 0.055);
  if (a.mood === 'idle') shape(ctx, 'M0.05 -0.565 l0.028 0.05 l0.028 -0.05 Z', WHITE, 0.02);
  if (cheering(a) || a.mood === 'happy') {
    for (let i = 0; i < 3; i++) {
      const k = (a.t * 0.9 + i / 3) % 1;
      ctx.save();
      ctx.globalAlpha *= 1 - k;
      ell(ctx, 0.24 + k * 0.2, -0.6 - k * 0.2 + i * 0.03, 0.03 + k * 0.03, 0.03 + k * 0.03, '#eaf6ff', 0);
      ctx.restore();
    }
  }
  ctx.restore();
}

// --------------------------------------------------------------- pirate ---

function pinch(ctx, a, c) {
  // legs
  [-1, 1].forEach((sd) => {
    for (let i = 0; i < 3; i++) {
      const w = Math.sin(a.t * (5 + a.flap * 12) + i * 1.3 + (sd > 0 ? 1 : 0) + a.phase) * 0.03;
      curve(ctx, sd * (0.22 + i * 0.05), -0.2, sd * (0.42 + i * 0.03), -0.2 + w, sd * (0.4 + i * 0.05), -0.02 + w * 0.5, c.dark, 0.05);
    }
  });
  // claws
  const snap = 0.25 + Math.abs(Math.sin(a.t * (cheering(a) ? 9 : 2.5) + a.phase)) * 0.45;
  [-1, 1].forEach((sd) => {
    const raise = cheering(a) ? -0.2 : 0;
    curve(ctx, sd * 0.32, -0.36, sd * 0.5, -0.4, sd * 0.47, -0.62 + raise, c.main, 0.085);
    ctx.save();
    ctx.translate(sd * 0.47, -0.7 + raise);
    ctx.scale(sd, 1);
    ctx.save();
    ctx.rotate(-snap);
    shape(ctx, 'M-0.04 0.06 Q-0.2 -0.06 -0.1 -0.24 Q0.04 -0.2 0.06 0 Z', c.main);
    ctx.restore();
    ctx.save();
    ctx.rotate(snap * 0.6);
    shape(ctx, 'M-0.02 0.06 Q0.14 0.02 0.16 -0.18 Q0.02 -0.18 -0.04 0 Z', c.light);
    ctx.restore();
    ctx.restore();
  });
  // shell
  ell(ctx, 0, -0.3, 0.4, 0.27, c.main);
  ctx.save();
  ctx.globalAlpha *= 0.5;
  ell(ctx, 0, -0.17, 0.28, 0.1, c.light, 0);
  ctx.restore();
  shine(ctx, -0.27, -0.4, 0.035, 0.08, 0.9, 0.4);
  eyes(ctx, a, 0, -0.38, 0.14, 0.095);
  cheeks(ctx, 0, -0.27, 0.27);
  // grin
  if (a.mood === 'sad' || a.mood === 'dizzy') {
    ctx.beginPath();
    ctx.arc(0, -0.08, 0.12, Math.PI * 1.22, Math.PI * 1.78);
    ctx.lineWidth = 0.042;
    ctx.strokeStyle = INK;
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(-0.13, -0.24);
    ctx.quadraticCurveTo(0, -0.08, 0.13, -0.24);
    ctx.closePath();
    ctx.fillStyle = WHITE;
    ctx.fill();
    ctx.lineWidth = 0.04;
    ctx.strokeStyle = INK;
    ctx.stroke();
    stroke(ctx, [-0.045, -0.235, -0.045, -0.19], INK, 0.02);
    stroke(ctx, [0.045, -0.235, 0.045, -0.19], INK, 0.02);
  }
  // hat
  ctx.save();
  ctx.translate(0, -0.52 + sway(a, 2.2, 0.012));
  ctx.rotate(sway(a, 1.4, 0.03));
  shape(ctx, 'M-0.36 0.02 Q-0.44 -0.16 -0.24 -0.14 Q-0.12 -0.42 0 -0.4 Q0.12 -0.42 0.24 -0.14 Q0.44 -0.16 0.36 0.02 Q0 -0.08 -0.36 0.02 Z', '#2b2140');
  shape(ctx, 'M-0.36 0.02 Q0 -0.08 0.36 0.02 L0.35 -0.035 Q0 -0.135 -0.35 -0.035 Z', '#ffcf5c', 0.03);
  ell(ctx, 0, -0.22, 0.055, 0.055, '#ffcf5c', 0.03);
  curve(ctx, 0.2, -0.2, 0.34, -0.48, 0.42 + sway(a, 3, 0.03), -0.36, c.light, 0.05);
  ctx.restore();
}

function squawk(ctx, a, c) {
  // tail feathers
  shape(ctx, 'M-0.06 -0.2 Q-0.34 0 -0.4 0.1 Q-0.2 0.06 -0.02 -0.1 Z', c.deep);
  shape(ctx, 'M0 -0.2 Q-0.2 0.04 -0.22 0.14 Q-0.06 0.08 0.06 -0.1 Z', '#ffd166');
  // feet
  ell(ctx, -0.1, -0.02, 0.08, 0.04, '#ff9a3c', 0.035);
  ell(ctx, 0.12, -0.02, 0.08, 0.04, '#ff9a3c', 0.035);
  // body
  shape(ctx, 'M0 -0.66 C0.3 -0.66 0.36 -0.3 0.28 -0.12 C0.2 0.02 -0.2 0.02 -0.28 -0.12 C-0.36 -0.3 -0.3 -0.66 0 -0.66 Z', c.main);
  ell(ctx, 0.02, -0.24, 0.17, 0.19, c.pale, 0);
  // wings
  const flap = cheering(a) ? 0.7 + Math.sin(a.t * 16) * 0.4 : a.flap * (0.6 + Math.sin(a.t * 18) * 0.4) + Math.max(0, Math.sin(a.t * 1.3 + a.phase) - 0.9) * 4;
  [-1, 1].forEach((sd) => {
    ctx.save();
    ctx.translate(sd * 0.25, -0.5);
    ctx.scale(sd, 1);
    ctx.rotate(-0.1 - flap * 1.2);
    shape(ctx, 'M0 0 Q0.2 0.02 0.16 0.34 Q0.06 0.38 0 0.32 Q-0.08 0.16 0 0 Z', c.dark);
    stroke(ctx, [0.05, 0.2, 0.09, 0.32], '#ffd166', 0.03);
    ctx.restore();
  });
  // head
  ctx.save();
  ctx.translate(0, sway(a, 2.4, 0.014));
  ctx.rotate(sway(a, 1.2, 0.05));
  // crest
  shape(ctx, 'M-0.04 -1.02 Q-0.1 -1.26 0.06 -1.3 Q0.02 -1.16 0.1 -1.04 Z', '#ffd166');
  ell(ctx, 0, -0.78, 0.29, 0.28, c.main);
  ell(ctx, 0.13, -0.8, 0.12, 0.13, WHITE, 0);
  // bandana
  shape(ctx, 'M-0.29 -0.84 Q0 -1.0 0.29 -0.84 Q0.24 -1.08 0 -1.07 Q-0.24 -1.08 -0.29 -0.84 Z', '#3a2a5c');
  ell(ctx, -0.1, -0.97, 0.022, 0.022, WHITE, 0);
  ell(ctx, 0.06, -1.0, 0.022, 0.022, WHITE, 0);
  ell(ctx, 0.17, -0.94, 0.022, 0.022, WHITE, 0);
  const kn = sway(a, 3, 0.04);
  live(ctx, `M-0.28 -0.88 L${-0.44} ${-0.84 + kn} L-0.4 ${-0.96 + kn} Z`, '#3a2a5c', 0.035);
  // eye patch and eye
  stroke(ctx, [-0.27, -0.9, 0.0, -0.76], INK, 0.03);
  ell(ctx, -0.12, -0.78, 0.085, 0.08, INK, 0);
  eye(ctx, a, 0.13, -0.8, 0.085, -1);
  // beak
  shape(ctx, 'M-0.09 -0.72 Q0 -0.8 0.1 -0.72 Q0.1 -0.56 0 -0.48 Q-0.04 -0.6 -0.09 -0.72 Z', '#ffb703');
  if (a.mood === 'cheer' || a.mood === 'happy') shape(ctx, 'M-0.05 -0.56 Q0 -0.44 0.06 -0.56 Z', '#7a1f3d', 0.03);
  ctx.restore();
}

function goldie(ctx, a, c) {
  const chomp = Math.max(0, Math.sin(a.t * 2.2 + a.phase) - 0.7) * 1.4;
  const open = a.mood === 'cheer' ? 0.75 + Math.sin(a.t * 12) * 0.2 : a.mood === 'happy' ? 0.55 : a.mood === 'sad' || a.mood === 'dizzy' ? 0.02 : 0.14 + chomp;
  const lidY = -0.44 - open * 0.2;
  // feet
  box(ctx, -0.26, -0.08, 0.18, 0.09, 0.04, '#5b3a1e');
  box(ctx, 0.08, -0.08, 0.18, 0.09, 0.04, '#5b3a1e');
  // inside
  box(ctx, -0.33, lidY - 0.02, 0.66, -lidY - 0.3, 0.02, '#3a1d12', 0.04);
  if (open > 0.1) {
    glow(ctx, 0, -0.46, 0.22 * open, '#fff27a', 0.6);
    for (let i = -2; i <= 2; i++) ell(ctx, i * 0.11, -0.44 - (i % 2 ? 0.03 : 0), 0.07, 0.05, '#ffd23f', 0.03);
  }
  // base
  box(ctx, -0.37, -0.44, 0.74, 0.38, 0.05, c.main);
  stroke(ctx, [-0.35, -0.3, 0.35, -0.3], c.dark, 0.025);
  stroke(ctx, [-0.35, -0.18, 0.35, -0.18], c.dark, 0.025);
  box(ctx, -0.27, -0.44, 0.08, 0.38, 0.01, '#6b4a2b', 0.035);
  box(ctx, 0.19, -0.44, 0.08, 0.38, 0.01, '#6b4a2b', 0.035);
  // teeth along the rim
  if (open > 0.1) {
    ctx.fillStyle = WHITE;
    for (let i = -3; i <= 3; i++) {
      ctx.beginPath();
      ctx.moveTo(i * 0.085 - 0.035, -0.44);
      ctx.lineTo(i * 0.085, -0.44 - 0.07 * Math.min(1, open * 2));
      ctx.lineTo(i * 0.085 + 0.035, -0.44);
      ctx.closePath();
      ctx.fill();
      ctx.lineWidth = 0.02;
      ctx.strokeStyle = INK;
      ctx.stroke();
    }
  }
  // lock
  box(ctx, -0.07, -0.42, 0.14, 0.16, 0.03, '#ffe08a', 0.035);
  ell(ctx, 0, -0.35, 0.025, 0.025, INK, 0);
  stroke(ctx, [0, -0.35, 0, -0.3], INK, 0.022);
  // lid
  ctx.save();
  ctx.translate(0, lidY);
  ctx.rotate(-open * 0.12);
  shape(ctx, 'M-0.39 0 L-0.39 -0.14 Q-0.39 -0.36 0 -0.36 Q0.39 -0.36 0.39 -0.14 L0.39 0 Z', c.main);
  shape(ctx, 'M-0.27 0 L-0.27 -0.3 Q-0.23 -0.33 -0.19 -0.335 L-0.19 0 Z', '#6b4a2b', 0.035);
  shape(ctx, 'M0.27 0 L0.27 -0.3 Q0.23 -0.33 0.19 -0.335 L0.19 0 Z', '#6b4a2b', 0.035);
  shine(ctx, -0.02, -0.29, 0.12, 0.025, 0, 0.4);
  eyes(ctx, a, 0, -0.17, 0.1, 0.085);
  ctx.restore();
  // a coin pops out when cheering
  if (cheering(a)) {
    const k = (a.t * 1.4 + a.phase) % 1;
    ell(ctx, Math.sin(a.phase * 7) * 0.2, -0.6 - Math.sin(k * Math.PI) * 0.5, 0.06, 0.06 * Math.abs(Math.cos(k * 9)) + 0.015, '#ffd23f', 0.03);
  }
}

function inky(ctx, a, c) {
  // tentacles
  for (let i = 0; i < 6; i++) {
    const sd = i < 3 ? -1 : 1;
    const j = i % 3;
    const w = Math.sin(a.t * (3 + a.flap * 8) + i * 1.1 + a.phase) * 0.06;
    const x0 = sd * (0.08 + j * 0.1);
    const x2 = sd * (0.18 + j * 0.14) + w;
    const y2 = -0.02 - (j === 2 ? 0.1 : 0) + Math.abs(w) * 0.5;
    curve(ctx, x0, -0.32, sd * (0.1 + j * 0.16), -0.1, x2, y2, c.main, 0.095);
    ell(ctx, x2, y2, 0.02, 0.02, c.pale, 0);
  }
  if (cheering(a)) {
    curve(ctx, -0.3, -0.5, -0.5, -0.56, -0.46, -0.84, c.main, 0.09);
    curve(ctx, 0.3, -0.5, 0.5, -0.56, 0.46, -0.84, c.main, 0.09);
  }
  // head
  ctx.save();
  const sq = 1 + sway(a, 2.5, 0.025);
  ctx.translate(0, -0.3);
  ctx.scale(sq, 2 - sq);
  ctx.translate(0, 0.3);
  shape(ctx, 'M-0.36 -0.36 C-0.46 -0.7 -0.3 -1.08 0 -1.08 C0.3 -1.08 0.46 -0.7 0.36 -0.36 C0.2 -0.26 -0.2 -0.26 -0.36 -0.36 Z', c.main);
  ell(ctx, 0.24, -0.6, 0.04, 0.04, c.light, 0);
  ell(ctx, 0.3, -0.7, 0.025, 0.025, c.light, 0);
  ell(ctx, -0.28, -0.56, 0.03, 0.03, c.light, 0);
  // bandana
  shape(ctx, 'M-0.385 -0.74 Q0 -0.9 0.385 -0.74 Q0.36 -1.0 0.2 -1.04 Q0 -0.98 -0.2 -1.04 Q-0.36 -1.0 -0.385 -0.74 Z', '#f4f1de');
  for (let i = -2; i <= 2; i++) ell(ctx, i * 0.12, -0.9 - (i % 2 ? 0.04 : 0), 0.025, 0.025, '#e4572e', 0);
  const kn = sway(a, 3, 0.04);
  live(ctx, `M0.36 -0.8 L0.54 ${-0.74 + kn} L0.5 ${-0.9 + kn} Z`, '#f4f1de', 0.035);
  shine(ctx, -0.14, -1.0, 0.07, 0.025, -0.3, 0.6);
  eyes(ctx, a, 0, -0.62, 0.14, 0.105);
  cheeks(ctx, 0, -0.5, 0.26);
  mouth(ctx, a, 0, -0.47, 0.06);
  // hoop earring
  ctx.beginPath();
  ctx.arc(-0.37, -0.52, 0.045, 0, TAU);
  ctx.lineWidth = 0.025;
  ctx.strokeStyle = '#ffcf5c';
  ctx.stroke();
  ctx.restore();
}

// ----------------------------------------------------------------- hero ---

function heroLegs(ctx, c, boot) {
  box(ctx, -0.17, -0.2, 0.14, 0.2, 0.04, c.dark);
  box(ctx, 0.03, -0.2, 0.14, 0.2, 0.04, c.dark);
  box(ctx, -0.19, -0.09, 0.17, 0.09, 0.04, boot);
  box(ctx, 0.02, -0.09, 0.17, 0.09, 0.04, boot);
}

function heroArms(ctx, a, color, glove) {
  if (cheering(a)) {
    limb(ctx, -0.2, -0.46, -0.34, -0.3, color, 0.1);
    ell(ctx, -0.3, -0.27, 0.06, 0.06, glove, 0.035);
    limb(ctx, 0.2, -0.46, 0.36, -0.74, color, 0.1);
    ell(ctx, 0.38, -0.8, 0.075, 0.075, glove, 0.035);
  } else {
    // fists on hips
    limb(ctx, -0.2, -0.46, -0.35, -0.34, color, 0.1);
    limb(ctx, -0.35, -0.34, -0.23, -0.24, color, 0.1);
    limb(ctx, 0.2, -0.46, 0.35, -0.34, color, 0.1);
    limb(ctx, 0.35, -0.34, 0.23, -0.24, color, 0.1);
    ell(ctx, -0.22, -0.23, 0.055, 0.055, glove, 0.035);
    ell(ctx, 0.22, -0.23, 0.055, 0.055, glove, 0.035);
  }
}

function comet(ctx, a, c) {
  // cape
  const f = sway(a, 3 + a.flap * 6, 0.05 + a.flap * 0.08);
  live(ctx, `M-0.2 -0.54 Q${-0.42 + f} -0.3 ${-0.4 + f * 1.6} -0.02 Q${f} ${-0.1 + f} ${0.4 + f * 1.6} -0.02 Q${0.42 + f} -0.3 0.2 -0.54 Z`, '#27306b');
  heroLegs(ctx, c, '#f4f7ff');
  box(ctx, -0.21, -0.54, 0.42, 0.36, 0.1, c.main);
  box(ctx, -0.21, -0.27, 0.42, 0.07, 0.02, '#ffcf1f', 0.035);
  // comet emblem
  ell(ctx, 0, -0.4, 0.085, 0.085, WHITE, 0.035);
  shape(ctx, 'M-0.05 -0.36 Q0.0 -0.42 0.05 -0.44 Q0.02 -0.39 0.0 -0.35 Z', c.dark, 0);
  ell(ctx, -0.02, -0.375, 0.028, 0.028, c.dark, 0);
  heroArms(ctx, a, c.main, '#f4f7ff');
  // head
  ctx.save();
  ctx.translate(0, sway(a, 2.3, 0.012));
  ell(ctx, 0, -0.76, 0.26, 0.25, '#c98d5e');
  shape(ctx, 'M-0.27 -0.8 Q-0.26 -1.04 0 -1.04 Q0.14 -1.12 0.3 -1.0 Q0.22 -1.0 0.27 -0.8 Q0.14 -0.92 -0.04 -0.9 Q-0.2 -0.9 -0.27 -0.8 Z', '#2a1b12', 0.04);
  shape(ctx, 'M-0.27 -0.8 Q-0.14 -0.88 0 -0.8 Q0.14 -0.88 0.27 -0.8 Q0.26 -0.66 0.12 -0.66 Q0.04 -0.66 0 -0.72 Q-0.04 -0.66 -0.12 -0.66 Q-0.26 -0.66 -0.27 -0.8 Z', c.deep, 0.035);
  eyes(ctx, a, 0, -0.76, 0.115, 0.062);
  mouth(ctx, a, 0.01, -0.61, 0.065);
  ctx.restore();
}

function sprout(ctx, a, c) {
  // leaf cape
  const f = sway(a, 2.6 + a.flap * 5, 0.04 + a.flap * 0.06);
  live(ctx, `M0 -0.56 Q${-0.56 + f} -0.4 ${-0.3 + f * 2} 0.02 Q0 -0.1 ${0.3 + f * 2} 0.02 Q${0.56 + f} -0.4 0 -0.56 Z`, c.deep);
  heroLegs(ctx, c, '#6b4a2b');
  box(ctx, -0.21, -0.54, 0.42, 0.36, 0.1, c.main);
  ell(ctx, 0, -0.34, 0.11, 0.13, c.pale, 0);
  box(ctx, -0.21, -0.27, 0.42, 0.06, 0.02, '#8a5a2b', 0.035);
  // flower buckle
  for (let i = 0; i < 5; i++) {
    const ang = (i / 5) * TAU + a.t * 0.5;
    ell(ctx, Math.cos(ang) * 0.04, -0.24 + Math.sin(ang) * 0.04, 0.028, 0.028, '#ffb3d1', 0);
  }
  ell(ctx, 0, -0.24, 0.025, 0.025, '#ffd23f', 0.015);
  heroArms(ctx, a, c.main, c.pale);
  // leaf collar
  shape(ctx, 'M0 -0.5 Q-0.14 -0.44 -0.26 -0.52 Q-0.14 -0.6 0 -0.5 Z', c.light, 0.035);
  shape(ctx, 'M0 -0.5 Q0.14 -0.44 0.26 -0.52 Q0.14 -0.6 0 -0.5 Z', c.light, 0.035);
  // head
  ctx.save();
  ctx.translate(0, sway(a, 2.3, 0.012));
  // hair buns
  ell(ctx, -0.26, -0.92, 0.11, 0.11, '#1f5a34');
  ell(ctx, 0.26, -0.92, 0.11, 0.11, '#1f5a34');
  ell(ctx, 0, -0.76, 0.26, 0.25, '#e9b48a');
  shape(ctx, 'M-0.265 -0.78 Q-0.24 -1.03 0 -1.03 Q0.24 -1.03 0.265 -0.78 Q0.12 -0.94 0 -0.86 Q-0.12 -0.94 -0.265 -0.78 Z', '#1f5a34', 0.04);
  // leaf mask
  shape(ctx, 'M-0.36 -0.84 Q-0.14 -0.86 0 -0.78 Q0.14 -0.86 0.36 -0.84 Q0.24 -0.66 0.1 -0.67 Q0.03 -0.68 0 -0.72 Q-0.03 -0.68 -0.1 -0.67 Q-0.24 -0.66 -0.36 -0.84 Z', c.dark, 0.035);
  eyes(ctx, a, 0, -0.76, 0.115, 0.06);
  cheeks(ctx, 0, -0.64, 0.17, 0.04);
  mouth(ctx, a, 0, -0.61, 0.055);
  // sprout
  const sw = sway(a, 2.2, 0.12);
  ctx.save();
  ctx.translate(0, -1.02);
  ctx.rotate(sw);
  stroke(ctx, [0, 0, 0, -0.14], INK, 0.055);
  stroke(ctx, [0, 0, 0, -0.14], '#8ee06a', 0.025);
  shape(ctx, 'M0 -0.13 Q-0.16 -0.24 -0.2 -0.12 Q-0.1 -0.06 0 -0.13 Z', '#8ee06a', 0.03);
  shape(ctx, 'M0 -0.13 Q0.16 -0.24 0.2 -0.12 Q0.1 -0.06 0 -0.13 Z', '#8ee06a', 0.03);
  ctx.restore();
  ctx.restore();
}

function dynamo(ctx, a, c) {
  if (a.flap > 0.05) {
    flame(ctx, -0.1, -0.02, 0.1 * a.flap, a);
    flame(ctx, 0.1, -0.02, 0.1 * a.flap, a);
  }
  heroLegs(ctx, c, '#3b4256');
  box(ctx, -0.21, -0.54, 0.42, 0.36, 0.1, c.main);
  box(ctx, -0.22, -0.28, 0.44, 0.08, 0.02, '#3b4256', 0.035);
  box(ctx, -0.15, -0.27, 0.08, 0.08, 0.015, '#8f9bb3', 0.025);
  box(ctx, 0.07, -0.27, 0.08, 0.08, 0.015, '#8f9bb3', 0.025);
  // gear emblem
  ctx.save();
  ctx.translate(0, -0.41);
  ctx.rotate(a.t * 0.9);
  star(ctx, 0, 0, 0.085, WHITE, 0.028, 0, 8, 0.72);
  ell(ctx, 0, 0, 0.028, 0.028, c.dark, 0);
  ctx.restore();
  // arms: one holds a wrench
  const up = cheering(a);
  limb(ctx, -0.2, -0.46, -0.34, -0.3, c.main, 0.1);
  ell(ctx, -0.33, -0.27, 0.055, 0.055, '#8d5a3b', 0.035);
  const hx = up ? 0.38 : 0.36;
  const hy = up ? -0.76 : -0.34;
  limb(ctx, 0.2, -0.46, hx, hy, c.main, 0.1);
  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(up ? 0.3 + Math.sin(a.t * 10) * 0.2 : 0.5);
  box(ctx, -0.022, -0.3, 0.044, 0.3, 0.015, '#c3cbe0', 0.03);
  ctx.beginPath();
  ctx.arc(0, -0.33, 0.06, Math.PI * 1.75, Math.PI * 1.25);
  ctx.lineWidth = 0.095;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.lineWidth = 0.04;
  ctx.strokeStyle = '#c3cbe0';
  ctx.stroke();
  ctx.restore();
  ell(ctx, hx, hy, 0.055, 0.055, '#8d5a3b', 0.035);
  // head
  ctx.save();
  ctx.translate(0, sway(a, 2.3, 0.012));
  ell(ctx, -0.26, -0.96, 0.14, 0.14, '#2b1a3a');
  ell(ctx, 0.26, -0.96, 0.14, 0.14, '#2b1a3a');
  ell(ctx, 0, -0.76, 0.26, 0.25, '#8d5a3b');
  shape(ctx, 'M-0.265 -0.8 Q-0.24 -1.03 0 -1.03 Q0.24 -1.03 0.265 -0.8 Q0 -0.94 -0.265 -0.8 Z', '#2b1a3a', 0.04);
  // goggles
  box(ctx, -0.27, -0.83, 0.54, 0.07, 0.02, '#3b4256', 0.03);
  ell(ctx, -0.12, -0.78, 0.115, 0.115, '#c3cbe0', 0.04);
  ell(ctx, 0.12, -0.78, 0.115, 0.115, '#c3cbe0', 0.04);
  ell(ctx, -0.12, -0.78, 0.085, 0.085, '#aef3ff', 0.025);
  ell(ctx, 0.12, -0.78, 0.085, 0.085, '#aef3ff', 0.025);
  eye(ctx, a, -0.12, -0.78, 0.055, 1, '#eafcff');
  eye(ctx, a, 0.12, -0.78, 0.055, -1, '#eafcff');
  shine(ctx, -0.16, -0.83, 0.025, 0.012, -0.6, 0.9);
  shine(ctx, 0.08, -0.83, 0.025, 0.012, -0.6, 0.9);
  mouth(ctx, a, 0, -0.62, 0.065);
  ctx.restore();
}

function tidal(ctx, a, c) {
  // water scarf
  const f = sway(a, 3 + a.flap * 6, 0.05 + a.flap * 0.06);
  live(ctx, `M-0.14 -0.54 Q${-0.5 + f} -0.5 ${-0.52 + f * 1.5} -0.22 Q${-0.4 + f} -0.3 ${-0.36 + f} -0.12 Q-0.3 -0.36 -0.14 -0.44 Z`, '#9be7ff', 0.04);
  heroLegs(ctx, c, '#eafcff');
  box(ctx, -0.21, -0.54, 0.42, 0.36, 0.1, c.main);
  shape(ctx, 'M-0.21 -0.3 Q-0.1 -0.38 0 -0.3 Q0.1 -0.22 0.21 -0.3 L0.21 -0.24 Q0.2 -0.18 0.11 -0.18 L-0.11 -0.18 Q-0.2 -0.18 -0.21 -0.24 Z', c.light, 0.03);
  // droplet emblem
  shape(ctx, 'M0 -0.5 Q0.08 -0.41 0.06 -0.37 Q0 -0.31 -0.06 -0.37 Q-0.08 -0.41 0 -0.5 Z', WHITE, 0.03);
  heroArms(ctx, a, c.main, '#eafcff');
  // head
  ctx.save();
  ctx.translate(0, sway(a, 2.3, 0.012));
  ell(ctx, 0, -0.76, 0.26, 0.25, '#d9a074');
  // wave-crest hair
  const curl = sway(a, 2, 0.02);
  live(ctx, `M-0.28 -0.76 Q-0.32 -1.1 0 -1.1 Q0.3 -1.12 ${0.4 + curl} ${-0.9} Q${0.44 + curl} -0.78 ${0.34 + curl} -0.76 Q${0.36} -0.86 0.26 -0.88 Q0.1 -0.98 -0.06 -0.9 Q-0.2 -0.88 -0.28 -0.76 Z`, '#9be7ff', 0.04);
  live(ctx, `M-0.14 -1.04 Q0.1 -1.1 0.3 -0.98`, null, 0.03, WHITE);
  // mask
  shape(ctx, 'M-0.27 -0.82 Q-0.14 -0.9 0 -0.82 Q0.14 -0.9 0.27 -0.82 Q0.26 -0.67 0.12 -0.67 Q0.04 -0.67 0 -0.73 Q-0.04 -0.67 -0.12 -0.67 Q-0.26 -0.67 -0.27 -0.82 Z', c.deep, 0.035);
  eyes(ctx, a, 0, -0.77, 0.115, 0.06);
  mouth(ctx, a, 0, -0.62, 0.06);
  ctx.restore();
  // bubbles
  for (let i = 0; i < 3; i++) {
    const k = (a.t * 0.35 + i / 3 + a.phase * 0.1) % 1;
    ctx.save();
    ctx.globalAlpha *= Math.sin(k * Math.PI) * 0.8;
    ell(ctx, (i - 1) * 0.36 + Math.sin(k * 6 + i) * 0.04, -0.3 - k * 0.8, 0.03 + i * 0.008, 0.03 + i * 0.008, 'rgba(255,255,255,0.35)', 0.02, 0, '#eafcff');
    ctx.restore();
  }
}

const DRAW = {
  nova, glorp, bolt, orbi,
  ember, bramble, hoot, frost,
  pinch, squawk, goldie, inky,
  comet, sprout, dynamo, tidal,
};

/**
 * Draw a character with its feet at (x, y). `size` is the pixel height of one
 * unit; a character is about 1.3 units tall.
 */
export function drawCharacter(ctx, id, x, y, size, anim, shades) {
  const fn = DRAW[id];
  if (!fn) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size, size);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  fn(ctx, anim, shades);
  ctx.restore();
}

/** A fresh animation state with a random phase. */
export function newAnim() {
  return {
    t: 0,
    phase: Math.random() * TAU,
    blink: 0,
    lookX: 0,
    lookY: 0,
    mood: 'idle',
    flap: 0,
    nextBlink: 1 + Math.random() * 3,
    blinkT: -1,
    nextLook: 2 + Math.random() * 3,
    lookTX: 0,
    lookTY: 0,
  };
}

/** Advance blinking and glancing. Call once per frame per character. */
export function tickAnim(a, t, dt) {
  a.t = t;
  a.nextBlink -= dt;
  if (a.nextBlink <= 0 && a.blinkT < 0) {
    a.blinkT = 0;
    a.nextBlink = 2 + Math.random() * 3.5;
  }
  if (a.blinkT >= 0) {
    a.blinkT += dt;
    const k = a.blinkT / 0.16;
    a.blink = k < 0.5 ? k * 2 : Math.max(0, 2 - k * 2);
    if (k >= 1) {
      a.blinkT = -1;
      a.blink = 0;
    }
  }
  a.nextLook -= dt;
  if (a.nextLook <= 0) {
    a.nextLook = 1.5 + Math.random() * 3.5;
    const glance = Math.random() < 0.6;
    a.lookTX = glance ? Math.random() * 2 - 1 : 0;
    a.lookTY = glance ? Math.random() * 1.2 - 0.6 : 0;
  }
  const f = Math.min(1, dt * 10);
  a.lookX += (a.lookTX - a.lookX) * f;
  a.lookY += (a.lookTY - a.lookY) * f;
}

export const CHARACTER_IDS = Object.keys(DRAW);

// Where each face sits (y, in units) and how much to zoom for a round portrait.
const FOCUS = {
  nova: [-0.76, 0.95], glorp: [-0.66, 0.84], bolt: [-0.76, 0.88], orbi: [-0.54, 0.92],
  ember: [-0.88, 0.8], bramble: [-0.7, 0.92], hoot: [-0.74, 0.88], frost: [-0.78, 0.9],
  pinch: [-0.46, 0.9], squawk: [-0.84, 0.86], goldie: [-0.42, 0.95], inky: [-0.64, 0.9],
  comet: [-0.76, 1], sprout: [-0.8, 0.9], dynamo: [-0.8, 0.9], tidal: [-0.78, 0.95],
};

/** Draw a head-and-shoulders portrait that fills a w x h box. */
export function drawPortrait(ctx, id, w, h, anim, shades) {
  const [fy, zoom] = FOCUS[id] || [-0.74, 0.9];
  const u = h * zoom;
  drawCharacter(ctx, id, w / 2, h * 0.52 - fy * u, u, anim, shades);
}
