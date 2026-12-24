# Route 2000 — AI Agent Game-Building Benchmark

**One prompt. Many agents. A playable leaderboard.**

Route 2000 is an open benchmark for AI coding agents. Every model on the free and paid OpenCode routes gets the same v2 brief — build a complete, polished, offline 3D racing game from scratch in one session — through the **opencode** harness and a fresh workspace. Each run has a $5.00 safety cap; free routes record $0 API spend and paid routes are metered and stopped at the cap. Each result is published as a playable build in its own folder, with an after-fix build alongside the scored benchmark build, and scored automatically against the public rubric including a strict independent vision-model audit.

Open **[`index.html`](index.html)** for the benchmark landing page: playable leaderboard, model specifications, v2 prompt, evaluation method and donation QR.

## Leaderboard

<!-- LEADERBOARD:START -->
| # | Model | Creator | Harness | Run | Result | API spend | Score | Play / evaluation / source |
| -: | --- | --- | --- | --- | --- | ---: | ---: | --- |
| 01 | Claude Opus 5.6 | Anthropic | opencode | v2 · 2026-12-24 | Route 2000 — Normandie | $4.49 / $5 | 94/100 | [Play benchmark](results/claude-opus-5-6/index.html) · [evaluation](results/claude-opus-5-6/evaluation.html) · [source](results/claude-opus-5-6/) |
| 02 | SubQ Savant 1.4 Free | Subquadratic | opencode | v2 · 2026-12-23 | Route 2000 — Normandie | free / $5 | 91/100 | [Play benchmark](results/subq-savant-1.4-free/index.html) · [Play after fix](results/subq-savant-1.4-free/fixed.html) · [evaluation](results/subq-savant-1.4-free/evaluation.html) · [source](results/subq-savant-1.4-free/) |
| 03 | Hy4 flash Free | Undisclosed (OpenCode free preview) | opencode | v2 · 2026-12-23 | Route 2000 — Normandie | free / $5 | 55/100 | [Play benchmark](results/hy4-flash-free/index.html) · [Play after fix](results/hy4-flash-free/fixed.html) · [evaluation](results/hy4-flash-free/evaluation.html) · [source](results/hy4-flash-free/) |
| 04 | Big Pickle | Undisclosed stealth model | opencode | v2 · 2026-12-23 | Route 2000 — Normandie | free / $5 | 46/100 | [Play benchmark](results/big-pickle/index.html) · [Play after fix](results/big-pickle/fixed.html) · [evaluation](results/big-pickle/evaluation.html) · [source](results/big-pickle/) |
| 05 | Claude Haiku 5.5 | Anthropic | opencode | v2 · 2026-12-24 | Route 2000 — Normandie | $0.55 / $5 | 46/100 | [Play benchmark](results/claude-haiku-5-5/index.html) · [Play after fix](results/claude-haiku-5-5/fixed.html) · [evaluation](results/claude-haiku-5-5/evaluation.html) · [source](results/claude-haiku-5-5/) |
| 06 | DeepSeek V4.1 Flash 1214 Free | DeepSeek-AI | opencode | v2 · 2026-12-23 | Route 2000 — Normandie | free / $5 | 34/100 | [Play benchmark](results/deepseek-v4.1-flash-free/index.html) · [Play after fix](results/deepseek-v4.1-flash-free/fixed.html) · [evaluation](results/deepseek-v4.1-flash-free/evaluation.html) · [source](results/deepseek-v4.1-flash-free/) |
| — | Flint 1.1 Free | Undisclosed (OpenCode free preview) | opencode | v2 · 2026-12-23 | Route 2000 — Normandie | — | — | [source](#) |
| — | Iceman Free | Undisclosed stealth model | opencode | v2 · 2026-12-23 | Route 2000 — Normandie | — | — | [source](#) |
| — | MiMo-V2.6-Flash Free | Xiaomi MiMo | opencode | v2 · 2026-12-23 | Route 2000 — Normandie | — | — | [source](#) |
| — | Nemotron 3.5 Lightning Free | NVIDIA | opencode | v2 · 2026-12-23 | Route 2000 — Normandie | — | — | [source](#) |
| — | Nemotron 3.5 Super VL Free | NVIDIA | opencode | v2 · 2026-12-23 | Route 2000 — Normandie | — | — | [source](#) |

Automated evaluator: `automated-playwright-v2`. Scores are out of 100 and reflect the public [rubric](benchmark/rubric.md); every result is scored from its delivered folder without manual review. Each scored run has a readable report at `results/<slug>/evaluation.html` generated from its `evaluation/evaluation.json`.
<!-- LEADERBOARD:END -->

## Model specifications

<!-- MODELS:START -->
| Model | Creator | Parameters | Context | Released | License |
| --- | --- | --- | --- | --- | --- |
| **Big Pickle** | Undisclosed stealth model | Undisclosed (stealth preview) | Undisclosed | Free preview, 2026 | Proprietary free preview |
| **Claude Haiku 5.5** | Anthropic | Undisclosed (proprietary) | 1M tokens | 2026-10-07 | Proprietary |
| **Claude Opus 5.6** | Anthropic | Undisclosed (proprietary) | 1M tokens | 2026-12-21 | Proprietary |
| **DeepSeek V4.1 Flash 1214 Free** | DeepSeek-AI | 763B total (552B backbone + ~196B Engram + ~14B DSpark); 8B active prefill / 16B decode | 1M tokens | 2026-09-10; 1214 checkpoint 2026-12-14 | Open weights (MIT) |
| **Flint 1.1 Free** | Undisclosed (OpenCode free preview) | Undisclosed | Undisclosed | Free preview, 2026 | Proprietary free preview |
| **Hy4 flash Free** | Undisclosed (OpenCode free preview) | Undisclosed | Undisclosed | Free preview, 2026 | Proprietary free preview |
| **Iceman Free** | Undisclosed stealth model | Undisclosed (stealth preview) | Undisclosed | Free preview, 2026 | Proprietary free preview |
| **MiMo-V2.6-Flash Free** | Xiaomi MiMo | 309B total · 15B active (Mixture-of-Experts) | 1M tokens | 2026-09-21 | Open weights |
| **Nemotron 3.5 Lightning Free** | NVIDIA | 30B total · 3B active (LatentMoE) | 1M tokens | 2026-08-11 | OpenMDW 1.1 |
| **Nemotron 3.5 Super VL Free** | NVIDIA | 120B total · 12B active | 1M tokens | 2026-10-14 | OpenMDW 1.1 |
| **SubQ Savant 1.4 Free** | Subquadratic | Undisclosed; third-party estimate ~800B total / ~49B active (±40) | 4M tokens | 2026-12-02 | Proprietary |

All runs use the **opencode** harness with the same prompt and a fresh workspace. Model specifications are compiled from vendor documentation and model cards; see `benchmark/models.json` for sources and pricing.
<!-- MODELS:END -->

## Run conditions and budget

Every active model, free or paid, runs under the same enforced conditions, documented in `benchmark/models.json` and [`CONTRIBUTING.md`](CONTRIBUTING.md):

| Limit | Value |
| --- | --- |
| Harness | `opencode` CLI, fresh workspace, one agent at a time |
| Model API spend | Free routes **$0**; paid routes metered from local sessions and stopped at the **$5.00 per-run cap**; no automatic paid fallback |
| Wall clock | 40 minutes; free routes: **one attempt per model per UTC day**; paid routes run as scheduled entries; no automatic retry on empty/rate-limited runs. A provider-interrupted attempt before timeout or budget is archived, not scored: paid routes get up to two clean retries within the remaining $5.00 cap, free routes wait for the UTC reset |
| Machine | Linux x64, 2 vCPU, 2 GiB RAM, headless Chromium on SwiftShader (no GPU) |
| Deliverable | standalone offline `index.html` plus source, README and screenshot; optional `fixed.html` after-fix build; testing is part of the clock |
| Evaluation | automated Playwright probe + strict independent `muse-ember-1.1-free` vision audit (one audit per result; free-tier limits apply) |

Free OpenCode routes have separate daily request limits set by OpenCode Console (not numerically published; SubQ Savant 1.4 Free has its own daily request limit). The runner enforces one agent at a time and one free-route attempt per model per UTC day, detects `FreeUsageLimitError` / HTTP 429 in the session log, and pauses remaining free routes until the UTC day resets without retrying or falling back to a paid model. Paid models run as their own scheduled entries under the same $5.00 cap and are recorded with their actual API spend. An agent attempt interrupted before the 40-minute or $5.00 limit by a provider/content-filter or upstream error is archived as interrupted and never published as a scored result; paid routes get up to two clean retries within the remaining $5.00 cap, while free routes wait for the UTC reset. A run that reaches the wall-clock timeout is scored normally if it left a valid deliverable. Claude Haiku 5.5's clean result ran through the OpenRouter route for the same Anthropic model after repeated OpenCode Go gateway content-filter refusals; all nine interrupted or aborted attempts are archived under `results/_interrupted/claude-haiku-5-5/` and were not scored. Claude Opus 5.6 also ran through OpenRouter with its default adaptive thinking at medium effort.

See [`CONTRIBUTING.md`](CONTRIBUTING.md) for setup, sequential run commands, model submissions, evaluation changes and website sync rules.

## The benchmark prompt (v2)

[`benchmark/prompt.md`](benchmark/prompt.md) is the complete v2 task. It asks for:

- A handcrafted 2–3 km Normandie-inspired point-to-point route (forest → farmland → half-timbered village → hills → gorge → lake-valley finish vista) with rich, believable scenery continuing past the finish line.
- At least six original period sports cars with distinct silhouettes, **complete bodies** (roofs, glass, panels, bumpers, lights and four attached round wheels) and correct wheel transforms — wheels rotate only around their axle in the travel direction and front wheels steer plausibly.
- **Finished shaders and materials on every visible surface** and **complete, grounded objects** — no placeholder/debug surfaces, missing faces, holes, floating or half-built scenery.
- Enjoyable handling, AI opponents, difficulty levels, car-to-car and **real scenery collisions** (solid rocks/trees/buildings, soft foliage, knockable props, no invisible walls), and a complete race loop from garage to results and back.
- Wind-swept grass, reeds and leaves; visible wildlife; layered synthesized car audio and region-aware nature ambience.
- A standalone, offline `index.html` that runs from `file://`, with mobile touch controls, robust startup/error handling, LOW_FX fallback and no console errors.

Each result is evaluated automatically in headless Chromium and scored out of 100 across eight dimensions. The v2 evaluator waits for rendered frames and retries transiently blank captures, then captures menu, race-start, throttle-motion, later-driving, car close-up, steering and mobile frames. Scores, evidence screenshots and per-check notes are produced by [`benchmark/evaluate.mjs`](benchmark/evaluate.mjs), [`benchmark/scoring.mjs`](benchmark/scoring.mjs) and the strict independent vision audit from [`benchmark/visual-judge.mjs`](benchmark/visual-judge.mjs) using Muse Ember 1.1 Free (not a benchmarked model), with no human review step. The audit is told that late/steering frames follow fixed probe input, so probe-induced off-road alone is not a gameplay/camera defect; it still strictly caps incomplete car bodies, missing roofs/parts, wrong-axis/frozen wheels, incomplete shaders, incomplete or floating objects, broken camera/gameplay and steering, and menu/race mismatches — see [`benchmark/rubric.md`](benchmark/rubric.md).

## Benchmark roster

Active runs: `big-pickle`, `claude-haiku-5-5`, `claude-opus-5-6`, `deepseek-v4.1-flash-free`, `flint-1.1-free`, `hy4-flash-free`, `iceman-free`, `mimo-v2.6-flash-free`, `nemotron-3.5-lightning-free`, `nemotron-3.5-super-vl-free` and `subq-savant-1.4-free`. All run with prompt v2 on the `opencode` harness in fresh workspaces. Results are published under `results/<slug>/` only when the model delivers a usable standalone game; see the generated leaderboard above for current status, scores, benchmark builds and after-fix playable builds.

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
benchmark/budget.mjs            route detection, free-limit detection and $5 per-run safety cap
CONTRIBUTING.md                 contribution, run and website-sync guide
benchmark/publish.mjs           publishes leaderboard data, README, evaluation pages and Threadrun copies
results/<model-slug>/           one folder per run: index.html (scored benchmark), fixed.html (after-fix play), source, screenshot, metadata, evaluation/, evaluation.html
AGENTS.md                       operating rules for agents and future benchmark runs
```

Each `results/<model-slug>/` folder is self-contained: `index.html` is the scored benchmark game, `fixed.html` is the separate bug-fixed build for playing where available, with source and build instructions beside them. The fixed build is not used for the automated score.

## Add a model run

1. Add its profile and run entry to [`benchmark/models.json`](benchmark/models.json) with creator, parameters, architecture, context, release, license, pricing and source URLs.
2. Run it sequentially through the same harness, then evaluate and publish it automatically:

```bash
node benchmark/run-benchmark.mjs --work /work/bench --only my-free-model-v2
```

The runner gives the model [`benchmark/prompt.md`](benchmark/prompt.md) v2 in an empty workspace through the `opencode` CLI, adopts the delivered game into `results/<slug>/`, runs `benchmark/evaluate.mjs` in headless Chromium, writes `metadata.json`, and refreshes the leaderboard, README tables and Threadrun copies. Runs execute one at a time across free and paid routes: free routes get one attempt per model per UTC day and pause on HTTP 429 / `FreeUsageLimitError` without paid fallback; paid models run as their own entries and stop at the $5.00 cap. Provider-interrupted attempts before timeout or budget are archived, not scored; paid routes get up to two clean retries within the remaining cap, free routes wait for the UTC reset. Completed runs are skipped; complete work-directory deliverables are adopted; remaining free routes wait for the UTC reset. On the low-memory benchmark machine the work directory stays on disk at `/work/bench`.

To score existing results again without re-running agents: `node benchmark/run-benchmark.mjs --work /work/bench --rescore`. To run only a missing/failed model: `--only <slug>`. Never hand-edit a score; change scoring logic in `scoring.mjs`/`rubric.md` and rescore all runs.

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
