'use client';

import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { ACTS, DEFAULT_MODE, floorLabel, floorLore, floorProgress, themeFloorOf } from '../../../shared/types';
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
    'Kral Karanmir halkını korumak istedi. Ama bedeli çok ağır oldu.',
    'Canavarlar bir zamanlar Zephara\'nın vatandaşlarıydı.',
    'Kapılar ancak tüm düşmanlar temizlenince açılır — eski güvenlik sistemi hâlâ çalışıyor.',
    'Takım halinde hareket et — yalnız kalanı Zephara yutar.',
    'Sandıklar eski sakinlerin eşyalarını içeriyor.',
    'Her katta tehlike büyüyor — hazırlıklı ol.',
    'Merdiveni bulmak için tüm odaları temizle.',
  ],
  1: [
    'Yıkık Kapılar — Zephara\'nın çökmüş girişi. Haşereler her yerde.',
    'Fareler sürü halinde saldırır — bölüp avla.',
    'Balçıklar eski lağım sisteminin kalıntıları.',
    'Bu kat Zephara\'nın dış halkası — gerçek şehir aşağıda.',
  ],
  2: [
    'Sessiz Sokaklar — Evlerin kapıları hâlâ açık, sahipleri çoktan gitti.',
    'İskeletler eski muhafızların kalıntıları — hâlâ nöbet tutuyorlar.',
    'Örümcekler Zephara\'nın dokumacılarıydı bir zamanlar.',
    'Yarasalar keşif birliğinin son kalıntıları.',
  ],
  3: [
    'Demircinin Ocağı — Çekiç sesleri kesileli çok olmuş, ama ocak hâlâ sıcak.',
    'Goblinler işçi kastının yozlaşmış torunları.',
    'Mantarlar zehir saçıyor — mesafe koru.',
    'Ocak Muhafızı bekliyor — yer sarsıntısı önce zeminde görünür.',
  ],
  4: [
    'Terkedilmiş Pazar — Eski ticaret merkezi. Tezgahlar devrilmiş.',
    'Gölgeler hareket ediyor — tuzaklara dikkat et.',
    'Pazarın altında daha karanlık bir şey var.',
    'Zephara\'nın tüccarları bir zamanlar zenginlik içindeydi.',
  ],
  5: [
    'Dokuyucunun Evi — Selvira\'nın karantina hattı. Boss katı!',
    'Selvira ağ fırlatır — ağ hattına girersen yavaşlarsın, hareket etmeyi bırakma.',
    'Yavru örümcekleri önce temizle, sonra Selvira\'ya odaklan.',
    'Ağlar duvar değil, mühür. Selvira aşağıyı yukarıdan ayırmakla görevliydi.',
  ],
  6: [
    'Yıkık Kütüphane — Zephara\'nın bilgi merkezi. Kitaplar çürümüş ama ruhlar hâlâ okuyor.',
    'Hayaletler duvarlardan geçer — arkana dikkat et.',
    'Eski yazıtlar Karanmir\'in ritüelini anlatıyor. Bir zamanlar iyi bir kraldı.',
    'Kütüphanedeki sandıklar değerli loot içerir.',
  ],
  7: [
    'Taş Bahçeler — Petrified bitki kalıntıları ve gargoiller.',
    'Gargoiller taş gibi dayanıklı — savaşçı önde gitsin.',
    'Fantom düşmanlar görünmez olabilir — dikkatli ol.',
    'Zephara\'nın bahçeleri bir zamanlar şehrin gururuydu.',
  ],
  8: [
    'Lav Nehirleri — Magma arasında yürü, lav balçıklarına dikkat.',
    'Lav balçıkları patlayınca alan hasarı verir — mesafe koru.',
    'Karanlık şövalyeler en güçlü düşmanlar — birlikte saldırın.',
    'Sıcaklık arttıkça Karanmir\'in gücü de artıyor.',
  ],
  9: [
    'Ruhlar Tapınağı — Son normal kat. En güçlü düşmanlar burada.',
    'Tüm canavar türleri burada — stratejik ol.',
    'İksir biriktir, final boss savaşına hazırlan.',
    'Tapınağın altında Taht Salonu var. Dönüşü yok.',
  ],
  10: [
    'Taht Salonu — Kral Karanmir\'in son sığınağı.',
    'Karanmir minyon çağırır — önce onları temizle.',
    'Kralın charge saldırısından kaç — çok hasar verir.',
    'Karanmir bir zamanlar halkını seven bir kraldı. Şimdi sadece acı var.',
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
        {floor ? (
          <>
            <p className="text-[16px] font-semibold text-[color:var(--gu-torch)]">{act.roman} · {act.name}</p>
            <h1 className="gu-title gu-title--xl">{floorName ?? `Kat ${floor}`}</h1>
            <div className="gu-pips" role="img" aria-label={floorLabel(mode, floor)}>
              {Array.from({ length: progress.total }, (_, i) => (
                <span key={i} className="gu-pip" data-s={i + 1 < progress.step ? 'done' : i + 1 === progress.step ? 'here' : undefined} />
              ))}
            </div>
          </>
        ) : (
          <Icon name="door" size={44} color="var(--gu-torch)" />
        )}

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
