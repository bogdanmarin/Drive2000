# Route 2000 — benchmark prompt (v2)

You are building a complete, polished browser racing game from scratch in a single working session. Work autonomously, make sensible decisions, and finish with a cohesive, finished game people can actually play and enjoy. A smaller, complete game beats an ambitious half-built one.

## Deliverable

Create a self-contained folder for the game:

- `index.html` — the playable game as a **single offline HTML file** with all CSS, JavaScript and assets inlined. It must run by double-clicking the file (`file://`), with no server, no CDN, no external fonts, no network requests and no missing files.
- Source files placed alongside it (for example `src/`, `styles.css`, `package.json`, build scripts) plus a short `README.md` with controls and build steps.
- A `screenshot.jpg` or `screenshot.png` of the running game.
- If you use a bundler, commit the produced standalone `index.html`; the game must not require a build step to play.

## The game

Build **Route 2000**: a single-player, point-to-point 3D WebGL racing game inspired by the golden age of European sports-car road racing (think late-1990s "Porsche Unleashed"-era Normandie countryside runs). Use only original branding, car names, track layout, art and audio. Do **not** use real manufacturer names, logos, trademarks, extracted game assets or copyrighted audio.

### Route and world

- A handcrafted, continuous point-to-point course roughly 2–3 km long, roughly inspired by Normandie: forest lanes, patchwork farmland with hay bales, a half-timbered village with a church spire, rolling hills, a rocky gorge/canyon, and a scenic lake-valley finale with a belvédère overlook.
- A proper road ribbon with asphalt texture, edge lines, centre markings and shoulders; terrain that follows the road with hills, embankments and a lake; atmospheric depth through sky, fog, sunlight and shadows.
- Dense, varied, believable nature: layered conifers and broadleaf trees, hedgerows, bushes, wildflowers, wind-swept grass, reeds, rocks and distant hills. Scenery should feel rich on both sides of the road and continue beyond the finish line — the ending should reveal more landscape, not an empty horizon.
- Landmark buildings and props with real detail: half-timbered houses, barns, silos, church, fences, utility poles and wires, reflector posts, stone walls, a lakeside jetty or boats, an overlook at the finish.
- The course must have a readable flow and feel designed: long straights, fast sweepers, tightening corners and a memorable finish vista.

### Cars

- A garage of **at least six** original cars with distinct silhouettes and personalities, spanning roughly the 1950s to the 1990s: classic rounded coupé, open barchetta/roadster, rally special, ducktail homologation special, whale-tail turbo widebody, front-engine transaxle coupé, AWD supercar, modern classic.
- Cars must read as authentic period sports cars, not boxes: smooth lofted/curved bodywork, correct proportions, visible wheel arches, proper wheels and tyres, glass with trim, chrome or integrated bumpers, headlights/taillights, mirrors, door lines/handles, engine grilles, exhausts and period-correct spoilers. Original badges/names and racing roundels are welcome.
- Each car exposes clear stats (top speed, acceleration, grip/handling) and a short character description. Balance them so every car can win with good driving, while feeling meaningfully different.
- At least three AI opponents with distinct cars/liveries, believable lane positioning and overtaking, and avoidance behaviour.

### Driving, physics and collisions

- Arcade-sim handling that is fun and controllable on keyboard and touch: throttle, brake/reverse, speed-sensitive steering, handbrake for rotation, off-road drag, automatic gears/RPM display, reset-to-road.
- A real collision model:
  - Player ↔ AI car contact pushes both cars apart with loss of momentum, a small yaw kick, particles, camera shake and a solid impact thud.
  - World collisions against **actual scenery** — rocks, trees, bushes, hedges, fences, posts, hay bales, buildings and the end-of-course barrier — with no arbitrary invisible walls. Rocks and buildings should feel solid (bounce/deflect, dust and thud); foliage should compress and slow the car with leaves/rustle (not a hard invisible wall); lightweight props such as reflector posts, hay bales or fence rails can be knocked over/broken.
  - Driving through grass or off-road should clearly cost speed and grip, with dust and surface noise. Water should slow or trap the car and allow reset.
- Fair, winnable difficulty levels (for example Rookie / Club / Pro) chosen before the race. A clean lap/drive in any car should be able to beat the AI; the race should still be a contest.
- Race flow: garage/menu with car selection and stats, countdown, live HUD (speed, gear, RPM, time, best time, position, progress bar, section name, minimap), pause overlay, finish banner/results (position, time, new best, car), race again and back to garage. Save best time and difficulty in localStorage safely (never crash if storage is blocked).

### Camera, presentation and controls

- Chase camera, close camera and bonnet/hood camera; smooth damping, speed FOV, subtle lean into corners, impacts shake. After finishing, coast/auto-pilot the car to a stop and move toward a cinematic view of the finish landscape while results appear in a non-obstructive panel.
- Title/menu experience with car cards, difficulty pills, controls help and keyboard + touch instructions.
- Responsive mobile layout: on-screen steering, brake, throttle and handbrake; on-screen sound/camera/reset buttons; layout works in landscape and portrait; no overlapping controls.
- Keyboard: W/↑ accelerate, S/↓ brake/reverse, A/D or ←/→ steer, Space handbrake, C camera, R reset, M mute, Esc pause.
- HUD and overlays styled with a cohesive period-motorsport identity.

### Nature, wildlife and sound

- Use Web Audio to synthesize **all** sound at runtime (no audio files, no network): layered multi-oscillator engine with exhaust rasp, overrun crackle, gear-shift blip, tyre squeal, wind, off-road/gravel noise, collision thuds/wood cracks/foliage rustle, plus procedural countryside ambience — breeze, grass/leaf rustle, insects and varied birdsong that changes by region (forest, farmland, village, canyon, lake). Mute toggle must work; audio starts after a user gesture.
- Visible wind in the world: swaying grass and reeds, rustling foliage, perhaps drifting clouds and animated birds/flocks over the valley.
- Rich, readable daylight palette with a bright blue sky and convincing light; avoid flat, washed-out or empty views.

## Visual completeness and finished shaders (critical)

Every visible frame is judged strictly. Incomplete objects, placeholder materials, half-built vehicles or wrong wheel/gameplay behaviour are major defects and are capped by the evaluator. Finish the core game completely before adding optional extras.

- **Complete cars.** Every car is a closed, coherent vehicle body: closed coupés have a complete roof, pillars and glass; intentionally open cars have complete interior/seats/windscreen and trim. All four corners have complete round wheels with tyres and rims/hubs, properly attached at visible wheel arches and touching the ground. No missing roof, glass, body panels, bumpers, lights, wheels or wheel arches; no floating, detached, squashed, inside-out or half-built parts. Do not ship a car with a visible hole or absent roof.
- **Correct wheel and vehicle transforms.** Wheels rotate only around their axle in the direction of travel while driving — never around a vertical or wrong axis, never sideways, frozen, or wobbling. Front wheels steer plausibly with steering input and stay attached and round. Wheel orientation, car forward direction and placement must match the driving direction.
- **Complete shaders and materials.** Every visible surface — car paint/glass/chrome/rubber, asphalt, terrain, grass, trees, rocks, water, buildings, props, sky and UI surfaces — must use a finished material or shader with coherent lighting in normal and LOW_FX modes. No default grey/white/black placeholder surfaces, untextured unfinished primitives, debug normals, checkerboards, missing faces, holes or z-fighting. Low-poly/stylized looks are allowed only when deliberate and fully consistent.
- **Complete objects and world.** Trees, buildings, fences, boulders, vegetation, structures and props are complete at visible distance, grounded and not floating, sunken, clipped or half-built. The road and terrain are continuous with no gaps or void; the sky/horizon is closed. Remove or finish placeholder props instead of leaving them in view.
- **Complete gameplay presentation.** The race view uses a sensible camera showing the car on the road with a readable route; the car starts on the road and responds to throttle and steering. There is no upside-down/under-terrain/inside-object camera, no frozen race view and no menu/race visual mismatch. All HUD and menu elements are fully styled, aligned and legible.
- **Prioritise finished quality within the limits.** You have one session, a $5 API safety cap, 40 minutes and a low-end software-WebGL machine. Cut optional extras rather than delivering unfinished cars, shaders, objects or systems. Every feature you ship must be complete and tested.

## Technical constraints

- 100% client-side and offline. No backend, no runtime network calls, no external asset URLs.
- Three.js (bundled via npm + esbuild, or equivalent) or raw WebGL is fine. Keep the final `index.html` standalone.
- Detect software WebGL renderers (SwiftShader/llvmpipe) and offer a lightweight/LOW_FX mode automatically, with optional URL parameters (`?lowfx`, `?hq`, `?pr=1.5`) for testing. Show a clear friendly message if WebGL cannot start; never leave a blank page.
- Robust startup: guard localStorage, handle runtime errors with a visible toast, include a `<noscript>` message. No uncaught exceptions or console errors in normal play.
- Test your build in headless Chromium at desktop and mobile viewport sizes; check console errors, starting a race, driving, collisions, finishing and mobile touch controls. Performance should stay smooth on a typical laptop and usable on a phone.
- Keep the code original and readable.

## Definition of done

- [ ] Opening `index.html` from disk shows the garage/menu within a few seconds.
- [ ] All cars are selectable, visibly different, complete (roofs/glass/panels/wheels present where intended) and driveably balanced.
- [ ] Wheels have complete geometry, rotate around their axle in the travel direction and steer plausibly; no car part is missing or detached.
- [ ] Every visible surface has a finished material/shader in normal and LOW_FX modes; no placeholder, debug or missing surfaces.
- [ ] All visible objects are complete and grounded; no floating, sunken, torn or half-built scenery or props.
- [ ] A full race from start to finish works, including AI, collisions, countdown, HUD, results, retry and garage return; gameplay view and controls respond correctly.
- [ ] Best time and difficulty survive a reload; blocked storage does not break the game.
- [ ] Scenery collisions behave physically (no invisible walls, no driving through boulders/rocks).
- [ ] Finish area is a scenic vista, not an empty plain, and remains visible behind the results panel.
- [ ] Nature includes visible wind animation and audible birds/ambience; car audio is layered and responsive.
- [ ] Desktop keyboard, mobile touch, cameras, pause, reset and mute all work.
- [ ] No console errors; README explains how to play and rebuild.

## How the result is judged

An automated evaluator scores each build out of 100 against the public rubric (`benchmark/rubric.md`): playability and race loop, driving feel and collisions, car craft and variety, world and scenery depth, nature/wildlife/audio, UI/mobile polish, engineering robustness and overall fun. A vision-model audit inspects rendered frames and strictly caps incomplete car bodies (including missing roofs/parts), wrong wheel rotation or steering, incomplete shaders/materials, incomplete or floating objects, broken cameras/gameplay and menu/race mismatches. Build quality matters more than feature count: finish a smaller set of things exceptionally well rather than leaving many half-working systems.
