'use client';

import { useState, useEffect, useCallback, useId, type CSSProperties, type ReactNode } from 'react';
import { CLASS_ORDER, CLASS_ROLES, CLASS_SKILLS, CLASS_STATS, STORY_BOSS_FLOORS, STORY_FLOORS } from '../../../shared/types';
import { Button, KeyHint, Modal, Panel, Icon, CLASS_ICON, type IconName } from './ui';

const AUTO_SKIP_MS = 30_000;
/** "3, 5, 7, 8 ve 10" — from shared/modes.ts, not typed here. */
const BOSS_FLOORS_TEXT = `${STORY_BOSS_FLOORS.slice(0, -1).join(', ')} ve ${STORY_BOSS_FLOORS[STORY_BOSS_FLOORS.length - 1]}`;

type TutorialOverlayProps = {
  onComplete: () => void;
};

function Row({ icon, color = 'var(--gu-torch)', title, children }: { icon: IconName; color?: string; title: ReactNode; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="gu-avatar" style={{ ['--c' as string]: color, width: 40, height: 40 } as CSSProperties}>
        <Icon name={icon} size={24} />
      </span>
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-x-1 text-[15.5px] font-semibold">{title}</p>
        <p className="gu-text">{children}</p>
      </div>
    </li>
  );
}

function SlideControls({ touch }: { touch: boolean }) {
  if (touch) {
    return (
      <ul className="grid gap-4 sm:grid-cols-2">
        <Row icon="boot" title="Yürü">Ekranın sol yarısına dokun ve sürükle; çubuk parmağının altında belirir.</Row>
        <Row icon="sword" color="var(--gu-danger-hi)" title="Saldır">Sağ alttaki büyük düğme. Basılı tutup sürüklersen nişanı sen alırsın. Üçüncü vuruş sınıfının Bitiriş'idir; ara vermeden vurdukça Ritim hasarı artırır.</Row>
        <Row icon="spark" color="var(--gu-ember)" title="Yetenek">Sınıfına özel güç. Bekleme süresi düğmenin üstünde döner.</Row>
        <Row icon="spark" color="#7fb4ff" title="İkinci Yetenek">Saldırı sütununun en üstündeki mavi düğme. Mana harcar, kendi bekleme süresi vardır.</Row>
        <Row icon="star" color="var(--gu-gold)" title="Ulti">5. seviyede açılır; hazır olduğunda yetenek düğmesinin üstünde belirir.</Row>
        <Row icon="dash" color="#6fd6e6" title="Takla">Kısa bir atılış; o sırada hasar almazsın. Darbe inerken atılırsan Kusursuz Kaçış: çevre yavaşlar, sıradaki Bitiriş kritik olur. Taklanın sonu saldırıyı bekletmez.</Row>
        <Row icon="chest" color="var(--gu-gold)" title="Etkileşim">Sandık, merdiven ya da yerdeki arkadaşının yanında düğme kendiliğinden çıkar.</Row>
        <Row icon="map" title="Harita ve Menü">Sağ üstteki haritaya dokun, büyüsün. Çark düğmesi oyunu durdurur.</Row>
      </ul>
    );
  }
  return (
    <ul className="grid gap-4 sm:grid-cols-2">
      <Row icon="boot" title={<>Yürü <KeyHint>W</KeyHint><KeyHint>A</KeyHint><KeyHint>S</KeyHint><KeyHint>D</KeyHint></>}>Koşmak için <strong>Shift</strong> tuşunu basılı tut.</Row>
      <Row icon="sword" color="var(--gu-danger-hi)" title={<>Saldır <KeyHint>Boşluk</KeyHint></>}>Sol tık da olur. Fareyle nişan alırsın; almazsan en yakın düşmana vurur. Üçüncü vuruş sınıfının Bitiriş'idir; ara vermeden vurdukça Ritim hasarı artırır.</Row>
      <Row icon="spark" color="var(--gu-ember)" title={<>Yetenek <KeyHint>E</KeyHint></>}>Sınıfına özel güç; bekleme süresi alttaki çubukta görünür.</Row>
      <Row icon="spark" color="#7fb4ff" title={<>İkinci Yetenek <KeyHint>C</KeyHint></>}>Sağ tık da olur. Mana harcar, kendi bekleme süresi vardır.</Row>
      <Row icon="star" color="var(--gu-gold)" title={<>Ulti <KeyHint>F</KeyHint></>}>5. seviyede açılır. Sınıfının en güçlü hamlesi.</Row>
      <Row icon="dash" color="#6fd6e6" title={<>Takla <KeyHint>Q</KeyHint></>}>Kısa bir atılış; o sırada hasar almazsın. Darbe inerken atılırsan Kusursuz Kaçış: çevre yavaşlar, sıradaki Bitiriş kritik olur. Taklanın sonu saldırıyı bekletmez.</Row>
      <Row icon="chest" color="var(--gu-gold)" title={<>Etkileşim <KeyHint>R</KeyHint></>}>Sandık aç, merdivenden in, yere düşen arkadaşını kaldır.</Row>
      <Row icon="map" title={<>Harita <KeyHint>M</KeyHint> Karakter <KeyHint>Tab</KeyHint></>}><strong>Esc</strong> oyunu durdurur ve ayarları açar.</Row>
    </ul>
  );
}

function SlideDungeon() {
  return (
    <ul className="grid gap-4 sm:grid-cols-2">
      <Row icon="skull" color="var(--gu-danger-hi)" title="Odayı Temizle">Bir odaya girince kapılar mühürlenir; canavarlar bitince açılır.</Row>
      <Row icon="stairs" color="#9fe0ff" title="Merdiveni Bul">Odalar temizlenince merdiven açılır. {STORY_FLOORS} kat aşağıda Kral Karanmir bekliyor.</Row>
      <Row icon="map" title="Haritaya Bak">Harita gezdikçe açılır. Turuncu yanıp sönen yerler, henüz girmediğin geçitlerdir.</Row>
      <Row icon="coin" color="var(--gu-gold)" title="Altın Biriktir">Kat aralarında Vezneci Arin iksir ve kalıcı yükseltme satar.</Row>
      <Row icon="flame" color="var(--gu-gold)" title="Sunak ve Meydan">Sunakta üç kutsamadan birini alırsın. Mangalı yakarsan üç dalga gelir, ödülü büyüktür.</Row>
      <Row icon="crown" color="var(--gu-danger-hi)" title="Bosslar">{BOSS_FLOORS_TEXT}. katlarda. Yerdeki kırmızı alan, darbenin düşeceği yerdir.</Row>
    </ul>
  );
}

function SlideClasses() {
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {CLASS_ORDER.map((key) => {
        const stats = CLASS_STATS[key];
        return (
          <Row key={key} icon={CLASS_ICON[key]} color={stats.color} title={<><span style={{ color: stats.color }}>{stats.label}</span><span className="ml-1 text-[13.5px] font-medium text-[color:var(--gu-mute)]">{CLASS_ROLES[key]}</span></>}>
            {CLASS_SKILLS[key].tagline}
            <span className="mt-1 block text-[13.5px] text-[color:var(--gu-parch)]">
              {CLASS_SKILLS[key].ability.name} (E) · {CLASS_SKILLS[key].secondary.name} (C)
            </span>
            <span className="block text-[13.5px]">Pasif: {CLASS_SKILLS[key].passive.name}</span>
          </Row>
        );
      })}
    </ul>
  );
}

const SLIDES = [
  { title: 'Temel Kontroller', lede: 'Dört tuş ve bir fare yeter.' },
  { title: 'Zindan Nasıl İşler', lede: 'Oda oda temizle, kat kat in.' },
  { title: 'Altı Sınıf, Altı İş', lede: 'Takımda herkesin bir işi var.' },
] as const;

/** First-run tutorial: three short pages, skippable at any point. */
export function TutorialOverlay({ onComplete }: TutorialOverlayProps) {
  const [index, setIndex] = useState(0);
  const [touch, setTouch] = useState(false);
  const titleId = useId();
  const last = index === SLIDES.length - 1;

  useEffect(() => {
    setTouch(window.matchMedia?.('(pointer: coarse)').matches ?? false);
  }, []);

  const goNext = useCallback(() => {
    setIndex((i) => {
      if (i >= SLIDES.length - 1) { window.setTimeout(onComplete, 0); return i; }
      return i + 1;
    });
  }, [onComplete]);
  const goPrev = useCallback(() => setIndex((i) => Math.max(0, i - 1)), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') { e.preventDefault(); goNext(); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); goPrev(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goNext, goPrev]);

  // Nobody is held on this screen: it closes itself if left alone.
  useEffect(() => {
    const timer = setTimeout(onComplete, AUTO_SKIP_MS);
    return () => clearTimeout(timer);
  }, [onComplete]);

  const slide = SLIDES[index];

  return (
    <Modal open onClose={onComplete} labelledBy={titleId} width={860} z={85}>
      <Panel size="lg" className="flex max-h-[calc(100dvh-32px)] flex-col">
        <header className="flex flex-none flex-wrap items-end justify-between gap-3 p-4 pb-3 sm:p-6 sm:pb-4">
          <div className="min-w-0">
            <h2 id={titleId} className="gu-title gu-title--md">{slide.title}</h2>
            <p className="gu-lede mt-1 text-[15.5px]">{index === 0 && touch ? 'Sol başparmak yürütür, sağ başparmak dövüşür.' : slide.lede}</p>
          </div>
          <Button variant="quiet" size="sm" onClick={onComplete}>Geç</Button>
        </header>

        <div key={index} className="gu-pop min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-1 sm:px-6 md:min-h-[300px]">
          {index === 0 && <SlideControls touch={touch} />}
          {index === 1 && <SlideDungeon />}
          {index === 2 && <SlideClasses />}
        </div>

        <footer className="flex flex-none items-center justify-between gap-3 border-t border-[color:var(--gu-line)] p-4 sm:px-6">
          <Button variant="stone" onClick={goPrev} disabled={index === 0}>Geri</Button>
          <div className="gu-pips" role="img" aria-label={`${SLIDES.length} sayfadan ${index + 1}.`}>
            {SLIDES.map((s, i) => (
              <span key={s.title} className="gu-pip" data-s={i === index ? 'here' : i < index ? 'done' : undefined} />
            ))}
          </div>
          <Button variant="ember" onClick={goNext}>{last ? 'Zindana Gir' : 'İleri'}</Button>
        </footer>
      </Panel>
    </Modal>
  );
}
