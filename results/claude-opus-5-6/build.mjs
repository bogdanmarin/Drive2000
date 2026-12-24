import { build } from 'esbuild'; import { readFileSync, writeFileSync } from 'node:fs';
const r = await build({ entryPoints: ['src/main.js'], bundle: true, minify: !process.env.DEV, write: false, format: 'iife', target: 'es2021', legalComments: 'none' });
const js = r.outputFiles[0].text.replace(/<\/script/g, '<\\/script'), css = readFileSync('styles.css', 'utf8').replace(/\n/g, '');
writeFileSync('index.html', readFileSync('src/template.html', 'utf8').replace('/*CSS*/', () => css).replace('/*JS*/', () => js)); console.log('index.html', (js.length / 1024 | 0) + ' KB js');
