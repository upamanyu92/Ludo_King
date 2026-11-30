// Bundles src/ into one self-contained file: www/index.html.
// Fonts, styles and scripts are all inlined so the game runs offline,
// inside the Android wrapper, and as a single shareable web page.
import { build } from 'esbuild';
import { readFile, writeFile, mkdir, readdir, cp } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.dirname(fileURLToPath(import.meta.url));
const r = (...p) => path.join(root, ...p);
const dev = process.argv.includes('--dev');

const FONTS = [
  { family: 'Baloo 2', weight: '400 800', file: '@fontsource-variable/baloo-2/files/baloo-2-latin-wght-normal.woff2' },
  { family: 'Oxanium', weight: '700', file: '@fontsource/oxanium/files/oxanium-latin-700-normal.woff2' },
  { family: 'Almendra', weight: '700', file: '@fontsource/almendra/files/almendra-latin-700-normal.woff2' },
  { family: 'Pirata One', weight: '400', file: '@fontsource/pirata-one/files/pirata-one-latin-400-normal.woff2' },
  { family: 'Bangers', weight: '400', file: '@fontsource/bangers/files/bangers-latin-400-normal.woff2' },
];

const fontRules = [];
for (const f of FONTS) {
  const data = await readFile(r('node_modules', f.file));
  fontRules.push(
    `@font-face{font-family:"${f.family}";font-style:normal;font-weight:${f.weight};font-display:swap;` +
    `src:url(data:font/woff2;base64,${data.toString('base64')}) format("woff2");}`
  );
}

// The Custom Hero Teams pack: teams.json and every picture beside it are built
// into the page, so a single html file still has all its heroes. The same
// folder is also copied next to index.html, where the game looks for edited
// files first.
const packDir = r('public', 'themes', 'custom-teams');
const MIME = { '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp' };
let packJson = 'null';
try {
  packJson = JSON.stringify(JSON.parse(await readFile(path.join(packDir, 'teams.json'), 'utf8')));
} catch (err) {
  console.warn('public/themes/custom-teams/teams.json is missing or not valid JSON; using the plain defaults.', err.message);
}
const packFiles = {};
let packBytes = 0;
try {
  for (const name of await readdir(path.join(packDir, 'avatars'))) {
    const mime = MIME[path.extname(name).toLowerCase()];
    if (!mime) continue;
    const data = await readFile(path.join(packDir, 'avatars', name));
    packBytes += data.length;
    if (packBytes > 1.5 * 1024 * 1024) {
      console.warn(`Skipped ${name}: the built-in avatars would be over 1.5 MB. It is still loaded from the avatars folder.`);
      continue;
    }
    packFiles['avatars/' + name] = `data:${mime};base64,${data.toString('base64')}`;
  }
} catch {
  /* no avatars folder: the game falls back to initials */
}

const js = await build({
  define: { __PACK_JSON__: packJson, __PACK_FILES__: JSON.stringify(packFiles) },
  entryPoints: [r('src/main.js')],
  bundle: true,
  format: 'iife',
  target: ['es2020'],
  minify: !dev,
  write: false,
  legalComments: 'none',
});

const css = await build({
  entryPoints: [r('src/styles.css')],
  bundle: true,
  minify: !dev,
  write: false,
});

const template = await readFile(r('src/index.html'), 'utf8');
const html = template
  .replace('/*__FONTS__*/', () => fontRules.join('\n'))
  .replace('/*__CSS__*/', () => css.outputFiles[0].text)
  .replace('/*__JS__*/', () => js.outputFiles[0].text.replace(/<\/script/gi, '<\\/script'));

await mkdir(r('www'), { recursive: true });
await writeFile(r('www/index.html'), html);
try {
  await cp(r('public'), r('www'), { recursive: true });
} catch {
  /* no public folder */
}
console.log(`www/index.html  ${(html.length / 1024).toFixed(0)} KB`);
