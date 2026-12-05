// Kahraman sprite / portre önizleme sayfaları (geliştirme aracı).
//
//   node scripts/hero-sheet.mjs [çıktı-dizini] [yalnız-şu-id-öneki]
//
// Sunucu gerektirmez: çizim modüllerini esbuild ile paketler, başsız
// Chromium'da çalıştırır ve her tuvali ayrı PNG olarak kaydeder.
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

// Playwright projenin bağımlılığı değil; genel kurulumdan çözülür.
const { chromium } = createRequire(import.meta.url)('playwright');

const outDir = process.argv[2] ?? path.join(tmpdir(), 'hero-sheets');
const only = process.argv[3] ?? '';
mkdirSync(outDir, { recursive: true });

const bundle = await build({
  entryPoints: [path.join(import.meta.dirname, 'hero-sheet.entry.ts')],
  bundle: true, write: false, format: 'iife', target: 'es2020',
});
const browser = await chromium.launch();
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.setContent('<!doctype html><body style="margin:0;background:#111"></body>');
await page.addScriptTag({ content: bundle.outputFiles[0].text });
const problems = await page.evaluate(() => window.__problems ?? []);
const stats = await page.evaluate(() => window.__stats ?? '');
const ids = await page.evaluate(() => [...document.querySelectorAll('canvas')].map((c) => c.id));
for (const id of ids) {
  if (only && !id.startsWith(only)) continue;
  const data = await page.evaluate((i) => document.getElementById(i).toDataURL('image/png'), id);
  writeFileSync(path.join(outDir, `${id}.png`), Buffer.from(data.split(',')[1], 'base64'));
}
await browser.close();
if (stats) console.log(stats);
if (problems.length) console.log('ÇİZİM SORUNLARI:\n' + problems.join('\n'));
if (errors.length) { console.log('HATALAR:\n' + errors.join('\n')); process.exit(1); }
console.log(`${ids.length} sayfa → ${outDir}`);
