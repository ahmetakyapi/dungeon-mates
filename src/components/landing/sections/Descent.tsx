'use client';

import { useEffect, useRef, type CSSProperties } from 'react';
import { motion, useMotionValueEvent, useTransform, type MotionValue } from 'framer-motion';
import { useReducedMotionSafe } from '../motion/useReducedMotionSafe';
import { Lines, Reveal, useScene, useSettle } from '../motion/Reveal';
import {
  ACTS, ACT_ROCK, ACT_WALL, BOSS_BY_FLOOR, BOSS_LORE, FINAL_BOSS, FLOOR_LORE, LAVA_TEXTURE, METERS_PER_FLOOR, STORY_FLOORS,
  curly, floorTheme, dwellers, monsterTokenUrl, spokenLines, word,
} from '../landing-data';

/**
 * The descent: ten floors, three acts, one pinned scene.
 *
 * The stage holds still while the reader scrolls and the dungeon passes
 * upward through it, in depth: the far wall drifts slowly, the rock ledges on
 * either side of the shaft pass at mid speed, and near silhouettes sweep by
 * fastest. Each act brings its own light: torches on the surface, violet
 * crystal in the depths, lava under-light and embers at the heart. A depth
 * gauge counts the metres while each floor's name and line rise into place
 * and lift away; floors with a boss show the painted boss in its own light.
 *
 * Everything that moves is a transform or an opacity on a pre-rendered layer
 * (painted CC0 textures from public/art/world, shapes drawn here as SVG); the
 * ambient loops (flame flicker, crystal pulse, embers, fog) are CSS
 * animations that only run while the scene is on screen, and only for the act
 * in view.
 *
 * Every name, line, palette and boss is read from shared/ (lore.ts,
 * palette.ts). Under reduced motion it is a plain list of floors, by act.
 */

const FLOORS = Array.from({ length: STORY_FLOORS }, (_, i) => i + 1);
const A = 0.02;
const B = 0.98;
const SLOT = (B - A) / FLOORS.length;
/** The hand-over between two floors, as a share of a floor's slot; the rest holds still. */
const FADE = SLOT * 0.24;
const slotStart = (i: number) => A + i * SLOT;

/** Hand-overs, for useSettle: the scene never comes to rest between two floors. */
const WINDOWS: ReadonlyArray<readonly [number, number]> = FLOORS.slice(1).map((_, k) => {
  const e = slotStart(k + 1);
  return [e - FADE, e] as const;
});

/**
 * Inputs for something that holds the slot [s, e]: it arrives in the second
 * half of the hand-over before s and leaves in the first half of the one
 * before e, so two floors never share the screen.
 */
function beat(s: number, e: number, first: boolean, last: boolean): number[] {
  if (first) return [e - FADE, e - FADE / 2];
  if (last) return [s - FADE / 2, s];
  return [s - FADE / 2, s, e - FADE, e - FADE / 2];
}
const lightOf = (floor: number) => floorTheme(floor).light;

// ── shapes, drawn once at module load ─────────────────────────────────────

/** Small deterministic generator, so the rock is the same on every visit. */
function rng(seed: number): () => number {
  let x = seed % 2147483647;
  if (x <= 0) x += 2147483646;
  return () => {
    x = (x * 16807) % 2147483647;
    return (x - 1) / 2147483646;
  };
}

/**
 * The inner edge of a rock wall down a tall strip (viewBox 100 × h): a ragged
 * line between `min` and `max`, with a ledge jutting out every so often.
 * `right` mirrors it onto the other side of the shaft.
 */
function rockPath(seed: number, h: number, min: number, max: number, ledgeEvery: number, right = false): string {
  const r = rng(seed);
  const pts: Array<[number, number]> = [];
  let y = 0;
  let x = min + r() * (max - min);
  pts.push([x, 0]);
  let sinceLedge = 0;
  while (y < h) {
    const dy = 10 + r() * 34;
    y = Math.min(h, y + dy);
    sinceLedge += dy;
    if (sinceLedge > ledgeEvery && y < h - 40) {
      // A ledge: out, a flat-ish top, back in under it.
      sinceLedge = 0;
      const out = Math.min(98, max + 8 + r() * 24);
      pts.push([out, y + 2 + r() * 4]);
      pts.push([out - 4 - r() * 6, y + 9 + r() * 6]);
      y += 16;
      x = min + r() * (max - min) * 0.6;
      pts.push([x, y]);
      continue;
    }
    x = Math.max(2, Math.min(98, x + (r() - 0.5) * 26));
    x = Math.max(min, Math.min(max, x));
    pts.push([x, y]);
  }
  const f = (px: number) => (right ? 100 - px : px).toFixed(1);
  const base = right ? 100 : 0;
  return `M${base} 0 ${pts.map(([px, py]) => `L${f(px)} ${py.toFixed(1)}`).join(' ')} L${base} ${h} Z`;
}

const MID_H = 1200;
const FORE_H = 1600;
const MID_L = rockPath(11, MID_H, 14, 52, 260);
const MID_R = rockPath(29, MID_H, 14, 52, 300, true);
const FORE_L = rockPath(7, FORE_H, 4, 22, 420);
const FORE_R = rockPath(53, FORE_H, 4, 22, 380, true);

const maskOf = (d: string, h: number) =>
  `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 ${h}' preserveAspectRatio='none'><path d='${d}'/></svg>`)}")`;
const MASK_L = maskOf(MID_L, MID_H);
const MASK_R = maskOf(MID_R, MID_H);

/** Where things hang on the mid strips (shares of the strip's height). */
const TORCHES = [0.12, 0.31, 0.5, 0.69, 0.88] as const;
const CRYSTALS = [0.08, 0.24, 0.41, 0.58, 0.76, 0.92] as const;
const EMBERS = 10;

/** A cluster of crystal, drawn in a 40 × 40 box, base at the bottom left. */
function Crystal({ flip }: { flip?: boolean }) {
  return (
    <svg viewBox="0 0 40 40" className="lp-dx-crystal" style={flip ? { transform: 'scaleX(-1)' } : undefined} aria-hidden>
      <path d="M4 40 L9 18 L14 12 L17 22 L15 40 Z" fill="#7c4fd6" />
      <path d="M9 18 L14 12 L13 26 Z" fill="#c9a6ff" />
      <path d="M13 40 L19 6 L25 1 L28 14 L24 40 Z" fill="#9b6bf0" />
      <path d="M19 6 L25 1 L22 22 Z" fill="#e6d4ff" />
      <path d="M22 40 L29 22 L34 19 L36 30 L32 40 Z" fill="#6a3fc0" />
      <path d="M29 22 L34 19 L32 30 Z" fill="#b993ff" />
    </svg>
  );
}

// ── the stage ─────────────────────────────────────────────────────────────

function Slide({ p, i, floor }: { p: MotionValue<number>; i: number; floor: number }) {
  const s = slotStart(i);
  const e = slotStart(i + 1);
  const first = i === 0;
  const last = i === FLOORS.length - 1;
  const inputs = beat(s, e, first, last);
  const opacity = useTransform(p, inputs, first ? [1, 0] : last ? [0, 1] : [0, 1, 1, 0]);
  const y = useTransform(p, inputs, first ? [0, -60] : last ? [60, 0] : [60, 0, 0, -60]);
  const bossY = useTransform(p, inputs, first ? [0, -40] : last ? [110, 0] : [110, 0, 0, -40]);
  const bossScale = useTransform(p, inputs, first ? [1, 1] : last ? [0.9, 1] : [0.9, 1, 1, 1]);
  // The king is kept back for his own scene, right after the descent.
  const found = BOSS_BY_FLOOR.get(floor);
  const boss = found === FINAL_BOSS ? undefined : found;
  const lore = FLOOR_LORE[floor];
  const line = boss ? spokenLines(boss)[0] : null;
  return (
    <div className="lp-floor" style={{ ['--light' as string]: lightOf(floor) } as CSSProperties}>
      <motion.div className="lp-floor-text" style={{ opacity, y }}>
        <p className="lp-floor-num"><span>Kat</span>{String(floor).padStart(2, '0')}</p>
        <h3 className="lp-serif lp-floor-name">{floorTheme(floor).name}</h3>
        {lore && <p className="lp-floor-lore">{curly(lore.lore)}</p>}
        {boss && line && (
          <p className="lp-floor-said"><strong>{BOSS_LORE[boss].name}</strong>{line}</p>
        )}
      </motion.div>
      {boss && (
        <motion.figure className="lp-floor-boss" style={{ opacity, y: bossY, scale: bossScale }}>
          <span aria-hidden className="lp-floor-boss-pool" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={monsterTokenUrl(boss)} alt={BOSS_LORE[boss].name} width={360} height={360} loading="lazy" decoding="async" />
          <figcaption>{BOSS_LORE[boss].title}</figcaption>
        </motion.figure>
      )}
      {!boss && (
        <motion.div aria-hidden className="lp-floor-pack" style={{ opacity, y: bossY, scale: bossScale }}>
          <span className="lp-floor-boss-pool" />
          {dwellers(floor).map((type) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={type} src={monsterTokenUrl(type)} alt="" width={240} height={240} loading="lazy" decoding="async" />
          ))}
        </motion.div>
      )}
    </div>
  );
}

/**
 * One act's world, crossfading in as the act begins: the far wall with its
 * light painted on it (one still layer), and the two rock walls of the shaft
 * with what hangs on them (one moving layer per side, on the shared `midY`).
 * Few layers on purpose: on a phone or a GPU-less machine every composited
 * layer is paid for on every frame.
 */
function ActWorld({ p, index, midY }: { p: MotionValue<number>; index: number; midY: MotionValue<string> }) {
  const ref = useRef<HTMLDivElement>(null);
  const act = ACTS[index];
  const first = act.floors[0] - 1;
  const last = act.floors[act.floors.length - 1] - 1;
  const s = slotStart(first);
  const e = slotStart(last + 1);
  const isFirst = index === 0;
  const isLast = index === ACTS.length - 1;
  // Stone and light crossfade (they are light, not text, so the overlap reads as a change of torch).
  const inputs = isFirst ? [e - FADE, e] : isLast ? [s - FADE, s] : [s - FADE, s, e - FADE, e];
  const opacity = useTransform(p, inputs, isFirst ? [1, 0] : isLast ? [0, 1] : [0, 1, 1, 0]);
  // Its ambient loops run only while it can be seen.
  useMotionValueEvent(opacity, 'change', (v) => {
    const el = ref.current;
    if (!el) return;
    const on = v > 0.02;
    if ((el.dataset.on === 'true') !== on) { if (on) el.dataset.on = 'true'; else delete el.dataset.on; }
  });
  const theme = floorTheme(act.floors[0]);
  const style = {
    opacity,
    ['--light' as string]: theme.light,
    ['--mortar' as string]: theme.mortar,
    ['--wall' as string]: `url(${ACT_WALL[act.id]})`,
    ['--rock' as string]: `url(${ACT_ROCK[act.id]})`,
  };
  return (
    <motion.div ref={ref} className="lp-dx-act" data-act={act.id} data-on={isFirst ? 'true' : undefined} aria-hidden style={style}>
      {act.id === ACTS[ACTS.length - 1].id && (
        <span className="lp-dx-lava" style={{ ['--lava' as string]: `url(${LAVA_TEXTURE})` }} />
      )}
      <motion.span className="lp-dx-side lp-dx-side--l" style={{ y: midY }}>
        <span className="lp-dx-rock" style={{ maskImage: MASK_L, WebkitMaskImage: MASK_L }} />
        {act.id === 1 && TORCHES.map((t) => <i key={t} className="lp-dx-torch" style={{ top: `${t * 100}%` }} />)}
        {act.id === 2 && CRYSTALS.map((t) => <b key={t} className="lp-dx-crys" style={{ top: `${t * 100}%` }}><Crystal /></b>)}
      </motion.span>
      <motion.span className="lp-dx-side lp-dx-side--r" style={{ y: midY }}>
        <span className="lp-dx-rock" style={{ maskImage: MASK_R, WebkitMaskImage: MASK_R }} />
        {act.id === 1 && TORCHES.map((t) => <i key={t} className="lp-dx-torch" style={{ top: `${(t + 0.09) * 100}%` }} />)}
        {act.id === 2 && CRYSTALS.map((t) => <b key={t} className="lp-dx-crys" style={{ top: `${(t + 0.07) * 100}%` }}><Crystal flip /></b>)}
      </motion.span>
      {isLast && (
        <span className="lp-dx-embers">
          {Array.from({ length: EMBERS }, (_, k) => (
            <i
              key={k}
              style={{
                left: `${(k * 61.8) % 100}%`,
                animationDuration: `${5.5 + ((k * 37) % 9) * 0.55}s`,
                animationDelay: `${-((k * 53) % 70) / 10}s`,
              }}
            />
          ))}
        </span>
      )}
    </motion.div>
  );
}

function ActLabel({ p, index }: { p: MotionValue<number>; index: number }) {
  const act = ACTS[index];
  const s = slotStart(act.floors[0] - 1);
  const e = slotStart(act.floors[act.floors.length - 1]);
  const isFirst = index === 0;
  const isLast = index === ACTS.length - 1;
  const inputs = beat(s, e, isFirst, isLast);
  const opacity = useTransform(p, inputs, isFirst ? [1, 0] : isLast ? [0, 1] : [0, 1, 1, 0]);
  return (
    <motion.div className="lp-act-label" style={{ opacity }}>
      <p className="lp-act-roman">{act.roman} · Kat {act.floors[0]}–{act.floors[act.floors.length - 1]}</p>
      <p className="lp-serif lp-act-name">{act.name}</p>
      <p className="lp-act-q">{act.question}</p>
    </motion.div>
  );
}

function Gauge({ p }: { p: MotionValue<number> }) {
  const readout = useRef<HTMLSpanElement>(null);
  const k = useTransform(p, [A, B], [0, 1], { clamp: true });
  const markerY = useTransform(k, [0, 1], ['0%', '100%']);
  const shown = useRef(-1);
  useMotionValueEvent(k, 'change', (v) => {
    const m = Math.round(v * STORY_FLOORS * METERS_PER_FLOOR);
    if (m === shown.current || !readout.current) return;
    shown.current = m;
    readout.current.textContent = `−${m}`;
  });
  return (
    <div className="lp-gauge" aria-hidden>
      <p className="lp-gauge-read"><span ref={readout}>−0</span> m</p>
      <div className="lp-gauge-rule">
        {FLOORS.map((f) => <i key={f} style={{ top: `${((f - 0.5) / FLOORS.length) * 100}%` }}><b>{f}</b></i>)}
        <motion.span className="lp-gauge-track" style={{ y: markerY }}><span className="lp-gauge-mark" /></motion.span>
      </div>
    </div>
  );
}

function DescentStatic() {
  return (
    <div className="lp-wrap lp-descent-static">
      {ACTS.map((act) => (
        <section key={act.id} className="lp-act-block" aria-label={`${act.roman}: ${act.name}`}>
          <header>
            <p className="lp-act-roman">{act.roman} · Kat {act.floors[0]}–{act.floors[act.floors.length - 1]}</p>
            <h3 className="lp-serif lp-act-name">{act.name}</h3>
            <p className="lp-act-q">{act.question}</p>
          </header>
          <ol>
            {act.floors.map((f) => {
              const boss = BOSS_BY_FLOOR.get(f);
              return (
                <li key={f} className="lp-floor-row">
                  <span className="lp-floor-num"><span>Kat</span>{String(f).padStart(2, '0')}</span>
                  <div>
                    <h4 className="lp-serif">{floorTheme(f).name}</h4>
                    {FLOOR_LORE[f] && <p>{curly(FLOOR_LORE[f].lore)}</p>}
                    {boss && <p className="lp-floor-said"><strong>{BOSS_LORE[boss].name}</strong>{BOSS_LORE[boss].title}</p>}
                  </div>
                  {boss && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={monsterTokenUrl(boss)} alt="" width={120} height={120} loading="lazy" decoding="async" />
                  )}
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </div>
  );
}

function DescentScene() {
  const ref = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const p = useScene(ref);
  useSettle(ref, p, WINDOWS);
  // Parallax: the far wall holds still, the ledges pass, the near rock sweeps by.
  const midY = useTransform(p, [0, 1], ['0%', '-60%']);
  const foreY = useTransform(p, [0, 1], ['0%', '-74%']);
  // The near rock's rim takes the act's light; written to the DOM only when the act changes.
  useMotionValueEvent(p, 'change', (v) => {
    const stage = stageRef.current;
    if (!stage) return;
    const floor = Math.min(STORY_FLOORS, Math.max(1, Math.floor((v - A) / SLOT) + 1));
    const id = String((ACTS.find((a) => a.floors.includes(floor)) ?? ACTS[0]).id);
    if (stage.dataset.act !== id) stage.dataset.act = id;
  });

  // Ambient loops only while the stage is on screen.
  useEffect(() => {
    const stage = stageRef.current;
    const pin = ref.current;
    if (!stage || !pin) return;
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) stage.dataset.live = 'true'; else delete stage.dataset.live;
    });
    io.observe(pin);
    return () => io.disconnect();
  }, []);

  return (
    <div ref={ref} className="lp-pin lp-descent-pin">
      <div ref={stageRef} className="lp-pin-stage lp-descent-stage">
        {ACTS.map((a, i) => <ActWorld key={a.id} p={p} index={i} midY={midY} />)}
        <span aria-hidden className="lp-dx-fog"><i /></span>
        <motion.span aria-hidden className="lp-dx-fore lp-dx-fore--l" style={{ y: foreY }}>
          <svg viewBox={`0 0 100 ${FORE_H}`} preserveAspectRatio="none"><path d={FORE_L} /></svg>
        </motion.span>
        <motion.span aria-hidden className="lp-dx-fore lp-dx-fore--r" style={{ y: foreY }}>
          <svg viewBox={`0 0 100 ${FORE_H}`} preserveAspectRatio="none"><path d={FORE_R} /></svg>
        </motion.span>
        <span aria-hidden className="lp-descent-vignette" />
        <div className="lp-wrap lp-descent-inner">
          <div className="lp-act-labels">
            {ACTS.map((a, i) => <ActLabel key={a.id} p={p} index={i} />)}
          </div>
          <div className="lp-floors">
            {FLOORS.map((f, i) => <Slide key={f} p={p} i={i} floor={f} />)}
          </div>
          <Gauge p={p} />
        </div>
      </div>
    </div>
  );
}

export function Descent() {
  const reduce = useReducedMotionSafe();
  return (
    <section id="katlar" className="lp-descent" aria-labelledby="katlar-title">
      <div className="lp-wrap">
        <header className="lp-head lp-head--center">
          <Lines id="katlar-title" className="lp-serif lp-h2" text={`${word(STORY_FLOORS)} Kat, ${word(ACTS.length)} Perde`} />
          <Reveal as="p" className="lp-lead" delay={0.15}>
            Her kat ayrı bir mahalle: kendi taşı, kendi tehlikesi, kendi sırrı. Aşağı indikçe ışık değişir.
          </Reveal>
        </header>
      </div>
      {reduce ? <DescentStatic /> : <DescentScene />}
    </section>
  );
}
