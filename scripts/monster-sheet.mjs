// Boyama canavarların hareket aileleri — kare kare önizleme (geliştirme aracı).
//
//   MONSTER_SHEET_URL=http://localhost:3002 node scripts/monster-sheet.mjs [çıktı-dizini]
//
// Görseller /art/tokens'tan okunur: o adreste çalışan bir Next sunucusu gerekir.
// Her aile bir sayfa: boşta, yürüme, saldırı (hazırlık → vuruş → toparlanma),
// vuruş/dönüş/itilme, boss açığı, ölüm.
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const outDir = process.argv[2] ?? path.join(tmpdir(), 'monster-sheets');
const base = process.env.MONSTER_SHEET_URL ?? 'http://localhost:3002';
mkdirSync(outDir, { recursive: true });
const bundle = await build({
  entryPoints: [path.join(import.meta.dirname, 'monster-sheet.entry.ts')],
  bundle: true, write: false, format: 'iife', target: 'es2020',
});
const browser = await chromium.launch();
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(`${base}/art/CREDITS.md`);
await page.evaluate(() => { document.body.innerHTML = ''; document.body.style.background = '#111'; });
await page.addScriptTag({ content: bundle.outputFiles[0].text });
await page.waitForFunction(() => window.__done === true, null, { timeout: 60000 });
const ids = await page.evaluate(() => [...document.querySelectorAll('canvas')].map((c) => c.id));
for (const id of ids) {
  const data = await page.evaluate((i) => document.getElementById(i).toDataURL('image/png'), id);
  writeFileSync(path.join(outDir, `${id}.png`), Buffer.from(data.split(',')[1], 'base64'));
}
await browser.close();
if (errors.length) { console.log('HATALAR:\n' + errors.join('\n')); process.exit(1); }
console.log(`${ids.length} sayfa → ${outDir}`);
