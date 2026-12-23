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

const html = readFileSync(join(root, 'src/index.template.html'), 'utf8');
const css = readFileSync(join(root, 'styles.css'), 'utf8');
const js = readFileSync(join(root, 'dist/game.js'), 'utf8');

const cssTag = '<link rel="stylesheet" href="./styles.css" />';
const jsTag = '<script src="./dist/game.js"></script>';
if (!html.includes(cssTag) || !html.includes(jsTag)) {
  throw new Error('template is missing the css/js tags');
}
const single = html
  .replace(cssTag, () => `<style>\n${css}\n</style>`)
  .replace(jsTag, () => `<script>\n${js}\n</script>`);

// standalone builds everywhere: root index.html, dist/index.html and route2000.html
writeFileSync(join(root, 'dist/index.html'), single);
writeFileSync(join(root, 'route2000.html'), single);
writeFileSync(join(root, 'index.html'), single);
console.log('built dist/game.js, dist/index.html, index.html, route2000.html (' + (single.length / 1024).toFixed(0) + ' KB)');
