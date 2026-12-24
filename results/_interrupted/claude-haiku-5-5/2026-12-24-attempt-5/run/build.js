// Build: inlines src/*.js and src/styles.css into src/shell.html -> index.html (single offline file).
// Usage: node build.js
const fs = require('fs');
const path = require('path');
const dir = __dirname;
const read = (f) => fs.readFileSync(path.join(dir, 'src', f), 'utf8');
const js = ['gl.js', 'world.js', 'cars.js', 'scenery.js', 'game.js', 'audio.js', 'main.js']
  .map((f) => `/* ${f} */\n` + read(f)).join('\n;\n');
const css = read('styles.css');
let html = read('shell.html');
html = html.replace('/*CSS*/', () => css).replace('/*JS*/', () => js);
fs.writeFileSync(path.join(dir, 'index.html'), html);
console.log('wrote index.html', (html.length / 1024).toFixed(1) + ' KB');
