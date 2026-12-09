/**
 * Düello sınıf dengesi — sunucusuz benzetim: `npm run check:duelsim` (yavaş, ~1 dk)
 *
 * Her sınıf çifti iki yönde (30 maç) bot-bot 1v1 oynar (gerçek GameRoom, `scripts/lib/duel-room.ts`)
 * ve `DUEL_TUNING` sözünü sınar ([duel], 10 Ara 2026):
 *
 *   - bütün maçlar biter (kimse sonsuza dek ayakta kalmaz: şifa ölçeği, halka)
 *   - ortalama raunt 20-40 sn
 *   - her sınıfın raunt kazanma payı %30-70, maç kazanma 2-8 / 10
 *   - süre dolarak biten raunt ≤ %15
 *
 * Bant geçmiyorsa `DUEL_TUNING.classTaken` / `damageMult` / `healMult` sayılarını düzelt
 * (bandı gevşetme). `DUEL_SIM_SEED` başka bir tohum tabanı, `DUEL_SIM_VERBOSE=1` maç dökümü.
 */
import { check, section, finish, seedRandom } from './lib/check';
import { botMatch } from './lib/duel-room';
import { CLASS_ORDER, DUEL_TUNING, TICK_RATE, type PlayerClass } from '../shared/types';

const SEED = Number(process.env.DUEL_SIM_SEED) || 7100;
const VERBOSE = process.env.DUEL_SIM_VERBOSE === '1';
const MAX_ROUND_SEC = DUEL_TUNING.roundMaxTicks / TICK_RATE;

section('Sınıf eşleşmeleri (1v1, iki yönde)');
{
  const roundWins = new Map<PlayerClass, number>();
  const roundsPlayed = new Map<PlayerClass, number>();
  const matchWins = new Map<PlayerClass, number>();
  const secs: number[] = [];
  let matches = 0;
  let finished = 0;
  let timeouts = 0;
  let seed = SEED;
  for (const ca of CLASS_ORDER) {
    for (const cb of CLASS_ORDER) {
      if (ca === cb) continue;
      seedRandom(seed++);
      const m = botMatch('duel1v1', [ca, cb]);
      matches++;
      if (m.done) finished++;
      secs.push(...m.roundsSec);
      for (const s of m.roundsSec) if (s >= MAX_ROUND_SEC - 0.1) timeouts++;
      for (const w of m.roundWinners) {
        for (const c of [ca, cb]) {
          roundsPlayed.set(c, (roundsPlayed.get(c) ?? 0) + 1);
          if (w !== -1 && m.classTeam.get(c) === w) roundWins.set(c, (roundWins.get(c) ?? 0) + 1);
        }
      }
      const winCls = [ca, cb].find((c) => m.winner !== null && m.classTeam.get(c) === m.winner);
      if (winCls) matchWins.set(winCls, (matchWins.get(winCls) ?? 0) + 1);
      if (VERBOSE) console.log(`    ${ca} v ${cb}: ${winCls ?? '—'} · ${m.roundsSec.map((s) => s.toFixed(0)).join(' ')} sn`);
    }
  }
  const avg = secs.reduce((s, x) => s + x, 0) / Math.max(1, secs.length);
  check('bütün maçlar biter', finished === matches, `${finished}/${matches}`);
  check('ortalama raunt 20-40 sn', avg >= 20 && avg <= 40, `${avg.toFixed(1)} sn (${secs.length} raunt)`);
  check('süre dolarak biten raunt ≤ %15', timeouts <= secs.length * 0.15, `${timeouts}/${secs.length}`);
  const share = (c: PlayerClass): number => (roundWins.get(c) ?? 0) / Math.max(1, roundsPlayed.get(c) ?? 0);
  const line = CLASS_ORDER.map((c) => `${c} %${Math.round(share(c) * 100)} (${matchWins.get(c) ?? 0})`).join(' · ');
  check('her sınıfın raunt payı %30-70', CLASS_ORDER.every((c) => share(c) >= 0.3 && share(c) <= 0.7), line);
  check('her sınıf 10 maçın 2-8\'ini alır', CLASS_ORDER.every((c) => (matchWins.get(c) ?? 0) >= 2 && (matchWins.get(c) ?? 0) <= 8), line);
}

finish('duelsim');
