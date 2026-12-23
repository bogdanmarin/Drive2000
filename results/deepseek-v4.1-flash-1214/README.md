# Route 2000 — Normandie (baseline result)

**Model:** DeepSeek V4.1 Flash · **Run:** 1214 · **Model ID:** `opencode-go/deepseek-v4.1-flash`

**Date:** 2026-12-23 · **Benchmark prompt:** [v1](../../benchmark/prompt.md) · **Status:** completed, unscored baseline

A single-file WebGL point-to-point racing game set on an original Normandie-inspired route: a forest sprint opens into patchwork farmland, a half-timbered village with a church spire, rolling hills and a rocky gorge before the finish.

## Play

Open [`index.html`](index.html) in a modern desktop or mobile browser — it is fully standalone and works directly from disk (`file://`), with no server and no network.

### Controls

| Action | Keyboard | Touch |
| --- | --- | --- |
| Accelerate | `W` / `↑` | `A` |
| Brake / reverse | `S` / `↓` | `B` |
| Steer | `A` `D` / `←` `→` | Left / right arrows |
| Handbrake | `Space` | `HB` |
| Camera | `C` | `CAM` |
| Reset to road | `R` | `RST` |
| Sound on/off | `M` | `SND` |
| Pause | `Esc` | — |

Choose a car and opponents' difficulty (Rookie / Club / Pro) in the garage, then start the race. Best time and difficulty are saved in `localStorage` when available.

## What is in this build

- **Course:** handcrafted cathedral-spline route (~2.2 km) with road ribbon, asphalt/line textures, shoulders, procedural terrain height and vertex-colour regions.
- **Cars:** Faucon 356 (1965 classic coupé), Rallye 110 (1971 rally special), Montclair GT (1974 ducktail grand tourer) — lofted body shells and canopies, conforming glass, chrome bumpers, roundels, merged-by-material meshes.
- **Driving:** arcade-sim grip bicycle model, handbrake, speed-sensitive steering, off-road drag, auto gear/RPM display, three cameras, brake assist and reset.
- **Race:** three AI opponents tuned by difficulty, rubber band, lane shifting to avoid traffic, player↔AI impulse collisions with particles, shake and thuds.
- **World:** instanced conifers and broadleaf trees, continuous vertex-coloured hedgerow ribbons, half-timbered houses, barns, silos, a church with clock spire, fences, hay bales, canyon boulders, reflector posts, utility poles with sagging wires, wildflowers, custom sky dome shader, sun shadows, clouds and distant peaks.
- **Audio:** all synthesized with Web Audio — layered flat-six engine, overrun crackle, shifts, tyre squeal, wind, gravel, impacts, breeze and randomized birdsong; mute toggle.
- **UI:** responsive gold-on-dark identity, car cards with stat bars, difficulty pills, HUD (speed, gear, RPM, time, best, position, progress, section), minimap, countdown, pause, results, touch controls and software-renderer LOW_FX mode.
- **Robustness:** safe localStorage helpers, WebGL failure message, error toast, `<noscript>` fallback, debug hook `window.__route` for testing.

## Known gaps against prompt v1

This entry is the earlier baseline snapshot kept as the first leaderboard run:

- Three car choices instead of the six requested in prompt v1.
- Rocks, bushes, hedges and fences are scenery only; the car is kept on the road by an invisible boundary at the shoulder. World-object collision physics are not implemented.
- The route ends in a plain area and the results overlay sits over the scene, rather than revealing a scenic finish vista.
- Nature is static apart from particles; there is no wind-driven grass/reeds or visible wildlife. Birdsong is audio-only.

## Project layout

```
index.html          standalone playable build (inline CSS + JS)
src/                game source (main, track, car, scenery, audio, input, config)
styles.css          UI / HUD / responsive styles
tools/build.mjs     esbuild bundle + inline standalone HTML build
package.json        scripts and dependencies (three, esbuild)
screenshot.jpg      gameplay capture
metadata.json       benchmark metadata
```

## Rebuild

Requires Node.js 18+ and npm registry access for dependencies:

```bash
npm install
npm run build   # rewrites index.html (plus dist/ and route2000.html copies)
```

Serve locally if preferred: `npm start` then open `http://localhost:5173`.

All names, brands, models, art, layout and audio are original. Not affiliated with or endorsed by any game publisher or vehicle manufacturer.
