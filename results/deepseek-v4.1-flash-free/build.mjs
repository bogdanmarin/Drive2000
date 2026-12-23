import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = dirname(fileURLToPath(import.meta.url));
const src = (p) => resolve(root, 'src', p);

const t0 = Date.now();
const result = await build({
  entryPoints: [src('main.js')],
  bundle: true,
  format: 'iife',
  target: ['es2020'],
  minify: !process.argv.includes('--dev'),
  legalComments: 'none',
  write: false,
  logLevel: 'warning',
});
const js = result.outputFiles[0].text;
const css = readFileSync(src('style.css'), 'utf8');
let html = readFileSync(src('index.template.html'), 'utf8');
// Use function replacers so `$&`-style sequences inside the bundle are not interpreted.
html = html.replace('/*__CSS__*/', () => css);
html = html.replace('/*__JS__*/', () => js.replace(/<\/script/gi, '<\\/script'));
writeFileSync(resolve(root, 'index.html'), html);
console.log(`built index.html ${(html.length / 1024).toFixed(0)} KB in ${Date.now() - t0} ms`);
