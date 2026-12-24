# Contributing to the Route 2000 benchmark

Thanks for helping compare coding models on a real, finishable build task. Every proposed model gets the same brief, harness, workspace and limits, and every deliverable is published and scored automatically. Pull requests that add a model, fix evaluation evidence, improve the site or tighten reproducibility are welcome.

## Ground rules

- **No secrets.** Never paste, print, log, commit or share API keys, OpenCode auth files, tokens or cookies. Read credentials only inside scripts; keep `.threadrun/`, `.env`, `auth.json`, local databases and generated work directories out of git.
- **No manual scores.** Scoring comes only from `benchmark/evaluate.mjs` + `benchmark/scoring.mjs`, including the independent vision-model audit. Do not hand-edit `evaluation.json`, `data/agents.*` or a score in a PR. Change scoring logic in `scoring.mjs`, document it in `rubric.md`, then rescore all runs.
- **Same conditions.** Do not give a model follow-up hints, a seed repository or a different prompt. Harness and budget limits are operational and uniform for all runs.
- **Original work only.** Games must use original names, brands, art, layout and audio — no real manufacturer marks, logos or copied assets.
- **Public evidence.** Keep the delivered game, source, README, screenshot, metadata and evaluation folder for every completed run.

## Reference run conditions

The active roster includes **free and paid OpenCode routes**. Free routes record $0 API spend; paid routes are metered and stopped at the same **$5.00 per-run cap**. There is no automatic paid fallback for a free route. These conditions are enforced by `benchmark/run-benchmark.mjs` and recorded in `benchmark/models.json` (`constraints`):

| Limit | Value |
| --- | --- |
| Prompt | [`benchmark/prompt.md`](benchmark/prompt.md), **v2**, unchanged for every active run |
| Harness | [`opencode`](https://opencode.ai) CLI (`opencode run --auto`), recorded as `harness: "opencode"` |
| Model API spend | Free routes **$0**; paid routes metered from local session history and stopped at the **$5.00 per-run cap**; no automatic paid fallback |
| Wall clock | 40 minutes; free routes: **one attempt per model per UTC day**; paid routes run as scheduled entries; no automatic retry on empty/rate-limited runs. Provider-interrupted attempts before timeout or budget are archived, not scored: paid routes get up to two clean retries within the remaining $5.00 cap, free routes wait for the UTC reset |
| Machine | Linux x64, **2 vCPU**, **2 GiB RAM**, headless Chromium on SwiftShader (software WebGL), no GPU |
| Workspace | A fresh empty directory per run on disk (`BENCH_WORK_DIR=/work/bench`, not `/tmp`); one agent at a time |
| Network | The selected OpenCode model route and npm registry are available while building; the delivered game must be offline and must not make runtime network requests |
| Deliverable | Standalone `index.html` plus source, `README.md` and a screenshot; optional `fixed.html` after-fix playable build; at least 25 KB of valid HTML |
| Evaluation | Headless Chromium interaction probe + strict independent `muse-ember-1.1-free` vision audit (one audit per result; free-tier limits apply) |

### Free-tier request guard and paid budget

Free OpenCode Console routes (`big-pickle`, `deepseek-v4.1-flash-free`, `flint-v1.1-free`, `hy4-flash-free`, `iceman-free`, `mimo-v2.6-flash-free`, `nemotron-3.5-lightning-free`, `nemotron-3.5-super-vl-free`, `subq-savant-1.4-free`) have daily request caps enforced by OpenCode Console that are not numerically published; SubQ Savant 1.4 Free has its own daily request limit. Paid routes (such as `openrouter/anthropic/claude-opus-5.6` or `openrouter/anthropic/claude-haiku-5.5`) run under the same $5.00 cap. See the [OpenCode Console models docs](https://opencode.ai/docs/console/models/).

The runner respects these limits without bypassing them:

- One agent at a time, one fresh workspace per model.
- Free routes: one attempt per model per UTC day. Failed or rate-limited attempts are not automatically retried the same day.
- An agent attempt interrupted before the 40-minute or $5.00 limit by a provider/content-filter or upstream error (or another non-guard nonzero exit) is archived as interrupted and never published as a scored result. Paid routes get up to two clean retries within the remaining $5.00 cap (`interruptionRetries: 2`); free routes do not retry the same day and wait for the UTC reset. A run that reaches the wall-clock limit is still completed and scored normally if it left a valid deliverable.
- It monitors the session log for HTTP `429` / `FreeUsageLimitError` / free usage limit errors, stops the agent immediately, records metadata/logs and pauses all remaining free routes until the next UTC day resets.
- Paid routes are separate scheduled entries metered from local session cost and stopped at the $5.00 cap; they are never used as an automatic fallback for a free run.
- The independent free judge (`opencode/muse-ember-1.1-free`) is attempted once per result (300-second timeout); if it hits a free-tier limit, the report records the limit and rescoring pauses rather than retrying into a cap.
- The $5.00 safety cap remains enforced from local session cost history; free-route spend is recorded as $0 and paid-route spend records the metered amount.
- If a free run is paused by a free-tier limit, wait for the UTC reset and resume remaining free routes. Never bypass the guard.

## Local setup

Requirements: Linux x64, Node.js 22+, npm, Python 3.11+, Chromium for headless tests and the `opencode` CLI signed in for the model routes you run. On the low-memory reference machine Playwright is preinstalled at `/opt/toolchains/browser/app/node_modules/playwright` and Chromium at `/opt/toolchains/browser/browsers/chromium-1187/chrome-linux/chrome`; set `PLAYWRIGHT_MODULE` / `CHROMIUM_PATH` elsewhere.

```bash
git clone https://github.com/bogdanmarin/Drive2000.git
cd Drive2000
export BENCH_WORK_DIR=/work/bench        # disk-backed work directory
node benchmark/run-benchmark.mjs --work /work/bench --list
```

Do not run two agents or a Chromium evaluation while an agent is building: the reference machine has 2 vCPU / 2 GiB RAM and the runner enforces a lock (`/work/bench/runner.lock`).

## Run the benchmark

```bash
# Run every incomplete proposed model sequentially (evaluates and publishes each)
node benchmark/run-benchmark.mjs --work /work/bench

# Run one or selected slugs only
node benchmark/run-benchmark.mjs --work /work/bench --only big-pickle,subq-savant-1.4-free

# Re-evaluate existing results without running agents
node benchmark/run-benchmark.mjs --work /work/bench --rescore

# Evaluate one result directly (browser + visual judge)
node benchmark/evaluate.mjs --slug big-pickle

# Run only the visual judge against existing frames
node benchmark/visual-judge.mjs --slug big-pickle

# Rebuild leaderboard data and website copies without running anything
node benchmark/publish.mjs --threadrun /work/threadrun
```

Runner behavior:

1. Skips already scored runs; adopts a complete game already under `$BENCH_WORK_DIR/runs/<slug>/index.html`; otherwise invokes `opencode run` for the entry, one at a time.
2. Tracks metered session cost from the local OpenCode database and enforces a `$5.00` per-run safety cap. Free routes also use the free-tier one-attempt-per-UTC-day cadence and stop immediately on HTTP `429` / `FreeUsageLimitError`, pausing remaining free routes until the UTC reset; paid routes run as their own entries and stop at the budget cap. No automatic paid fallback is permitted. Provider/content-filter or upstream interruptions before timeout or budget are archived under `$BENCH_WORK_DIR/archive/<slug>/`, recorded as interrupted, and never scored; paid routes retry up to twice within the remaining cap, free routes wait for the UTC reset. Failed/rate-limit reasons are recorded in logs and metadata.
3. Copies the deliverable to `results/<slug>/` (excluding `node_modules` and caches), runs `benchmark/evaluate.mjs`, then updates `data/agents.*`, README tables, readable evaluation pages and the Threadrun copies via `benchmark/publish.mjs`. Any `fixed.html` after-fix build is published alongside the scored `index.html` and is never scored in its place.

Useful environment variables: `BENCH_WORK_DIR`, `OPENCODE_BIN`, `PLAYWRIGHT_MODULE`, `CHROMIUM_PATH`, `VISUAL_JUDGE_MODEL` (default `opencode/muse-ember-1.1-free`, a free vision route; evaluator time is outside the agent budget), `THREADRUN_DIR`, `BENCH_MAX_ATTEMPTS`, `BENCH_INTERRUPTION_RETRIES`, `OPENCODE_DB`, `OPENCODE_AUTH_FILE`.

## Add or change a proposed model

1. Add its factual profile to `profiles` in [`benchmark/models.json`](benchmark/models.json): creator, parameters, architecture, context, output, release, license, input modalities, pricing, source URLs. Use vendor documentation or model cards — do not guess.
2. Add a run entry with unique `slug`, `profile`, `agent`, `run`, `modelId`, `date`, summary and `"proposed": true`. Use `"freeRoute": true` only when the provider route is genuinely free, and set `"freeRoute": false` and `"paid": true` for billed routes; record any provider-specific `variant` or `agentNote` for transparency.
3. Run `node benchmark/run-benchmark.mjs --work /work/bench --only <slug>`. The runner will enforce the budget/allowance guard and produce `results/<slug>/` with evaluation evidence.
4. Run `node benchmark/publish.mjs --threadrun /work/threadrun`, verify both sites, commit and open a PR with the evaluation result and exact spend.

Proposed entries must end with a playable game and automated score. If a model fails to produce a usable standalone `index.html`, the runner records a failed status with the log path; do not invent a result or score. A provider-interrupted attempt is archived and not scored; paid entries retry up to twice within the remaining cap, free entries wait for the next UTC day.

## Evaluation and scoring changes

- Runtime probe: `benchmark/evaluate.mjs` loads `results/<slug>/index.html` via `file://`, starts a race, holds throttle and steering, checks mobile 390×844 and Web Audio, writes `menu.png`, `race-start.png`, `gameplay.png`, `motion.png` (later still under throttle), `drive-later.png` (after an extended throttle hold beyond 15 seconds of race time), `steer-right.png`, close-up car crops `car-a.png`/`car-b.png`, and `mobile.png`, then calls `benchmark/visual-judge.mjs`.
- Visual audit v3: `muse-ember-1.1-free` reviews all rendered frames (with transient blank captures retried after new rendered frames) and returns a strict JSON verdict on gameplay recognizability/functionality, camera sanity, menu/race consistency, car-on-road placement, throttle motion, vehicle geometry, car body completeness (roofs/glass/panels/wheels), finished shaders/materials, complete visible objects, wheel rotation axis and roll direction, wheel steering plausibility, steering response and 0–10 graphics/vehicle/scene/UI scores. The prompt identifies probe-induced off-road in late/steering captures so that alone is not a defect; the early straight-throttle check still applies. Its one-shot verdict is stored in `evaluation/visual-judge.json`. It strictly caps incomplete car bodies (max 55), wrong-axis/frozen wheels (max 50), incomplete shaders (max 60), incomplete/floating objects (max 55), implausible steering (max 55), broken steering response (max 55), no throttle motion (max 55), off-road car (-4), menu/race mismatch (max 70 and -4), and low quality scores. If the vision audit is unavailable after its 300-second timeout, the fallback-only result is capped at 55.
- Deterministic scoring: `benchmark/scoring.mjs` maps static/runtime/vision evidence to the eight rubric dimensions, caps and penalties in `benchmark/rubric.md`.
- After changing scoring, run `node benchmark/run-benchmark.mjs --work /work/bench --rescore` for existing runs; never edit a published score by hand.

## Website and Threadrun sync

- Drive2000 landing: `index.html`, `assets/benchmark.js`, `assets/benchmark.css`, generated `data/agents.js`.
- Threadrun benchmark page: `/work/threadrun/site/benchmark.html`, `site/benchmark.css`, `site/benchmark/leaderboard.js`, generated `site/benchmark/data.js`, `site/benchmark/results/*.html`, `site/benchmark/shots/*.png`.
- `node benchmark/publish.mjs --threadrun /work/threadrun` regenerates data, README tables, playable copies, readable `evaluation.html` reports (Drive and Threadrun), evidence assets, screenshots and model specs. Do not hand-edit those generated copies.
- Run the Threadrun checks before committing site changes: `cd /work/threadrun && python3 scripts/docs.py && python3 scripts/check_site.py`. Verify desktop 1440×900 and mobile 390×844. Only site files should change — do not bump the app version or trigger release/images workflows for benchmark/site work.
- Commit with a clear message and push each repo only when the change is complete.

## Pull request checklist

- [ ] Active roster contains the configured free and paid routes; `opencode` harness and run conditions unchanged for every entry; free-tier one-attempt-per-UTC-day and stop-on-rate-limit guards intact, and paid routes capped at $5.00; provider-interrupted partial attempts archived, not scored, with paid retry/free deferral respected.
- [ ] No API keys, auth files, credentials or generated caches in the diff.
- [ ] `results/<slug>/` has standalone `index.html`, source, README, screenshot, `metadata.json`, `evaluation/evaluation.json`, evidence frames, `visual-judge.json` (or a documented failure) and the generated readable `evaluation.html`; any `fixed.html` after-fix build is separate from the scored benchmark file.
- [ ] `node --check benchmark/*.mjs assets/benchmark.js` passes.
- [ ] `python3 /work/threadrun/scripts/docs.py && python3 /work/threadrun/scripts/check_site.py` passes for site syncs.
- [ ] All proposed runs are either completed with a score or honestly reported as failed/paused with the budget/allowance reason.
- [ ] No manual score edits and no real manufacturer branding in results.
