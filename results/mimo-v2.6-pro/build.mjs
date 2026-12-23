// Route 2000 — build script: bundle JS + inline CSS into a single index.html
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const root = dirname(fileURLToPath(import.meta.url));

const result = await build({
  entryPoints: [join(root, 'src', 'main.js')],
  bundle: true,
  minify: true,
  format: 'iife',
  target: ['es2020'],
  write: false,
  legalComments: 'none',
  logLevel: 'info',
});

const js = result.outputFiles[0].text;
const css = readFileSync(join(root, 'styles.css'), 'utf8');
const template = readFileSync(join(root, 'src', 'template.html'), 'utf8');

const html = template
  .replace('/*__CSS__*/', () => css)
  .replace('/*__JS__*/', () => js.replace(/<\/script>/gi, '<\\/script>'));

mkdirSync(root, { recursive: true });
writeFileSync(join(root, 'index.html'), html);
console.log(`index.html written (${(html.length / 1024).toFixed(1)} kB)`);
