(function () {
  'use strict';

  const data = window.BENCHMARK_DATA && Array.isArray(window.BENCHMARK_DATA.runs)
    ? window.BENCHMARK_DATA
    : { runs: [], profiles: [], updated: '' };

  const esc = (value) => String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

  const fmtDate = (iso) => {
    if (!iso) return '';
    const parts = String(iso).slice(0, 10).split('-').map(Number);
    if (parts.length !== 3 || parts.some((n) => !isFinite(n))) return String(iso);
    const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
    try {
      return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
    } catch (e) {
      return String(iso);
    }
  };

  function statusMeta(status) {
    const s = String(status || 'completed').toLowerCase();
    if (s === 'completed') return { label: 'Completed', cls: '' };
    if (s === 'wip') return { label: 'In progress', cls: ' is-wip' };
    if (s === 'pending') return { label: 'Pending', cls: ' is-wip' };
    if (s === 'paused') return { label: 'Paused · free limit', cls: ' is-wip' };
    if (s === 'failed') return { label: 'No result', cls: ' is-wip' };
    return { label: s, cls: ' is-wip' };
  }

  function renderLeaderboard() {
    const body = document.getElementById('leaderboard-body');
    if (!body) return;
    const runs = data.runs.filter((r) => r && r.slug);

    if (!runs.length) {
      body.innerHTML = '<tr><td colspan="7" class="table-empty">No runs registered yet.</td></tr>';
      return;
    }

    body.innerHTML = runs.map((run, i) => {
      const slug = String(run.slug);
      const game = run.game || null;
      const sm = statusMeta(run.status);
      const hasScore = typeof run.score === 'number' && isFinite(run.score);
      const scoreText = hasScore
        ? `<b>${esc(run.score)}</b><small> / 100</small>${run.scoreBand ? `<span class="lb-band">${esc(run.scoreBand)}</span>` : ''}`
        : '<span class="unrated">Pending</span>';
      const subParts = [];
      if (run.creator) subParts.push(esc(run.creator));
      subParts.push(`harness <code>${esc(run.harness || 'opencode')}</code>`);
      if (run.modelId) subParts.push(`<code>${esc(run.modelId)}</code>`);
      if (run.freeRoute) subParts.push('free route · $0 API spend');
      else if (typeof run.costUsd === 'number') subParts.push(`API spend ${run.costUsd === 0 ? 'free' : '$' + run.costUsd.toFixed(2)} / $${run.budgetUsd ?? 5}`);
      if (run.date) subParts.push(esc(fmtDate(run.date)));
      const title = run.result || 'Route 2000';
      const tags = [];
      if (run.run !== undefined && run.run !== null && run.run !== '') tags.push(`<span class="lb-run-chip">run ${esc(run.run)}</span>`);
      const summary = run.summary ? `<span class="lb-result-summary">${esc(run.summary)}</span>` : '';
      const rank = typeof run.rank === 'number' && hasScore ? String(run.rank).padStart(2, '0') : '—';

      const evalPage = run.evaluationPage || null;
      const fixed = run.fixedGame ? run.fixedGame + (run.fixedVersion ? `?v=${run.fixedVersion}` : '') : null;
      const playLinks = [];
      if (evalPage) playLinks.push(`<a class="lb-eval-link" href="${esc(evalPage)}">Evaluation report</a>`);
      if (run.source) playLinks.push(`<a class="lb-source" href="${esc(run.source)}">source</a>`);
      const fixedBtn = fixed
        ? `<a class="btn btn-gold" href="${esc(fixed)}" aria-label="Play after-fix build for ${esc(run.agent || slug)}">Play after fix <span aria-hidden="true">▶</span></a>`
        : '';
      const gameBtn = game
        ? `<a class="btn ${fixed ? 'btn-ghost btn-small' : 'btn-gold'}" href="${esc(game)}" aria-label="Play benchmark build for ${esc(run.agent || slug)} ${esc(run.run || '')}">${fixed ? 'Benchmark build' : 'Play <span aria-hidden="true">▶</span>'}</a>`
        : '';
      const playCell = game
        ? `<div class="lb-play-actions">${fixedBtn}${gameBtn}</div>${playLinks.join('')}`
        : `<span class="lb-no-play">${run.status === 'failed' ? 'No playable result' : 'Run pending'}</span>`;

      return `
        <tr>
          <td class="lb-rank">${rank}</td>
          <td class="lb-agent">
            <span class="lb-agent-main"><strong>${esc(run.agent || slug)}</strong>${tags.join(' ')}</span>
            <span class="lb-sub">${subParts.join(' · ')}</span>
          </td>
          <td class="lb-run col-run">${esc(run.run || '—')}</td>
          <td class="lb-result col-result">
            <span class="lb-result-title">${esc(title)}</span>
            ${summary}
          </td>
          <td class="col-status"><span class="status-pill${sm.cls}">${esc(sm.label)}</span></td>
          <td class="lb-score col-score" title="${hasScore ? `Automated score: ${run.score}/100 (${esc(run.scoreBand || '')})` : 'Pending automated score'}">${scoreText}</td>
          <td class="lb-play">${playCell}</td>
        </tr>`;
    }).join('');

    const playable = runs.filter((r) => r.game).length;
    const scored = runs.filter((r) => typeof r.score === 'number' && isFinite(r.score)).length;
    const modelsEl = document.getElementById('stat-models');
    const runsEl = document.getElementById('stat-runs');
    if (modelsEl) modelsEl.textContent = String((data.profiles || []).length || new Set(runs.map((r) => r.profile || r.agent)).size);
    if (runsEl) runsEl.textContent = String(scored);
    const updatedEl = document.getElementById('updated-date');
    if (updatedEl && (data.updated || runs[0].date)) updatedEl.textContent = fmtDate(data.updated || runs[0].date);
  }

  function renderScorecard() {
    const head = document.getElementById('scorecard-head');
    const body = document.getElementById('scorecard-body');
    if (!head || !body) return;
    const scored = (data.runs || []).filter((r) => r && typeof r.score === 'number' && Array.isArray(r.dimensions) && r.dimensions.length);
    if (!scored.length) {
      head.innerHTML = '<th scope="col">Model</th><th scope="col">Evaluation</th>';
      body.innerHTML = '<tr><td colspan="2" class="table-empty">No scored dimensions published yet.</td></tr>';
      return;
    }
    const dims = [];
    const seen = new Set();
    for (const run of scored) {
      for (const dim of run.dimensions) {
        if (!dim || !dim.key || seen.has(dim.key)) continue;
        seen.add(dim.key);
        dims.push({ key: dim.key, label: dim.label || dim.key, max: dim.max });
      }
    }
    const short = {
      playability: 'Playability',
      driving: 'Driving',
      cars: 'Cars',
      world: 'World',
      natureAudio: 'Nature & audio',
      uiMobile: 'UI & mobile',
      engineering: 'Engineering',
      fun: 'Fun & polish',
    };
    head.innerHTML = `<th scope="col">Model</th>${dims.map((d) => `<th scope="col" title="${esc(d.label)}">${esc(short[d.key] || d.label)}</th>`).join('')}<th scope="col" class="scorecard-total-head">Overall</th>`;
    body.innerHTML = (data.runs || []).filter((run) => run && run.slug).map((run) => {
      const evalHref = run.evaluationPage || null;
      const hasScore = typeof run.score === 'number' && isFinite(run.score);
      const sm = statusMeta(run.status);
      const byKey = {};
      for (const d of run.dimensions || []) byKey[d.key] = d;
      const cells = dims.map((d) => {
        const val = byKey[d.key];
        if (!val) return '<td class="scorecard-empty">—</td>';
        const max = Number(val.max || d.max) || 0;
        const num = Number(val.score);
        if (!isFinite(num)) return '<td class="scorecard-empty">—</td>';
        const pct = Math.max(0, Math.min(100, max > 0 ? (num / max) * 100 : 0));
        const display = Number.isInteger(num) ? String(num) : num.toFixed(1);
        return `<td class="scorecard-cell"><span class="sc-val"><b>${esc(display)}</b><small>/${esc(max)}</small></span><span class="sc-bar" aria-hidden="true"><i style="width:${pct.toFixed(1)}%"></i></span></td>`;
      }).join('');
      const name = evalHref ? `<a href="${esc(evalHref)}">${esc(run.agent || run.slug)}</a>` : esc(run.agent || run.slug);
      const overall = hasScore
        ? `<span class="sc-val"><b>${esc(run.score)}</b><small>/100</small></span><small class="sc-band">${esc(run.scoreBand || '')}</small>`
        : `<span class="unrated">${esc(sm.label)}</span>`;
      const meta = (hasScore ? `Rank ${esc(run.rank)}` : esc(sm.label)) + ` · harness ${esc(run.harness || 'opencode')}`;
      return `<tr>
        <th scope="row" class="scorecard-model"><span>${name}</span><small>${meta}</small></th>
        ${cells}
        <td class="scorecard-overall">${evalHref && hasScore ? `<a href="${esc(evalHref)}" aria-label="Open evaluation report for ${esc(run.agent || run.slug)}">${overall}</a>` : overall}</td>
      </tr>`;
    }).join('');
  }

  function renderModels() {
    const grid = document.getElementById('model-grid');
    if (!grid) return;
    const profiles = Array.isArray(data.profiles) ? data.profiles : [];
    if (!profiles.length) {
      grid.innerHTML = '<p class="table-empty">No model specifications published yet.</p>';
      return;
    }
    grid.innerHTML = profiles.map((p) => {
      const hasBest = typeof p.bestScore === 'number';
      const bestRun = (data.runs || []).find((r) => r.slug === p.bestRunSlug && r.game);
      const bestHref = bestRun ? (bestRun.fixedGame ? bestRun.fixedGame + (bestRun.fixedVersion ? `?v=${bestRun.fixedVersion}` : '') : bestRun.game) : null;
      const source = Array.isArray(p.sources) && p.sources[0] ? p.sources[0] : '';
      const specs = [
        ['Creator', p.creator],
        ['Parameters', p.parameters],
        ['Architecture', p.architecture],
        ['Context', p.context],
        ['Max output', p.maxOutput],
        ['Released', p.released],
        ['License', p.license],
        ['Input', p.input],
        ['Pricing', p.pricing],
      ].filter(([, v]) => v);
      return `
        <article class="model-card">
          <div class="model-card-top">
            <span class="model-creator">${esc(p.creator || '')}</span>
            <span class="model-runs">${esc(p.completedRuns || 0)} run${p.completedRuns === 1 ? '' : 's'} · harness <code>${esc(data.harness?.name || 'opencode')}</code></span>
          </div>
          <h3>${esc(p.name || p.key)}</h3>
          <p class="model-param-line">${esc(p.parameters || '')}</p>
          <dl class="model-specs">
            ${specs.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}
          </dl>
          <div class="model-card-foot">
            <div class="model-best">
              ${hasBest ? `<span>Best automated score</span><b>${esc(p.bestScore)}<small>/100</small></b>` : '<span>Automated score</span><b class="model-pending">Pending</b>'}
            </div>
            <div class="model-links">
              ${bestRun ? `<a class="btn btn-small btn-gold" href="${esc(bestHref)}">${bestRun.fixedGame ? 'Play after-fix run' : 'Play best run'} <span aria-hidden="true">→</span></a>` : ''}
              ${source ? `<a class="model-source" href="${esc(source)}" target="_blank" rel="noopener">Spec source ↗</a>` : ''}
            </div>
          </div>
        </article>`;
    }).join('');
  }

  function renderHero() {
    const frame = document.getElementById('hero-frame');
    if (!frame) return;
    const runs = Array.isArray(data.runs) ? data.runs : [];
    const best = runs
      .filter((r) => r && r.status === 'completed' && r.game)
      .sort((a, b) => (typeof b.score === 'number' ? b.score : -1) - (typeof a.score === 'number' ? a.score : -1))[0];
    if (!best) return;
    const bestPlay = best.fixedGame ? best.fixedGame + (best.fixedVersion ? `?v=${best.fixedVersion}` : '') : best.game;
    frame.href = bestPlay;
    frame.setAttribute('aria-label', `Play ${best.fixedGame ? 'after-fix build for ' : ''}${best.agent} ${best.run || ''} result`);
    const url = document.getElementById('hero-url');
    if (url) url.textContent = `${best.slug} — ${best.freeRoute ? 'free route' : 'paid model'}`;
    const shot = document.getElementById('hero-shot');
    if (shot && best.thumbnail) {
      shot.src = best.thumbnail;
      shot.alt = `${best.agent} gameplay screenshot`;
      shot.hidden = false;
      const empty = document.getElementById('hero-frame-empty');
      if (empty) empty.hidden = true;
    }
    const kicker = document.getElementById('hero-kicker');
    if (kicker) kicker.textContent = typeof best.score === 'number' ? `Best run · ${best.score}/100${best.scoreBand ? ' · ' + best.scoreBand : ''}` : 'Benchmark result';
    const title = document.getElementById('hero-title');
    if (title) title.textContent = `${best.agent} · run ${best.run || 'v2'}`;
    const note = document.getElementById('hero-note');
    if (note) note.textContent = best.fixedGame ? 'Playable after-fix build of the best scored run; the benchmark score is for the original build.' : 'Submitted single-file WebGL build, captured unedited by the automated evaluator.';
  }

  function fallbackCopy(text) {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.left = '-9999px';
    area.style.top = '0';
    document.body.appendChild(area);
    area.focus();
    area.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(area);
    return ok;
  }

  function setupCopyButtons() {
    document.querySelectorAll('[data-copy-target]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const target = document.getElementById(btn.dataset.copyTarget);
        if (!target) return;
        const text = (target.innerText || target.textContent || '').trim();
        let ok = false;
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(text);
            ok = true;
          }
        } catch (e) { ok = false; }
        if (!ok) ok = fallbackCopy(text);
        const original = btn.dataset.originalLabel || btn.textContent;
        btn.dataset.originalLabel = original;
        btn.textContent = ok ? 'Copied to clipboard' : 'Select the text and copy';
        btn.classList.toggle('is-copied', ok);
        window.setTimeout(() => {
          btn.textContent = original;
          btn.classList.remove('is-copied');
        }, 2200);
      });
    });
  }

  renderHero();
  renderLeaderboard();
  renderScorecard();
  renderModels();
  setupCopyButtons();
})();
