// Dungeon Mates — repeatable performance benchmark (not part of CI).
//
// Drives a production build in headless Chromium through fixed scenes and
// prints / saves frame-time, main-thread, memory, network and server-tick
// numbers. Run it before and after a change on the same machine, alternately,
// and compare medians — a shared machine is noisy.
//
//   npm run build:bench                       # next build with NEXT_PUBLIC_WS_URL=http://localhost:3411
//   npm run bench                             # all scenes × devices × throttles
//   npm run bench -- --scenes fight,horde --devices phone --throttle 6 --repeat 3
//   npm run bench -- --load                   # first-load metrics (landing, /game)
//
// Options (all optional):
//   --root DIR          project to run (default: this repo); must hold a .next build
//   --client-port N     next start port (default 3412)   --server-port N  game server (default 3411)
//   --no-client         a client is already serving on --client-port
//   --scenes a,b        quiet,fight,boss,horde,f1,f5,f10  --devices desktop,phone,phoneLand,android
//   --bots N            override the scene's bot allies (0 = one hero alone, 3 = a team of four)
//   --throttle 1,4,6    CPU slowdown via CDP Emulation.setCPUThrottlingRate
//   --quality auto|high|medium|low   lock the renderer tier (default auto)
//   --seconds N         measured window (default 8)      --warmup N  seconds before it (default 6)
//   --repeat N          fresh room per repeat; medians reported (default 1)
//   --latency MS        emulate network RTT on the page (Network.emulateNetworkConditions)
//   --out FILE          JSON results (default scratch file printed at the end)
//   --load              first-load run instead of scenes
//   --shots DIR         screenshot of each scene at the end of its window
//   --profile DIR       CPU profile of each measured window (.cpuprofile) + top self-time
//   --flip-floor        toggle the low tier's 1× floor every 2 s in the window; prints the worst frame after each flip (use with --quality low)
//                       functions printed; with a `DM_SOURCEMAPS=1 npm run build:bench`
//                       build the names are mapped back to source files
//
// The page is opened with `?perf=1`, which makes GameRenderer publish per-section
// timings on `window.__dmPerf`; the server runs with DM_PERF=1 and logs tick
// cost and state size every 5 s. Scenes use the server's development aids
// (DM_SPAWN, DM_GOD, DM_MODE, DM_HORDE_WAVE, DM_START_FLOOR) — the server is
// started from source with tsx, so they are honoured.

import { spawn } from 'node:child_process';
import { writeFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const PW_PATHS = [
  process.env.PLAYWRIGHT_PATH,
  '/opt/node22/lib/node_modules/playwright/index.mjs',
  'playwright',
].filter(Boolean);
let chromium;
for (const p of PW_PATHS) {
  try { ({ chromium } = await import(p)); break; } catch { /* next */ }
}
if (!chromium) { console.error('playwright not found (set PLAYWRIGHT_PATH)'); process.exit(1); }

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  if (i < 0) return def;
  const v = args[i + 1];
  return v === undefined || v.startsWith('--') ? true : v;
};
const ROOT = resolve(opt('root', resolve(here, '..')));
const CLIENT_PORT = Number(opt('client-port', 3412));
const SERVER_PORT = Number(opt('server-port', 3411));
const SCENES = String(opt('scenes', 'quiet,fight,boss,horde')).split(',');
const DEVICES = String(opt('devices', 'desktop,phone,phoneLand')).split(',');
const THROTTLES = String(opt('throttle', '1,4,6')).split(',').map(Number);
const QUALITY = String(opt('quality', 'auto'));
const SECONDS = Number(opt('seconds', 8));
const WARMUP = Number(opt('warmup', 6));
const REPEAT = Number(opt('repeat', 1));
const LATENCY = Number(opt('latency', 0));
const SHOTS = opt('shots', '');
const PROFILE = opt('profile', '');
const FLIP_FLOOR = opt('flip-floor', false) === true;
const OUT = String(opt('out', resolve(tmpdir(), `dm-bench-${Date.now()}.json`)));
const LOAD = opt('load', false) === true;
const NO_CLIENT = opt('no-client', false) === true;
const BOTS = opt('bots', '');

const SCENE_DEFS = {
  // Start room, nothing in it, nobody else: the floor of the cost.
  quiet: { bots: 0, env: {} },
  // A packed start room on floor 4 with three bot allies who cannot die.
  fight: {
    bots: 3,
    env: {
      DM_GOD: '1', DM_LEVEL: '20', DM_START_FLOOR: '4',
      DM_SPAWN: 'minotaur,dark_knight,shield_bearer,mimic,goblin,goblin,skeleton,skeleton,bone_mage,fire_imp,bat,bat,spider,slime,ghoul,cultist',
    },
  },
  // Flame Knight at half health (phase 2) on floor 8, adds, lava light.
  boss: { bots: 3, env: { DM_GOD: '1', DM_LEVEL: '20', DM_START_FLOOR: '8', DM_SPAWN: 'boss_flame_knight@0.5,fire_imp,fire_imp,lava_slime' } },
  // Kuşatma, wave 17 of 20: the densest the game gets.
  horde: { bots: 3, env: { DM_GOD: '1', DM_LEVEL: '20', DM_MODE: 'horde', DM_HORDE_WAVE: '17' } },
  // Floor arcs (act 1, act 2, the last boss): a packed start room on floors 1 and 5, Karanmir at half health on 10.
  f1: { bots: 3, env: { DM_GOD: '1', DM_LEVEL: '8', DM_START_FLOOR: '1', DM_SPAWN: 'goblin,goblin,goblin,skeleton,skeleton,slime,slime,bat,bat,spider,spider,fire_imp' } },
  f5: { bots: 3, env: { DM_GOD: '1', DM_LEVEL: '14', DM_START_FLOOR: '5', DM_SPAWN: 'dark_knight,shield_bearer,bone_mage,ghoul,ghoul,cultist,cultist,spider,spider,bat,bat,skeleton,skeleton,fire_imp' } },
  f10: { bots: 3, env: { DM_GOD: '1', DM_LEVEL: '20', DM_START_FLOOR: '10', DM_SPAWN: 'boss_demon@0.5,dark_knight,fire_imp,fire_imp' } },
};

const DEVICE_DEFS = {
  desktop: { viewport: { width: 1440, height: 810 }, deviceScaleFactor: 1, isMobile: false, hasTouch: false },
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
  phoneLand: { viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
  // A low-end Android (360×740, dpr 2): with --throttle 6 the slowest phone the game aims at.
  android: { viewport: { width: 360, height: 740 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const procs = [];
function run(cmd, argv, env, cwd, tag) {
  // Own process group: tsx and next start fork children, and the whole group is stopped together.
  const p = spawn(cmd, argv, { cwd, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  p.lines = [];
  const onData = (d) => {
    for (const line of String(d).split('\n')) {
      if (!line.trim()) continue;
      p.lines.push(line);
      if (process.env.BENCH_VERBOSE) console.log(`[${tag}] ${line}`);
    }
  };
  p.stdout.on('data', onData);
  p.stderr.on('data', onData);
  procs.push(p);
  return p;
}
const killGroup = (p, sig) => { try { process.kill(-p.pid, sig); } catch { /* gone */ } };
async function stop(p) {
  if (!p || p.exitCode !== null) return;
  killGroup(p, 'SIGTERM');
  for (let i = 0; i < 30 && p.exitCode === null; i++) await sleep(100);
  killGroup(p, 'SIGKILL');
}
process.on('exit', () => { for (const p of procs) killGroup(p, 'SIGKILL'); });
process.on('SIGINT', () => process.exit(130));

async function waitHttp(url, ms = 60000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    try { const r = await fetch(url); if (r.ok) return; } catch { /* retry */ }
    await sleep(300);
  }
  throw new Error(`timeout waiting for ${url}`);
}

async function startServer(env) {
  const p = run(resolve(ROOT, 'node_modules/.bin/tsx'), ['server/index.ts'], {
    PORT: String(SERVER_PORT), DM_PERF: '1', NODE_ENV: 'development', ...env,
  }, ROOT, 'server');
  await waitHttp(`http://localhost:${SERVER_PORT}/health`);
  return p;
}

function quantiles(arr) {
  if (arr.length === 0) return { p50: 0, p95: 0, p99: 0, max: 0, mean: 0 };
  const s = Float64Array.from(arr).sort();
  const q = (f) => s[Math.min(s.length - 1, Math.floor(s.length * f))];
  let sum = 0;
  for (const v of s) sum += v;
  return { p50: q(0.5), p95: q(0.95), p99: q(0.99), max: s[s.length - 1], mean: sum / s.length };
}
const median = (xs) => {
  const s = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : NaN;
};
const r1 = (x) => Math.round(x * 10) / 10;
const r2 = (x) => Math.round(x * 100) / 100;

// Runs inside the page from the first script: frame gaps, heap, long tasks.
function pageProbe() {
  const probe = {
    on: false, gaps: [], heapUp: 0, gcs: 0, gcBytes: 0, lastHeap: 0, last: 0, longTasks: [],
    reset() { this.gaps = []; this.heapUp = 0; this.gcs = 0; this.gcBytes = 0; this.lastHeap = 0; this.last = 0; this.longTasks = []; },
  };
  window.__probe = probe;
  try {
    new PerformanceObserver((list) => {
      if (!probe.on) return;
      for (const e of list.getEntries()) probe.longTasks.push(e.duration);
    }).observe({ type: 'longtask', buffered: false });
  } catch { /* not supported */ }
  const tick = (t) => {
    if (probe.on) {
      if (probe.last) probe.gaps.push(t - probe.last);
      probe.last = t;
      const m = performance.memory;
      if (m) {
        const h = m.usedJSHeapSize;
        if (probe.lastHeap) {
          const d = h - probe.lastHeap;
          if (d > 0) probe.heapUp += d;
          else if (d < -65536) { probe.gcs++; probe.gcBytes -= d; }
        }
        probe.lastHeap = h;
      }
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  try {
    localStorage.setItem('dungeon-mates-tutorial-seen', '1');
    // The prologue pauses a solo run: a scene measured behind it is not a fight.
    localStorage.setItem('dungeon-mates-prologue-seen', '1');
    localStorage.setItem('dungeon-mates-act-films-v1', '[2,3,99]');
  } catch { /* private mode */ }
}

async function enterGame(page) {
  // Class select → warrior → ready, then skip the prologue.
  const deadline = Date.now() + 45000;
  let clicked = false;
  while (Date.now() < deadline) {
    const started = await page.evaluate(() => !!window.__dmPerf && window.__dmPerf.frames > 5).catch(() => false);
    if (started && clicked) return;
    if (!clicked) {
      const cls = page.locator('[aria-label="Sınıflar"] button').first();
      if (await cls.count().catch(() => 0)) {
        await cls.click({ timeout: 3000 }).catch(() => {});
        const ready = page.locator('.gu-cs-ready button').first();
        await ready.click({ timeout: 3000 }).catch(() => {});
        clicked = true;
      }
    } else {
      await page.keyboard.press('Enter').catch(() => {});
    }
    await sleep(500);
  }
  throw new Error('could not enter the game');
}

/** Closes the level-up card strip ("Sonra") if it is open. */
async function deferCardStrip(page) {
  const later = page.locator('[aria-label="Sonra Seç"]').first();
  if (await later.isVisible().catch(() => false)) await later.click({ timeout: 2000 }).catch(() => {});
}

async function measureScene(browser, sceneName, deviceName, throttle, server) {
  const scene = SCENE_DEFS[sceneName];
  const ctx = await browser.newContext({ ...DEVICE_DEFS[deviceName] });
  await ctx.addInitScript(pageProbe);
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Performance.enable');
  await cdp.send('Network.enable');
  if (LATENCY > 0) {
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false, latency: LATENCY, downloadThroughput: -1, uploadThroughput: -1,
    });
  }
  let wsBytes = 0, wsFrames = 0, stateBytes = 0, stateFrames = 0, counting = false;
  cdp.on('Network.webSocketFrameReceived', (e) => {
    if (!counting) return;
    const len = e.response.payloadData.length;
    wsBytes += len; wsFrames++;
    if (e.response.payloadData.startsWith('42["game:state"') || e.response.payloadData.startsWith('42["game:frame"')) { stateBytes += len; stateFrames++; }
  });

  const url = `http://localhost:${CLIENT_PORT}/game?mode=solo&bots=${BOTS !== '' ? Number(BOTS) : scene.bots}&name=Bench&perf=1${QUALITY !== 'auto' ? `&quality=${QUALITY}` : ''}`;
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await enterGame(page);
  if (QUALITY !== 'auto') await page.evaluate((q) => window.__dmRenderer?.lockQuality(q), QUALITY);
  // DM_LEVEL=20 queues level-up offers: the card strip opens and, with one
  // human in the room, stops the world (solo pause; every scene used to be
  // measured frozen). "Sonra" defers the offer for the rest of the scene.
  for (let t = 0; t < WARMUP; t++) {
    await deferCardStrip(page);
    await sleep(1000);
  }
  await deferCardStrip(page);
  // Again after the warm-up: the game page builds its renderer anew once the
  // run starts, and a build without the `quality=` URL pin loses the first lock.
  if (QUALITY !== 'auto') await page.evaluate((q) => window.__dmRenderer?.lockQuality(q), QUALITY);
  if (throttle > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
  await sleep(1500);

  // Measured window.
  const m0 = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
  await page.evaluate(() => {
    const p = window.__dmPerf; p.sections.fill(0); p.frames = 0; p.renderMs.length = 0;
    window.__probe.reset(); window.__probe.on = true;
    window.__bakes0 = window.__dmHeroBakes ? window.__dmHeroBakes.bakes : 0;
  });
  const serverLines0 = server.lines.length;
  if (PROFILE) {
    await cdp.send('Profiler.enable');
    await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
    await cdp.send('Profiler.start');
    await cdp.send('HeapProfiler.enable');
    await cdp.send('HeapProfiler.startSampling', { samplingInterval: 4096, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
  }
  counting = true;
  const t0 = Date.now();
  // [rescale-spread] The low tier's 1× step re-sizes the frame: the frames right after it are the ones that hitch.
  const flips = [];
  if (FLIP_FLOOR) {
    for (let t = 0; t + 2 <= SECONDS; t += 2) {
      flips.push(await page.evaluate(() => {
        const g = window.__dmRenderer.governor; g.lowFloor = !g.lowFloor;
        return window.__dmPerf.renderMs.length;
      }));
      await sleep(2000);
    }
  } else await sleep(SECONDS * 1000);
  counting = false;
  const wall = (Date.now() - t0) / 1000;
  if (PROFILE) {
    const { profile } = await cdp.send('Profiler.stop');
    const file = `${PROFILE}/${sceneName}-${deviceName}-${throttle}x.cpuprofile`;
    writeFileSync(file, JSON.stringify(profile));
    await printProfile(profile, wall, `${sceneName} ${deviceName} ${throttle}x`);
    const { profile: heap } = await cdp.send('HeapProfiler.stopSampling');
    await printHeap(heap, wall);
  }
  const res = await page.evaluate(() => {
    const p = window.__dmPerf, pr = window.__probe;
    pr.on = false;
    const r = window.__dmRenderer;
    return {
      sections: Object.fromEntries(p.names.map((n, i) => [n, p.sections[i]])),
      frames: p.frames, renderMs: p.renderMs.slice(), gaps: pr.gaps.slice(),
      heapUp: pr.heapUp, gcs: pr.gcs, gcBytes: pr.gcBytes, longTasks: pr.longTasks.slice(),
      heap: performance.memory ? performance.memory.usedJSHeapSize : 0,
      heroBakes: window.__dmHeroBakes ? window.__dmHeroBakes.bakes - window.__bakes0 : -1,
      heroCache: window.__dmHeroBakes ? `${window.__dmHeroBakes.smallN()}/${Math.round(window.__dmHeroBakes.small() / 1e5) / 10}Mpx di${window.__dmHeroBakes.lastDi}` : '',
      quality: r ? r.qualityLevel : '?',
      canvas: (() => { const c = document.querySelector('canvas'); return c ? `${c.width}x${c.height}` : ''; })(),
    };
  });
  const m1 = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
  if (throttle > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  // A window where the game was not on screen (run over, overlay) is not a
  // frame-rate sample: `onScreen` says so, and --shots shows what was there.
  const onScreen = await page.evaluate(() => !/Bağlantı Koptu|Yenildin|Zafer!|Tekrar Oyna/.test(document.body.innerText)).catch(() => false);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${sceneName}-${deviceName}-${throttle}x-${Date.now()}.png` }).catch(() => {});

  const perfLines = server.lines.slice(serverLines0).filter((l) => l.startsWith('[perf]'))
    .map((l) => { try { return JSON.parse(l.slice(7)); } catch { return null; } }).filter(Boolean);
  await ctx.close();

  const rq = quantiles(res.renderMs);
  const flipWorst = flips.map((i) => r1(Math.max(0, ...res.renderMs.slice(i, i + 12))));
  const gq = quantiles(res.gaps);
  const sec = {};
  for (const [k, v] of Object.entries(res.sections)) sec[k] = r2(v / Math.max(1, res.frames));
  const lt = res.longTasks;
  return {
    flipWorst,
    scene: sceneName, device: deviceName, throttle, quality: res.quality, canvas: res.canvas, onScreen,
    fps: r1(res.frames / wall),
    renderP50: r2(rq.p50), renderP95: r2(rq.p95), renderP99: r2(rq.p99),
    gapP50: r1(gq.p50), gapP95: r1(gq.p95), gapP99: r1(gq.p99), jank50: res.gaps.filter((g) => g > 50).length,
    long33: r1((100 * res.gaps.filter((g) => g > 33.4).length) / Math.max(1, res.gaps.length)),
    longTasks: lt.length, longTaskMs: Math.round(lt.reduce((a, b) => a + b, 0)),
    scriptMsPerSec: Math.round(((m1.ScriptDuration - m0.ScriptDuration) * 1000) / wall),
    taskMsPerSec: Math.round(((m1.TaskDuration - m0.TaskDuration) * 1000) / wall),
    heapMB: r1(res.heap / 1048576), allocMBps: r2(res.heapUp / 1048576 / wall), gcPerSec: r2(res.gcs / wall),
    wsKBps: r1(wsBytes / 1024 / wall), stateBytes: stateFrames ? Math.round(stateBytes / stateFrames) : 0,
    stateHz: r1(stateFrames / wall),
    heroBakes: res.heroBakes, heroCache: res.heroCache,
    server: perfLines.length ? perfLines[perfLines.length - 1] : null,
    sections: sec,
  };
}

// Self time per function (and per source file), mapped through source maps when the build has them.
const mapCache = new Map();
async function sourceMapFor(url) {
  if (mapCache.has(url)) return mapCache.get(url);
  let consumer = null;
  try {
    const r = await fetch(`${url}.map`);
    if (r.ok) {
      const { SourceMapConsumer } = await import('source-map-js');
      consumer = new SourceMapConsumer(await r.json());
    }
  } catch { /* no map */ }
  mapCache.set(url, consumer);
  return consumer;
}
async function printProfile(profile, wall, tag) {
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  const self = new Map();
  const dts = profile.timeDeltas;
  for (let i = 0; i < profile.samples.length; i++) {
    const id = profile.samples[i];
    self.set(id, (self.get(id) || 0) + (dts[i + 1] ?? 0));
  }
  const fn = new Map();
  const file = new Map();
  for (const [id, us] of self) {
    const cf = byId.get(id).callFrame;
    let name = cf.functionName || '(anon)';
    let src = cf.url ? cf.url.replace(/^.*\/_next\//, '') : name;
    if (cf.url && cf.url.includes('/_next/') && cf.lineNumber >= 0) {
      const map = await sourceMapFor(cf.url);
      if (map) {
        const o = map.originalPositionFor({ line: cf.lineNumber + 1, column: cf.columnNumber });
        if (o.source) {
          src = o.source.replace(/^.*?(src|shared|node_modules)\//, '$1/');
          name = `${o.name || name} ${src.split('/').pop()}:${o.line}`;
        }
      }
    }
    const key = `${name}  [${src}]`;
    fn.set(key, (fn.get(key) || 0) + us);
    const fk = src.startsWith('node_modules/') ? src.split('/').slice(0, 3).join('/') : src;
    file.set(fk, (file.get(fk) || 0) + us);
  }
  const top = (m, n) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n);
  console.log(`\n— profile ${tag} (ms per second of wall time)`);
  for (const [k, us] of top(file, 18)) console.log(`  ${(us / 1000 / wall).toFixed(1).padStart(6)}  ${k}`);
  console.log('  — functions');
  for (const [k, us] of top(fn, 30)) console.log(`  ${(us / 1000 / wall).toFixed(1).padStart(6)}  ${k}`);
}

// Allocation sampling: bytes per second by allocating function (self), source-mapped.
async function printHeap(heap, wall) {
  const agg = new Map();
  const walk = async (n, chain) => {
    const cf = n.callFrame;
    let name = cf.functionName || '(anon)';
    if (cf.url && cf.url.includes('/_next/') && cf.lineNumber >= 0) {
      const map = await sourceMapFor(cf.url);
      if (map) {
        const o = map.originalPositionFor({ line: cf.lineNumber + 1, column: cf.columnNumber });
        if (o.source) name = `${o.name || name} ${o.source.split('/').pop()}:${o.line}`;
      }
    }
    const key = chain ? `${name} < ${chain}` : name;
    if (n.selfSize) agg.set(key, (agg.get(key) || 0) + n.selfSize);
    for (const c of n.children) await walk(c, name);
  };
  await walk(heap.head, '');
  console.log('  — allocations (KB/s, function < caller)');
  for (const [k, b] of [...agg].sort((a, b) => b[1] - a[1]).slice(0, 30)) console.log(`  ${(b / 1024 / wall).toFixed(0).padStart(6)}  ${k}`);
}

async function loadRun(browser) {
  const out = [];
  for (const deviceName of DEVICES) {
    for (const path of ['/', '/game?mode=solo']) {
      const rows = [];
      for (let rep = 0; rep < REPEAT; rep++) {
        const ctx = await browser.newContext({ ...DEVICE_DEFS[deviceName] });
        const page = await ctx.newPage();
        const cdp = await ctx.newCDPSession(page);
        await cdp.send('Network.enable');
        await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
        // "Fast 4G"-ish link + 4× slower CPU: a mid phone on mobile data.
        await cdp.send('Network.emulateNetworkConditions', {
          offline: false, latency: 150, downloadThroughput: (9 * 1024 * 1024) / 8, uploadThroughput: (1.5 * 1024 * 1024) / 8,
        });
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
        await page.addInitScript(() => {
          window.__lcp = 0; window.__lt = [];
          new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lcp = e.startTime; })
            .observe({ type: 'largest-contentful-paint', buffered: true });
          new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push([e.startTime, e.duration]); })
            .observe({ type: 'longtask', buffered: true });
        });
        await page.goto(`http://localhost:${CLIENT_PORT}${path}`, { waitUntil: 'load', timeout: 120000 });
        await sleep(5000);
        const r = await page.evaluate(() => {
          const nav = performance.getEntriesByType('navigation')[0];
          const fcp = performance.getEntriesByName('first-contentful-paint')[0];
          let js = 0, css = 0, img = 0, font = 0;
          for (const e of performance.getEntriesByType('resource')) {
            const b = e.transferSize || e.encodedBodySize || 0;
            if (/\.js(\?|$)/.test(e.name)) js += b;
            else if (/\.css(\?|$)/.test(e.name)) css += b;
            else if (/\.(webp|png|avif|jpe?g|svg)(\?|$)/.test(e.name)) img += b;
            else if (/\.(woff2?|ttf)(\?|$)/.test(e.name)) font += b;
          }
          // TTI approximation: end of the last long task after FCP (quiet window 5 s).
          let tti = fcp ? fcp.startTime : 0;
          for (const [s, d] of window.__lt) if (s + d > tti) tti = s + d;
          return {
            fcp: fcp ? fcp.startTime : 0, lcp: window.__lcp, dcl: nav.domContentLoadedEventEnd, load: nav.loadEventEnd,
            tti, longTasks: window.__lt.length, jsKB: js / 1024, cssKB: css / 1024, imgKB: img / 1024, fontKB: font / 1024,
          };
        });
        rows.push(r);
        await ctx.close();
      }
      const row = { device: deviceName, path };
      for (const k of Object.keys(rows[0])) row[k] = Math.round(median(rows.map((x) => x[k])));
      out.push(row);
      console.log(JSON.stringify(row));
    }
  }
  return out;
}

async function main() {
  if (!NO_CLIENT && !existsSync(resolve(ROOT, '.next/BUILD_ID'))) {
    console.error(`no production build in ${ROOT}/.next — run: NEXT_PUBLIC_WS_URL=http://localhost:${SERVER_PORT} npx next build`);
    process.exit(1);
  }
  let client = null;
  if (!NO_CLIENT) {
    client = run(resolve(ROOT, 'node_modules/.bin/next'), ['start', '-p', String(CLIENT_PORT)], { NEXT_TELEMETRY_DISABLED: '1' }, ROOT, 'client');
    await waitHttp(`http://localhost:${CLIENT_PORT}/kunye`);
  }
  const browser = await chromium.launch({
    args: ['--enable-precise-memory-info', '--disable-renderer-backgrounding', '--disable-background-timer-throttling'],
  });
  const results = [];
  try {
    if (LOAD) {
      const server = await startServer({});
      results.push(...await loadRun(browser));
      await stop(server);
    } else {
      for (const sceneName of SCENES) {
        for (const deviceName of DEVICES) {
          for (const throttle of THROTTLES) {
            const reps = [];
            for (let rep = 0; rep < REPEAT; rep++) {
              // A fresh server per run: same scene, no leftovers from the last one.
              const server = await startServer(SCENE_DEFS[sceneName].env);
              try {
                reps.push(await measureScene(browser, sceneName, deviceName, throttle, server));
              } catch (e) {
                console.error(`${sceneName}/${deviceName}/${throttle}x failed: ${e.message}`);
              }
              await stop(server);
            }
            if (reps.length === 0) continue;
            // Medians over repeats, field by field.
            const row = { ...reps[0], repeats: reps.length };
            for (const k of Object.keys(row)) {
              if (typeof row[k] === 'number' && k !== 'throttle' && k !== 'repeats') row[k] = median(reps.map((x) => x[k]));
            }
            if (reps.some((x) => x.server)) {
              const ss = reps.map((x) => x.server).filter(Boolean);
              row.server = { ...ss[0] };
              for (const k of Object.keys(row.server)) if (typeof row.server[k] === 'number') row.server[k] = median(ss.map((x) => x[k]));
            }
            for (const k of Object.keys(row.sections)) row.sections[k] = median(reps.map((x) => x.sections[k]));
            results.push(row);
            const s = row.server;
            console.log(
              `${sceneName.padEnd(6)} ${deviceName.padEnd(9)} ${String(throttle).padStart(2)}x  q=${row.quality.padEnd(6)} fps=${String(row.fps).padStart(5)}`
              + `  render p50/p95/p99=${row.renderP50}/${row.renderP95}/${row.renderP99}ms  gap p50/p95/p99=${row.gapP50}/${row.gapP95}/${row.gapP99} >33ms=${row.long33}%`
              + `  script=${row.scriptMsPerSec}ms/s  alloc=${row.allocMBps}MB/s gc=${row.gcPerSec}/s heap=${row.heapMB}MB`
              + `  lt=${row.longTasks}  ws=${row.wsKBps}KB/s state=${row.stateBytes}B`
              + (row.heroBakes >= 0 ? `  bakes=${row.heroBakes} ${row.heroCache}` : '')
              + (s ? `  tick p50/p95=${s.tickP50}/${s.tickP95}ms mon=${s.monsters}` : '')
              + (row.flipWorst && row.flipWorst.length ? `  flip worst=${row.flipWorst.join('/')}ms` : '')
              + (row.onScreen === false ? '  [run over or overlay: not a frame-rate sample]' : ''),
            );
          }
        }
      }
    }
  } finally {
    await browser.close();
    await stop(client);
  }
  writeFileSync(OUT, JSON.stringify({ root: ROOT, quality: QUALITY, seconds: SECONDS, results }, null, 2));
  console.log(`\nsaved ${OUT}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
