// Dev tool: renders every character in several moods for visual review.
import { THEMES, THEME_IDS } from '../src/themes.js';
import { drawCharacter, newAnim } from '../src/characters.js';

const moods = ['idle', 'cheer', 'sad', 'dizzy', 'happy'];
const cell = 190;
const cv = document.createElement('canvas');
cv.width = cell * 4 * 2;
cv.height = cell * THEME_IDS.length * moods.length * 0 + cell * 8 * 2;
document.body.style.margin = '0';
document.body.appendChild(cv);
cv.style.width = cv.width / 2 + 'px';
const ctx = cv.getContext('2d');
ctx.scale(2, 2);
const params = new URLSearchParams(location.search);
const T = parseFloat(params.get('t') || '1.3');
const only = params.get('moods') ? params.get('moods').split(',') : ['idle', 'cheer'];
let row = 0;
for (const id of THEME_IDS) {
  const th = THEMES[id];
  for (const mood of only) {
    const g = ctx.createLinearGradient(0, row * cell, 0, (row + 1) * cell);
    g.addColorStop(0, th.ui.bg[0]);
    g.addColorStop(1, th.ui.bg[1]);
    ctx.fillStyle = g;
    ctx.fillRect(0, row * cell, cell * 4, cell);
    th.teams.forEach((tm, i) => {
      const a = newAnim();
      a.t = T; a.phase = i; a.mood = mood; a.flap = mood === 'cheer' ? 1 : 0;
      a.lookX = mood === 'idle' ? 0.6 : 0;
      const x = i * cell + cell / 2;
      const y = row * cell + cell - 22;
      ctx.fillStyle = 'rgba(0,0,0,.25)';
      ctx.beginPath(); ctx.ellipse(x, y, 48, 12, 0, 0, 7); ctx.fill();
      drawCharacter(ctx, tm.char, x, y, 112, a, tm.shades);
      ctx.fillStyle = '#fff'; ctx.font = '12px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(tm.name + ' / ' + mood, x, row * cell + 14);
    });
    row++;
  }
}
document.title = 'ready';
