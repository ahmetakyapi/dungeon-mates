// Belge denetimi: ajanın her oturumda okuduğu belgeler (CLAUDE.md, .claude/rules, .claude/skills,
// .claude/agents, docs) koddan kopmasın. Ters tırnak içinde geçen her dosya/klasör yolu repoda bulunmalı (kısa
// biçim de olur: `renderer/EntityArt.ts` → src/game/renderer/EntityArt.ts), her `npm run <ad>`
// package.json'da olmalı, CLAUDE.md'deki denetim listesi run-checks'teki işlerle aynı olmalı.
// Kaldırılmış bir dosyadan söz edilecekse ters tırnak kullanma (düz yazı).
//
//   npm run check:docs
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { check, section, finish } from './lib/check';

const ROOT = join(__dirname, '..');
const read = (p: string): string => readFileSync(join(ROOT, p), 'utf8');

function walk(dir: string, out: string[]): void {
  for (const name of readdirSync(join(ROOT, dir))) {
    if (name === 'node_modules' || name === '.next' || name === 'dist' || name === '.git') continue;
    const rel = dir === '.' ? name : `${dir}/${name}`;
    const st = statSync(join(ROOT, rel));
    if (st.isDirectory()) { out.push(`${rel}/`); walk(rel, out); } else out.push(rel);
  }
}

const docs: string[] = ['CLAUDE.md'];
for (const f of readdirSync(join(ROOT, '.claude/rules'))) if (f.endsWith('.md')) docs.push(`.claude/rules/${f}`);
for (const d of readdirSync(join(ROOT, '.claude/skills'))) {
  if (existsSync(join(ROOT, `.claude/skills/${d}/SKILL.md`))) docs.push(`.claude/skills/${d}/SKILL.md`);
}
for (const f of readdirSync(join(ROOT, '.claude/agents'))) if (f.endsWith('.md')) docs.push(`.claude/agents/${f}`);
for (const f of readdirSync(join(ROOT, 'docs'))) if (f.endsWith('.md')) docs.push(`docs/${f}`);

const files: string[] = [];
for (const top of ['src', 'server', 'shared', 'scripts', 'public', 'docs', '.claude']) walk(top, files);
for (const f of readdirSync(ROOT)) files.push(f);

const PATHLIKE = /\.(ts|tsx|mjs|js|md|css|json|webp|png|jpg)$|\/$/;
function resolves(token: string): boolean {
  const t = token.replace(/^\.\//, '');
  if (existsSync(join(ROOT, t))) return true;
  return files.some((f) => f === t || f.endsWith(`/${t}`));
}

const scripts = (JSON.parse(read('package.json')) as { scripts: Record<string, string> }).scripts;

section('Belgelerdeki yollar ve komutlar');
for (const doc of docs) {
  const text = read(doc);
  const missing: string[] = [];
  for (const m of text.matchAll(/`([^`\n]+)`/g)) {
    let tok = m[1].split('→')[0].trim().replace(/[,.:;]+$/, '').replace(/\(.*$/, '');
    if (/\s/.test(tok)) tok = tok.split(/\s+/)[0];
    if (!PATHLIKE.test(tok) || /[*<>{}$]|^(https?:|@|--|\.(dm|gu|gh)-)/.test(tok)) continue;
    if (!resolves(tok)) missing.push(tok);
  }
  for (const m of text.matchAll(/npm run ([\w:-]+)/g)) {
    const name = m[1];
    if (name.endsWith(':') || name.endsWith('-')) continue; // "check:<ad>" gibi yer tutucu
    if (!(name in scripts)) missing.push(`npm run ${name}`);
  }
  check(`${doc} — atıfların hepsi var`, missing.length === 0, missing.join(', ') || `${relative(ROOT, join(ROOT, doc))}`);
}

section('CLAUDE.md denetim listesi');
{
  const jobs = [...read('scripts/run-checks.ts').matchAll(/\{ name: '([\w-]+)', tier: '(fast|slow|live)'/g)];
  const claude = read('CLAUDE.md');
  const listed = (claude.match(/Denetimler: ([^(]+)\(/)?.[1] ?? '').replace(/`/g, ' ');
  const names = new Set(listed.split(/[·\s]+/).map((s) => s.trim()).filter(Boolean));
  const offList = jobs.map((j) => j[1]).filter((n) => n !== 'types' && n !== 'smoke' && n !== 'coop' && !names.has(n));
  check('run-checks işlerinin hepsi CLAUDE.md "Denetimler" satırında', offList.length === 0, offList.join(', '));
  const stale = [...names].filter((n) => !jobs.some((j) => j[1] === n));
  check('CLAUDE.md "Denetimler" satırında olmayan iş yok', stale.length === 0, stale.join(', '));
  for (const j of jobs) {
    if (j[1] === 'types' || j[1] === 'dead') continue;
    check(`package.json'da check:${j[1]}`, `check:${j[1]}` in scripts);
  }
}

section('Skill ve ajan dizini');
{
  // Künyesi eksik dosya hiç yüklenmez; CLAUDE.md dizininde olmayan da bulunmaz.
  const claude = read('CLAUDE.md');
  for (const doc of docs.filter((d) => /^\.claude\/(skills|agents)\//.test(d))) {
    const name = doc.startsWith('.claude/skills') ? doc.split('/')[2] : doc.split('/')[2].replace(/\.md$/, '');
    const head = read(doc).match(/^---\n([\s\S]*?)\n---/)?.[1] ?? '';
    check(`${name} — künye (name, description) ve CLAUDE.md dizini`,
      new RegExp(`^name: ${name}$`, 'm').test(head) && /^description: .{40,}/m.test(head) && claude.includes(`\`${name}\``));
  }
}

finish('docs');
