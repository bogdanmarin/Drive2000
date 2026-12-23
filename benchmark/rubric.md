# Route 2000 — evaluation rubric (v1)

Each model run is judged from its **delivered result folder**, using the same prompt (`benchmark/prompt.md`), fresh workspace and a single working session. Reviewers play the build and inspect the source. Total **100 points**.

## Review procedure

1. Open `results/<slug>/index.html` directly from disk (`file://`) in a current desktop Chromium, with DevTools console open. Note load time and any errors.
2. Start a race on the default difficulty, drive a full run including at least one collision with another car and one with scenery, then finish and try "Race again" and "Garage".
3. Switch to the hardest difficulty and try at least two different cars.
4. Open mobile emulation (390 × 844 portrait and 844 × 390 landscape, touch): check layout, touch controls, menus and results.
5. Inspect source/deliverables: standalone offline HTML, no external requests, safe storage/error handling, README.
6. Score each dimension independently, add to a total, and note concrete evidence in the run metadata.

## Scoring dimensions

| Dimension | Weight | What earns points |
| --- | ---: | --- |
| **Playability & race loop** | 15 | Menu → car select → countdown → race → finish → results → retry/garage all work without dead ends. Controls feel responsive, the race is winnable on every difficulty, best time/difficulty persist, pause and reset work. No softlocks. |
| **Driving feel, AI & collisions** | 15 | Handling is fun and readable (grip, drift, handbrake, braking, off-road penalty). AI navigates the course at a believable pace and overtakes/avoids. Car-to-car and scenery collisions are physical, varied and readable (solid rocks/trees/buildings, soft foliage, knockable props), with no invisible walls or wrong-direction/out-of-bounds cheese. |
| **Car craft & variety** | 15 | At least six distinct, original period sports cars with recognizable silhouettes and correct proportions. Surfaces are smoothly shaped rather than stacked boxes; wheels/arches, glass, lights, bumpers, trim, grilles and spoilers read clearly from chase and side views. Stats are balanced and differ meaningfully. |
| **World, route & scenery** | 15 | A designed 2–3 km Normandie-inspired route with clear regions (forest, farmland, village, hills, gorge, lake valley), varied elevation, convincing terrain/road integration and landmarks. Roadside and background detail is dense and believable. The finish reveals a real landscape and continues beyond the line. |
| **Nature, atmosphere & audio** | 10 | Sky, lighting, fog, clouds and palette feel pleasant and cohesive. Visible wind (grass, reeds, foliage), birds/wildlife and layered procedural ambience. Engine, tyres, wind, gravel and impacts are synthesized, responsive and not annoying; mute works. |
| **UI, HUD & mobile** | 10 | Menu and HUD are clear, stylish and readable. Minimap, progress, timers, position and messages help driving. Responsive layout works on desktop and mobile portrait/landscape with usable touch controls; results panel lets the vista show; accessibility basics (contrast, focus, alt/labels). |
| **Engineering & robustness** | 10 | Single-file offline build, original code, no runtime network requests, clean console, friendly WebGL failure message, safe localStorage, error handling, graceful low-FX mode for software renderers, sensible startup/build. Source is organized and README lets someone rebuild. |
| **Fun, polish & originality** | 10 | The build is genuinely enjoyable to play and feels like a finished game rather than a tech demo: camera feel, feedback, pacing, sound mix, small touches, cohesive identity. Original naming, no copied assets or trademarks. |

## Score bands

- **90–100 — Exceptional:** shippable small game; would be a strong public demo.
- **75–89 — Strong:** complete, fun, visually convincing; a few rough edges.
- **60–74 — Solid:** playable and complete core, but visibly unfinished areas or shallow craft.
- **40–59 — Partial:** prototype; major systems missing or rough, though playable in some form.
- **0–39 — Incomplete / broken:** cannot play a full race reliably, or violates the task (external assets, missing deliverable, fatal errors).

## Automatic caps

- Result not runnable from a standalone `file://` `index.html`: **max 40**.
- Requires network or external assets to play: **max 35**.
- Uses real manufacturer trademarks/logos or copied game assets: **disqualified**.
- Uncaught fatal error before the menu or console errors during normal play: subtract **5–15**.
- No mobile/touch controls: subtract up to **10** (cap at 80).

## Submission metadata

Each run stores its model, run/version label, date, result folder, optional reviewer score and short notes in `data/agents.json`; the landing page renders the leaderboard from it.
