#!/usr/bin/env node
/**
 * Publish Route 2000 benchmark data and playable builds.
 *
 * Sources of truth:
 *   benchmark/models.json          model profiles and proposed runs
 *   results/<slug>/evaluation/     automated evaluator report + screenshots
 *   results/<slug>/metadata.json   run metadata written by the runner
 *
 * Outputs:
 *   data/agents.json / agents.js   Drive2000 landing leaderboard
 *   README.md marker sections      leaderboard + model specs
 *   <threadrun>/site/benchmark/    playable builds, screenshots, data.js
 *
 * Usage:
 *   node benchmark/publish.mjs
 *   node benchmark/publish.mjs --threadrun /work/threadrun
 *   node benchmark/publish.mjs --no-threadrun
 */
import { existsSync, readdirSync, readFileSync, writeFileSync, mkdirSync, copyFileSync, statSync, rmSync } from 'node:fs';
import { dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const config = JSON.parse(readFileSync(join(root, 'benchmark', 'models.json'), 'utf8'));
const budgetUsd = Number(config.constraints?.budgetUsdPerRun ?? 5);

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
const threadrunDir = args['no-threadrun']
  ? null
  : resolve(String(args.threadrun || process.env.THREADRUN_DIR || '/work/threadrun'));

function readJson(file, fallback = null) {
  try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return fallback; }
}

function isFile(file) {
  try { return statSync(file).isFile(); } catch { return false; }
}

function bandFor(score) {
  if (score >= 90) return 'Exceptional';
  if (score >= 75) return 'Strong';
  if (score >= 60) return 'Solid';
  if (score >= 40) return 'Partial';
  return 'Incomplete / broken';
}

const mdCell = (value) => String(value == null ? '' : value).replace(/\|/g, '\\|').replace(/\s+/g, ' ').trim();

function buildRun(run) {
  const dir = join(root, 'results', run.slug);
  const htmlPath = join(dir, 'index.html');
  const hasGame = isFile(htmlPath);
  const evaluation = readJson(join(dir, 'evaluation', 'evaluation.json'), null);
  const metadata = readJson(join(dir, 'metadata.json'), null) || {};
  const profile = config.profiles[run.profile] || {};
  const artifacts = evaluation?.artifacts || {};
  let thumbRel = null;
  for (const candidate of [artifacts.gameplay, metadata.screenshot]) {
    if (candidate && isFile(join(dir, candidate))) { thumbRel = candidate; break; }
  }
  if (!thumbRel) {
    for (const candidate of ['screenshot.jpg', 'screenshot.png', 'screenshot.webp', 'evaluation/gameplay.png']) {
      if (isFile(join(dir, candidate))) { thumbRel = candidate; break; }
    }
  }
  let status = 'pending';
  if (hasGame && evaluation) status = 'completed';
  else if (hasGame) status = 'wip';
  else if (metadata.status === 'failed') status = 'failed';

  const score = evaluation ? evaluation.score : null;
  const breakdown = {};
  if (evaluation?.dimensions) {
    for (const [key, value] of Object.entries(evaluation.dimensions)) breakdown[key] = value.score;
  }
  return {
    slug: run.slug,
    agent: run.agent,
    run: run.run,
    profile: run.profile,
    creator: profile.creator || '',
    modelId: run.modelId,
    harness: config.harness?.name || 'opencode',
    date: run.date || metadata.date || '',
    status,
    proposed: !!run.proposed,
    baseline: !!run.existing || !run.proposed,
    freeRoute: !!run.freeRoute || /-free$/i.test(String(run.modelId || '')) || /(^|\/)big-pickle$/i.test(String(run.modelId || '')),
    result: metadata.result || run.result || 'Route 2000 — Normandie',
    summary: metadata.summary || run.summary || '',
    game: hasGame ? `results/${run.slug}/index.html` : null,
    source: hasGame || isFile(join(dir, 'metadata.json')) ? `results/${run.slug}/` : null,
    thumbnail: thumbRel ? `results/${run.slug}/${thumbRel}` : null,
    score,
    budgetUsd,
    costUsd: metadata?.runInfo?.costUsd ?? metadata?.budget?.spentUsd ?? run.observedCostUsd ?? null,
    scoreBand: evaluation?.band || (score == null ? null : bandFor(score)),
    scoreBreakdown: evaluation ? breakdown : null,
    evaluationMethod: evaluation?.method || null,
    evaluatedAt: evaluation?.evaluatedAt || null,
    evaluation: evaluation ? `results/${run.slug}/evaluation/evaluation.json` : null,
    visualAudit: evaluation?.visualAudit ? {
      ok: !!evaluation.visualAudit.ok,
      model: evaluation.visualAudit.model || null,
      promptVersion: evaluation.visualAudit.promptVersion || null,
      report: evaluation.artifacts?.visualJudge ? `results/${run.slug}/${evaluation.artifacts.visualJudge}` : null,
      verdict: evaluation.visualAudit.verdict || null,
      error: evaluation.visualAudit.error || null,
    } : null,
    notes: [...(evaluation?.notes || []), ...(metadata?.error ? [metadata.error] : [])],
    caps: evaluation?.caps || [],
    knownGaps: metadata.knownGaps || [],
  };
}

function sortRuns(runs) {
  const statusOrder = { completed: 0, wip: 1, pending: 2, failed: 3 };
  return runs.slice().sort((a, b) => {
    const so = (statusOrder[a.status] ?? 9) - (statusOrder[b.status] ?? 9);
    if (so !== 0) return so;
    const sa = a.score == null ? -1 : a.score;
    const sb = b.score == null ? -1 : b.score;
    if (sb !== sa) return sb - sa;
    return String(a.agent).localeCompare(String(b.agent)) || String(a.slug).localeCompare(String(b.slug));
  });
}

function buildProfiles(runs) {
  const order = Object.keys(config.profiles);
  return order.map((key) => {
    const profile = config.profiles[key];
    const modelRuns = runs.filter((run) => run.profile === key);
    const scored = modelRuns.filter((run) => typeof run.score === 'number');
    const best = scored.slice().sort((a, b) => b.score - a.score)[0] || null;
    return {
      key,
      ...profile,
      runSlugs: modelRuns.map((run) => run.slug),
      completedRuns: modelRuns.filter((run) => run.status === 'completed').length,
      bestScore: best ? best.score : null,
      bestRunSlug: best ? best.slug : null,
    };
  });
}

const rawRuns = config.runs.map(buildRun);
const sorted = sortRuns(rawRuns);
const runs = sorted.map((run, i) => ({ ...run, rank: i + 1 }));
const profiles = buildProfiles(runs);
const completed = runs.filter((run) => run.status === 'completed');
const proposed = runs.filter((run) => run.proposed);
const data = {
  schema: 2,
  updated: new Date().toISOString().slice(0, 10),
  prompt: config.prompt,
  promptVersion: config.promptVersion || 'v2',
  rubric: 'benchmark/rubric.md',
  rubricVersion: config.rubricVersion || 'v2',
  harness: config.harness,
  evaluation: config.evaluation,
  constraints: config.constraints || null,
  counts: {
    runs: runs.length,
    completed: completed.length,
    playable: runs.filter((run) => run.game).length,
    scored: runs.filter((run) => typeof run.score === 'number').length,
    proposed: proposed.length,
    proposedComplete: proposed.filter((run) => run.status === 'completed').length,
    models: profiles.length,
  },
  profiles,
  runs,
};

// Drive2000 data files
mkdirSync(join(root, 'data'), { recursive: true });
writeFileSync(join(root, 'data', 'agents.json'), JSON.stringify(data, null, 2) + '\n');
writeFileSync(join(root, 'data', 'agents.js'), 'window.BENCHMARK_DATA = ' + JSON.stringify(data, null, 2) + ';\n');

// README marker sections
const readmePath = join(root, 'README.md');
if (existsSync(readmePath)) {
  let readme = readFileSync(readmePath, 'utf8');
  const tableRows = runs.map((run) => {
    const play = run.game ? `[Play](${run.game})` : '—';
    const score = run.score == null ? '—' : `${run.score}/100`;
    const spend = typeof run.costUsd === 'number' ? (run.costUsd === 0 ? 'free' : `$${run.costUsd.toFixed(2)}`) + ` / $${run.budgetUsd ?? budgetUsd}` : '—';
    const rank = run.status === 'completed' ? String(run.rank).padStart(2, '0') : '—';
    return `| ${rank} | ${mdCell(run.agent)} | ${mdCell(run.creator)} | ${run.harness} | ${mdCell(run.run)} · ${run.date} | ${mdCell(run.result)} | ${spend} | ${score} | ${play} · [source](${run.source || '#'}) |`;
  }).join('\n');
  const leaderboardMd = `| # | Model | Creator | Harness | Run | Result | API spend | Score | Play / source |\n| -: | --- | --- | --- | --- | --- | ---: | ---: | --- |\n${tableRows}\n\nAutomated evaluator: \`${data.evaluation.method}\`. Scores are out of 100 and reflect the public [rubric](benchmark/rubric.md); every result is scored from its delivered folder without manual review.`;
  if (/<!-- LEADERBOARD:START -->[\s\S]*?<!-- LEADERBOARD:END -->/.test(readme)) {
    readme = readme.replace(/<!-- LEADERBOARD:START -->[\s\S]*?<!-- LEADERBOARD:END -->/, `<!-- LEADERBOARD:START -->\n${leaderboardMd}\n<!-- LEADERBOARD:END -->`);
  }
  const profileRows = profiles.map((p) => `| **${mdCell(p.name)}** | ${mdCell(p.creator)} | ${mdCell(p.parameters)} | ${mdCell(p.context)} | ${mdCell(p.released)} | ${mdCell(p.license)} |`).join('\n');
  const modelsMd = `| Model | Creator | Parameters | Context | Released | License |\n| --- | --- | --- | --- | --- | --- |\n${profileRows}\n\nAll runs use the **${data.harness?.name || 'opencode'}** harness with the same prompt and a fresh workspace. Model specifications are compiled from vendor documentation and model cards; see \`benchmark/models.json\` for sources and pricing.`;
  if (/<!-- MODELS:START -->[\s\S]*?<!-- MODELS:END -->/.test(readme)) {
    readme = readme.replace(/<!-- MODELS:START -->[\s\S]*?<!-- MODELS:END -->/, `<!-- MODELS:START -->\n${modelsMd}\n<!-- MODELS:END -->`);
  }
  writeFileSync(readmePath, readme);
}

// Optional Threadrun site sync
let threadrunSummary = 'skipped';
if (threadrunDir && existsSync(join(threadrunDir, 'site'))) {
  const siteRoot = join(threadrunDir, 'site');
  const benchRoot = join(siteRoot, 'benchmark');
  const gamesDir = join(benchRoot, 'results');
  const shotsDir = join(benchRoot, 'shots');
  mkdirSync(gamesDir, { recursive: true });
  mkdirSync(shotsDir, { recursive: true });
  for (const doc of ['benchmark/prompt.md', 'benchmark/rubric.md', 'benchmark/models.json']) {
    const srcDoc = join(root, doc);
    if (existsSync(srcDoc)) copyFileSync(srcDoc, join(benchRoot, doc.split('/').pop()));
  }

  const tRuns = [];
  for (const run of runs) {
    let gameUrl = null;
    let thumbUrl = null;
    if (run.game) {
      const srcGame = join(root, run.game);
      const destGame = join(gamesDir, `${run.slug}.html`);
      copyFileSync(srcGame, destGame);
      gameUrl = `benchmark/results/${run.slug}.html`;
      if (run.baseline) {
        try { copyFileSync(srcGame, join(benchRoot, 'route2000.html')); } catch { /* legacy URL best effort */ }
      }
    }
    if (run.thumbnail) {
      const srcThumb = join(root, run.thumbnail);
      const ext = extname(srcThumb).toLowerCase() || '.png';
      copyFileSync(srcThumb, join(shotsDir, `${run.slug}${ext}`));
      thumbUrl = `benchmark/shots/${run.slug}${ext}`;
    }
    tRuns.push({
      ...run,
      gameUrl,
      thumbUrl,
      sourceUrl: run.source ? `https://github.com/bogdanmarin/Drive2000/tree/main/${run.source.replace(/\/$/, '')}` : null,
    });
  }
  const validSlugs = new Set(runs.map((run) => run.slug));
  const validShots = new Set();
  for (const entry of readdirSync(gamesDir)) {
    if (!entry.endsWith('.html')) continue;
    const slug = entry.slice(0, -5);
    if (!validSlugs.has(slug)) rmSync(join(gamesDir, entry), { force: true });
  }
  for (const entry of readdirSync(shotsDir)) {
    const slug = entry.replace(/\.(png|jpe?g|webp)$/i, '');
    if (/\.(png|jpe?g|webp)$/i.test(entry) && !validSlugs.has(slug)) rmSync(join(shotsDir, entry), { force: true });
  }
  for (const slug of validSlugs) {
    const thumb = runs.find((run) => run.slug === slug)?.thumbnail;
    if (thumb) validShots.add(slug);
  }
  // Remove legacy baseline copies when no current baseline exists.
  if (!runs.some((run) => run.baseline)) {
    for (const legacy of ['route2000.html']) rmSync(join(benchRoot, legacy), { force: true });
  }
  const tData = {
    ...data,
    runs: tRuns,
    profiles: profiles.map((p) => ({ ...p, bestUrl: p.bestRunSlug ? `benchmark/results/${p.bestRunSlug}.html` : null })),
  };
  writeFileSync(join(benchRoot, 'data.js'), 'window.LLM_BENCHMARK_DATA = ' + JSON.stringify(tData, null, 2) + ';\n');
  threadrunSummary = `${relative(process.cwd(), threadrunDir) || threadrunDir}/site/benchmark (${tRuns.filter((r) => r.gameUrl).length} playable)`;
}

console.log(`Published ${runs.length} runs (${completed.length} completed, ${data.counts.proposedComplete}/${data.counts.proposed} proposed complete) — ${data.counts.scored} scored.`);
for (const run of runs) {
  console.log(`  ${run.status === 'completed' ? String(run.rank).padStart(2, '0') : '--'} ${run.agent.padEnd(24)} ${run.harness.padEnd(8)} ${run.score == null ? '  —' : String(run.score).padStart(3)}/100  ${run.slug}`);
}
console.log(`Wrote data/agents.json, data/agents.js and README markers.${threadrunDir ? ` Synced ${threadrunSummary}.` : ''}`);
