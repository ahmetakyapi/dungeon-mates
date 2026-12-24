// Ekran turu: her ekranı masaüstü ve telefonda açar, görüntüsünü alır ve DOM'u ölçer.
// Denetim değildir (görüntüye göz bakar); ölçtükleri kesin hatadır: konsol hatası, yatay
// taşma, kesilen metin, küçük yazı, küçük dokunma hedefi.
//
//   npm run dev:client                              # :3002 (ya da --client ile başka adres)
//   npm run tour -- --out <dizin>                   # bütün sahneler, masaüstü + iki telefon
//   npm run tour -- --scenes fight,boss --devices desktop --out <dizin>
//   npm run tour -- --list                          # sahne adları
//
// Oyun sunucusunu her sahne için kendisi açar (geliştirme değişkenleriyle, `rules/dev-env.md`);
// istemcinin :3001 adresi tarayıcıda o sahnenin portuna eşlenir, yani sahneler yan yana koşar.
//   --out DIR  --client URL  --scenes a,b  --devices desktop,phone,land,small  --jobs N (3)  --strict (bulgu varsa çıkış 1)
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

let chromium;
for (const p of [process.env.PLAYWRIGHT_PATH, '/opt/node22/lib/node_modules/playwright/index.mjs', 'playwright'].filter(Boolean)) {
  try { ({ chromium } = await import(p)); break; } catch { /* sıradaki */ }
}
if (!chromium) { console.error('playwright bulunamadı (PLAYWRIGHT_PATH ver)'); process.exit(1); }

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  if (i < 0) return def;
  const v = args[i + 1];
  return v === undefined || v.startsWith('--') ? true : v;
};
const CLIENT = String(opt('client', 'http://localhost:3002')).replace(/\/$/, '');
const OUT = resolve(String(opt('out', 'tour-shots')));
const JOBS = Number(opt('jobs', 3));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const DEVICES = {
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  land: { viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  small: { viewport: { width: 360, height: 640 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
};

/** Sınıf seçiminden oyuna girer; açık kart şeridini "Sonra Seç" ile erteler. */
async function enter(page) {
  await page.locator('[aria-label="Sınıflar"] button').first().click({ timeout: 30000 });
  await page.locator('.gu-cs-ready button').first().click({ timeout: 5000 });
  await page.waitForFunction(() => window.__dmPerf && window.__dmPerf.frames > 5, null, { timeout: 40000 });
  await sleep(2500);
  await later(page);
}
async function later(page) {
  const b = page.locator('[aria-label="Sonra Seç"]').first();
  if (await b.isVisible().catch(() => false)) await b.click({ timeout: 2000 }).catch(() => {});
}
/** `shot(ad)` görüntü + ölçüm; `t` sunucu değişkenleri, `run` sahnenin adımları. */
const game = (query, env, steps) => ({ query, env, run: async (page, shot) => { await enter(page); await steps(page, shot); } });
const hold = async (page, key, ms) => { await page.keyboard.down(key); await sleep(ms); await page.keyboard.up(key); };
const FIGHT = 'minotaur,dark_knight,shield_bearer,goblin,goblin,skeleton,bone_mage,fire_imp,bat,spider,slime,cultist';
const fightSteps = async (page, shot) => {
  await sleep(2500); await later(page); await shot('1');
  await page.keyboard.press('KeyE'); await hold(page, 'Space', 1200); await shot('2');
  await page.keyboard.press('KeyF'); await sleep(350); await shot('3');
};

/** Merdivene (ya da `goal(durum)` noktasına) yürür: haritada BFS, WASD ile. */
async function walk(page, goal, ms = 45000) {
  const end = Date.now() + ms;
  const held = new Set();
  const want = async (keys) => {
    for (const k of [...held]) if (!keys.includes(k)) { held.delete(k); await page.keyboard.up(k); }
    for (const k of keys) if (!held.has(k)) { held.add(k); await page.keyboard.down(k); }
  };
  while (Date.now() < end) {
    const dir = await page.evaluate((kind) => {
      const s = window.__dmFeed?.state;
      if (!s || !s.dungeon || (s.phase !== 'playing' && s.phase !== 'boss')) return null;
      const T = s.dungeon.tiles; // konum karo cinsinden, çarpışma gövdesinin merkezi
      const me = Object.values(s.players).find((p) => !p.isBot).position;
      const at = (v) => Math.floor(v);
      const sx = at(me.x), sy = at(me.y);
      let goalHit = (x, y) => T[y][x] === 'stairs';
      if (kind === 'monster') {
        const m = Object.values(s.monsters).filter((o) => o.alive !== false).map((o) => o.position);
        if (!m.length) return null;
        goalHit = (x, y) => m.some((o) => Math.abs(at(o.x) - x) < 2 && Math.abs(at(o.y) - y) < 2);
      }
      if (kind === 'memory') {
        const e = s.floor?.props.find((o) => o.kind === 'memory');
        if (!e || Math.hypot(e.x - me.x, e.y - me.y) < 2.2) return null;
        goalHit = (x, y) => at(e.x) === x && at(e.y) === y;
      }
      const ok = (x, y) => T[y]?.[x] && !/wall|void|lava|locked|sealed/.test(T[y][x]);
      const W = T[0].length, prev = new Map([[sy * W + sx, -1]]), q = [[sx, sy]];
      let found = null;
      for (let i = 0; i < q.length && !found; i++) {
        const [x, y] = q[i];
        if (goalHit(x, y)) { found = [x, y]; break; }
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const k = (y + dy) * W + x + dx;
          if (!prev.has(k) && ok(x + dx, y + dy)) { prev.set(k, y * W + x); q.push([x + dx, y + dy]); }
        }
      }
      if (!found) return null;
      // Menzil yeter (1,5 karo): tam üstüne basmaya çalışınca yük altında salınıyordu.
      if (kind === 'stairs' && Math.hypot(found[0] + 0.5 - me.x, found[1] + 0.5 - me.y) < 0.9) return null;
      let k = found[1] * W + found[0];
      while (prev.get(k) !== sy * W + sx && prev.get(k) !== -1) k = prev.get(k);
      return [(k % W) + 0.5 - me.x, Math.floor(k / W) + 0.5 - me.y];
    }, goal);
    if (!dir) break;
    const keys = [];
    if (Math.abs(dir[0]) > 0.12) keys.push(dir[0] > 0 ? 'KeyD' : 'KeyA');
    if (Math.abs(dir[1]) > 0.12) keys.push(dir[1] > 0 ? 'KeyS' : 'KeyW');
    await want(keys);
    if (goal === 'monster') await page.keyboard.press('Space');
    await sleep(60);
  }
  await want([]);
}

const page = (path, steps) => ({ path, run: steps ?? (async (p, shot) => { await sleep(1500); await shot('ust'); }) });
const SCENES = {
  landing: page('/', async (p, shot) => {
    await sleep(4500);
    const h = await p.evaluate(() => document.documentElement.scrollHeight);
    const vh = p.viewportSize().height;
    const stops = Math.min(26, Math.ceil(h / (vh * 1.4)));
    for (let i = 0; i <= stops; i++) {
      await p.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' }), Math.round((h - vh) * i / stops));
      await sleep(900); await shot(String(i).padStart(2, '0'), i === 0 || i === stops);
    }
  }),
  leaderboard: page('/leaderboard'), profile: page('/profile'), credits: page('/credits'), account: page('/account'),
  notfound: { ...page('/boyle-bir-sayfa-yok'), expect: /status of 404/ }, join: page('/game'),
  lobby: { query: 'room=new', env: {}, entry: 'new', run: async (p, shot) => { await sleep(6000); await shot('1'); } },
  classes: { query: 'mode=solo', env: {}, run: async (p, shot) => {
    const c = p.locator('[aria-label="Sınıflar"] button'); await c.first().waitFor({ timeout: 30000 });
    await sleep(1200); await shot('1'); await c.nth(1).click(); await sleep(900); await shot('2');
  } },
  start: game('mode=solo', { DM_START_FLOOR: '1' }, async (p, shot) => { await shot('1'); await sleep(4000); await shot('2'); await hold(p, 'KeyD', 1500); await shot('3'); }),
  fight: game('mode=solo&bots=3', { DM_GOD: '1', DM_LEVEL: '12', DM_START_FLOOR: '4', DM_SPAWN: FIGHT }, fightSteps),
  depths: game('mode=solo&bots=3', { DM_GOD: '1', DM_LEVEL: '12', DM_START_FLOOR: '6', DM_SPAWN: FIGHT }, fightSteps),
  fire: game('mode=solo&bots=3', { DM_GOD: '1', DM_LEVEL: '16', DM_START_FLOOR: '9', DM_SPAWN: FIGHT }, fightSteps),
  boss: game('mode=solo&bots=1', { DM_GOD: '1', DM_LEVEL: '10', DM_START_FLOOR: '3', DM_BOSS_ROOM: '1' }, async (p, shot) => {
    await hold(p, 'KeyW', 900); await shot('1'); await sleep(3500); await shot('2'); await sleep(5000); await shot('3'); await hold(p, 'Space', 1500); await shot('4');
  }),
  // Köz Anısı: figürler, balon (iki taraf ve kahraman), biten köz. Başka kat: TOUR_FLOOR=9.
  memory: game('mode=solo', { DM_MEMORY: '1', DM_START_FLOOR: process.env.TOUR_FLOOR ?? '5' }, async (p, shot) => {
    const line = () => p.evaluate(() => window.__dmFeed?.state?.floor?.props.find((o) => o.kind === 'memory'));
    await sleep(8500); await shot('koz'); await walk(p, 'memory', 6000);
    for (let seen = -1, i = 0; i < 160; i++) {
      const m = await line();
      if (!m || m.status === 'done') break;
      if (m.line !== undefined && m.line !== seen) { seen = m.line; await sleep(900); await shot(`satir${seen}`); }
      await sleep(200);
    }
    await sleep(1200); await shot('bitti');
  }),
  // Dördüncü paket: Taht Muhafızı ve Yıldız Ruhu (10. kat).
  guard: game('mode=solo&bots=1', { DM_GOD: '1', DM_LEVEL: '20', DM_START_FLOOR: '10', DM_SPAWN: 'throne_guard,throne_guard,star_wisp,star_wisp' }, fightSteps),
  king: game('mode=solo&bots=3', { DM_GOD: '1', DM_LEVEL: '20', DM_START_FLOOR: '10', DM_SPAWN: 'boss_demon@0.5' }, fightSteps),
  picks: { query: 'mode=solo', env: { DM_BUILD_OFFER: 'treasure', DM_LEVEL: '5' }, run: async (p, shot) => {
    await p.locator('[aria-label="Sınıflar"] button').first().click({ timeout: 30000 });
    await p.locator('.gu-cs-ready button').first().click({ timeout: 5000 });
    await sleep(9000); await shot('1');
  } },
  pause: game('mode=solo', { DM_LEVEL: '8', DM_RELICS: 'kor_tasi:3,ruh_feneri' }, async (p, shot) => {
    await p.keyboard.press('Escape'); await sleep(900); await shot('1');
    const tabs = p.locator('[role="tab"]'); const n = await tabs.count();
    for (let i = 1; i < n; i++) { await tabs.nth(i).click().catch(() => {}); await sleep(500); await shot(String(i + 1)); }
  }),
  puzzle: game('mode=solo', { DM_ROOM: 'braziers', DM_ROOM_START: '1' }, async (p, shot) => { await sleep(2500); await shot('1'); }),
  defeat: game('mode=solo', { DM_START_FLOOR: '7', DM_SPAWN: 'minotaur,minotaur,dark_knight,dark_knight,bone_mage,bone_mage,ghoul,ghoul' }, async (p, shot) => {
    for (let i = 0; i < 30 && !(await p.getByText(/Tekrar Oyna|Yeniden Dene|Ana Men/).count()); i++) await sleep(1000);
    await sleep(2500); await shot('1');
  }),
  shop: game('mode=solo', { DM_START_FLOOR: '4', DM_BOSS_ROOM: '2', DM_GOD: '1' }, async (p, shot) => {
    await later(p); await walk(p, 'stairs', 6000); await sleep(500); await shot('merdiven', false);
    const touch = await p.evaluate(() => matchMedia('(pointer: coarse)').matches);
    await p.keyboard.press('KeyR'); await sleep(700); await shot('inis', false); if (touch) await p.keyboard.press('KeyR'); await sleep(1500); await shot('inis2', false); await sleep(4500); await shot('1');
    await p.getByRole('button', { name: /Yola Devam|Devam/ }).first().click({ timeout: 3000 }).catch(() => {}); await sleep(1200); await shot('yol'); await sleep(5000); await shot('kat');
  }),
  victory: game('mode=solo&bots=3', { DM_START_FLOOR: '10', DM_BOSS_ROOM: '1', DM_BOSS_HP: '0.03', DM_GOD: '1', DM_LEVEL: '20' }, async (p, shot) => {
    await walk(p, 'stairs', 9000); await walk(p, 'monster', 30000); await shot('olum', false); await sleep(5000); await shot('1', false); await p.keyboard.press('Escape'); await sleep(500); await p.getByRole('button', { name: /Filmi Geç/ }).click({ timeout: 2000 }).catch(() => {}); await sleep(6000); await shot('2');
    await p.evaluate(() => { for (const el of document.querySelectorAll('*')) if (el.scrollHeight > el.clientHeight + 60 && /auto|scroll/.test(getComputedStyle(el).overflowY)) el.scrollTop = 1e5; }); await sleep(600); await shot('3');
  }),
  duel: game('mode=solo&bots=1', { DM_MODE: 'duel1v1' }, async (p, shot) => { await sleep(2500); await shot('1'); await sleep(4000); await shot('2'); }),
  horde: game('mode=solo&bots=2', { DM_MODE: 'horde', DM_HORDE_WAVE: '8', DM_GOD: '1', DM_LEVEL: '10' }, async (p, shot) => { await sleep(5000); await later(p); await shot('1'); await sleep(5000); await shot('2'); }),
  training: game('mode=solo', { DM_MODE: 'training' }, async (p, shot) => { await sleep(1500); await shot('1'); await p.keyboard.press('KeyK'); await sleep(800); await shot('2'); }),
};
if (opt('list', false)) { console.log(Object.keys(SCENES).join(' ')); process.exit(0); }

function measure(isTouch) {
  const out = [];
  const vw = document.documentElement.clientWidth;
  if (document.documentElement.scrollWidth > vw + 1) out.push(`TASMA sayfa ${document.documentElement.scrollWidth} > ${vw}`);
  const label = (el) => (el.getAttribute('aria-label') || el.textContent || el.tagName).trim().replace(/\s+/g, ' ').slice(0, 48);
  const seen = new Set();
  const say = (kind, el, extra) => { const k = `${kind} "${label(el)}" ${extra}`; if (!seen.has(k)) { seen.add(k); out.push(k); } };
  for (const el of document.querySelectorAll('body *')) {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || r.bottom < 0 || r.top > innerHeight) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || !el.checkVisibility?.({ opacityProperty: true, visibilityProperty: true })) continue;
    if (el.closest('[aria-hidden="true"], .sr-only, nextjs-portal')) continue;
    const ownText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 1);
    if (ownText) {
      const fs = parseFloat(cs.fontSize);
      if (fs < 11.5) say('KUCUK-YAZI', el, `${fs}px`);
      if ((cs.overflowX === 'hidden' || cs.overflowX === 'clip') && el.scrollWidth > el.clientWidth + 1) say('KESIK', el, `${el.scrollWidth} > ${el.clientWidth}`);
      if (r.right > vw + 2 || r.left < -2) say('EKRAN-DISI', el, `${Math.round(r.left)}..${Math.round(r.right)}`);
    }
    if (el.matches('button, a[href]')) { // kapsayıcısından taşıp kesilen düğme
      for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
        const ox = getComputedStyle(a).overflowX;
        if (/auto|scroll/.test(ox)) break; // yatay kayan şerit: parmakla gelir
        if (!/hidden|clip/.test(ox)) continue;
        const b = a.getBoundingClientRect();
        if (b.width > 40 && r.left < b.right && (r.right > b.right + 2 || r.left < b.left - 2)) say('KESIK-DUGME', el, `${Math.round(r.left)}..${Math.round(r.right)} / ${Math.round(b.left)}..${Math.round(b.right)}`);
        break;
      }
    }
    if (isTouch && el.matches('button, a[href], [role="tab"], input, select') && !(cs.display === 'inline')) {
      const pad = getComputedStyle(el, '::after').position === 'absolute' || getComputedStyle(el, '::before').position === 'absolute';
      if (!pad && (r.height < 36 || r.width < 28)) say('KUCUK-HEDEF', el, `${Math.round(r.width)}x${Math.round(r.height)}`);
    }
  }
  return out;
}

const children = new Set();
process.on('exit', () => { for (const c of children) { try { process.kill(-c.pid, 'SIGKILL'); } catch { /* bitti */ } } });
let nextPort = Number(opt('port', 3431));
async function serve(env) {
  const port = nextPort++;
  const c = spawn(`${ROOT}/node_modules/.bin/tsx`, ['server/index.ts'], { cwd: ROOT, env: { ...process.env, PORT: String(port), NODE_ENV: 'development', ...env }, stdio: 'ignore', detached: true });
  children.add(c);
  for (let i = 0; i < 100; i++) { try { if ((await fetch(`http://localhost:${port}/health`)).ok) break; } catch { /* açılıyor */ } await sleep(200); }
  return { port, stop: () => { children.delete(c); try { process.kill(-c.pid, 'SIGKILL'); } catch { /* bitti */ } } };
}

const report = [];
async function tour(name, device) {
  const s = SCENES[name];
  const srv = s.query ? await serve(s.env) : null;
  const browser = await chromium.launch({ args: srv ? [`--host-resolver-rules=MAP localhost:3001 127.0.0.1:${srv.port}`] : [] });
  const row = { scene: name, device, findings: [], console: [] };
  report.push(row);
  try {
    const ctx = await browser.newContext(DEVICES[device]);
    await ctx.addInitScript((entry) => {
      try {
        localStorage.setItem('dungeon-mates-tutorial-seen', '1');
        localStorage.setItem('dungeon-mates-prologue-seen', '1');
        localStorage.setItem('dungeon-mates-act-films-v1', '[1,2,3,99]');
        localStorage.setItem('dungeon-mates-player-name', 'Kahraman');
        if (entry) sessionStorage.setItem('dungeon-mates-entry', entry);
      } catch { /* kapalı depo */ }
    }, s.entry ?? '');
    const p = await ctx.newPage();
    p.on('console', (m) => { if (m.type() === 'error' || (m.type() === 'warning' && /hydrat|Warning:/i.test(m.text()))) { if (!s.expect?.test(m.text())) row.console.push(m.text().slice(0, 200)); } });
    p.on('pageerror', (e) => row.console.push(`pageerror ${String(e).slice(0, 200)}`));
    const shot = async (id, scan = true) => {
      await p.screenshot({ path: `${OUT}/${name}-${device}-${id}.png` });
      if (scan) for (const f of await p.evaluate(measure, !!DEVICES[device].hasTouch)) if (!row.findings.includes(f)) row.findings.push(f);
    };
    await p.goto(`${CLIENT}${s.path ?? `/game?${s.query}${s.query.includes('mode=') ? '&perf=1&quality=high' : ''}`}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await s.run(p, shot);
  } catch (e) {
    row.findings.push(`SAHNE-HATASI ${String(e).split('\n')[0].slice(0, 160)}`);
    const pg = browser.contexts()[0]?.pages()[0];
    if (pg) await pg.screenshot({ path: `${OUT}/${name}-${device}-hata.png` }).catch(() => {});
  } finally { await browser.close(); srv?.stop(); }
  console.log(`${row.findings.length + row.console.length ? '!!' : 'ok'}  ${name} · ${device}${[...row.console.map((c) => `KONSOL ${c}`), ...row.findings].slice(0, 14).map((f) => `\n      ${f}`).join('')}`);
}

mkdirSync(OUT, { recursive: true });
const names = opt('scenes', '') ? String(opt('scenes')).split(',') : Object.keys(SCENES);
const unknown = names.filter((n) => !SCENES[n]);
if (unknown.length) { console.error(`Bilinmeyen sahne: ${unknown.join(', ')} — var olanlar: ${Object.keys(SCENES).join(' ')}`); process.exit(1); }
const devices = String(opt('devices', 'desktop,phone,land')).split(',');
const queue = names.flatMap((n) => devices.map((d) => [n, d]));
await Promise.all(Array.from({ length: JOBS }, async () => { for (let j = queue.shift(); j; j = queue.shift()) await tour(...j); }));
writeFileSync(`${OUT}/rapor.json`, JSON.stringify(report, null, 1));
const bad = report.reduce((a, r) => a + r.findings.length + r.console.length, 0);
console.log(`\n${report.length} sahne, ${bad} bulgu — görüntüler ${OUT}`);
process.exit(opt('strict', false) && bad ? 1 : 0);
