# Route 2000

A single-player, point-to-point road race across an imagined Normandie: beech forest, farmland, a half-timbered village, open hills, a rocky gorge and a lakeside belvédère. Eight original cars, four rivals, three difficulty levels.

**To play:** open `index.html` in a browser. It is one offline file and needs no server.

## Controls

| Key | Action |
| --- | --- |
| W / ↑ | Accelerate |
| S / ↓ | Brake, then reverse |
| A D / ← → | Steer |
| Space | Handbrake |
| C | Chase, close or bonnet camera |
| R | Reset to the road |
| M | Mute |
| Esc | Pause |

Touch devices show on-screen steering, gas, brake and handbrake, plus reset, view, sound and pause buttons.

## Rebuild

```
npm install
npm run build
```

This bundles `src/` and `styles.css` into `index.html` with esbuild. Three.js is the only runtime library.

## URL options

- `?lowfx`: lightweight rendering (chosen automatically on software WebGL)
- `?hq`: full lighting and shadows
- `?pr=1.5`: fixed pixel ratio
- `?touch`: show touch controls

## Source

- `track.js`: course spline, terrain heights, regions
- `world.js`: terrain, vegetation, buildings, props, particles
- `cars.js`: car specifications and body generation
- `physics.js`: handling, collisions, rival drivers
- `audio.js`: synthesised engine, effects and ambience
- `sky.js`: sky, clouds, distant hills, reflections
- `main.js`: race flow, input, cameras, HUD
