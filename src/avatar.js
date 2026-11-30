// Draws one character of the Custom Hero Teams pack as a round portrait in a
// glowing team-coloured ring. It reuses the same animation state as the drawn
// characters (blink, glance, mood, flap), so idle bobbing, hops, cheering and
// sulking all work with custom pictures, including the player's own PNGs.

import { TAU } from './util.js';

const INK = '#1d1233';

/**
 * Draw the badge centred on (0, 0) in unit space: radius 0.5 is the picture,
 * the ring sits just outside it.
 */
function badge(ctx, member, shades, accent, a, glowOn) {
  const t = a.t + a.phase;
  const mood = a.mood;
  const R = 0.5;
  // idle bob and breathing, bigger when cheering
  const bob = Math.sin(t * 2.2) * (mood === 'cheer' ? 0.05 : 0.018);
  const cheer = mood === 'cheer' ? Math.abs(Math.sin(t * 9)) * 0.1 : 0;
  const tilt = mood === 'sad' ? 0.18 + Math.sin(t * 2) * 0.03 : mood === 'cheer' ? Math.sin(t * 9) * 0.1 : mood === 'dizzy' ? Math.sin(t * 14) * 0.14 : Math.sin(t * 1.4) * 0.02;
  const blinkDip = a.blink * 0.05;
  const sad = mood === 'sad' ? 1 : 0;
  const sx = 1 + (mood === 'cheer' ? Math.sin(t * 9) * 0.03 : 0);
  const sy = (1 - blinkDip) * (1 + (mood === 'happy' ? 0.02 : 0));

  ctx.save();
  ctx.translate(0, -0.62 + bob - cheer);
  ctx.rotate(tilt);
  ctx.scale(sx * (1 - sad * 0.04), sy * (1 - sad * 0.04));

  // soft glow behind the ring
  if (glowOn) {
    ctx.save();
    const g = ctx.createRadialGradient(0, 0, R * 0.9, 0, 0, R * 1.55);
    g.addColorStop(0, accent + 'cc');
    g.addColorStop(1, accent + '00');
    ctx.globalAlpha = 0.55 + 0.25 * Math.sin(t * 3) + (mood === 'cheer' ? 0.2 : 0);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, R * 1.55, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  // outer ring
  ctx.beginPath();
  ctx.arc(0, 0, R + 0.1, 0, TAU);
  ctx.fillStyle = INK;
  ctx.fill();
  const rg = ctx.createLinearGradient(-R, -R, R, R);
  rg.addColorStop(0, shades.light);
  rg.addColorStop(0.5, shades.main);
  rg.addColorStop(1, shades.dark);
  ctx.beginPath();
  ctx.arc(0, 0, R + 0.075, 0, TAU);
  ctx.fillStyle = rg;
  ctx.fill();
  // accent trim
  ctx.beginPath();
  ctx.arc(0, 0, R + 0.015, 0, TAU);
  ctx.lineWidth = 0.035;
  ctx.strokeStyle = accent;
  ctx.stroke();

  // picture, clipped to a circle
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, R, 0, TAU);
  ctx.clip();
  const img = member && member.img;
  if (img) {
    const side = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height) || 1;
    const sxp = ((img.naturalWidth || img.width) - side) / 2;
    const syp = ((img.naturalHeight || img.height) - side) / 2;
    ctx.drawImage(img, sxp, syp, side, side, -R, -R, R * 2, R * 2);
  } else {
    // no picture yet: the first letter on the team colour
    ctx.fillStyle = shades.main;
    ctx.fillRect(-R, -R, R * 2, R * 2);
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 ${R * 1.2}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(member && member.name ? member.name[0].toUpperCase() : '?', 0, 0.04);
  }
  // a quick eyelid wash on blink, and a dim wash when sulking
  if (a.blink > 0.05) {
    ctx.fillStyle = `rgba(0,0,0,${0.12 * a.blink})`;
    ctx.fillRect(-R, -R * 0.1, R * 2, R * 0.3);
  }
  if (sad) {
    ctx.fillStyle = 'rgba(30,24,70,0.38)';
    ctx.fillRect(-R, -R, R * 2, R * 2);
  }
  // glassy highlight
  const hl = ctx.createLinearGradient(0, -R, 0, R * 0.2);
  hl.addColorStop(0, 'rgba(255,255,255,0.4)');
  hl.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = hl;
  ctx.beginPath();
  ctx.ellipse(-R * 0.18, -R * 0.55, R * 0.62, R * 0.32, -0.35, 0, TAU);
  ctx.fill();
  ctx.restore();

  // dizzy stars
  if (mood === 'dizzy') {
    ctx.fillStyle = '#fff4a8';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.025;
    for (let i = 0; i < 3; i++) {
      const ang = t * 6 + (i * TAU) / 3;
      ctx.beginPath();
      ctx.arc(Math.cos(ang) * R * 0.95, -R * 1.05 + Math.sin(ang) * 0.1, 0.07, 0, TAU);
      ctx.fill();
      ctx.stroke();
    }
  }
  // sweat drop when sulking
  if (sad) {
    ctx.fillStyle = '#9fe3ff';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.025;
    const d = (t * 0.6) % 1;
    ctx.beginPath();
    ctx.ellipse(R * 0.78, -R * 0.45 + d * 0.3, 0.05, 0.075, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * What a portrait grows while it travels: flapping wings when it flies, fins
 * and a tail when it swims. Drawn behind the badge.
 */
function limbs(ctx, a, accent, shades) {
  const k = Math.min(1, a.moveAmt || 0);
  if (k < 0.02) return;
  const t = a.t * (a.mode === 'fly' ? 14 : 7) + a.phase;
  const flap = Math.sin(t);
  ctx.save();
  ctx.translate(0, -0.62);
  ctx.globalAlpha = k;
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);
    if (a.mode === 'fly') {
      ctx.translate(0.46, -0.05);
      ctx.rotate(-0.5 + flap * 0.55);
      ctx.beginPath();
      ctx.ellipse(0.3, 0, 0.36, 0.14, 0, 0, TAU);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.lineWidth = 0.04;
      ctx.strokeStyle = INK;
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(0.28, 0.02, 0.24, 0.07, 0, 0, TAU);
      ctx.fillStyle = accent;
      ctx.globalAlpha = k * 0.55;
      ctx.fill();
    } else {
      ctx.translate(0.52, 0.12);
      ctx.rotate(0.5 + flap * 0.3);
      ctx.beginPath();
      ctx.moveTo(0, -0.1);
      ctx.quadraticCurveTo(0.3, -0.05, 0.28, 0.2);
      ctx.quadraticCurveTo(0.1, 0.12, 0, 0.1);
      ctx.closePath();
      ctx.fillStyle = shades.light;
      ctx.fill();
      ctx.lineWidth = 0.04;
      ctx.strokeStyle = INK;
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.restore();
}

/**
 * Draw a character like drawCharacter() does: feet at (x, y), `size` pixels
 * per unit. `team` is a custom team, `k` the member index (0 to 3).
 */
export function drawAvatar(ctx, team, k, x, y, size, anim, shades, glow = true) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size, size);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (anim.mode === 'fly' || anim.mode === 'swim') limbs(ctx, anim, team.accent || shades.light, shades);
  badge(ctx, team.members[k], shades, team.accent || shades.light, anim, glow);
  ctx.restore();
}

/** A head-and-shoulders portrait filling a w x h box (plates, podium). */
export function drawAvatarPortrait(ctx, team, k, w, h, anim, shades) {
  const u = Math.min(w, h) / 1.3;
  drawAvatar(ctx, team, k, w / 2, h * 0.5 + u * 0.62, u, anim, shades, false);
}
