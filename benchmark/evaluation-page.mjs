/**
 * Render a self-contained, human-readable evaluation report from a result's
 * evaluation.json. Used by publish.mjs for the Drive2000 results folders and
 * the mirrored Threadrun site pages.
 */
import { existsSync } from 'node:fs';
import { basename, join } from 'node:path';

export const EVIDENCE_ARTIFACTS = [
  ['menu', 'Menu / garage'],
  ['raceStart', 'Race start'],
  ['gameplay', 'Gameplay under throttle'],
  ['motion', 'Throttle motion frame'],
  ['driveLater', 'Later driving frame'],
  ['carA', 'Car close-up A'],
  ['carB', 'Car close-up B'],
  ['steerRight', 'Steering response'],
  ['mobile', 'Mobile 390 × 844'],
];

const esc = (value) => String(value == null ? '' : value)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

const fmt = (value) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  return Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, '');
};

const safePct = (score, max) => {
  const s = Number(score);
  const m = Number(max);
  if (!Number.isFinite(s) || !Number.isFinite(m) || m <= 0) return 0;
  return Math.max(0, Math.min(100, (s / m) * 100));
};

const kv = (value) => {
  if (value === true) return 'Yes';
  if (value === false) return 'No';
  if (value == null || value === '') return '—';
  return String(value);
};

export function collectEvidence(evaluation, resultDir, hrefBase) {
  const artifacts = evaluation?.artifacts || {};
  const out = [];
  for (const [key, label] of EVIDENCE_ARTIFACTS) {
    const rel = artifacts[key];
    if (!rel) continue;
    const file = join(resultDir, rel);
    if (!existsSync(file)) continue;
    out.push({ key, label, file, href: String(hrefBase || '') + basename(rel) });
  }
  return out;
}

const FLAG_LABELS = [
  ['gameplay_recognizable_3d_racer', 'Recognizable 3D racer'],
  ['gameplay_functional', 'Gameplay functional'],
  ['camera_and_scene_sensible', 'Camera and scene sensible'],
  ['menu_race_consistent', 'Menu and race consistent'],
  ['car_on_road_at_throttle', 'Car on road at throttle'],
  ['throttle_motion_detected', 'Throttle motion visible'],
  ['vehicle_geometry_correct', 'Vehicle geometry correct'],
  ['car_body_complete', 'Car body complete'],
  ['shaders_materials_complete', 'Shaders and materials complete'],
  ['all_visible_objects_complete', 'Visible objects complete'],
  ['wheel_rotation_axis_correct', 'Wheel rotation axis correct'],
  ['wheels_roll_direction_correct', 'Wheels roll in travel direction'],
  ['wheels_steer_plausible', 'Wheels steer plausibly'],
  ['steering_response_correct', 'Steering response correct'],
];

function renderCaps(evaluation) {
  const caps = Array.isArray(evaluation.caps) ? evaluation.caps : [];
  const penalties = Array.isArray(evaluation.penalties) ? evaluation.penalties : [];
  const capHtml = caps.length
    ? caps.map((cap) => `<div class="finding cap">
        <span class="badge cap-badge">max ${esc(cap.cap)}</span>
        <p class="finding-reason">${esc(cap.reason)}</p>
      </div>`).join('')
    : '<p class="empty">No automatic cap applied.</p>';
  const penaltyHtml = penalties.length
    ? penalties.map((penalty) => `<div class="finding penalty">
        <span class="badge penalty-badge">−${esc(penalty.points)} pts</span>
        <p class="finding-reason">${esc(penalty.reason)}</p>
      </div>`).join('')
    : '<p class="empty">No point penalties.</p>';
  return `
    <div class="finding-group">
      <h3>Caps applied <span>${caps.length}</span></h3>
      ${capHtml}
    </div>
    <div class="finding-group">
      <h3>Point penalties <span>${penalties.length}</span></h3>
      ${penaltyHtml}
    </div>`;
}

function renderSignals(evaluation) {
  const s = evaluation.signals || {};
  const x = evaluation.extra || {};
  const rows = [
    ['Race started', s.raceStarted],
    ['Race wait', s.raceWaitMs == null ? null : `${s.raceWaitMs} ms`],
    ['Startup errors', s.startupErrors],
    ['Page errors', s.pageErrors],
    ['Console errors', s.consoleErrors],
    ['Network requests', s.networkRequests],
    ['External resources', s.externalResources],
    ['Touch controls', s.touchControls],
    ['Car cards', s.carCards],
    ['Build size', s.htmlSize == null ? null : `${Math.round(Number(s.htmlSize) / 1024)} KB`],
    ['Load time', s.loadMs == null ? null : `${s.loadMs} ms`],
    ['WebGL', s.hasWebGL],
    ['Visual judge', s.visualJudgeOk],
    ['Start control', x.startMethod],
  ].filter(([, value]) => value !== undefined && value !== null && value !== '');
  return `<dl class="signal-grid">${rows.map(([label, value]) => {
    const text = kv(value);
    const cls = value === false ? ' signal-bad' : value === true ? ' signal-good' : '';
    return `<div><dt>${esc(label)}</dt><dd class="${cls.trim()}">${esc(text)}</dd></div>`;
  }).join('')}</dl>`;
}

function renderVisualAudit(evaluation) {
  const audit = evaluation.visualAudit;
  if (!audit) return '<p class="empty">No visual audit data recorded.</p>';
  const verdict = audit.verdict;
  const head = `<div class="audit-meta">
    <span class="badge ${audit.ok ? 'pass-badge' : 'fail-badge'}">${audit.ok ? 'Audit recorded' : 'Audit unavailable'}</span>
    ${audit.model ? `<code>${esc(audit.model)}</code>` : ''}
    ${audit.promptVersion ? `<span class="muted">${esc(audit.promptVersion)}</span>` : ''}
    ${audit.latencyMs ? `<span class="muted">${Math.round(Number(audit.latencyMs) / 1000)}s</span>` : ''}
  </div>
  ${audit.reused ? '<p class="note">Reused the recorded audit for this game file during rescoring.</p>' : ''}`;
  if (!verdict) {
    return `${head}
      <div class="audit-unavailable">
        <b>${esc(audit.error || 'The independent vision judge was unavailable.')}</b>
        <p>This report used the documented source/runtime visual fallback for this run. No visual verdict was invented.</p>
      </div>`;
  }
  const quality = [
    ['Graphics', verdict.graphics_quality, 10],
    ['Vehicle detail', verdict.vehicle_detail, 10],
    ['Scene', verdict.scene_quality, 10],
    ['UI', verdict.ui_quality, 10],
  ].map(([label, value, max]) => `<div class="quality"><span>${esc(label)}</span><b>${esc(fmt(value))}<small>/${max}</small></b></div>`).join('');
  const flags = FLAG_LABELS.filter(([key]) => key in verdict).map(([key, label]) => {
    const value = verdict[key];
    const cls = value === true ? 'flag-pass' : value === false ? 'flag-fail' : 'flag-neutral';
    const symbol = value === true ? 'Pass' : value === false ? 'Fail' : '—';
    return `<div class="flag ${cls}"><span>${esc(label)}</span><b>${symbol}</b></div>`;
  }).join('');
  const issues = Array.isArray(verdict.issues) && verdict.issues.length
    ? `<ul class="issue-list">${verdict.issues.map((issue) => `<li>${esc(issue)}</li>`).join('')}</ul>`
    : '';
  return `${head}
    <div class="quality-grid">${quality}</div>
    <div class="flag-grid">${flags}</div>
    ${verdict.summary ? `<p class="audit-summary">${esc(verdict.summary)}</p>` : ''}
    ${issues}`;
}

function renderChecks(evaluation) {
  const dims = Object.entries(evaluation.dimensions || {});
  if (!dims.length) return '<p class="empty">No dimension details recorded.</p>';
  return dims.map(([key, dim]) => {
    const checks = Array.isArray(dim.checks) ? dim.checks : [];
    const rows = checks.map((check) => {
      const evidence = check.evidence === undefined ? '' : JSON.stringify(check.evidence);
      return `<tr>
        <td>${esc(check.label)}</td>
        <td class="num"><b>${esc(fmt(check.earned))}</b> / ${esc(fmt(check.max))}</td>
        <td class="evidence">${evidence ? `<code>${esc(evidence)}</code>` : '<span class="muted">—</span>'}</td>
      </tr>`;
    }).join('');
    return `<details class="check-dim" id="dim-${esc(key)}">
      <summary><span>${esc(dim.label || key)}</span><b>${esc(fmt(dim.score))} / ${esc(fmt(dim.max))}</b></summary>
      <div class="table-wrap">
        <table class="check-table">
          <thead><tr><th scope="col">Check</th><th scope="col" class="num">Points</th><th scope="col">Recorded evidence</th></tr></thead>
          <tbody>${rows || '<tr><td colspan="3" class="muted">No individual checks recorded.</td></tr>'}</tbody>
        </table>
      </div>
    </details>`;
  }).join('');
}

export function renderEvaluationPage({ run = {}, evaluation = {}, metadata = {}, page = {}, evidence = [] }) {
  const dims = Object.entries(evaluation.dimensions || {});
  const score = Number(evaluation.score);
  const band = evaluation.band || run.scoreBand || '';
  const beforeCaps = evaluation.pointsBeforeCaps == null
    ? dims.reduce((sum, [, dim]) => sum + (Number(dim.score) || 0), 0)
    : evaluation.pointsBeforeCaps;
  const agent = run.agent || metadata.agent || run.modelId || run.slug || 'Run';
  const title = `Evaluation · ${agent} · Route 2000`;
  const description = `Automated Route 2000 evaluation report for ${agent}: ${score}/100 ${band}. Dimension scores, caps, penalties, probe signals, visual audit and evidence.`;
  const notes = Array.isArray(evaluation.notes) ? evaluation.notes : [];
  const metaRows = [
    ['Model ID', run.modelId],
    ['Creator', run.creator],
    ['Harness', run.harness || 'opencode'],
    ['Run', run.run],
    ['Date', run.date],
    ['Evaluated', evaluation.evaluatedAt],
    ['Method', evaluation.method],
    ['API spend', run.freeRoute ? 'free · $0' : (typeof run.costUsd === 'number' ? `$${run.costUsd.toFixed(2)}` : null)],
    ['Rubric', 'benchmark/rubric.md'],
  ].filter(([, value]) => value != null && value !== '');
  const capCount = Array.isArray(evaluation.caps) ? evaluation.caps.length : 0;
  const penaltyCount = Array.isArray(evaluation.penalties) ? evaluation.penalties.length : 0;
  const scoreBreakdown = dims.map(([key, dim]) => {
    const pct = safePct(dim.score, dim.max);
    return `<tr>
      <th scope="row"><a href="#dim-${esc(key)}">${esc(dim.label || key)}</a></th>
      <td class="bar-cell"><div class="bar" aria-hidden="true"><i style="width:${pct.toFixed(1)}%"></i></div></td>
      <td class="num"><b>${esc(fmt(dim.score))}</b><small> / ${esc(fmt(dim.max))}</small></td>
    </tr>`;
  }).join('');
  const notesHtml = notes.length
    ? `<details class="card notes-card" id="notes">
        <summary>Evaluator notes <span>${notes.length} item${notes.length === 1 ? '' : 's'}</span></summary>
        <ul class="notes">${notes.map((note) => `<li>${esc(note)}</li>`).join('')}</ul>
      </details>`
    : '';
  const checksHtml = renderChecks(evaluation);
  const evidenceHtml = evidence.length
    ? `<section class="card gallery" id="evidence">
        <div class="card-head"><div><p class="kicker">Captured evidence</p><h2>Frames from the automated probe</h2></div><span class="muted">${evidence.length} image${evidence.length === 1 ? '' : 's'}</span></div>
        <div class="shot-grid">${evidence.map((item) => `<figure>
          <a href="${esc(item.href)}" target="_blank" rel="noopener"><img src="${esc(item.href)}" alt="${esc(item.label)} — ${esc(agent)}" loading="lazy" decoding="async"></a>
          <figcaption>${esc(item.label)}</figcaption>
        </figure>`).join('')}</div>
      </section>`
    : '';
  const rawJson = JSON.stringify(evaluation, null, 2);
  const backHref = page.backHref || '#leaderboard';
  const playHref = page.playHref || 'index.html';
  const fixedHref = page.fixedHref || null;
  const rubricHref = page.rubricHref || '../../benchmark/rubric.md';
  const rawJsonHref = page.rawJsonHref || 'evaluation/evaluation.json';
  const judgeHref = page.judgeHref || null;
  const repoHref = page.repoHref || 'https://github.com/bogdanmarin/Drive2000';
  const siteLabel = page.siteLabel || 'Route 2000 benchmark';

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta name="theme-color" content="#070b08">
<style>
:root{--bg:#070b08;--panel:#0f1610;--panel-2:#121b13;--line:rgba(236,226,202,.14);--line-2:rgba(232,196,107,.22);--ink:#f3eddf;--soft:#d5cebc;--muted:#9da493;--gold:#e8c46b;--gold-2:#f7e2a3;--signal:#c9f26c;--warn:#ffb86b;--bad:#ff9b73;--serif:"Iowan Old Style","Palatino Linotype",Palatino,"Book Antiqua",Georgia,"Times New Roman",serif;--sans:"Avenir Next","Segoe UI",system-ui,-apple-system,"Helvetica Neue",Arial,sans-serif;--mono:"SFMono-Regular",Consolas,"Liberation Mono",Menlo,ui-monospace,monospace}
*{box-sizing:border-box}html{scroll-behavior:smooth;scroll-padding-top:72px}body{margin:0;background:radial-gradient(1100px 560px at 88% -6%,rgba(201,242,108,.09),transparent 64%),radial-gradient(900px 480px at 2% 26%,rgba(232,196,107,.07),transparent 60%),var(--bg);color:var(--ink);font:15px/1.62 var(--sans);-webkit-font-smoothing:antialiased}::selection{background:rgba(232,196,107,.3);color:#fff}a{color:var(--gold)}a:hover{color:#fff}code{font-family:var(--mono);font-size:.88em;padding:1px 5px;border:1px solid rgba(255,255,255,.1);background:rgba(255,255,255,.055);border-radius:4px;overflow-wrap:anywhere}.wrap{width:min(1140px,calc(100% - 32px));margin:0 auto}.topbar{border-bottom:1px solid var(--line);background:rgba(7,11,8,.88);backdrop-filter:blur(8px)}.topbar-inner{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:13px 0;font:600 11px/1.4 var(--mono);letter-spacing:.08em;text-transform:uppercase}.topbar-inner a{text-decoration:none}.topbar-inner .brand{color:var(--gold)}.topbar-inner .back{color:var(--soft)}.topbar-inner .play{color:var(--signal)}.topbar-inner span a+a{margin-left:16px}.hero{padding:38px 0 24px;border-bottom:1px solid var(--line)}.eyebrow{margin:0 0 14px;display:flex;align-items:center;gap:8px;font:600 10px/1.4 var(--mono);letter-spacing:.13em;text-transform:uppercase;color:var(--gold)}.eyebrow::before{content:"";width:17px;height:2px;background:var(--gold)}.hero-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(240px,320px);gap:30px;align-items:start}.hero h1{margin:0;font:500 clamp(36px,5vw,62px)/1.02 var(--serif);letter-spacing:-.03em;color:#fbf6ea;text-wrap:balance}.lede{margin:14px 0 0;max-width:64ch;color:var(--soft);font-size:16px}.tagrow{display:flex;flex-wrap:wrap;gap:8px;margin-top:18px}.tag{display:inline-flex;align-items:center;gap:7px;padding:6px 10px;border:1px solid var(--line);background:rgba(255,255,255,.035);color:var(--soft);font:500 10px/1.3 var(--mono);letter-spacing:.04em}.tag strong{color:var(--ink);font-weight:600}.scorebox{border:1px solid var(--line-2);background:linear-gradient(155deg,rgba(232,196,107,.12),rgba(255,255,255,.02) 68%);padding:20px 22px 18px}.score-kicker{display:block;font:600 10px/1.4 var(--mono);letter-spacing:.12em;text-transform:uppercase;color:var(--muted)}.scoreline{display:flex;align-items:baseline;gap:6px;margin:8px 0 3px}.scoreline strong{font:500 66px/1 var(--serif);letter-spacing:-.04em;color:var(--gold-2)}.scoreline small{font:500 14px/1 var(--mono);color:var(--muted)}.scorebox em{display:block;font:600 12px/1.3 var(--sans);letter-spacing:.04em;color:var(--signal);font-style:normal}.scorebox p{margin:12px 0 0;color:var(--muted);font-size:11.5px;line-height:1.55}.meta-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:0 22px;margin:0;padding:19px 0 20px;border-bottom:1px solid var(--line)}.meta-grid div{padding:8px 0;border-bottom:1px solid rgba(236,226,202,.07)}.meta-grid dt{font:600 9px/1.4 var(--mono);letter-spacing:.1em;text-transform:uppercase;color:var(--muted)}.meta-grid dd{margin:3px 0 0;color:var(--soft);font-size:12.5px;overflow-wrap:anywhere}.page{padding:24px 0 42px}.card{border:1px solid var(--line);background:linear-gradient(180deg,rgba(255,255,255,.045),rgba(255,255,255,.018));padding:22px 22px 20px;margin:0 0 18px;box-shadow:0 20px 50px -34px rgba(0,0,0,.75)}.card-head{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;flex-wrap:wrap;margin-bottom:15px}.kicker{margin:0 0 7px;font:600 9.5px/1.4 var(--mono);letter-spacing:.12em;text-transform:uppercase;color:var(--gold)}.card h2{margin:0;font:500 clamp(24px,2.7vw,32px)/1.06 var(--serif);letter-spacing:-.02em;color:#fbf6ea}.card h3{margin:0 0 9px;font:600 12px/1.4 var(--sans);color:var(--ink)}.muted{color:var(--muted);font-size:11.5px}.grid-main{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(280px,.85fr);gap:18px;align-items:start}.grid-main .card{margin-bottom:18px}.stack{min-width:0}.score-table{width:100%;border-collapse:collapse;font-size:13px}.score-table th,.score-table td{padding:10px 0;border-bottom:1px solid rgba(236,226,202,.09);vertical-align:middle}.score-table thead th{padding-top:0;font:600 9px/1.4 var(--mono);letter-spacing:.1em;text-transform:uppercase;color:var(--muted);text-align:left}.score-table tbody th{text-align:left;font-weight:500;color:var(--ink);white-space:normal}.score-table tbody th a{text-decoration:none;color:var(--ink);font-weight:500}.score-table tbody th a:hover{color:var(--gold-2)}.score-table tbody tr:last-child th,.score-table tbody tr:last-child td{border-bottom:0}.score-table .num{text-align:right;white-space:nowrap;font-family:var(--mono);color:var(--gold-2);width:84px}.score-table .num small{color:var(--muted);font-size:10px}.score-table .num b{font-size:14px;font-weight:600}.bar-cell{width:44%;padding-left:16px!important;padding-right:16px!important}.bar{height:7px;background:rgba(255,255,255,.08);overflow:hidden;border:1px solid rgba(255,255,255,.06)}.bar i{display:block;height:100%;background:linear-gradient(90deg,var(--gold),var(--signal))}.total-row th,.total-row td{padding-top:13px;border-top:1px solid var(--line-2)!important;font-weight:600}.total-row th{color:var(--ink)}.total-row .num{color:var(--signal);font-size:16px}.finding-group+.finding-group{margin-top:18px;padding-top:16px;border-top:1px solid var(--line)}.finding-group h3{display:flex;justify-content:space-between;align-items:center;color:var(--gold);font:600 10px/1.4 var(--mono);letter-spacing:.09em;text-transform:uppercase}.finding-group h3 span{color:var(--muted)}.finding{display:flex;align-items:flex-start;gap:10px;margin-top:9px}.badge{display:inline-flex;align-items:center;justify-content:center;flex:none;padding:4px 7px;border:1px solid var(--line);font:600 10px/1.25 var(--mono);white-space:nowrap}.cap-badge{border-color:rgba(255,155,115,.45);background:rgba(255,155,115,.1);color:var(--bad)}.penalty-badge{border-color:rgba(255,184,107,.45);background:rgba(255,184,107,.1);color:var(--warn)}.pass-badge{border-color:rgba(201,242,108,.42);background:rgba(201,242,108,.09);color:var(--signal)}.fail-badge{border-color:rgba(255,155,115,.45);background:rgba(255,155,115,.1);color:var(--bad)}.finding-reason{margin:0;color:var(--soft);font:400 11.5px/1.55 var(--mono);white-space:pre-wrap;overflow-wrap:anywhere}.empty{margin:0;color:var(--muted);font-size:12px}.signal-grid{display:grid;grid-template-columns:1fr 1fr;gap:0 15px;margin:0}.signal-grid div{padding:7px 0;border-bottom:1px solid rgba(236,226,202,.07)}.signal-grid dt{font:600 9px/1.4 var(--mono);letter-spacing:.07em;text-transform:uppercase;color:var(--muted)}.signal-grid dd{margin:2px 0 0;color:var(--soft);font-size:12px;overflow-wrap:anywhere}.signal-good{color:var(--signal)!important}.signal-bad{color:var(--bad)!important}.notes-card{padding:0}.notes-card summary{display:flex;justify-content:space-between;gap:12px;align-items:center;padding:16px 22px;cursor:pointer;list-style:none;color:var(--gold);font:600 11px/1.4 var(--mono);letter-spacing:.08em;text-transform:uppercase}.notes-card summary::-webkit-details-marker{display:none}.notes-card summary::before{content:"+";margin-right:8px}.notes-card[open] summary::before{content:"−"}.notes-card summary span{margin-left:auto;color:var(--muted);font-weight:400}.notes-card[open] summary{border-bottom:1px solid var(--line)}.notes{margin:0;padding:14px 22px 18px 40px;color:var(--soft);font-size:12px;line-height:1.65}.notes li+li{margin-top:8px;padding-top:8px;border-top:1px solid rgba(236,226,202,.07)}.audit-meta{display:flex;align-items:center;flex-wrap:wrap;gap:9px;margin-bottom:13px}.audit-meta code{color:var(--gold-2)}.note{margin:0 0 14px;color:var(--signal);font-size:12px}.audit-unavailable{border-left:3px solid var(--bad);background:rgba(255,155,115,.08);padding:12px 14px}.audit-unavailable b{color:var(--bad);font-weight:600}.audit-unavailable p{margin:5px 0 0;color:var(--soft);font-size:12.5px}.quality-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:9px;margin:0 0 15px}.quality{border:1px solid var(--line);background:rgba(0,0,0,.16);padding:10px 12px}.quality span{display:block;font:600 9px/1.4 var(--mono);letter-spacing:.08em;text-transform:uppercase;color:var(--muted)}.quality b{display:block;margin-top:4px;font:500 24px/1 var(--serif);color:var(--gold-2)}.quality small{font:400 10px/1 var(--mono);color:var(--muted)}.flag-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 22px;margin-bottom:13px}.flag{display:flex;justify-content:space-between;gap:12px;padding:6px 0;border-bottom:1px solid rgba(236,226,202,.07);font-size:12px;color:var(--soft)}.flag b{font:600 9px/1.4 var(--mono);letter-spacing:.06em;text-transform:uppercase}.flag-pass b{color:var(--signal)}.flag-fail b{color:var(--bad)}.flag-neutral b{color:var(--muted)}.audit-summary{margin:12px 0 0;padding-top:12px;border-top:1px solid var(--line);color:var(--ink);font-size:13.5px}.issue-list{margin:11px 0 0;padding-left:18px;color:var(--soft);font-size:12.5px;line-height:1.6}.issue-list li+li{margin-top:5px}.shot-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}.shot-grid figure{margin:0;border:1px solid var(--line);background:#050805;overflow:hidden}.shot-grid a{display:block;background:#050805}.shot-grid img{display:block;width:100%;height:auto;aspect-ratio:16/9;object-fit:cover;transition:transform .25s ease}.shot-grid a:hover img{transform:scale(1.025)}.shot-grid figcaption{padding:7px 9px;border-top:1px solid var(--line);color:var(--soft);font:500 10px/1.4 var(--mono);letter-spacing:.02em}.check-dim{border:1px solid var(--line);margin-top:9px;background:rgba(0,0,0,.12)}.check-dim summary{display:flex;justify-content:space-between;gap:14px;align-items:center;padding:11px 13px;cursor:pointer;color:var(--soft);font-size:12.5px;list-style:none}.check-dim summary::-webkit-details-marker{display:none}.check-dim summary::before{content:"+";color:var(--gold);font-family:var(--mono);margin-right:8px}.check-dim[open] summary::before{content:"−"}.check-dim summary span{flex:1}.check-dim summary b{font:600 12px/1.3 var(--mono);color:var(--gold-2);white-space:nowrap}.check-dim[open] summary{border-bottom:1px solid var(--line);color:var(--ink)}.table-wrap{overflow-x:auto;-webkit-overflow-scrolling:touch}.check-table{width:100%;min-width:620px;border-collapse:collapse;font-size:12px}.check-table th{text-align:left;padding:9px 12px;background:rgba(0,0,0,.22);color:var(--muted);font:600 9px/1.4 var(--mono);letter-spacing:.09em;text-transform:uppercase}.check-table td{padding:9px 12px;border-top:1px solid rgba(236,226,202,.08);vertical-align:top;color:var(--soft)}.check-table td.num{text-align:right;white-space:nowrap;font-family:var(--mono);color:var(--gold-2)}.check-table td.num b{font-weight:600}.check-table td.evidence{width:42%;overflow-wrap:anywhere}.check-table code{font-size:10.5px;background:rgba(0,0,0,.25);line-height:1.5}.raw{padding:0;overflow:hidden}.raw summary{padding:16px 22px;cursor:pointer;font:600 11px/1.4 var(--mono);letter-spacing:.08em;text-transform:uppercase;color:var(--gold)}.raw[open] summary{border-bottom:1px solid var(--line)}.raw pre{margin:0;padding:18px 22px 22px;max-height:480px;overflow:auto;background:#050805;color:#cfd8ca;font:400 11px/1.6 var(--mono);white-space:pre;overflow-wrap:normal}.raw-links{display:flex;gap:14px;flex-wrap:wrap;margin:-4px 0 18px;font-size:12px}.footer{border-top:1px solid var(--line);padding:22px 0 34px;color:var(--muted);font-size:11.5px}.footer-inner{display:flex;justify-content:space-between;gap:18px;flex-wrap:wrap}.footer a{text-decoration:none}.footer a:hover{text-decoration:underline}.sr{position:absolute!important;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
@media(max-width:900px){.hero-grid{grid-template-columns:1fr;gap:22px}.scorebox{max-width:420px}.grid-main{grid-template-columns:1fr}.meta-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.shot-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.flag-grid{grid-template-columns:1fr}}
@media(max-width:560px){.wrap{width:min(100% - 24px,1140px)}.topbar-inner{font-size:9.5px;gap:8px;padding:11px 0}.topbar-inner .play{white-space:nowrap}.hero{padding:28px 0 20px}.hero h1{font-size:clamp(29px,10vw,42px)}.lede{font-size:14px}.tagrow{gap:6px}.tag{font-size:9px;padding:5px 8px}.scorebox{padding:16px 17px}.scoreline strong{font-size:54px}.meta-grid{gap:0 14px}.meta-grid div{padding:7px 0}.card{padding:17px 15px 16px}.card-head{gap:8px;margin-bottom:12px}.grid-main{gap:0}.bar-cell{padding-left:8px!important;padding-right:8px!important}.score-table{font-size:12px}.score-table .num{width:66px}.quality-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.shot-grid{grid-template-columns:1fr}.signal-grid{grid-template-columns:1fr}.finding{flex-direction:column;gap:6px}.raw summary{padding:14px 16px}.raw pre{padding:14px 16px 18px;font-size:10px}.footer-inner{flex-direction:column;gap:10px}}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}.shot-grid img{transition:none}}
</style>
</head>
<body>
<header class="topbar">
  <div class="wrap topbar-inner">
    <a class="brand" href="${esc(backHref)}">Route 2000 · Evaluation report</a>
    <span>
      <a class="back" href="${esc(backHref)}">← ${esc(siteLabel)}</a>
      ${fixedHref ? `<a class="play" href="${esc(fixedHref)}">Play after-fix build →</a>` : ''}
      <a class="play" href="${esc(playHref)}">Play benchmark build →</a>
    </span>
  </div>
</header>
<section class="hero">
  <div class="wrap">
    <p class="eyebrow">Automated evaluation · ${esc(evaluation.method || 'automated-playwright-v2')}</p>
    <div class="hero-grid">
      <div>
        <h1>${esc(agent)}</h1>
        <p class="lede">${esc(run.result || 'Route 2000 — Normandie')} · ${esc(run.modelId || '')}${run.creator ? ` · ${esc(run.creator)}` : ''}</p>
        <div class="tagrow">
          <span class="tag">Harness <strong>${esc(run.harness || 'opencode')}</strong></span>
          <span class="tag">Run <strong>${esc(run.run || 'v2')}</strong></span>
          <span class="tag">${run.freeRoute ? 'Free route <strong>$0 API spend</strong>' : (typeof run.costUsd === 'number' ? `Paid route <strong>$${esc(run.costUsd.toFixed(2))} / $${esc(run.budgetUsd ?? 5)}</strong>` : 'Paid route <strong>budget-capped</strong>')}</span>
          <span class="tag">Prompt <strong>v2</strong></span>
          <span class="tag">Score from <strong>evaluation.json</strong></span>
        </div>
      </div>
      <aside class="scorebox" aria-label="Automated score">
        <span class="score-kicker">Automated score</span>
        <div class="scoreline"><strong>${esc(fmt(score))}</strong><small>/ 100</small></div>
        <em>${esc(band)}</em>
        <p>Pre-cap points ${esc(fmt(beforeCaps))} · ${capCount} cap${capCount === 1 ? '' : 's'} · ${penaltyCount} point penalt${penaltyCount === 1 ? 'y' : 'ies'}</p>
      </aside>
    </div>
  </div>
</section>
<div class="wrap">
  <dl class="meta-grid">
    ${metaRows.map(([label, value]) => `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join('')}
  </dl>
</div>
<main class="wrap page">
  <section class="grid-main">
    <article class="card" id="breakdown">
      <div class="card-head"><div><p class="kicker">evaluation.json · dimensions</p><h2>Score breakdown</h2></div><span class="muted">${dims.length} dimensions</span></div>
      <div class="table-wrap">
        <table class="score-table">
          <caption class="sr">Automated rubric scores by dimension</caption>
          <thead><tr><th scope="col">Dimension</th><th scope="col"><span class="sr">Progress</span></th><th scope="col" class="num">Score</th></tr></thead>
          <tbody>
            ${scoreBreakdown}
            <tr class="total-row"><th scope="row">Final automated score</th><td></td><td class="num"><b>${esc(fmt(score))}</b><small> / 100</small></td></tr>
          </tbody>
        </table>
      </div>
    </article>
    <div class="stack">
      <article class="card" id="caps">
        <div class="card-head"><div><p class="kicker">Automatic adjustments</p><h2>Caps &amp; penalties</h2></div></div>
        ${renderCaps(evaluation)}
      </article>
      <article class="card" id="probe">
        <div class="card-head"><div><p class="kicker">Runtime evidence</p><h2>Probe signals</h2></div></div>
        ${renderSignals(evaluation)}
      </article>
    </div>
  </section>
  <article class="card" id="visual-audit">
    <div class="card-head"><div><p class="kicker">Independent vision audit</p><h2>Visual judge</h2></div><span class="muted">${esc(evaluation.visualAudit?.model || 'muse-ember-1.1-free')}</span></div>
    ${renderVisualAudit(evaluation)}
  </article>
  ${notesHtml}
  ${evidenceHtml}
  <article class="card" id="checks">
    <div class="card-head"><div><p class="kicker">Per-check evidence</p><h2>Every scored check</h2></div><span class="muted">Open a dimension for its checks</span></div>
    ${checksHtml}
  </article>
  <div class="raw-links">
    <a href="${esc(rawJsonHref)}">Open raw evaluation.json →</a>
    ${judgeHref ? `<a href="${esc(judgeHref)}">Open visual-judge.json →</a>` : ''}
    <a href="${esc(rubricHref)}">Read the public rubric →</a>
    <a href="${esc(repoHref)}">Source folder on GitHub →</a>
  </div>
  <details class="card raw" id="raw-json">
    <summary>Raw evaluation.json (exact report used for this score)</summary>
    <pre>${esc(rawJson)}</pre>
  </details>
</main>
<footer class="footer">
  <div class="wrap footer-inner">
    <span>Generated from <code>evaluation.json</code> by the Route 2000 publisher.</span>
    <span><a href="${esc(backHref)}">Leaderboard</a> · <a href="${esc(playHref)}">Play benchmark ${esc(agent)}</a>${fixedHref ? ` · <a href="${esc(fixedHref)}">Play after-fix ${esc(agent)}</a>` : ''} · <a href="${esc(rubricHref)}">Rubric</a></span>
  </div>
</footer>
</body>
</html>
`;
}
