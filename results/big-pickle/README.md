# Route 2000

A self-contained, offline browser 3D road-racing game inspired by late-90s European point-to-point sports car runs (Normandie countryside). Original cars, names, track, art, and procedural audio only.

## Play

- `fixed.html` — the after-fix build for playing: fixed wheel orientation, grounded scenery, hidden GO overlay, closer camera and responsive touch controls.
- `index.html` — the original benchmark submission scored in `evaluation/` and `evaluation.html`.
- Open either file directly in a modern browser (double-click / `file://`). No server, build, or network required.

## Controls

**Desktop**
- `W` / `↑` — Accelerate
- `S` / `↓` — Brake / reverse
- `A D` / `← →` — Steer
- `Space` — Handbrake
- `C` — Cycle camera (chase / close / bonnet)
- `R` — Reset to road
- `M` — Mute / unmute
- `Esc` — Pause / resume
- `Enter` — Start from menu

**Mobile / touch**
- On-screen STEER left/right, GAS, BRAKE, HANDBRAKE buttons
- Top-right icons: CAM / RST / SND / pause

## Features

- ~2.6 km handcrafted point-to-point route: forest, farmland, village, gorge/canyon, lake valley, belvédère finish vista
- 6 original cars with distinct stats (1950s–1990s): Alouette 62, Foudre Barchetta, Sanglier Rallye, Montclair RS, Turbin 930S, Vantageur GT
- 3 AI opponents with lane/overtaking behaviour and difficulty levels (Rookie / Club / Pro)
- Arcade-sim handling, handbrake, off-road drag, water slowdown, reset
- Car-vs-car and scenery collisions (solid rocks/buildings/poles/trees; soft bushes/hay/fences/posts) with particles, camera shake, and audio feedback
- Procedural Web Audio: engine layers, shift blip, skid, wind, off-road noise, impacts, and regional birdsong/ambience (no audio files)
- Chase/close/bonnet cameras, countdown, HUD (speed/gear/RPM/time/best/position/progress/minimap/section), pause, results, race-again/garage flow
- Best time + difficulty saved to `localStorage` (safe-guarded when blocked)
- Automatic low-FX mode for software WebGL (SwiftShader/llvmpipe) and `?lowfx=1` / `?hq=1` / `?pr=` overrides

## Rebuild

Source is in `src/` (ES modules) with `build.mjs` bundling via esbuild.

```bash
npm install
npm run build
```

This regenerates the standalone `index.html` (all JS/CSS inlined).

## Notes

- Three.js is bundled locally via npm/esbuild; the delivered `index.html` contains no external URLs.
- Audio starts after the first user gesture (browser policy).
