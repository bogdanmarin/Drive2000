import {build} from 'esbuild';
import fs from 'fs';
const css = fs.readFileSync('src/style.css','utf8');
const r = await build({
  entryPoints:['src/game.js'],
  bundle:true,
  minify:true,
  format:'iife',
  platform:'browser',
  target:['es2019'],
  write:false,
});
const js = r.outputFiles[0].text;
const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1.0,maximum-scale=1.0,user-scalable=no">
<title>Route 2000</title>
<style>${css}</style>
</head>
<body>
<div id="app"></div>
<script>${js}</script>
</body>
</html>`;
fs.writeFileSync('index.html', html);
console.log('index.html', (html.length/1024).toFixed(1)+'KB');
