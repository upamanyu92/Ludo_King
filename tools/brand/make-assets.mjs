// Writes the app icon artwork (SVG) used for the Android launcher icons, the
// Play Store icon and the feature graphic. Run tools/brand/render.sh to turn them into PNGs.
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const dir = path.dirname(fileURLToPath(import.meta.url));
const INK = '#1d1233';
const C = { red: '#e5384f', green: '#2fb86a', yellow: '#f5b82e', blue: '#2f7bf5' };

const star = (cx, cy, r, fill) => {
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const rr = i % 2 ? r * 0.46 : r;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    pts.push(`${(cx + Math.cos(a) * rr).toFixed(1)},${(cy + Math.sin(a) * rr).toFixed(1)}`);
  }
  return `<polygon points="${pts.join(' ')}" fill="${fill}" stroke="${INK}" stroke-width="7" stroke-linejoin="round"/>`;
};
// a round token with a highlight, centred at cx,cy
const token = (cx, cy, r, fill) => `<g>
<circle cx="${cx}" cy="${cy + r * 0.12}" r="${r}" fill="rgba(0,0,0,.28)"/>
<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" stroke="${INK}" stroke-width="7"/>
<circle cx="${cx}" cy="${cy}" r="${r * 0.62}" fill="none" stroke="rgba(255,255,255,.55)" stroke-width="5"/>
<ellipse cx="${cx - r * 0.3}" cy="${cy - r * 0.38}" rx="${r * 0.28}" ry="${r * 0.16}" fill="#fff" opacity=".8" transform="rotate(-30 ${cx - r * 0.3} ${cy - r * 0.38})"/></g>`;

// the mark: four tokens around a gold star, in a 432 box (safe zone: the middle ~66%)
function mark() {
  const o = 62;
  return `${token(216 - o, 216 - o, 44, C.green)}${token(216 + o, 216 - o, 44, C.yellow)}${token(216 - o, 216 + o, 44, C.red)}${token(216 + o, 216 + o, 44, C.blue)}
<circle cx="216" cy="216" r="50" fill="#fff6d6" stroke="${INK}" stroke-width="7"/>${star(216, 216, 40, '#ffb82e')}`;
}
const bgDefs = `<defs><radialGradient id="bg" cx=".5" cy=".35" r=".9"><stop offset="0" stop-color="#3b2d96"/><stop offset="1" stop-color="#120c3d"/></radialGradient></defs>`;

await writeFile(path.join(dir, 'icon-foreground.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 432 432">${mark()}</svg>\n`);
await writeFile(path.join(dir, 'icon-background.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 432 432">${bgDefs}<rect width="432" height="432" fill="url(#bg)"/><g fill="#fff" opacity=".07"><circle cx="60" cy="70" r="3"/><circle cx="360" cy="90" r="2.5"/><circle cx="90" cy="360" r="2.5"/><circle cx="350" cy="350" r="3"/></g></svg>\n`);
// full-bleed square icon (Play Store 512 and legacy launcher): background + mark scaled up a little
await writeFile(path.join(dir, 'icon-full.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 432 432">${bgDefs}<rect width="432" height="432" fill="url(#bg)"/><g transform="translate(216 216) scale(1.22) translate(-216 -216)">${mark()}</g></svg>\n`);
// feature graphic 1024 x 500
await writeFile(path.join(dir, 'feature.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 500">
<defs><radialGradient id="g" cx=".28" cy=".4" r="1"><stop offset="0" stop-color="#4a3bb5"/><stop offset="1" stop-color="#0f0a36"/></radialGradient></defs>
<rect width="1024" height="500" fill="url(#g)"/>
<g opacity=".08" fill="#fff"><path d="M0 500V380h60v-50h50v90h40v-70h60v110z"/><path d="M200 500V360h50v-40h40v80h50v-60h60v160z"/><path d="M640 500V350h60v-60h50v100h60v-40h70v150z"/><path d="M880 500V380h50v-50h40v80h54v90z"/></g>
<g transform="translate(40 34) scale(.97)">${mark()}</g>
<text x="500" y="228" font-family="Bangers, Impact, 'Arial Black', sans-serif" font-size="128" fill="#ffb82e" stroke="${INK}" stroke-width="10" paint-order="stroke" letter-spacing="3">LUDO REALMS</text>
<text x="504" y="292" font-family="'Baloo 2', 'Trebuchet MS', Arial, sans-serif" font-weight="700" font-size="40" fill="#fff6d6">Roll. Race. Knock them out.</text>
<g font-family="'Baloo 2', 'Trebuchet MS', Arial, sans-serif" font-weight="700" font-size="26" fill="#1d1233">
<rect x="504" y="330" width="170" height="48" rx="24" fill="#ffd166"/><text x="589" y="363" text-anchor="middle">2-4 players</text>
<rect x="690" y="330" width="150" height="48" rx="24" fill="#8be9ff"/><text x="765" y="363" text-anchor="middle">Bluetooth</text>
<rect x="856" y="330" width="130" height="48" rx="24" fill="#d6f56b"/><text x="921" y="363" text-anchor="middle">6 realms</text></g>
</svg>\n`);
console.log('brand SVGs written');
