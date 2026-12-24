# Route 2000 — benchmark result

This folder contains two standalone playable builds for **DeepSeek V4.1 Flash 1214 Free**:

- `index.html` — the original benchmark submission. `evaluation/` and `evaluation.html` score this file.
- `fixed.html` — the after-fix build for playing. It fixes the race-start crash in the AI update and keeps the same original art, audio and route.

## Play

Open `fixed.html` directly in a modern browser (double-click / `file://`). No server, build or network is required. Use `index.html` only to inspect the scored benchmark build.

## Controls

- `W` / `↑` — throttle
- `S` / `↓` — brake / reverse
- `A D` / `← →` — steer
- `Space` — handbrake
- `C` — camera
- `R` — reset to road
- `M` — mute
- `Esc` — pause
- Touch controls appear on phones during the race.

## Rebuild

```bash
npm install
npm run build
```
