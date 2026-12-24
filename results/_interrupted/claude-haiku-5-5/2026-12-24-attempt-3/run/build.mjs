// Build: bundles src/main.js (+ three.js) into an IIFE and inlines it, along
// with styles.css, into a single standalone index.html.
// Usage: node build.mjs   (requires esbuild + three resolvable; see README)
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const root = path.dirname(new URL(import.meta.url).pathname);

const result = await build({
  entryPoints: [path.join(root, 'src/main.js')],
  bundle: true,
  write: false,
  format: 'iife',
  minify: true,
  target: ['es2019'],
  nodePaths: [path.join(root, 'node_modules')],
  legalComments: 'none'
});
const js = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const css = readFileSync(path.join(root, 'src/styles.css'), 'utf8');
const tpl = readFileSync(path.join(root, 'src/template.html'), 'utf8');
const html = tpl.replace('/*__CSS__*/', () => css).replace('/*__JS__*/', () => js);
writeFileSync(path.join(root, 'index.html'), html);
console.log('wrote index.html', (html.length / 1024).toFixed(0) + ' KB');
