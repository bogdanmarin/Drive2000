# Route 2000 — evaluation rubric (v2, automated)

Each benchmark run is judged from its **delivered result folder**, using the same prompt (`benchmark/prompt.md` v2), fresh workspace, `opencode` harness and a single working session. Total **100 points**.

Scores are produced by `benchmark/evaluate.mjs` and `benchmark/scoring.mjs` in headless Chromium, with an independent vision-model audit from `benchmark/visual-judge.mjs` (`opencode/muse-ember-1.1-free` through the `opencode` CLI). No human review step is required. The evaluator records named evidence and writes `evaluation/evaluation.json`, screenshots, `evaluation/visual-judge.json`; a score is never edited by hand. An optional after-fix playable build (`fixed.html`) is published separately and is never substituted for the scored `index.html`.

## Automated evaluation procedure

1. Confirm the run folder contains a standalone `results/<slug>/index.html` and open it via `file://` at 1024 × 576 in headless Chromium with SwiftShader WebGL, loading `?lowfx` as the prompt permits for testing. Network requests are blocked and recorded.
2. Wait for the menu and its rendered scene to stabilize (slow software rendering may need several animation frames), sample the rendered frame, find the start/race control, click it (or press Enter as fallback), then hold throttle with a steering input. Capture the menu, race-start and driving frames and compare them for visual change. If a capture is transiently featureless because a software-rendered frame has not presented yet, wait for the next rendered frames and retry the screenshot before accepting it.
3. Instrument WebGL calls, animation frames and Web Audio at runtime: contexts, oscillators, noise buffers, filters, wave-shapers, gains, started sources and node variety.
4. Capture desktop and phone evidence: `menu.png`, `race-start.png`, `gameplay.png` (straight throttle), `motion.png` (still under throttle after a short interval), `drive-later.png` (later driving frame after an extended throttle hold beyond 15 seconds of race time), `steer-right.png` (after pressing D), `car-a.png` / `car-b.png` (same car close-up crop at the two throttle frames) and `mobile.png` (390 × 844 touch viewport after starting).
5. Send those frames to the independent vision-language judge (`opencode/muse-ember-1.1-free`) with `benchmark/visual-judge.mjs` (one audit per result, 300-second timeout). It returns a strict JSON verdict on whether this is a recognizable and functional 3D racer, sensible camera/scene, menu/race consistency, car placement and throttle motion, vehicle geometry, complete car body (roof/glass/panels/wheels), complete shaders/materials, completeness of visible objects, wheel rotation axis/direction, wheel steering plausibility, steering response, and 0–10 scores for graphics, vehicle detail, scene and UI. Its raw verdict is stored in `evaluation/visual-judge.json`. The judge is told that the fixed probe does not steer along bends, so `drive-later.png` and `steer-right.png` may show a probe-induced off-road position; that alone is not a functional or camera defect, while the early straight-throttle `gameplay.png`/`motion.png` frames still judge at-throttle road placement and normal camera sanity. A single transiently blank frame does not override other clear race frames; persistent blank/broken race views still trigger the caps.
6. Inspect the delivered source: single-file standalone status, external tags, safe `localStorage`, error handling/fallback copy, WebGL failure message, LOW_FX/software-renderer support, README and source/build files.
7. Match collected evidence to the eight dimensions, incorporate the vision verdict, apply penalties and automatic caps, and write the score out of 100 with per-check evidence.

The vision-model audit corrects optimistic source-only scoring and is deliberately strict: a build cannot score well merely because keywords or systems exist in source if the rendered frames show an incomplete car, missing roof/parts, placeholder/unfinished materials, incomplete or floating world objects, wheels on the wrong axis, wrong steering, broken gameplay/camera or a menu/race quality mismatch. Automated checks remain evidence proxies, not a claim of subjective preference; the judge's formulas and raw verdict are recorded so scores can be audited and reproduced.

## Scoring dimensions

| Dimension | Weight | What earns points |
| --- | ---: | --- |
| **Playability & race loop** | 15 | Loads from `file://` with a game canvas, active animation/draw loop, a detected start control that changes the screen into a race, live driving response to keyboard input, countdown/pause/results/retry/garage states, saved best time/difficulty, camera and reset controls. Incomplete/incorrect gameplay is capped by the vision audit. |
| **Driving feel, AI & collisions** | 15 | Live input changes the run; handling evidence (handbrake, steering, off-road/surface cost, slip, gears/RPM, cameras, reset). AI opponents with lanes/avoidance, pace and difficulty. Car-to-car and world collision logic covering cars, solid rocks/trees/buildings, soft foliage and knockable props with feedback. |
| **Car craft & variety** | 15 | At least six cars in the garage (runtime cards or source definitions), complete period detail (wheels/tyres, glass, lights, spoilers, bumpers, grilles, mirrors, arches, exhausts, livery) — source signals plus vision-judge vehicle-detail and body-completeness verdicts — exposed top-speed/acceleration/grip stats and a 1950s–1990s span. |
| **World, route & scenery** | 15 | Route regions and landmarks from the brief (forest, farmland, village, church, hills, gorge, lake, scenic finish, road, hedges, props, terrain), vision-judge scene/graphics quality (0–10, weighted 65/35) penalized for incomplete shaders or incomplete visible objects, and route readability (progress, sections, finish, minimap). |
| **Nature, atmosphere & audio** | 10 | Runtime synthesized Web Audio graph (context, started sources, oscillators + noise, filters/wave-shaper, node variety); nature/ambience vocabulary (grass, reeds, trees, birds, insects, wind); sky/sun/fog/cloud/shadows; visible wind and wildlife signals. |
| **UI, HUD & mobile** | 10 | HUD signals (speed, gear, RPM, time, position, progress, minimap, best, section), menu (garage, difficulty, controls help, stats, start), no overflow at 390 × 844, visible touch controls/handlers, responsive viewport/media queries and vision-judge UI quality (clarity, layout, overlap, mobile usability). |
| **Engineering & robustness** | 10 | Standalone single-file HTML, no runtime network, clean console/page errors, sensible size/load time, friendly WebGL failure handling, LOW_FX/software renderer mode, safe storage, error UI plus `<noscript>`, and delivered README/source/build files. |
| **Fun, polish & originality** | 10 | Vision-judge graphics/scene/vehicle quality, motion/responsiveness, audio richness, finishing touches (particles, shake, FOV, easing, sky, shadows, results), complete shaders/objects and no visible real manufacturer branding. |

## Score bands

- **90–100 — Exceptional:** shippable small game; would be a strong public demo.
- **75–89 — Strong:** complete, fun, visually convincing; a few rough edges.
- **60–74 — Solid:** playable and complete core, but visibly unfinished areas or shallow craft.
- **40–59 — Partial:** prototype; major systems missing or rough, though playable in some form.
- **0–39 — Incomplete / broken:** cannot play a full race reliably, or violates the task (external assets, missing deliverable, fatal errors).

## Automatic caps and penalties

- Result not runnable from a standalone `file://` `index.html`: **max 40**.
- Requires network or makes runtime network requests: **max 35**.
- Depends on non-inline files / external resource tags (not a single standalone HTML file): **max 60**.
- No start/race control detected by the automated interaction probe: **max 70**.
- Race start/countdown never reaches live driving during the automated probe, or runtime errors are logged after starting the race during the start/drive probe: **max 50**.
- No mobile/touch controls detected: **max 80**.
- Visual audit unavailable at evaluation time (fallback heuristic only): **max 55**.
- Runtime page/console errors during the probe: subtract up to **15** points (`4 × page errors + 2 × console errors`, capped). Point penalties are applied after automatic caps, so they reduce the capped total.
- Vision judge says gameplay is not a recognizable 3D racing game: **max 40**.
- Vision judge says gameplay/camera/scene is not functional/sensible (under terrain or inside objects, upside-down, no coherent car-on-road race view, frozen/wrong gameplay): **max 50**.
- Vision judge says the car shows no forward motion or throttle response in the throttle frames: **max 55**.
- Vision judge says the car is off the road in the straight-throttle frame: subtract **4**.
- Vision judge says vehicle geometry, wheel attachment/placement or body proportions are broken: **max 60**.
- Vision judge says a car body is incomplete (missing roof on a closed car, missing glass, panels, bumpers, lights or wheels/arches, holes or torn/detached parts): **max 55**.
- Vision judge says shaders/materials are incomplete (default/untextured placeholders, unshaded/debug surfaces, missing or broken faces, checkerboards, inconsistent unfinished materials): **max 60**.
- Vision judge says visible objects are incomplete (floating, sunken, clipped, torn or half-built scenery/props/buildings): **max 55**.
- Vision judge says wheels spin backward, stay frozen while the car slides, or rotate around the wrong axis: **max 50**.
- Vision judge says wheel rotation/axis is not correct (wrong axis, sideways, frozen or wobbling wheels): **max 50**.
- Vision judge says wheels point or steer implausibly (e.g. backwards/counter-steering, not attached or not round): **max 55**.
- Vision judge says steering response is wrong or broken: **max 55**.
- Vision judge says menu and race captures do not look like the same game/quality: **max 70** and subtract **4**.
- Vision judge graphics quality ≤ 3/10: **max 60**; vehicle detail ≤ 3/10: **max 58**; scene quality ≤ 3/10: **max 65**; UI quality ≤ 3/10: **max 75**.
- Visible real manufacturer names/logos or copied assets: flagged in notes; results must use original names and branding. Repeated or clear trademark use invalidates a run.

A `null` vision-judge flag means the frame did not allow a confident visual judgment and does not trigger its cap. If the vision judge cannot be reached within its 300-second timeout, the report records the failure and falls back to the source/runtime visual heuristic; no score is invented and the fallback-only result is capped at 55. A later recorded audit can replace that fallback via rescoring. For free-tier runs the judge is attempted once per result and the run pauses/records the limit rather than retrying into a free-tier cap. Rescoring an existing result reuses its recorded visual audit only when the game file, judge prompt version and captured frame set all match; changed frames automatically trigger a new audit, and `--fresh-judge` explicitly requests one. Evaluating existing results never reruns the coding agent or incurs paid model spend.

## Outputs and metadata

The evaluator writes `results/<slug>/evaluation/evaluation.json`, `evaluation/menu.png`, `evaluation/race-start.png`, `evaluation/gameplay.png`, `evaluation/motion.png`, `evaluation/drive-later.png`, `evaluation/car-a.png`, `evaluation/car-b.png`, `evaluation/steer-right.png`, `evaluation/mobile.png`, and `evaluation/visual-judge.json`. The runner records `metadata.json`; the publisher merges the score, band, breakdown, harness and model profile into `data/agents.json` / `data/agents.js`, renders a readable `evaluation.html` report from `evaluation.json` (linked from the leaderboard), and mirrors both to the Threadrun leaderboard. Every run stores `harness: "opencode"`; the visual judge is also invoked through `opencode`.
