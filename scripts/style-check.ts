/**
 * Stil denetimi — `npm run check:styles`
 *
 * 1. [calm-style] Sonsuz dönen CSS animasyonu yalnız bileştiricinin yürüttüğü özellikleri (transform, opacity, filter…)
 *    oynatır. box-shadow, degrade açısı ya da kenarlık oynatan sonsuz animasyon tarayıcıya her karede stil hesabı yaptırır:
 *    HUD'da ölçülen bedel 4x yavaş işlemcide saniyede ~70 ms'ydi. Dövüş dışı ekranlardaki bilinen istisnalar aşağıda yazılı.
 * 2. Stil dosyalarındaki sınıf ve animasyon adları kodda geçer (ölü CSS birikmesin).
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { check, section, finish } from './lib/check';

const ROOT = join(__dirname, '..');
const css: { file: string; text: string }[] = [];
let code = '';
(function walk(dir: string): void {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (name.endsWith('.css')) css.push({ file: p.slice(ROOT.length + 1), text: readFileSync(p, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '') });
    else if (/\.tsx?$/.test(name)) code += readFileSync(p, 'utf8');
  }
})(join(ROOT, 'src'));

const COMPOSITED = new Set(['opacity', 'transform', 'translate', 'scale', 'rotate', 'filter', 'offset-distance', 'animation-timing-function']);
/** Dünya durmuşken ya da oyun başlamadan görünen ekranlar. */
const ALLOWED = new Set(['gu-cs-rim', 'gu-cs-ready', 'bp-set-pulse', 'cin-em-fire']);
/** Kütüphanenin kendi eklediği sınıflar. */
const FOREIGN = /^lenis/;

const frames = new Map<string, string[]>();
for (const { text } of css) {
  for (const m of text.matchAll(/@keyframes\s+([\w-]+)\s*\{/g)) {
    let depth = 1;
    let i = (m.index ?? 0) + m[0].length;
    const from = i;
    for (; depth > 0 && i < text.length; i++) depth += text[i] === '{' ? 1 : text[i] === '}' ? -1 : 0;
    frames.set(m[1], [...text.slice(from, i - 1).matchAll(/(?:^|[;{\s])(--[\w-]+|[a-z-]+)\s*:/g)].map((p) => p[1]));
  }
}

section('Sonsuz animasyonlar');
check('Animasyon tanımları okundu', frames.size > 50, `${frames.size} @keyframes`);
const costly = new Set<string>();
const onSwitch = new Set<string>();
for (const { file, text } of css) {
  for (const m of text.matchAll(/animation\s*:\s*([^;}]*)/g)) {
    for (const part of m[1].split(/,(?![^(]*\))/)) {
      if (!/\binfinite\b/.test(part)) continue;
      for (const word of part.match(/[\w-]+/g) ?? []) {
        const props = frames.get(word);
        const bad = props?.filter((p) => !COMPOSITED.has(p)) ?? [];
        if (bad.length === 0) continue;
        if (ALLOWED.has(word)) onSwitch.add(word); else costly.add(`${file}: ${word} (${[...new Set(bad)].join(', ')})`);
      }
    }
  }
}
check('Her karede stil hesabı yaptıran sonsuz animasyon yok', costly.size === 0, [...costly].join(' · ') || 'hepsi transform/opacity');
check('İstisna listesi güncel', onSwitch.size === ALLOWED.size, [...ALLOWED].filter((n) => !onSwitch.has(n)).join(', ') || `${ALLOWED.size} istisna`);

section('Ölü stil');
const has = (name: string, hay: string): boolean => new RegExp(`(?<![\\w-])${name}(?![\\w-])`).test(hay);
for (const { file, text } of css) {
  const names = new Set<string>();
  for (const m of text.matchAll(/([^{};]+)\{/g)) if (!m[1].trim().startsWith('@')) for (const c of m[1].matchAll(/\.([a-zA-Z][\w-]+)/g)) names.add(c[1]);
  const dead = [...names].filter((n) => !FOREIGN.test(n) && !has(n, code) && !(n.includes('-') && [...code.matchAll(/([\w-]+-)\$\{/g)].some((d) => n.startsWith(d[1]))));
  check(`${file} — sınıfların hepsi kullanılıyor`, dead.length === 0, dead.slice(0, 40).join(', ') || `${names.size} sınıf`);
}
const all = css.map((c) => c.text.replace(/@keyframes\s+[\w-]+/g, '')).join('\n');
const deadFrames = [...frames.keys()].filter((k) => !has(k, all) && !has(k, code));
check('Kullanılmayan @keyframes yok', deadFrames.length === 0, deadFrames.join(', '));

section('Motor ömrü [engine-life]');
{
  // `onInput` bağımlılıktayken her duraklatma motoru baştan kuruyor, sarsıntı/kalite ayarları varsayılana dönüyordu.
  const loop = readFileSync(join(ROOT, 'src/hooks/useGameLoop.ts'), 'utf8');
  const client = readFileSync(join(ROOT, 'src/app/game/GameClient.tsx'), 'utf8');
  check('motor yalnız tuval, oyuncu ya da kat değişince kurulur', loop.includes('}, [canvas, localPlayerId, floor]);'));
  const at = client.indexOf('r?.setAccessibility?.(');
  check('ayarlar her yeni motora yeniden yazılır', at > 0 && /\bengine\b/.test(client.slice(at, client.indexOf(']);', at))));
}

finish('styles');
