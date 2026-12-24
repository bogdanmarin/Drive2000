// Bundles src/main.js with esbuild and inlines the result into a single offline index.html.
import * as esbuild from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';

const css = readFileSync('styles.css', 'utf8');
const result = await esbuild.build({
  entryPoints: ['src/main.js'],
  bundle: true,
  minify: true,
  format: 'iife',
  target: 'es2020',
  write: false,
  legalComments: 'none',
});
const js = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const tpl = readFileSync('template.html', 'utf8');
const html = tpl.replace('/*__CSS__*/', () => css).replace('/*__JS__*/', () => js);
writeFileSync('index.html', html);
console.log('index.html written, bytes:', html.length);
