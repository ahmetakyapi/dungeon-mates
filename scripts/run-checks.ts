/**
 * Denetim koşucusu — üç kademe:
 *
 *   npm run check          hızlı: tip denetimi + sunucusuz bütün denetimler (paralel)
 *   npm run check:full     + yavaş benzetimler (botlar, gerçek boss dövüşü, güç eğrisi)
 *   npm run check:live     kendi sunucusunu açar, uçtan uca smoke + co-op koşar
 *
 * Tek denetim: `npm run check -- maps boss` (ad listesi, kademe fark etmez).
 * Her betik `scripts/lib/check.ts` düzeninde yazar; burada yalnız son satırı
 * (`PASS <takım> — N denetim`) okunur, başarısızsa çıktının FAIL satırları ve
 * sonu basılır. Çıkış kodu: hepsi geçtiyse 0, değilse 1.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { cpus } from 'node:os';
import { join } from 'node:path';

type Tier = 'fast' | 'slow' | 'live';
type Job = { name: string; tier: Tier; cmd: string[]; note: string };

const ROOT = join(__dirname, '..');
const TSX = join(ROOT, 'node_modules', '.bin', 'tsx');
const TSC = join(ROOT, 'node_modules', '.bin', 'tsc');
const KNIP = join(ROOT, 'node_modules', '.bin', 'knip');
const tsx = (file: string): string[] => [TSX, `scripts/${file}`];

/** Bütün denetimler. Yeni bir betik buraya ve package.json'a (`check:<ad>`) tek satır. */
const JOBS: Job[] = [
  { name: 'types', tier: 'fast', cmd: [TSC, '--noEmit'], note: 'tsc --noEmit (noUnusedLocals açık)' },
  { name: 'dead', tier: 'fast', cmd: [KNIP, '--no-progress'], note: 'ölü kod: kullanılmayan dosya, dışa aktarım, bağımlılık (knip)' },
  // Uzun sürenler önce: paralel havuz böyle daha erken boşalır.
  { name: 'styles', tier: 'fast', cmd: tsx('style-check.ts'), note: 'sonsuz animasyonlar, ölü CSS' },
  { name: 'frames', tier: 'fast', cmd: tsx('frame-check.ts'), note: 'durum akışı (delta kodlama)' },
  { name: 'maps', tier: 'fast', cmd: tsx('map-check.ts'), note: 'kat üreticisi, düzenler' },
  { name: 'puzzles', tier: 'fast', cmd: tsx('puzzle-check.ts'), note: 'bulmaca odaları' },
  { name: 'content', tier: 'fast', cmd: tsx('content-check.ts'), note: 'canavar kataloğu, Bekçiler, tehlikeler' },
  { name: 'modes', tier: 'fast', cmd: tsx('mode-check.ts'), note: 'modlar, Derin Zindan, tohumlu seferler' },
  { name: 'coopsys', tier: 'fast', cmd: tsx('coop-check.ts'), note: 'takım sistemleri' },
  { name: 'weapons', tier: 'fast', cmd: tsx('weapon-check.ts'), note: 'silahlar' },
  { name: 'challenges', tier: 'fast', cmd: tsx('challenge-check.ts'), note: 'mücadeleler, ilerleme' },
  { name: 'enemies', tier: 'fast', cmd: tsx('enemy-check.ts'), note: 'yeni canavar YZ, boss baskısı' },
  { name: 'crowd', tier: 'fast', cmd: tsx('crowd-check.ts'), note: 'oda nüfusu, yol bulma' },
  { name: 'combo', tier: 'fast', cmd: tsx('combo-check.ts'), note: 'hamle zinciri, Ritim' },
  { name: 'floors', tier: 'fast', cmd: tsx('floor-check.ts'), note: 'kat keşfi, Kayıp Sayfalar' },
  { name: 'events', tier: 'fast', cmd: tsx('event-check.ts'), note: 'sefer olayları' },
  { name: 'boss', tier: 'fast', cmd: tsx('boss-check.ts'), note: 'boss fazları, açık pencereleri' },
  { name: 'classes', tier: 'fast', cmd: tsx('class-check.ts'), note: 'sınıflar, ustalıklar, görünümler' },
  { name: 'audio', tier: 'fast', cmd: tsx('audio-check.ts'), note: 'müzik ve ses ipuçları' },
  { name: 'revive', tier: 'fast', cmd: tsx('revive-check.ts'), note: 'düşme, kaldırma' },
  { name: 'resume', tier: 'fast', cmd: tsx('resume-check.ts'), note: 'kat başı kaydı, sunucu yeniden başlayınca' },
  { name: 'leaderboard', tier: 'fast', cmd: tsx('leaderboard-check.ts'), note: 'liderlik kuralları' },
  { name: 'account', tier: 'fast', cmd: tsx('account-check.ts'), note: 'üyelik: ad/şifre kuralları, scrypt, oturum, deneme sınırı' },
  { name: 'lobby', tier: 'fast', cmd: tsx('lobby-check.ts'), note: 'lobi akışı' },
  { name: 'guard', tier: 'fast', cmd: tsx('guard-check.ts'), note: 'socket yükü doğrulama, sohbet sınırı' },
  { name: 'core', tier: 'fast', cmd: tsx('core-check.ts'), note: 'saldırı anatomisi, tehdit, koşma, palet' },
  { name: 'hazards', tier: 'fast', cmd: tsx('hazard-check.ts'), note: 'lav/su karoları' },
  { name: 'modifiers', tier: 'fast', cmd: tsx('modifier-check.ts'), note: 'kat etkileri' },
  { name: 'decals', tier: 'fast', cmd: tsx('decal-check.ts'), note: 'zemin izleri' },
  { name: 'camera', tier: 'fast', cmd: tsx('camera-check.ts'), note: 'kamera çerçevesi, kalite kademesi' },
  { name: 'shop', tier: 'fast', cmd: tsx('shop-check.ts'), note: 'dükkân' },
  { name: 'keybind', tier: 'fast', cmd: tsx('keybind-check.ts'), note: 'tuş atamaları, klavye düzenleri' },
  { name: 'training', tier: 'fast', cmd: tsx('training-check.ts'), note: 'Antrenman: kuklalar, panel' },
  { name: 'duel', tier: 'fast', cmd: tsx('duel-check.ts'), note: 'Düello: raunt, PvP hasar yolu, halka' },
  { name: 'docs', tier: 'fast', cmd: tsx('docs-check.ts'), note: 'CLAUDE.md / kurallar / skill atıfları koda uyuyor' },
  // Yavaş benzetimler: dengeye dokununca ve yayından önce.
  { name: 'bots', tier: 'slow', cmd: tsx('bot-check.ts'), note: 'bot yoldaşlar + denge koşuları' },
  { name: 'bossfight', tier: 'slow', cmd: tsx('bossfight-sim.ts'), note: 'gerçek GameRoom boss dövüşleri' },
  { name: 'duelsim', tier: 'slow', cmd: tsx('duel-sim.ts'), note: 'düello sınıf dengesi (bot-bot)' },
  { name: 'power', tier: 'slow', cmd: tsx('power-curve.ts'), note: 'güç eğrisi, tılsım/build dengesi' },
  // Çalışan sunucu ister; check:live sunucuyu kendisi açar.
  { name: 'smoke', tier: 'live', cmd: tsx('smoke.mjs'), note: 'tek kişilik gerçek sefer (60 sn)' },
  { name: 'coop', tier: 'live', cmd: tsx('coop-smoke.ts'), note: 'üç kişilik oda, kopup dönme' },
];

type Result = { job: Job; ok: boolean; seconds: number; summary: string; output: string };

function run(job: Job, env: NodeJS.ProcessEnv): Promise<Result> {
  const started = Date.now();
  return new Promise((resolve) => {
    const child = spawn(job.cmd[0], job.cmd.slice(1), { cwd: ROOT, env });
    let output = '';
    child.stdout.on('data', (d: Buffer) => { output += d.toString(); });
    child.stderr.on('data', (d: Buffer) => { output += d.toString(); });
    child.on('close', (code) => {
      const ok = code === 0;
      const last = output.trimEnd().split('\n').reverse().find((l) => /^(PASS|FAIL) /.test(l));
      const count = last?.match(/— (.*)$/)?.[1] ?? (job.name === 'types' ? (ok ? 'tip hatası yok' : 'tip hatası') : job.name === 'dead' ? (ok ? 'ölü kod yok' : 'ölü kod var') : `çıkış kodu ${code}`);
      resolve({ job, ok, seconds: (Date.now() - started) / 1000, summary: count, output });
    });
  });
}

function report(r: Result): void {
  const mark = r.ok ? 'PASS' : 'FAIL';
  console.log(`  ${mark}  ${r.job.name.padEnd(12)} ${r.seconds.toFixed(1).padStart(5)} sn  ${r.summary}`);
  if (r.ok) return;
  const lines = r.output.trimEnd().split('\n');
  const fails = lines.filter((l) => /^\s*FAIL\b|error TS\d+|Error:/.test(l)).slice(0, 25);
  for (const l of fails) console.log(`        ${l.trim()}`);
  if (fails.length === 0) for (const l of lines.slice(-20)) console.log(`        ${l}`);
}

async function pool(jobs: Job[], width: number, env: NodeJS.ProcessEnv): Promise<Result[]> {
  const results: Result[] = [];
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < jobs.length) {
      const job = jobs[next++];
      const r = await run(job, env);
      report(r);
      results.push(r);
    }
  };
  await Promise.all(Array.from({ length: Math.min(width, jobs.length) }, worker));
  return results;
}

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

async function startServer(port: number): Promise<ChildProcess> {
  const server = spawn(TSX, ['server/index.ts'], { cwd: ROOT, env: { ...process.env, PORT: String(port) } });
  let up = false;
  server.stdout?.on('data', (d: Buffer) => { if (d.toString().includes('running on port')) up = true; });
  for (let i = 0; i < 100 && !up; i++) await wait(200);
  if (!up) { server.kill(); throw new Error(`sunucu ${port} portunda açılmadı`); }
  return server;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const tierArg = args.find((a) => a.startsWith('--tier='))?.slice(7) ?? 'fast';
  const names = args.filter((a) => !a.startsWith('--'));
  const unknown = names.filter((n) => !JOBS.some((j) => j.name === n));
  if (unknown.length) {
    console.log(`Bilinmeyen denetim: ${unknown.join(', ')}\nVar olanlar: ${JOBS.map((j) => j.name).join(' ')}`);
    process.exit(2);
  }
  const tiers: Tier[] = tierArg === 'full' ? ['fast', 'slow'] : tierArg === 'live' ? ['live'] : ['fast'];
  const chosen = names.length ? JOBS.filter((j) => names.includes(j.name)) : JOBS.filter((j) => tiers.includes(j.tier));
  // Yavaş benzetimler havuzun başına: en uzunlar önce başlarsa toplam süre kısalır.
  const local = chosen.filter((j) => j.tier !== 'live').sort((a, b) => Number(b.tier === 'slow') - Number(a.tier === 'slow'));
  const live = chosen.filter((j) => j.tier === 'live');

  const started = Date.now();
  const width = Math.max(2, Math.min(cpus().length, 6));
  const label = names.length ? names.join(' ') : tierArg;
  console.log(`\nDenetim (${label}) — ${chosen.length} iş, ${local.length ? width : 1} paralel\n`);

  const results: Result[] = [];
  if (local.length) results.push(...await pool(local, width, process.env));
  if (live.length) {
    const port = Number(process.env.CHECK_PORT) || 3417;
    const external = process.env.DM_SERVER;
    let server: ChildProcess | null = null;
    try {
      if (!external) server = await startServer(port);
      const env = { ...process.env, DM_SERVER: external ?? `http://localhost:${port}` };
      // Canlı denetimler aynı sunucuyu paylaşır: sırayla.
      results.push(...await pool(live, 1, env));
    } finally {
      server?.kill();
    }
  }

  const failed = results.filter((r) => !r.ok);
  const total = ((Date.now() - started) / 1000).toFixed(1);
  console.log(failed.length === 0
    ? `\nPASS — ${results.length}/${results.length} denetim geçti · ${total} sn`
    : `\nFAIL — ${failed.map((r) => r.job.name).join(', ')} · ${results.length - failed.length}/${results.length} geçti · ${total} sn\n` +
      `Ayrıntı: npm run check:${failed[0].job.name}`);
  process.exit(failed.length === 0 ? 0 : 1);
}

void main();
