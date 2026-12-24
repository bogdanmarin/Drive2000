/**
 * Per-run safety cap, route detection and rate-limit helpers for the Route 2000
 * benchmark.
 *
 * Free and paid OpenCode routes are both eligible. Free-route daily request
 * limits are enforced by OpenCode Console (unpublished; SubQ has its own limit),
 * so the runner stops on HTTP 429 / FreeUsageLimitError and pauses remaining
 * free routes for the UTC day. Paid routes are metered from the local OpenCode
 * session database and stopped at the $5.00 per-run safety cap. Secrets are
 * never printed or written by these helpers.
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
    interruptionRetries: 2,
  };
}

export function normalizeModelId(modelId) {
  return String(modelId || '').replace(/^opencode(?:-go)?\//, '');
}

export function isFreeRoute(modelId, config = defaultConfig()) {
  const id = normalizeModelId(modelId);
  if (/-free$/i.test(id) || id === 'big-pickle') return true;
  const routes = config?.freeTier?.routes || [];
  const raw = String(modelId || '');
  return routes.includes(raw) || routes.includes(id);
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

/**
 * Detect a fatal provider/upstream interruption in an agent session log. These
 * are infrastructure failures, not model outputs, and must not be scored as a
 * finished benchmark attempt.
 */
export function providerInterruptionReason(text) {
  const s = String(text || '').replace(/\x1b\[[0-9;]*m/g, '').slice(-300000);
  if (/response was blocked by the provider|blocked by the provider'?s content filter|provider'?s content filter/i.test(s)) return 'provider content filter';
  const checks = [
    [/overloaded_error/i, 'provider overloaded (overloaded_error)'],
    [/APIError|api_error/i, 'provider API error'],
    [/internal_error/i, 'provider internal error'],
    [/service[_ ]unavailable/i, 'provider service unavailable'],
    [/bad gateway|gateway timeout/i, 'provider gateway error'],
    [/upstream (?:error|timeout)|provider error/i, 'upstream provider error'],
    [/ECONNRESET|ETIMEDOUT|socket hang up/i, 'provider connection failure'],
  ];
  for (const [pattern, reason] of checks) if (pattern.test(s)) return reason;
  return null;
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
  return { ok: true, free, budgetUsd: budget, spentUsd: spent, remainingUsd: remaining, guard: free ? 'free-route' : 'paid-budget' };
}

export function checkStopGuard({ modelId, config = defaultConfig(), costUsd = 0 } = {}) {
  const budget = Number(config?.budgetUsdPerRun ?? 5);
  const spent = Number(costUsd) || 0;
  if (spent >= budget) return { stop: true, reason: `budget cap reached ($${spent.toFixed(2)} / $${budget.toFixed(2)})`, code: 'budget' };
  return { stop: false, free: isFreeRoute(modelId, config) };
}
