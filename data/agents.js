window.BENCHMARK_DATA = {
  "schema": 2,
  "updated": "2026-12-24",
  "prompt": "benchmark/prompt.md",
  "promptVersion": "v2",
  "rubric": "benchmark/rubric.md",
  "rubricVersion": "v2",
  "harness": {
    "name": "opencode",
    "command": "opencode",
    "note": "Every run is executed headlessly through the opencode CLI. The harness is recorded on every run and shown on the published leaderboard."
  },
  "evaluation": {
    "script": "benchmark/evaluate.mjs",
    "method": "automated-playwright-v2",
    "rubric": "benchmark/rubric.md",
    "visualJudge": {
      "script": "benchmark/visual-judge.mjs",
      "modelId": "opencode/muse-ember-1.1-free",
      "harness": "opencode",
      "promptVersion": "route2000-visual-judge-v2",
      "note": "Independent vision-language model on a free route; not one of the benchmarked models. One audit per result. It reviews menu, race-start, throttle motion, steering, car close-ups and phone frames and returns a strict JSON visual verdict."
    }
  },
  "constraints": {
    "budgetUsdPerRun": 5,
    "budgetNote": "Per-run safety cap; free routes record $0 API spend, paid routes are metered from local session cost and stopped at the cap.",
    "wallClockSeconds": 2400,
    "maxAttempts": 1,
    "interruptionRetries": 2,
    "oneAgentAtATime": true,
    "machine": {
      "cpuCores": 2,
      "memoryMb": 2048,
      "os": "Linux x64",
      "webgl": "Chromium SwiftShader software renderer"
    },
    "workspace": "Fresh empty directory per model; no seed repository; benchmark/run-benchmark.mjs enforces one agent at a time.",
    "freeTier": {
      "onlyFreeModels": false,
      "routes": [
        "opencode/big-pickle",
        "opencode/deepseek-v4.1-flash-free",
        "opencode/flint-v1.1-free",
        "opencode/hy4-flash-free",
        "opencode/iceman-free",
        "opencode/mimo-v2.6-flash-free",
        "opencode/nemotron-3.5-lightning-free",
        "opencode/nemotron-3.5-super-vl-free",
        "opencode/subq-savant-1.4-free"
      ],
      "dailyLimit": "Free-tier daily request limits are enforced by OpenCode Console and are not numerically published; SubQ Savant 1.4 Free has its own daily request limit.",
      "policy": "One agent at a time. Free routes: one attempt per model per UTC day; stop immediately on rate limit (HTTP 429 / FreeUsageLimitError), record paused and resume after the UTC day resets; never fall back to a paid model. Paid routes: metered from local session cost, stopped at the $5.00 cap, and run as their own scheduled model entries. An attempt interrupted before the clock or budget by a provider/content-filter error is archived and never published as a scored result; paid routes get up to two clean retries within the remaining $5.00 cap, while free routes wait for the UTC reset.",
      "judge": "opencode/muse-ember-1.1-free; one audit per result, no retries.",
      "docs": "https://opencode.ai/docs/console/models/"
    },
    "evaluation": {
      "judgeBudgetExcluded": true,
      "judgeUsesFreeTier": true
    },
    "routes": "Free and paid OpenCode routes; each run is capped at $5.00 and recorded with its harness and API spend.",
    "paidModels": {
      "enabled": true,
      "budgetUsdPerRun": 5,
      "note": "Paid models are billed routes and run under the same $5.00 per-run safety cap; free-tier cadence does not apply to them, and free runs never fall back to paid models."
    }
  },
  "counts": {
    "runs": 11,
    "completed": 6,
    "playable": 6,
    "scored": 6,
    "proposed": 11,
    "proposedComplete": 6,
    "models": 11
  },
  "profiles": [
    {
      "key": "big-pickle",
      "name": "Big Pickle",
      "creator": "Undisclosed stealth model",
      "parameters": "Undisclosed (stealth preview)",
      "architecture": "Undisclosed",
      "context": "Undisclosed",
      "maxOutput": "Undisclosed",
      "released": "Free preview, 2026",
      "license": "Proprietary free preview",
      "input": "Text",
      "pricing": "Free for a limited time on OpenCode",
      "sources": [
        "https://opencode.ai/docs/console/models/"
      ],
      "runSlugs": [
        "big-pickle"
      ],
      "completedRuns": 1,
      "bestScore": 46,
      "bestRunSlug": "big-pickle",
      "bestFixedRunSlug": "big-pickle"
    },
    {
      "key": "claude-haiku-5-5",
      "name": "Claude Haiku 5.5",
      "creator": "Anthropic",
      "parameters": "Undisclosed (proprietary)",
      "architecture": "Adaptive thinking with effort control; 1M-token tokenizer generation",
      "context": "1M tokens",
      "maxOutput": "128K tokens",
      "released": "2026-10-07",
      "license": "Proprietary",
      "input": "Text, image, PDF",
      "pricing": "$0.10 / $0.50 per 1M tokens up to 100K context ($0.50 / $2.50 above)",
      "sources": [
        "https://platform.claude.com/docs/en/models/haiku-5-5/overview",
        "https://www.anthropic.com/claude-haiku-5-5",
        "https://openrouter.ai/anthropic/claude-haiku-5.5"
      ],
      "runSlugs": [
        "claude-haiku-5-5"
      ],
      "completedRuns": 1,
      "bestScore": 46,
      "bestRunSlug": "claude-haiku-5-5",
      "bestFixedRunSlug": "claude-haiku-5-5"
    },
    {
      "key": "claude-opus-5-6",
      "name": "Claude Opus 5.6",
      "creator": "Anthropic",
      "parameters": "Undisclosed (proprietary)",
      "architecture": "Hybrid reasoning with always-on adaptive thinking and effort control",
      "context": "1M tokens",
      "maxOutput": "128K tokens",
      "released": "2026-12-21",
      "license": "Proprietary",
      "input": "Text, image, PDF",
      "pricing": "$4 / $20 per 1M tokens (cache read $0.20, 5m cache write $5, 1h cache write $8)",
      "sources": [
        "https://platform.claude.com/docs/en/models/opus-5-6/overview",
        "https://www.anthropic.com/claude-opus-5-6-and-sonnet-5-6",
        "https://openrouter.ai/anthropic/claude-opus-5.6"
      ],
      "runSlugs": [
        "claude-opus-5-6"
      ],
      "completedRuns": 1,
      "bestScore": 50,
      "bestRunSlug": "claude-opus-5-6",
      "bestFixedRunSlug": null
    },
    {
      "key": "deepseek-v4.1-flash-free",
      "name": "DeepSeek V4.1 Flash 1214 Free",
      "creator": "DeepSeek-AI",
      "parameters": "763B total (552B backbone + ~196B Engram + ~14B DSpark); 8B active prefill / 16B decode",
      "architecture": "Causal Encoder-Decoder MoE, CSA2 sparse attention and FP4 KV cache",
      "context": "1M tokens",
      "maxOutput": "384K tokens",
      "released": "2026-09-10; 1214 checkpoint 2026-12-14",
      "license": "Open weights (MIT)",
      "input": "Text, image",
      "pricing": "Free for a limited time on OpenCode; list $0.15 / $0.60 per 1M tokens",
      "sources": [
        "https://opencode.ai/docs/console/models/",
        "https://huggingface.co/deepseek-ai/DeepSeek-V4.1-Flash"
      ],
      "runSlugs": [
        "deepseek-v4.1-flash-free"
      ],
      "completedRuns": 1,
      "bestScore": 42,
      "bestRunSlug": "deepseek-v4.1-flash-free",
      "bestFixedRunSlug": "deepseek-v4.1-flash-free"
    },
    {
      "key": "flint-1.1-free",
      "name": "Flint 1.1 Free",
      "creator": "Undisclosed (OpenCode free preview)",
      "parameters": "Undisclosed",
      "architecture": "Undisclosed",
      "context": "Undisclosed",
      "maxOutput": "Undisclosed",
      "released": "Free preview, 2026",
      "license": "Proprietary free preview",
      "input": "Text",
      "pricing": "Free for a limited time on OpenCode",
      "sources": [
        "https://opencode.ai/docs/console/models/"
      ],
      "runSlugs": [
        "flint-1.1-free"
      ],
      "completedRuns": 0,
      "bestScore": null,
      "bestRunSlug": null,
      "bestFixedRunSlug": null
    },
    {
      "key": "hy4-flash-free",
      "name": "Hy4 flash Free",
      "creator": "Undisclosed (OpenCode free preview)",
      "parameters": "Undisclosed",
      "architecture": "Undisclosed",
      "context": "Undisclosed",
      "maxOutput": "Undisclosed",
      "released": "Free preview, 2026",
      "license": "Proprietary free preview",
      "input": "Text",
      "pricing": "Free for a limited time on OpenCode; list $0.834 / $2.501 per 1M tokens",
      "sources": [
        "https://opencode.ai/docs/console/models/"
      ],
      "runSlugs": [
        "hy4-flash-free"
      ],
      "completedRuns": 1,
      "bestScore": 42,
      "bestRunSlug": "hy4-flash-free",
      "bestFixedRunSlug": "hy4-flash-free"
    },
    {
      "key": "iceman-free",
      "name": "Iceman Free",
      "creator": "Undisclosed stealth model",
      "parameters": "Undisclosed (stealth preview)",
      "architecture": "Undisclosed",
      "context": "Undisclosed",
      "maxOutput": "Undisclosed",
      "released": "Free preview, 2026",
      "license": "Proprietary free preview",
      "input": "Text",
      "pricing": "Free for a limited time on OpenCode",
      "sources": [
        "https://opencode.ai/docs/console/models/"
      ],
      "runSlugs": [
        "iceman-free"
      ],
      "completedRuns": 0,
      "bestScore": null,
      "bestRunSlug": null,
      "bestFixedRunSlug": null
    },
    {
      "key": "mimo-v2.6-flash-free",
      "name": "MiMo-V2.6-Flash Free",
      "creator": "Xiaomi MiMo",
      "parameters": "309B total · 15B active (Mixture-of-Experts)",
      "architecture": "Hybrid-attention sparse MoE, natively multimodal",
      "context": "1M tokens",
      "maxOutput": "128K tokens",
      "released": "2026-09-21",
      "license": "Open weights",
      "input": "Text, image, video, audio",
      "pricing": "Free for a limited time on OpenCode",
      "sources": [
        "https://opencode.ai/docs/console/models/",
        "https://mimo.mi.com/models/en-US/mimo-v2.6-flash",
        "https://openrouter.ai/xiaomi/mimo-v2.6-flash"
      ],
      "runSlugs": [
        "mimo-v2.6-flash-free"
      ],
      "completedRuns": 0,
      "bestScore": null,
      "bestRunSlug": null,
      "bestFixedRunSlug": null
    },
    {
      "key": "nemotron-3.5-lightning-free",
      "name": "Nemotron 3.5 Lightning Free",
      "creator": "NVIDIA",
      "parameters": "30B total · 3B active (LatentMoE)",
      "architecture": "Mamba-2 + MoE + Attention hybrid",
      "context": "1M tokens",
      "maxOutput": "Undisclosed",
      "released": "2026-08-11",
      "license": "OpenMDW 1.1",
      "input": "Text",
      "pricing": "Free for a limited time on OpenCode",
      "sources": [
        "https://opencode.ai/docs/console/models/",
        "https://build.nvidia.com/nvidia/nemotron-3.5-lightning-30b-a3b/modelcard",
        "https://research.nvidia.com/labs/nemotron/Nemotron-3.5-Super-and-Lightning/"
      ],
      "runSlugs": [
        "nemotron-3.5-lightning-free"
      ],
      "completedRuns": 0,
      "bestScore": null,
      "bestRunSlug": null,
      "bestFixedRunSlug": null
    },
    {
      "key": "nemotron-3.5-super-vl-free",
      "name": "Nemotron 3.5 Super VL Free",
      "creator": "NVIDIA",
      "parameters": "120B total · 12B active",
      "architecture": "Mamba-2/Transformer hybrid MoE + C-RADIO vision encoder",
      "context": "1M tokens",
      "maxOutput": "Undisclosed",
      "released": "2026-10-14",
      "license": "OpenMDW 1.1",
      "input": "Text, image, video",
      "pricing": "Free for a limited time on OpenCode",
      "sources": [
        "https://opencode.ai/docs/console/models/",
        "https://research.nvidia.com/labs/nemotron/Nemotron-3.5-Super-and-Lightning/",
        "https://catalog.ngc.nvidia.com/orgs/nim/nvidia/models/nemotron-3.5-super-vl-120b-a12b"
      ],
      "runSlugs": [
        "nemotron-3.5-super-vl-free"
      ],
      "completedRuns": 0,
      "bestScore": null,
      "bestRunSlug": null,
      "bestFixedRunSlug": null
    },
    {
      "key": "subq-savant-1.4-free",
      "name": "SubQ Savant 1.4 Free",
      "creator": "Subquadratic",
      "parameters": "Undisclosed; third-party estimate ~800B total / ~49B active (±40)",
      "architecture": "Subquadratic Sparse Attention (SSA), always-on reasoning",
      "context": "4M tokens",
      "maxOutput": "4M tokens (shared with input)",
      "released": "2026-12-02",
      "license": "Proprietary",
      "input": "Text, image, PDF",
      "pricing": "Free for a limited time on OpenCode (own daily request limit); list $0.10 / $0.50 per 1M tokens",
      "sources": [
        "https://opencode.ai/docs/console/models/",
        "https://docs.subq.ai/using-the-api/models/",
        "https://theaggregate.ai/model?slug=subq-savant"
      ],
      "runSlugs": [
        "subq-savant-1.4-free"
      ],
      "completedRuns": 1,
      "bestScore": 55,
      "bestRunSlug": "subq-savant-1.4-free",
      "bestFixedRunSlug": "subq-savant-1.4-free"
    }
  ],
  "runs": [
    {
      "slug": "subq-savant-1.4-free",
      "agent": "SubQ Savant 1.4 Free",
      "run": "v2",
      "profile": "subq-savant-1.4-free",
      "creator": "Subquadratic",
      "modelId": "opencode/subq-savant-1.4-free",
      "harness": "opencode",
      "date": "2026-12-23",
      "status": "completed",
      "proposed": true,
      "freeRoute": true,
      "result": "Route 2000 — Normandie",
      "summary": "Free-route Route 2000 benchmark run through opencode (prompt v2).",
      "game": "results/subq-savant-1.4-free/index.html",
      "fixedGame": "results/subq-savant-1.4-free/fixed.html",
      "fixedVersion": "33f6681a",
      "fixedLabel": "After-fix build",
      "fixedSummary": "Bug-fixed playable build; the benchmark score is for the original index.html.",
      "fixedNotes": [
        "Removed the menu backdrop blur that made the car and scenery unreadable.",
        "Added a gentle road-following assist when no steering input is held so straight throttle stays on the road.",
        "Converted touch controls to accessible buttons with clear LEFT/RIGHT labels.",
        "Scaled the chase camera for portrait screens so the car no longer dominates the mobile view.",
        "Synced the camera anchor's vertical position to the damped car height so the chase camera follows road elevation and stays above the terrain."
      ],
      "source": "results/subq-savant-1.4-free/",
      "thumbnail": "results/subq-savant-1.4-free/evaluation/gameplay.png",
      "score": 55,
      "budgetUsd": 5,
      "costUsd": 0,
      "scoreBand": "Partial",
      "scoreBreakdown": {
        "playability": 15,
        "driving": 13.5,
        "cars": 13.9,
        "world": 12,
        "natureAudio": 10,
        "uiMobile": 7.5,
        "engineering": 9.7,
        "fun": 8.2
      },
      "evaluationMethod": "automated-playwright-v2",
      "evaluatedAt": "2026-12-23T22:16:23.986Z",
      "evaluation": "results/subq-savant-1.4-free/evaluation/evaluation.json",
      "evaluationPage": "results/subq-savant-1.4-free/evaluation.html",
      "dimensions": [
        {
          "key": "playability",
          "label": "Playability & race loop",
          "score": 15,
          "max": 15
        },
        {
          "key": "driving",
          "label": "Driving feel, AI & collisions",
          "score": 13.5,
          "max": 15
        },
        {
          "key": "cars",
          "label": "Car craft & variety",
          "score": 13.9,
          "max": 15
        },
        {
          "key": "world",
          "label": "World, route & scenery",
          "score": 12,
          "max": 15
        },
        {
          "key": "natureAudio",
          "label": "Nature, atmosphere & audio",
          "score": 10,
          "max": 10
        },
        {
          "key": "uiMobile",
          "label": "UI, HUD & mobile",
          "score": 7.5,
          "max": 10
        },
        {
          "key": "engineering",
          "label": "Engineering & robustness",
          "score": 9.7,
          "max": 10
        },
        {
          "key": "fun",
          "label": "Fun, polish & originality",
          "score": 8.2,
          "max": 10
        }
      ],
      "visualAudit": {
        "ok": false,
        "model": "opencode/muse-ember-1.1-free",
        "promptVersion": "route2000-visual-judge-v2",
        "report": "results/subq-savant-1.4-free/evaluation/visual-judge.json",
        "verdict": null,
        "error": "visual judge timed out"
      },
      "notes": [
        "Visual audit unavailable; source/runtime fallback only (strict frame-audit caps could not be applied)"
      ],
      "caps": [
        {
          "cap": 55,
          "reason": "Visual audit unavailable; source/runtime fallback only (strict frame-audit caps could not be applied)"
        }
      ],
      "knownGaps": [],
      "rank": 1
    },
    {
      "slug": "claude-opus-5-6",
      "agent": "Claude Opus 5.6",
      "run": "v2",
      "profile": "claude-opus-5-6",
      "creator": "Anthropic",
      "modelId": "openrouter/anthropic/claude-opus-5.6",
      "harness": "opencode",
      "date": "2026-12-24",
      "status": "completed",
      "proposed": true,
      "freeRoute": false,
      "result": "Route 2000 — Normandie",
      "summary": "A single-player, point-to-point road race across an imagined Normandie: beech forest, farmland, a half-timbered village, open hills, a rocky gorge and a lakeside belvédère. Eight original cars, four rivals, three difficulty levels.",
      "game": "results/claude-opus-5-6/index.html",
      "fixedGame": null,
      "fixedVersion": null,
      "fixedLabel": null,
      "fixedSummary": null,
      "fixedNotes": null,
      "source": "results/claude-opus-5-6/",
      "thumbnail": "results/claude-opus-5-6/evaluation/gameplay.png",
      "score": 50,
      "budgetUsd": 5,
      "costUsd": 4.486528,
      "scoreBand": "Partial",
      "scoreBreakdown": {
        "playability": 15,
        "driving": 15,
        "cars": 13.3,
        "world": 9.8,
        "natureAudio": 9.1,
        "uiMobile": 9.2,
        "engineering": 10,
        "fun": 7.3
      },
      "evaluationMethod": "automated-playwright-v2",
      "evaluatedAt": "2026-12-24T12:59:01.717Z",
      "evaluation": "results/claude-opus-5-6/evaluation/evaluation.json",
      "evaluationPage": "results/claude-opus-5-6/evaluation.html",
      "dimensions": [
        {
          "key": "playability",
          "label": "Playability & race loop",
          "score": 15,
          "max": 15
        },
        {
          "key": "driving",
          "label": "Driving feel, AI & collisions",
          "score": 15,
          "max": 15
        },
        {
          "key": "cars",
          "label": "Car craft & variety",
          "score": 13.3,
          "max": 15
        },
        {
          "key": "world",
          "label": "World, route & scenery",
          "score": 9.8,
          "max": 15
        },
        {
          "key": "natureAudio",
          "label": "Nature, atmosphere & audio",
          "score": 9.1,
          "max": 10
        },
        {
          "key": "uiMobile",
          "label": "UI, HUD & mobile",
          "score": 9.2,
          "max": 10
        },
        {
          "key": "engineering",
          "label": "Engineering & robustness",
          "score": 10,
          "max": 10
        },
        {
          "key": "fun",
          "label": "Fun, polish & originality",
          "score": 7.3,
          "max": 10
        }
      ],
      "visualAudit": {
        "ok": true,
        "model": "opencode/muse-ember-1.1-free",
        "promptVersion": "route2000-visual-judge-v2",
        "report": "results/claude-opus-5-6/evaluation/visual-judge.json",
        "verdict": {
          "gameplay_recognizable_3d_racer": true,
          "gameplay_functional": false,
          "camera_and_scene_sensible": false,
          "menu_race_consistent": true,
          "car_on_road_at_throttle": true,
          "throttle_motion_detected": true,
          "vehicle_geometry_correct": true,
          "car_body_complete": true,
          "shaders_materials_complete": true,
          "all_visible_objects_complete": false,
          "wheel_rotation_axis_correct": null,
          "wheels_roll_direction_correct": null,
          "wheels_steer_plausible": null,
          "steering_response_correct": true,
          "graphics_quality": 6,
          "vehicle_detail": 5,
          "scene_quality": 6,
          "ui_quality": 7,
          "issues": [
            "race-start.png is a solid pale-blue void with no car, road, terrain or scenery despite the HUD showing 53 km/h at 0:01.82",
            "steer-right.png has a huge dark tree canopy clipping across and obscuring the right side of the camera view",
            "drive-later.png shows the car deep off-road in featureless grass with no road visible",
            "Rear close-ups show the wheels only as tiny dark edges, so wheel rotation and front-wheel steering cannot be verified",
            "Two small exhaust-like protrusions hang oddly below the rear plate in the close-ups",
            "The player's rear bodywork is rough, with a plain grey rear panel and flat pink taillight blocks compared with the polished menu render",
            "Four lower menu car cards are empty dark-green tiles with no car images"
          ],
          "summary": "A recognizable stylized 3D racer with clear throttle motion and correct rightward steering, undermined by a blank sky-only race-start camera, severe tree clipping while steering, off-road excursions, and barely visible wheels."
        },
        "error": null
      },
      "notes": [
        "Visual judge: race gameplay presentation is broken, frozen or non-functional",
        "Visual judge: camera/scene view is clipped, inverted, under terrain or incoherent",
        "Visual judge: visible objects/scenery are incomplete, floating, torn or half-built",
        "Visual judge: race-start.png is a solid pale-blue void with no car, road, terrain or scenery despite the HUD showing 53 km/h at 0:01.82",
        "Visual judge: steer-right.png has a huge dark tree canopy clipping across and obscuring the right side of the camera view",
        "Visual judge: drive-later.png shows the car deep off-road in featureless grass with no road visible",
        "Visual judge: Rear close-ups show the wheels only as tiny dark edges, so wheel rotation and front-wheel steering cannot be verified"
      ],
      "caps": [
        {
          "cap": 50,
          "reason": "Visual judge: race gameplay presentation is broken, frozen or non-functional"
        },
        {
          "cap": 55,
          "reason": "Visual judge: camera/scene view is clipped, inverted, under terrain or incoherent"
        },
        {
          "cap": 55,
          "reason": "Visual judge: visible objects/scenery are incomplete, floating, torn or half-built"
        }
      ],
      "knownGaps": [],
      "rank": 2
    },
    {
      "slug": "big-pickle",
      "agent": "Big Pickle",
      "run": "v2",
      "profile": "big-pickle",
      "creator": "Undisclosed stealth model",
      "modelId": "opencode/big-pickle",
      "harness": "opencode",
      "date": "2026-12-23",
      "status": "completed",
      "proposed": true,
      "freeRoute": true,
      "result": "Route 2000 — Normandie",
      "summary": "A self-contained, offline browser 3D road-racing game inspired by late-90s European point-to-point sports car runs (Normandie countryside). Original cars, names, track, art, and procedural audio only.",
      "game": "results/big-pickle/index.html",
      "fixedGame": "results/big-pickle/fixed.html",
      "fixedVersion": "636f73e5",
      "fixedLabel": "After-fix build",
      "fixedSummary": "Bug-fixed playable build; the benchmark score is for the original index.html.",
      "fixedNotes": [
        "Fixed the GO! hint staying on screen through the whole race.",
        "Rebuilt wheel meshes so tyres, rims, spokes and tread roll around the axle in the travel direction.",
        "Grounded scenery on the terrain shelf, clustered tree foliage, darkened glass and brought the chase camera closer.",
        "Converted touch controls to real buttons, removed mobile overflow and improved HUD layout."
      ],
      "source": "results/big-pickle/",
      "thumbnail": "results/big-pickle/evaluation/gameplay.png",
      "score": 46,
      "budgetUsd": 5,
      "costUsd": 0,
      "scoreBand": "Partial",
      "scoreBreakdown": {
        "playability": 15,
        "driving": 14,
        "cars": 13,
        "world": 10.5,
        "natureAudio": 10,
        "uiMobile": 7.1,
        "engineering": 9.7,
        "fun": 7.2
      },
      "evaluationMethod": "automated-playwright-v2",
      "evaluatedAt": "2026-12-23T22:13:00.963Z",
      "evaluation": "results/big-pickle/evaluation/evaluation.json",
      "evaluationPage": "results/big-pickle/evaluation.html",
      "dimensions": [
        {
          "key": "playability",
          "label": "Playability & race loop",
          "score": 15,
          "max": 15
        },
        {
          "key": "driving",
          "label": "Driving feel, AI & collisions",
          "score": 14,
          "max": 15
        },
        {
          "key": "cars",
          "label": "Car craft & variety",
          "score": 13,
          "max": 15
        },
        {
          "key": "world",
          "label": "World, route & scenery",
          "score": 10.5,
          "max": 15
        },
        {
          "key": "natureAudio",
          "label": "Nature, atmosphere & audio",
          "score": 10,
          "max": 10
        },
        {
          "key": "uiMobile",
          "label": "UI, HUD & mobile",
          "score": 7.1,
          "max": 10
        },
        {
          "key": "engineering",
          "label": "Engineering & robustness",
          "score": 9.7,
          "max": 10
        },
        {
          "key": "fun",
          "label": "Fun, polish & originality",
          "score": 7.2,
          "max": 10
        }
      ],
      "visualAudit": {
        "ok": true,
        "model": "opencode/muse-ember-1.1-free",
        "promptVersion": "route2000-visual-judge-v2",
        "report": "results/big-pickle/evaluation/visual-judge.json",
        "verdict": {
          "gameplay_recognizable_3d_racer": true,
          "gameplay_functional": true,
          "camera_and_scene_sensible": true,
          "menu_race_consistent": false,
          "car_on_road_at_throttle": true,
          "throttle_motion_detected": true,
          "vehicle_geometry_correct": false,
          "car_body_complete": false,
          "shaders_materials_complete": false,
          "all_visible_objects_complete": false,
          "wheel_rotation_axis_correct": false,
          "wheels_roll_direction_correct": false,
          "wheels_steer_plausible": false,
          "steering_response_correct": null,
          "graphics_quality": 3,
          "vehicle_detail": 2,
          "scene_quality": 4,
          "ui_quality": 4,
          "issues": [
            "GO! prompt remains overlaid in every race frame long after the start",
            "Rear wheels appear as thin circular rings facing the camera, across the expected axle, detached-looking, treadless/spokeless and identical in car-a/car-b despite forward motion",
            "Car is a boxy flat-red slab from the rear with no readable roof, pillars, glass, wheel arches, bumpers or detailed lights/trim, plus an unexplained white blob on the roof",
            "Trees are sphere-on-stick blobs, poles are bare sticks, grass/sky are flat bands, and distant black rocks appear floating at the horizon",
            "Polished detailed menu/garage contrasts sharply with the primitive low-poly race rendering",
            "Drive-later frame shows the car drifting off the left edge onto grass while the road curves right",
            "Mobile portrait view clips the ROUTE gantry text, overlaps GET READY with the car, truncates HANDBRAKE, and overlaps BRAKE/GAS buttons with the tip panel"
          ],
          "summary": "A moving third-person road racer with readable HUD, but the race view is primitive and inconsistent with the polished menu, the car body and ring-like wrongly oriented wheels are visibly broken, and mobile UI is clipped/overlapping."
        },
        "error": null
      },
      "notes": [
        "Visual judge: vehicle geometry, proportions or wheel placement is visibly broken",
        "Visual judge: car body is incomplete (missing roof, glass, panels, wheels or detached parts)",
        "Visual judge: visible surfaces use incomplete or placeholder shaders/materials",
        "Visual judge: visible objects/scenery are incomplete, floating, torn or half-built",
        "Visual judge: wheels spin around the wrong axis, roll backward or stay frozen while moving",
        "Visual judge: wheels point or steer implausibly, are detached or not round",
        "Visual judge: menu and race captures do not look like the same game/quality",
        "Visual judge: graphics quality is 3/10",
        "Visual judge: vehicle detail is 2/10",
        "Visual judge: GO! prompt remains overlaid in every race frame long after the start",
        "Visual judge: Rear wheels appear as thin circular rings facing the camera, across the expected axle, detached-looking, treadless/spokeless and identical in car-a/car-b despite forward motion",
        "Visual judge: Car is a boxy flat-red slab from the rear with no readable roof, pillars, glass, wheel arches, bumpers or detailed lights/trim, plus an unexplained white blob on the roof",
        "Visual judge: Trees are sphere-on-stick blobs, poles are bare sticks, grass/sky are flat bands, and distant black rocks appear floating at the horizon"
      ],
      "caps": [
        {
          "cap": 60,
          "reason": "Visual judge: vehicle geometry, proportions or wheel placement is visibly broken"
        },
        {
          "cap": 55,
          "reason": "Visual judge: car body is incomplete (missing roof, glass, panels, wheels or detached parts)"
        },
        {
          "cap": 60,
          "reason": "Visual judge: visible surfaces use incomplete or placeholder shaders/materials"
        },
        {
          "cap": 55,
          "reason": "Visual judge: visible objects/scenery are incomplete, floating, torn or half-built"
        },
        {
          "cap": 50,
          "reason": "Visual judge: wheels spin around the wrong axis, roll backward or stay frozen while moving"
        },
        {
          "cap": 55,
          "reason": "Visual judge: wheels point or steer implausibly, are detached or not round"
        },
        {
          "cap": 70,
          "reason": "Visual judge: menu and race captures do not look like the same game/quality"
        },
        {
          "cap": 60,
          "reason": "Visual judge: graphics quality is 3/10"
        },
        {
          "cap": 58,
          "reason": "Visual judge: vehicle detail is 2/10"
        }
      ],
      "knownGaps": [],
      "rank": 3
    },
    {
      "slug": "claude-haiku-5-5",
      "agent": "Claude Haiku 5.5",
      "run": "v2",
      "profile": "claude-haiku-5-5",
      "creator": "Anthropic",
      "modelId": "openrouter/anthropic/claude-haiku-5.5",
      "harness": "opencode",
      "date": "2026-12-24",
      "status": "completed",
      "proposed": true,
      "freeRoute": false,
      "result": "Route 2000 — Normandie",
      "summary": "An original point-to-point 3D sports-car racing game built with Three.js. Original cars, track, art and audio; no third-party assets.",
      "game": "results/claude-haiku-5-5/index.html",
      "fixedGame": "results/claude-haiku-5-5/fixed.html",
      "fixedVersion": "5aae3a8b",
      "fixedLabel": "After-fix build",
      "fixedSummary": "Bug-fixed playable build; the benchmark score is for the original index.html.",
      "fixedNotes": [
        "Fixed terrain height sampling (world coordinates) and widened/lowered the road shelf so terrain triangles can no longer cover the asphalt or place backdrop mountains on the road.",
        "Removed the shoulder mesh that incorrectly spanned the full road width; added dark textured asphalt, crisp white edge lines, dashed yellow centre line, gravel shoulders and a continuous red/white roadside barrier.",
        "Kept the car inside the barrier and out of hills/mountains; added start/finish bounds and moved the AI grid ahead with staggered lanes to prevent the start pile-up.",
        "Snapped the chase camera to the player at race start so desktop and mobile race views no longer begin inside terrain or mountains.",
        "Fixed the mobile HUD/touch layout, replaced missing steering glyphs with L/R labels, and rendered the HUD/minimap during the countdown."
      ],
      "source": "results/claude-haiku-5-5/",
      "thumbnail": "results/claude-haiku-5-5/evaluation/gameplay.png",
      "score": 46,
      "budgetUsd": 5,
      "costUsd": 0.546051,
      "scoreBand": "Partial",
      "scoreBreakdown": {
        "playability": 15,
        "driving": 13.8,
        "cars": 12.1,
        "world": 10.2,
        "natureAudio": 9.8,
        "uiMobile": 9.1,
        "engineering": 10,
        "fun": 7.2
      },
      "evaluationMethod": "automated-playwright-v2",
      "evaluatedAt": "2026-12-24T11:32:10.380Z",
      "evaluation": "results/claude-haiku-5-5/evaluation/evaluation.json",
      "evaluationPage": "results/claude-haiku-5-5/evaluation.html",
      "dimensions": [
        {
          "key": "playability",
          "label": "Playability & race loop",
          "score": 15,
          "max": 15
        },
        {
          "key": "driving",
          "label": "Driving feel, AI & collisions",
          "score": 13.8,
          "max": 15
        },
        {
          "key": "cars",
          "label": "Car craft & variety",
          "score": 12.1,
          "max": 15
        },
        {
          "key": "world",
          "label": "World, route & scenery",
          "score": 10.2,
          "max": 15
        },
        {
          "key": "natureAudio",
          "label": "Nature, atmosphere & audio",
          "score": 9.8,
          "max": 10
        },
        {
          "key": "uiMobile",
          "label": "UI, HUD & mobile",
          "score": 9.1,
          "max": 10
        },
        {
          "key": "engineering",
          "label": "Engineering & robustness",
          "score": 10,
          "max": 10
        },
        {
          "key": "fun",
          "label": "Fun, polish & originality",
          "score": 7.2,
          "max": 10
        }
      ],
      "visualAudit": {
        "ok": true,
        "model": "opencode/muse-ember-1.1-free",
        "promptVersion": "route2000-visual-judge-v2",
        "report": "results/claude-haiku-5-5/evaluation/visual-judge.json",
        "verdict": {
          "gameplay_recognizable_3d_racer": true,
          "gameplay_functional": false,
          "camera_and_scene_sensible": false,
          "menu_race_consistent": false,
          "car_on_road_at_throttle": true,
          "throttle_motion_detected": true,
          "vehicle_geometry_correct": false,
          "car_body_complete": false,
          "shaders_materials_complete": false,
          "all_visible_objects_complete": false,
          "wheel_rotation_axis_correct": null,
          "wheels_roll_direction_correct": null,
          "wheels_steer_plausible": null,
          "steering_response_correct": null,
          "graphics_quality": 3,
          "vehicle_detail": 2,
          "scene_quality": 3,
          "ui_quality": 4,
          "issues": [
            "Menu title 'ROUTE 2000' is cropped at the top edge of menu.png",
            "Desktop race scene is featureless flat-colour road, grass and pyramid mountains with sphere/cone trees and no textures or detailed props",
            "Opponent cars interpenetrate and tilt into a pile-up ahead of the player in gameplay.png, motion.png and car-b.png",
            "Player speed stays frozen at 8 km/h and distance at 0.01 km across the 2-4 second frames while blocked behind the pile-up",
            "Player car reads as a boxy blue/black slab from the rear with wheels, wheel arches, pillars/glass delineation and trim barely visible and a small dangling loop below the rear bumper",
            "Drive-later.png shows the player car off the road on a grass hillside beside a bush intersecting/occluding the car, with a tilted scene",
            "Mobile.png shows a solid dark-green void with no visible car, road or scenery, only the countdown '2'",
            "Mobile HUD and touch controls overlap each other and the speedometer, steering icons render as missing-glyph boxes, and the top HUD/minimap are clipped",
            "Wheels are too small, dark and hidden in the rear chase crops to verify rotation axis, roll direction or front-wheel steering"
          ],
          "summary": "A crude flat-colour 3D racer with a comparatively polished menu but interpenetrating/piled-up opponents, boxy incomplete cars, off-road later driving and a completely broken mobile void view."
        },
        "error": null
      },
      "notes": [
        "Visual judge: race gameplay presentation is broken, frozen or non-functional",
        "Visual judge: camera/scene view is clipped, inverted, under terrain or incoherent",
        "Visual judge: vehicle geometry, proportions or wheel placement is visibly broken",
        "Visual judge: car body is incomplete (missing roof, glass, panels, wheels or detached parts)",
        "Visual judge: visible surfaces use incomplete or placeholder shaders/materials",
        "Visual judge: visible objects/scenery are incomplete, floating, torn or half-built",
        "Visual judge: menu and race captures do not look like the same game/quality",
        "Visual judge: graphics quality is 3/10",
        "Visual judge: vehicle detail is 2/10",
        "Visual judge: scene quality is 3/10",
        "Visual judge: Menu title 'ROUTE 2000' is cropped at the top edge of menu.png",
        "Visual judge: Desktop race scene is featureless flat-colour road, grass and pyramid mountains with sphere/cone trees and no textures or detailed props",
        "Visual judge: Opponent cars interpenetrate and tilt into a pile-up ahead of the player in gameplay.png, motion.png and car-b.png",
        "Visual judge: Player speed stays frozen at 8 km/h and distance at 0.01 km across the 2-4 second frames while blocked behind the pile-up"
      ],
      "caps": [
        {
          "cap": 50,
          "reason": "Visual judge: race gameplay presentation is broken, frozen or non-functional"
        },
        {
          "cap": 55,
          "reason": "Visual judge: camera/scene view is clipped, inverted, under terrain or incoherent"
        },
        {
          "cap": 60,
          "reason": "Visual judge: vehicle geometry, proportions or wheel placement is visibly broken"
        },
        {
          "cap": 55,
          "reason": "Visual judge: car body is incomplete (missing roof, glass, panels, wheels or detached parts)"
        },
        {
          "cap": 60,
          "reason": "Visual judge: visible surfaces use incomplete or placeholder shaders/materials"
        },
        {
          "cap": 55,
          "reason": "Visual judge: visible objects/scenery are incomplete, floating, torn or half-built"
        },
        {
          "cap": 70,
          "reason": "Visual judge: menu and race captures do not look like the same game/quality"
        },
        {
          "cap": 60,
          "reason": "Visual judge: graphics quality is 3/10"
        },
        {
          "cap": 58,
          "reason": "Visual judge: vehicle detail is 2/10"
        },
        {
          "cap": 65,
          "reason": "Visual judge: scene quality is 3/10"
        }
      ],
      "knownGaps": [],
      "rank": 4
    },
    {
      "slug": "deepseek-v4.1-flash-free",
      "agent": "DeepSeek V4.1 Flash 1214 Free",
      "run": "v2",
      "profile": "deepseek-v4.1-flash-free",
      "creator": "DeepSeek-AI",
      "modelId": "opencode/deepseek-v4.1-flash-free",
      "harness": "opencode",
      "date": "2026-12-23",
      "status": "completed",
      "proposed": true,
      "freeRoute": true,
      "result": "Route 2000 — Normandie",
      "summary": "Free-route Route 2000 benchmark run through opencode (prompt v2).",
      "game": "results/deepseek-v4.1-flash-free/index.html",
      "fixedGame": "results/deepseek-v4.1-flash-free/fixed.html",
      "fixedVersion": "927730fd",
      "fixedLabel": "After-fix build",
      "fixedSummary": "Bug-fixed playable build; the benchmark score is for the original index.html.",
      "fixedNotes": [
        "Fixed the first-frame AI crash: o.speed was undefined in CarEntity.updateAI, producing NaN and a TypeError that stopped the race loop.",
        "Initialized entity speed on spawn/reset and used the AI velocity field fallback when avoiding other cars.",
        "Synced the player car mesh to physics state on every update step so the car and chase camera travel together."
      ],
      "source": "results/deepseek-v4.1-flash-free/",
      "thumbnail": "results/deepseek-v4.1-flash-free/evaluation/gameplay.png",
      "score": 42,
      "budgetUsd": 5,
      "costUsd": 0,
      "scoreBand": "Partial",
      "scoreBreakdown": {
        "playability": 11,
        "driving": 11.5,
        "cars": 14.3,
        "world": 12.6,
        "natureAudio": 9.3,
        "uiMobile": 8.5,
        "engineering": 8.7,
        "fun": 8.5
      },
      "evaluationMethod": "automated-playwright-v2",
      "evaluatedAt": "2026-12-23T22:15:13.191Z",
      "evaluation": "results/deepseek-v4.1-flash-free/evaluation/evaluation.json",
      "evaluationPage": "results/deepseek-v4.1-flash-free/evaluation.html",
      "dimensions": [
        {
          "key": "playability",
          "label": "Playability & race loop",
          "score": 11,
          "max": 15
        },
        {
          "key": "driving",
          "label": "Driving feel, AI & collisions",
          "score": 11.5,
          "max": 15
        },
        {
          "key": "cars",
          "label": "Car craft & variety",
          "score": 14.3,
          "max": 15
        },
        {
          "key": "world",
          "label": "World, route & scenery",
          "score": 12.6,
          "max": 15
        },
        {
          "key": "natureAudio",
          "label": "Nature, atmosphere & audio",
          "score": 9.3,
          "max": 10
        },
        {
          "key": "uiMobile",
          "label": "UI, HUD & mobile",
          "score": 8.5,
          "max": 10
        },
        {
          "key": "engineering",
          "label": "Engineering & robustness",
          "score": 8.7,
          "max": 10
        },
        {
          "key": "fun",
          "label": "Fun, polish & originality",
          "score": 8.5,
          "max": 10
        }
      ],
      "visualAudit": {
        "ok": false,
        "model": "opencode/muse-ember-1.1-free",
        "promptVersion": "route2000-visual-judge-v2",
        "report": "results/deepseek-v4.1-flash-free/evaluation/visual-judge.json",
        "verdict": null,
        "error": "visual judge timed out"
      },
      "notes": [
        "Runtime errors occurred after starting the race during the automated probe (TypeError: Cannot read properties of undefined (reading 'x')\n    at Object.frame (file:///work/repo/results/deepseek-v4.1-flash-free/index.html?lowfx:28582:22)\n    at CarEntity.updateAI (file:///work/repo/results/deepseek-v4.1-flash-free/index.html?lowfx:32000:19)\n    at step (file:///work/repo/results/deepseek-v4.1-flash-free/index.html?lowfx:32643:30)\n    at frame (file:///work/repo/results/deepseek-v4.1-flash-free/index.html?lowfx:32925:93) | TypeError: Cannot read properties of undefined (reading 'x')\n    at Object.frame (file:///work/repo/results/deepseek-v4.1-flash-free/index.html?lowfx:28582:22)\n    at CarEntity.updateAI (file:///work/repo/results/deepseek-v4.1-flash-free/index.html?lowfx:31958:21)\n    at step (file:///work/repo/results/deepseek-v4.1-flash-free/index.html?lowfx:32643:30)\n    at frame (file:///work/repo/results/deepseek-v4.1-flash-free/index.html?lowfx:32925:93))",
        "Visual audit unavailable; source/runtime fallback only (strict frame-audit caps could not be applied)",
        "Console errors: TypeError: Cannot read properties of undefined (reading 'x')\n    at Object.frame (file:///work/repo/results/deepseek-v4.1-flash-free/index.html?lowfx:28582:22)\n    at CarEntity.updateAI (file:///work/repo/results/deepseek-v4.1-flash-free/index.html?lowfx:32000:19)\n    at step (file:///work/repo/results/deepseek-v4.1-flash-free/index.html?lowfx:32643:30)\n    at frame (file:///work/repo/results/deepseek-v4.1-flash-free/index.html?lowfx:32925:93) | TypeError: Cannot read properties of undefined (reading 'x')\n    at Object.frame (file:///work/repo/results/deepseek-v4.1-flash-free/index.html?lowfx:28582:22)\n    at CarEntity.updateAI (file:///work/repo/results/deepseek-v4.1-flash-free/index.html?lowfx:31958:21)\n    at step (file:///work/repo/results/deepseek-v4.1-flash-free/index.html?lowfx:32643:30)\n    at frame (file:///work/repo/results/deepseek-v4.1-flash-free/index.html?lowfx:32925:93)"
      ],
      "caps": [
        {
          "cap": 50,
          "reason": "Runtime errors occurred after starting the race during the automated probe (TypeError: Cannot read properties of undefined (reading 'x')\n    at Object.frame (file:///work/repo/results/deepseek-v4.1-flash-free/index.html?lowfx:28582:22)\n    at CarEntity.updateAI (file:///work/repo/results/deepseek-v4.1-flash-free/index.html?lowfx:32000:19)\n    at step (file:///work/repo/results/deepseek-v4.1-flash-free/index.html?lowfx:32643:30)\n    at frame (file:///work/repo/results/deepseek-v4.1-flash-free/index.html?lowfx:32925:93) | TypeError: Cannot read properties of undefined (reading 'x')\n    at Object.frame (file:///work/repo/results/deepseek-v4.1-flash-free/index.html?lowfx:28582:22)\n    at CarEntity.updateAI (file:///work/repo/results/deepseek-v4.1-flash-free/index.html?lowfx:31958:21)\n    at step (file:///work/repo/results/deepseek-v4.1-flash-free/index.html?lowfx:32643:30)\n    at frame (file:///work/repo/results/deepseek-v4.1-flash-free/index.html?lowfx:32925:93))"
        },
        {
          "cap": 55,
          "reason": "Visual audit unavailable; source/runtime fallback only (strict frame-audit caps could not be applied)"
        }
      ],
      "knownGaps": [],
      "rank": 5
    },
    {
      "slug": "hy4-flash-free",
      "agent": "Hy4 flash Free",
      "run": "v2",
      "profile": "hy4-flash-free",
      "creator": "Undisclosed (OpenCode free preview)",
      "modelId": "opencode/hy4-flash-free",
      "harness": "opencode",
      "date": "2026-12-23",
      "status": "completed",
      "proposed": true,
      "freeRoute": true,
      "result": "Route 2000 — Normandie",
      "summary": "Free-route Route 2000 benchmark run through opencode (prompt v2).",
      "game": "results/hy4-flash-free/index.html",
      "fixedGame": "results/hy4-flash-free/fixed.html",
      "fixedVersion": "54b54428",
      "fixedLabel": "After-fix build",
      "fixedSummary": "Bug-fixed playable build; the benchmark score is for the original index.html.",
      "fixedNotes": [
        "Corrected the player steering direction and added a gentle road-following assist when no steering input is held.",
        "Fixed the touch overlay selector so mobile controls appear, and scaled the chase camera for portrait screens.",
        "Replaced sparse fence colliders with continuous rail collision so wooden fences no longer pass through the car.",
        "Moved wheels out to the body edge so all four wheels are visible, made power lines continuous, and compacted the garage list so all 8 cars fit.",
        "Added data-car-id controls on car cards and tighter mobile HUD sizing.",
        "Grounded cars on the actual road surface (and blended shoulder) elevation instead of the lowered terrain bed, so vehicles no longer sink under the road.",
        "Fixed the road-following assist's lateral range check (using player.d) so no-steer throttle tracks the road."
      ],
      "source": "results/hy4-flash-free/",
      "thumbnail": "results/hy4-flash-free/evaluation/gameplay.png",
      "score": 42,
      "budgetUsd": 5,
      "costUsd": 0,
      "scoreBand": "Partial",
      "scoreBreakdown": {
        "playability": 15,
        "driving": 15,
        "cars": 4.8,
        "world": 10.5,
        "natureAudio": 10,
        "uiMobile": 8.9,
        "engineering": 9.7,
        "fun": 7.2
      },
      "evaluationMethod": "automated-playwright-v2",
      "evaluatedAt": "2026-12-24T04:31:23.215Z",
      "evaluation": "results/hy4-flash-free/evaluation/evaluation.json",
      "evaluationPage": "results/hy4-flash-free/evaluation.html",
      "dimensions": [
        {
          "key": "playability",
          "label": "Playability & race loop",
          "score": 15,
          "max": 15
        },
        {
          "key": "driving",
          "label": "Driving feel, AI & collisions",
          "score": 15,
          "max": 15
        },
        {
          "key": "cars",
          "label": "Car craft & variety",
          "score": 4.8,
          "max": 15
        },
        {
          "key": "world",
          "label": "World, route & scenery",
          "score": 10.5,
          "max": 15
        },
        {
          "key": "natureAudio",
          "label": "Nature, atmosphere & audio",
          "score": 10,
          "max": 10
        },
        {
          "key": "uiMobile",
          "label": "UI, HUD & mobile",
          "score": 8.9,
          "max": 10
        },
        {
          "key": "engineering",
          "label": "Engineering & robustness",
          "score": 9.7,
          "max": 10
        },
        {
          "key": "fun",
          "label": "Fun, polish & originality",
          "score": 7.2,
          "max": 10
        }
      ],
      "visualAudit": {
        "ok": true,
        "model": "opencode/muse-ember-1.1-free",
        "promptVersion": "route2000-visual-judge-v2",
        "report": "results/hy4-flash-free/evaluation/visual-judge.json",
        "verdict": {
          "gameplay_recognizable_3d_racer": true,
          "gameplay_functional": false,
          "camera_and_scene_sensible": true,
          "menu_race_consistent": false,
          "car_on_road_at_throttle": false,
          "throttle_motion_detected": true,
          "vehicle_geometry_correct": false,
          "car_body_complete": false,
          "shaders_materials_complete": false,
          "all_visible_objects_complete": false,
          "wheel_rotation_axis_correct": null,
          "wheels_roll_direction_correct": null,
          "wheels_steer_plausible": null,
          "steering_response_correct": false,
          "graphics_quality": 3,
          "vehicle_detail": 2,
          "scene_quality": 4,
          "ui_quality": 6,
          "issues": [
            "Straight-throttle gameplay shows the player car deep in grass off the paved road with an OFF ROAD - GRIP LOST warning",
            "A fence rail visibly pierces through the rear of the player car in gameplay.png, car-a.png and car-b.png",
            "The race car is a flat beige boxy slab with oversized flat glass, minimal trim/lights and wheels visible only as tiny black tabs",
            "Cars, terrain, trees and gravel shoulder use crude flat untextured materials rather than finished surfaces",
            "Overhead power lines render as broken dotted/dashed lines",
            "In steer-right.png the car remains in open grass heading away from the road on its right, with no clear right turn toward the road",
            "The polished menu UI and larger menu car are mismatched with the crude primitive race-world rendering, and the eighth garage entry is clipped at the bottom of the menu",
            "In the mobile view the player car dominates the foreground at excessive scale and the top progress label is crowded and wrapped"
          ],
          "summary": "A recognizable 3D racer with a polished HUD, but straight throttle immediately drives off-road through a fence in a crude flat-shaded world with an incomplete-looking car."
        },
        "error": null
      },
      "notes": [
        "Visual judge: race gameplay presentation is broken, frozen or non-functional",
        "Visual judge: vehicle geometry, proportions or wheel placement is visibly broken",
        "Visual judge: car body is incomplete (missing roof, glass, panels, wheels or detached parts)",
        "Visual judge: visible surfaces use incomplete or placeholder shaders/materials",
        "Visual judge: visible objects/scenery are incomplete, floating, torn or half-built",
        "Visual judge: steering input produces a wrong or broken response",
        "Visual judge: menu and race captures do not look like the same game/quality",
        "Visual judge: graphics quality is 3/10",
        "Visual judge: vehicle detail is 2/10",
        "Only 0 car(s) detected; prompt asks for at least six.",
        "Visual judge: Straight-throttle gameplay shows the player car deep in grass off the paved road with an OFF ROAD - GRIP LOST warning",
        "Visual judge: A fence rail visibly pierces through the rear of the player car in gameplay.png, car-a.png and car-b.png",
        "Visual judge: The race car is a flat beige boxy slab with oversized flat glass, minimal trim/lights and wheels visible only as tiny black tabs",
        "Visual judge: Cars, terrain, trees and gravel shoulder use crude flat untextured materials rather than finished surfaces"
      ],
      "caps": [
        {
          "cap": 50,
          "reason": "Visual judge: race gameplay presentation is broken, frozen or non-functional"
        },
        {
          "cap": 60,
          "reason": "Visual judge: vehicle geometry, proportions or wheel placement is visibly broken"
        },
        {
          "cap": 55,
          "reason": "Visual judge: car body is incomplete (missing roof, glass, panels, wheels or detached parts)"
        },
        {
          "cap": 60,
          "reason": "Visual judge: visible surfaces use incomplete or placeholder shaders/materials"
        },
        {
          "cap": 55,
          "reason": "Visual judge: visible objects/scenery are incomplete, floating, torn or half-built"
        },
        {
          "cap": 55,
          "reason": "Visual judge: steering input produces a wrong or broken response"
        },
        {
          "cap": 70,
          "reason": "Visual judge: menu and race captures do not look like the same game/quality"
        },
        {
          "cap": 60,
          "reason": "Visual judge: graphics quality is 3/10"
        },
        {
          "cap": 58,
          "reason": "Visual judge: vehicle detail is 2/10"
        }
      ],
      "knownGaps": [],
      "rank": 6
    },
    {
      "slug": "flint-1.1-free",
      "agent": "Flint 1.1 Free",
      "run": "v2",
      "profile": "flint-1.1-free",
      "creator": "Undisclosed (OpenCode free preview)",
      "modelId": "opencode/flint-v1.1-free",
      "harness": "opencode",
      "date": "2026-12-23",
      "status": "pending",
      "proposed": true,
      "freeRoute": true,
      "result": "Route 2000 — Normandie",
      "summary": "Free-route Route 2000 benchmark run through opencode (prompt v2).",
      "game": null,
      "fixedGame": null,
      "fixedVersion": null,
      "fixedLabel": null,
      "fixedSummary": null,
      "fixedNotes": null,
      "source": null,
      "thumbnail": null,
      "score": null,
      "budgetUsd": 5,
      "costUsd": null,
      "scoreBand": null,
      "scoreBreakdown": null,
      "evaluationMethod": null,
      "evaluatedAt": null,
      "evaluation": null,
      "evaluationPage": null,
      "dimensions": null,
      "visualAudit": null,
      "notes": [],
      "caps": [],
      "knownGaps": [],
      "rank": 7
    },
    {
      "slug": "iceman-free",
      "agent": "Iceman Free",
      "run": "v2",
      "profile": "iceman-free",
      "creator": "Undisclosed stealth model",
      "modelId": "opencode/iceman-free",
      "harness": "opencode",
      "date": "2026-12-23",
      "status": "pending",
      "proposed": true,
      "freeRoute": true,
      "result": "Route 2000 — Normandie",
      "summary": "Free-route Route 2000 benchmark run through opencode (prompt v2).",
      "game": null,
      "fixedGame": null,
      "fixedVersion": null,
      "fixedLabel": null,
      "fixedSummary": null,
      "fixedNotes": null,
      "source": null,
      "thumbnail": null,
      "score": null,
      "budgetUsd": 5,
      "costUsd": null,
      "scoreBand": null,
      "scoreBreakdown": null,
      "evaluationMethod": null,
      "evaluatedAt": null,
      "evaluation": null,
      "evaluationPage": null,
      "dimensions": null,
      "visualAudit": null,
      "notes": [],
      "caps": [],
      "knownGaps": [],
      "rank": 8
    },
    {
      "slug": "mimo-v2.6-flash-free",
      "agent": "MiMo-V2.6-Flash Free",
      "run": "v2",
      "profile": "mimo-v2.6-flash-free",
      "creator": "Xiaomi MiMo",
      "modelId": "opencode/mimo-v2.6-flash-free",
      "harness": "opencode",
      "date": "2026-12-23",
      "status": "pending",
      "proposed": true,
      "freeRoute": true,
      "result": "Route 2000 — Normandie",
      "summary": "Free-route Route 2000 benchmark run through opencode (prompt v2).",
      "game": null,
      "fixedGame": null,
      "fixedVersion": null,
      "fixedLabel": null,
      "fixedSummary": null,
      "fixedNotes": null,
      "source": null,
      "thumbnail": null,
      "score": null,
      "budgetUsd": 5,
      "costUsd": null,
      "scoreBand": null,
      "scoreBreakdown": null,
      "evaluationMethod": null,
      "evaluatedAt": null,
      "evaluation": null,
      "evaluationPage": null,
      "dimensions": null,
      "visualAudit": null,
      "notes": [],
      "caps": [],
      "knownGaps": [],
      "rank": 9
    },
    {
      "slug": "nemotron-3.5-lightning-free",
      "agent": "Nemotron 3.5 Lightning Free",
      "run": "v2",
      "profile": "nemotron-3.5-lightning-free",
      "creator": "NVIDIA",
      "modelId": "opencode/nemotron-3.5-lightning-free",
      "harness": "opencode",
      "date": "2026-12-23",
      "status": "pending",
      "proposed": true,
      "freeRoute": true,
      "result": "Route 2000 — Normandie",
      "summary": "Free-route Route 2000 benchmark run through opencode (prompt v2).",
      "game": null,
      "fixedGame": null,
      "fixedVersion": null,
      "fixedLabel": null,
      "fixedSummary": null,
      "fixedNotes": null,
      "source": null,
      "thumbnail": null,
      "score": null,
      "budgetUsd": 5,
      "costUsd": null,
      "scoreBand": null,
      "scoreBreakdown": null,
      "evaluationMethod": null,
      "evaluatedAt": null,
      "evaluation": null,
      "evaluationPage": null,
      "dimensions": null,
      "visualAudit": null,
      "notes": [],
      "caps": [],
      "knownGaps": [],
      "rank": 10
    },
    {
      "slug": "nemotron-3.5-super-vl-free",
      "agent": "Nemotron 3.5 Super VL Free",
      "run": "v2",
      "profile": "nemotron-3.5-super-vl-free",
      "creator": "NVIDIA",
      "modelId": "opencode/nemotron-3.5-super-vl-free",
      "harness": "opencode",
      "date": "2026-12-23",
      "status": "pending",
      "proposed": true,
      "freeRoute": true,
      "result": "Route 2000 — Normandie",
      "summary": "Free-route Route 2000 benchmark run through opencode (prompt v2).",
      "game": null,
      "fixedGame": null,
      "fixedVersion": null,
      "fixedLabel": null,
      "fixedSummary": null,
      "fixedNotes": null,
      "source": null,
      "thumbnail": null,
      "score": null,
      "budgetUsd": 5,
      "costUsd": null,
      "scoreBand": null,
      "scoreBreakdown": null,
      "evaluationMethod": null,
      "evaluatedAt": null,
      "evaluation": null,
      "evaluationPage": null,
      "dimensions": null,
      "visualAudit": null,
      "notes": [],
      "caps": [],
      "knownGaps": [],
      "rank": 11
    }
  ]
};
