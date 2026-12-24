# Route 2000 — Hy4 flash Free

This folder contains two standalone playable builds:

- `index.html` — the original benchmark submission. `evaluation/` and `evaluation.html` score this file.
- `fixed.html` — the after-fix build for playing, with corrected steering, continuous fence collision, visible wheels, fixed mobile touch controls and a portrait-friendly camera.

## Play

Open `fixed.html` directly in a modern browser (double-click / `file://`). No server or network is required.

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
