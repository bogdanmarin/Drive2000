# AGENTS.md — Route 2000 benchmark

This repository is the public Route 2000 AI-agent game-building benchmark. One **v2** prompt asks a coding model on a free or paid OpenCode route to build a complete, offline 3D racing game with complete cars, finished shaders and grounded objects; every delivered game is published playable (scored benchmark build plus optional after-fix build) and evaluated strictly and automatically. The site is also synced into the Threadrun website.

## End goal (definition of done)

- Every active model in `benchmark/models.json` (free and paid routes) has a playable standalone result under `results/<slug>/index.html` (or is honestly recorded as paused/failed with the budget/rate-limit/provider-interruption reason).
- Every completed result has a fresh automated report at `results/<slug>/evaluation/evaluation.json` with a score out of 100, evidence screenshots and a strict vision verdict.
- Legacy v1 results are removed from the repository and both sites; active paid models run under the same $5.00 per-run cap.
- Where a result has an after-fix playable build, it is stored separately as `results/<slug>/fixed.html` and linked beside the scored benchmark build; it never replaces or changes the benchmark score.
- `data/agents.json` / `data/agents.js` and the Threadrun page (`site/benchmark.html`, `site/benchmark/data.js`, playable copies and screenshots) list all runs, scores, creators and model specifications.
- Every run and page explicitly records the harness as **`opencode`**.
- Both sites build/check cleanly and the changes are committed and pushed. Nothing asks the visitor to review, score or run a model.

## Core files

| Path | Job |
| --- | --- |
| `benchmark/prompt.md` | Fixed benchmark brief (v2) given to every model. Do not change mid-benchmark; version any future revision and rerun all models. |
| `benchmark/rubric.md` | Public 100-point rubric and automatic caps. Keep in sync with `scoring.mjs`. |
| `benchmark/models.json` | Source of truth: harness, proposed runs, model specs, creator, pricing, source links. |
| `benchmark/run-benchmark.mjs` | Sequential orchestrator: agent → adopt deliverable → evaluate → metadata → publish. |
| `benchmark/scoring.mjs` | Deterministic static + runtime scoring checks and rubric mapping. |
| `benchmark/evaluate.mjs` | Headless Chromium evaluator. Opens `file://`, starts/drives a race, probes audio/mobile/source, writes report and screenshots, then invokes the vision judge. |
| `benchmark/visual-judge.mjs` | Sends menu/race/steer/mobile frames to an independent vision-language model (`muse-ember-1.1-free` via `opencode`) for a strict JSON visual verdict. |
| `benchmark/publish.mjs` | Generates `data/agents.*`, README tables, readable `evaluation.html` reports from `evaluation.json`, and syncs playable builds/data/evaluation pages into Threadrun. |
| `results/<slug>/` | One self-contained run: `index.html` (scored benchmark), optional `fixed.html` (after-fix play), source, README, screenshot, `metadata.json`, `evaluation/`. |
| `index.html`, `assets/benchmark.*` | Drive2000 landing page (leaderboard + model cards). |
| `AGENTS.md` | This file. |

Do not hand-edit generated outputs when the publisher will overwrite them: `data/agents.*`, README between `LEADERBOARD`/`MODELS` markers, and the Threadrun copies of playable results, screenshots and `benchmark/data.js`.

## Rule 1: one thing at a time on this machine

The workspace has a **2 GB memory cgroup**, 2 CPUs and a small `/tmp`.

- Run agents **one at a time**, never concurrently. The runner enforces a lock and runs evaluators only after the agent has exited.
- Keep the benchmark work directory on real disk: `BENCH_WORK_DIR=/work/bench` (not `/tmp`).
- Each agent gets `TMPDIR=/work/bench/tmp/<slug>`; Chromium is launched separately with SwiftShader and `--disable-dev-shm-usage`.
- If a run is killed for memory (`exit 137`), let the runner finish or resume. Do not launch extra browsers, parallel agents or another runner while it is active.
- Check the runner/memory before acting:
  ```bash
  node benchmark/run-benchmark.mjs --work /work/bench --list
  cat /sys/fs/cgroup/memory.current; cat /sys/fs/cgroup/memory.max
  tail -f /work/bench/logs/<slug>.log
  ```
- A runner lock lives at `/work/bench/runner.lock`. Use `--force-lock` only after confirming the recorded PID is gone.

## Rule 1b: rate limits, budgets and paid-route guards are hard limits

- Active runs include **free and paid OpenCode routes**. Free routes record $0 API spend; paid routes are metered and must stop at the **$5.00** per-run cap.
- Every agent run has a **$5.00 safety cap** tracked from local OpenCode session history; this is a guard, not a spend target.
- OpenCode Console sets **unpublished daily request limits** for free models; SubQ Savant 1.4 Free has its own daily limit. The runner enforces one agent at a time, one free-route attempt per model per UTC day, stops immediately on HTTP 429 / `FreeUsageLimitError` / free usage limit for free routes, records the reason and pauses all remaining free routes until the next UTC reset. Never bypass this by retrying the same day, switching a free route to a paid fallback, or rotating accounts/keys.
- Paid models are explicit scheduled entries (for example `openrouter/anthropic/claude-opus-5.6` with `"freeRoute": false`), metered from local session cost and stopped at the $5.00 cap. They are never started as an automatic fallback for a free route.
- Never print, log, paste or commit API keys, auth files or tokens. Read credentials inside scripts only.
- If a free run is paused by a free-tier limit, leave remaining free routes pending/paused and report the reason and reset time; paid entries are independent scheduled runs under the cap.
- An agent attempt interrupted before the 40-minute or $5.00 limit by a provider/content-filter or upstream error, or another non-guard nonzero exit, is archived and **never published or scored as a finished result**. Paid routes get up to two clean retries within the remaining $5.00 cap (`interruptionRetries`, default 2); free routes do not retry the same day—record interrupted/paused and wait for the UTC reset. A run that reaches the wall-clock timeout is completed/scored normally if it left a valid deliverable. Record interrupted attempts and archive paths in metadata.
- The exact free-tier guard and budget constraints must stay visible on the Drive2000 landing, the Threadrun benchmark page, `README.md` and `CONTRIBUTING.md`.

## Rule 2: harness is always `opencode`

Every run is executed headlessly through the `opencode` CLI (`opencode run --model <modelId> --dir <dir> --auto ...`) with the same benchmark prompt and uniform harness notes. Record `harness: "opencode"` in `metadata.json`, `data/agents.*`, the landing pages and model specs. Do not attribute agent execution to another harness.

## Rule 3: automated evaluation only

- No human review or manual scoring is part of the pipeline. Scores come only from `benchmark/evaluate.mjs` via `benchmark/scoring.mjs`, with a mandatory vision-model audit from `benchmark/visual-judge.mjs`.
- Scoring must stay fair and reproducible: it uses the delivered `results/<slug>/index.html`, browser evidence, screenshots, source inspection and the independent vision judge (`opencode/muse-ember-1.1-free`, not one of the benchmarked models). Do not hand-edit a score or an `evaluation.json` number. Change scoring logic in `scoring.mjs`, document it in `rubric.md`, then rescore all runs.
- Strict v2 caps in the rubric: non-runnable `file://` max 40; runtime network max 35; non-inline/non-standalone max 60; no touch controls max 80; no start control detected max 70; race never reaches live driving after countdown or runtime errors occur after starting the race max 50; visual audit unavailable (fallback only) max 55; vision audit not a recognizable racer max 40; gameplay/camera not functional max 50; camera/scene not sensible max 55; no throttle motion max 55; vehicle geometry/proportions broken max 60; **incomplete car body (missing roof/glass/panels/wheels/detached parts) max 55**; **incomplete/placeholder shaders/materials max 60**; **incomplete/floating/torn objects max 55**; **wrong wheel rotation axis/roll direction/frozen wheels max 50**; implausible wheel steering max 55; broken steering response max 55; menu/race mismatch max 70 and -4; car off-road at throttle -4; graphics ≤3 max 60; vehicle detail ≤3 max 58; scene quality ≤3 max 65; UI quality ≤3 max 75. Runtime page/console errors subtract up to 15 after caps.
- Evaluator outputs v2: `evaluation/evaluation.json`, `evaluation/menu.png`, `evaluation/race-start.png`, `evaluation/gameplay.png`, `evaluation/motion.png` (later under throttle), `evaluation/drive-later.png` (late extended-throttle frame), `evaluation/car-a.png`, `evaluation/car-b.png`, `evaluation/steer-right.png`, `evaluation/mobile.png`, `evaluation/visual-judge.json`. The evaluator waits for rendered menu frames and retries transiently featureless captures; fixed-probe late/steering off-road frames are identified to the judge and are not a defect by themselves. The publisher renders a readable `results/<slug>/evaluation.html` directly from `evaluation.json` (score table, caps, probe signals, visual audit, evidence frames and raw JSON); do not hand-edit it. The judge (`opencode/muse-ember-1.1-free`, `route2000-visual-judge-v3`, one audit per result, 300-second timeout, no retries; rescoring reuses the recorded audit only for the same game file, prompt version and frame set unless `--fresh-judge` is passed) runs after Chromium closes through the `opencode` CLI; never run it in parallel with an agent or browser. On free-tier limits, record `rateLimited` and pause rather than retrying into the cap; if unavailable, record the error and fall back to the visual heuristic.
- A result is only publishable/completed once its evaluation exists and a score has been written.

## Rule 4: preserve the benchmark

- Legacy v1 results are removed from the repository, profiles, site rows and public Threadrun copies.
- All active models, free and paid, get the same `benchmark/prompt.md` v2, fresh workspace, no seed repository and the opencode harness. Harness notes are operational and never change the task.
- Active runs are the entries with `"proposed": true` (free routes with `"freeRoute": true`, paid entries with `"freeRoute": false`). Each must end as `completed` with a playable game and score, or honestly paused/failed with the rate-limit or budget reason. Never invent a result. Free routes never get more than one attempt per model within the same UTC day. Provider-interrupted attempts are archived, not scored; paid routes retry up to twice within the remaining cap, free routes wait for the UTC reset.
- The free-tier guard pauses free routes without retrying when OpenCode returns 429 / `FreeUsageLimitError`; resume remaining free routes after the UTC day resets. Paid entries run independently under the $5.00 cap.
- Keep after-fix playable builds as separate `results/<slug>/fixed.html` files with notes in `metadata.json`; never edit the scored `index.html` or `evaluation.json` to ship a fix.
- Model facts (creator, parameters, context, release, license, pricing, source URLs) live in `benchmark/models.json`; use vendor docs/model cards and keep sources attached. Undisclosed stealth models are marked undisclosed, not guessed.
- Original game names only. The evaluator flags visible real manufacturer branding; do not add trademarks to results.

## Commands

### Run the benchmark (sequential, resumable)

```bash
# List configured runs and model IDs
node benchmark/run-benchmark.mjs --work /work/bench --list

# Run every incomplete model one by one, evaluate and publish each
BENCH_WORK_DIR=/work/bench node benchmark/run-benchmark.mjs

# Run only selected slugs
node benchmark/run-benchmark.mjs --work /work/bench --only big-pickle,subq-savant-1.4-free

# Evaluate/re-evaluate existing results without running agents
node benchmark/run-benchmark.mjs --work /work/bench --rescore --only big-pickle

# Evaluate one result directly (browser + vision judge)
node benchmark/evaluate.mjs --slug big-pickle

# Run only the vision judge against existing evaluation frames
node benchmark/visual-judge.mjs --slug big-pickle

# Debug without the vision judge (not for published scores)
node benchmark/evaluate.mjs --slug big-pickle --no-judge

# Rebuild leaderboards and Threadrun copies only
node benchmark/publish.mjs --threadrun /work/threadrun
```

Runner behavior: completed and evaluated results are skipped automatically; complete deliverables already in `/work/bench/runs/<slug>/` are adopted; missing runs are launched one at a time; `--rescore` re-evaluates existing games without rerunning agents; `--skip-evaluate` copies without scoring; `--no-publish` skips site sync. Provider/content-filter or upstream interruptions before timeout/budget are archived under `/work/bench/archive/<slug>/` and never scored; paid routes get up to two clean retries within the remaining cap, free routes wait for UTC reset. Free-route state is kept in `/work/bench/free-tier-state.json`; one attempt per free model per UTC day and stop-on-rate-limit are enforced across restarts; paid entries are metered and stopped at the $5.00 cap without blocking independent paid runs when free routes pause.

Useful env vars: `BENCH_WORK_DIR`, `OPENCODE_BIN`, `PLAYWRIGHT_MODULE` (default `/opt/toolchains/browser/app/node_modules/playwright`), `CHROMIUM_PATH` (default `/opt/toolchains/browser/browsers/chromium-1187/chrome-linux/chrome`), `VISUAL_JUDGE_MODEL` (default `opencode/muse-ember-1.1-free`), `THREADRUN_DIR` (default `/work/threadrun`), `BENCH_MAX_ATTEMPTS`, `BENCH_INTERRUPTION_RETRIES`.

### Add or change a proposed model

1. Add/update its profile and run entry in `benchmark/models.json` (unique slug; `profile`, `agent`, `run`, `modelId`, date, summary, `"proposed": true`). Set `"freeRoute": true` only for genuine free OpenCode routes; set `"freeRoute": false` and `"paid": true` for billed routes such as `openrouter/anthropic/claude-opus-5.6`.
2. Run `node benchmark/run-benchmark.mjs --work /work/bench --only <slug>`.
3. Ensure `results/<slug>/index.html` plus source/README are present, evaluation has a score, and `publish.mjs` lists it as completed; optional after-fix build `results/<slug>/fixed.html` is linked separately.

### Website / Threadrun sync

- Drive2000 landing reads `data/agents.js` generated by the publisher; `assets/benchmark.js` renders the leaderboard and model cards. Keep copy aligned with automated evaluation and the `opencode` harness.
- Threadrun files involved: `/work/threadrun/site/benchmark.html`, `site/benchmark.css`, `site/benchmark/leaderboard.js`, generated `site/benchmark/data.js`, playable games in `site/benchmark/results/<slug>.html`, readable reports in `site/benchmark/results/<slug>-evaluation.html`, evidence assets in `site/benchmark/evaluations/<slug>/`, and screenshots in `site/benchmark/shots/`. Publisher prunes stale copies; legacy paid baseline URLs are removed.
- Publisher also writes `site/benchmark/data.js`; the renderer in `leaderboard.js` renders rows and model cards. Do not replace those with hand-coded rows.
- Threadrun repo rules are in `/work/threadrun/AGENTS.md`. For website-only changes: run `python3 scripts/docs.py` if docs change, then `python3 scripts/check_site.py`; verify pages at 1440×900 and 390×844 in headless Chromium; commit and push to `main`; only `pages.yml` should run. **Do not trigger images/release workflows or bump the app version for site-only changes.**
- If an external link is added in `site/benchmark.html`, `check_site.py` requires the target to exist under `site/`.

### Verification before finishing

1. `node benchmark/run-benchmark.mjs --work /work/bench --list` — all proposed runs present.
2. All `results/<slug>/evaluation/evaluation.json` exist, each completed run has a generated `results/<slug>/evaluation.html` and matching Threadrun report, and `data/agents.json` shows `counts.proposedComplete === counts.proposed`.
3. Manually inspect the generated leaderboard/model sections in a browser (or use Playwright) at desktop and mobile widths; every Play link resolves; no stale “Not scored / Awaiting review” text.
4. `python3 /work/threadrun/scripts/docs.py` (if docs changed) and `python3 /work/threadrun/scripts/check_site.py` pass.
5. `node --check benchmark/*.mjs assets/benchmark.js` passes.
6. Keep `CONTRIBUTING.md` and the visible run-conditions sections in sync with `benchmark/models.json` (`constraints`) and `benchmark/budget.mjs`.
7. Commit in each repo when appropriate. Drive2000 push updates its GitHub Pages; Threadrun push to `main` triggers only `pages.yml` (verify with `gh run list` / `gh run watch`). Never force-push.
