/**
 * Bütün `check:*` betiklerinin ortak düzeni. Tek biçim:
 *
 *   Bölüm başlığı
 *     ok   ne denetlendi — ölçülen değer
 *     FAIL ne denetlendi — neden
 *
 *   PASS <takım> — N denetim             (çıkış kodu 0)
 *   FAIL <takım> — F/N denetim başarısız (çıkış kodu 1)
 *
 * `npm run check` bu son satırı okur. İçe aktarıldığı anda `Math.random`
 * tohumlanır (varsayılan 20261206, `CHECK_SEED=n` ile değişir): bir hata her
 * koşuda aynı yerde tekrar eder. Kendi tohumunu kuran betik (`reseed`) bunu ezer.
 * `CHECK_VERBOSE=1` geçen satırların uzun ayrıntısını kırpmadan yazar.
 */
import { createRng } from '../../shared/rng';

export const CHECK_SEED = Number(process.env.CHECK_SEED) || 20261206;
let rng = createRng(CHECK_SEED);
Math.random = () => rng();

/**
 * `Math.random`'ı yeni bir tohumla yeniden başlatır (koşular birbirinden bağımsız olsun diye).
 * @public Denetim betiği API'si (`.claude/rules/testing.md`).
 */
export function seedRandom(seed: number): void {
  rng = createRng(seed);
}

const VERBOSE = !!process.env.CHECK_VERBOSE;
const OK_DETAIL_MAX = 160;
let passed = 0;
let failures = 0;

export function section(title: string): void {
  console.log(`\n${title}`);
}

/** Tek bir iddia. Geçerse `ok`, geçmezse `FAIL` satırı yazar; sonucu döner. */
export function check(name: string, cond: boolean, detail = ''): boolean {
  if (cond) {
    passed++;
    const d = !detail ? '' : VERBOSE || detail.length <= OK_DETAIL_MAX ? detail : `${detail.slice(0, OK_DETAIL_MAX)}…`;
    console.log(`  ok   ${name}${d ? ` — ${d}` : ''}`);
    return true;
  }
  failures++;
  console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ''}`);
  return false;
}

/** Şimdiye kadarki başarısız denetim sayısı. @public Denetim betiği API'si. */
export function failureCount(): number {
  return failures;
}

/** Özet satırını yazar ve uygun çıkış koduyla süreci bitirir. */
export function finish(suite: string): void {
  const total = passed + failures;
  const code = failures === 0 ? 0 : 1;
  const line = failures === 0
    ? `\nPASS ${suite} — ${total} denetim\n`
    : `\nFAIL ${suite} — ${failures}/${total} denetim başarısız\n`;
  // Çıktı bir boruya gidiyorsa (koşucu) process.exit yazılmamış satırları kesebilir:
  // önce akış boşalsın, sonra çık. finish() betiğin son adımıdır; erken bitirmek için `return finish(...)`.
  process.exitCode = code;
  process.stdout.write(line, () => process.exit(code));
}
