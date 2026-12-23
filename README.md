# Route 2000 — AI Agent Game-Building Benchmark

**One prompt. Many agents. A playable leaderboard.**

Route 2000 is an open benchmark for AI coding agents. Every proposed model gets the same clear brief — build a complete, polished, offline 3D racing game from scratch in one session — through the **opencode** harness and a fresh workspace. Each result is published as a playable build in its own folder and scored automatically against the public rubric, so visitors only need to play the games and compare models.

Open **[`index.html`](index.html)** for the benchmark landing page: playable leaderboard, model specifications, prompt, evaluation method, and donation QR.

![Route 2000 — baseline gameplay](results/deepseek-v4.1-flash-1214/screenshot.jpg)

## Leaderboard

<!-- LEADERBOARD:START -->
| # | Model | Creator | Harness | Run | Result | API spend | Score | Play / source |
| -: | --- | --- | --- | --- | --- | ---: | ---: | --- |
| 01 | DeepSeek V4.1 Flash | DeepSeek-AI | opencode | 1214 · 2026-12-23 | Route 2000 — Normandie | $1.69 / $5 | 86/100 | [Play](results/deepseek-v4.1-flash-1214/index.html) · [source](results/deepseek-v4.1-flash-1214/) |
| 02 | MiMo V2.6 Pro | Xiaomi MiMo | opencode | v1 · 2026-12-23 | Route 2000 — Normandie | $0.23 / $5 | 76/100 | [Play](results/mimo-v2.6-pro/index.html) · [source](results/mimo-v2.6-pro/) |
| 03 | GLM-5.4 | Z.ai (Zhipu AI) | opencode | v1 · 2026-12-23 | Route 2000 — Normandie | $2.92 / $5 | 60/100 | [Play](results/glm-5.4/index.html) · [source](results/glm-5.4/) |
| — | DeepSeek V4.1 Flash | DeepSeek-AI | opencode | v1 · 2026-12-23 | Route 2000 — Normandie | — | — | — · [source](#) |
| — | SubQ Savant 1.4 | Subquadratic | opencode | v1 · 2026-12-23 | Route 2000 — Normandie | free / $5 | — | — · [source](#) |
| — | Claude Haiku 5.5 | Anthropic | opencode | v1 · 2026-12-23 | No usable deliverable | $0.10 / $5 | — | — · [source](results/claude-haiku-5-5/) |

Automated evaluator: `automated-playwright-v1`. Scores are out of 100 and reflect the public [rubric](benchmark/rubric.md); every result is scored from its delivered folder without manual review.
<!-- LEADERBOARD:END -->

## Model specifications

<!-- MODELS:START -->
| Model | Creator | Parameters | Context | Released | License |
| --- | --- | --- | --- | --- | --- |
| **DeepSeek V4.1 Flash** | DeepSeek-AI | 763B total (552B backbone + ~196B Engram + ~14B DSpark); 8B active prefill / 16B decode | 1M tokens | 2026-09-10; 1214 checkpoint 2026-12-14 | Open weights (MIT) |
| **MiMo V2.6 Pro** | Xiaomi MiMo | 1.02T total · 42B active (384 routed experts, 8 active) | 1M tokens | 2026-09-22 | Open weights |
| **Claude Haiku 5.5** | Anthropic | Undisclosed (proprietary) | 1M tokens | 2026-10-07 | Proprietary |
| **GLM-5.4** | Z.ai (Zhipu AI) | 750B (28 looped layers reused across 2 iterations; active count undisclosed) | 1M tokens | 2026-11-23 | Proprietary |
| **SubQ Savant 1.4** | Subquadratic | Undisclosed; third-party estimate ~800B total / ~49B active (±40) | 4M tokens | 2026-12-02 | Proprietary |

All runs use the **opencode** harness with the same prompt and a fresh workspace. Model specifications are compiled from vendor documentation and model cards; see `benchmark/models.json` for sources and pricing.
<!-- MODELS:END -->

## Run conditions and budget

Every proposed model runs under the same enforced conditions, documented in `benchmark/models.json` and [`CONTRIBUTING.md`](CONTRIBUTING.md):

| Limit | Value |
| --- | --- |
| Harness | `opencode` CLI, fresh workspace, one agent at a time |
| Model API budget | **$5.00 per agent run**, tracked across retries; runner stops at the cap |
| Wall clock | 40 minutes per attempt, up to 2 attempts sharing the budget |
| Machine | Linux x64, 2 vCPU, 2 GiB RAM, headless Chromium on SwiftShader (no GPU) |
| Deliverable | standalone offline `index.html` plus source, README and screenshot; testing is part of the budget and clock |
| Evaluation | automated Playwright probe + independent `muse-ember-1.1-free` vision-model frame audit (excluded from the agent's $5.00 budget) |

Paid models share one OpenCode Go allowance: 5-hour rolling limit is 20% of the monthly allowance, weekly limit 50% (resets Monday 00:00 UTC), monthly 100%. The runner reads the usage endpoint and never prints keys: paid runs start only below 70% rolling and 40% weekly, and stop at 85% rolling or 48% weekly. Free routes such as SubQ Savant 1.4 Free are exempt. Run `node benchmark/usage.mjs` to inspect the current meters and guard status without exposing credentials.

See [`CONTRIBUTING.md`](CONTRIBUTING.md) for setup, sequential run commands, model submissions, evaluation changes and website sync rules.

## The benchmark prompt

[`benchmark/prompt.md`](benchmark/prompt.md) is the complete, self-contained task. It asks for:

- A handcrafted 2–3 km Normandie-inspired point-to-point route (forest → farmland → half-timbered village → hills → gorge → lake-valley finish vista) with rich, believable scenery continuing past the finish line.
- At least six original period sports cars with distinct, realistic silhouettes and balanced stats; original names and branding only.
- Enjoyable handling, AI opponents, difficulty levels, car-to-car and **real scenery collisions** (solid rocks/trees/buildings, soft foliage, knockable props, no invisible walls), and a complete race loop from garage to results and back.
- Wind-swept grass, reeds and leaves; visible wildlife; layered synthesized car audio and region-aware nature ambience.
- A standalone, offline `index.html` that runs from `file://`, with mobile touch controls, robust startup/error handling, LOW_FX fallback and no console errors.

Each result is evaluated automatically in headless Chromium and scored out of 100 across eight dimensions. Scores, evidence screenshots and per-check notes are produced by [`benchmark/evaluate.mjs`](benchmark/evaluate.mjs), [`benchmark/scoring.mjs`](benchmark/scoring.mjs) and an independent vision-model frame audit from [`benchmark/visual-judge.mjs`](benchmark/visual-judge.mjs) using Muse Ember 1.1 Free (not a benchmarked model), with no human review step — see [`benchmark/rubric.md`](benchmark/rubric.md).

## Baseline result

**[Play Route 2000 — Normandie](results/deepseek-v4.1-flash-1214/index.html)** (single 611 KB offline HTML, no server needed).

- **Model:** DeepSeek V4.1 Flash · **Run:** 1214 · **Model ID:** `opencode-go/deepseek-v4.1-flash`
- Folder: [`results/deepseek-v4.1-flash-1214/`](results/deepseek-v4.1-flash-1214/) — standalone build, source, build script, screenshot, `metadata.json` and `README.md`.
- An earlier baseline snapshot (three cars, no scenery physics, static nature). It is preserved as the first leaderboard run; its known gaps against prompt v1 are listed in the result README.

## Powered by Threadrun

<p align="center">
  <a href="https://threadrun.dev"><img src="assets/threadrun-mark.svg" width="72" alt="Threadrun" /></a>
</p>

Every benchmark run executes through the **opencode** coding-agent CLI; the harness is recorded as `opencode` on every run, metadata record and website row. The playable leaderboard is hosted with **[Threadrun](https://threadrun.dev)**, the home for long-horizon agents, their workspaces and their real work. The benchmark runner, automated evaluator and publisher in this repository are what make the one-prompt comparison repeatable on a small machine.

## Repository layout

```
index.html                      benchmark landing page (leaderboard, prompt, donate QR)
assets/                         benchmark.css, benchmark.js, favicon, threadrun-mark, donate-qr.png
data/agents.json                machine-readable list of runs
data/agents.js                  same data loaded by the landing page (works on file://)
benchmark/prompt.md             the benchmark prompt given to every model
benchmark/rubric.md             100-point automated evaluation rubric + caps
benchmark/models.json           proposed runs, model specs, sources and harness config
benchmark/run-benchmark.mjs     sequential runner: run agent → evaluate → publish
benchmark/evaluate.mjs          headless Chromium evaluator + evidence screenshots
benchmark/scoring.mjs           deterministic source/runtime scoring checks and vision caps
benchmark/visual-judge.mjs      independent vision-language model frame audit (muse-ember-1.1-free via opencode)
benchmark/budget.mjs            OpenCode Go usage guard + $5 per-run budget metering
benchmark/usage.mjs             read usage meters and guard status without printing keys
CONTRIBUTING.md                 contribution, run and website-sync guide
benchmark/publish.mjs           publishes leaderboard data, README and Threadrun copies
benchmark/register.mjs          legacy helper to manually register a run
results/<model-slug>/           one folder per run: index.html, source, screenshot, metadata, evaluation/
AGENTS.md                       operating rules for agents and future benchmark runs
```

Each `results/<model-slug>/` folder is self-contained: `index.html` is the playable game, with source and build instructions beside it.

## Add a model run

1. Add its profile and run entry to [`benchmark/models.json`](benchmark/models.json) with creator, parameters, architecture, context, release, license, pricing and source URLs.
2. Run it sequentially through the same harness, then evaluate and publish it automatically:

```bash
node benchmark/run-benchmark.mjs --work /work/bench --only my-model-v1
```

The runner gives the model [`benchmark/prompt.md`](benchmark/prompt.md) in an empty workspace through the `opencode` CLI, adopts the delivered game into `results/<slug>/`, runs `benchmark/evaluate.mjs` in headless Chromium, writes `metadata.json`, and refreshes the leaderboard, README tables and Threadrun copies. Runs execute one at a time and resume automatically: completed runs are skipped, complete work-directory deliverables are adopted, and missing runs are launched sequentially. On the low-memory benchmark machine the work directory stays on disk at `/work/bench`.

To score existing results again without re-running agents: `node benchmark/run-benchmark.mjs --work /work/bench --rescore`. To re-run only a missing/failed model: `--only <slug>`. Never hand-edit a score; change scoring logic in `scoring.mjs`/`rubric.md` and rescore all runs.

### Landing page and GitHub Pages

The landing page is static and works just as well from disk (`file://`) as from GitHub Pages: `data/agents.js` is loaded with a normal `<script>` tag, all links are relative and there are no runtime network requests in the game builds. If GitHub Pages is enabled on the default branch, the benchmark is served at `https://bogdanmarin.github.io/Drive2000/`.

## Support the benchmark — donate

Scan the QR code or open **<https://www.paypal.com/qrcodes/p2pqrc/BWAG89RZCHBPE>** to donate and help fund more model runs, automated evaluation and hosting.

<p align="center">
  <img src="assets/donate-qr.png" alt="Donation QR code — scan with your phone to support the Route 2000 benchmark" width="260" />
</p>

The same QR card, clickable donation URL and a floating **Donate** button are shown on the landing page (`assets/donate-qr.png`). To request another model or a benchmark feature, use the floating **Contact Us** button or email [contact@growth-connections.com](mailto:contact@growth-connections.com?subject=%5BThreadrun%5D%20LLMs%20Benchmark%20feature%20request).

## Why this benchmark

Agent leaderboards often measure short coding puzzles. Route 2000 measures something closer to real game and product work: long-horizon planning, visual taste, physics feel, architecture, audio synthesis, polish and the discipline to finish a playable build that works offline. One prompt is enough to separate prototypes from games.

## Notes and disclaimer

- All game names, car brands, models, art, layout, track design and audio in submitted results are original works. Results must not use real manufacturer names, logos, extracted assets or copyrighted audio.
- Route 2000 is an independent fan-style benchmark concept and is not affiliated with, sponsored by or endorsed by any game publisher or vehicle manufacturer.
- Benchmark entries are model outputs; they may contain bugs or opinions. Run them at your own risk and preview them in a current browser.
