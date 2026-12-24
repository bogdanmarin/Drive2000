// Inlines dist/bundle.js and styles.css into a single offline index.html.
import { readFileSync, writeFileSync } from 'fs';
const css = readFileSync('src/styles.css', 'utf8');
const js = readFileSync('dist/bundle.js', 'utf8').replace(/<\/script/gi, '<\\/script');
const html = readFileSync('src/template.html', 'utf8')
  .replace('/*__CSS__*/', css)
  .replace('/*__JS__*/', () => js);
writeFileSync('index.html', html);
console.log('index.html written', html.length, 'bytes');
