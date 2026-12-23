(function () {
  'use strict';

  const data = window.BENCHMARK_DATA && Array.isArray(window.BENCHMARK_DATA.runs)
    ? window.BENCHMARK_DATA
    : { runs: [], updated: '' };

  const esc = (value) => String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

  const fmtDate = (iso) => {
    if (!iso) return '';
    const parts = String(iso).split('-').map(Number);
    if (parts.length !== 3 || parts.some((n) => !isFinite(n))) return String(iso);
    const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
    try {
      return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
    } catch (e) {
      return String(iso);
    }
  };

  function renderLeaderboard() {
    const body = document.getElementById('leaderboard-body');
    if (!body) return;
    const runs = data.runs.filter((r) => r && r.slug);

    if (!runs.length) {
      body.innerHTML = '<tr><td colspan="7" class="table-empty">No runs registered yet. Add the first result with <code>benchmark/register.mjs</code>.</td></tr>';
      return;
    }

    body.innerHTML = runs.map((run, i) => {
      const slug = String(run.slug);
      const game = run.game || `results/${slug}/index.html`;
      const status = String(run.status || 'completed').toLowerCase();
      const isDone = status === 'completed' || status === 'reviewed' || status === 'scored';
      const statusLabel = status === 'wip' ? 'In progress' : isDone ? 'Completed' : esc(status);
      const scoreText = typeof run.score === 'number' && isFinite(run.score)
        ? `<b>${esc(run.score)}</b><small> / 100</small>`
        : '<span class="unrated">Not scored</span>';
      const subParts = [];
      if (run.provider) subParts.push(esc(run.provider));
      if (run.modelId) subParts.push(`<code>${esc(run.modelId)}</code>`);
      if (run.date) subParts.push(esc(fmtDate(run.date)));
      const title = run.result || 'Route 2000';
      const summary = run.summary ? `<span class="lb-result-summary">${esc(run.summary)}</span>` : '';
      const runChip = run.run !== undefined && run.run !== null && run.run !== ''
        ? `<span class="lb-run-chip">run ${esc(run.run)}</span>`
        : '';

      return `
        <tr>
          <td class="lb-rank">${String(i + 1).padStart(2, '0')}</td>
          <td class="lb-agent">
            <span class="lb-agent-main"><strong>${esc(run.agent || slug)}</strong>${runChip}</span>
            <span class="lb-sub">${subParts.join(' · ')}</span>
          </td>
          <td class="lb-run col-run">${esc(run.run || '—')}</td>
          <td class="lb-result col-result">
            <span class="lb-result-title">${esc(title)}</span>
            ${summary}
          </td>
          <td class="col-status"><span class="status-pill${isDone ? '' : ' is-wip'}">${statusLabel}</span></td>
          <td class="lb-score col-score" title="${typeof run.score === 'number' ? 'Score against the benchmark rubric' : 'Not yet reviewed against the rubric'}">${scoreText}</td>
          <td class="lb-play">
            <a class="btn btn-gold" href="${esc(game)}" aria-label="Play ${esc(run.agent || slug)} run ${esc(run.run || '')}">Play <span aria-hidden="true">→</span></a>
            <a class="lb-source" href="${esc(run.source || `results/${slug}/`)}">source folder</a>
          </td>
        </tr>`;
    }).join('');

    // reflect counts and freshness elsewhere on the page
    const playable = runs.filter((r) => r.game !== false).length;
    const runsEl = document.getElementById('stat-runs');
    const resultsEl = document.getElementById('stat-results');
    if (runsEl) runsEl.textContent = String(runs.length);
    if (resultsEl) resultsEl.textContent = String(playable);
    const updatedEl = document.getElementById('updated-date');
    if (updatedEl && (data.updated || runs[0].date)) updatedEl.textContent = fmtDate(data.updated || runs[0].date);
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

  renderLeaderboard();
  setupCopyButtons();
})();
