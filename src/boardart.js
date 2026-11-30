// Paints the static board for a theme into a canvas. Called once per theme,
// size and rotation; the result is cached and blitted every frame.

import { TRACK, START, STAR_CELLS, HOME_COLUMN, YARD_ORIGIN, TRACK_LEN, pointOf } from './board.js';
import { TAU, rgba, lighten, darken, seeded, roundRectPath } from './util.js';

export function boardMetrics(size) {
  const margin = size * 0.034;
  return { margin, cell: (size - margin * 2) / 15 };
}

function starPath(ctx, x, y, r, points = 5, inner = 0.46, rot = 0) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const rad = i % 2 === 0 ? r : r * inner;
    const ang = rot - Math.PI / 2 + (i * Math.PI) / points;
    ctx.lineTo(x + Math.cos(ang) * rad, y + Math.sin(ang) * rad);
  }
  ctx.closePath();
}

const CENTRE_TRIANGLES = [
  [[6, 9], [9, 9]],
  [[6, 6], [6, 9]],
  [[6, 6], [9, 6]],
  [[9, 6], [9, 9]],
];

export function drawBoard(ctx, size, theme, rot, active) {
  const B = theme.board;
  const { margin: m, cell: c } = boardMetrics(size);
  const X = (g) => m + g * c;
  const seatOf = (corner) => (corner - rot + 4) % 4;
  const shadesOf = (corner) => theme.teams[seatOf(corner)].shades;
  const ink = B.line;
  const lw = B.flat ? Math.max(2, c * 0.085) : Math.max(1, c * 0.035);
  const rnd = seeded(theme.id.length * 977 + 13);

  ctx.clearRect(0, 0, size, size);
  ctx.lineJoin = 'round';

  // ------------------------------------------------------------ frame ---
  const fg = ctx.createLinearGradient(0, 0, size, size);
  fg.addColorStop(0, B.frame[0]);
  fg.addColorStop(1, B.frame[1]);
  roundRectPath(ctx, 0, 0, size, size, size * 0.055);
  ctx.fillStyle = fg;
  ctx.fill();
  ctx.save();
  ctx.clip();
  if (theme.id === 'pirate') {
    // wood grain
    ctx.strokeStyle = rgba('#2a1505', 0.22);
    ctx.lineWidth = 1;
    for (let i = 0; i < 46; i++) {
      const y = rnd() * size;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(size * 0.3, y + rnd() * 6 - 3, size * 0.7, y + rnd() * 6 - 3, size, y + rnd() * 4 - 2);
      ctx.stroke();
    }
  } else if (theme.id === 'space') {
    ctx.strokeStyle = rgba('#7cf5ff', 0.16);
    ctx.lineWidth = 1;
    for (let i = 0; i < 26; i++) {
      const p = rnd() * size;
      ctx.beginPath();
      if (i % 2) {
        ctx.moveTo(p, 0);
        ctx.lineTo(p, m);
        ctx.moveTo(p, size - m);
        ctx.lineTo(p, size);
      } else {
        ctx.moveTo(0, p);
        ctx.lineTo(m, p);
        ctx.moveTo(size - m, p);
        ctx.lineTo(size, p);
      }
      ctx.stroke();
    }
  } else if (theme.id === 'hero') {
    ctx.fillStyle = rgba('#ffffff', 0.35);
    for (let y = 2; y < size; y += 7) for (let x = (Math.round(y / 7) % 2) * 3.5; x < size; x += 7) {
      ctx.beginPath();
      ctx.arc(x, y, 1.2, 0, TAU);
      ctx.fill();
    }
  } else if (theme.id === 'wizard') {
    ctx.fillStyle = rgba('#ffd36b', 0.5);
    for (let i = 0; i < 40; i++) {
      const edge = Math.floor(rnd() * 4);
      const t = rnd() * size;
      const d = rnd() * m * 0.7 + m * 0.15;
      const [x, y] = edge === 0 ? [t, d] : edge === 1 ? [t, size - d] : edge === 2 ? [d, t] : [size - d, t];
      starPath(ctx, x, y, 1.5 + rnd() * 2.2, 4, 0.35, rnd());
      ctx.fill();
    }
  }
  ctx.restore();
  if (B.flat) {
    roundRectPath(ctx, lw / 2, lw / 2, size - lw, size - lw, size * 0.055);
    ctx.lineWidth = lw;
    ctx.strokeStyle = ink;
    ctx.stroke();
  }
  roundRectPath(ctx, m * 0.42, m * 0.42, size - m * 0.84, size - m * 0.84, size * 0.04);
  ctx.lineWidth = Math.max(1.5, m * 0.13);
  ctx.strokeStyle = B.rim;
  if (B.glow) {
    ctx.shadowColor = B.rim;
    ctx.shadowBlur = m * 0.8;
  }
  ctx.stroke();
  ctx.shadowBlur = 0;

  // -------------------------------------------------------- playfield ---
  roundRectPath(ctx, m - 1, m - 1, size - 2 * m + 2, size - 2 * m + 2, c * 0.5);
  ctx.fillStyle = B.base;
  ctx.fill();
  ctx.save();
  ctx.clip();

  if (theme.id === 'wizard' || theme.id === 'pirate') {
    for (let i = 0; i < 260; i++) {
      ctx.fillStyle = rgba(theme.id === 'wizard' ? '#7a5a1f' : '#6b3f14', 0.05 + rnd() * 0.07);
      ctx.beginPath();
      ctx.arc(m + rnd() * 15 * c, m + rnd() * 15 * c, 0.5 + rnd() * 1.6, 0, TAU);
      ctx.fill();
    }
  } else if (theme.id === 'space') {
    for (let i = 0; i < 110; i++) {
      ctx.fillStyle = rgba('#ffffff', 0.15 + rnd() * 0.5);
      ctx.beginPath();
      ctx.arc(m + rnd() * 15 * c, m + rnd() * 15 * c, 0.3 + rnd() * 0.9, 0, TAU);
      ctx.fill();
    }
  }

  // ------------------------------------------------------------ yards ---
  for (let corner = 0; corner < 4; corner++) {
    const s = shadesOf(corner);
    const on = active[seatOf(corner)];
    const [ox, oy] = YARD_ORIGIN[corner];
    const pad = c * 0.16;
    const x = X(ox) + pad;
    const y = X(oy) + pad;
    const w = c * 6 - pad * 2;
    const g = ctx.createLinearGradient(x, y, x + w, y + w);
    g.addColorStop(0, B.glow ? s.main : s.light);
    g.addColorStop(1, B.glow ? s.deep : s.main);
    roundRectPath(ctx, x, y, w, w, c * 0.75);
    if (B.glow) {
      ctx.shadowColor = s.main;
      ctx.shadowBlur = c * 0.7;
    }
    ctx.fillStyle = B.flat ? s.main : g;
    ctx.fill();
    ctx.shadowBlur = 0;

    // per-theme pattern on the yard
    ctx.save();
    ctx.clip();
    const cx = x + w / 2;
    const cy = y + w / 2;
    if (theme.id === 'hero') {
      ctx.fillStyle = rgba('#ffffff', 0.28);
      for (let j = 0; j < 30; j++) for (let i = 0; i < 30; i++) {
        const px = x + i * c * 0.22 + (j % 2) * c * 0.11;
        const py = y + j * c * 0.19;
        const d = Math.hypot(px - x, py - y) / (w * 1.4);
        const r = c * 0.075 * (1 - d);
        if (r > 0.3) {
          ctx.beginPath();
          ctx.arc(px, py, r, 0, TAU);
          ctx.fill();
        }
      }
    } else if (theme.id === 'space') {
      ctx.strokeStyle = rgba('#ffffff', 0.2);
      ctx.lineWidth = 1;
      for (let i = 1; i <= 3; i++) {
        ctx.beginPath();
        ctx.ellipse(cx, cy, c * (1.6 + i * 0.75), c * (0.9 + i * 0.5), -0.5, 0, TAU);
        ctx.stroke();
      }
    } else if (theme.id === 'wizard') {
      ctx.strokeStyle = rgba('#ffffff', 0.3);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(cx, cy, c * 2.78, 0, TAU);
      ctx.stroke();
      ctx.fillStyle = rgba('#ffffff', 0.5);
      for (let i = 0; i < 8; i++) {
        starPath(ctx, cx + Math.cos((i * TAU) / 8 + 0.39) * c * 2.78, cy + Math.sin((i * TAU) / 8 + 0.39) * c * 2.78, c * 0.13, 4, 0.4);
        ctx.fill();
      }
    } else if (theme.id === 'pirate') {
      ctx.strokeStyle = rgba('#ffffff', 0.26);
      ctx.lineWidth = 1.4;
      for (let j = 0; j < 9; j++) {
        ctx.beginPath();
        for (let i = 0; i <= 12; i++) {
          const px = x + (i / 12) * w;
          const py = y + (j + 0.5) * (w / 9) + Math.sin(i * 1.6 + j) * c * 0.1;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }
    }
    ctx.restore();

    roundRectPath(ctx, x, y, w, w, c * 0.75);
    ctx.lineWidth = lw;
    ctx.strokeStyle = B.flat ? ink : rgba(s.deep, 0.7);
    ctx.stroke();

    // inner pad
    const px = X(ox + 1) - c * 0.05;
    const pw = c * 4.1;
    const py = X(oy + 1) - c * 0.05;
    roundRectPath(ctx, px, py, pw, pw, c * 0.6);
    ctx.fillStyle = B.glow ? rgba('#070820', 0.78) : B.flat ? '#ffffff' : lighten(s.pale, 0.55);
    ctx.fill();
    ctx.lineWidth = lw;
    ctx.strokeStyle = B.flat ? ink : rgba(s.deep, 0.5);
    ctx.stroke();

    // token spots
    for (let k = 0; k < 4; k++) {
      const [gx, gy] = pointOf(corner, -1, k);
      const sx = X(gx);
      const sy = X(gy);
      const rg = ctx.createRadialGradient(sx - c * 0.15, sy - c * 0.2, c * 0.05, sx, sy, c * 0.7);
      rg.addColorStop(0, s.light);
      rg.addColorStop(1, s.main);
      ctx.beginPath();
      ctx.arc(sx, sy, c * 0.66, 0, TAU);
      ctx.fillStyle = B.flat ? s.main : rg;
      ctx.fill();
      ctx.lineWidth = lw;
      ctx.strokeStyle = B.flat ? ink : s.dark;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(sx, sy, c * 0.44, 0, TAU);
      ctx.lineWidth = Math.max(1, c * 0.05);
      ctx.strokeStyle = rgba('#ffffff', 0.5);
      ctx.stroke();
    }

    if (!on) {
      roundRectPath(ctx, x - 1, y - 1, w + 2, w + 2, c * 0.75);
      ctx.fillStyle = rgba(B.base, B.glow ? 0.62 : 0.55);
      ctx.fill();
    }
  }

  // ------------------------------------------------------------ tiles ---
  const gap = B.flat ? 0 : c * 0.045;
  const tile = (gx, gy, a, b, edge, glowColor) => {
    const x = X(gx) + gap;
    const y = X(gy) + gap;
    const w = c - gap * 2;
    roundRectPath(ctx, x, y, w, w, B.radius * c);
    if (B.flat) {
      ctx.fillStyle = a;
    } else {
      const g = ctx.createLinearGradient(x, y, x, y + w);
      g.addColorStop(0, a);
      g.addColorStop(1, b);
      ctx.fillStyle = g;
    }
    if (glowColor) {
      ctx.shadowColor = glowColor;
      ctx.shadowBlur = c * 0.55;
    }
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = lw;
    ctx.strokeStyle = edge;
    ctx.stroke();
    if (!B.flat) {
      ctx.beginPath();
      ctx.moveTo(x + B.radius * c, y + 1.2);
      ctx.lineTo(x + w - B.radius * c, y + 1.2);
      ctx.lineWidth = 1;
      ctx.strokeStyle = rgba('#ffffff', B.glow ? 0.22 : 0.6);
      ctx.stroke();
    }
  };
  const colourTile = (gx, gy, s) => tile(gx, gy, B.glow ? s.main : s.light, B.glow ? s.dark : s.main, B.flat ? ink : s.dark, B.glow ? s.main : null);

  const startCorner = new Map(START.map((idx, corner) => [idx, corner]));
  TRACK.forEach(([gx, gy], idx) => {
    if (startCorner.has(idx)) colourTile(gx, gy, shadesOf(startCorner.get(idx)));
    else tile(gx, gy, B.tile[0], B.tile[1], B.tileEdge);
  });
  for (let corner = 0; corner < 4; corner++) {
    for (const [gx, gy] of HOME_COLUMN[corner]) colourTile(gx, gy, shadesOf(corner));
  }

  // stars on the safe cells
  const drawStar = (gx, gy, fill, stroke) => {
    starPath(ctx, X(gx) + c / 2, X(gy) + c / 2 + c * 0.02, c * 0.3);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = Math.max(1, c * 0.05);
    ctx.strokeStyle = stroke;
    ctx.stroke();
  };
  for (const idx of STAR_CELLS) {
    const [gx, gy] = TRACK[idx];
    drawStar(gx, gy, B.glow ? B.star : rgba(B.star, 0.2), B.star);
  }
  for (let corner = 0; corner < 4; corner++) {
    const [gx, gy] = TRACK[START[corner]];
    drawStar(gx, gy, '#ffffff', B.flat ? ink : shadesOf(corner).deep);
  }

  // arrows where each colour turns into its home column
  for (let corner = 0; corner < 4; corner++) {
    const [gx, gy] = TRACK[(START[corner] + 50) % TRACK_LEN];
    const [hx, hy] = HOME_COLUMN[corner][0];
    const ang = Math.atan2(hy - gy, hx - gx);
    ctx.save();
    ctx.translate(X(gx) + c / 2, X(gy) + c / 2);
    ctx.rotate(ang);
    ctx.beginPath();
    ctx.moveTo(c * 0.26, 0);
    ctx.lineTo(-c * 0.14, -c * 0.24);
    ctx.lineTo(-c * 0.04, 0);
    ctx.lineTo(-c * 0.14, c * 0.24);
    ctx.closePath();
    ctx.fillStyle = shadesOf(corner).main;
    ctx.fill();
    ctx.lineWidth = Math.max(1, c * 0.045);
    ctx.strokeStyle = B.flat ? ink : shadesOf(corner).deep;
    ctx.stroke();
    ctx.restore();
  }

  // ----------------------------------------------------------- centre ---
  const mx = X(7.5);
  for (let corner = 0; corner < 4; corner++) {
    const s = shadesOf(corner);
    const [[ax, ay], [bx, by]] = CENTRE_TRIANGLES[corner];
    ctx.beginPath();
    ctx.moveTo(X(ax), X(ay));
    ctx.lineTo(X(bx), X(by));
    ctx.lineTo(mx, mx);
    ctx.closePath();
    const g = ctx.createLinearGradient((X(ax) + X(bx)) / 2, (X(ay) + X(by)) / 2, mx, mx);
    g.addColorStop(0, B.glow ? s.dark : s.main);
    g.addColorStop(1, B.glow ? s.main : s.light);
    ctx.fillStyle = B.flat ? s.main : g;
    ctx.fill();
    ctx.lineWidth = lw;
    ctx.strokeStyle = B.flat ? ink : rgba(s.deep, 0.8);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(mx, mx, c * 0.5, 0, TAU);
  ctx.fillStyle = B.centre;
  ctx.fill();
  ctx.lineWidth = Math.max(1.5, c * 0.08);
  ctx.strokeStyle = B.rim;
  ctx.stroke();
  starPath(ctx, mx, mx, c * 0.3, theme.id === 'wizard' ? 4 : theme.id === 'hero' ? 8 : 5, theme.id === 'hero' ? 0.6 : 0.42);
  ctx.fillStyle = B.flat ? theme.ui.accent : B.rim;
  ctx.fill();

  ctx.restore();

  // playfield edge
  roundRectPath(ctx, m - 1, m - 1, size - 2 * m + 2, size - 2 * m + 2, c * 0.5);
  ctx.lineWidth = lw;
  ctx.strokeStyle = B.flat ? ink : rgba(darken(B.frame[1], 0.4), 0.7);
  ctx.stroke();
}
