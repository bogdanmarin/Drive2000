/**
 * Deterministic scoring for the Route 2000 benchmark.
 *
 * The evaluator (evaluate.mjs) collects runtime evidence in headless Chromium
 * and passes it here together with static source signals. Every dimension maps
 * to benchmark/rubric.md and every point is backed by a named check.
 */

export const METHOD = 'automated-playwright-v2';

export const RUBRIC = [
  { key: 'playability', label: 'Playability & race loop', max: 15 },
  { key: 'driving', label: 'Driving feel, AI & collisions', max: 15 },
  { key: 'cars', label: 'Car craft & variety', max: 15 },
  { key: 'world', label: 'World, route & scenery', max: 15 },
  { key: 'natureAudio', label: 'Nature, atmosphere & audio', max: 10 },
  { key: 'uiMobile', label: 'UI, HUD & mobile', max: 10 },
  { key: 'engineering', label: 'Engineering & robustness', max: 10 },
  { key: 'fun', label: 'Fun, polish & originality', max: 10 },
];

export const SCORE_BANDS = [
  { min: 90, label: 'Exceptional' },
  { min: 75, label: 'Strong' },
  { min: 60, label: 'Solid' },
  { min: 40, label: 'Partial' },
  { min: 0, label: 'Incomplete / broken' },
];

const clamp = (n, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, n));
const ratio = (n, d) => (d > 0 ? clamp(n / d) : 0);
const round1 = (n) => Math.round(n * 10) / 10;

function has(source, re) {
  re.lastIndex = 0;
  return re.test(source);
}

function groupCount(source, groups) {
  return groups.filter((re) => has(source, re)).length;
}

/** Find resource tags that prevent the HTML from being a genuinely standalone file. */
export function findExternalResources(html) {
  const found = [];
  const push = (kind, ref) => {
    const value = String(ref || '').trim();
    if (!value || /^(data:|blob:|about:blank|javascript:|mailto:|tel:)/i.test(value)) return;
    found.push({ kind, ref: value.slice(0, 160) });
  };

  // Strip JavaScript bodies before scanning tags so template literals like `<img src="${...}">`
  // inside inline scripts are not mistaken for real external resource tags.
  const markup = html.replace(/(<script\b[^>]*>)[\s\S]*?<\/script>/gi, '$1</script>');
  for (const m of markup.matchAll(/<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>/gi)) push('script', m[1]);
  for (const m of markup.matchAll(/<link\b[^>]*>/gi)) {
    const tag = m[0];
    const rel = /\brel\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1] || '';
    if (!/(stylesheet|preload|modulepreload|prefetch|icon|manifest)/i.test(rel)) continue;
    const href = /\bhref\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1];
    push(`link:${rel || 'resource'}`, href);
  }
  for (const m of markup.matchAll(/<(?:img|source|audio|video|iframe)\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>/gi)) {
    push('embedded-src', m[1]);
  }

  // Only inspect CSS regions for @import/url(): JavaScript contains URL(...) calls.
  const cssBlocks = [];
  for (const m of markup.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) cssBlocks.push(m[1]);
  for (const m of markup.matchAll(/\bstyle\s*=\s*["']([^"']*)["']/gi)) cssBlocks.push(m[1]);
  for (const css of cssBlocks) {
    for (const m of css.matchAll(/@import\s+(?:url\(\s*)?["']?([^"')\s;]+)/gi)) push('css-import', m[1]);
    for (const m of css.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/gi)) {
      const ref = m[1].trim();
      if (!ref || /^(data:|#|about:|blob:)/i.test(ref)) continue;
      push('css-url', ref);
    }
  }
  for (const m of html.matchAll(/\b(?:fetch|importScripts)\s*\(\s*["'`](https?:\/\/[^"'`]+)["'`]/gi)) push('code-fetch', m[1]);

  const seen = new Set();
  return found.filter((item) => {
    const key = `${item.kind}:${item.ref}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function estimateStaticCarCount(source) {
  const names = new Set();
  const chunks = source.match(/\{[^{}]{0,1400}?(?:top_?speed|max_?speed|acceleration|accel|handling|grip)[^{}]{0,1400}?\}/gi) || [];
  for (const chunk of chunks) {
    if (!/(?:name|model|title|car)\s*:/i.test(chunk)) continue;
    for (const m of chunk.matchAll(/\b(?:name|model|title|car)\s*:\s*['"]([^'"]{2,48})['"]/gi)) {
      const value = m[1].trim().toLowerCase();
      if (!value || /^(car|sports|race|classic|rally|gt|road|track)$/.test(value)) continue;
      names.add(value);
    }
  }
  return Math.min(names.size, 16);
}

export function analyzeSource(html, sourceText = '') {
  const analysis = `${html}\n${sourceText}`;
  const lower = analysis.toLowerCase();
  const externalResources = findExternalResources(html);
  const externalCode = externalResources.filter((r) => /^(https?:)?\/\//i.test(r.ref) || /^code-fetch$/i.test(r.kind));

  const carDetailGroups = [
    /wheel|tyre|tire/,
    /glass|windshield|windscreen/,
    /headlight|tail\s*light|taillight|headlamp/,
    /spoiler|\bwing\b/,
    /bumper/,
    /grille|grill/,
    /mirror/,
    /wheel\s*arch|fender/,
    /exhaust/,
    /livery|paint|colour|color/,
    /roundel|decal|badge/,
  ];
  const carStatGroups = [
    /top_?speed|max_?speed|topspeed/,
    /acceleration|accel\b/,
    /grip|handling|cornering/,
  ];
  const years = new Set();
  for (const m of lower.matchAll(/\b(19[5-9]\d)\b/g)) years.add(Number(m[1]));

  const worldGroups = [
    ['forest', /forest|conifer|broadleaf|woodland|tree/],
    ['farmland', /farmland|\bfarm\b|hay|bale|crop|patchwork/],
    ['village', /village|half[-_ ]timber|timbered|cottage|barn|silo|\bhouse/],
    ['church', /church|spire|steeple|chapel/],
    ['hills', /\bhill|rolling|slope|elevation|escarpment/],
    ['gorge', /gorge|canyon|boulder|cliff|rocky/],
    ['lake', /\blake\b|lakeside|pond|\briver\b|waterfront|boats?\b/],
    ['finish vista', /belvedere|belvédère|overlook|vista|panorama|scenic/],
    ['road', /asphalt|centre\s*line|center\s*line|centerline|road\s*ribbon|shoulder/],
    ['hedges', /hedge|shrub|bush|wildflower|flowerbed/],
    ['props', /reflector|utility\s*pole|telephone\s*pole|stone\s*wall|\bfence\b|\bpoles?\b/],
    ['terrain', /terrain|heightfield|spline|catmull|road\s*curve|road\s*point/],
  ];
  const presentWorld = worldGroups.filter(([, re]) => has(lower, re)).map(([name]) => name);

  const natureGroups = [
    ['grass', /\bgrass\b|meadow|lawn/],
    ['reeds', /\breed|cattail|bulrush/],
    ['wind', /\bwind\b|windy|sway/],
    ['foliage', /foliage|leaves|\bleaf\b|canopy/],
    ['wildlife', /\bbirds?\b|birdsong|chirp|wildlife|butterfl|insect|cricket|\bbees?\b/],
    ['flowers', /flower|wildflower|poppy|daisy/],
    ['trees', /\btree\b|conifer|oak|pine|woodland/],
    ['water', /\blake\b|reed|pond|river|water\b/],
  ];
  const presentNature = natureGroups.filter(([, re]) => has(lower, re)).map(([name]) => name);

  const skyGroups = [
    /\bsky\b|skydome|sky\s*shader/,
    /\bsun\b|sunlight|sunny/,
    /\bfog\b|mist|haze/,
    /cloud/,
    /shadow|lighting/,
  ];

  const hudGroups = [
    ['speed', /\bspeed\b|speedometer|km\/h|kph/],
    ['gear', /\bgear\b|automatic|rpm/],
    ['rpm', /\brpm\b|tachometer/],
    ['time', /\btime\b|timer|stopwatch/],
    ['position', /position|\bplace\b|rank|standing/],
    ['progress', /progress/],
    ['minimap', /minimap|mini-map/],
    ['best', /\bbest\b/],
    ['section', /section|sector/],
  ];
  const presentHud = hudGroups.filter(([, re]) => has(lower, re)).map(([name]) => name);

  const menuGroups = [
    ['garage/menu', /garage|menu|overlay/],
    ['difficulty', /difficulty|rookie|\bclub\b|\bpro\b/],
    ['controls help', /controls|keyboard|key\s*bind|wasd|arrow\s*keys/],
    ['car stats', /acceleration|top\s*speed|topspeed|grip|handling|horsepower|\bhp\b/],
    ['start action', /start|race\s*again|drive|begin/],
  ];
  const presentMenu = menuGroups.filter(([, re]) => has(lower, re)).map(([name]) => name);

  const polishGroups = [
    ['particles', /particle|dust|spark|smoke/],
    ['shake', /shake|camera\s*kick/],
    ['fov/lean', /\bfov\b|field\s*of\s*view|lean/],
    ['animation/easing', /ease|easing|transition|animation|animate|smooth\s*damp/],
    ['sky shader/lighting', /skydome|sky\s*shader|shader|lighting|sunlight/],
    ['shadows', /shadow/],
    ['finish cinematic', /autopilot|auto-pilot|cinematic|coast/],
    ['error toast/toast', /toast|fatal/],
  ];
  const presentPolish = polishGroups.filter(([, re]) => has(lower, re)).map(([name]) => name);

  const ui = {
    countdown: has(lower, /countdown|3\s*2\s*1|\blights\b/),
    pause: has(lower, /\bpause\b|\bpaused\b|escape/),
    results: /result|finish\s*banner|race\s*complete|finish\s*panel/.test(lower),
    retry: has(lower, /race\s*again|retry|try\s*again|restart/),
    garage: /back\s*to\s*garage|to\s*garage|garage\s*return|garage\b/.test(lower),
  };

  const audioStatic = {
    context: has(lower, /audiocontext|webkit\s*audio\s*context/),
    oscillator: has(lower, /createoscillator|oscillatornode/),
    noise: has(lower, /createbuffersource|audiobuffer|noisebuffer|whitenoise|noise\s*buffer/),
    filter: has(lower, /createbiquadfilter|biquadfilter|waveshaper|createwaveshaper|distortion/),
    ambience: has(lower, /ambien|birdsong|bird\s*song|breeze|crickets?|chirp/),
    synthesis: /audio\s*synth|synth|oscillator|noise/.test(lower),
    response: /engine|rpm|throttle|tyre|tire|squeal|skid/.test(lower),
    impact: /thud|\bimpact\b|crash|rustle|wood\s*crack/.test(lower),
  };

  const collision = {
    generic: /collision|collide|colliding|impulse|physics\s*body|hitbox|collisioncooldown|collideplayer|collideworld|collidergrid|collidecars/.test(lower),
    carToCar: /collidecars|collideplayerai|collidecars|collide(?:car|player|vehicle)|(?:collid|collision|impact|contact)[\w\s]{0,50}(?:player|opponent|rival|other\s*car|othercar|ai\b|cars?\b|vehicles?\b)|(?:player|opponent|rival|other\s*car|othercar|ai\b|cars?\b|vehicles?\b)[\w\s]{0,50}(?:collid|collision|impact|contact)/.test(lower),
    scenery: /collideworld|collidergrid|addcollider|kind\s*:\s*['"](?:solid|breakable|foliage)|kind\s*===?\s*['"](?:solid|breakable|foliage)|(?:collider|collision|collid|hitbox|obstacle|bounce|deflect|bump|knock)[^;]{0,90}(?:rock|boulder|tree|building|fence|hay|bush|scenery|prop|wall|hedge)|(?:rock|boulder|tree|building|fence|hay|bush|scenery|prop|wall|hedge)[^;]{0,90}(?:collider|collision|collid|hitbox|obstacle|bounce|deflect|bump|knock)/.test(lower),
    foliage: /kind\s*:\s*['"]foliage|type\s*:\s*['"]foliage|(?:bush|hedge|foliage|leaves|shrub|reed)[^;]{0,90}(?:slow|rustl|compress|bend|soft|drag|friction|collid|collider|knock)|(?:slow|rustl|compress|bend|soft|drag|friction|collid|collider|knock)[^;]{0,90}(?:bush|hedge|foliage|leaves|shrub|reed)/.test(lower),
    knockable: /kind\s*:\s*['"]breakable|type\s*:\s*['"]breakable|updatebreakables|(?:\bknock(?:able|ed|down)?\b|\btopple\b|\bbreakable\b|\bbreak\s+(?:apart|off)\b|\bdebris\b)[^;]{0,90}(?:fence|post|hay|bale|rail|prop)|(?:fence|post|hay|bale|rail|prop)[^;]{0,90}(?:\bknock(?:able|ed|down)?\b|\btopple\b|\bbreakable\b|\bbreak\s+(?:apart|off)\b|\bdebris\b)/.test(lower),
    feedback: /(?:impact|collision|crash)[\s\S]{0,160}(?:particle|shake|flash|thud|sound|audio|spark)|(?:particle|shake|thud)[\s\S]{0,160}(?:impact|collision|crash)|audio\.impact|impact\(/.test(lower),
  };

  const handlingGroups = [
    ['handbrake', /handbrake|hand\s*brake/],
    ['steering', /steer|steering/],
    ['off-road', /off[-_ ]?road|offroad|\bgrass\b.*(?:slow|drag|grip)|surface.*(?:drag|grip)/],
    ['drift/slip', /drift|slip|skid|yaw/],
    ['rpm/gears', /\brpm\b|automatic\s*gear|\bgear\b/],
    ['cameras', /camera|bonnet|hood\s*cam|chase\s*cam/],
    ['reset', /reset.*road|reset.*car|respawn|recover/],
  ];
  const presentHandling = handlingGroups.filter(([, re]) => has(lower, re)).map(([name]) => name);

  const aiGroups = [
    ['opponents', /opponent|rival|\bai\b|enemy\s*car/],
    ['lanes/avoidance', /lane|avoid|steer.*around|dodge|overtak/],
    ['rubber band/pace', /rubber\s*band|catch[- ]?up|pace|speed\s*scale/],
    ['difficulty', /rookie|difficulty|\bclub\b|\bpro\b/],
  ];
  const presentAi = aiGroups.filter(([, re]) => has(lower, re)).map(([name]) => name);

  return {
    externalResources,
    externalCode,
    externalCodeCount: externalCode.length,
    hasExternalTags: externalResources.length > 0,
    carDetailCount: groupCount(lower, carDetailGroups),
    carStatCount: groupCount(lower, carStatGroups),
    carStaticEstimate: estimateStaticCarCount(html),
    carYearCount: years.size,
    world: { present: presentWorld, count: presentWorld.length, total: worldGroups.length },
    nature: { present: presentNature, count: presentNature.length, total: natureGroups.length },
    sky: { count: groupCount(lower, skyGroups), total: skyGroups.length },
    windAnimation: /sway|swaying|windtime|windtimeuniform|winduniform|wind\s*phase|wind\s*strength|grass.*wind|wind.*grass|reeds?.*wind|wind.*reeds?/.test(lower),
    wildlifeVisual: /(?:bird|butterfl|insect|animal).{0,100}(?:mesh|particle|sprite|wing|flock|fly|flying|animate)|(?:mesh|particle|sprite|flock).{0,100}(?:bird|butterfl|insect|animal)/.test(lower),
    hud: { present: presentHud, count: presentHud.length, total: hudGroups.length },
    menu: { present: presentMenu, count: presentMenu.length, total: menuGroups.length },
    polish: { present: presentPolish, count: presentPolish.length, total: polishGroups.length },
    ui,
    audio: audioStatic,
    collision,
    handling: { present: presentHandling, count: presentHandling.length, total: handlingGroups.length },
    ai: { present: presentAi, count: presentAi.length, total: aiGroups.length },
    engineering: {
      localStorage: /localstorage/.test(lower),
      storageSafe: /(?:safe|guard|try)[^;{}]{0,80}(?:getitem|setitem|localstorage|storage)|(?:getitem|setitem|localstorage)[^;{}]{0,120}catch|catch[^;{}]{0,120}(?:localstorage|storage)/.test(lower) ||
        (/localstorage/.test(lower) && /try\s*\{/.test(lower) && /catch\s*(?:\([^)]*\))?\s*\{/.test(lower)),
      webglFallback: /(?:webgl[^.;]{0,120}(?:fail|error|unavailable|not\s+(?:available|supported)|unsupported|could\s*not|unable))|(?:(?:could\s*not|couldn't|unable\s*to|failed\s*to|unsupported|no)\s*[^.;]{0,40}webgl)/.test(lower) ||
        /(?:fatal|fallback)[^<]{0,80}webgl|webgl[^<]{0,80}(?:fatal|fallback|message)/.test(lower),
      lowFx: /lowfx|low_fx|lowfx|swiftshader|llvmpipe|software\s*renderer|software\s*gl/.test(lower),
      errorHandling: /window\.onerror|addeventlistener\(\s*['"]error['"]|onunhandledrejection|unhandledrejection/.test(lower),
      errorToast: /toast|fatal|error[-_ ]?message|showError/.test(lower),
      noscript: /<noscript/i.test(html),
      responsive: /@media[^{]*\([^)]*max-width/.test(lower) && /viewport/.test(lower),
      metaViewport: /<meta[^>]+name=["']viewport["']/i.test(html),
      touchEvents: /pointerdown|touchstart|touchend/.test(lower),
      touchControls: /touch[-_ ]?controls|touch[-_ ]?btn|ontouch|joystick|steer[-_ ]?left|btn[-_ ]?gas|btn[-_ ]?brake|accelerate|throttle/.test(lower),
      difficulty: /rookie|difficulty/.test(lower),
      cameraModes: /bonnet|hood\s*cam|chase\s*cam|close\s*cam|camera\s*mode/.test(lower),
      threeOrWebgl: /webglrenderer|webgl2renderingcontext|webglrenderingcontext|three\.module|three\.min|new\s+three|three\.js/.test(lower),
    },
  };
}

export function visualQuality(v) {
  if (!v || !v.pixels) return 0;
  const saturation = clamp(v.saturationMean / 65);
  const color = clamp((v.colors - 150) / 2800);
  const contrast = clamp((v.lumaStd - 8) / 55);
  const edges = clamp(v.edgeDensity / 0.14);
  const bright = clamp(v.nonDark / 0.55);
  return clamp(0.30 * color + 0.25 * contrast + 0.20 * edges + 0.15 * saturation + 0.10 * bright);
}

function addCheck(checks, label, earned, max, evidence) {
  const safe = round1(clamp(earned, 0, max));
  checks.push({ label, earned: safe, max, ...(evidence !== undefined ? { evidence } : {}) });
  return safe;
}

function bandFor(score) {
  return SCORE_BANDS.find((b) => score >= b.min)?.label || 'Incomplete / broken';
}

export function scoreRun({ html, runtime, deliverable = {}, visuals = {}, visualJudge = null, extraSignals = {} }) {
  const original = html || '';
  const lower = original.toLowerCase();
  const src = analyzeSource(original, deliverable.sourceText || '');
  const rt = runtime || {};
  const audio = rt.audio || {};
  const mobile = rt.mobile || {};
  const errors = {
    page: rt.pageErrors || [],
    console: rt.consoleErrors || [],
    network: rt.networkRequests || [],
    extra: rt.extraRequests || [],
    requestFailures: rt.failedRequests || [],
  };
  const htmlSize = deliverable.htmlSize || Buffer.byteLength(original);
  const loadMs = Number(rt.loadMs) || 0;
  const loaded = !!rt.loaded;
  const hasWebGL = !!rt.hasWebGL;
  const drawCalls = Number(rt.drawCalls) || 0;
  const raf = Number(rt.raf) || 0;
  const drawDelta = Number(rt.drawDelta) || 0;
  const rafDelta = Number(rt.rafDelta) || 0;
  const gameVisual = visuals.gameplay || visuals.menu || null;
  const visualScore = visualQuality(gameVisual);

  const startupErrors = Array.isArray(rt.startupErrors) ? rt.startupErrors : [];
  const raceStarted = rt.raceStarted !== false;
  const game = visualQuality(gameVisual);
  const audit = visualJudge && visualJudge.ok && visualJudge.verdict ? visualJudge.verdict : null;
  const imgDiffDrive = Number(visuals.diffDrive) || 0;
  const imgDiffRaceDrive = Number(visuals.diffRaceDrive) || imgDiffDrive;
  const imgDiffStart = Number(visuals.diffStart) || 0;

  const dimensions = {};

  // 1. Playability & race loop (15)
  {
    const checks = [];
    addCheck(checks, 'Loads from file:// with a visible game surface', loaded && (rt.canvasCount || 0) > 0 ? 2 : loaded ? 1 : 0, 2, { canvasCount: rt.canvasCount || 0 });
    const active = loaded && (drawCalls > 10 || (rt.canvasCount > 0 && rafDelta > 3 && hasWebGL));
    addCheck(checks, 'Rendering loop is active (WebGL draw calls / animation frames)', active ? 3 : loaded && rafDelta > 2 ? 1.5 : 0, 3, { drawCalls, drawDelta, raf, rafDelta, hasWebGL });
    addCheck(checks, 'Start control found and race begins', rt.startFound ? (rt.raceChanged && raceStarted && startupErrors.length === 0 ? 3 : rt.raceChanged ? 1 : 0) : 0, 3, { startFound: !!rt.startFound, startMethod: rt.startMethod || 'none', raceChanged: !!rt.raceChanged, raceStarted, raceWaitMs: Number(rt.raceWaitMs) || 0, startupErrors: startupErrors.length });
    const inputSignal = !!rt.inputChanged && raceStarted && startupErrors.length === 0;
    addCheck(checks, 'Keyboard input produces a live driving response', inputSignal ? 3 : rt.startFound ? 1 : 0, 3, { inputChanged: !!rt.inputChanged, imageDiff: imgDiffDrive });
    const loopCount = ['countdown', 'pause', 'results', 'retry', 'garage'].filter((key) => src.ui[key]).length;
    addCheck(checks, 'Race-loop states present (countdown, pause, results, retry, garage)', (loopCount / 5) * 2, 2, { present: Object.keys(src.ui).filter((k) => src.ui[k]) });
    addCheck(checks, 'Best time / difficulty persistence', src.engineering.localStorage ? (src.engineering.storageSafe ? 1 : 0.5) : 0, 1, { localStorage: src.engineering.localStorage, guarded: src.engineering.storageSafe });
    addCheck(checks, 'Camera modes and reset/recover controls', (src.engineering.cameraModes ? 0.5 : 0) + (/reset|respawn|recover/.test(lower) ? 0.5 : 0), 1);
    dimensions.playability = { label: 'Playability & race loop', max: 15, score: round1(checks.reduce((a, c) => a + c.earned, 0)), checks };
  }

  // 2. Driving feel, AI & collisions (15)
  {
    const checks = [];
    addCheck(checks, 'Live throttle/steering input changes the run', rt.inputChanged ? 4 : rt.raceChanged ? 1.5 : 0, 4, { inputChanged: !!rt.inputChanged });
    addCheck(checks, 'Handling model signals (handbrake, steering, surfaces, gears, cameras)', ratio(src.handling.count, 6) * 3, 3, { present: src.handling.present });
    addCheck(checks, 'AI opponents, lane behaviour and difficulty', ratio(src.ai.count, 4) * 4, 4, { present: src.ai.present });
    const collisionPoints =
      ((src.collision.generic || src.collision.carToCar) ? 0.5 : 0) +
      (src.collision.carToCar ? 1 : 0) +
      (src.collision.scenery ? 1.25 : 0) +
      ((src.collision.foliage || src.collision.knockable) ? 0.75 : 0) +
      (src.collision.feedback ? 0.5 : 0);
    addCheck(checks, 'Car-to-car and physical scenery collisions with feedback', collisionPoints, 4, { flags: src.collision, points: { generic: (src.collision.generic || src.collision.carToCar) ? 0.5 : 0, carToCar: src.collision.carToCar ? 1 : 0, scenery: src.collision.scenery ? 1.25 : 0, foliageOrKnockable: (src.collision.foliage || src.collision.knockable) ? 0.75 : 0, feedback: src.collision.feedback ? 0.5 : 0 } });
    dimensions.driving = { label: 'Driving feel, AI & collisions', max: 15, score: round1(checks.reduce((a, c) => a + c.earned, 0)), checks };
  }

  // 3. Car craft & variety (15)
  {
    const checks = [];
    const runtimeCards = Number(rt.carCards) || 0;
    const carCount = Math.max(runtimeCards, src.carStaticEstimate, 0);
    addCheck(checks, 'Garage size (prompt asks for at least six cars)', ratio(Math.min(carCount, 6), 6) * 8, 8, { runtimeCards, staticEstimate: src.carStaticEstimate, usedCount: carCount });
    if (audit) {
      const staticDetail = ratio(src.carDetailCount, 10) * 2;
      const completeFactor = audit.car_body_complete ? 1 : 0.15;
      const geometryFactor = audit.vehicle_geometry_correct ? 1 : 0.3;
      const judgedDetail = (audit.vehicle_detail / 10) * 2 * completeFactor * geometryFactor;
      addCheck(checks, 'Complete period car detail (wheels, glass, lights, bumpers, grilles, trim, exhausts)', staticDetail + judgedDetail, 4, {
        matched: src.carDetailCount, of: 11, visualJudgeVehicleDetail: audit.vehicle_detail, visualJudgeBodyComplete: audit.car_body_complete, visualJudgeGeometry: audit.vehicle_geometry_correct, componentPoints: { static: round1(staticDetail), visual: round1(judgedDetail) },
      });
    } else {
      addCheck(checks, 'Period car detail (wheels, glass, lights, bumpers, grilles, trim, exhausts)', ratio(src.carDetailCount, 10) * 4, 4, { matched: src.carDetailCount, of: 11 });
    }
    addCheck(checks, 'Exposed car statistics (top speed, acceleration, grip/handling)', ratio(src.carStatCount, 3) * 2, 2, { matched: src.carStatCount });
    addCheck(checks, 'Period span / era variety (1950s–1990s)', src.carYearCount >= 4 || /1950s|1960s|1970s|1980s|1990s/.test(lower) ? 1 : src.carYearCount >= 1 ? 0.5 : 0, 1, { distinctYears: src.carYearCount });
    dimensions.cars = { label: 'Car craft & variety', max: 15, score: round1(checks.reduce((a, c) => a + c.earned, 0)), checks };
  }

  // 4. World, route & scenery (15)
  {
    const checks = [];
    addCheck(checks, 'Normandie route regions and landmark set', ratio(Math.min(src.world.count, 11), 11) * 7, 7, { present: src.world.present });
    if (audit) {
      const completeFactor = audit.shaders_materials_complete && audit.all_visible_objects_complete ? 1 : 0.25;
      const cameraFactor = audit.camera_and_scene_sensible ? 1 : 0.4;
      const judgedScene = ((audit.scene_quality * 0.65 + audit.graphics_quality * 0.35) / 10) * 5 * completeFactor * cameraFactor;
      addCheck(checks, 'Rendered scene richness and completeness (colour, detail, light, finished shaders/objects)', judgedScene, 5, {
        visualJudgeScene: audit.scene_quality, visualJudgeGraphics: audit.graphics_quality, visualJudgeShadersComplete: audit.shaders_materials_complete, visualJudgeObjectsComplete: audit.all_visible_objects_complete, visualJudgeCameraSensible: audit.camera_and_scene_sensible, componentScore: round1(judgedScene),
      });
    } else {
      addCheck(checks, 'Rendered scene richness (colour, contrast, detail, light)', visualScore * 5, 5, gameVisual ? { quality: round1(visualScore), colors: gameVisual.colors, lumaStd: gameVisual.lumaStd, edgeDensity: gameVisual.edgeDensity } : undefined);
    }
    const routeCues = [/progress|section|sector/.test(lower), /finish/.test(lower), /minimap|mini-map/.test(lower), /checkpoint|split/.test(lower)].filter(Boolean).length;
    addCheck(checks, 'Route readability (progress, sections, finish, minimap)', (routeCues / 4) * 2, 2, { cues: routeCues });
    addCheck(checks, 'Road and terrain construction', (/asphalt|road|shoulder|lane/.test(lower) ? 0.5 : 0) + (/terrain|height|spline|catmull|curve/.test(lower) ? 0.5 : 0), 1);
    dimensions.world = { label: 'World, route & scenery', max: 15, score: round1(checks.reduce((a, c) => a + c.earned, 0)), checks };
  }

  // 5. Nature, atmosphere & audio (10)
  {
    const checks = [];
    const audioTypes = ['oscillators', 'bufferSources', 'filters', 'waveshapers', 'gains', 'delays', 'convolvers', 'compressors', 'panners', 'analysers'].filter((k) => (Number(audio[k]) || 0) > 0).length;
    const started = Number(audio.started) || 0;
    const audioPoints =
      (Number(audio.contexts) > 0 ? 1 : 0) +
      (started > 0 ? 1.5 : 0) +
      ((Number(audio.oscillators) > 0 && Number(audio.bufferSources) > 0) ? 1 : 0) +
      ((Number(audio.filters) > 0 || Number(audio.waveshapers) > 0) ? 0.75 : 0) +
      ((audioTypes >= 3 ? 0.75 : 0));
    addCheck(checks, 'Synthesized Web Audio graph (context, sources, filters, depth)', audioPoints, 5, {
      contexts: Number(audio.contexts) || 0, started, oscillators: Number(audio.oscillators) || 0, bufferSources: Number(audio.bufferSources) || 0,
      filters: Number(audio.filters) || 0, waveshapers: Number(audio.waveshapers) || 0, nodeTypes: audioTypes,
    });
    addCheck(checks, 'Nature vocabulary and ambience (grass, reeds, trees, birds, insects, wind)', ratio(src.nature.count, 8) * 2.5, 2.5, { present: src.nature.present });
    addCheck(checks, 'Sky, sun, fog, clouds and shadows', ratio(src.sky.count, 5) * 1, 1, { matched: src.sky.count });
    addCheck(checks, 'Visible wind animation and wildlife in the world', (src.windAnimation ? 0.75 : 0) + (src.wildlifeVisual ? 0.75 : 0), 1.5);
    dimensions.natureAudio = { label: 'Nature, atmosphere & audio', max: 10, score: round1(checks.reduce((a, c) => a + c.earned, 0)), checks };
  }

  // 6. UI, HUD & mobile (10)
  {
    const checks = [];
    addCheck(checks, 'Driving HUD (speed, gear, RPM, time, position, progress, minimap, best, section)', ratio(src.hud.count, 9) * 3, 3, { present: src.hud.present });
    addCheck(checks, 'Menu (garage, difficulty, controls help, stats, start)', ratio(src.menu.count, 5) * 1.5, 1.5, { present: src.menu.present });
    const overflow = Number(mobile.overflowPx) || 0;
    addCheck(checks, 'No horizontal overflow at a 390×844 phone viewport', !mobile.skipped && overflow <= 2 ? 1 : 0, 1, { overflowPx: overflow });
    const touchPoints =
      (mobile.touchControls >= 1 ? 0.5 : 0) +
      (mobile.touchControls >= 3 ? 0.5 : 0) +
      (mobile.hasTouchEvents || src.engineering.touchEvents ? 0.5 : 0) +
      (src.engineering.touchControls ? 0.5 : 0);
    addCheck(checks, 'Visible touch controls and touch input handlers', touchPoints, 2, { touchControls: mobile.touchControls || 0, labels: mobile.controlLabels || [], hasTouchEvents: !!(mobile.hasTouchEvents || src.engineering.touchEvents) });
    addCheck(checks, 'Responsive viewport + media queries', src.engineering.metaViewport && src.engineering.responsive ? 1 : src.engineering.metaViewport ? 0.5 : 0, 1);
    addCheck(checks, 'Visual UI quality (vision judge clarity, layout, overlap)', audit ? (audit.ui_quality / 10) * 1.5 : 0, 1.5, audit ? { visualJudgeUi: audit.ui_quality } : { error: 'vision judge unavailable' });
    dimensions.uiMobile = { label: 'UI, HUD & mobile', max: 10, score: round1(checks.reduce((a, c) => a + c.earned, 0)), checks };
  }

  // 7. Engineering & robustness (10)
  {
    const checks = [];
    const hasNet = errors.network.length > 0;
    const hasExtra = errors.extra.length > 0;
    let standalonePoints = 2;
    if (hasNet) standalonePoints = 0;
    else if (hasExtra) standalonePoints = 0.5;
    else if (src.hasExternalTags) standalonePoints = 1;
    addCheck(checks, 'Standalone single-file HTML loaded directly from disk', loaded && !hasNet && !hasExtra && !src.hasExternalTags ? 2 : standalonePoints, 2, {
      externalTags: src.externalResources.slice(0, 4), extraRequests: errors.extra.slice(0, 4),
    });
    addCheck(checks, 'No runtime network requests', hasNet ? 0 : 1, 1, { requests: errors.network.slice(0, 5) });
    const clean = errors.page.length === 0 && errors.console.length === 0;
    addCheck(checks, 'Clean console and no uncaught page errors during the probe', clean ? 1 : 0, 1, { pageErrors: errors.page.slice(0, 3), consoleErrors: errors.console.slice(0, 3) });
    addCheck(checks, 'Reasonable build size and load time', loaded && htmlSize >= 60000 && loadMs > 0 && loadMs <= 10000 ? 1 : loaded && htmlSize >= 30000 ? 0.5 : 0, 1, { htmlSize, loadMs });
    addCheck(checks, 'Friendly WebGL failure / fallback handling', src.engineering.webglFallback ? 1 : 0, 1);
    addCheck(checks, 'Software-renderer / LOW_FX mode', src.engineering.lowFx ? 1 : 0, 1);
    addCheck(checks, 'Safe localStorage access', src.engineering.localStorage ? (src.engineering.storageSafe ? 1 : 0.4) : 0, 1);
    const errFlags = [src.engineering.errorHandling, src.engineering.errorToast, src.engineering.noscript].filter(Boolean).length;
    addCheck(checks, 'Error handling, visible failure UI and noscript', (errFlags / 3) * 1, 1, { errorHandler: src.engineering.errorHandling, errorToast: src.engineering.errorToast, noscript: src.engineering.noscript });
    const docsFlags = [deliverable.hasReadme, (deliverable.sourceFiles || 0) >= 2, deliverable.hasPackageJson || deliverable.hasBuildScript].filter(Boolean).length;
    addCheck(checks, 'README and readable source/build files delivered', (docsFlags / 3) * 1, 1, {
      readme: !!deliverable.hasReadme, sourceFiles: deliverable.sourceFiles || 0, packageJson: !!deliverable.hasPackageJson, buildScript: !!deliverable.hasBuildScript,
    });
    dimensions.engineering = { label: 'Engineering & robustness', max: 10, score: round1(checks.reduce((a, c) => a + c.earned, 0)), checks };
  }

  // 8. Fun, polish & originality (10)
  {
    const checks = [];
    if (audit) {
      const completeFactor = audit.shaders_materials_complete && audit.all_visible_objects_complete && audit.car_body_complete ? 1 : 0.2;
      const judgedScene = ((audit.graphics_quality * 0.45 + audit.scene_quality * 0.35 + audit.vehicle_detail * 0.20) / 10) * 3 * completeFactor;
      addCheck(checks, 'Scene, car and materials look finished (rendered capture)', judgedScene, 3, {
        visualJudgeGraphics: audit.graphics_quality, visualJudgeScene: audit.scene_quality, visualJudgeVehicle: audit.vehicle_detail, visualJudgeShadersComplete: audit.shaders_materials_complete, visualJudgeObjectsComplete: audit.all_visible_objects_complete, visualJudgeBodyComplete: audit.car_body_complete,
      });
    } else {
      addCheck(checks, 'Scene looks rich and finished (rendered capture)', visualScore * 3, 3, { quality: round1(visualScore) });
    }
    const motionFlags = [rafDelta > 12 || drawDelta > 15, imgDiffRaceDrive > 0.003, !!rt.raceChanged].filter(Boolean).length;
    addCheck(checks, 'Motion, responsive driving and visible race changes', (motionFlags / 3) * 2, 2, { rafDelta, drawDelta, imageDiffDrive: imgDiffDrive, raceChanged: !!rt.raceChanged });
    const audioTypes = ['oscillators', 'bufferSources', 'filters', 'waveshapers', 'gains', 'delays', 'convolvers', 'compressors', 'panners', 'analysers'].filter((k) => (Number(audio[k]) || 0) > 0).length;
    const audioRich =
      ((Number(audio.started) || 0) > 0 ? 0.5 : 0) +
      ((Number(audio.oscillators) > 0 && Number(audio.bufferSources) > 0) ? 0.5 : 0) +
      ((Number(audio.filters) > 0 || Number(audio.waveshapers) > 0) ? 0.5 : 0) +
      (audioTypes >= 3 ? 0.5 : 0);
    addCheck(checks, 'Layered engine, tyre, impact and ambience synthesis', audioRich, 2, { nodeTypes: audioTypes, started: Number(audio.started) || 0 });
    addCheck(checks, 'Finishing touches (particles, shake, FOV, easing, sky, shadows, results)', ratio(src.polish.count, 7) * 2, 2, { present: src.polish.present });
    const visibleText = String(rt.visibleText || '');
    const obviousTrademark = /\b(porsche|ferrari|lamborghini|chevrolet|corvette|ford mustang|bmw|mercedes|audi|toyota|honda|nissan|mazda|jaguar|aston martin|dodge viper|lotus|alpine|bugatti|maserati|peugeot|renault|volkswagen)\b/i.test(visibleText);
    addCheck(checks, 'Original identity / no visible real manufacturer branding', obviousTrademark ? 0 : 1, 1, { visibleTrademark: obviousTrademark });
    dimensions.fun = { label: 'Fun, polish & originality', max: 10, score: round1(checks.reduce((a, c) => a + c.earned, 0)), checks };
  }

  const caps = [];
  const penalties = [];
  let total = RUBRIC.reduce((sum, d) => sum + dimensions[d.key].score, 0);

  if (!loaded) {
    caps.push({ cap: 40, reason: 'Result did not load from a standalone file:// index.html' });
  } else {
    if (errors.network.length > 0) caps.push({ cap: 35, reason: 'Result made runtime network requests (must be 100% offline)' });
    else if (errors.extra.length > 0 || src.hasExternalTags) caps.push({ cap: 60, reason: 'Result depends on non-inline files and is not a single standalone HTML file' });
    if (!rt.startFound) caps.push({ cap: 70, reason: 'No start/race control was detected by the automated interaction probe' });
    if (!raceStarted) caps.push({ cap: 50, reason: 'Race never cleared the start/countdown into live driving during the automated probe' });
    if (startupErrors.length) caps.push({ cap: 50, reason: `Runtime errors occurred after starting the race during the automated probe (${startupErrors.slice(0, 2).join(' | ')})` });
  }

  if (audit) {
    if (audit.gameplay_recognizable_3d_racer === false) {
      caps.push({ cap: 40, reason: 'Visual judge: gameplay frame is not a recognizable 3D racing game' });
    }
    if (audit.gameplay_functional === false) {
      caps.push({ cap: 50, reason: 'Visual judge: race gameplay presentation is broken, frozen or non-functional' });
    }
    if (audit.camera_and_scene_sensible === false) {
      caps.push({ cap: 55, reason: 'Visual judge: camera/scene view is clipped, inverted, under terrain or incoherent' });
    }
    if (audit.throttle_motion_detected === false) {
      caps.push({ cap: 55, reason: 'Visual judge: car shows no forward motion or throttle response in the throttle frames' });
    }
    if (audit.vehicle_geometry_correct === false) {
      caps.push({ cap: 60, reason: 'Visual judge: vehicle geometry, proportions or wheel placement is visibly broken' });
    }
    if (audit.car_body_complete === false) {
      caps.push({ cap: 55, reason: 'Visual judge: car body is incomplete (missing roof, glass, panels, wheels or detached parts)' });
    }
    if (audit.shaders_materials_complete === false) {
      caps.push({ cap: 60, reason: 'Visual judge: visible surfaces use incomplete or placeholder shaders/materials' });
    }
    if (audit.all_visible_objects_complete === false) {
      caps.push({ cap: 55, reason: 'Visual judge: visible objects/scenery are incomplete, floating, torn or half-built' });
    }
    if (audit.wheel_rotation_axis_correct === false || audit.wheels_roll_direction_correct === false) {
      caps.push({ cap: 50, reason: 'Visual judge: wheels spin around the wrong axis, roll backward or stay frozen while moving' });
    }
    if (audit.wheels_steer_plausible === false) {
      caps.push({ cap: 55, reason: 'Visual judge: wheels point or steer implausibly, are detached or not round' });
    }
    if (audit.steering_response_correct === false) {
      caps.push({ cap: 55, reason: 'Visual judge: steering input produces a wrong or broken response' });
    }
    if (audit.menu_race_consistent === false) {
      caps.push({ cap: 70, reason: 'Visual judge: menu and race captures do not look like the same game/quality' });
      penalties.push({ points: 4, reason: 'Visual judge: menu and race visual inconsistency' });
    }
    if (audit.car_on_road_at_throttle === false) {
      penalties.push({ points: 4, reason: 'Visual judge: car is off the road in the straight-throttle frame' });
    }
    if (Number(audit.graphics_quality) <= 3) caps.push({ cap: 60, reason: `Visual judge: graphics quality is ${audit.graphics_quality}/10` });
    if (Number(audit.vehicle_detail) <= 3) caps.push({ cap: 58, reason: `Visual judge: vehicle detail is ${audit.vehicle_detail}/10` });
    if (Number(audit.scene_quality) <= 3) caps.push({ cap: 65, reason: `Visual judge: scene quality is ${audit.scene_quality}/10` });
    if (Number(audit.ui_quality) <= 3) caps.push({ cap: 75, reason: `Visual judge: UI quality is ${audit.ui_quality}/10` });
  } else {
    caps.push({ cap: 55, reason: 'Visual audit unavailable; source/runtime fallback only (strict frame-audit caps could not be applied)' });
  }

  const errorPenalty = Math.min(15, errors.page.length * 4 + errors.console.length * 2);
  if (errorPenalty > 0) penalties.push({ points: errorPenalty, reason: `${errors.page.length} page error(s) and ${errors.console.length} console error(s) during the probe` });

  const totalPenalty = penalties.reduce((sum, p) => sum + (p.points || 0), 0);

  const hasTouch = (mobile.touchControls || 0) > 0 || src.engineering.touchEvents || src.engineering.touchControls;
  if (loaded && !hasTouch) caps.push({ cap: 80, reason: 'No mobile/touch controls detected' });

  for (const cap of caps) total = Math.min(total, cap.cap);
  total = total - totalPenalty;
  const score = Math.max(0, Math.min(100, Math.round(total)));

  const notes = [];
  if (caps.length) notes.push(...caps.map((c) => c.reason));
  if (src.hasExternalTags) notes.push(`${src.externalResources.length} external resource reference(s) found in the HTML.`);
  if (errors.network.length) notes.push(`Network requests blocked: ${errors.network.slice(0, 3).join(', ')}`);
  if (errors.page.length) notes.push(`Page errors: ${errors.page.slice(0, 2).join(' | ')}`);
  if (errors.console.length) notes.push(`Console errors: ${errors.console.slice(0, 2).join(' | ')}`);
  if ((rt.carCards || src.carStaticEstimate) < 6) notes.push(`Only ${Math.max(rt.carCards || 0, src.carStaticEstimate || 0)} car(s) detected; prompt asks for at least six.`);
  if (audit?.issues?.length) notes.push(...audit.issues.slice(0, 4).map((issue) => `Visual judge: ${issue}`));
  if (!rt.playable) { /* no-op: reserved for future explicit signal */ }

  return {
    schema: 1,
    method: METHOD,
    evaluatedAt: new Date().toISOString(),
    score,
    band: bandFor(score),
    pointsBeforeCaps: round1(RUBRIC.reduce((sum, d) => sum + dimensions[d.key].score, 0)),
    caps,
    penalties,
    dimensions,
    notes,
    signals: {
      loaded,
      hasWebGL,
      startFound: !!rt.startFound,
      startMethod: rt.startMethod || 'none',
      raceChanged: !!rt.raceChanged,
      raceStarted,
      raceWaitMs: Number(rt.raceWaitMs) || 0,
      countdownVisibleAtDrive: !!rt.countdownVisibleAtDrive,
      startupErrors: startupErrors.length,
      inputChanged: !!rt.inputChanged,
      carCards: Number(rt.carCards) || 0,
      staticCarEstimate: src.carStaticEstimate,
      touchControls: Number(mobile.touchControls) || 0,
      externalResources: src.externalResources.length,
      networkRequests: errors.network.length,
      pageErrors: errors.page.length,
      consoleErrors: errors.console.length,
      loadMs,
      htmlSize,
      audio: {
        contexts: Number(audio.contexts) || 0,
        started: Number(audio.started) || 0,
        oscillators: Number(audio.oscillators) || 0,
        bufferSources: Number(audio.bufferSources) || 0,
      },
      visualQuality: round1(visualScore),
      screenshotDiffStart: imgDiffStart,
      screenshotDiffDrive: imgDiffDrive,
      screenshotDiffRaceDrive: imgDiffRaceDrive,
      visualJudgeOk: !!audit,
      visualJudge: audit ? {
        graphics: audit.graphics_quality, vehicle: audit.vehicle_detail, scene: audit.scene_quality, ui: audit.ui_quality,
        flags: {
          racer: audit.gameplay_recognizable_3d_racer, functional: audit.gameplay_functional, cameraSensible: audit.camera_and_scene_sensible,
          consistent: audit.menu_race_consistent, onRoad: audit.car_on_road_at_throttle, throttleMotion: audit.throttle_motion_detected,
          vehicle: audit.vehicle_geometry_correct, bodyComplete: audit.car_body_complete, shadersComplete: audit.shaders_materials_complete,
          objectsComplete: audit.all_visible_objects_complete, wheelAxis: audit.wheel_rotation_axis_correct,
          wheelsRoll: audit.wheels_roll_direction_correct, wheelsSteer: audit.wheels_steer_plausible, steering: audit.steering_response_correct,
        },
      } : null,
    },
    visualAudit: visualJudge ? {
      ok: !!visualJudge.ok,
      model: visualJudge.model || null,
      harness: visualJudge.harness || 'opencode',
      promptVersion: visualJudge.promptVersion || null,
      ...(visualJudge.reused ? { reused: true } : {}),
      latencyMs: visualJudge.latencyMs || null,
      frames: visualJudge.frames || [],
      ...(visualJudge.rateLimited ? { rateLimited: true } : {}),
      ...(audit ? { verdict: audit } : { error: visualJudge.error || 'visual judge unavailable' }),
    } : { ok: false, error: 'visual judge disabled' },
    extra: extraSignals,
  };
}
