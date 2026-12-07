'use client';

import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { ACTS, BOSS_LORE, DEFAULT_MODE, floorLabel, floorLore, floorProgress, themeFloorOf } from '../../../shared/types';
import type { GameModeId } from '../../../shared/types';
import { ScreenAtmosphere } from '@/components/fx/ScreenAtmosphere';
import { Chip, Panel, Icon } from './ui';

type LoadingScreenProps = {
  message: string;
  subMessage?: string;
  floor?: number;
  mode?: GameModeId;
};

const GAME_TIPS: Record<number, readonly string[]> = {
  0: [
    'Zephara bir zamanlar yerin altındaki en görkemli şehirdi.',
    'Kral Karanmir ateşi sönmesin diye kendi canına bağladı. Bedelini şehir ödedi.',
    'Canavarlar bir zamanlar Zephara\'nın vatandaşlarıydı.',
    'Kapılar ancak odadaki bütün düşmanlar ölünce açılır; şehrin eski mühürleri hâlâ çalışıyor.',
    'Takımdan kopma, yalnız kalanı Zephara yutar.',
    'Sandıklarda şehrin eski sakinlerinden kalanlar var.',
    'Her kat bir öncekinden tehlikeli, hazırlıklı in.',
    'Merdiveni bulmak için tüm odaları temizle.',
  ],
  1: [
    'Yıkık Kapılar: Zephara\'nın çökmüş girişi. Haşereler her yerde.',
    'Sıçanlar sürüyle saldırır; onları bölüp tek tek avla.',
    'Balçıklar eski lağımlardan kalma.',
    'Burası Zephara\'nın dış halkası, asıl şehir aşağıda.',
  ],
  2: [
    'Sessiz Sokaklar: Evlerin kapıları hâlâ açık, sahipleri çoktan gitmiş.',
    'İskeletler şehrin eski muhafızları, hâlâ nöbet tutuyorlar.',
    'Örümcekler bir zamanlar Zephara\'nın dokumacılarıydı.',
    'Yarasalar, aşağı inen keşif birliğinden geriye kalanlar.',
  ],
  3: [
    'Demircinin Ocağı: Çekiç sesleri kesileli çok olmuş, ama ocak hâlâ sıcak.',
    'Goblinler, şehrin işçilerinin yozlaşmış torunları.',
    'Mantarlar zehir saçar, yanlarına fazla yaklaşma.',
    `${BOSS_LORE.boss_forge_guardian.name} bekliyor. Yer sarsıntısı vurmadan önce zeminde belirir.`,
  ],
  4: [
    'Terk Edilmiş Pazar: Şehrin eski çarşısı. Tezgâhlar devrilmiş.',
    'Gölgeler kıpırdıyor, tuzaklara dikkat et.',
    'Pazarın altında daha karanlık bir şey var.',
    'Zephara\'nın tüccarları bir zamanlar zenginlik içindeydi.',
  ],
  5: [
    'Dokuyucunun Evi: Selvira\'nın karantina hattı. Boss katı!',
    'Selvira ağ fırlatır. Ağa basarsan yavaşlarsın, durmadan hareket et.',
    'Yavru örümcekleri önce temizle, sonra Selvira\'ya odaklan.',
    'Ağlar duvar değil, mühür. Selvira aşağıyı yukarıdan ayırmakla görevliydi.',
  ],
  6: [
    'Yıkık Kütüphane: Zephara\'nın bütün bilgisi burada. Kitaplar çürümüş ama ruhlar hâlâ okuyor.',
    'Hayaletler duvarlardan geçer, arkanı kolla.',
    'Eski yazıtlar Karanmir\'in ritüelini anlatıyor. Bir zamanlar iyi bir kraldı.',
    'Kütüphanedeki sandıklardan değerli ganimet çıkar.',
  ],
  7: [
    'Taş Bahçeler: Taşa dönmüş bitkiler ve gargoyle\'lar.',
    'Gargoyller taş gibi dayanıklı, Savaşçı önde gitsin.',
    'Yitik ruhlar bir anda görünmez olabilir, gözünü dört aç.',
    'Zephara\'nın bahçeleri bir zamanlar şehrin gururuydu.',
  ],
  8: [
    'Lav Nehirleri: Magmanın arasından geç; yolun ucunda kralın oğlu nöbette.',
    'Lav balçıkları patlayınca çevresini yakar, uzak dur.',
    'Kara Şövalyeler katın en güçlü düşmanları, birlikte saldırın.',
    'Sıcaklık arttıkça Karanmir\'in gücü de artıyor.',
  ],
  9: [
    'Ruhlar Tapınağı: Kraldan önceki son kat. En güçlü düşmanlar burada.',
    'Burada her türden canavar var, acele etme.',
    'İksir biriktir, final boss savaşına hazırlan.',
    'Tapınağın altında Taht Salonu var. Dönüşü yok.',
  ],
  10: [
    'Taht Salonu: Kral Karanmir\'in son sığınağı.',
    'Karanmir yardakçılarını çağırır, önce onları temizle.',
    'Kral hücuma kalkınca yolundan çekil, ağır vurur.',
    'Karanmir bir zamanlar halkını seven bir kraldı. Şimdi geriye yalnızca acı kaldı.',
  ],
} as const;

const TIP_ROTATE_MS = 4200;

/** Short hold between phases: where you are going, and one line worth reading. */
export function LoadingScreen({ message, subMessage, floor, mode = DEFAULT_MODE }: LoadingScreenProps) {
  // themeFloorOf: past floor 10 (Sonsuz Derinlik) the floors repeat their theme.
  const themeFloor = floor ? themeFloorOf(floor) : 0;
  const floorTips = GAME_TIPS[themeFloor] ?? GAME_TIPS[0];
  // Random start chosen after mount so server and client agree on first paint.
  const [tipIndex, setTipIndex] = useState(0);
  useEffect(() => {
    setTipIndex(Math.floor(Math.random() * floorTips.length));
    const id = window.setInterval(() => setTipIndex((i) => (i + 1) % floorTips.length), TIP_ROTATE_MS);
    return () => window.clearInterval(id);
  }, [floorTips]);

  // Names come from shared/lore.ts so this screen can't drift from the rest.
  const act = ACTS.find((a) => a.floors.includes(themeFloor || 1)) ?? ACTS[0];
  const floorName = floor ? floorLore(floor).name : undefined;
  const progress = floorProgress(mode, floor ?? 1);
  const tip = floorTips[tipIndex % floorTips.length];

  return (
    <motion.div
      className="gu fixed inset-0 z-[90] flex flex-col items-center justify-center overflow-hidden px-5 py-8 text-center"
      style={{ background: 'radial-gradient(ellipse 60% 45% at 50% 45%, rgba(255, 140, 60, 0.07), transparent 70%), #0b0a0c' }}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.35 } }}
      transition={{ duration: 0.25 }}
      role="status"
      aria-live="polite"
    >
      <div className="pointer-events-none absolute inset-0" aria-hidden>
        <ScreenAtmosphere tone="ember" torches={false} density={0.35} />
      </div>

      <div className="relative flex w-full max-w-[620px] flex-col items-center gap-4">
        <div className="gu-descent" aria-hidden>
          <span className="gu-descent-stairs" />
          <span className="gu-descent-glow" />
        </div>
        {floor ? (
          <>
            <motion.p
              className="text-[16px] font-semibold text-[color:var(--gu-torch)]"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.1 }}
            >
              {act.roman} · {act.name}
            </motion.p>
            <motion.h1
              className="gu-title gu-title--xl"
              initial={{ opacity: 0, y: 10, filter: 'blur(6px)' }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              transition={{ duration: 0.7, delay: 0.2, ease: [0.22, 1, 0.36, 1] }}
            >
              {floorName ?? `Kat ${floor}`}
            </motion.h1>
            <div className="gu-pips" role="img" aria-label={floorLabel(mode, floor)}>
              {Array.from({ length: progress.total }, (_, i) => (
                <span key={i} className="gu-pip" data-s={i + 1 < progress.step ? 'done' : i + 1 === progress.step ? 'here' : undefined} />
              ))}
            </div>
          </>
        ) : null}

        <p className="flex items-center gap-3 text-[17px] font-semibold">
          {message}
          <span className="gu-dots" aria-hidden><i /><i /><i /></span>
        </p>
        {subMessage && <p className="gu-text">{subMessage}</p>}

        <Panel className="mt-3 w-full px-4 py-3.5 text-left">
          <Chip color="var(--gu-gold)"><Icon name="book" size={16} />Zephara&apos;dan</Chip>
          <p key={tip} className="gu-pop mt-2 min-h-[3em] text-[15.5px] leading-snug text-[color:var(--gu-parch)]">{tip}</p>
        </Panel>
      </div>
    </motion.div>
  );
}
