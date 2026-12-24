#!/usr/bin/env node
/**
 * Automated Route 2000 evaluator.
 *
 * Opens a result's standalone index.html from disk in headless Chromium,
 * probes the menu, starts a race, drives with the keyboard, checks the phone
 * layout and synthesized audio, then scores the build against
 * benchmark/rubric.md and writes evaluation.json plus evidence screenshots.
 *
 * Usage:
 *   node benchmark/evaluate.mjs --slug big-pickle
 *   node benchmark/evaluate.mjs --game /path/to/game --no-write
 */
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, extname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { inflateSync, deflateSync } from 'node:zlib';
import { scoreRun, RUBRIC, visualQuality, METHOD } from './scoring.mjs';
import { runVisualJudge, VISUAL_JUDGE_PROMPT_VERSION } from './visual-judge.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('--')) continue;
    const eq = arg.indexOf('=');
    if (eq !== -1) out[arg.slice(2, eq)] = arg.slice(eq + 1);
    else if (argv[i + 1] !== undefined && !argv[i + 1].startsWith('--')) out[arg.slice(2)] = argv[++i];
    else out[arg.slice(2)] = true;
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
if (args.help) {
  console.log(`Route 2000 automated evaluator

Usage:
  node benchmark/evaluate.mjs --slug <slug> [--no-write]
  node benchmark/evaluate.mjs --game <result-folder> [--no-write]

Options:
  --slug <slug>      Evaluate results/<slug>/index.html
  --game <folder>    Evaluate a game folder containing index.html
  --no-write         Print the result without writing evaluation/ or calling the vision judge
  --no-judge         Skip the vision-model frame audit (scores use source/runtime heuristics only)
  --json             Print the full JSON evaluation

Environment:
  PLAYWRIGHT_MODULE  Path to the playwright package (default: /opt/toolchains/browser/app/node_modules/playwright)
  CHROMIUM_PATH      Path to a Chromium executable
`);
  process.exit(0);
}

function findGameDir() {
  if (args.game) return resolve(String(args.game));
  if (!args.slug) {
    console.error('Provide --slug <slug> or --game <folder>.');
    process.exit(1);
  }
  return join(root, 'results', String(args.slug));
}

function loadPlaywright() {
  const candidates = [
    process.env.PLAYWRIGHT_MODULE,
    '/opt/toolchains/browser/app/node_modules/playwright',
    'playwright',
    'playwright-core',
  ].filter(Boolean);
  const errors = [];
  for (const candidate of candidates) {
    try {
      return require(candidate);
    } catch (err) {
      errors.push(`${candidate}: ${err.message}`);
    }
  }
  throw new Error(`Could not load Playwright. Set PLAYWRIGHT_MODULE.\n${errors.join('\n')}`);
}

function findChromium(chromium) {
  const candidates = [
    process.env.CHROMIUM_PATH,
    '/opt/toolchains/browser/browsers/chromium-1187/chrome-linux/chrome',
  ].filter(Boolean);
  const browserRoot = '/opt/toolchains/browser/browsers';
  try {
    for (const entry of readdirSync(browserRoot).filter((name) => name.startsWith('chromium-')).sort().reverse()) {
      candidates.push(join(browserRoot, entry, 'chrome-linux', 'chrome'));
      candidates.push(join(browserRoot, entry, 'chrome-linux64', 'chrome'));
    }
  } catch { /* optional */ }
  try {
    const bundled = chromium.executablePath();
    if (bundled) candidates.push(bundled);
  } catch { /* optional */ }
  for (const candidate of candidates) {
    if (candidate && existsSync(candidate)) return candidate;
  }
  return undefined;
}

function walkFiles(dir, depth = 0, out = []) {
  if (depth > 4) return out;
  let entries = [];
  try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const entry of entries) {
    if (['node_modules', '.git', 'evaluation', '.cache', 'dist', 'build'].includes(entry.name)) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, depth + 1, out);
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

function inspectDeliverable(gameDir) {
  const htmlPath = join(gameDir, 'index.html');
  if (!existsSync(htmlPath)) throw new Error(`Missing ${relative(root, htmlPath)}`);
  const html = readFileSync(htmlPath, 'utf8');
  const files = walkFiles(gameDir);
  const rels = files.map((file) => relative(gameDir, file));
  const sourceExts = new Set(['.js', '.mjs', '.cjs', '.ts', '.css', '.html', '.glsl', '.wgsl', '.py']);
  const isTestPath = (rel) => /(^|\/)(tests?|spec|__tests__)\//i.test(rel) || /\.(test|spec)\.[cm]?[jt]sx?$/i.test(rel);
  const sourceFiles = rels.filter((rel) => rel !== 'index.html' && rel !== 'metadata.json' && !rel.endsWith('package-lock.json') && !isTestPath(rel) && sourceExts.has(extname(rel).toLowerCase()));
  let sourceText = '';
  for (const rel of sourceFiles) {
    if (sourceText.length > 6 * 1024 * 1024) break;
    try {
      const full = join(gameDir, rel);
      const stat = statSync(full);
      if (!stat.isFile() || stat.size > 1500000 || !/\.(m?js|cjs|ts|css|glsl|wgsl)$/i.test(rel)) continue;
      sourceText += `\n/* ${rel} */\n` + readFileSync(full, 'utf8');
    } catch { /* optional source */ }
  }
  const readme = rels.find((rel) => /^readme(\.md|\.txt)?$/i.test(rel));
  const hasScreenshot = rels.some((rel) => /screenshot\.(jpe?g|png|webp)$/i.test(rel));
  const hasPackageJson = rels.includes('package.json');
  const hasBuildScript = rels.some((rel) => /(^|\/)(build|bundle|make)[^/]*\.(m?js|cjs|sh|py)$/i.test(rel)) ||
    (hasPackageJson && (() => { try { return !!JSON.parse(readFileSync(join(gameDir, 'package.json'), 'utf8')).scripts?.build; } catch { return false; } })());
  return {
    gameDir,
    htmlPath,
    html,
    htmlSize: statSync(htmlPath).size,
    files: rels,
    sourceFileCount: sourceFiles.length,
    sourceText,
    hasReadme: !!readme,
    hasScreenshot,
    hasPackageJson,
    hasBuildScript,
  };
}

const INIT_SCRIPT = () => {
  const bench = {
    contexts: {},
    webglTypes: [],
    glRenderer: '',
    drawCalls: 0,
    clears: 0,
    raf: 0,
    audio: {
      contexts: 0, oscillators: 0, bufferSources: 0, filters: 0, waveshapers: 0,
      gains: 0, delays: 0, convolvers: 0, compressors: 0, panners: 0, analysers: 0, started: 0,
    },
    errors: [],
  };
  window.__bench = bench;

  try {
    const originalGetContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
      const ctx = originalGetContext.call(this, type, ...rest);
      if (ctx) {
        bench.contexts[type] = (bench.contexts[type] || 0) + 1;
        if (/webgl/i.test(type)) {
          bench.webglTypes.push(type);
          try {
            const ext = ctx.getExtension('WEBGL_debug_renderer_info');
            bench.glRenderer = ext ? ctx.getParameter(ext.UNMASKED_RENDERER_WEBGL) : ctx.getParameter(ctx.RENDERER);
          } catch { /* best effort */ }
        }
      }
      return ctx;
    };
  } catch { /* the game can still run */ }

  try {
    const originalRaf = window.requestAnimationFrame;
    if (originalRaf) {
      window.__benchFreeze = false;
      window.__benchHeldRaf = [];
      window.requestAnimationFrame = function (cb) {
        bench.raf++;
        return originalRaf.call(window, function (ts) {
          if (window.__benchFreeze) {
            window.__benchHeldRaf.push(cb);
            return;
          }
          return cb(ts);
        });
      };
      window.__benchResume = function () {
        window.__benchFreeze = false;
        const held = window.__benchHeldRaf.splice(0);
        for (const cb of held) window.requestAnimationFrame(cb);
      };
    }
  } catch { /* best effort */ }

  try {
    for (const ctorName of ['WebGLRenderingContext', 'WebGL2RenderingContext']) {
      const Ctor = window[ctorName];
      if (!Ctor || !Ctor.prototype) continue;
      for (const method of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) {
        const original = Ctor.prototype[method];
        if (!original) continue;
        Ctor.prototype[method] = function (...a) {
          bench.drawCalls++;
          return original.apply(this, a);
        };
      }
      const originalClear = Ctor.prototype.clear;
      if (originalClear) {
        Ctor.prototype.clear = function (...a) {
          bench.clears++;
          return originalClear.apply(this, a);
        };
      }
    }
  } catch { /* best effort */ }

  try {
    const Base = window.BaseAudioContext && window.BaseAudioContext.prototype;
    if (Base) {
      const factories = {
        createOscillator: 'oscillators', createBufferSource: 'bufferSources', createBiquadFilter: 'filters',
        createWaveShaper: 'waveshapers', createGain: 'gains', createDelay: 'delays',
        createConvolver: 'convolvers', createDynamicsCompressor: 'compressors',
        createStereoPanner: 'panners', createPanner: 'panners', createAnalyser: 'analysers',
      };
      for (const [method, key] of Object.entries(factories)) {
        const original = Base[method];
        if (!original) continue;
        Base[method] = function (...a) {
          bench.audio[key]++;
          const node = original.apply(this, a);
          if (node && typeof node.start === 'function' && !node.__benchWrappedStart) {
            const originalStart = node.start.bind(node);
            node.start = function (...startArgs) {
              bench.audio.started++;
              return originalStart(...startArgs);
            };
            try { node.__benchWrappedStart = true; } catch { /* best effort */ }
          }
          return node;
        };
      }
    }
    for (const name of ['AudioContext', 'webkitAudioContext']) {
      const Original = window[name];
      if (!Original) continue;
      function PatchedAudioContext(...a) {
        bench.audio.contexts++;
        return new Original(...a);
      }
      PatchedAudioContext.prototype = Original.prototype;
      try { Object.setPrototypeOf(PatchedAudioContext, Original); } catch { /* best effort */ }
      window[name] = PatchedAudioContext;
    }
  } catch { /* best effort */ }

  window.addEventListener('error', (event) => {
    bench.errors.push(String(event.message || 'error').slice(0, 300));
  });
  window.addEventListener('unhandledrejection', (event) => {
    bench.errors.push(`rejection: ${String(event.reason && event.reason.message || event.reason || 'unknown').slice(0, 300)}`);
  });
};

const PAGE_STATE_SCRIPT = () => {
  const visible = (el) => {
    if (!el || !(el instanceof Element)) return false;
    const rect = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    return rect.width > 1 && rect.height > 1 && style.display !== 'none' && style.visibility !== 'hidden' && Number(style.opacity) > 0.01;
  };
  const labelOf = (el) => String(
    el.getAttribute('aria-label') || el.getAttribute('title') || el.innerText || el.textContent || el.value || ''
  ).replace(/\s+/g, ' ').trim();

  const buttons = [...document.querySelectorAll('button, [role="button"], input[type="button"], input[type="submit"], a.btn, a.button')]
    .filter(visible)
    .map((el) => ({
      text: labelOf(el).slice(0, 90),
      id: el.id || '',
      cls: typeof el.className === 'string' ? el.className.slice(0, 100) : '',
      disabled: !!el.disabled,
    }));

  const carSelectors = ['[data-car-id]', '[data-car-index]', '[data-car]', '.car-card', '.car-option', '.car-tile', '.garage-card', '.car-select', '.car-item'];
  const carEls = new Set();
  for (const selector of carSelectors) {
    try { document.querySelectorAll(selector).forEach((el) => { if (visible(el)) carEls.add(el); }); } catch { /* selector unsupported */ }
  }
  const carList = [...carEls].filter((el) => ![...carEls].some((other) => other !== el && el.contains(other) && other.getBoundingClientRect().height > 24));
  const carCards = carList.filter((el) => {
    const r = el.getBoundingClientRect();
    return r.width >= 40 && r.height >= 28;
  }).length;

  const touchSelectors = ['[class*="touch"] button, [id*="touch"] button, [class*="control"] button, [class*="pad"] button, [class*="joystick"] button'];
  const touchEls = new Set();
  for (const selector of touchSelectors) {
    try { document.querySelectorAll(selector).forEach((el) => { if (visible(el)) touchEls.add(el); }); } catch { /* ignore */ }
  }
  const controlRegex = /accelerat|throttle|\bgas\b|brake|steer|left|right|handbrake|drift|\bgas\b|\bA\b|\bB\b|\bHB\b|\bRST\b/i;
  for (const el of document.querySelectorAll('button, [role="button"]')) {
    if (!visible(el)) continue;
    const label = `${labelOf(el)} ${el.getAttribute('aria-label') || ''} ${el.id || ''} ${typeof el.className === 'string' ? el.className : ''}`;
    if (controlRegex.test(label)) touchEls.add(el);
    else if (el.closest('[class*="touch"], [id*="touch"]')) touchEls.add(el);
  }
  const controlLabels = [...touchEls].map(labelOf).filter(Boolean).slice(0, 24);

  const canvases = [...document.querySelectorAll('canvas')].map((c) => {
    const r = c.getBoundingClientRect();
    return { width: c.width, height: c.height, visible: visible(c), area: Math.round(r.width * r.height) };
  });

  return {
    title: document.title || '',
    bodyText: String(document.body ? document.body.innerText : '').replace(/\s+/g, ' ').trim().slice(0, 8000),
    htmlText: String(document.documentElement ? document.documentElement.innerText : '').replace(/\s+/g, ' ').trim().slice(0, 8000),
    buttons,
    canvasCount: canvases.filter((c) => c.visible && c.area > 1000).length || canvases.length,
    canvases,
    carCards,
    touchControls: touchEls.size,
    controlLabels,
    hasTouchEvents: typeof window.ontouchstart !== 'undefined' || 'onpointerdown' in window,
    overflowPx: Math.max(0, Math.round(Math.max(document.documentElement.scrollWidth, document.body ? document.body.scrollWidth : 0) - window.innerWidth)),
    viewport: { width: window.innerWidth, height: window.innerHeight },
    hash: location.hash || '',
    bench: window.__bench ? JSON.parse(JSON.stringify(window.__bench)) : null,
  };
};

async function readState(page) {
  try {
    return await page.evaluate(PAGE_STATE_SCRIPT);
  } catch (err) {
    return { error: String(err.message || err), bodyText: '', buttons: [], canvasCount: 0, carCards: 0, touchControls: 0, overflowPx: 0, bench: null };
  }
}

async function markStartCandidate(page) {
  return page.evaluate(() => {
    const visible = (el) => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return r.width > 1 && r.height > 1 && s.display !== 'none' && s.visibility !== 'hidden' && Number(s.opacity) > 0.01;
    };
    const labelOf = (el) => String(el.getAttribute('aria-label') || el.innerText || el.textContent || el.value || '').replace(/\s+/g, ' ').trim();
    const els = [...document.querySelectorAll('button, [role="button"], input[type="button"], input[type="submit"], a')].filter(visible);
    const scored = [];
    for (const el of els) {
      const text = labelOf(el);
      const t = text.toLowerCase();
      const idcls = `${el.id || ''} ${typeof el.className === 'string' ? el.className : ''}`.toLowerCase();
      let score = 0;
      if (/start|race|drive|begin|play|go\b|lights/.test(t)) score += 5;
      if (/start\s*(race|engine|driving|game)?/.test(t)) score += 4;
      if (/^(play|drive|race|go|start)\b/.test(t)) score += 3;
      if (/again|retry|restart|resume|continue|garage|back|mute|sound|camera|controls|settings|difficulty|select|pause|quit|reset|\bleft\b|\bright\b|brake|\bgas\b|accelerat|steer|handbrake|close|help/.test(t)) score -= 7;
      if (el.disabled) score -= 20;
      if (el.matches('button, [role="button"], input[type="button"], input[type="submit"]')) score += 1;
      if (/start|race|play|drive|\bgo\b|begin/.test(idcls)) score += 6;
      if (score > 0) scored.push({ el, score, text });
    }
    scored.sort((a, b) => b.score - a.score);
    if (!scored.length) return null;
    for (const old of document.querySelectorAll('[data-bench-start]')) old.removeAttribute('data-bench-start');
    scored[0].el.setAttribute('data-bench-start', '1');
    return { score: scored[0].score, text: scored[0].text.slice(0, 80), tag: scored[0].el.tagName };
  });
}

async function hasVisibleCountdown(page) {
  try {
    return await page.evaluate(() => {
      const visible = (el) => {
        const r = el.getBoundingClientRect();
        const s = getComputedStyle(el);
        return r.width > 2 && r.height > 2 && s.display !== 'none' && s.visibility !== 'hidden' && Number(s.opacity) > 0.05;
      };
      for (const node of document.querySelectorAll('body *')) {
        if (!visible(node)) continue;
        const text = String(node.innerText || node.textContent || '').replace(/\s+/g, ' ').trim();
        if (!text || text.length > 24) continue;
        if (!/^(?:[3-9]|[12](?:\.\d+)?|ready|get ready|set|start(?:ing)?)[!. ]*$/i.test(text)) continue;
        const r = node.getBoundingClientRect();
        const style = getComputedStyle(node);
        const fontSize = parseFloat(style.fontSize) || 0;
        const centeredX = Math.abs((r.left + r.width / 2) - innerWidth / 2) < innerWidth * 0.32;
        const centeredY = Math.abs((r.top + r.height / 2) - innerHeight / 2) < innerHeight * 0.30;
        const idcls = `${node.id || ''} ${typeof node.className === 'string' ? node.className : ''}`;
        const marker = /countdown/i.test(idcls) || (node.id || '').toLowerCase() === 'count' || node.hasAttribute('data-countdown');
        if ((centeredX && centeredY && (fontSize >= 20 || text.length <= 12)) || (marker && centeredX && Math.abs((r.top + r.height / 2) - innerHeight / 2) < innerHeight * 0.5)) return true;
      }
      return false;
    });
  } catch { return false; }
}

function decodePng(buffer) {
  if (!buffer || buffer.length < 24) throw new Error('empty PNG');
  if (buffer.readUInt32BE(0) !== 0x89504e47 || buffer.readUInt32BE(4) !== 0x0d0a1a0a) throw new Error('not a PNG');
  let pos = 8;
  let width = 0, height = 0, bitDepth = 0, colorType = 0, interlace = 0;
  const idat = [];
  while (pos + 12 <= buffer.length) {
    const len = buffer.readUInt32BE(pos);
    const type = buffer.toString('ascii', pos + 4, pos + 8);
    const data = buffer.subarray(pos + 8, pos + 8 + len);
    pos += 12 + len;
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
      interlace = data[12];
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
  }
  if (bitDepth !== 8 || (colorType !== 2 && colorType !== 6) || interlace !== 0) {
    throw new Error(`unsupported PNG format (depth ${bitDepth}, color ${colorType}, interlace ${interlace})`);
  }
  const channels = colorType === 6 ? 4 : 3;
  const stride = width * channels;
  const raw = inflateSync(Buffer.concat(idat));
  const out = Buffer.alloc(height * stride);
  let prev = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const cur = Buffer.alloc(stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? cur[x - channels] : 0;
      const b = prev[x];
      const c = x >= channels ? prev[x - channels] : 0;
      let value = line[x];
      if (filter === 1) value = (value + a) & 255;
      else if (filter === 2) value = (value + b) & 255;
      else if (filter === 3) value = (value + ((a + b) >> 1)) & 255;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        value = (value + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255;
      } else if (filter !== 0) {
        throw new Error(`unsupported PNG filter ${filter}`);
      }
      cur[x] = value;
    }
    cur.copy(out, y * stride);
    prev = cur;
  }
  return { width, height, channels, data: out };
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i++) c = CRC_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const tag = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([tag, data])), 0);
  return Buffer.concat([length, tag, data, crc]);
}

function encodePng({ width, height, channels, data }) {
  const stride = width * channels;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    Buffer.from(data.buffer, data.byteOffset + y * stride, stride).copy(raw, y * (stride + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = channels === 4 ? 6 : 2;
  ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function cropPng(buffer, xRatio = 0.20, yRatio = 0.24, widthRatio = 0.60, heightRatio = 0.70) {
  try {
    const img = decodePng(buffer);
    const x0 = Math.max(0, Math.round(img.width * xRatio));
    const y0 = Math.max(0, Math.round(img.height * yRatio));
    const w = Math.min(img.width - x0, Math.round(img.width * widthRatio));
    const h = Math.min(img.height - y0, Math.round(img.height * heightRatio));
    const channels = img.channels;
    const out = Buffer.alloc(w * h * channels);
    for (let y = 0; y < h; y++) {
      const from = ((y0 + y) * img.width + x0) * channels;
      img.data.copy(out, y * w * channels, from, from + w * channels);
    }
    return encodePng({ width: w, height: h, channels, data: out });
  } catch {
    return null;
  }
}

function centralSceneStats(pngBuffer) {
  try {
    const img = decodePng(pngBuffer);
    const { width, height, channels, data } = img;
    const x0 = Math.floor(width * .12), x1 = Math.ceil(width * .76);
    const y0 = Math.floor(height * .18), y1 = Math.ceil(height * .8);
    const stepX = Math.max(1, Math.floor((x1 - x0) / 120));
    const stepY = Math.max(1, Math.floor((y1 - y0) / 80));
    const lumaAt = (x, y) => {
      const i = (y * width + x) * channels;
      return 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
    };
    const colors = new Set();
    let n = 0, sum = 0, sum2 = 0, edgeSum = 0, edgeN = 0;
    for (let y = y0; y < y1; y += stepY) {
      for (let x = x0; x < x1; x += stepX) {
        const i = (y * width + x) * channels;
        const r = data[i], g = data[i + 1], b = data[i + 2];
        const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        colors.add(((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3));
        n++;
        sum += l;
        sum2 += l * l;
        if (x + stepX < x1) { edgeSum += Math.abs(l - lumaAt(x + stepX, y)); edgeN++; }
        if (y + stepY < y1) { edgeSum += Math.abs(l - lumaAt(x, y + stepY)); edgeN++; }
      }
    }
    const mean = n ? sum / n : 0;
    const variance = n ? Math.max(0, sum2 / n - mean * mean) : 0;
    return {
      colors: colors.size,
      lumaStd: Math.sqrt(variance),
      edgeDensity: edgeN ? edgeSum / edgeN / 255 : 0,
    };
  } catch {
    return null;
  }
}

function isFeaturelessPng(pngBuffer) {
  const stats = centralSceneStats(pngBuffer);
  return !!stats && stats.colors <= 6 && stats.lumaStd < 4 && stats.edgeDensity < 0.004;
}

async function waitForPaint(page, frames = 2) {
  try {
    await page.evaluate((count) => new Promise((resolve) => {
      let left = Math.max(1, count);
      const step = () => {
        left--;
        if (left <= 0) resolve();
        else requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }), frames);
  } catch { /* page may be navigating or closed */ }
}

async function waitForRenderFrames(page, count = 6, timeoutMs = 10000) {
  const start = Date.now();
  const initial = await page.evaluate(() => Number(window.__bench?.raf) || 0).catch(() => null);
  if (initial === null) return;
  while (Date.now() - start < timeoutMs) {
    const current = await page.evaluate(() => Number(window.__bench?.raf) || 0).catch(() => initial);
    if (current - initial >= count) return;
    await page.waitForTimeout(200);
  }
}

function imageStats(pngBuffer) {
  try {
    const img = decodePng(pngBuffer);
    const { width, height, channels, data } = img;
    const stepX = Math.max(1, Math.floor(width / 240));
    const stepY = Math.max(1, Math.floor(height / 160));
    const colors = new Set();
    let n = 0, sumL = 0, sumL2 = 0, sumSat = 0, nonDark = 0, edgeSum = 0, edgeN = 0;
    const lumaAt = (x, y) => {
      const i = (y * width + x) * channels;
      return 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
    };
    for (let y = 0; y < height; y += stepY) {
      for (let x = 0; x < width; x += stepX) {
        const i = (y * width + x) * channels;
        const r = data[i], g = data[i + 1], b = data[i + 2];
        const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
        colors.add(((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4));
        n++;
        sumL += l;
        sumL2 += l * l;
        sumSat += mx > 0 ? ((mx - mn) / mx) * 100 : 0;
        if (l > 22) nonDark++;
        if (x + stepX < width && y + stepY < height) {
          edgeSum += Math.abs(l - lumaAt(Math.min(width - 1, x + stepX), y)) + Math.abs(l - lumaAt(x, Math.min(height - 1, y + stepY)));
          edgeN += 2;
        }
      }
    }
    const mean = n ? sumL / n : 0;
    const variance = n ? Math.max(0, sumL2 / n - mean * mean) : 0;
    const stats = {
      width, height,
      colors: colors.size,
      lumaMean: Math.round(mean * 10) / 10,
      lumaStd: Math.round(Math.sqrt(variance) * 10) / 10,
      saturationMean: n ? Math.round((sumSat / n) * 10) / 10 : 0,
      nonDark: n ? Math.round((nonDark / n) * 1000) / 1000 : 0,
      edgeDensity: edgeN ? Math.round((edgeSum / edgeN / 255) * 1000) / 1000 : 0,
      pixels: n,
    };
    stats.quality = Math.round(visualQuality(stats) * 1000) / 1000;
    return stats;
  } catch (err) {
    return { error: String(err.message || err), pixels: 0, quality: 0 };
  }
}

function comparePngs(a, b) {
  try {
    const A = decodePng(a), B = decodePng(b);
    if (A.width !== B.width || A.height !== B.height) return { changed: 1, meanAbs: 1 };
    const stepX = Math.max(1, Math.floor(A.width / 200));
    const stepY = Math.max(1, Math.floor(A.height / 120));
    let n = 0, changed = 0, sum = 0;
    for (let y = 0; y < A.height; y += stepY) {
      for (let x = 0; x < A.width; x += stepX) {
        const ia = (y * A.width + x) * A.channels;
        const ib = (y * B.width + x) * B.channels;
        const diff = (Math.abs(A.data[ia] - B.data[ib]) + Math.abs(A.data[ia + 1] - B.data[ib + 1]) + Math.abs(A.data[ia + 2] - B.data[ib + 2])) / 3;
        sum += diff;
        if (diff > 12) changed++;
        n++;
      }
    }
    return {
      changed: n ? Math.round((changed / n) * 1000) / 1000 : 0,
      meanAbs: n ? Math.round((sum / n / 255) * 1000) / 1000 : 0,
    };
  } catch {
    return { changed: 0, meanAbs: 0 };
  }
}

function textChanged(a, b) {
  const x = String(a || '').trim().toLowerCase();
  const y = String(b || '').trim().toLowerCase();
  if (x === y) return false;
  if (!x || !y) return true;
  const wordsA = new Set(x.match(/[a-z0-9]+/g) || []);
  const wordsB = new Set(y.match(/[a-z0-9]+/g) || []);
  let inter = 0;
  for (const w of wordsA) if (wordsB.has(w)) inter++;
  const union = wordsA.size + wordsB.size - inter;
  const jaccard = union ? inter / union : 1;
  return jaccard < 0.86 || Math.abs(x.length - y.length) > 24;
}

async function probeGame(browser, gameDir) {
  const fileUrl = pathToFileURL(join(gameDir, 'index.html')).href + '?lowfx';
  const runtime = {
    loaded: false,
    loadMs: 0,
    pageErrors: [],
    consoleErrors: [],
    networkRequests: [],
    extraRequests: [],
    failedRequests: [],
    canvasCount: 0,
    hasWebGL: false,
    glRenderer: '',
    drawCalls: 0,
    raf: 0,
    drawDelta: 0,
    rafDelta: 0,
    startFound: false,
    startMethod: 'none',
    raceChanged: false,
    raceStarted: false,
    raceWaitMs: 0,
    countdownVisibleAtDrive: false,
    startupErrors: [],
    raceErrors: 0,
    inputChanged: false,
    carCards: 0,
    buttons: [],
    audio: {},
    mobile: {},
    visibleText: '',
  };
  const artifacts = {};
  const timings = {};
  let tMark = Date.now();
  const markTime = (key) => { const now = Date.now(); timings[key] = now - tMark; tMark = now; };
  const PNG_OPTS = { type: 'png', animations: 'disabled', timeout: 35000 };
  const screenshot = async (targetPage, { retryFeatureless = true, attempts = 4, delayMs = 600 } = {}) => {
    let png = null;
    for (let attempt = 0; attempt < attempts; attempt++) {
      await waitForPaint(targetPage, 2);
      const frozen = await targetPage.evaluate(() => {
        if (window.__benchFreeze) return false;
        window.__benchFreeze = true;
        return true;
      }).catch(() => false);
      try { png = await targetPage.screenshot(PNG_OPTS); } catch { png = null; }
      if (frozen) {
        await targetPage.evaluate(() => {
          if (typeof window.__benchResume === 'function') window.__benchResume();
          else window.__benchFreeze = false;
        }).catch(() => {});
      }
      if (!png) {
        if (attempt < attempts - 1) await targetPage.waitForTimeout(delayMs);
        continue;
      }
      if (!retryFeatureless || !isFeaturelessPng(png) || attempt === attempts - 1) return png;
      await targetPage.waitForTimeout(delayMs);
    }
    return png;
  };

  const context = await browser.newContext({
    viewport: { width: 1024, height: 576 },
    deviceScaleFactor: 1,
    locale: 'en-US',
    timezoneId: 'UTC',
    reducedMotion: 'no-preference',
  });
  await context.addInitScript(INIT_SCRIPT);
  await context.route(/^https?:\/\//i, (route) => {
    route.abort().catch(() => {});
  });

  const page = await context.newPage();
  page.on('request', (request) => {
    const url = request.url();
    if (url === fileUrl || /^(data:|blob:|about:)/i.test(url)) return;
    if (/^https?:/i.test(url)) runtime.networkRequests.push(url);
    else runtime.extraRequests.push(url);
  });
  page.on('requestfailed', (request) => {
    const url = request.url();
    if (url === fileUrl) return;
    runtime.failedRequests.push({ url, error: request.failure()?.errorText || 'failed' });
  });
  page.on('pageerror', (err) => runtime.pageErrors.push(String(err && err.message || err).slice(0, 500)));
  page.on('console', (msg) => {
    if (msg.type() === 'error') runtime.consoleErrors.push(msg.text().slice(0, 500));
  });

  const menuPngDefault = null;
  let menuPng = null, startPng = null, drivePng = null, motionPng = null, steerPng = null;
  try {
    const started = Date.now();
    await page.goto(fileUrl, { waitUntil: 'load', timeout: 60000 });
    runtime.loaded = true;
    runtime.loadMs = Date.now() - started;
    markTime('gotoLoad');
    await page.waitForTimeout(3800);
    await waitForRenderFrames(page, 10, 12000);
    await page.waitForTimeout(400);
    markTime('menuWait');
    const state0 = await readState(page);
    markTime('menuState');
    runtime.menuState = state0;
    runtime.buttons = state0.buttons || [];
    runtime.carCards = state0.carCards || 0;
    runtime.canvasCount = state0.canvasCount || 0;
    runtime.mobileViewport = state0.viewport;
    runtime.hasWebGL = !!(state0.bench && state0.bench.webglTypes && state0.bench.webglTypes.length) || (state0.canvases || []).some((c) => c.width > 0 && c.height > 0);
    runtime.glRenderer = state0.bench?.glRenderer || '';
    const bench0 = state0.bench || { drawCalls: 0, raf: 0, audio: {} };
    try { menuPng = await screenshot(page, { attempts: 3 }); } catch { /* capture is optional evidence */ }
    markTime('menuShot');

    let marked = null;
    try { marked = await markStartCandidate(page); } catch { marked = null; }
    const startPageErrMark = runtime.pageErrors.length;
    const startConsoleErrMark = runtime.consoleErrors.length;
    if (marked) {
      runtime.startFound = true;
      runtime.startMethod = `click:${marked.text || marked.tag}`;
      try { await page.click('[data-bench-start]', { timeout: 4000 }); } catch {
        try { await page.locator('[data-bench-start]').dispatchEvent('click'); } catch { /* next fallback below */ }
      }
    }
    await page.waitForTimeout(600);
    if (!marked) {
      try {
        await page.keyboard.press('Enter');
        runtime.startMethod = 'Enter key';
        runtime.startFound = true;
      } catch { /* ignore */ }
    }
    await page.waitForTimeout(700);
    let state1 = await readState(page);
    const noVisibleStartChange = !textChanged(state0.bodyText, state1.bodyText) &&
      (state0.buttons || []).length === (state1.buttons || []).length;
    if (noVisibleStartChange) {
      try {
        await page.keyboard.press(marked ? 'Enter' : 'Space');
        await page.waitForTimeout(650);
        state1 = await readState(page);
      } catch { /* ignore */ }
    }
    try { startPng = await screenshot(page, { attempts: 3 }); } catch { /* optional */ }
    markTime('startFlow');

    try {
      const canvasBox = await page.locator('canvas').first().boundingBox({ timeout: 1000 }).catch(() => null);
      if (canvasBox) await page.mouse.click(canvasBox.x + canvasBox.width / 2, canvasBox.y + canvasBox.height / 2).catch(() => {});
    } catch { /* ignore */ }

    // Wait out a countdown before judging driving. Software GL can run very slowly, so keep
    // polling until the countdown clears (or a runtime error appears), up to 52 seconds.
    await page.keyboard.down('KeyW').catch(() => {});
    let waited = 0;
    let countdownVisible = false;
    let raceStartPng = null;
    while (waited < 52000) {
      await page.waitForTimeout(1000);
      waited += 1000;
      countdownVisible = await hasVisibleCountdown(page);
      const newErrors = (runtime.pageErrors.length - startPageErrMark) + (runtime.consoleErrors.length - startConsoleErrMark);
      if (waited >= 4800 && !countdownVisible) break;
      if (waited >= 6000 && newErrors > 0) break;
    }
    runtime.raceWaitMs = waited;
    runtime.countdownVisibleAtDrive = countdownVisible;
    runtime.raceStarted = runtime.loaded && !countdownVisible;
    try { raceStartPng = await screenshot(page, { attempts: 6, delayMs: 700 }); } catch { raceStartPng = startPng; }
    markTime('raceWait');

    // Capture an on-road driving shot early, then apply a brief steer for the input check.
    await page.waitForTimeout(2200);
    try { drivePng = await screenshot(page, { attempts: 4 }); } catch { drivePng = raceStartPng || startPng; }
    markTime('driveShot');
    // Let the car move forward under held throttle so the later frame exposes
    // wheel motion/axis, world movement and any geometry tearing.
    await page.waitForTimeout(900);
    try { motionPng = await screenshot(page, { attempts: 4 }); } catch { motionPng = drivePng; }
    await page.keyboard.up('KeyW').catch(() => {});
    await page.waitForTimeout(180);
    await page.keyboard.down('KeyD').catch(() => {});
    await page.waitForTimeout(380);
    await page.keyboard.up('KeyD').catch(() => {});
    try { steerPng = await screenshot(page, { attempts: 4 }); } catch { steerPng = motionPng || drivePng; }
    await page.waitForTimeout(1000);
    markTime('driveHold');

    let state2 = await readState(page);
    let afterDrivePng;
    try { afterDrivePng = await screenshot(page, { attempts: 3 }); } catch { afterDrivePng = raceStartPng || startPng; }
    let raceVsDrive = raceStartPng && afterDrivePng ? comparePngs(raceStartPng, afterDrivePng) : { changed: 0 };
    if (raceVsDrive.changed < 0.008) {
      await page.keyboard.down('KeyW').catch(() => {});
      await page.waitForTimeout(4000);
      await page.keyboard.up('KeyW').catch(() => {});
      await page.waitForTimeout(300);
      state2 = await readState(page);
      try { afterDrivePng = await screenshot(page, { attempts: 3 }); } catch { afterDrivePng = raceStartPng || startPng; }
      raceVsDrive = raceStartPng && afterDrivePng ? comparePngs(raceStartPng, afterDrivePng) : { changed: 0 };
      markTime('extraDrive');
    }
    // Hold throttle again for a longer late-driving capture: slow software WebGL
    // runs plus camera/terrain bugs often only appear well past 15 seconds.
    await page.keyboard.down('KeyW').catch(() => {});
    await page.waitForTimeout(6000);
    await page.keyboard.up('KeyW').catch(() => {});
    await page.waitForTimeout(300);
    state2 = await readState(page);
    try { afterDrivePng = await screenshot(page, { attempts: 3 }); } catch { afterDrivePng = raceStartPng || startPng; }
    raceVsDrive = raceStartPng && afterDrivePng ? comparePngs(raceStartPng, afterDrivePng) : { changed: 0 };
    markTime('longDrive');

    runtime.startupErrors = [
      ...runtime.pageErrors.slice(startPageErrMark),
      ...runtime.consoleErrors.slice(startConsoleErrMark),
    ];
    runtime.raceErrors = runtime.startupErrors.length;
    const bench1 = state2.bench || bench0;

    runtime.raf = Number(bench1.raf) || 0;
    runtime.drawCalls = Number(bench1.drawCalls) || 0;
    runtime.rafDelta = Math.max(0, runtime.raf - (Number(bench0.raf) || 0));
    runtime.drawDelta = Math.max(0, runtime.drawCalls - (Number(bench0.drawCalls) || 0));
    runtime.audio = bench1.audio || {};
    runtime.carCards = Math.max(runtime.carCards, state1.carCards || 0, state2.carCards || 0);
    runtime.visibleText = [state0.bodyText, state1.bodyText, state2.bodyText].filter(Boolean).join(' ').slice(0, 16000);

    const menuVsStart = menuPng && startPng ? comparePngs(menuPng, startPng) : { changed: 0 };
    runtime.raceChanged = runtime.loaded && (
      textChanged(state0.bodyText, state1.bodyText) ||
      menuVsStart.changed > 0.025 ||
      (state0.buttons || []).length !== (state1.buttons || []).length
    );
    runtime.inputChanged = runtime.raceChanged && runtime.raceStarted && runtime.raceErrors === 0 && (raceVsDrive.changed > 0.008 || runtime.rafDelta > 8 && raceVsDrive.changed > 0.004);
    runtime.raceVsDrive = raceVsDrive.changed;
    runtime.startVsDrive = startPng && drivePng ? comparePngs(startPng, drivePng).changed : 0;

    runtime.visuals = {
      menu: menuPng ? imageStats(menuPng) : null,
      gameplay: drivePng ? imageStats(drivePng) : null,
      diffStart: menuVsStart.changed,
      diffRaceDrive: runtime.raceVsDrive || 0,
      diffDrive: runtime.startVsDrive || 0,
    };
    artifacts.menuPng = menuPng;
    artifacts.raceStartPng = raceStartPng;
    artifacts.gameplayPng = drivePng || startPng || menuPng;
    artifacts.motionPng = motionPng || drivePng || startPng;
    artifacts.laterPng = afterDrivePng || steerPng || motionPng || drivePng || startPng;
    artifacts.steerPng = steerPng || motionPng || drivePng || startPng;
    artifacts.mobilePng = null;

    if (runtime.networkRequests.length) {
      runtime.consoleErrors = runtime.consoleErrors.filter((line) => !/ERR_FAILED|Failed to load resource/i.test(line));
    }
  } catch (err) {
    runtime.loadError = String(err && err.message || err).slice(0, 500);
    if (!runtime.loaded) runtime.consoleErrors.push(`load: ${runtime.loadError}`);
  } finally {
    await context.close().catch(() => {});
  }

  // Phone pass: 390x844 portrait with touch enabled.
  if (runtime.loaded) {
    const mobileContext = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 1,
      hasTouch: true,
      isMobile: true,
      locale: 'en-US',
      timezoneId: 'UTC',
    });
    await mobileContext.addInitScript(INIT_SCRIPT);
    await mobileContext.route(/^https?:\/\//i, (route) => route.abort().catch(() => {}));
    const mobilePage = await mobileContext.newPage();
    const mobilePageErrors = [];
    mobilePage.on('request', (request) => {
      const url = request.url();
      if (url === fileUrl || /^(data:|blob:|about:)/i.test(url)) return;
      if (/^https?:/i.test(url)) runtime.networkRequests.push(`mobile: ${url}`);
      else runtime.extraRequests.push(`mobile: ${url}`);
    });
    mobilePage.on('pageerror', (err) => mobilePageErrors.push(String(err && err.message || err).slice(0, 300)));
    mobilePage.on('console', (msg) => {
      if (msg.type() === 'error') runtime.consoleErrors.push(`mobile: ${msg.text().slice(0, 400)}`);
    });
    try {
      await mobilePage.goto(fileUrl, { waitUntil: 'load', timeout: 30000 });
      await mobilePage.waitForTimeout(2600);
      let state = await readState(mobilePage);
      const menuOverflow = state.overflowPx || 0;
      // Start a race so the touch HUD/controls are mounted and visible.
      let markedMobile = null;
      try { markedMobile = await markStartCandidate(mobilePage); } catch { markedMobile = null; }
      if (markedMobile) {
        try { await mobilePage.locator('[data-bench-start]').tap({ timeout: 2500 }); } catch {
          try { await mobilePage.click('[data-bench-start]', { timeout: 2500 }); } catch { try { await mobilePage.locator('[data-bench-start]').dispatchEvent('click'); } catch { /* ignore */ } }
        }
        await mobilePage.waitForTimeout(1500);
        state = await readState(mobilePage);
      }
      runtime.mobile = {
        skipped: false,
        overflowPx: Math.max(menuOverflow, state.overflowPx || 0),
        touchControls: state.touchControls || 0,
        controlLabels: state.controlLabels || [],
        canvasCount: state.canvasCount || 0,
        bodyText: (state.bodyText || '').slice(0, 400),
        pageErrors: mobilePageErrors,
      };
      runtime.pageErrors.push(...mobilePageErrors.map((e) => `mobile: ${e}`));
      try { artifacts.mobilePng = await screenshot(mobilePage, { attempts: 3 }); } catch { /* optional */ }
    } catch (err) {
      runtime.mobile = { skipped: true, overflowPx: 0, touchControls: 0, error: String(err.message || err).slice(0, 200) };
    } finally {
      await mobileContext.close().catch(() => {});
    }
  } else {
    runtime.mobile = { skipped: true, overflowPx: 0, touchControls: 0, controlLabels: [] };
  }
  markTime('mobilePass');
  runtime.timings = timings;

  runtime.networkRequests = [...new Set(runtime.networkRequests)];
  runtime.extraRequests = [...new Set(runtime.extraRequests)];
  return { runtime, artifacts };
}

function defaultDirFromSlug() {
  return join(root, 'results', String(args.slug || ''));
}

async function main() {
  const gameDir = findGameDir();
  const deliverable = inspectDeliverable(gameDir);
  const { chromium } = loadPlaywright();
  const executablePath = findChromium(chromium);
  if (!executablePath) throw new Error('Chromium executable not found. Set CHROMIUM_PATH.');

  const browser = await chromium.launch({
    headless: true,
    executablePath,
    args: [
      '--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage',
      '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
      '--disable-background-networking', '--disable-component-update', '--no-first-run', '--mute-audio',
      '--disable-features=Translate,BackForwardCache,AcceptCHFrame,MediaRouter,OptimizationHints',
      '--js-flags=--max-old-space-size=256',
    ],
  });

  let probe;
  try {
    probe = await probeGame(browser, gameDir);
  } finally {
    await browser.close().catch(() => {});
  }

  const { runtime, artifacts } = probe;
  const evalDir = join(gameDir, 'evaluation');
  const slug = args.slug ? String(args.slug) : deliverable.gameDir.split('/').pop();
  const artifactFiles = {
    menu: artifacts.menuPng ? 'menu.png' : null,
    raceStart: artifacts.raceStartPng ? 'race-start.png' : null,
    gameplay: artifacts.gameplayPng ? 'gameplay.png' : null,
    motion: artifacts.motionPng ? 'motion.png' : null,
    later: artifacts.laterPng ? 'drive-later.png' : null,
    carA: artifacts.gameplayPng ? 'car-a.png' : null,
    carB: artifacts.motionPng ? 'car-b.png' : null,
    steerRight: artifacts.steerPng ? 'steer-right.png' : null,
    mobile: artifacts.mobilePng ? 'mobile.png' : null,
  };
  if (!args['no-write']) {
    mkdirSync(evalDir, { recursive: true });
    if (artifacts.menuPng) writeFileSync(join(evalDir, 'menu.png'), artifacts.menuPng);
    if (artifacts.raceStartPng) writeFileSync(join(evalDir, 'race-start.png'), artifacts.raceStartPng);
    if (artifacts.gameplayPng) writeFileSync(join(evalDir, 'gameplay.png'), artifacts.gameplayPng);
    if (artifacts.motionPng) writeFileSync(join(evalDir, 'motion.png'), artifacts.motionPng);
    if (artifacts.laterPng) writeFileSync(join(evalDir, 'drive-later.png'), artifacts.laterPng);
    if (artifacts.gameplayPng) { const c = cropPng(artifacts.gameplayPng); if (c) writeFileSync(join(evalDir, 'car-a.png'), c); }
    if (artifacts.motionPng) { const c = cropPng(artifacts.motionPng); if (c) writeFileSync(join(evalDir, 'car-b.png'), c); }
    if (artifacts.steerPng) writeFileSync(join(evalDir, 'steer-right.png'), artifacts.steerPng);
    if (artifacts.mobilePng) writeFileSync(join(evalDir, 'mobile.png'), artifacts.mobilePng);
  }

  let visualJudge = null;
  const judgePath = join(evalDir, 'visual-judge.json');
  const gameSha256 = createHash('sha256').update(readFileSync(join(gameDir, 'index.html'))).digest('hex');
  const frameHash = createHash('sha256');
  for (const name of ['menu.png', 'race-start.png', 'gameplay.png', 'motion.png', 'drive-later.png', 'car-a.png', 'car-b.png', 'steer-right.png', 'mobile.png']) {
    const file = join(evalDir, name);
    if (!existsSync(file)) continue;
    frameHash.update(name);
    frameHash.update('\0');
    frameHash.update(readFileSync(file));
  }
  const framesHash = frameHash.digest('hex');
  let storedJudge = null;
  try { storedJudge = existsSync(judgePath) ? JSON.parse(readFileSync(judgePath, 'utf8')) : null; } catch { storedJudge = null; }
  const reusableJudge = storedJudge &&
    storedJudge.promptVersion === VISUAL_JUDGE_PROMPT_VERSION &&
    (!storedJudge.gameSha256 || storedJudge.gameSha256 === gameSha256) &&
    storedJudge.framesHash === framesHash;
  if (!args['no-write'] && !args['no-judge'] && !args['no-visual-judge']) {
    if (reusableJudge && !args['fresh-judge']) {
      visualJudge = { ...storedJudge, gameSha256, reused: true };
    } else {
      visualJudge = { ...(await runVisualJudge({ evalDir, slug })), gameSha256, framesHash };
      writeFileSync(judgePath, JSON.stringify(visualJudge, null, 2) + '\n');
    }
  }

  const evaluation = scoreRun({
    html: deliverable.html,
    runtime,
    deliverable: {
      htmlSize: deliverable.htmlSize,
      sourceFiles: deliverable.sourceFileCount,
      sourceText: deliverable.sourceText,
      hasReadme: deliverable.hasReadme,
      hasScreenshot: deliverable.hasScreenshot,
      hasPackageJson: deliverable.hasPackageJson,
      hasBuildScript: deliverable.hasBuildScript,
    },
    visuals: runtime.visuals || {},
    visualJudge,
    extraSignals: {
      startMethod: runtime.startMethod,
      loadError: runtime.loadError || null,
      glRenderer: runtime.glRenderer || null,
      timings: runtime.timings || null,
      raceStarted: runtime.raceStarted,
      raceWaitMs: runtime.raceWaitMs,
      startupErrors: runtime.startupErrors || [],
      visualJudgePromptVersion: VISUAL_JUDGE_PROMPT_VERSION,
    },
  });

  evaluation.slug = args.slug ? String(args.slug) : undefined;
  evaluation.game = relative(root, join(gameDir, 'index.html'));
  evaluation.artifacts = {};
  if (!args['no-write']) {
    evaluation.artifacts = {
      menu: artifactFiles.menu ? `evaluation/${artifactFiles.menu}` : null,
      raceStart: artifactFiles.raceStart ? `evaluation/${artifactFiles.raceStart}` : null,
      gameplay: artifactFiles.gameplay ? `evaluation/${artifactFiles.gameplay}` : null,
      motion: artifactFiles.motion ? `evaluation/${artifactFiles.motion}` : null,
      driveLater: artifactFiles.later ? `evaluation/${artifactFiles.later}` : null,
      carA: artifactFiles.carA ? `evaluation/${artifactFiles.carA}` : null,
      carB: artifactFiles.carB ? `evaluation/${artifactFiles.carB}` : null,
      steerRight: artifactFiles.steerRight ? `evaluation/${artifactFiles.steerRight}` : null,
      mobile: artifactFiles.mobile ? `evaluation/${artifactFiles.mobile}` : null,
      visualJudge: visualJudge ? 'evaluation/visual-judge.json' : null,
    };
    writeFileSync(join(evalDir, 'evaluation.json'), JSON.stringify(evaluation, null, 2) + '\n');
  }

  if (args.json) {
    console.log(JSON.stringify(evaluation, null, 2));
  } else {
    console.log(`\n${evaluation.slug || deliverable.gameDir}: ${evaluation.score}/100 — ${evaluation.band}`);
    console.log(`method: ${METHOD} · load ${runtime.loadMs || 0}ms · WebGL ${runtime.hasWebGL ? 'yes' : 'no'} · audio nodes ${runtime.audio?.started || 0} · touch controls ${runtime.mobile?.touchControls || 0} · probe ${JSON.stringify(runtime.timings || {})}`);
    for (const dim of RUBRIC) {
      const d = evaluation.dimensions[dim.key];
      console.log(`  ${d.score.toFixed(1).padStart(4)} / ${String(d.max).padStart(2)}  ${d.label}`);
    }
    if (evaluation.caps.length) console.log(`  caps: ${evaluation.caps.map((c) => `max ${c.cap} (${c.reason})`).join('; ')}`);
    if (evaluation.penalties.length) console.log(`  penalties: ${evaluation.penalties.map((p) => `-${p.points} (${p.reason})`).join('; ')}`);
    if (evaluation.visualAudit?.verdict) console.log(`  visual judge (${evaluation.visualAudit.model}): ${evaluation.visualAudit.verdict.graphics_quality}/10 graphics · ${evaluation.visualAudit.verdict.scene_quality}/10 scene · ${evaluation.visualAudit.verdict.vehicle_detail}/10 car · issues: ${evaluation.visualAudit.verdict.issues.join('; ') || 'none'}`);
    else if (evaluation.visualAudit?.error) console.log(`  visual judge unavailable: ${evaluation.visualAudit.error}`);
    if (evaluation.notes.length) console.log(`  notes: ${evaluation.notes.join(' | ')}`);
    if (!args['no-write']) console.log(`  wrote ${relative(root, join(evalDir, 'evaluation.json'))}`);
  }
}

main().catch((err) => {
  console.error(err.stack || err.message || err);
  process.exit(1);
});
