# AGENTS.md — Route 2000 benchmark

This repository is the public Route 2000 AI-agent game-building benchmark. One prompt asks a model to build a complete, offline 3D racing game; every delivered game is published playable and evaluated automatically. The site is also synced into the Threadrun website.

## End goal (definition of done)

- Every proposed model in `benchmark/models.json` has a **playable** standalone result under `results/<slug>/index.html`.
- Every result, including the preserved baseline `deepseek-v4.1-flash-1214`, has a fresh automated report at `results/<slug>/evaluation/evaluation.json` with a score out of 100 and evidence screenshots.
- `data/agents.json` / `data/agents.js` and the Threadrun page (`site/benchmark.html`, `site/benchmark/data.js`, playable copies and screenshots) list all runs, scores, creators and model specifications.
- Every run and page explicitly records the harness as **`opencode`**.
- Both sites build/check cleanly and the changes are committed and pushed. Nothing asks the visitor to review, score or run a model.

## Core files

| Path | Job |
| --- | --- |
| `benchmark/prompt.md` | Fixed benchmark brief (v1) given to every model. Do not change mid-benchmark. |
| `benchmark/rubric.md` | Public 100-point rubric and automatic caps. Keep in sync with `scoring.mjs`. |
| `benchmark/models.json` | Source of truth: harness, proposed runs, model specs, creator, pricing, source links. |
| `benchmark/run-benchmark.mjs` | Sequential orchestrator: agent → adopt deliverable → evaluate → metadata → publish. |
| `benchmark/scoring.mjs` | Deterministic static + runtime scoring checks and rubric mapping. |
| `benchmark/evaluate.mjs` | Headless Chromium evaluator. Opens `file://`, starts/drives a race, probes audio/mobile/source, writes report and screenshots, then invokes the vision judge. |
| `benchmark/visual-judge.mjs` | Sends menu/race/steer/mobile frames to an independent vision-language model (`muse-ember-1.1-free` via `opencode`) for a strict JSON visual verdict. |
| `benchmark/publish.mjs` | Generates `data/agents.*`, README tables, and syncs playable builds/data into Threadrun. |
| `benchmark/register.mjs` | Legacy helper for manually registering a result; the automated publisher is authoritative. |
| `results/<slug>/` | One self-contained run: `index.html`, source, README, screenshot, `metadata.json`, `evaluation/`. |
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

## Rule 1b: budgets and allowance guards are hard limits

- Every agent run is capped at **$5.00 of model API spend** across all attempts. `benchmark/run-benchmark.mjs` meters OpenCode session cost from the local OpenCode database and stops the process at the cap.
- OpenCode Go paid models share a monthly allowance. The public limits are a 5-hour rolling window of 20% of the monthly allowance, a weekly limit of 50% resetting Monday 00:00 UTC, and a monthly limit of 100%. Paid runs start only below 70% rolling and 40% weekly; in-run guards stop at 85% rolling or 48% weekly. Free routes (`-free`) are exempt. See `benchmark/budget.mjs` and `benchmark/usage.mjs`.
- Never print, log, paste or commit API keys, auth files or tokens. Read credentials inside scripts only.
- If a run is paused by budget or allowance guards, leave it pending and report the reason. Never bypass the guard. Check `node benchmark/usage.mjs` before starting paid work.
- The exact constraints must stay visible on the Drive2000 landing and Threadrun benchmark page, and in `CONTRIBUTING.md`.

## Rule 2: harness is always `opencode`

Every run is executed headlessly through the `opencode` CLI (`opencode run --model <modelId> --dir <dir> --auto ...`) with the same benchmark prompt and uniform harness notes. Record `harness: "opencode"` in `metadata.json`, `data/agents.*`, the landing pages and model specs. Do not attribute agent execution to another harness.

## Rule 3: automated evaluation only

- No human review or manual scoring is part of the pipeline. Scores come only from `benchmark/evaluate.mjs` via `benchmark/scoring.mjs`, with a mandatory vision-model audit from `benchmark/visual-judge.mjs`.
- Scoring must stay fair and reproducible: it uses the delivered `results/<slug>/index.html`, browser evidence, screenshots, source inspection and the independent vision judge (`opencode/muse-ember-1.1-free`, not one of the benchmarked models). Do not hand-edit a score or an `evaluation.json` number. Change scoring logic in `scoring.mjs`, document it in `rubric.md`, then rescore all runs.
- Hard caps in the rubric: non-runnable `file://` result max 40; runtime network max 35; non-inline/non-standalone result max 60; no touch controls max 80; no start control detected max 70; vision audit not a recognizable racer max 40; no throttle motion max 60; broken vehicle geometry max 70; wrong wheel-roll direction max 70; implausible wheels/steering max 72/68; mismatched menu/race visuals max 76 and -4; car off-road after straight throttle -4. Runtime page/console errors carry a penalty.
- Evaluator outputs: `evaluation/evaluation.json`, `evaluation/menu.png`, `evaluation/race-start.png`, `evaluation/gameplay.png`, `evaluation/motion.png`, `evaluation/car-a.png`, `evaluation/car-b.png`, `evaluation/steer-right.png`, `evaluation/mobile.png`, `evaluation/visual-judge.json`. The judge runs after Chromium closes, through the `opencode` CLI; never run it in parallel with an agent or browser. If the judge is unavailable the evaluator retries, records the error and falls back to its visual heuristic.
- A result is only publishable/completed once its evaluation exists and a score has been written.

## Rule 4: preserve the benchmark

- Baseline `results/deepseek-v4.1-flash-1214/` is the original run 1214. Keep it; evaluate and publish it like every other run.
- All models get the same `benchmark/prompt.md`, fresh workspace, no seed repository and the opencode harness. Harness notes are operational and never change the task.
- Every proposed run (the five entries with `"proposed": true`) must end as `completed` with a playable game and score. If an agent exits without delivering a usable `index.html`, the runner retries up to 2 attempts; if a model still fails, report it honestly rather than inventing a result.
- Model facts (creator, parameters, context, release, license, pricing, source URLs) live in `benchmark/models.json`; use vendor docs/model cards and keep sources attached. Do not invent specs.
- Original game names only. The evaluator flags visible real manufacturer branding; do not add trademarks to results.

## Commands

### Run the benchmark (sequential, resumable)

```bash
# List configured runs and model IDs
node benchmark/run-benchmark.mjs --work /work/bench --list
node benchmark/usage.mjs

# Run every incomplete proposed model one by one, evaluate and publish each
BENCH_WORK_DIR=/work/bench node benchmark/run-benchmark.mjs

# Run only selected slugs
node benchmark/run-benchmark.mjs --work /work/bench --only glm-5.4,subq-savant-1.4

# Evaluate/re-evaluate existing results without running agents
node benchmark/run-benchmark.mjs --work /work/bench --rescore --only deepseek-v4.1-flash-1214

# Evaluate one result directly (browser + vision judge)
node benchmark/evaluate.mjs --slug deepseek-v4.1-flash-1214

# Run only the vision judge against existing evaluation frames
node benchmark/visual-judge.mjs --slug mimo-v2.6-pro

# Debug without the vision judge (not for published scores)
node benchmark/evaluate.mjs --slug mimo-v2.6-pro --no-judge

# Rebuild leaderboards and Threadrun copies only
node benchmark/publish.mjs --threadrun /work/threadrun
```

Runner behavior: completed and evaluated results are skipped automatically; complete deliverables already in `/work/bench/runs/<slug>/` are adopted; missing runs are launched one at a time; `--rescore` re-evaluates existing games without rerunning agents; `--skip-evaluate` copies without scoring; `--no-publish` skips site sync.

Useful env vars: `BENCH_WORK_DIR`, `OPENCODE_BIN`, `PLAYWRIGHT_MODULE` (default `/opt/toolchains/browser/app/node_modules/playwright`), `CHROMIUM_PATH` (default `/opt/toolchains/browser/browsers/chromium-1187/chrome-linux/chrome`), `VISUAL_JUDGE_MODEL` (default `opencode/muse-ember-1.1-free`), `THREADRUN_DIR` (default `/work/threadrun`), `BENCH_MAX_ATTEMPTS`.

### Add or change a proposed model

1. Add/update its profile and run entry in `benchmark/models.json` (unique slug; `profile`, `agent`, `run`, `modelId`, date, summary; `proposed: true` for new agents; baseline uses `existing: true`).
2. Run `node benchmark/run-benchmark.mjs --work /work/bench --only <slug>`.
3. Ensure `results/<slug>/index.html` plus source/README are present, evaluation has a score, and `publish.mjs` lists it as completed.

### Website / Threadrun sync

- Drive2000 landing reads `data/agents.js` generated by the publisher; `assets/benchmark.js` renders the leaderboard and model cards. Keep copy aligned with automated evaluation and the `opencode` harness.
- Threadrun files involved: `/work/threadrun/site/benchmark.html`, `site/benchmark.css`, `site/benchmark/leaderboard.js`, generated `site/benchmark/data.js`, playable games in `site/benchmark/results/<slug>.html` and screenshots in `site/benchmark/shots/`. The old baseline URL `site/benchmark/route2000.html` is kept in sync.
- Publisher also writes `site/benchmark/data.js`; the renderer in `leaderboard.js` renders rows and model cards. Do not replace those with hand-coded rows.
- Threadrun repo rules are in `/work/threadrun/AGENTS.md`. For website-only changes: run `python3 scripts/docs.py` if docs change, then `python3 scripts/check_site.py`; verify pages at 1440×900 and 390×844 in headless Chromium; commit and push to `main`; only `pages.yml` should run. **Do not trigger images/release workflows or bump the app version for site-only changes.**
- If an external link is added in `site/benchmark.html`, `check_site.py` requires the target to exist under `site/`.

### Verification before finishing

1. `node benchmark/run-benchmark.mjs --work /work/bench --list` — all proposed runs present.
2. All `results/<slug>/evaluation/evaluation.json` exist and `data/agents.json` shows `counts.proposedComplete === counts.proposed`.
3. Manually inspect the generated leaderboard/model sections in a browser (or use Playwright) at desktop and mobile widths; every Play link resolves; no stale “Not scored / Awaiting review” text.
4. `python3 /work/threadrun/scripts/docs.py` (if docs changed) and `python3 /work/threadrun/scripts/check_site.py` pass.
5. `node --check benchmark/*.mjs assets/benchmark.js` passes.
6. Keep `CONTRIBUTING.md` and the visible run-conditions sections in sync with `benchmark/models.json` (`constraints`) and `benchmark/budget.mjs`.
7. Commit in each repo when appropriate. Drive2000 push updates its GitHub Pages; Threadrun push to `main` triggers only `pages.yml` (verify with `gh run list` / `gh run watch`). Never force-push.
