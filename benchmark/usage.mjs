#!/usr/bin/env node
/** Print the shared OpenCode Go usage meters and benchmark guard status. Never prints keys. */
import { fetchGoUsage, safeUsageSummary, defaultConfig, getRunCost, checkStartGuard, isFreeRoute } from './budget.mjs';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const config = JSON.parse(readFileSync(join(root, 'benchmark', 'models.json'), 'utf8'));
const constraints = config.constraints || defaultConfig();
const usage = await fetchGoUsage();
console.log('OpenCode Go usage:', JSON.stringify(safeUsageSummary(usage), null, 2));
const guard = constraints.opencodeGo || {};
console.log(`Guard: start below rolling ${guard.startGuard?.rollingPercent}% / weekly ${guard.startGuard?.weeklyPercent}%; stop at rolling ${guard.stopGuard?.rollingPercent}% / weekly ${guard.stopGuard?.weeklyPercent}%; agent budget $${constraints.budgetUsdPerRun ?? 5}/run.`);
const work = process.env.BENCH_WORK_DIR || '/work/bench';
for (const run of config.runs) {
  if (run.existing) continue;
  if (run.slug === 'deepseek-v4.1-flash-v1') continue;
  const spent = existsSync(join(work, 'runs', run.slug)) ? getRunCost(join(work, 'runs', run.slug)).costUsd : (run.observedCostUsd ?? null);
  const check = isFreeRoute(run.modelId, constraints)
    ? { ok: true, reason: 'free route' }
    : checkStartGuard({ modelId: run.modelId, config: constraints, usage, costUsd: spent ?? 0 });
  console.log(`- ${run.slug}: spent ${spent == null ? 'unknown' : '$' + spent.toFixed(4)} / $${constraints.budgetUsdPerRun ?? 5}; paid start ${check.ok ? 'allowed' : 'BLOCKED'}${check.reason ? ' — ' + check.reason : ''}`);
}
