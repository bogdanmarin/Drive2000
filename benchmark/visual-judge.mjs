#!/usr/bin/env node
/**
 * Computer-vision audit for a Route 2000 result.
 *
 * Sends the evaluator's frame sequence (menu, race start, throttle, steering,
 * phone layout) to an independent vision-language model through the opencode
 * CLI, and asks for a strict JSON verdict. The evaluator uses that verdict to
 * override optimistic source-only signals and to cap visually broken builds.
 *
 * Usage:
 *   node benchmark/visual-judge.mjs --slug big-pickle
 *   VISUAL_JUDGE_MODEL=opencode/muse-ember-1.1-free node benchmark/visual-judge.mjs --dir /path/result
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export const VISUAL_JUDGE_PROMPT_VERSION = 'route2000-visual-judge-v3';
export const DEFAULT_VISUAL_JUDGE_MODEL = process.env.VISUAL_JUDGE_MODEL || 'opencode/muse-ember-1.1-free';

export const REQUIRED_FIELDS = {
  gameplay_recognizable_3d_racer: 'boolean',
  gameplay_functional: 'boolean',
  camera_and_scene_sensible: 'boolean',
  menu_race_consistent: 'boolean|null',
  car_on_road_at_throttle: 'boolean',
  throttle_motion_detected: 'boolean',
  vehicle_geometry_correct: 'boolean',
  car_body_complete: 'boolean',
  shaders_materials_complete: 'boolean',
  all_visible_objects_complete: 'boolean',
  wheel_rotation_axis_correct: 'boolean|null',
  wheels_roll_direction_correct: 'boolean|null',
  wheels_steer_plausible: 'boolean|null',
  steering_response_correct: 'boolean|null',
  graphics_quality: 'score',
  vehicle_detail: 'score',
  scene_quality: 'score',
  ui_quality: 'score',
  issues: 'array',
  summary: 'string',
};

function stripAnsi(text) {
  return String(text || '').replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '');
}

export function parseJudgeJson(raw) {
  const clean = stripAnsi(raw);
  const candidates = [];
  const start = clean.lastIndexOf('<<<JUDGE_JSON>>>');
  const end = clean.lastIndexOf('<<<END_JUDGE_JSON>>>');
  if (start !== -1 && end !== -1 && end > start) candidates.push(clean.slice(start + '<<<JUDGE_JSON>>>'.length, end).trim());
  const fenced = [...clean.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)].map((m) => m[1].trim()).filter(Boolean);
  candidates.push(...fenced.reverse());
  const allBraces = [];
  for (let i = clean.lastIndexOf('{'); i >= 0; i--) {
    if (clean[i] !== '{') continue;
    let depth = 0, inString = false, escaped = false;
    for (let j = i; j < clean.length; j++) {
      const ch = clean[j];
      if (inString) {
        if (escaped) escaped = false;
        else if (ch === '\\') escaped = true;
        else if (ch === '"') inString = false;
      } else if (ch === '"') inString = true;
      else if (ch === '{') depth++;
      else if (ch === '}' && --depth === 0) {
        allBraces.push(clean.slice(i, j + 1));
        break;
      }
    }
    if (allBraces.length >= 3) break;
  }
  candidates.push(...allBraces);
  let lastError = '';
  for (const body of candidates) {
    if (!body) continue;
    try {
      const candidate = JSON.parse(body);
      if (candidate && typeof candidate === 'object' && !Array.isArray(candidate) && 'graphics_quality' in candidate) {
        return normalizeVerdict(candidate);
      }
    } catch (err) {
      lastError = String(err.message || err);
    }
  }
  throw new Error(`Judge response did not contain valid verdict JSON${lastError ? ` (${lastError})` : ''}`);
}

export function normalizeVerdict(raw) {
  const out = {};
  const boolOrNull = (value, key) => {
    if (value === true || value === false || value === null) return value;
    if (typeof value === 'string') {
      const v = value.trim().toLowerCase();
      if (v === 'true') return true;
      if (v === 'false') return false;
      if (v === 'null' || v === 'unknown' || v === 'n/a' || v === 'not determinable') return null;
    }
    return undefined;
  };
  for (const [key, type] of Object.entries(REQUIRED_FIELDS)) {
    const value = raw?.[key];
    if (type === 'boolean') {
      const b = boolOrNull(value, key);
      if (b === undefined || b === null) throw new Error(`Judge field ${key} must be boolean`);
      out[key] = b;
    } else if (type === 'boolean|null') {
      const b = boolOrNull(value, key);
      if (b === undefined) throw new Error(`Judge field ${key} must be boolean or null`);
      out[key] = b;
    } else if (type === 'score') {
      const n = Number(value);
      if (!Number.isFinite(n)) throw new Error(`Judge field ${key} must be a number`);
      out[key] = Math.max(0, Math.min(10, Math.round(n * 10) / 10));
    } else if (type === 'array') {
      if (!Array.isArray(value)) throw new Error(`Judge field ${key} must be an array`);
      out[key] = value.map((item) => String(item).slice(0, 220)).slice(0, 10);
    } else if (type === 'string') {
      out[key] = String(value == null ? '' : value).slice(0, 600);
    }
  }
  return out;
}

export function visualJudgePrompt(frames) {
  const manifest = frames.map((frame, index) => `${index + 1}. ${frame.name} (${frame.description})`).join('\n');
  return `You are an independent, skeptical computer-vision judge for a benchmark of AI-built browser 3D racing games. Judge ONLY what is visible in the attached game screenshots. Do not reward promises, source code, feature lists, or hidden features. Be strict and precise, especially about incomplete objects, unfinished materials/shaders and incorrect wheel/gameplay behaviour.

You will receive ${frames.length} frames from one build:
${manifest}

The game is a browser racing game. The required controls are W / ArrowUp for throttle, S / ArrowDown for brake, A/D or ArrowLeft/ArrowRight for steering, with touch equivalents. The captures come from a desktop browser (1024x576) and a phone viewport (390x844). The brief requires at least six original period sports cars, complete car bodies, finished materials on every visible surface, complete grounded scenery/props, correct wheel rotation and steering, and a finished race loop.

Probe input context: the automated probe holds throttle straight without steering for several seconds, briefly taps right, then holds throttle straight again. It does not follow track bends. Therefore drive-later.png and steer-right.png may show the car off-road or beside/under a roadside tree because of the fixed probe input, not because driving or the camera is inherently broken. Evaluate the normal on-road presentation from gameplay.png and motion.png, and use the later/steering frames for the specific evidence they show (motion, steering response, geometry, clipping). Do not fail gameplay_functional or camera_and_scene_sensible solely because an unattended late frame is off-road. A single transiently blank frame should not override other clear race frames showing a working racer; report it in issues, and mark the race broken only if the race presentation is blank/non-functional across the race captures.

Inspect the frames and answer these visual-correctness questions strictly from evidence:
- gameplay_recognizable_3d_racer: Is the race view a recognizable third-person/perspective 3D racing game with a car and a road/track? A persistently blank, broken, 2D, mostly empty or unrecognizable race presentation is false.
- gameplay_functional: Does the race view show a coherent, working race presentation across the race captures: a car on or near a road/track, sensible chase camera, readable HUD/world, and evidence that the game has progressed into racing? False if the race view is blank/frozen/broken throughout, the car is absent, the camera is under terrain/inside objects in normal on-road frames, the HUD/controls are broken or illegible, or the race looks non-functional. Do not return false solely because drive-later.png or steer-right.png shows the probe-induced off-road position.
- camera_and_scene_sensible: In the normal race views, is the camera at a sensible height/angle following the car with the road readable, and are scene/objects anchored correctly? False for ground clipping, sky-only/void views, inverted/inside-out world, floating objects around the camera, or severe clipping during normal on-road driving. Do not mark false solely because an unsteered late frame left the road or a tree overlaps the view after the probe steered off course.
- menu_race_consistent: Does the menu/garage frame look like the same product and quality as the race frame (same art direction, UI polish and rendering quality)? If the menu looks polished and the race is broken/blurry/primitive, or vice versa, or they look like different games, false. If no menu.png is attached, return null and note that the menu frame is missing.
- car_on_road_at_throttle: In gameplay.png (captured under straight throttle shortly after the race starts), is the car on the paved road or at its edge, aligned with the driving direction? Deep grass/fields, underwater, a stopped countdown frame or a car facing a wall is false. Use motion.png and the close-up car-a.png as supporting evidence. Do not judge this field from drive-later.png or steer-right.png.
- throttle_motion_detected: Compare race-start.png/gameplay.png/motion.png/drive-later.png and car-a.png with car-b.png (same crop while throttle stays held). Did the car visibly move forward and respond to throttle (position/scenery change, speed/RPM/timer progress)? If the car and HUD stay frozen at 0 speed/time or the same pose/scene across the later frames, return false.
- vehicle_geometry_correct: Does the car read as a coherent period sports car with proper proportions, four wheels attached on the ground at sensible positions, body/glass/lights not visibly broken, inside-out, squashed, stretched or backwards? Low-poly is fine only if the geometry is coherent and finished.
- car_body_complete: Is the visible car body complete? Closed coupés need a roof, pillars and glass; intentionally open cars may be open only with a complete interior/windscreen/trim. All expected panels, bumpers, lights, wheel arches, wheels/tyres and trim must be present. False for a missing roof on a closed car, holes or missing panels, wheel-less corners, absent glass/lights, or torn/detached/floating parts.
- shaders_materials_complete: Are all visible surfaces rendered with finished materials/shaders and coherent lighting? False for default grey/white/black placeholder materials, untextured/unshaded primitive blobs, debug/normal colours, missing/invisible faces, checkerboards, severe z-fighting, missing ground/sky or obviously unfinished shading on cars, terrain, vegetation, buildings, water, props or UI. Stylized low-poly is acceptable only when materials look deliberate and complete.
- all_visible_objects_complete: Are all visible 3D world objects complete and grounded (trees, buildings, fences, boulders, props, vegetation, structures)? False if any prominent object is floating, sunken, clipped/torn, half-built, missing components, paper-thin from the wrong side, or an obvious placeholder; also false for gaps/voids in road, terrain or horizon. Do not count empty car-selector thumbnails or UI slots as 3D world objects.
- wheel_rotation_axis_correct: Compare car-a.png and car-b.png (and full gameplay/motion frames while the car moves forward). Do wheels stay round/attached and appear to rotate only around their axle in the direction of travel? Return false if wheels visibly spin around the wrong axis (e.g., like propellers/tumble sideways), lie sideways, or wobble/flail while the car moves. Return null if wheels are too small, hidden or the frames genuinely do not let you tell.
- wheels_roll_direction_correct: While the car advances under throttle, do the wheels appear to roll forward in the travel direction? Return false if they clearly spin backward, stay frozen while the car slides, or rotate around the wrong axis. Return null if not visually determinable.
- wheels_steer_plausible: Compare the straight and steering frames/close-ups. Do the visible wheels remain round, attached and aligned with the body, and do the front wheels turn in the same direction as the car (right when steering right)? Look for wheels pointing backwards, counter-steering, in the air/inside the body, or visibly wrong wheel steering. Use null only if you genuinely cannot see the wheels.
- steering_response_correct: In steer-right.png (after a brief D / steer-right tap), did the car/camera/road view respond to the right rather than left or with a teleport/explosion? The car may already be off-road because the fixed probe does not steer along bends; judge the steering response itself. Use null if the steering effect is not visually determinable.
- graphics_quality (0-10): overall rendered image quality, lighting, geometry, textures, artifacts, obvious low-resolution/low-FX defects, and whether it looks like a finished game.
- vehicle_detail (0-10): car silhouette, complete bodywork, wheels/arches, glass, lights, trim, proportions and material quality.
- scene_quality (0-10): road, terrain, vegetation/buildings, sky/lighting, depth, completeness of objects and composition.
- ui_quality (0-10): legibility, layout, HUD/menu/mobile design and overlap/clipping.

Scoring guidance: 0-3 broken/unacceptable, 4-5 rough prototype, 6-7 solid, 8-9 polished, 10 exemplary. A missing or frozen game gets 0. Missing roof/body parts, wrong-axis or frozen/backward wheels, placeholder/unfinished shaders, floating/incomplete objects, wrong steering, being off-road in the early straight-throttle gameplay frame, and menu/race mismatches are major defects. The probe-induced off-road position in drive-later.png or steer-right.png is not by itself a defect. Do not be generous; this audit is intentionally critical and corrects optimistic feature-count scores. Only return null for fields explicitly allowed to be null when the frames truly do not show enough to decide.

Return exactly one JSON object between these markers and nothing else after the closing marker:
<<<JUDGE_JSON>>>
{
  "gameplay_recognizable_3d_racer": <true or false>,
  "gameplay_functional": <true or false>,
  "camera_and_scene_sensible": <true or false>,
  "menu_race_consistent": <true, false, or null>,
  "car_on_road_at_throttle": <true or false>,
  "throttle_motion_detected": <true or false>,
  "vehicle_geometry_correct": <true or false>,
  "car_body_complete": <true or false>,
  "shaders_materials_complete": <true or false>,
  "all_visible_objects_complete": <true or false>,
  "wheel_rotation_axis_correct": <true, false, or null>,
  "wheels_roll_direction_correct": <true, false, or null>,
  "wheels_steer_plausible": <true, false, or null>,
  "steering_response_correct": <true, false, or null>,
  "graphics_quality": <0-10 number>,
  "vehicle_detail": <0-10 number>,
  "scene_quality": <0-10 number>,
  "ui_quality": <0-10 number>,
  "issues": ["specific visible defect; do not list probe-induced off-road position alone"],
  "summary": "one sentence visual verdict"
}
<<<END_JUDGE_JSON>>>

Use booleans or null only where allowed. Do not call tools or inspect files; use only the attached images.`;
}

export function judgeFrameManifest(evalDir) {
  const defs = [
    ['menu.png', 'the garage/menu after it has finished rendering'],
    ['race-start.png', 'early race/countdown edge after starting, once the 3D scene is rendering'],
    ['gameplay.png', 'under straight throttle shortly after the race begins (expected to be on the road)'],
    ['motion.png', 'the same straight-throttle run a moment later while the car moves forward'],
    ['drive-later.png', 'later after an unattended straight-throttle hold with no steering input; the fixed probe does not follow bends, so the car may have left the road'],
    ['car-a.png', 'close-up crop of the car from the gameplay frame'],
    ['car-b.png', 'the same close-up crop from the motion frame while the car moves forward'],
    ['steer-right.png', 'after straights and a brief steer-right tap; the fixed probe may already be off-road when steering, so judge steering response and visible clipping'],
    ['mobile.png', 'phone viewport (390x844) after starting'],
  ];
  return defs.filter(([name]) => existsSync(join(evalDir, name))).map(([name, description]) => ({ name, path: join(evalDir, name), description }));
}

function runOpencodeJudge(model, frames, prompt, timeoutMs) {
  return new Promise((resolveRun, rejectRun) => {
    const tempDir = mkdtempSync(join(tmpdir(), 'route2000-judge-'));
    const args = ['run', prompt, '--model', model, '--dir', tempDir, '--auto', '--title', 'Route 2000 visual audit'];
    for (const frame of frames) args.push('--file', frame.path);
    const child = spawn(process.env.OPENCODE_BIN || 'opencode', args, {
      cwd: tempDir,
      env: { ...process.env, TMPDIR: tempDir, TMP: tempDir, TEMP: tempDir, CI: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '', stderr = '', timedOut = false;
    child.stdout.on('data', (chunk) => { stdout += chunk; });
    child.stderr.on('data', (chunk) => { stderr += chunk; });
    const timer = setTimeout(() => {
      timedOut = true;
      try { child.kill('SIGTERM'); } catch { /* ignore */ }
      setTimeout(() => { try { child.kill('SIGKILL'); } catch { /* ignore */ } }, 4000).unref();
    }, timeoutMs);
    child.on('error', (err) => {
      clearTimeout(timer);
      rmSync(tempDir, { recursive: true, force: true });
      rejectRun(err);
    });
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      rmSync(tempDir, { recursive: true, force: true });
      resolveRun({ code, signal, timedOut, stdout, stderr });
    });
  });
}

export async function runVisualJudge({ evalDir, slug = '', model = DEFAULT_VISUAL_JUDGE_MODEL, timeoutMs = 300000, attempts = 1 } = {}) {
  const frames = judgeFrameManifest(evalDir);
  if (frames.length < 2) {
    return { ok: false, error: 'Not enough evaluation frames for visual audit', model, promptVersion: VISUAL_JUDGE_PROMPT_VERSION, frames: frames.map((f) => f.name) };
  }
  const prompt = visualJudgePrompt(frames);
  const started = Date.now();
  let lastError = '';
  let raw = '';
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const result = await runOpencodeJudge(model, frames, prompt, timeoutMs);
      raw = `${result.stdout}\n${result.stderr}`;
      if (/FreeUsageLimitError|free[- ]tier.{0,40}limit|daily.{0,20}limit|429|Too Many Requests/i.test(raw)) {
        const limitError = new Error('Free-tier request limit reached while running the visual judge');
        limitError.rateLimited = true;
        throw limitError;
      }
      if (result.timedOut) throw new Error('visual judge timed out');
      if (result.code !== 0) throw new Error(`visual judge exited ${result.code}${result.signal ? ` (${result.signal})` : ''}`);
      const verdict = parseJudgeJson(result.stdout || result.stderr);
      return {
        ok: true,
        model,
        harness: 'opencode',
        promptVersion: VISUAL_JUDGE_PROMPT_VERSION,
        frames: frames.map((f) => f.name),
        latencyMs: Date.now() - started,
        attempts: attempt,
        verdict,
      };
    } catch (err) {
      lastError = String(err && err.message || err);
      if (err?.rateLimited) {
        return {
          ok: false,
          model,
          harness: 'opencode',
          promptVersion: VISUAL_JUDGE_PROMPT_VERSION,
          frames: frames.map((f) => f.name),
          latencyMs: Date.now() - started,
          rateLimited: true,
          error: lastError,
        };
      }
    }
  }
  return {
    ok: false,
    model,
    harness: 'opencode',
    promptVersion: VISUAL_JUDGE_PROMPT_VERSION,
    frames: frames.map((f) => f.name),
    latencyMs: Date.now() - started,
    error: lastError,
    rawTail: stripAnsi(raw).slice(-3000),
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const argv = process.argv.slice(2);
  const arg = (name) => {
    const i = argv.indexOf(`--${name}`);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const slug = arg('slug');
  const dir = arg('dir') ? resolve(arg('dir')) : slug ? join(root, 'results', slug) : null;
  if (!dir) {
    console.error('Usage: node benchmark/visual-judge.mjs --slug <slug> | --dir <result-folder>');
    process.exit(1);
  }
  const evalDir = join(dir, 'evaluation');
  runVisualJudge({ evalDir, slug }).then((result) => {
    if (!process.argv.includes('--no-write')) {
      mkdirSync(evalDir, { recursive: true });
      writeFileSync(join(evalDir, 'visual-judge.json'), JSON.stringify(result, null, 2) + '\n');
    }
    console.log(JSON.stringify(result, null, 2));
    process.exit(result.ok ? 0 : 1);
  });
}
