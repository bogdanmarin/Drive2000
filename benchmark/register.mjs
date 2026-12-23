#!/usr/bin/env node
/**
 * Register or update a benchmark run.
 *
 * Usage:
 *   node benchmark/register.mjs --slug my-model --agent "My Model" --run "v1" \
 *     [--provider "..."] [--model-id "..."] [--date "YYYY-MM-DD"] \
 *     [--result "Route 2000 — Normandie"] [--summary "..."] \
 *     [--thumbnail "results/my-model/screenshot.jpg"] \
 *     [--score 86] [--notes "..."] [--status completed]
 *
 * The run folder must contain a standalone `index.html`:
 *   results/<slug>/index.html
 *
 * This script updates data/agents.json and regenerates data/agents.js,
 * which the landing page reads to render the leaderboard.
 */
import { existsSync, readFileSync, writeFileSync, statSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = join(root, 'data');
const jsonPath = join(dataDir, 'agents.json');
const jsPath = join(dataDir, 'agents.js');

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith('--')) continue;
    const eq = arg.indexOf('=');
    if (eq !== -1) {
      out[arg.slice(2, eq)] = arg.slice(eq + 1);
    } else {
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) out[key] = true;
      else { out[key] = next; i++; }
    }
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
if (args.help || !args.slug || (!args.remove && (!args.agent || !args.run))) {
  console.log(`Route 2000 benchmark — register a result

Required:
  --slug <folder>      Folder name inside results/ (also the URL slug)
  --agent <name>       Model / agent display name (not needed with --remove)
  --run <label>        Run, version or checkpoint label (not needed with --remove)

Optional:
  --remove             Remove this slug from the leaderboard data (folder is kept)
  --provider <name>    Tool or harness used (e.g. opencode)
  --model-id <id>      Exact model identifier
  --date <YYYY-MM-DD>  Run date (defaults to today)
  --status <label>     completed | wip | reviewed (default: completed)
  --result <title>     Name of the delivered game/result
  --summary <text>     One-line description shown on the landing page
  --thumbnail <path>   Preview image, relative to repo root
  --score <0-100>      Reviewer score against benchmark/rubric.md
  --notes <text>       Extra reviewer notes
  --no-check           Skip folder/index validation

Example:
  node benchmark/register.mjs --slug my-model-v1 --agent "My Model" --run "v1" \\
    --provider "my-harness" --model-id "provider/my-model" \\
    --summary "A complete offline 3D racer." --score 82

Remove a run from the leaderboard (results folder stays on disk):
  node benchmark/register.mjs --remove --slug my-model-v1
`);
  process.exit(args.help ? 0 : 1);
}

const slug = String(args.slug);
if (!/^[a-z0-9][a-z0-9._-]*$/i.test(slug)) {
  console.error('Invalid --slug. Use letters, digits, dots, dashes or underscores.');
  process.exit(1);
}

if (args.remove) {
  let data = { schema: 1, prompt: 'benchmark/prompt.md', updated: new Date().toISOString().slice(0, 10), runs: [] };
  try { data = JSON.parse(readFileSync(jsonPath, 'utf8')); } catch (err) {
    console.error('Could not read data/agents.json:', err.message);
    process.exit(1);
  }
  const before = Array.isArray(data.runs) ? data.runs.length : 0;
  data.runs = (data.runs || []).filter(r => r && r.slug !== slug);
  if (data.runs.length === before) {
    console.error(`No run with slug "${slug}" found in data/agents.json.`);
    process.exit(1);
  }
  data.updated = new Date().toISOString().slice(0, 10);
  writeFileSync(jsonPath, JSON.stringify(data, null, 2) + '\n');
  writeFileSync(jsPath, 'window.BENCHMARK_DATA = ' + JSON.stringify(data, null, 2) + ';\n');
  console.log(`Removed run "${slug}" from the leaderboard (results/${slug}/ kept on disk).`);
  process.exit(0);
}

const gameRel = `results/${slug}/index.html`;
const gameAbs = join(root, gameRel);
if (!args['no-check']) {
  if (!existsSync(gameAbs)) {
    console.error(`Missing deliverable: ${gameRel}`);
    console.error('Put the standalone game at that path, then re-run this script.');
    process.exit(1);
  }
  const size = statSync(gameAbs).size;
  if (size < 10_000) {
    console.error(`Result file looks too small to be a complete game (${size} bytes): ${gameRel}`);
    process.exit(1);
  }
  const html = readFileSync(gameAbs, 'utf8');
  const externalScript = /<script[^>]+\bsrc\s*=\s*["'](?!data:)([^"']+)["']/i.exec(html);
  const externalCss = /<link[^>]+rel\s*=\s*["']stylesheet["'][^>]*href\s*=\s*["'](?!data:)([^"']+)["']/i.exec(html);
  if (externalScript || externalCss) {
    console.warn('Warning: result HTML references external files; the benchmark expects a single standalone index.html.');
    console.warn('  ', (externalScript || externalCss)[0].slice(0, 120));
  }
  console.log(`Validated ${gameRel} (${(size / 1024).toFixed(0)} KB)`);
}

const today = new Date().toISOString().slice(0, 10);
let data = { schema: 1, prompt: 'benchmark/prompt.md', updated: today, runs: [] };
if (existsSync(jsonPath)) {
  try {
    const prev = JSON.parse(readFileSync(jsonPath, 'utf8'));
    if (prev && Array.isArray(prev.runs)) data = { ...data, ...prev };
    else if (Array.isArray(prev)) data.runs = prev;
  } catch (err) {
    console.warn('Could not parse existing data/agents.json; starting fresh.', err.message);
  }
}

const run = {
  slug,
  agent: String(args.agent),
  provider: args.provider ? String(args.provider) : '',
  run: String(args.run),
  modelId: args['model-id'] ? String(args['model-id']) : '',
  date: args.date ? String(args.date) : today,
  status: args.status ? String(args.status) : 'completed',
  result: args.result ? String(args.result) : 'Route 2000 — Normandie',
  summary: args.summary ? String(args.summary) : '',
  game: gameRel,
  source: `results/${slug}/`,
  thumbnail: args.thumbnail ? String(args.thumbnail) : '',
  score: args.score !== undefined && args.score !== '' && !isNaN(Number(args.score)) ? Number(args.score) : null,
  notes: args.notes ? String(args.notes) : '',
};

const idx = data.runs.findIndex(r => r && r.slug === slug);
if (idx >= 0) data.runs[idx] = { ...data.runs[idx], ...run };
else data.runs.push(run);

// newest first, then alphabetical
data.runs.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || String(a.agent || '').localeCompare(String(b.agent || '')));
data.updated = today;
data.prompt = data.prompt || 'benchmark/prompt.md';

mkdirSync(dataDir, { recursive: true });
writeFileSync(jsonPath, JSON.stringify(data, null, 2) + '\n');
writeFileSync(jsPath, 'window.BENCHMARK_DATA = ' + JSON.stringify(data, null, 2) + ';\n');

const verb = idx >= 0 ? 'Updated' : 'Registered';
console.log(`${verb} run "${slug}" — ${run.agent} (run ${run.run}).`);
console.log(`Leaderboard data written: data/agents.json, data/agents.js`);
console.log('Next: git add . && git commit -m "Add benchmark result: ' + slug + '" && git push');
