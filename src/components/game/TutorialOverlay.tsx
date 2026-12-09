'use client';

import { useState, useEffect, useCallback, useId, useRef, type CSSProperties, type ReactNode } from 'react';
import { CLASS_ORDER, CLASS_ROLES, CLASS_SKILLS, CLASS_STATS, STORY_BOSS_FLOORS, STORY_FLOORS, ULTIMATE_UNLOCK_LEVEL } from '../../../shared/types';
import { BoundKey, Button, KeyHint, Modal, Panel, Icon, CLASS_ICON, type IconName } from './ui';
import { movementKeys } from '@/game/input/keybindings';
import { useKeyBindings } from '@/hooks/useKeyBinding';

const AUTO_SKIP_MS = 30_000;
/** "3, 5, 7, 8 ve 10" — from shared/modes.ts, not typed here. */
const BOSS_FLOORS_TEXT = `${STORY_BOSS_FLOORS.slice(0, -1).join(', ')} ve ${STORY_BOSS_FLOORS[STORY_BOSS_FLOORS.length - 1]}`;

type TutorialOverlayProps = {
  onComplete: () => void;
  /** Shown on the class-select screen, before the run: the last button reads "Tamam" and nothing auto-closes it. */
  beforeRun?: boolean;
};

function Row({ icon, color = 'var(--gu-torch)', title, children }: { icon: IconName; color?: string; title: ReactNode; children: ReactNode }) {
  return (
    <li className="tut-row flex gap-3">
      <span className="gu-avatar tut-icon" style={{ ['--c' as string]: color } as CSSProperties}>
        <Icon name={icon} size={24} />
      </span>
      <div className="min-w-0">
        <p className="tut-row-title flex flex-wrap items-center gap-x-1 text-[15.5px] font-semibold">{title}</p>
        <p className="gu-text tut-row-text">{children}</p>
      </div>
    </li>
  );
}

function SlideControls({ touch }: { touch: boolean }) {
  const binds = useKeyBindings();
  if (touch) {
    return (
      <ul className="tut-grid grid gap-4 sm:grid-cols-2">
        <Row icon="boot" title="Yürü">Ekranın sol yarısına dokun ve sürükle; çubuk parmağının altında belirir.</Row>
        <Row icon="sword" color="var(--gu-danger-hi)" title="Saldır">Sağ alttaki büyük düğme. Basılı tutup sürüklersen nişanı sen alırsın. Üçüncü vuruş sınıfının Bitiriş'idir; ara vermeden vurdukça Kombo büyür, hasarın artar.</Row>
        <Row icon="spark" color="var(--gu-ember)" title="Yetenek">Sınıfına özel güç. Bekleme süresi düğmenin üstünde döner.</Row>
        <Row icon="spark" color="#7fb4ff" title="İkinci Yetenek">Saldırı sütununun en üstündeki mavi düğme. Mana harcar, kendi bekleme süresi vardır.</Row>
        <Row icon="star" color="var(--gu-gold)" title="Ulti">{ULTIMATE_UNLOCK_LEVEL}. seviyede açılır; hazır olduğunda yetenek düğmesinin üstünde belirir.</Row>
        <Row icon="dash" color="#6fd6e6" title="Takla">Kısa bir atılış; o sırada hasar almazsın. Darbe inerken atılırsan Kusursuz Kaçış: çevre yavaşlar, sıradaki Bitiriş kritik olur. Taklanın sonu saldırıyı bekletmez.</Row>
        <Row icon="chest" color="var(--gu-gold)" title="Etkileşim">Merdiven, sunak ya da yerdeki arkadaşının yanında düğme kendiliğinden çıkar. Sandık yanına gelince açılır.</Row>
        <Row icon="map" title="Harita ve Menü">Sağ üstteki haritaya dokun, büyüsün. Çark düğmesi oyunu durdurur.</Row>
      </ul>
    );
  }
  return (
    <ul className="tut-grid grid gap-4 sm:grid-cols-2">
      <Row icon="boot" title={<>Yürü {movementKeys(binds).map((k) => <KeyHint key={k}>{k}</KeyHint>)}</>}>Kahraman hep aynı hızla yürür.</Row>
      <Row icon="sword" color="var(--gu-danger-hi)" title={<>Saldır <BoundKey action="attack" /></>}>Sol tık da olur. Fareyle nişan alırsın; almazsan en yakın düşmana vurur. Üçüncü vuruş sınıfının Bitiriş'idir; ara vermeden vurdukça Kombo büyür, hasarın artar.</Row>
      <Row icon="spark" color="var(--gu-ember)" title={<>Yetenek <BoundKey action="ability" /></>}>Sınıfına özel güç; bekleme süresi alttaki çubukta görünür.</Row>
      <Row icon="spark" color="#7fb4ff" title={<>İkinci Yetenek <BoundKey action="skill2" /></>}>Sağ tık da olur. Mana harcar, kendi bekleme süresi vardır.</Row>
      <Row icon="star" color="var(--gu-gold)" title={<>Ulti <BoundKey action="ultimate" /></>}>{ULTIMATE_UNLOCK_LEVEL}. seviyede açılır. Sınıfının en güçlü hamlesi.</Row>
      <Row icon="dash" color="#6fd6e6" title={<>Takla <BoundKey action="dodge" /></>}>Kısa bir atılış; o sırada hasar almazsın. Darbe inerken atılırsan Kusursuz Kaçış: çevre yavaşlar, sıradaki Bitiriş kritik olur. Taklanın sonu saldırıyı bekletmez.</Row>
      <Row icon="chest" color="var(--gu-gold)" title={<>Etkileşim <BoundKey action="interact" /> Kaldır <BoundKey action="revive" /></>}>Merdivenden in, sandık yanına gelince kendiliğinden açılır. Düşen arkadaşının yanında kaldırma tuşunu basılı tut.</Row>
      <Row icon="map" title={<>Harita <BoundKey action="map" /> Karakter <KeyHint>Tab</KeyHint></>}><strong>Esc</strong> oyunu durdurur ve ayarları açar.</Row>
    </ul>
  );
}

function SlideDungeon() {
  return (
    <ul className="tut-grid grid gap-4 sm:grid-cols-2">
      <Row icon="skull" color="var(--gu-danger-hi)" title="Odayı Temizle">Bir odaya girince kapılar mühürlenir; canavarlar bitince açılır.</Row>
      <Row icon="stairs" color="#9fe0ff" title="Merdiveni Bul">Odalar temizlenince merdiven açılır. {STORY_FLOORS} kat aşağıda Kral Karanmir bekliyor.</Row>
      <Row icon="map" title="Haritaya Bak">Harita gezdikçe açılır. Turuncu yanıp sönen yerler, henüz girmediğin geçitlerdir.</Row>
      <Row icon="coin" color="var(--gu-gold)" title="Altın Biriktir">Kat aralarında Tüccar Arin iksir ve kalıcı yükseltme satar.</Row>
      <Row icon="flame" color="var(--gu-gold)" title="Sunak ve Meydan">Sunakta üç kutsamadan birini alırsın. Mangalı yakarsan üç dalga gelir, ödülü büyüktür.</Row>
      <Row icon="crown" color="var(--gu-danger-hi)" title="Bosslar">{BOSS_FLOORS_TEXT}. katlarda. Yerdeki kırmızı alan, darbenin düşeceği yerdir.</Row>
    </ul>
  );
}

function SlideClasses() {
  return (
    <ul className="tut-grid grid gap-3 sm:grid-cols-2">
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
export function TutorialOverlay({ onComplete, beforeRun = false }: TutorialOverlayProps) {
  const [index, setIndex] = useState(0);
  const [touch, setTouch] = useState(false);
  const titleId = useId();
  const last = index === SLIDES.length - 1;
  // Short screens (phone held sideways) scroll the page body: a fade and a
  // "Devamı aşağıda" cue say that more is below until the end is reached.
  const bodyRef = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  const measure = useCallback(() => {
    const el = bodyRef.current;
    if (el) setMore(el.scrollHeight - el.scrollTop - el.clientHeight > 6);
  }, []);

  useEffect(() => {
    setTouch(window.matchMedia?.('(pointer: coarse)').matches ?? false);
  }, []);

  useEffect(() => {
    measure();
    // The page pops in (gu-pop); measure again once it has its final size.
    const t = window.setTimeout(measure, 260);
    window.addEventListener('resize', measure);
    return () => { window.clearTimeout(t); window.removeEventListener('resize', measure); };
  }, [index, touch, measure]);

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

  // Nobody is held on this screen during a run: it closes itself if left alone.
  // Before the run (class select) nothing is waiting on it, so it stays.
  useEffect(() => {
    if (beforeRun) return;
    const timer = setTimeout(onComplete, AUTO_SKIP_MS);
    return () => clearTimeout(timer);
  }, [onComplete, beforeRun]);

  const slide = SLIDES[index];

  return (
    <Modal open onClose={onComplete} labelledBy={titleId} width={860} z={85} className="tut">
      <Panel size="lg" className="tut-panel flex max-h-[calc(100dvh-32px)] flex-col">
        <header className="tut-head flex flex-none flex-wrap items-end justify-between gap-3 p-4 pb-3 sm:p-6 sm:pb-4">
          <div className="min-w-0">
            <h2 id={titleId} className="gu-title gu-title--md tut-title">{slide.title}</h2>
            <p className="gu-lede tut-lede mt-1 text-[15.5px]">{index === 0 && touch ? 'Sol başparmak yürütür, sağ başparmak dövüşür.' : slide.lede}</p>
          </div>
          <Button variant="quiet" size="sm" onClick={onComplete}>Geç</Button>
        </header>

        <div className="tut-body-wrap relative flex min-h-0 flex-1 flex-col" data-more={more ? '' : undefined}>
          <div key={index} ref={bodyRef} onScroll={measure} className="tut-body gu-pop min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-1 sm:px-6">
            {index === 0 && <SlideControls touch={touch} />}
            {index === 1 && <SlideDungeon />}
            {index === 2 && <SlideClasses />}
          </div>
          {more && (
            <button
              type="button"
              className="tut-more"
              onClick={() => { const el = bodyRef.current; el?.scrollBy({ top: el.clientHeight * 0.8, behavior: 'smooth' }); }}
            >
              <Icon name="down" size={14} /> Devamı aşağıda
            </button>
          )}
        </div>

        <footer className="tut-foot flex flex-none items-center justify-between gap-3 border-t border-[color:var(--gu-line)] p-4 sm:px-6">
          <Button variant="stone" onClick={goPrev} disabled={index === 0}>Geri</Button>
          <div className="gu-pips" role="img" aria-label={`${SLIDES.length} sayfadan ${index + 1}.`}>
            {SLIDES.map((s, i) => (
              <span key={s.title} className="gu-pip" data-s={i === index ? 'here' : i < index ? 'done' : undefined} />
            ))}
          </div>
          <Button variant="ember" onClick={goNext}>{last ? (beforeRun ? 'Tamam' : 'Zindana Gir') : 'İleri'}</Button>
        </footer>
      </Panel>
    </Modal>
  );
}
