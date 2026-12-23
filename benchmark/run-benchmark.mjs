#!/usr/bin/env node
/**
 * Route 2000 sequential benchmark runner.
 *
 * For every proposed model, one at a time:
 *   1. Give the agent an empty workspace, benchmark/prompt.md and the OpenCode CLI.
 *   2. Adopt its delivered standalone game.
 *   3. Evaluate it in headless Chromium (benchmark/evaluate.mjs).
 *   4. Write metadata and refresh both public leaderboards (benchmark/publish.mjs).
 *
 * Designed for a small/low-memory machine: no two agents or browsers run at once.
 *
 * Usage:
 *   BENCH_WORK_DIR=/work/bench node benchmark/run-benchmark.mjs
 *   node benchmark/run-benchmark.mjs --work /work/bench --only glm-5.4,subq-savant-1.4
 *   node benchmark/run-benchmark.mjs --work /work/bench --rescore
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync, statSync, rmSync, cpSync, openSync, closeSync, appendFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { defaultConfig, getRunCost, fetchGoUsage, checkStartGuard, checkStopGuard, safeUsageSummary, isFreeRoute, utcDayKey, nextUtcMidnightIso, isFreeLimitText } from './budget.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const configPath = join(root, 'benchmark', 'models.json');
const config = JSON.parse(readFileSync(configPath, 'utf8'));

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
  console.log(`Route 2000 sequential benchmark runner

Usage:
  node benchmark/run-benchmark.mjs [options]

Options:
  --work <dir>       Work directory (default: $BENCH_WORK_DIR or <tmp>/route2000-bench)
  --only <slugs>     Comma-separated run slugs to process
  --timeout <sec>    Override per-agent timeout (default: 2400)
  --attempts <n>     Attempts when no game is delivered (free routes use 1)
  --rescore          Re-evaluate existing results without re-running agents
  --skip-evaluate    Run/copy agents only, do not score
  --no-publish       Do not refresh website data after each run
  --force-lock       Ignore a stale runner lock
  --list             List configured runs and exit

Free-tier guard:
  Active routes are free only; a $5.00 safety cap remains on session cost.
  One attempt per model per UTC day; stop immediately on HTTP 429 /
  FreeUsageLimitError and pause remaining models until the UTC day resets.
  Run node benchmark/usage.mjs to inspect paid Go usage (not used by free routes).

Environment:
  BENCH_WORK_DIR     Default work directory (use a disk-backed path, not a tiny /tmp)
  BENCH_MAX_ATTEMPTS Default attempts for empty runs
  OPENCODE_BIN       opencode executable (default: opencode)
  BENCH_PUBLISH_ARGS Extra arguments passed to publish.mjs
`);
  process.exit(0);
}

const workDir = resolve(String(args.work || process.env.BENCH_WORK_DIR || join(tmpdir(), 'route2000-bench')));
const runsWork = join(workDir, 'runs');
const logsDir = join(workDir, 'logs');
const tmpRoot = join(workDir, 'tmp');
const freeStatePath = join(workDir, 'free-tier-state.json');
const opencodeBin = process.env.OPENCODE_BIN || 'opencode';
const defaultConstraints = defaultConfig();
const constraints = {
  ...defaultConstraints,
  ...(config.constraints || {}),
  opencodeGo: { ...defaultConstraints.opencodeGo, ...(config.constraints?.opencodeGo || {}) },
};
const budgetUsd = Number(constraints.budgetUsdPerRun ?? 5);
const maxAttempts = Math.max(1, Number(args.attempts || process.env.BENCH_MAX_ATTEMPTS || constraints.maxAttempts || 2));
const timeoutSeconds = Number(args.timeout || config.timeoutSeconds || constraints.wallClockSeconds || 2400);

function selectedRuns() {
  const only = args.only ? String(args.only).split(',').map((s) => s.trim()).filter(Boolean) : null;
  const runs = config.runs.filter((run) => !only || only.includes(run.slug));
  if (only) {
    const unknown = only.filter((slug) => !config.runs.some((run) => run.slug === slug));
    if (unknown.length) throw new Error(`Unknown run slug(s): ${unknown.join(', ')}`);
  }
  return runs;
}

if (args.list) {
  for (const run of config.runs) {
    console.log(`${run.slug.padEnd(28)} ${run.agent.padEnd(24)} ${run.modelId}${run.existing ? '  (existing baseline)' : ''}`);
  }
  process.exit(0);
}

const stamp = () => new Date().toISOString().replace('T', ' ').slice(0, 19) + 'Z';
const log = (...parts) => console.log(`[${stamp()}]`, ...parts);
const sleep = (ms) => new Promise((resolveSleep) => setTimeout(resolveSleep, ms));

function pidAlive(pid) {
  try {
    process.kill(Number(pid), 0);
    return true;
  } catch {
    return false;
  }
}

function acquireLock() {
  mkdirSync(workDir, { recursive: true });
  const lockPath = join(workDir, 'runner.lock');
  if (existsSync(lockPath)) {
    let info = null;
    try { info = JSON.parse(readFileSync(lockPath, 'utf8')); } catch { /* ignore */ }
    if (info && info.pid && pidAlive(info.pid) && info.pid !== process.pid) {
      if (!args['force-lock']) throw new Error(`Another benchmark runner is active (pid ${info.pid}). Use --force-lock after stopping it.`);
    }
  }
  writeFileSync(lockPath, JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString(), workDir }) + '\n');
  return () => { try { if (existsSync(lockPath)) rmSync(lockPath, { force: true }); } catch { /* ignore */ } };
}

function readJson(file, fallback = null) {
  try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return fallback; }
}

function readFreeState() {
  const state = readJson(freeStatePath, { days: {}, blockedUntil: null }) || { days: {}, blockedUntil: null };
  if (!state.days || typeof state.days !== 'object') state.days = {};
  return state;
}

function writeFreeState(state) {
  mkdirSync(workDir, { recursive: true });
  writeFileSync(freeStatePath, JSON.stringify(state, null, 2) + '\n');
}

function freeDayState(state, day = utcDayKey()) {
  if (!state.days[day]) state.days[day] = { started: {}, rateLimited: false, reason: null };
  if (!state.days[day].started) state.days[day].started = {};
  return state.days[day];
}

function validGameFile(file) {
  try {
    if (!existsSync(file)) return false;
    const stat = statSync(file);
    if (!stat.isFile() || stat.size < 25000) return false;
    const head = readFileSync(file, 'utf8').slice(0, 20000).toLowerCase();
    return head.includes('<html') || head.includes('<!doctype html');
  } catch { return false; }
}

function findGameInRun(runDir) {
  const rootIndex = join(runDir, 'index.html');
  if (validGameFile(rootIndex)) return { file: rootIndex, dir: runDir, nested: false };
  let best = null;
  const skip = new Set(['node_modules', '.git', '.cache', '.opencode', 'tmp', '__pycache__', 'playwright-report', 'test-results']);
  function walk(dir, depth) {
    if (depth > 3) return;
    let entries = [];
    try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const entry of entries) {
      if (skip.has(entry.name)) continue;
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full, depth + 1);
      else if (entry.isFile() && /^index\.html?$/i.test(entry.name) && validGameFile(full)) {
        const size = statSync(full).size;
        if (!best || size > best.size) best = { file: full, dir, size };
      }
    }
  }
  walk(runDir, 0);
  return best ? { file: best.file, dir: best.dir, nested: resolve(best.dir) !== resolve(runDir) } : null;
}

function copyDirFiltered(src, dest) {
  if (!src || !existsSync(src)) throw new Error(`Deliverable source folder is missing: ${src}`);
  const skipNames = new Set([
    'node_modules', '.git', '.cache', '.opencode', '.parcel-cache', '.next', '.vite',
    '__pycache__', 'coverage', 'playwright-report', 'test-results', 'tmp',
  ]);
  rmSync(dest, { recursive: true, force: true });
  mkdirSync(dest, { recursive: true });
  function walk(from, to, depth) {
    if (depth > 6) return;
    let entries = [];
    try { entries = readdirSync(from, { withFileTypes: true }); } catch { return; }
    for (const entry of entries) {
      if (skipNames.has(entry.name)) continue;
      const srcPath = join(from, entry.name);
      const destPath = join(to, entry.name);
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        mkdirSync(destPath, { recursive: true });
        walk(srcPath, destPath, depth + 1);
      } else if (entry.isFile()) {
        try {
          const stat = statSync(srcPath);
          if (stat.size > 25 * 1024 * 1024) continue;
          cpSync(srcPath, destPath);
        } catch { /* skip unreadable */ }
      }
    }
  }
  walk(src, dest, 0);
}

function deliverableInRepo(slug) {
  return existsSync(join(root, 'results', slug, 'index.html')) && validGameFile(join(root, 'results', slug, 'index.html'));
}

function copyRunToResults(runDir, slug, nestedFile = null) {
  const dest = join(root, 'results', slug);
  copyDirFiltered(runDir, dest);
  if (!existsSync(join(dest, 'index.html')) && nestedFile && existsSync(nestedFile)) {
    cpSync(nestedFile, join(dest, 'index.html'));
  }
  if (!existsSync(join(dest, 'index.html'))) throw new Error('Delivered game did not contain a usable index.html');
  if (!existsSync(join(dest, 'evaluation'))) mkdirSync(join(dest, 'evaluation'), { recursive: true });
  return dest;
}

function buildAgentBrief(runDir, run = {}) {
  const prompt = readFileSync(join(root, config.prompt), 'utf8');
  const playwrightDir = process.env.PLAYWRIGHT_MODULE || '/opt/toolchains/browser/app';
  const chromiumPath = process.env.CHROMIUM_PATH || '/opt/toolchains/browser/browsers/chromium-1187/chrome-linux/chrome';
  const harness = config.harness?.name || 'opencode';
  return [
    'Read and complete the benchmark task below. Work autonomously in the current directory until you have a finished, tested game. Work only inside this directory.',
    '',
    '===== BENCHMARK PROMPT =====',
    '',
    prompt.trim(),
    '',
    '===== HARNESS NOTES (not part of the task) =====',
    `You are running headlessly through the ${harness} CLI with tool permissions approved. This run is tracked as harness: ${harness}.`,
    `Node.js, npm, Python and Chromium are available. Playwright is installed at ${playwrightDir} and Chromium is at ${chromiumPath} (launch with --no-sandbox --disable-dev-shm-usage and SwiftShader flags for WebGL).`,
    `Run limits: API spend for this run is capped at $${budgetUsd.toFixed(2)} (tracked across retries), wall clock ${timeoutSeconds}s, machine 2 vCPU / 2 GiB RAM with software WebGL (SwiftShader), one agent at a time, fresh workspace. The runner stops the agent at the budget or an OpenCode Go allowance guard.`,
    `Spend efficiently: plan first, write compact code, test with small headless runs and prioritize a finished, polished, playable game over ambitious unfinished features. Network is available for model API and npm installs; the delivered game must be fully offline.`,
    `The working directory is ${runDir}. Build the game, test it yourself in headless Chromium, and leave the final self-contained index.html, source files, README.md and a screenshot in this directory. Do not stop until the definition of done is met.`,
    ...(run.agentNote ? [`Provider note: ${run.agentNote}`] : []),
    '',
  ].join('\n');
}

function runProcess(command, argv, { cwd, env, logPath, timeoutMs, detached = true, monitor = null, monitorMs = 2000 }) {
  return new Promise((resolveRun, rejectRun) => {
    const fd = openSync(logPath, 'a');
    let child;
    try {
      child = spawn(command, argv, {
        cwd,
        env,
        stdio: ['ignore', fd, fd],
        detached,
      });
    } catch (err) {
      closeSync(fd);
      rejectRun(err);
      return;
    }
    let timedOut = false;
    let settled = false;
    let stopReason = null;
    let stopCode = null;
    let stopping = false;
    let monitoring = false;
    const started = Date.now();
    const killGroup = (signal) => {
      try { process.kill(detached ? -child.pid : child.pid, signal); } catch { /* ignore */ }
    };
    const stopFor = (reason, code) => {
      if (stopping) return;
      stopping = true;
      stopReason = reason;
      stopCode = code || 'guard';
      killGroup('SIGTERM');
      setTimeout(() => killGroup('SIGKILL'), 5000).unref();
    };
    let monitorTimer = null;
    if (monitor) {
      monitorTimer = setInterval(async () => {
        if (stopping || monitoring) return;
        monitoring = true;
        try {
          const decision = await monitor();
          if (decision && decision.stop) stopFor(decision.reason || 'runner guard', decision.code || 'guard');
        } catch { /* keep running; next tick retries */ }
        finally { monitoring = false; }
      }, monitorMs);
    }
    const timer = setTimeout(() => {
      timedOut = true;
      stopFor(`wall-clock timeout after ${Math.round(timeoutMs / 1000)}s`, 'timeout');
    }, timeoutMs);
    const cleanup = () => {
      clearTimeout(timer);
      if (monitorTimer) clearInterval(monitorTimer);
    };
    child.on('error', (err) => {
      cleanup();
      try { closeSync(fd); } catch { /* ignore */ }
      if (!settled) { settled = true; rejectRun(err); }
    });
    child.on('close', (code, signal) => {
      cleanup();
      try { closeSync(fd); } catch { /* ignore */ }
      if (settled) return;
      settled = true;
      resolveRun({ code, signal, timedOut, elapsedMs: Date.now() - started, stopReason, stopCode });
    });
  });
}

async function runAgent(run, attempt) {
  const slug = run.slug;
  const runDir = join(runsWork, slug);
  const tmpDir = join(tmpRoot, slug);
  const logPath = join(logsDir, `${slug}.log`);
  const spentBefore = getRunCost(runDir);
  let usage = null;
  let usageError = null;
  if (!isFreeRoute(run.modelId, constraints)) {
    try { usage = await fetchGoUsage(); } catch (err) { usageError = String(err.message || err); }
  }
  const startGuard = checkStartGuard({ modelId: run.modelId, config: constraints, usage, costUsd: spentBefore.costUsd });
  if (!startGuard.ok) {
    const err = new Error(startGuard.reason || 'budget guard blocked run');
    err.code = startGuard.reason && startGuard.reason.startsWith('Run budget exhausted') ? 'BUDGET_EXHAUSTED' : 'BUDGET_GUARD';
    err.guard = startGuard;
    if (usageError) err.usageError = usageError;
    throw err;
  }
  rmSync(runDir, { recursive: true, force: true });
  rmSync(tmpDir, { recursive: true, force: true });
  mkdirSync(runDir, { recursive: true });
  mkdirSync(tmpDir, { recursive: true });
  mkdirSync(logsDir, { recursive: true });
  for (const old of [logPath, join(logsDir, `${slug}.exit`)]) rmSync(old, { force: true });
  const brief = buildAgentBrief(runDir, run);
  writeFileSync(join(logsDir, `${slug}-brief.txt`), brief);
  appendFileSync(logPath, `\n===== benchmark attempt ${attempt} · ${run.modelId} · harness ${config.harness?.name || 'opencode'} · budget $${budgetUsd.toFixed(2)} =====\n`);
  log(`running agent ${slug} (${run.modelId}) attempt ${attempt} · timeout ${timeoutSeconds}s · spent $${spentBefore.costUsd.toFixed(2)}/$${budgetUsd.toFixed(2)}${isFreeRoute(run.modelId, constraints) ? ' · free route' : ''} · log ${relative(workDir, logPath)}`);
  const env = { ...process.env, TMPDIR: tmpDir, TMP: tmpDir, TEMP: tmpDir, CI: '1' };
  let lastUsage = usage;
  let ticks = 0;
  let result;
  const monitor = async () => {
    const cost = getRunCost(runDir);
    if (!isFreeRoute(run.modelId, constraints)) {
      if (ticks++ % 5 === 0) {
        try { lastUsage = await fetchGoUsage(); } catch { /* use last known usage; cost guard still runs */ }
      }
    } else if (existsSync(logPath)) {
      try {
        const tail = readFileSync(logPath, 'utf8').slice(-300000);
        if (isFreeLimitText(tail)) return { stop: true, reason: 'free-tier daily request limit reached', code: 'free-limit' };
      } catch { /* keep running */ }
    }
    return checkStopGuard({ modelId: run.modelId, config: constraints, usage: lastUsage, costUsd: cost.costUsd });
  };
  try {
    const agentArgs = ['run', '--model', run.modelId, '--dir', runDir, '--auto'];
    if (run.variant) agentArgs.push('--variant', String(run.variant));
    agentArgs.push('--title', `LLMs Benchmark · ${slug}`, brief);
    result = await runProcess(
      opencodeBin,
      agentArgs,
      { cwd: runDir, env, logPath, timeoutMs: timeoutSeconds * 1000, monitor },
    );
  } catch (err) {
    if (err.code === 'ENOENT') throw new Error(`opencode executable not found (${opencodeBin}). Install opencode or set OPENCODE_BIN.`);
    throw err;
  }
  const cost = getRunCost(runDir);
  let finalUsage = lastUsage;
  if (!isFreeRoute(run.modelId, constraints)) {
    try { finalUsage = await fetchGoUsage(); } catch { /* keep last */ }
  }
  const exitNote = result.timedOut ? ' (timeout)' : result.stopReason ? ` (stopped: ${result.stopReason})` : '';
  writeFileSync(join(logsDir, `${slug}.exit`), `${result.code ?? 'signal:' + result.signal}${exitNote}\n`);
  log(`${slug} agent finished: exit ${result.code}${result.signal ? ` signal ${result.signal}` : ''}${exitNote} in ${Math.round(result.elapsedMs / 1000)}s · cost $${cost.costUsd.toFixed(2)}/$${budgetUsd.toFixed(2)}${finalUsage ? ` · Go rolling ${finalUsage.rolling?.percent ?? '?'}% / weekly ${finalUsage.weekly?.percent ?? '?'}%` : ''}`);
  const game = findGameInRun(runDir);
  if (game) log(`found deliverable: ${relative(workDir, game.file)} (${Math.round(statSync(game.file).size / 1024)} KB)`);
  const logText = existsSync(logPath) ? readFileSync(logPath, 'utf8').slice(-300000) : '';
  const rateLimited = isFreeRoute(run.modelId, constraints) && (result.stopCode === 'free-limit' || isFreeLimitText(logText));
  if (rateLimited) log(`${slug}: free-tier daily request limit reached — pausing without retry`);
  return {
    result, game, runDir,
    cost,
    usage: safeUsageSummary(finalUsage),
    rateLimited,
    guard: { start: startGuard, stop: result.stopReason ? { reason: result.stopReason, code: result.stopCode } : null },
  };
}

function extractSummary(gameDir) {
  const readmePath = ['README.md', 'readme.md', 'README.txt'].map((n) => join(gameDir, n)).find((p) => existsSync(p));
  if (readmePath) {
    try {
      const text = readFileSync(readmePath, 'utf8');
      const blocks = text.split(/\n\s*\n/).map((b) => b.trim());
      for (const block of blocks) {
        if (!block || /^#/.test(block) || /^!\[/.test(block) || /^(?:\*\*)?(?:model|run|date|status|harness)/i.test(block)) continue;
        const cleaned = block
          .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
          .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
          .replace(/[*_`>#]/g, '')
          .replace(/\s+/g, ' ')
          .trim();
        if (cleaned.length >= 45) return cleaned.slice(0, 240).replace(/\.\.\.$/, '') + (cleaned.length > 240 ? '…' : '');
      }
    } catch { /* ignore */ }
  }
  return null;
}

function updateMetadata(run, gameDir, evaluation, runInfo) {
  const metadataPath = join(gameDir, 'metadata.json');
  const existing = readJson(metadataPath, {}) || {};
  const profile = config.profiles[run.profile] || {};
  const summary = extractSummary(gameDir) || run.summary || existing.summary || `Route 2000 result from ${run.agent}, scored by the automated evaluator.`;
  const breakdown = {};
  for (const [key, value] of Object.entries(evaluation.dimensions || {})) breakdown[key] = value.score;
  const screenshot = evaluation.artifacts?.gameplay || (existsSync(join(gameDir, 'screenshot.jpg')) ? 'screenshot.jpg' : existsSync(join(gameDir, 'screenshot.png')) ? 'screenshot.png' : '');
  const metadata = {
    ...existing,
    slug: run.slug,
    agent: run.agent,
    run: run.run,
    profile: run.profile,
    modelId: run.modelId,
    model: { name: profile.name || run.agent, creator: profile.creator || '', parameters: profile.parameters || '' },
    provider: profile.creator || existing.provider || '',
    harness: config.harness?.name || 'opencode',
    date: run.date || existing.date || new Date().toISOString().slice(0, 10),
    prompt: config.prompt,
    promptVersion: config.promptVersion || 'v2',
    status: 'completed',
    result: run.result || existing.result || 'Route 2000 — Normandie',
    summary,
    game: 'index.html',
    standaloneBytes: statSync(join(gameDir, 'index.html')).size,
    screenshot,
    source: existing.source || { entry: 'index.html', build: 'see README.md', outputs: ['index.html'] },
    budget: {
      usd: budgetUsd,
      spentUsd: runInfo?.budgetSpentUsd ?? runInfo?.costUsd ?? existing.runInfo?.costUsd ?? existing.budget?.spentUsd ?? run.observedCostUsd ?? null,
    },
    evaluation: {
      method: evaluation.method,
      score: evaluation.score,
      band: evaluation.band,
      evaluatedAt: evaluation.evaluatedAt,
      report: 'evaluation/evaluation.json',
      breakdown,
    },
    runInfo: {
      harness: config.harness?.name || 'opencode',
      date: run.date || existing.date || new Date().toISOString().slice(0, 10),
      capturedAt: new Date().toISOString(),
      ...(runInfo || {}),
    },
  };
  // Drop legacy manual-review fields, while keeping baseline notes/features/knownGaps.
  delete metadata.review;
  if (existing.knownGaps) metadata.knownGaps = existing.knownGaps;
  if (existing.features) metadata.features = existing.features;
  writeFileSync(metadataPath, JSON.stringify(metadata, null, 2) + '\n');
  return metadata;
}

function evaluateResult(slug) {
  return new Promise((resolveEval, rejectEval) => {
    const evalLog = join(workDir, 'logs', `evaluate-${slug}.log`);
    mkdirSync(dirname(evalLog), { recursive: true });
    const evalArgs = [join(root, 'benchmark', 'evaluate.mjs'), '--slug', slug];
    const child = spawn(process.execPath, evalArgs, {
      cwd: root,
      env: { ...process.env, ...(process.env.PLAYWRIGHT_MODULE ? { PLAYWRIGHT_MODULE: process.env.PLAYWRIGHT_MODULE } : {}) },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    child.stdout.on('data', (chunk) => {
      out += chunk;
      appendFileSync(evalLog, chunk);
    });
    child.stderr.on('data', (chunk) => {
      out += chunk;
      appendFileSync(evalLog, chunk);
    });
    const timer = setTimeout(() => {
      try { child.kill('SIGTERM'); } catch { /* ignore */ }
      setTimeout(() => { try { child.kill('SIGKILL'); } catch { /* ignore */ } }, 4000).unref();
    }, 600000);
    child.on('error', (err) => { clearTimeout(timer); rejectEval(err); });
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      if (code !== 0) return rejectEval(new Error(`evaluator exited ${code}${signal ? ` (${signal})` : ''}:\n${out.slice(-1800)}`));
      resolveEval({ stdout: out });
    });
  });
}

function publish() {
  if (args['no-publish']) return;
  const extra = process.env.BENCH_PUBLISH_ARGS ? process.env.BENCH_PUBLISH_ARGS.split(/\s+/).filter(Boolean) : [];
  return new Promise((resolvePub, rejectPub) => {
    const child = spawn(process.execPath, [join(root, 'benchmark', 'publish.mjs'), ...extra], { cwd: root, stdio: 'inherit' });
    child.on('error', rejectPub);
    child.on('close', (code) => code === 0 ? resolvePub() : rejectPub(new Error(`publish.mjs exited with ${code}`)));
  });
}

async function main() {
  if (!existsSync(join(root, config.prompt))) throw new Error(`Missing prompt: ${config.prompt}`);
  mkdirSync(workDir, { recursive: true });
  mkdirSync(runsWork, { recursive: true });
  mkdirSync(logsDir, { recursive: true });
  mkdirSync(tmpRoot, { recursive: true });
  const releaseLock = acquireLock();
  try {
    const runs = selectedRuns();
    log(`work dir: ${workDir}`);
    log(`harness: ${config.harness?.name || 'opencode'} · timeout ${timeoutSeconds}s · attempts ${maxAttempts} · budget $${budgetUsd.toFixed(2)}/run`);
    if (constraints.freeTier?.onlyFreeModels) log('free-only roster: no paid fallback; one attempt per model per UTC day; pause on 429 / FreeUsageLimitError until UTC reset');
    else log(`OpenCode Go guard: start below rolling ${constraints.opencodeGo.startGuard.rollingPercent}% / weekly ${constraints.opencodeGo.startGuard.weeklyPercent}%; stop at rolling ${constraints.opencodeGo.stopGuard.rollingPercent}% / weekly ${constraints.opencodeGo.stopGuard.weeklyPercent}%`);
    const results = [];
    for (let index = 0; index < runs.length; index++) {
      const run = runs[index];
      const slug = run.slug;
      const repoDir = join(root, 'results', slug);
      const evalPath = join(repoDir, 'evaluation', 'evaluation.json');
      const haveRepoGame = deliverableInRepo(slug);
      let evaluation = readJson(evalPath, null);
      let metadata = readJson(join(repoDir, 'metadata.json'), null);

      if (haveRepoGame && evaluation && !args.rescore) {
        log(`[${index + 1}/${runs.length}] ${slug}: already evaluated (${evaluation.score}/100) — skipping`);
        // Keep metadata in sync with current model profile/site copy.
        if (metadata) {
          updateMetadata(run, repoDir, evaluation, metadata.runInfo);
        }
        results.push({ slug, status: 'skipped', score: evaluation.score });
        continue;
      }

      if (haveRepoGame) {
        if (args['skip-evaluate']) {
          log(`[${index + 1}/${runs.length}] ${slug}: existing game, evaluation skipped by flag`);
          results.push({ slug, status: 'unevaluated', score: evaluation?.score ?? null });
          continue;
        }
        log(`[${index + 1}/${runs.length}] ${slug}: evaluating existing result in results/${slug}/`);
        await evaluateResult(slug);
        const scored = readJson(evalPath, null);
        if (!scored) throw new Error(`Evaluator did not write ${relative(root, evalPath)}`);
        evaluation = scored;
        metadata = updateMetadata(run, repoDir, evaluation, metadata?.runInfo);
        await publish();
        log(`${slug}: ${evaluation.score}/100 — ${evaluation.band}`);
        results.push({ slug, status: 'evaluated', score: evaluation.score });
        continue;
      }

      if (run.existing) {
        throw new Error(`Existing baseline result is missing or incomplete at results/${slug}/index.html`);
      }

      const free = isFreeRoute(run.modelId, constraints);
      if (free) {
        const freeState = readFreeState();
        if (freeState.blockedUntil && Date.parse(freeState.blockedUntil) > Date.now()) {
          const reason = `Free-tier daily request limit already reached; paused until ${freeState.blockedUntil}`;
          log(`[${index + 1}/${runs.length}] ${slug}: PAUSED — ${reason}`);
          results.push({ slug, status: 'paused', reason });
          break;
        }
        const day = freeDayState(freeState);
        if (day.started[slug]) {
          log(`[${index + 1}/${runs.length}] ${slug}: already attempted today (${utcDayKey()}); free-tier one-attempt-per-day guard skips`);
          results.push({ slug, status: 'paused', reason: 'already attempted today under free-tier cadence' });
          continue;
        }
        day.started[slug] = new Date().toISOString();
        writeFreeState(freeState);
      }

      // Run the agent, unless a complete deliverable already sits in the work directory.
      const workRunDir = join(runsWork, slug);
      let game = findGameInRun(workRunDir);
      let runInfo = { adoptedWorkDir: false };
      if (game) {
        log(`[${index + 1}/${runs.length}] ${slug}: found existing work deliverable — adopting without re-running`);
        runInfo.adoptedWorkDir = true;
        runInfo.costUsd = getRunCost(workRunDir).costUsd;
        runInfo.budgetUsd = budgetUsd;
        runInfo.freeRoute = free;
        game = { ...game, runDir: workRunDir };
        runInfo.agentExit = readJson(join(logsDir, `${slug}.exit.json`), null) || undefined;
      } else {
        let delivered = null;
        let paused = null;
        const attemptsForRun = free ? 1 : maxAttempts;
        for (let attempt = 1; attempt <= attemptsForRun && !delivered; attempt++) {
          let outcome;
          try {
            outcome = await runAgent(run, attempt);
          } catch (err) {
            if (err.code === 'BUDGET_GUARD') { paused = err; break; }
            if (err.code === 'BUDGET_EXHAUSTED') {
              paused = err;
              break;
            }
            throw err;
          }
          runInfo = {
            attempts: attempt,
            agentExit: outcome.result.code,
            agentSignal: outcome.result.signal || null,
            timeout: outcome.result.timedOut,
            stopReason: outcome.result.stopReason || null,
            stopCode: outcome.result.stopCode || null,
            elapsedSeconds: Math.round(outcome.result.elapsedMs / 1000),
            costUsd: outcome.cost.costUsd,
            budgetUsd,
            guard: outcome.guard,
            opencodeGoUsage: outcome.usage,
            harness: config.harness?.name || 'opencode',
            freeRoute: free,
            rateLimited: !!outcome.rateLimited,
            ...(run.variant ? { variant: run.variant } : {}),
            log: relative(root, join(logsDir, `${slug}.log`)),
          };
          if (outcome.rateLimited) {
            const state = readFreeState();
            const day = freeDayState(state);
            day.rateLimited = true;
            day.reason = 'agent run hit the free-tier daily request limit';
            state.blockedUntil = nextUtcMidnightIso();
            writeFreeState(state);
            paused = new Error(`Free-tier daily request limit reached; paused until ${state.blockedUntil}`);
            paused.freeLimit = true;
            break;
          }
          if (outcome.game) delivered = { ...outcome.game, runDir: outcome.runDir };
          if (outcome.result.stopCode && outcome.result.stopCode !== 'timeout') break;
        }
        if (!delivered && paused) {
          const reason = paused.guard?.reason || paused.message;
          log(`[${index + 1}/${runs.length}] ${slug}: PAUSED — ${reason}${paused.guard?.usage ? ` · Go rolling ${paused.guard.usage.rolling?.percent}% / weekly ${paused.guard.usage.weekly?.percent}%` : ''}`);
          results.push({ slug, status: 'paused', reason });
          if (paused.freeLimit) break;
          continue;
        }
        if (!delivered) {
          const msg = `${slug}: agent produced no usable standalone index.html after ${maxAttempts} attempt(s). See ${join(logsDir, `${slug}.log`)}`;
          log(msg);
          const failDir = join(root, 'results', slug);
          mkdirSync(failDir, { recursive: true });
          writeFileSync(join(failDir, 'metadata.json'), JSON.stringify({
            slug,
            agent: run.agent,
            run: run.run,
            profile: run.profile,
            modelId: run.modelId,
            harness: config.harness?.name || 'opencode',
            date: run.date || new Date().toISOString().slice(0, 10),
            prompt: config.prompt,
            promptVersion: config.promptVersion || 'v2',
            status: 'failed',
            summary: run.summary || `No usable game delivered by ${run.agent}.`,
            error: msg,
            ...(runInfo || {}),
          }, null, 2) + '\n');
          results.push({ slug, status: 'failed', error: msg });
          continue;
        }
        game = delivered;
      }

      if (args['skip-evaluate']) {
        copyRunToResults(game.runDir || game.dir, slug, game.file);
        log(`[${index + 1}/${runs.length}] ${slug}: copied result; evaluation skipped by flag`);
        results.push({ slug, status: 'copied', score: null });
        continue;
      }

      log(`[${index + 1}/${runs.length}] ${slug}: copying deliverable into results/${slug}/`);
      copyRunToResults(game.runDir || game.dir, slug, game.file);
      log(`${slug}: evaluating in headless Chromium`);
      await evaluateResult(slug);
      const scored = readJson(evalPath, null);
      if (!scored) throw new Error(`Evaluator did not write ${relative(root, evalPath)}`);
      evaluation = scored;
      // Remove baseline evaluation dir contents that don't apply? evaluator only overwrites its artifacts.
      metadata = updateMetadata(run, repoDir, evaluation, runInfo);
      await publish();
      log(`${slug}: ${evaluation.score}/100 — ${evaluation.band}`);
      const judgeLimited = !!evaluation.visualAudit?.rateLimited;
      if (judgeLimited) {
        const state = readFreeState();
        const day = freeDayState(state);
        day.rateLimited = true;
        day.reason = 'visual judge hit the free-tier daily request limit';
        state.blockedUntil = nextUtcMidnightIso();
        writeFreeState(state);
        log(`${slug}: visual judge hit the free-tier limit; further free runs paused until ${state.blockedUntil}`);
      }
      results.push({ slug, status: 'completed', score: evaluation.score });
      if (judgeLimited) break;
    }

    log('run summary:');
    for (const item of results) {
      console.log(`  ${item.slug.padEnd(28)} ${String(item.status).padEnd(11)} ${item.score == null ? '—' : item.score + '/100'}`);
    }
    if (!args['no-publish']) await publish();
  } finally {
    releaseLock();
  }
}

main().catch((err) => {
  console.error(`\nbenchmark runner failed: ${err.stack || err.message || err}`);
  process.exit(1);
});
