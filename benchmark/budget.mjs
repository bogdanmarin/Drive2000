/**
 * Per-run safety cap, free-route detection and free-tier limit helpers for the
 * Route 2000 benchmark.
 *
 * Active runs are free OpenCode routes only; paid models and paid fallback are
 * removed. Each run still has a $5.00 safety cap metered from the local
 * OpenCode session database. Free-tier daily request limits are enforced by
 * OpenCode Console (unpublished; SubQ has its own limit), so the runner stops
 * on HTTP 429 / FreeUsageLimitError and pauses remaining models for the UTC day.
 * Secrets are never printed or written by these helpers.
 */
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export function defaultConfig() {
  return {
    budgetUsdPerRun: 5,
    wallClockSeconds: 2400,
    maxAttempts: 1,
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
  return false;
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

export function opencodeDbPath() {
  return process.env.OPENCODE_DB || join(homedir(), '.local', 'share', 'opencode', 'opencode.db');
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

export function checkStartGuard({ modelId, config = defaultConfig(), costUsd = 0 } = {}) {
  const budget = Number(config?.budgetUsdPerRun ?? 5);
  const spent = Number(costUsd) || 0;
  const remaining = Math.max(0, Math.round((budget - spent) * 1e6) / 1e6);
  const free = isFreeRoute(modelId, config);
  if (spent >= budget) {
    return { ok: false, free, budgetUsd: budget, spentUsd: spent, remainingUsd: remaining, guard: 'budget', reason: `Run budget exhausted ($${spent.toFixed(2)} / $${budget.toFixed(2)})` };
  }
  if (!free) {
    return { ok: false, free, budgetUsd: budget, spentUsd: spent, remainingUsd: remaining, guard: 'paid-disabled', reason: 'Paid models are removed; only genuine free OpenCode routes may start' };
  }
  return { ok: true, free, budgetUsd: budget, spentUsd: spent, remainingUsd: remaining, guard: 'free-route' };
}

export function checkStopGuard({ modelId, config = defaultConfig(), costUsd = 0 } = {}) {
  const budget = Number(config?.budgetUsdPerRun ?? 5);
  const spent = Number(costUsd) || 0;
  if (spent >= budget) return { stop: true, reason: `budget cap reached ($${spent.toFixed(2)} / $${budget.toFixed(2)})`, code: 'budget' };
  if (!isFreeRoute(modelId, config)) return { stop: true, reason: 'paid model routes are removed', code: 'paid-disabled' };
  return { stop: false, free: true };
}
