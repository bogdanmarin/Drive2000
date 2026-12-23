/**
 * OpenCode Go allowance + per-run budget guard for the Route 2000 benchmark.
 *
 * OpenCode Go paid models share one allowance. Public limits:
 *   - 5-hour rolling window: 20% of the monthly allowance
 *   - weekly: 50% of the monthly allowance, resets Monday 00:00 UTC
 *   - monthly: 100% of the allowance, resets with the billing cycle
 * Source: https://opencode.ai/docs/console/go/
 *
 * The benchmark also caps each agent run at a fixed USD budget (default $5).
 * This module reads the local OpenCode session database for metered run cost and
 * the OpenCode Go usage endpoint for allowance percentages. Secrets are never
 * printed or written by these helpers.
 */
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const GO_USAGE_URL = 'https://opencode.ai/inference/go/v1/usage';

export function defaultConfig() {
  return {
    budgetUsdPerRun: 5,
    wallClockSeconds: 2400,
    maxAttempts: 2,
    opencodeGo: {
      startGuard: { rollingPercent: 70, weeklyPercent: 40 },
      stopGuard: { rollingPercent: 85, weeklyPercent: 48 },
      modelMonthlyUsageUsd: {
        'deepseek-v4.1-flash': 100,
        'claude-haiku-5-5': 15,
        'glm-5.4': 15,
        'mimo-v2.6-pro': 15,
        'muse-ember-1.1-free': 30,
        'subq-savant-1.4-free': 0,
      },
    },
  };
}

export function normalizeModelId(modelId) {
  return String(modelId || '').replace(/^opencode(?:-go)?\//, '');
}

export function isFreeRoute(modelId, config = defaultConfig()) {
  const id = normalizeModelId(modelId);
  if (/-free$/i.test(id) || id === 'big-pickle') return true;
  if (config?.freeTier?.onlyFreeModels) {
    const routes = config.freeTier.routes || [];
    const raw = String(modelId || '');
    if (routes.includes(raw) || routes.includes(id)) return true;
  }
  const map = config?.opencodeGo?.modelMonthlyUsageUsd || {};
  return map[id] === 0;
}

export function utcDayKey(date = new Date()) {
  return new Date(date).toISOString().slice(0, 10);
}

export function nextUtcMidnightIso(date = new Date()) {
  const next = new Date(date);
  next.setUTCHours(24, 0, 0, 0);
  return next.toISOString();
}

/**
 * Detect the OpenCode Console free-tier limit in agent/judge logs. Free routes
 * have unpublished daily request caps; when one is reached we pause instead of
 * retrying or falling back to a paid model.
 */
export function isFreeLimitText(text) {
  const s = String(text || '').slice(-300000);
  return /FreeUsageLimitError|free usage limit|free[- ]tier.{0,80}(?:limit|rate[- ]?limit)|daily (?:request )?limit|rate[- ]?limit exceeded|429 Too Many Requests|"status(?:Code)?"\s*:\s*429\b|HTTP\/[\d.]+\s+429\b|status code 429\b/i.test(s);
}

export function modelAllowanceUsd(modelId, config = defaultConfig()) {
  const map = config?.opencodeGo?.modelMonthlyUsageUsd || {};
  const value = map[normalizeModelId(modelId)];
  return Number.isFinite(Number(value)) ? Number(value) : null;
}

export function authPath() {
  return process.env.OPENCODE_AUTH_FILE || join(homedir(), '.local', 'share', 'opencode', 'auth.json');
}

export function opencodeDbPath() {
  return process.env.OPENCODE_DB || join(homedir(), '.local', 'share', 'opencode', 'opencode.db');
}

export function readGoKey() {
  if (process.env.OPENCODE_GO_API_KEY) return process.env.OPENCODE_GO_API_KEY;
  try {
    const auth = JSON.parse(readFileSync(authPath(), 'utf8'));
    const entry = auth['opencode-go'];
    if (entry && typeof entry === 'object' && entry.key) return String(entry.key);
    if (typeof entry === 'string') return entry;
  } catch { /* fall through */ }
  return null;
}

export async function fetchGoUsage({ fetchImpl = fetch, timeoutMs = 20000 } = {}) {
  const key = readGoKey();
  if (!key) throw new Error('No OpenCode Go key found. Run `opencode auth login` or set OPENCODE_GO_API_KEY.');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(GO_USAGE_URL, {
      headers: {
        Authorization: `Bearer ${key}`,
        Accept: 'application/json',
        'User-Agent': 'route2000-benchmark/1.0',
      },
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`OpenCode Go usage endpoint returned HTTP ${res.status}`);
    const body = await res.json();
    if (!body || !body.usage) throw new Error('OpenCode Go usage response has no usage object');
    return body.usage;
  } finally {
    clearTimeout(timer);
  }
}

export function safeUsageSummary(usage) {
  if (!usage) return null;
  const one = (m) => m ? { status: m.status || 'unknown', percent: Number(m.percent) || 0, resetsAt: m.resetsAt || null } : null;
  return { rolling: one(usage.rolling), weekly: one(usage.weekly), monthly: one(usage.monthly) };
}

export function getRunCost(runDir, { sinceMs = 0, dbPath = opencodeDbPath() } = {}) {
  const dir = resolve(String(runDir || ''));
  const empty = { costUsd: 0, tokensInput: 0, tokensOutput: 0, tokensReasoning: 0, sessions: 0 };
  if (!dir || !existsSync(dbPath)) return empty;
  let db = null;
  try {
    db = new DatabaseSync(dbPath, { readOnly: true });
    const row = db.prepare(`
      SELECT COALESCE(SUM(cost), 0) AS costUsd,
             COALESCE(SUM(tokens_input), 0) AS tokensInput,
             COALESCE(SUM(tokens_output), 0) AS tokensOutput,
             COALESCE(SUM(tokens_reasoning), 0) AS tokensReasoning,
             COUNT(*) AS sessions
      FROM session
      WHERE directory = ? AND time_created >= ?
    `).get(dir, Number(sinceMs) || 0);
    return {
      costUsd: Math.round((Number(row?.costUsd) || 0) * 1e6) / 1e6,
      tokensInput: Number(row?.tokensInput) || 0,
      tokensOutput: Number(row?.tokensOutput) || 0,
      tokensReasoning: Number(row?.tokensReasoning) || 0,
      sessions: Number(row?.sessions) || 0,
    };
  } catch (err) {
    return { ...empty, error: String(err.message || err) };
  } finally {
    try { db?.close(); } catch { /* ignore */ }
  }
}

export function checkStartGuard({ modelId, config = defaultConfig(), usage, costUsd = 0 } = {}) {
  const budget = Number(config?.budgetUsdPerRun ?? 5);
  const spent = Number(costUsd) || 0;
  const remaining = Math.max(0, Math.round((budget - spent) * 1e6) / 1e6);
  const free = isFreeRoute(modelId, config);
  if (spent >= budget) {
    return { ok: false, free, budgetUsd: budget, spentUsd: spent, remainingUsd: remaining, reason: `Run budget exhausted ($${spent.toFixed(2)} / $${budget.toFixed(2)})` };
  }
  if (free) {
    return { ok: true, free, budgetUsd: budget, spentUsd: spent, remainingUsd: remaining, guard: 'free route — OpenCode Go paid allowance is not charged' };
  }
  if (!usage) return { ok: false, free, budgetUsd: budget, spentUsd: spent, remainingUsd: remaining, guard: 'unavailable', reason: 'OpenCode Go usage could not be read; refusing to start a paid run without verified headroom' };
  const start = config?.opencodeGo?.startGuard || { rollingPercent: 70, weeklyPercent: 40 };
  const reasons = [];
  for (const [key, limit] of [['rolling', start.rollingPercent], ['weekly', start.weeklyPercent]]) {
    const m = usage[key];
    if (!m) { reasons.push(`missing ${key} meter`); continue; }
    if (m.status === 'rate-limited') reasons.push(`${key} allowance is rate-limited`);
    else if (Number(m.percent) >= Number(limit)) reasons.push(`${key} usage ${m.percent}% ≥ start guard ${limit}%`);
  }
  return {
    ok: reasons.length === 0,
    free,
    budgetUsd: budget,
    spentUsd: spent,
    remainingUsd: remaining,
    guard: reasons.length ? 'allowance' : 'ok',
    reason: reasons.length ? `OpenCode Go guard: ${reasons.join('; ')}` : undefined,
    usage: safeUsageSummary(usage),
  };
}

export function checkStopGuard({ modelId, config = defaultConfig(), usage, costUsd = 0 } = {}) {
  const budget = Number(config?.budgetUsdPerRun ?? 5);
  const spent = Number(costUsd) || 0;
  if (spent >= budget) return { stop: true, reason: `budget cap reached ($${spent.toFixed(2)} / $${budget.toFixed(2)})`, code: 'budget' };
  if (isFreeRoute(modelId, config)) return { stop: false, free: true };
  if (usage) {
    const stop = config?.opencodeGo?.stopGuard || { rollingPercent: 85, weeklyPercent: 48 };
    if (usage.rolling?.status === 'rate-limited') return { stop: true, reason: 'OpenCode Go 5-hour allowance rate-limited', code: 'rolling-limit' };
    if (usage.weekly?.status === 'rate-limited') return { stop: true, reason: 'OpenCode Go weekly allowance rate-limited', code: 'weekly-limit' };
    if (Number(usage.rolling?.percent) >= Number(stop.rollingPercent)) return { stop: true, reason: `OpenCode Go rolling usage ${usage.rolling.percent}% reached stop guard ${stop.rollingPercent}%`, code: 'rolling-limit' };
    if (Number(usage.weekly?.percent) >= Number(stop.weeklyPercent)) return { stop: true, reason: `OpenCode Go weekly usage ${usage.weekly.percent}% reached stop guard ${stop.weeklyPercent}%`, code: 'weekly-limit' };
  }
  return { stop: false };
}

export function describeConstraints(config = defaultConfig()) {
  const c = config || defaultConfig();
  const go = c.opencodeGo || {};
  return {
    budgetUsdPerRun: c.budgetUsdPerRun,
    wallClockSeconds: c.wallClockSeconds,
    maxAttempts: c.maxAttempts,
    machine: c.machine,
    workspace: c.workspace,
    go: {
      rollingWindowHours: 5,
      rollingLimit: '20% of monthly allowance',
      weeklyLimit: '50% of monthly allowance; resets Monday 00:00 UTC',
      monthlyLimit: '100% of monthly allowance; resets with billing cycle',
      paidModelsShareAllowance: true,
      startGuard: go.startGuard,
      stopGuard: go.stopGuard,
      freeRoutesExempt: true,
      docs: 'https://opencode.ai/docs/console/go/',
      usageEndpoint: GO_USAGE_URL,
    },
    evaluation: c.evaluation || { judgeBudgetExcluded: true },
  };
}
