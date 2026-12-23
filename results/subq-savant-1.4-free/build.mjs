import * as esbuild from 'esbuild';
import fs from 'node:fs';

await esbuild.build({
  entryPoints: ['src/main.js'],
  bundle: true,
  minify: true,
  format: 'iife',
  target: ['es2020'],
  outfile: 'dist/bundle.js',
  legalComments: 'none',
});

const tpl = fs.readFileSync('index.template.html', 'utf8');
const js = fs.readFileSync('dist/bundle.js', 'utf8');
fs.writeFileSync('index.html', tpl.replace('/*BUNDLE*/', () => js));
console.log('built index.html', (fs.statSync('index.html').size / 1024).toFixed(0) + ' kB');
