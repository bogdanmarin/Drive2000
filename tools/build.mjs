import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
mkdirSync(join(root, 'dist'), { recursive: true });

await build({
  entryPoints: [join(root, 'src/main.js')],
  bundle: true,
  format: 'iife',
  minify: true,
  target: ['es2020'],
  outfile: join(root, 'dist/game.js'),
  legalComments: 'none',
  logLevel: 'warning',
});

const html = readFileSync(join(root, 'index.html'), 'utf8');
const css = readFileSync(join(root, 'styles.css'), 'utf8');
const js = readFileSync(join(root, 'dist/game.js'), 'utf8');
const single = html
  .replace('<link rel="stylesheet" href="./styles.css" />', () => `<style>\n${css}\n</style>`)
  .replace('<script src="./dist/game.js"></script>', () => `<script>\n${js}\n</script>`);

writeFileSync(join(root, 'dist/index.html'), single);
writeFileSync(join(root, 'route2000.html'), single);
console.log('built dist/game.js, dist/index.html, route2000.html (' + (single.length / 1024).toFixed(0) + ' KB)');
