// Silah karşılaştırması — elindeki silah ile yeni (yerdeki ya da envanterdeki) silahın
// mutlak değerleri ve oyuncunun gözünden yönü. Formüller `shared/weapons.ts`'ten
// (`weaponDps`, `isWeaponUpgrade`); istemci yalnız gösterir, sonucu sunucu uygular.

import {
  CLASS_STATS,
  WEAPON_SPECIAL_LABEL,
  isWeaponUpgrade,
  weaponDps,
  type PlayerClass,
  type WeaponDef,
} from '../../../../shared/types';

export type CompareRow = {
  label: string;
  cur: string;
  next: string;
  /** Birim ("sn", "karo"): geniş kartta değerin yanında, sıkı kartta etiketin yanında. */
  unit?: string;
  /** Yeni silah oyuncu için: 1 daha iyi, -1 daha kötü, 0 aynı. */
  dir: 1 | -1 | 0;
};

export type WeaponCompare = {
  upgrade: boolean;
  /** Saniyede hasardaki değişim, yüzde (yuvarlanmış). */
  dpsPct: number;
  /** "Daha Güçlü" / "Daha Zayıf". */
  verdict: string;
  /** "Saniyede Hasar +%18" ya da "Saniyede Hasar −%3 · Geniş Yay". */
  detail: string;
  /** Kısa biçim, tost için: "+%18 hasar" (sade dil: SH kısaltması yok). */
  short: string;
  rows: CompareRow[];
};

const fmt1 = (n: number): string => n.toFixed(1).replace('.', ',');
const fmt2 = (n: number): string => n.toFixed(2).replace('.', ',');

/** "+%18" / "−%3" / "%0". */
export function signedPct(pct: number): string {
  if (pct === 0) return '%0';
  return pct > 0 ? `+%${pct}` : `−%${-pct}`;
}

function dirOf(next: number, cur: number, higherIsBetter: boolean): 1 | -1 | 0 {
  if (Math.abs(next - cur) < 1e-6) return 0;
  return (next > cur) === higherIsBetter ? 1 : -1;
}

/** Elindeki (`cur`) ile yeni (`next`) silah: saldırı gücü oyuncunun bugünkü saldırısı. */
export function compareWeapons(cls: PlayerClass, attack: number, cur: WeaponDef, next: WeaponDef): WeaponCompare {
  const base = CLASS_STATS[cls];
  const hitCur = Math.max(1, Math.floor(attack * cur.damageMult));
  const hitNext = Math.max(1, Math.floor(attack * next.damageMult));
  const dpsCur = weaponDps(cur, attack, base.attackCooldown);
  const dpsNext = weaponDps(next, attack, base.attackCooldown);
  const cdCur = (base.attackCooldown * cur.cooldownMult) / 1000;
  const cdNext = (base.attackCooldown * next.cooldownMult) / 1000;
  const rangeCur = base.attackRange * cur.rangeMult;
  const rangeNext = base.attackRange * next.rangeMult;
  const dpsPct = Math.round(((dpsNext - dpsCur) / Math.max(0.01, dpsCur)) * 100);
  const upgrade = isWeaponUpgrade(next, cur);
  const specialChanged = next.special !== cur.special;
  const specialText = next.special !== 'none' ? WEAPON_SPECIAL_LABEL[next.special] : `${WEAPON_SPECIAL_LABEL[cur.special]} Yok`;
  const rows: CompareRow[] = [
    { label: 'Hasar', cur: `${hitCur}`, next: `${hitNext}`, dir: dirOf(hitNext, hitCur, true) },
    { label: 'Saniyede Hasar', cur: fmt1(dpsCur), next: fmt1(dpsNext), dir: dirOf(dpsNext, dpsCur, true) },
    { label: 'Bekleme', cur: fmt2(cdCur), next: fmt2(cdNext), unit: 'sn', dir: dirOf(cdNext, cdCur, false) },
    { label: 'Menzil', cur: fmt1(rangeCur), next: fmt1(rangeNext), unit: 'karo', dir: dirOf(rangeNext, rangeCur, true) },
    {
      label: 'Özel',
      cur: WEAPON_SPECIAL_LABEL[cur.special],
      next: WEAPON_SPECIAL_LABEL[next.special],
      dir: next.special === cur.special ? 0 : next.special === 'none' ? -1 : 1,
    },
  ];
  return {
    upgrade,
    dpsPct,
    verdict: upgrade ? 'Daha Güçlü' : 'Daha Zayıf',
    // The special leads when it is why a weapon with less raw damage per second still wins (rarity).
    detail: specialChanged
      ? `${specialText} · Saniyede Hasar ${signedPct(dpsPct)}`
      : `Saniyede Hasar ${signedPct(dpsPct)}`,
    short: `${signedPct(dpsPct)} hasar`,
    rows,
  };
}
