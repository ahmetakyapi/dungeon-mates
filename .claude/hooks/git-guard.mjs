// PreToolUse kancası: `git commit` / `git push` çalışmadan önce kök CLAUDE.md'nin commit kurallarını sınar.
// Çıkış 2 = komut durur, yazılan neden Claude'a döner. Kanca kendi hatasında işi durdurmaz (çıkış 0).
import { execFileSync } from 'node:child_process';

const AUTHOR = 'ahmetakyapii@gmail.com';
const TYPES = 'feat|fix|style|refactor|docs|chore|perf|balance';
const SECRET = /(-----BEGIN [A-Z ]*PRIVATE KEY-----|\bsk-[A-Za-z0-9_-]{24,}|\bgh[pousr]_[A-Za-z0-9]{30,}|\bAKIA[0-9A-Z]{16}\b|postgres(?:ql)?:\/\/[^\s:'"]+:[^\s@'"]{6,}@)/;

let input = '';
for await (const chunk of process.stdin) input += chunk;
let command = '';
let cwd = process.cwd();
try {
  const data = JSON.parse(input);
  command = String(data.tool_input?.command ?? '');
  cwd = data.cwd || cwd;
} catch { process.exit(0); }

const git = (...args) => { try { return execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 64e6 }); } catch { return ''; } };
const stop = (why) => { console.error(`[git-guard] ${why}`); process.exit(2); };
const runs = (verb) => new RegExp(`(^|[;&|\\n(]\\s*)git\\s+(-C\\s+\\S+\\s+)?${verb}\\b`).test(command);

if (runs('push') && /\s(--force(?!-with-lease)|-f)\b/.test(command)) stop('Zorla gönderme yok: dalı birleştir, yeniden doğrula (release skill\'i).');

if (runs('commit')) {
  const email = git('config', 'user.email').trim();
  if (email !== AUTHOR && !command.includes(AUTHOR)) stop(`Commit yazarı "${email || 'boş'}". CLAUDE.md → Commit yazarı: git config user.name / user.email.`);

  const files = git('diff', '--cached', '--name-only').split('\n').filter(Boolean);
  const env = files.filter((f) => /(^|\/)\.env(\.|$)/.test(f) && !/\.example$/.test(f));
  if (env.length) stop(`Ortam dosyası sahnede: ${env.join(', ')}`);
  const leak = git('diff', '--cached', '-U0').split('\n').find((l) => l.startsWith('+') && SECRET.test(l));
  if (leak) stop('Sahnedeki değişiklikte anahtar ya da parola gibi görünen bir satır var; değeri çıkar, ortam değişkenine taşı.');

  const title = command.match(/-m\s+(?:"\$\(cat <<'?\w+'?\n([^\n]+)|"([^"\n]+)|'([^'\n]+))/);
  const first = title && (title[1] ?? title[2] ?? title[3]);
  if (first && !new RegExp(`^(${TYPES}): \\S`).test(first)) stop(`Mesaj biçimi "<tip>: <kısa açıklama>" olmalı (${TYPES}). Yazılan: ${first}`);
}
process.exit(0);
