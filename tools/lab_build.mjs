// Dev tool: bundle one entry file for the headless-browser labs (with the .hdr loader the game build uses).
// usage: node tools/lab_build.mjs <entry.js> <out.js>
import { build } from 'esbuild';
await build({ entryPoints: [process.argv[2]], outfile: process.argv[3], bundle: true, format: 'iife', loader: { '.hdr': 'binary' }, define: { __PACKS__: '{}' }, logLevel: 'error' });
