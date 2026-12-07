'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useCoarsePointer } from './useCoarsePointer';
import { Button } from './ui';
import { CinemaAmbienceLayer } from '@/game/cinema/CinemaAmbience';
import { speakAs, stopNarration } from '@/game/audio/narrator';
import { CINEMA_ACTORS, CLASS_LORE, CLASS_STATS } from '../../../shared/types';
import type { CinemaActorId, CinemaAmbience, CinemaCastSlot, CinemaFilm, CinemaSpeaker, PlayerClass } from '../../../shared/types';

/**
 * Ara sahneler kısa film gibi: boyama arka plan yavaşça yaklaşır (Ken Burns)
 * ve renk tonu planın duygusunu taşır, boyama karakterler sahnede durur ve
 * konuşan öne çıkar (diğerleri kararır, odak dışı kalır), ad levhalı altyazı
 * kutusunda satır yazılır ve karakter kendi sesiyle söyler (narrator.speakAs;
 * Türkçe ses yoksa altyazı tek başına). Anlatıcı satırları kutusuz, sinema
 * altyazısı. Üstte kor, toz, kül ya da yıldız (CinemaAmbience), satırla gelen
 * parlama ve sarsıntı. Metin: shared/lore.ts (PROLOGUE_FILM, EPILOGUE_FILM).
 *
 * Tıkla / Boşluk: satırı bitir, sonra sonraki satır. Esc / düğme: filmi geç.
 */

const EASE = [0.22, 1, 0.36, 1] as const;
/** Başlık kartı (ms): ilk planın ilk satırı bundan sonra gelir. */
const TITLE_MS = 3600;
/** Plan arası karartma ve yeni planda ilk satıra kadar (ms). */
const CUT_MS = 700;
const PREROLL_MS = 1100;
/** Yazı makinesi: harf başına (ms). */
const TYPE_MS = 26;
/** Ses yoksa okuma süresi: taban + harf başına (ms). */
const READ_BASE_MS = 1500;
const READ_CHAR_MS = 52;
/** Satır söylendikten sonra bekleme ve sesin hiç bitmediği durumda üst sınır (ms). */
const HOLD_MS = 850;
const SPEECH_CAP_CHAR_MS = 130;
const AUTO_SKIP_MS = 240000;
const KEN_BURNS_S = 28;
/** Sarsıntı: kamera kısa, sönen bir titreme. */
const STAGE_MOVES = {
  still: { x: 0, y: 0 },
  shake: { x: [0, -8, 8, -6, 6, -3, 3, 0], y: [0, 4, -4, 3, -2, 1, 0, 0], transition: { duration: 0.75, ease: 'easeOut' as const } },
};

const ART = '/art/cinema';
/** Uzaktaki ışık (yıldız, küre, toz) karakterlerin arkasında; kor, kül ve ateş önünde. */
const UNDER_CAST: ReadonlySet<CinemaAmbience> = new Set<CinemaAmbience>(['stars', 'orb', 'dust']);

/** Görselin baktığı yön; sahnedeki yerine göre gerekirse aynalanır. */
const FACES_LEFT: ReadonlySet<CinemaActorId> = new Set<CinemaActorId>(['karanmir', 'morvena', 'selvira']);

/** Ad levhası rengi (kahramanlarda sınıf rengi). */
const ACCENT: Partial<Record<CinemaActorId, string>> = {
  karanmir: '#ff7a45',
  morvena: '#c49bff',
  selvira: '#7fd6e8',
  priest: '#e8c76a',
  arin: '#e0a868',
  gatekeeper: '#a7aab2',
};

const HERO_CLASSES: ReadonlySet<string> = new Set<string>(['warrior', 'mage', 'archer', 'healer', 'rogue', 'alchemist']);
const isHero = (a: CinemaActorId): a is PlayerClass => HERO_CLASSES.has(a);

type CinematicPlayerProps = {
  film: CinemaFilm;
  /** Oyuncunun kahramanı: `lead` satırları ve yuvası. */
  lead?: { cls: PlayerClass; name?: string };
  /** Seferin kahramanları: `party` yuvası (oyuncu dahil). */
  party?: readonly PlayerClass[];
  /** Son plandaki düğme. */
  finishLabel: string;
  skipLabel?: string;
  onComplete: () => void;
};

type Slot = { key: string; actor: CinemaActorId; lead: boolean; x: number; flip: boolean; back: boolean };

function actorImage(a: CinemaActorId): string {
  return `${ART}/ch_${a === 'gatekeeper' ? 'arin' : a}.webp`;
}

function slotXs(n: number): number[] {
  if (n === 1) return [50];
  if (n === 2) return [27, 73];
  if (n === 3) return [19, 50, 81];
  const out: number[] = [];
  for (let i = 0; i < n; i++) out.push(11 + (i * 78) / (n - 1));
  return out;
}

export function CinematicPlayer({ film, lead, party, finishLabel, skipLabel = 'Filmi Geç', onComplete }: CinematicPlayerProps) {
  const touch = useCoarsePointer();
  const reduced = useReducedMotion() ?? false;
  const shots = film.shots;
  const [shot, setShot] = useState(0);
  /** -1: plan açılıyor, satır yok. */
  const [line, setLine] = useState(-1);
  const [typed, setTyped] = useState(0);
  const [spoken, setSpoken] = useState(false);
  const [said, setSaid] = useState(false);
  const [fading, setFading] = useState(true);
  const [showTitle, setShowTitle] = useState(true);
  const [finished, setFinished] = useState(false);
  const [beat, setBeat] = useState<{ kind: 'flash' | 'shake'; n: number } | null>(null);
  const lineStart = useRef(0);
  const doneRef = useRef(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const ambRef = useRef<CinemaAmbienceLayer | null>(null);

  const leadCls: PlayerClass = lead?.cls ?? party?.[0] ?? 'warrior';
  const partyList = useMemo(() => {
    const seen = new Set<PlayerClass>();
    const out: PlayerClass[] = [];
    for (const c of [leadCls, ...(party ?? [])]) if (!seen.has(c) && out.length < 4) { seen.add(c); out.push(c); }
    return out;
  }, [leadCls, party]);

  const def = shots[shot];
  const cur = line >= 0 ? def.lines[line] : null;

  // Sahnedekiler: party ve lead burada açılır, aynı kahraman iki kez durmaz.
  const slots = useMemo<Slot[]>(() => {
    const list: Array<{ actor: CinemaActorId; lead: boolean }> = [];
    const push = (actor: CinemaActorId, isLead: boolean) => {
      if (!list.some((s) => s.actor === actor)) list.push({ actor, lead: isLead });
    };
    const expand = (c: CinemaCastSlot) => {
      if (c === 'party') for (const p of partyList) push(p, p === leadCls);
      else if (c === 'lead') push(leadCls, true);
      else push(c, isHero(c) && c === leadCls && !!lead);
    };
    for (const c of def.cast) expand(c);
    const xs = slotXs(list.length);
    return list.map((s, i) => {
      const x = xs[i];
      const facesLeft = FACES_LEFT.has(s.actor);
      const wantLeft = x > 52;
      const wantRight = x < 48;
      return {
        key: `${def.id}-${s.actor}`,
        actor: s.actor,
        lead: s.lead,
        x,
        flip: (wantLeft && !facesLeft) || (wantRight && facesLeft),
        back: list.length >= 5 && i % 2 === 1,
      };
    });
  }, [def, partyList, leadCls, lead]);

  const speakerActor = (who: CinemaSpeaker): CinemaActorId | 'narrator' => (who === 'lead' ? leadCls : who);
  const speaking = cur ? speakerActor(cur.who) : null;

  const finish = useCallback(() => {
    if (doneRef.current) return;
    doneRef.current = true;
    stopNarration();
    onComplete();
  }, [onComplete]);

  // Planın geç gelenleri (Kapı Bekçisi) ilk satırlarına kadar sahnede yok.
  const visible = useCallback((a: CinemaActorId) => {
    if (!def.late?.includes(a)) return true;
    const first = def.lines.findIndex((l) => speakerActor(l.who) === a);
    return line >= first && first >= 0;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [def, line]);

  // Görselleri önden yükle: plan değişince kare boş kalmasın.
  useEffect(() => {
    const urls = new Set<string>();
    for (const s of shots) {
      urls.add(`${ART}/bg_${s.backdrop}.webp`);
      for (const c of s.cast) {
        if (c === 'party') for (const p of partyList) urls.add(actorImage(p));
        else if (c === 'lead') urls.add(actorImage(leadCls));
        else urls.add(actorImage(c));
      }
    }
    for (const u of urls) { const img = new Image(); img.decoding = 'async'; img.src = u; }
  }, [shots, partyList, leadCls]);

  // Açılış: başlık kartı, sonra ilk satır.
  useEffect(() => {
    const a = window.setTimeout(() => setFading(false), 120);
    const b = window.setTimeout(() => setShowTitle(false), TITLE_MS - 600);
    const c = window.setTimeout(() => setLine(0), TITLE_MS);
    return () => { window.clearTimeout(a); window.clearTimeout(b); window.clearTimeout(c); };
  }, []);

  // Güvenlik ağı: film oyunu sonsuza dek tutmaz.
  useEffect(() => {
    const t = window.setTimeout(finish, AUTO_SKIP_MS);
    return () => window.clearTimeout(t);
  }, [finish]);

  // Yeni satır: yaz, söyle, vuruşu çal.
  useEffect(() => {
    if (!cur) return;
    lineStart.current = performance.now();
    // Anlatıcı satırı yazılmaz, bütün olarak belirir (ortalı altyazıda yazı makinesi kayar).
    setTyped(reduced || cur.who === 'narrator' ? cur.text.length : 0);
    setSpoken(false);
    const ok = speakAs(cur.text, speakerActor(cur.who), () => setSpoken(true));
    setSaid(ok);
    if (!ok) setSpoken(true);
    if (cur.beat) {
      setBeat((b) => ({ kind: cur.beat!, n: (b?.n ?? 0) + 1 }));
      if (cur.beat === 'flash') ambRef.current?.pulse(performance.now());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shot, line]);

  // Yazı makinesi.
  useEffect(() => {
    if (!cur || typed >= cur.text.length) return;
    const id = window.setTimeout(() => setTyped((n) => Math.min(cur.text.length, n + 1)), TYPE_MS);
    return () => window.clearTimeout(id);
  }, [cur, typed]);

  const advance = useCallback(() => {
    if (doneRef.current) return;
    if (finished) { finish(); return; }
    if (!cur) return;
    if (typed < cur.text.length) { setTyped(cur.text.length); return; }
    stopNarration();
    if (line < def.lines.length - 1) { setLine(line + 1); return; }
    if (shot >= shots.length - 1) { setFinished(true); return; }
    setFading(true);
    setLine(-1);
    window.setTimeout(() => {
      if (doneRef.current) return;
      setShot((s) => s + 1);
      setFading(false);
      window.setTimeout(() => { if (!doneRef.current) setLine((l) => (l === -1 ? 0 : l)); }, PREROLL_MS);
    }, CUT_MS);
  }, [finished, finish, cur, typed, line, def, shot, shots.length]);

  // Kendiliğinden ilerleme: satır yazıldı ve söylendi (ya da okunacak kadar durdu).
  useEffect(() => {
    if (!cur || finished || typed < cur.text.length) return;
    const elapsed = performance.now() - lineStart.current;
    let wait: number;
    if (spoken) wait = said ? HOLD_MS : Math.max(HOLD_MS, READ_BASE_MS + cur.text.length * READ_CHAR_MS - elapsed);
    else wait = Math.max(HOLD_MS, cur.text.length * SPEECH_CAP_CHAR_MS + 4000 - elapsed);
    const id = window.setTimeout(advance, wait);
    return () => window.clearTimeout(id);
  }, [cur, typed, spoken, said, finished, advance]);

  // Tuşlar (yakalama evresinde: sohbet ve duraklatma menüsü görmesin).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopImmediatePropagation(); advance(); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); finish(); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [advance, finish]);

  // Atmosfer tuvali: film açıkken kendi karesi.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let layer: CinemaAmbienceLayer;
    try { layer = new CinemaAmbienceLayer(canvas); } catch { return; }
    ambRef.current = layer;
    const fit = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      layer.resize(Math.round(canvas.clientWidth * dpr), Math.round(canvas.clientHeight * dpr));
    };
    fit();
    layer.set(shots[0].ambience, performance.now());
    window.addEventListener('resize', fit);
    let raf = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (!document.hidden) layer.render(now);
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', fit); ambRef.current = null; };
  }, [shots]);
  useEffect(() => { ambRef.current?.set(def.ambience, performance.now()); }, [def]);

  useEffect(() => () => stopNarration(), []);

  const narrator = speaking === 'narrator';
  const plate = (() => {
    if (!cur || !speaking || speaking === 'narrator') return null;
    if (isHero(speaking)) {
      const named = cur.who === 'lead' && lead?.name;
      return {
        name: named ? lead!.name! : CLASS_STATS[speaking].label,
        title: named ? `${CLASS_STATS[speaking].label} · ${CLASS_LORE[speaking].epithet}` : CLASS_LORE[speaking].epithet,
        color: CLASS_STATS[speaking].color,
      };
    }
    const a = CINEMA_ACTORS[speaking];
    return { name: a.name, title: a.title, color: ACCENT[speaking] ?? '#f0c05a' };
  })();
  const text = cur ? cur.text.slice(0, typed) : '';
  const typing = !!cur && typed < cur.text.length;
  const kbDir = shot % 2 === 0 ? 1 : -1;

  return (
    <motion.div
      className="gu cin fixed inset-0 z-[96] overflow-hidden bg-black"
      data-grade={def.grade}
      initial={{ opacity: 1 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.6 } }}
      onClick={advance}
      role="dialog"
      aria-modal="true"
      aria-label={film.title}
    >
      <motion.div
        className="cin-stage"
        variants={STAGE_MOVES}
        animate={beat?.kind === 'shake' && !reduced ? 'shake' : 'still'}
        onAnimationComplete={(v) => { if (v === 'shake') setBeat(null); }}
      >
        {/* Arka plan: yavaş yaklaşma ve planın renk tonu */}
        <motion.img
          key={`bg-${def.id}`}
          src={`${ART}/bg_${def.backdrop}.webp`}
          alt=""
          aria-hidden
          className="cin-bg"
          data-grade={def.grade}
          initial={{ scale: 1.08, x: `${-1.6 * kbDir}%`, y: '0.6%' }}
          animate={reduced ? { scale: 1.08 } : { scale: 1.2, x: `${1.6 * kbDir}%`, y: '-1.2%' }}
          transition={{ duration: KEN_BURNS_S, ease: 'linear' }}
        />
        <div className="cin-grade" data-grade={def.grade} aria-hidden />

        {/* Karakterler */}
        <div className="cin-cast" data-n={slots.length}>
          <AnimatePresence>
            {slots.map((s, i) => {
              if (!visible(s.actor)) return null;
              const isSpeaker = speaking === s.actor;
              const dim = speaking && speaking !== 'narrator' && !isSpeaker;
              const fromSide = s.x < 50 ? -1 : 1;
              return (
                <motion.div
                  key={s.key}
                  className="cin-actor"
                  data-back={s.back ? '' : undefined}
                  data-silhouette={s.actor === 'gatekeeper' ? '' : undefined}
                  data-echo={def.echoes?.includes(s.actor) ? '' : undefined}
                  style={{ left: `${s.x}%`, zIndex: isSpeaker ? 20 : s.back ? 5 : 10 }}
                  initial={{ opacity: 0, x: reduced ? '-50%' : `calc(-50% + ${fromSide * 8}vw)` }}
                  animate={{
                    opacity: 1,
                    x: '-50%',
                    scale: isSpeaker ? 1.05 : s.back ? 0.88 : 0.97,
                    y: isSpeaker ? '-1.5%' : '0%',
                    filter: dim
                      ? 'brightness(0.42) saturate(0.55) blur(1.4px)'
                      : narrator ? 'brightness(0.78) saturate(0.85) blur(0px)' : 'brightness(1) saturate(1) blur(0px)',
                  }}
                  exit={{ opacity: 0, transition: { duration: 0.4 } }}
                  transition={{ duration: 0.55, ease: EASE, opacity: { duration: 0.9, delay: reduced ? 0 : 0.25 + i * 0.12 } }}
                >
                  <div className="cin-breathe" style={{ animationDelay: `${-i * 0.7}s` }}>
                    <div className={isSpeaker && typing && !reduced ? 'cin-talk' : undefined}>
                      <img
                        src={actorImage(s.actor)}
                        alt={s.actor === 'gatekeeper' ? CINEMA_ACTORS.gatekeeper.name : ''}
                        className="cin-actor-img"
                        style={s.flip ? { transform: 'scaleX(-1)' } : undefined}
                        draggable={false}
                      />
                    </div>
                  </div>
                  <span className="cin-floor-shadow" aria-hidden />
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>
      </motion.div>

      <canvas ref={canvasRef} className="cin-amb" data-under={UNDER_CAST.has(def.ambience) ? '' : undefined} aria-hidden />
      <div className="cin-vignette" aria-hidden />
      <div className="cin-grain" aria-hidden />

      {/* Letterbox */}
      <motion.div className="cin-bar cin-bar-top" aria-hidden initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ duration: 1.2, ease: EASE }} />
      <motion.div className="cin-bar cin-bar-bottom" aria-hidden initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ duration: 1.2, ease: EASE }} />

      {/* Başlık kartı */}
      <AnimatePresence>
        {showTitle && (
          <motion.div
            key="title"
            className="cin-title"
            initial={{ opacity: 0, scale: reduced ? 1 : 1.05, filter: reduced ? 'none' : 'blur(8px)' }}
            animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
            exit={{ opacity: 0, transition: { duration: 0.8 } }}
            transition={{ duration: 1.5, delay: 0.3, ease: EASE }}
          >
            <span className="cin-title-name">{film.title}</span>
            <span className="cin-title-rule" aria-hidden />
            <span className="cin-title-sub">{film.subtitle}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Yer / zaman */}
      <AnimatePresence mode="wait">
        {!showTitle && !fading && (
          <motion.p
            key={`label-${def.id}`}
            className="cin-chyron"
            initial={{ opacity: 0, x: reduced ? 0 : -12 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, transition: { duration: 0.3 } }}
            transition={{ duration: 0.8, delay: 0.2, ease: EASE }}
          >
            {def.label}
          </motion.p>
        )}
      </AnimatePresence>

      {/* Altyazı: karakter satırı ad levhalı kutuda, anlatıcı kutusuz */}
      <div className="cin-subs" aria-live="polite">
        <AnimatePresence mode="wait">
          {cur && !finished && (
            narrator ? (
              <motion.p
                key={`${def.id}-${line}`}
                className="cin-narr"
                initial={{ opacity: 0, y: reduced ? 0 : 8, filter: reduced ? 'none' : 'blur(4px)' }}
                animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                exit={{ opacity: 0, transition: { duration: 0.25 } }}
                transition={{ duration: 0.9, ease: EASE }}
              >
                {cur.text}
              </motion.p>
            ) : (
              <motion.div
                key={`${def.id}-${line}`}
                className="cin-box"
                style={{ ['--accent' as string]: plate?.color }}
                initial={{ opacity: 0, y: reduced ? 0 : 14 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, transition: { duration: 0.2 } }}
                transition={{ duration: 0.45, ease: EASE }}
              >
                {plate && (
                  <p className="cin-plate">
                    <span className="cin-plate-name">{plate.name}</span>
                    <span className="cin-plate-title">{plate.title}</span>
                  </p>
                )}
                <p className="cin-line">
                  {text}<span className="cin-ghost" aria-hidden>{cur.text.slice(typed)}</span>
                  {!typing && <span className="cin-caret" aria-hidden />}
                </p>
              </motion.div>
            )
          )}
        </AnimatePresence>
        <AnimatePresence>
          {finished && (
            <motion.div
              key="go"
              className="cin-go"
              initial={{ y: 14, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ duration: 0.5, ease: EASE }}
            >
              <Button variant="ember" size="lg" onClick={(e) => { e.stopPropagation(); finish(); }}>
                {finishLabel}
              </Button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <p className="cin-hint">{touch ? 'Dokun ve devam et' : 'Boşluk ya da tıkla ve devam et'}</p>

      <div className="cin-strip" aria-hidden>
        {shots.map((s, i) => (
          <span key={s.id} data-s={i < shot || (i === shot && finished) ? 'done' : i === shot ? 'here' : undefined}>
            {i === shot && !finished && <i style={{ transform: `scaleX(${line < 0 ? 0 : (line + (cur ? typed / Math.max(1, cur.text.length) : 0)) / def.lines.length})` }} />}
          </span>
        ))}
      </div>
      <button type="button" className="cin-skip" onClick={(e) => { e.stopPropagation(); finish(); }}>
        {skipLabel} {!touch && <span className="cin-skip-key">Esc</span>}
      </button>

      {/* Parlama */}
      <AnimatePresence>
        {beat?.kind === 'flash' && (
          <motion.div
            key={`f${beat.n}`}
            className="cin-flash"
            aria-hidden
            initial={{ opacity: 0 }}
            animate={{ opacity: [0, reduced ? 0.25 : 0.85, 0] }}
            transition={{ duration: 1.1, times: [0, 0.12, 1] }}
            onAnimationComplete={() => setBeat(null)}
          />
        )}
      </AnimatePresence>

      {/* Plan arası karartma */}
      <motion.div
        className="pointer-events-none absolute inset-0 z-40 bg-black"
        initial={{ opacity: 1 }}
        animate={{ opacity: fading ? 1 : 0 }}
        transition={{ duration: fading ? CUT_MS / 1000 : 1.1, ease: EASE }}
      />
    </motion.div>
  );
}
