# Contributing to the Route 2000 benchmark

Thanks for helping compare coding models on a real, finishable build task. Every proposed model gets the same brief, harness, workspace and limits, and every deliverable is published and scored automatically. Pull requests that add a model, fix evaluation evidence, improve the site or tighten reproducibility are welcome.

## Ground rules

- **No secrets.** Never paste, print, log, commit or share API keys, OpenCode auth files, tokens or cookies. Read credentials only inside scripts; keep `.threadrun/`, `.env`, `auth.json`, local databases and generated work directories out of git.
- **No manual scores.** Scoring comes only from `benchmark/evaluate.mjs` + `benchmark/scoring.mjs`, including the independent vision-model audit. Do not hand-edit `evaluation.json`, `data/agents.*` or a score in a PR. Change scoring logic in `scoring.mjs`, document it in `rubric.md`, then rescore all runs.
- **Same conditions.** Do not give a model follow-up hints, a seed repository or a different prompt. Harness and budget limits are operational and uniform for all runs.
- **Original work only.** Games must use original names, brands, art, layout and audio — no real manufacturer marks, logos or copied assets.
- **Public evidence.** Keep the delivered game, source, README, screenshot, metadata and evaluation folder for every completed run.

## Reference run conditions

These are enforced by `benchmark/run-benchmark.mjs` and recorded in `benchmark/models.json` (`constraints`):

| Limit | Value |
| --- | --- |
| Prompt | [`benchmark/prompt.md`](benchmark/prompt.md), v1, unchanged for every run |
| Harness | [`opencode`](https://opencode.ai) CLI (`opencode run --auto`), recorded as `harness: "opencode"` |
| Model API budget | **$5.00 per agent run**, cumulative across retries — the runner meters OpenCode session cost and stops at the cap |
| Wall clock | 40 minutes per attempt, up to 2 attempts if no deliverable is produced; retries share the $5.00 budget |
| Machine | Linux x64, **2 vCPU**, **2 GiB RAM**, headless Chromium on SwiftShader (software WebGL), no GPU |
| Workspace | A fresh empty directory per run on disk (`BENCH_WORK_DIR=/work/bench`, not `/tmp`); one agent at a time |
| Network | Model API, OpenCode and npm registry are available while building; the delivered game must be offline and must not make runtime network requests |
| Deliverable | Standalone `index.html` plus source, `README.md` and a screenshot; at least 25 KB of valid HTML |
| Evaluation | Headless Chromium interaction probe + independent `muse-ember-1.1-free` vision-model frame audit, excluded from the agent's $5.00 budget |

### OpenCode Go allowance guard

OpenCode Go paid models share one allowance. Public limits ([docs](https://opencode.ai/docs/console/go/)):

- **5-hour rolling limit:** 20% of the monthly allowance, starting with first use in the window.
- **Weekly limit:** 50% of the monthly allowance, resets Monday 00:00 UTC.
- **Monthly limit:** 100% of the allowance, resets with the billing cycle.

The runner reads the usage endpoint (`https://opencode.ai/inference/go/v1/usage`) with the local OpenCode Go key and never prints that key. It enforces safety guards so benchmark work does not exhaust the shared allowance:

- Paid runs start only when rolling usage is below **70%** and weekly usage is below **40%**.
- During a paid run it stops the agent at rolling **85%** or weekly **48%**, whichever comes first with the $5.00 budget cap.
- Free model routes such as `opencode-go/subq-savant-1.4-free` are exempt from the paid allowance guard and cost $0.

If a run is paused by the guard, wait until the usage window resets or switch the proposed entry to a genuinely free route (record that fact in `models.json` and the UI). Do not bypass the guard to finish a run. Check current status with `node benchmark/usage.mjs`.

## Local setup

Requirements: Linux x64, Node.js 22+, npm, Python 3.11+, Chromium for headless tests and the `opencode` CLI signed in to OpenCode Go. On the low-memory reference machine Playwright is preinstalled at `/opt/toolchains/browser/app/node_modules/playwright` and Chromium at `/opt/toolchains/browser/browsers/chromium-1187/chrome-linux/chrome`; set `PLAYWRIGHT_MODULE` / `CHROMIUM_PATH` elsewhere.

```bash
git clone https://github.com/bogdanmarin/Drive2000.git
cd Drive2000
export BENCH_WORK_DIR=/work/bench        # disk-backed work directory
node benchmark/run-benchmark.mjs --work /work/bench --list
node benchmark/usage.mjs                 # OpenCode Go usage + guard status
```

Do not run two agents or a Chromium evaluation while an agent is building: the reference machine has 2 vCPU / 2 GiB RAM and the runner enforces a lock (`/work/bench/runner.lock`).

## Run the benchmark

```bash
# Run every incomplete proposed model sequentially (evaluates and publishes each)
node benchmark/run-benchmark.mjs --work /work/bench

# Run one or selected slugs only
node benchmark/run-benchmark.mjs --work /work/bench --only glm-5.4,subq-savant-1.4

# Re-evaluate existing results without running agents
node benchmark/run-benchmark.mjs --work /work/bench --rescore

# Evaluate one result directly (browser + visual judge)
node benchmark/evaluate.mjs --slug glm-5.4

# Run only the visual judge against existing frames
node benchmark/visual-judge.mjs --slug glm-5.4

# Rebuild leaderboard data and website copies without running anything
node benchmark/publish.mjs --threadrun /work/threadrun
```

Runner behavior:

1. Skips already scored runs; adopts a complete game already under `$BENCH_WORK_DIR/runs/<slug>/index.html`; otherwise invokes `opencode run` for the entry.
2. Tracks metered session cost in the local OpenCode database plus OpenCode Go rolling/weekly usage. It stops at `$5.00` or the allowance stop guard, and records the reason, tokens and spend in metadata.
3. Copies the deliverable to `results/<slug>/` (excluding `node_modules` and caches), runs `benchmark/evaluate.mjs`, then updates `data/agents.*`, README tables and the Threadrun copies via `benchmark/publish.mjs`.

Useful environment variables: `BENCH_WORK_DIR`, `OPENCODE_BIN`, `PLAYWRIGHT_MODULE`, `CHROMIUM_PATH`, `VISUAL_JUDGE_MODEL` (default `opencode/muse-ember-1.1-free`, a free vision route; evaluator time is outside the agent budget), `THREADRUN_DIR`, `BENCH_MAX_ATTEMPTS`, `OPENCODE_DB`, `OPENCODE_AUTH_FILE`.

## Add or change a proposed model

1. Add its factual profile to `profiles` in [`benchmark/models.json`](benchmark/models.json): creator, parameters, architecture, context, output, release, license, input modalities, pricing, source URLs. Use vendor documentation or model cards — do not guess.
2. Add a run entry with unique `slug`, `profile`, `agent`, `run`, `modelId`, `date`, summary and `"proposed": true`. Use `"freeRoute": true` only when the provider route is genuinely free, and record any provider-specific `variant` or `agentNote` for transparency.
3. Run `node benchmark/run-benchmark.mjs --work /work/bench --only <slug>`. The runner will enforce the budget/allowance guard and produce `results/<slug>/` with evaluation evidence.
4. Run `node benchmark/publish.mjs --threadrun /work/threadrun`, verify both sites, commit and open a PR with the evaluation result and exact spend.

Proposed entries must end with a playable game and automated score. If a model fails to produce a usable standalone `index.html`, the runner records a failed status with the log path; do not invent a result or score.

## Evaluation and scoring changes

- Runtime probe: `benchmark/evaluate.mjs` loads `results/<slug>/index.html` via `file://`, starts a race, holds throttle and steering, checks mobile 390×844 and Web Audio, writes frames and calls `benchmark/visual-judge.mjs`.
- Visual audit: `muse-ember-1.1-free` reviews `menu.png`, `race-start.png`, `gameplay.png`, close-up car crops `car-a.png`/`car-b.png`, `steer-right.png` and `mobile.png`; its JSON verdict is stored in `evaluation/visual-judge.json`. It can cap builds with broken cars, wrong wheel rotation/steering, no throttle motion, a car deep off-road, or mismatched menu/race visuals.
- Deterministic scoring: `benchmark/scoring.mjs` maps static/runtime/vision evidence to the eight rubric dimensions, caps and penalties in `benchmark/rubric.md`.
- After changing scoring, run `node benchmark/run-benchmark.mjs --work /work/bench --rescore` for all runs; never edit a published score by hand.

## Website and Threadrun sync

- Drive2000 landing: `index.html`, `assets/benchmark.js`, `assets/benchmark.css`, generated `data/agents.js`.
- Threadrun benchmark page: `/work/threadrun/site/benchmark.html`, `site/benchmark.css`, `site/benchmark/leaderboard.js`, generated `site/benchmark/data.js`, `site/benchmark/results/*.html`, `site/benchmark/shots/*.png`.
- `node benchmark/publish.mjs --threadrun /work/threadrun` regenerates data, README tables, playable copies, screenshots and model specs. Do not hand-edit those generated copies.
- Run the Threadrun checks before committing site changes: `cd /work/threadrun && python3 scripts/docs.py && python3 scripts/check_site.py`. Verify desktop 1440×900 and mobile 390×844. Only site files should change — do not bump the app version or trigger release/images workflows for benchmark/site work.
- Commit with a clear message and push each repo only when the change is complete.

## Pull request checklist

- [ ] `opencode` harness and run conditions unchanged for existing entries; new runs enforced by budget and allowance guards.
- [ ] No API keys, auth files, credentials or generated caches in the diff.
- [ ] `results/<slug>/` has standalone `index.html`, source, README, screenshot, `metadata.json`, `evaluation/evaluation.json`, evidence frames and `visual-judge.json` (or a documented failure).
- [ ] `node --check benchmark/*.mjs assets/benchmark.js` passes.
- [ ] `python3 /work/threadrun/scripts/docs.py && python3 /work/threadrun/scripts/check_site.py` passes for site syncs.
- [ ] All proposed runs are either completed with a score or honestly reported as failed/paused with the budget/allowance reason.
- [ ] No manual score edits and no real manufacturer branding in results.
