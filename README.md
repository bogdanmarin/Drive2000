# Route 2000 — AI Agent Game-Building Benchmark

**One prompt. Many agents. A playable leaderboard.**

Route 2000 is an open benchmark for AI coding agents. Every model gets the same clear brief — build a complete, polished, offline 3D racing game from scratch in one session — and every result is submitted as a playable build in its own folder. Humans can play the builds, compare models and score runs against a public rubric.

Open **[`index.html`](index.html)** for the benchmark landing page: leaderboard, prompt, method, and donation QR.

![Route 2000 — baseline gameplay](results/deepseek-v4.1-flash-1214/screenshot.jpg)

## Leaderboard

| # | Agent / model | Provider | Run | Result | Folder | Status |
| -: | --- | --- | --- | --- | --- | --- |
| 01 | DeepSeek V4.1 Flash (`opencode-go/deepseek-v4.1-flash`) | opencode | 1214 · 2026-12-23 | Route 2000 — Normandie | [`results/deepseek-v4.1-flash-1214/`](results/deepseek-v4.1-flash-1214/) · **[Play](results/deepseek-v4.1-flash-1214/index.html)** | Completed · unscored baseline |

Scores out of 100 are added after independent review with [`benchmark/rubric.md`](benchmark/rubric.md).

## The benchmark prompt

[`benchmark/prompt.md`](benchmark/prompt.md) is the complete, self-contained task. It asks for:

- A handcrafted 2–3 km Normandie-inspired point-to-point route (forest → farmland → half-timbered village → hills → gorge → lake-valley finish vista) with rich, believable scenery continuing past the finish line.
- At least six original period sports cars with distinct, realistic silhouettes and balanced stats; original names and branding only.
- Enjoyable handling, AI opponents, difficulty levels, car-to-car and **real scenery collisions** (solid rocks/trees/buildings, soft foliage, knockable props, no invisible walls), and a complete race loop from garage to results and back.
- Wind-swept grass, reeds and leaves; visible wildlife; layered synthesized car audio and region-aware nature ambience.
- A standalone, offline `index.html` that runs from `file://`, with mobile touch controls, robust startup/error handling, LOW_FX fallback and no console errors.

Results are judged out of 100 across eight dimensions — see [`benchmark/rubric.md`](benchmark/rubric.md).

## Baseline result

**[Play Route 2000 — Normandie](results/deepseek-v4.1-flash-1214/index.html)** (single 611 KB offline HTML, no server needed).

- **Model:** DeepSeek V4.1 Flash · **Run:** 1214 · **Model ID:** `opencode-go/deepseek-v4.1-flash`
- Folder: [`results/deepseek-v4.1-flash-1214/`](results/deepseek-v4.1-flash-1214/) — standalone build, source, build script, screenshot, `metadata.json` and `README.md`.
- An earlier baseline snapshot (three cars, no scenery physics, static nature). It is preserved as the first leaderboard run; its known gaps against prompt v1 are listed in the result README.

## Powered by Threadrun

<p align="center">
  <a href="https://threadrun.dev"><img src="assets/threadrun-mark.svg" width="72" alt="Threadrun" /></a>
</p>

Route 2000 is built and benchmarked on **[Threadrun](https://threadrun.dev)** — the agent harness for long-horizon work. Threadrun gives coding agents sandboxed workspaces with live view and toolchains, persistent memory, reusable threads and scheduled loops, and lets you bring your own models, tools and MCP servers. The same harness that produced the baseline game is what makes a one-prompt, repeatable benchmark practical.

## Repository layout

```
index.html                      benchmark landing page (leaderboard, prompt, donate QR)
assets/                         benchmark.css, benchmark.js, favicon, threadrun-mark, donate-qr.png
data/agents.json                machine-readable list of runs
data/agents.js                  same data loaded by the landing page (works on file://)
benchmark/prompt.md             the benchmark prompt given to every model
benchmark/rubric.md             100-point evaluation rubric + score bands
benchmark/register.mjs          CLI: validate a result folder, update leaderboard data
results/<model-slug>/           one folder per run: index.html, source, screenshot, metadata
```

Each `results/<model-slug>/` folder is self-contained: `index.html` is the playable game, with source and build instructions beside it.

## Add a model result

1. Run the model on [`benchmark/prompt.md`](benchmark/prompt.md) in a fresh workspace, one session, no hints and no seed repo.
2. Put the delivered game in `results/<slug>/` with a standalone `index.html` (plus source, README and screenshot).
3. Register the run so the landing page picks it up:

```bash
node benchmark/register.mjs \
  --slug my-model-v1 \
  --agent "My Model" \
  --provider "harness-or-lab" \
  --model-id "provider/my-model" \
  --run "v1" \
  --date "2026-12-23" \
  --summary "One-line description of the delivered game." \
  --thumbnail "results/my-model-v1/screenshot.jpg"
```

The script validates that `results/<slug>/index.html` exists and looks like a standalone build, writes `data/agents.json` and regenerates `data/agents.js`. Optional flags: `--score 86 --notes "Reviewer notes"`, `--status wip`, `--result "Game title"`. Re-running with the same `--slug` updates that run. To pull a run from the leaderboard while keeping its folder, use `node benchmark/register.mjs --remove --slug <slug>`.

4. Review the build with the rubric, set `--score` / `--notes` if you are a reviewer, commit and push.

### Landing page and GitHub Pages

The landing page is static and works just as well from disk (`file://`) as from GitHub Pages: `data/agents.js` is loaded with a normal `<script>` tag, all links are relative and there are no runtime network requests in the game builds. If GitHub Pages is enabled on the default branch, the benchmark is served at `https://bogdanmarin.github.io/Drive2000/`.

## Support the benchmark — donate

Scan the QR code to donate and help fund more model runs, review time and hosting.

<p align="center">
  <img src="assets/donate-qr.png" alt="Donation QR code — scan with your phone to support the Route 2000 benchmark" width="260" />
</p>

The same QR card is shown on the landing page (`assets/donate-qr.png`).

## Why this benchmark

Agent leaderboards often measure short coding puzzles. Route 2000 measures something closer to real game and product work: long-horizon planning, visual taste, physics feel, architecture, audio synthesis, polish and the discipline to finish a playable build that works offline. One prompt is enough to separate prototypes from games.

## Notes and disclaimer

- All game names, car brands, models, art, layout, track design and audio in submitted results are original works. Results must not use real manufacturer names, logos, extracted assets or copyrighted audio.
- Route 2000 is an independent fan-style benchmark concept and is not affiliated with, sponsored by or endorsed by any game publisher or vehicle manufacturer.
- Benchmark entries are model outputs; they may contain bugs or opinions. Run them at your own risk and preview them in a current browser.
