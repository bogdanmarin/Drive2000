// Bundles src/main.js with three.js into a single offline index.html.
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'fs';

const result = await build({
  entryPoints: ['src/main.js'],
  bundle: true,
  minify: true,
  format: 'iife',
  write: false,
  target: ['es2019'],
  legalComments: 'none',
});
const js = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const css = readFileSync('src/styles.css', 'utf8');
let html = readFileSync('src/index.html', 'utf8');
html = html.replace('/*__CSS__*/', () => css).replace('/*__JS__*/', () => js);
writeFileSync('index.html', html);
console.log('wrote index.html', (html.length / 1024).toFixed(0), 'KB');
