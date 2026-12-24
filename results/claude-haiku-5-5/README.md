# Route 2000

An original point-to-point 3D sports-car racing game built with Three.js. Original cars, track, art and audio; no third-party assets.

## Play
Open `index.html` directly in a browser (double-click, `file://`). No server, network or build step needed.

### Controls
- W / Up: throttle
- S / Down: brake / reverse
- A/D or Left/Right: steer
- Space: handbrake
- C: cycle camera (chase / close / bonnet)
- R: reset to road
- M: mute
- Esc: pause

Touch devices show on-screen steering, gas, brake, handbrake, camera, reset and sound buttons.

### URL options
- `?lowfx`: force low-effects mode (automatically used on software WebGL)
- `?hq`: high quality
- `?pr=1.5`: pixel ratio

## Build
```
npm install
npm run build
```
`npm run build` bundles `src/main.js` with esbuild into `dist/bundle.js` and inlines it, along with `src/styles.css`, into the standalone `index.html` via `build-standalone.mjs`.

## Layout
- `src/track.js` - course spline, road geometry, terrain height
- `src/world.js` - terrain, road ribbon, scenery, village, farm, lake, finish
- `src/cars.js` - six original car designs with wheels and steering
- `src/audio.js` - Web Audio synthesis (engine, tyres, wind, birds, impacts)
- `src/main.js` - game loop, physics, AI, collisions, camera, HUD, menus
- `src/template.html`, `src/styles.css` - page shell and styling

## Status and known limitations
- The race loop runs: garage, countdown, driving, AI cars, HUD, minimap and pause work.
- Off-road handling is weak: the car can drift onto grass and keep driving there without strong speed loss, and a headless test did not reach the finish line. Treat the finish flow and results panel as not yet verified end-to-end.
- Scenery collisions are basic circle/box checks; foliage does not yet compress visually.
- Car models are procedural approximations, not hand-modelled meshes.

## Benchmark run note
The clean scored run completed on OpenRouter (`openrouter/anthropic/claude-haiku-5.5`) after nine earlier attempts were interrupted or aborted on the OpenCode Go route; all nine are archived under `results/_interrupted/claude-haiku-5-5/` and were not scored. Adaptive thinking was disabled for this route after it repeatedly exhausted the 32,000-token reasoning budget with zero output.

## After-fix build

`fixed.html` is a separate, playable corrected build; the original `index.html` remains the scored benchmark submission. Fixes: correct terrain height sampling and road shelf so terrain never covers the road or puts mountains on it; visible dark asphalt with white edge lines, dashed yellow centre line, gravel shoulders and a continuous red/white barrier; barrier collision keeps the car on the road and out of hills; staggered AI grid ahead instead of a start pile-up; snapped chase camera at race start (including mobile); mobile HUD/touch layout fixes and minimap during countdown.
