# Route 2000 — Claude Haiku 5.5 benchmark result

Standalone `file://` submission for the paid `opencode-go/claude-haiku-5-5` run (prompt v2, 2026-12-24), scored by the automated evaluator at **42/100 (Partial)**.

## Play

Open `index.html` directly in a modern browser. No server or network is required. Touch controls are not implemented in this submission.

## Controls

- `W` / `↑` — throttle
- `S` / `↓` — brake / reverse
- `A D` / `← →` — steer
- `Space` — handbrake
- `C` — camera
- `R` — reset to road
- `M` — mute
- `Esc` — pause

## Rebuild

Source is in `src/` and bundled by `build.mjs` using esbuild (Three.js is bundled into the HTML).

```bash
npm install
node build.mjs
```

This regenerates the standalone `index.html`.

## Files

- `index.html` — scored benchmark build
- `evaluation/` and `evaluation.html` — automated evaluation report and evidence frames
- `src/` — game source modules and styles
- `test/` — headless Chromium checks used during development
- `shots/` — development screenshots
- `metadata.json` — run, budget and evaluation metadata
