// Entry point: WebGL capability check, LOW_FX detection, then boot the game.
import { startGame } from './game.js';

function webglOk() {
  try {
    const c = document.createElement('canvas');
    return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
  } catch (e) { return false; }
}

function detectLowFx() {
  const q = new URLSearchParams(window.location.search);
  if (q.has('lowfx')) return true;
  if (q.has('hq')) return false;
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    const ext = gl && gl.getExtension('WEBGL_debug_renderer_info');
    const r = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : '';
    if (/SwiftShader|llvmpipe|software/i.test(r)) return true;
  } catch (e) { /* ignore */ }
  return false;
}

window.__LOWFX = detectLowFx();

function boot() {
  if (!webglOk()) {
    const el = document.getElementById('nogl');
    if (el) el.classList.add('show');
    return;
  }
  try {
    startGame();
    const badge = document.getElementById('lowfx-badge');
    if (badge) badge.textContent = window.__LOWFX ? 'LOW FX' : '';
  } catch (e) {
    const el = document.getElementById('nogl');
    if (el) { el.classList.add('show'); el.querySelector('p').textContent = 'Could not start the game: ' + (e && e.message ? e.message : e); }
  }
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
