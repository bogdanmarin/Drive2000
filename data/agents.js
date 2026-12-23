window.BENCHMARK_DATA = {
  "schema": 2,
  "updated": "2026-12-23",
  "prompt": "benchmark/prompt.md",
  "promptVersion": "v1",
  "rubric": "benchmark/rubric.md",
  "harness": {
    "name": "opencode",
    "command": "opencode",
    "note": "Every run is executed headlessly through the opencode CLI. The harness is recorded on every run and shown on the published leaderboard."
  },
  "evaluation": {
    "script": "benchmark/evaluate.mjs",
    "method": "automated-playwright-v1",
    "rubric": "benchmark/rubric.md",
    "visualJudge": {
      "script": "benchmark/visual-judge.mjs",
      "modelId": "opencode/muse-ember-1.1-free",
      "harness": "opencode",
      "promptVersion": "route2000-visual-judge-v1",
      "note": "Independent vision-language model; not one of the benchmarked models. It reviews menu, race-start, throttle, steering and phone frames and returns a strict JSON visual verdict."
    }
  },
  "constraints": {
    "budgetUsdPerRun": 5,
    "wallClockSeconds": 2400,
    "maxAttempts": 2,
    "oneAgentAtATime": true,
    "machine": {
      "cpuCores": 2,
      "memoryMb": 2048,
      "os": "Linux x64",
      "webgl": "Chromium SwiftShader software renderer"
    },
    "workspace": "Fresh empty directory per model; no seed repository; benchmark/run-benchmark.mjs enforces one agent at a time.",
    "opencodeGo": {
      "paidModelsShareAllowance": true,
      "rollingWindowHours": 5,
      "rollingLimitPercentOfMonthly": 20,
      "weeklyLimitPercentOfMonthly": 50,
      "weeklyReset": "Monday 00:00 UTC",
      "monthlyLimitPercentOfMonthly": 100,
      "startGuard": {
        "rollingPercent": 70,
        "weeklyPercent": 40
      },
      "stopGuard": {
        "rollingPercent": 85,
        "weeklyPercent": 48
      },
      "freeRoutesExempt": true,
      "usageEndpoint": "https://opencode.ai/inference/go/v1/usage",
      "docs": "https://opencode.ai/docs/console/go/"
    },
    "evaluation": {
      "judgeBudgetExcluded": true
    }
  },
  "counts": {
    "runs": 6,
    "completed": 3,
    "playable": 3,
    "scored": 3,
    "proposed": 5,
    "proposedComplete": 2,
    "models": 5
  },
  "profiles": [
    {
      "key": "deepseek-v4.1-flash",
      "name": "DeepSeek V4.1 Flash",
      "creator": "DeepSeek-AI",
      "parameters": "763B total (552B backbone + ~196B Engram + ~14B DSpark); 8B active prefill / 16B decode",
      "architecture": "Causal Encoder-Decoder MoE, CSA2 sparse attention and FP4 KV cache",
      "context": "1M tokens",
      "maxOutput": "384K tokens",
      "released": "2026-09-10; 1214 checkpoint 2026-12-14",
      "license": "Open weights (MIT)",
      "input": "Text, image",
      "pricing": "$0.15 / $0.60 per 1M tokens (OpenCode Go)",
      "sources": [
        "https://huggingface.co/deepseek-ai/DeepSeek-V4.1-Flash",
        "https://docs.mistral.ai/models/deepseek-v4-flash-1214"
      ],
      "runSlugs": [
        "deepseek-v4.1-flash-1214",
        "deepseek-v4.1-flash-v1"
      ],
      "completedRuns": 1,
      "bestScore": 86,
      "bestRunSlug": "deepseek-v4.1-flash-1214"
    },
    {
      "key": "mimo-v2.6-pro",
      "name": "MiMo V2.6 Pro",
      "creator": "Xiaomi MiMo",
      "parameters": "1.02T total · 42B active (384 routed experts, 8 active)",
      "architecture": "Hybrid-attention sparse MoE, 70 layers, omnimodal",
      "context": "1M tokens",
      "maxOutput": "128K tokens",
      "released": "2026-09-22",
      "license": "Open weights",
      "input": "Text, image, video, audio",
      "pricing": "$0.435 / $0.87 per 1M tokens (OpenCode Go)",
      "sources": [
        "https://mimo.mi.com/models/mimo-v2.6-pro",
        "https://huggingface.co/XiaomiMiMo/MiMo-V2.6-Pro-RL"
      ],
      "runSlugs": [
        "mimo-v2.6-pro"
      ],
      "completedRuns": 1,
      "bestScore": 76,
      "bestRunSlug": "mimo-v2.6-pro"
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
        "https://www.anthropic.com/claude-haiku-5-5"
      ],
      "runSlugs": [
        "claude-haiku-5-5"
      ],
      "completedRuns": 0,
      "bestScore": null,
      "bestRunSlug": null
    },
    {
      "key": "glm-5.4",
      "name": "GLM-5.4",
      "creator": "Z.ai (Zhipu AI)",
      "parameters": "750B (28 looped layers reused across 2 iterations; active count undisclosed)",
      "architecture": "Loop Transformer with sparse attention and hybrid KV cache",
      "context": "1M tokens",
      "maxOutput": "128K tokens",
      "released": "2026-11-23",
      "license": "Proprietary",
      "input": "Text, image, video, PDF",
      "pricing": "$1.40 / $4.40 per 1M tokens (OpenCode Go)",
      "sources": [
        "https://z.ai/blog/glm-5.4?lang=en",
        "https://docs.z.ai/guides/llm/glm-5.4"
      ],
      "runSlugs": [
        "glm-5.4"
      ],
      "completedRuns": 1,
      "bestScore": 60,
      "bestRunSlug": "glm-5.4"
    },
    {
      "key": "subq-savant-1.4",
      "name": "SubQ Savant 1.4",
      "creator": "Subquadratic",
      "parameters": "Undisclosed; third-party estimate ~800B total / ~49B active (±40)",
      "architecture": "Subquadratic Sparse Attention (SSA), always-on reasoning",
      "context": "4M tokens",
      "maxOutput": "4M tokens (shared with input)",
      "released": "2026-12-02",
      "license": "Proprietary",
      "input": "Text, image, PDF",
      "pricing": "$0.10 / $0.50 per 1M tokens (SubQ API); free route on OpenCode Go",
      "sources": [
        "https://docs.subq.ai/using-the-api/models/",
        "https://theaggregate.ai/model?slug=subq-savant"
      ],
      "runSlugs": [
        "subq-savant-1.4"
      ],
      "completedRuns": 0,
      "bestScore": null,
      "bestRunSlug": null
    }
  ],
  "runs": [
    {
      "slug": "deepseek-v4.1-flash-1214",
      "agent": "DeepSeek V4.1 Flash",
      "run": "1214",
      "profile": "deepseek-v4.1-flash",
      "creator": "DeepSeek-AI",
      "modelId": "opencode-go/deepseek-v4.1-flash",
      "harness": "opencode",
      "date": "2026-12-23",
      "status": "completed",
      "proposed": false,
      "baseline": true,
      "result": "Route 2000 — Normandie",
      "summary": "A single-file WebGL point-to-point racing game set on an original Normandie-inspired route: a forest sprint opens into patchwork farmland, a half-timbered village with a church spire, rolling hills and a rocky gorge before the finish.",
      "game": "results/deepseek-v4.1-flash-1214/index.html",
      "source": "results/deepseek-v4.1-flash-1214/",
      "thumbnail": "results/deepseek-v4.1-flash-1214/evaluation/gameplay.png",
      "score": 86,
      "budgetUsd": 5,
      "costUsd": 1.69,
      "scoreBand": "Strong",
      "scoreBreakdown": {
        "playability": 15,
        "driving": 13,
        "cars": 10.2,
        "world": 12.4,
        "natureAudio": 7.9,
        "uiMobile": 9.5,
        "engineering": 9.5,
        "fun": 8.8
      },
      "evaluationMethod": "automated-playwright-v1",
      "evaluatedAt": "2026-12-23T16:20:37.400Z",
      "evaluation": "results/deepseek-v4.1-flash-1214/evaluation/evaluation.json",
      "visualAudit": {
        "ok": true,
        "model": "opencode/muse-ember-1.1-free",
        "promptVersion": "route2000-visual-judge-v1",
        "report": "results/deepseek-v4.1-flash-1214/evaluation/visual-judge.json",
        "verdict": {
          "gameplay_recognizable_3d_racer": true,
          "menu_race_consistent": true,
          "car_on_road_at_throttle": true,
          "throttle_motion_detected": true,
          "vehicle_geometry_correct": true,
          "wheels_roll_direction_correct": null,
          "wheels_steer_plausible": null,
          "steering_response_correct": null,
          "graphics_quality": 6,
          "vehicle_detail": 6,
          "scene_quality": 6,
          "ui_quality": 7,
          "issues": [
            "Low-poly trees are simple stacked cones and faceted blobs with repetitive flat shading",
            "Roadside verges and sky are plain and featureless",
            "Wheels and hubs are mostly hidden from the direct rear chase view, so rolling and front-wheel steering cannot be verified",
            "Countdown numeral obscures the NORMANDIE gantry sign at race start",
            "Mobile speedometer overlaps the player car and large touch buttons cover much of the lower view",
            "No clear lateral movement to the right is visible in the steer-right frame compared with straight driving"
          ],
          "summary": "A recognizable, coherent low-poly 3D racer with consistent polished menu/HUD and clear throttle motion, limited by simple repetitive scenery and a rear view that hides wheel behaviour."
        },
        "error": null
      },
      "notes": [
        "Only 3 car(s) detected; prompt asks for at least six.",
        "Visual judge: Low-poly trees are simple stacked cones and faceted blobs with repetitive flat shading",
        "Visual judge: Roadside verges and sky are plain and featureless",
        "Visual judge: Wheels and hubs are mostly hidden from the direct rear chase view, so rolling and front-wheel steering cannot be verified",
        "Visual judge: Countdown numeral obscures the NORMANDIE gantry sign at race start"
      ],
      "caps": [],
      "knownGaps": [
        "Three car choices (prompt v1 asks for at least six)",
        "Scenery objects such as rocks and bushes are not yet solid collision volumes; the road-edge barrier is an invisible limit",
        "Finish area is sparse and the results overlay covers the scene"
      ],
      "rank": 1
    },
    {
      "slug": "mimo-v2.6-pro",
      "agent": "MiMo V2.6 Pro",
      "run": "v1",
      "profile": "mimo-v2.6-pro",
      "creator": "Xiaomi MiMo",
      "modelId": "opencode-go/mimo-v2.6-pro",
      "harness": "opencode",
      "date": "2026-12-23",
      "status": "completed",
      "proposed": true,
      "baseline": false,
      "result": "Route 2000 — Normandie",
      "summary": "Route 2000 result built by MiMo V2.6 Pro through opencode.",
      "game": "results/mimo-v2.6-pro/index.html",
      "source": "results/mimo-v2.6-pro/",
      "thumbnail": "results/mimo-v2.6-pro/evaluation/gameplay.png",
      "score": 76,
      "budgetUsd": 5,
      "costUsd": 0.23,
      "scoreBand": "Strong",
      "scoreBreakdown": {
        "playability": 15,
        "driving": 15,
        "cars": 13.6,
        "world": 11.2,
        "natureAudio": 10,
        "uiMobile": 9.1,
        "engineering": 9.7,
        "fun": 7.8
      },
      "evaluationMethod": "automated-playwright-v1",
      "evaluatedAt": "2026-12-23T16:21:59.155Z",
      "evaluation": "results/mimo-v2.6-pro/evaluation/evaluation.json",
      "visualAudit": {
        "ok": true,
        "model": "opencode/muse-ember-1.1-free",
        "promptVersion": "route2000-visual-judge-v1",
        "report": "results/mimo-v2.6-pro/evaluation/visual-judge.json",
        "verdict": {
          "gameplay_recognizable_3d_racer": true,
          "menu_race_consistent": false,
          "car_on_road_at_throttle": false,
          "throttle_motion_detected": true,
          "vehicle_geometry_correct": true,
          "wheels_roll_direction_correct": null,
          "wheels_steer_plausible": null,
          "steering_response_correct": null,
          "graphics_quality": 3,
          "vehicle_detail": 3,
          "scene_quality": 2,
          "ui_quality": 4,
          "issues": [
            "No paved road surface is visible in the race frames; the car drives across a flat green grass field marked only by sparse posts.",
            "The car is shown in side profile across the frame while the camera and scenery move forward into the scene, so it is not aligned with the direction of travel.",
            "Race rendering is heavily pixelated with LOW FX and a reduced-resolution notice, sharply below the polished menu presentation.",
            "Large blurred white dust blobs obscure the lower centre of steer-right.png.",
            "Mobile HUD elements overlap at the top, touch controls are clipped at the right edge, and the mobile minimap box is empty.",
            "The car body is a flat slab with minimal trim or glass, odd vertical stacks behind the cockpit, and featureless wheel hubs showing no visible roll or steering detail.",
            "The performance toast overlaps menu text at the bottom of menu.png."
          ],
          "summary": "A recognizable but severely degraded 3D racer whose car drives off-road across an empty grass field in pixelated low-FX rendering, with inconsistent menu quality and broken mobile HUD overlap."
        },
        "error": null
      },
      "notes": [
        "Visual judge: menu and race captures do not look like the same game/quality",
        "Visual judge: No paved road surface is visible in the race frames; the car drives across a flat green grass field marked only by sparse posts.",
        "Visual judge: The car is shown in side profile across the frame while the camera and scenery move forward into the scene, so it is not aligned with the direction of travel.",
        "Visual judge: Race rendering is heavily pixelated with LOW FX and a reduced-resolution notice, sharply below the polished menu presentation.",
        "Visual judge: Large blurred white dust blobs obscure the lower centre of steer-right.png."
      ],
      "caps": [
        {
          "cap": 76,
          "reason": "Visual judge: menu and race captures do not look like the same game/quality"
        }
      ],
      "knownGaps": [],
      "rank": 2
    },
    {
      "slug": "glm-5.4",
      "agent": "GLM-5.4",
      "run": "v1",
      "profile": "glm-5.4",
      "creator": "Z.ai (Zhipu AI)",
      "modelId": "opencode-go/glm-5.4",
      "harness": "opencode",
      "date": "2026-12-23",
      "status": "completed",
      "proposed": true,
      "baseline": false,
      "result": "Route 2000 — Normandie",
      "summary": "Route 2000 result built by GLM-5.4 through opencode.",
      "game": "results/glm-5.4/index.html",
      "source": "results/glm-5.4/",
      "thumbnail": "results/glm-5.4/evaluation/gameplay.png",
      "score": 60,
      "budgetUsd": 5,
      "costUsd": 2.92,
      "scoreBand": "Solid",
      "scoreBreakdown": {
        "playability": 15,
        "driving": 15,
        "cars": 13.6,
        "world": 12,
        "natureAudio": 10,
        "uiMobile": 9.3,
        "engineering": 9.7,
        "fun": 8.1
      },
      "evaluationMethod": "automated-playwright-v1",
      "evaluatedAt": "2026-12-23T16:24:41.990Z",
      "evaluation": "results/glm-5.4/evaluation/evaluation.json",
      "visualAudit": {
        "ok": true,
        "model": "opencode/muse-ember-1.1-free",
        "promptVersion": "route2000-visual-judge-v1",
        "report": "results/glm-5.4/evaluation/visual-judge.json",
        "verdict": {
          "gameplay_recognizable_3d_racer": true,
          "menu_race_consistent": true,
          "car_on_road_at_throttle": false,
          "throttle_motion_detected": false,
          "vehicle_geometry_correct": true,
          "wheels_roll_direction_correct": null,
          "wheels_steer_plausible": null,
          "steering_response_correct": false,
          "graphics_quality": 4,
          "vehicle_detail": 3,
          "scene_quality": 4,
          "ui_quality": 5,
          "issues": [
            "Speed and timer remain 0 / 0:00.00 in gameplay, car close-ups, steering and mobile frames despite throttle input",
            "No visible forward scenery or car position change between race-start, gameplay, car-a and car-b",
            "Player car straddles the road edge with its left side on grass in gameplay, car-a and mobile instead of being centred on asphalt",
            "Steer-right frame shows no clear rightward yaw and speed remains 0, while a cropped opponent car appears tilted in the right foreground",
            "Player car is boxy with flat mismatched red, blue and green panels, tiny lights and featureless black wheels",
            "Scene uses flat solid-green terrain, plain narrow asphalt, repetitive low-poly trees and a blurry semi-transparent minimap",
            "Mobile HUD overlaps: top-right buttons clip the timer, touch steering glyphs appear as blank boxes, and BRAKE/GAS controls crowd the speed cluster"
          ],
          "summary": "A recognizable low-poly 3D racer with a polished menu, but the player car appears frozen half off-road at 0 km/h amid crude vehicle and flat scenery rendering and overlapping mobile HUD elements."
        },
        "error": null
      },
      "notes": [
        "Visual judge: car shows no forward motion or throttle response in the throttle frames",
        "Visual judge: steering input produces a wrong or broken response",
        "Visual judge: Speed and timer remain 0 / 0:00.00 in gameplay, car close-ups, steering and mobile frames despite throttle input",
        "Visual judge: No visible forward scenery or car position change between race-start, gameplay, car-a and car-b",
        "Visual judge: Player car straddles the road edge with its left side on grass in gameplay, car-a and mobile instead of being centred on asphalt",
        "Visual judge: Steer-right frame shows no clear rightward yaw and speed remains 0, while a cropped opponent car appears tilted in the right foreground"
      ],
      "caps": [
        {
          "cap": 60,
          "reason": "Visual judge: car shows no forward motion or throttle response in the throttle frames"
        },
        {
          "cap": 68,
          "reason": "Visual judge: steering input produces a wrong or broken response"
        }
      ],
      "knownGaps": [],
      "rank": 3
    },
    {
      "slug": "deepseek-v4.1-flash-v1",
      "agent": "DeepSeek V4.1 Flash",
      "run": "v1",
      "profile": "deepseek-v4.1-flash",
      "creator": "DeepSeek-AI",
      "modelId": "opencode-go/deepseek-v4.1-flash",
      "harness": "opencode",
      "date": "2026-12-23",
      "status": "pending",
      "proposed": true,
      "baseline": false,
      "result": "Route 2000 — Normandie",
      "summary": "A fresh Route 2000 run from DeepSeek V4.1 Flash 1214 through opencode.",
      "game": null,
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
      "visualAudit": null,
      "notes": [],
      "caps": [],
      "knownGaps": [],
      "rank": 4
    },
    {
      "slug": "subq-savant-1.4",
      "agent": "SubQ Savant 1.4",
      "run": "v1",
      "profile": "subq-savant-1.4",
      "creator": "Subquadratic",
      "modelId": "opencode-go/subq-savant-1.4-free",
      "harness": "opencode",
      "date": "2026-12-23",
      "status": "pending",
      "proposed": true,
      "baseline": false,
      "result": "Route 2000 — Normandie",
      "summary": "Route 2000 result built by SubQ Savant 1.4 through opencode.",
      "game": null,
      "source": null,
      "thumbnail": null,
      "score": null,
      "budgetUsd": 5,
      "costUsd": 0,
      "scoreBand": null,
      "scoreBreakdown": null,
      "evaluationMethod": null,
      "evaluatedAt": null,
      "evaluation": null,
      "visualAudit": null,
      "notes": [],
      "caps": [],
      "knownGaps": [],
      "rank": 5
    },
    {
      "slug": "claude-haiku-5-5",
      "agent": "Claude Haiku 5.5",
      "run": "v1",
      "profile": "claude-haiku-5-5",
      "creator": "Anthropic",
      "modelId": "opencode-go/claude-haiku-5-5",
      "harness": "opencode",
      "date": "2026-12-23",
      "status": "failed",
      "proposed": true,
      "baseline": false,
      "result": "No usable deliverable",
      "summary": "No playable result: two opencode attempts under claude-haiku-5-5 exited without delivering a usable index.html; actual API spend $0.10 of $5.00. Paid retries are paused by the OpenCode Go weekly allowance guard.",
      "game": null,
      "source": "results/claude-haiku-5-5/",
      "thumbnail": null,
      "score": null,
      "budgetUsd": 5,
      "costUsd": 0.1,
      "scoreBand": null,
      "scoreBreakdown": null,
      "evaluationMethod": null,
      "evaluatedAt": null,
      "evaluation": null,
      "visualAudit": null,
      "notes": [
        "Two opencode attempts produced no usable standalone index.html (provider output limit ended both sessions before a build). Actual spend $0.0989 of the $5.00 budget."
      ],
      "caps": [],
      "knownGaps": [],
      "rank": 6
    }
  ]
};
