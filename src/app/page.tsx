'use client';

/*
 * Landing page — "Meşale Işığında".
 *
 * The page is the dungeon. It opens on a lit room of the first floor with a
 * full party mid-fight (the game's own renderer, running live), and the three
 * ways to start playing sit on top of that room. Everything below is a walk
 * down through the place, each part in the stone of a deeper floor:
 *
 *   hero        the room, the title, and Oda Kur / Tek Oyna / Koda Katıl
 *   nasil       how a group gets into the same dungeon, in three steps
 *   siniflar    the roster: live sprites, role, ability, numbers
 *   dovus       one attack slowed down: see it, leave it, punish it
 *   yaratiklar  every monster in the game, then the five bosses
 *   hikaye      why Zephara is dark, in the game's own words
 *   katlar      ten floors as a vertical shaft, grouped by act
 *   modlar      the four ways to run the dungeon (shared/modes.ts)
 *   kalintilar  what a failed run still leaves you
 *   basla       the play block again, over the Fire
 *
 * Content is read from shared/ wherever it exists (classes, monsters, lore,
 * palettes, attack timings), so the page follows the game instead of
 * describing it from memory. Styles: src/styles/landing.css.
 *
 * Route changes go through the pixel shutter (components/fx/PageTransition).
 */

import { useCallback, useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import Link from 'next/link';
import { ACTS, CALLING, CLASS_STATS, PROLOGUE, THEMED_FLOOR_COUNT, floorTheme } from '../../shared/types';
import { GAME_MODES, MODE_ORDER } from '../../shared/modes';
import { MetaProgression } from '@/components/game/MetaProgression';
import { META_UPGRADES, loadMeta, rankOf, type MetaState, type MetaUpgradeId } from '@/lib/meta-progression';
import { EASE_OUT_EXPO } from '@/lib/motion';
import { SmoothScroll, scrollToTarget, setScrollLocked } from '@/components/landing/motion/SmoothScroll';
import { DungeonGate } from '@/components/landing/motion/DungeonGate';
import { PixelFire } from '@/components/landing/motion/PixelFire';
import { HeroScene } from '@/components/landing/HeroScene';
import { TelegraphScene, type PhaseEvent, type ScenePhase } from '@/components/landing/TelegraphScene';
import { PlayPanel, usePlayState } from '@/components/landing/PlayPanel';
import { CLASS_COUNT, ClassShowcase, PARTY_PREVIEW } from '@/components/landing/ClassShowcase';
import { BOSSES, BossLineup, MONSTERS, MonsterGrid } from '@/components/landing/Bestiary';
import { FloorShaft } from '@/components/landing/FloorShaft';
import { SpriteCanvas } from '@/components/landing/SpriteCanvas';
import { WallBand } from '@/components/landing/TileStrips';
import '../styles/landing.css';

const NAV: ReadonlyArray<readonly [id: string, label: string]> = [
  ['nasil', 'Nasıl Oynanır'], ['siniflar', 'Sınıflar'], ['dovus', 'Dövüş'],
  ['yaratiklar', 'Yaratıklar'], ['katlar', 'Katlar'], ['modlar', 'Modlar'], ['kalintilar', 'Kalıntılar'],
];

/** Counts in headings are written out, the way Turkish titles read. */
const NUMBER_WORDS = ['Sıfır', 'Bir', 'İki', 'Üç', 'Dört', 'Beş', 'Altı', 'Yedi', 'Sekiz', 'Dokuz', 'On', 'On Bir', 'On İki'];
const word = (n: number) => NUMBER_WORDS[n] ?? String(n);

/**
 * How far the telegraph demonstration is slowed for the page. The real active
 * frame is 200ms, too quick to read, so only the clock is stretched; the
 * phases keep their true proportions.
 */
const TELEGRAPH_SLOWDOWN = 4;

const PHASES: ReadonlyArray<{ key: ScenePhase; label: string; time: string; note: string }> = [
  { key: 'windup', label: 'Hazırlık', time: '0,25–0,65 sn', note: 'Vuracağı alan zeminde kırmızıyla dolar. Çıkmak için vaktin var.' },
  { key: 'active', label: 'Vuruş', time: '0,1–0,2 sn', note: 'Hasar tam bu anda, nerede durduğuna göre hesaplanır.' },
  { key: 'recovery', label: 'Toparlanma', time: '0,2–0,7 sn', note: 'Düşman açıkta kalır. Vurma sırası sende.' },
];

// Each entry is a list of key caps and what they do.
type ControlRow = readonly [ReadonlyArray<string>, string];

const KEY_CONTROLS: ReadonlyArray<ControlRow> = [
  [['W', 'A', 'S', 'D'], 'Hareket'], [['Fare'], 'Nişan'], [['Sol Tık'], 'Saldırı'],
  [['Q'], 'Takla'], [['E'], 'Yetenek'], [['C', 'Sağ Tık'], 'İkinci Yetenek'], [['F'], 'Ultimate'], [['R'], 'Etkileşim'],
];

// What a phone actually shows (src/game/input/TouchControls.ts).
const TOUCH_CONTROLS: ReadonlyArray<ControlRow> = [
  [['Ekranın Solu'], 'Hareket'], [['Kılıç Tuşu'], 'Saldırı'], [['Kılıcı Sürükle'], 'Nişan'],
  [['Takla Tuşu'], 'Saldırıdan Kaç'], [['Parıltı Tuşu'], 'Yetenek'], [['2 Tuşu'], 'İkinci Yetenek'], [['Yıldız Tuşu'], 'Ultimate'],
  [['Anahtar Tuşu'], 'Etkileşim'],
];

/** The stone of one floor, as CSS custom properties for a part of the page. */
function stone(floor: number): CSSProperties {
  const t = floorTheme(floor);
  return {
    ['--bg' as string]: t.mortar,
    ['--stone' as string]: t.wall[1],
    ['--stone-hi' as string]: t.wall[3],
    ['--stone-lo' as string]: t.floor[0],
    ['--tone' as string]: t.accent,
    ['--light' as string]: t.light,
  };
}

function Section({ id, floor, title, lead, children, className = '' }: {
  id: string;
  floor: number;
  title: string;
  lead?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <>
      <WallBand floor={floor} />
      <section id={id} className={`lp-section ${className}`} style={stone(floor)} aria-labelledby={`${id}-title`}>
        <div className="lp-wrap">
          <header className="lp-head">
            <h2 id={`${id}-title`} className="lp-display">{title}</h2>
            {lead && <p className="lp-lead">{lead}</p>}
          </header>
          {children}
        </div>
      </section>
    </>
  );
}

export default function HomePage() {
  const play = usePlayState();
  const [metaOpen, setMetaOpen] = useState(false);
  const [meta, setMeta] = useState<MetaState | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [touch, setTouch] = useState(false);
  // Hovering a play action feeds the fire at the bottom of the page.
  const [stoke, setStoke] = useState(false);

  // Live phase readout from the telegraph scene. `seq` remounts the meter so
  // its CSS animation restarts even when the same phase comes round again.
  const [phase, setPhase] = useState<{ phase: ScenePhase; durationMs: number; seq: number }>(
    { phase: 'idle', durationMs: 0, seq: 0 },
  );
  const onPhase = useCallback((e: PhaseEvent) => {
    setPhase((prev) => ({ phase: e.phase, durationMs: e.durationMs, seq: prev.seq + 1 }));
  }, []);

  const noop = useCallback(() => {}, []);

  useEffect(() => { setMeta(loadMeta()); }, [metaOpen]);
  useEffect(() => { setTouch(window.matchMedia?.('(pointer: coarse)').matches ?? false); }, []);

  // One flag for the nav's backdrop. A sentinel at the top of the page flips
  // it, so nothing runs per scroll tick.
  useEffect(() => {
    const el = document.getElementById('top-sentinel');
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setScrolled(!e.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Lock only while the menu is open, and release on unmount: an unconditional
  // setScrollLocked(menuOpen) would undo the gate's lock on mount.
  useEffect(() => {
    if (!menuOpen) return;
    setScrollLocked(true);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenuOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => { setScrollLocked(false); window.removeEventListener('keydown', onKey); };
  }, [menuOpen]);

  const go = useCallback((id: string) => { setMenuOpen(false); scrollToTarget(id); }, []);
  const goPlay = useCallback(() => {
    setMenuOpen(false);
    scrollToTarget(0);
    // Focus without scrolling: the scroll above is animated and must not be cut short.
    document.getElementById('hero-name')?.focus({ preventScroll: true });
  }, []);

  const shards = meta?.shards ?? 0;
  const controls = touch ? TOUCH_CONTROLS : KEY_CONTROLS;

  return (
    <MotionConfig reducedMotion="user">
      <div className="lp" style={stone(1)}>
        <DungeonGate onDone={noop} />
        <SmoothScroll />
        <span id="top-sentinel" aria-hidden className="lp-sentinel" />

        {/* ── Nav ─────────────────────────────────────────────── */}
        <header className="lp-nav" data-solid={scrolled || menuOpen ? 'true' : undefined}>
          <a
            href="#top" className="lp-logo"
            onClick={(e) => { e.preventDefault(); setMenuOpen(false); scrollToTarget(0); }}
          >
            <span aria-hidden className="lp-logo-mark" />
            Dungeon Mates
          </a>

          <nav className="lp-navlinks" aria-label="Sayfa bölümleri">
            {NAV.map(([id, label]) => (
              <a key={id} href={`#${id}`} onClick={(e) => { e.preventDefault(); go(id); }}>{label}</a>
            ))}
          </nav>

          <button type="button" className="lp-btn lp-btn--ember lp-btn--sm lp-nav-play" onClick={goPlay}>Oyna</button>

          <button
            type="button" className="lp-burger"
            aria-label={menuOpen ? 'Menüyü kapat' : 'Menüyü aç'} aria-expanded={menuOpen} aria-controls="lp-menu"
            onClick={() => setMenuOpen((o) => !o)}
            data-open={menuOpen ? 'true' : undefined}
          >
            <span /><span /><span />
          </button>
        </header>

        <AnimatePresence>
          {menuOpen && (
            <motion.div
              id="lp-menu" className="lp-menu"
              initial={{ opacity: 0, y: -12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.28, ease: EASE_OUT_EXPO }}
            >
              <nav aria-label="Sayfa bölümleri">
                {NAV.map(([id, label]) => (
                  <a key={id} href={`#${id}`} className="lp-display" onClick={(e) => { e.preventDefault(); go(id); }}>{label}</a>
                ))}
              </nav>
              <button type="button" className="lp-btn lp-btn--ember lp-btn--block" onClick={goPlay}>Oyna</button>
            </motion.div>
          )}
        </AnimatePresence>

        <main id="top">
          {/* ── Hero ──────────────────────────────────────────── */}
          <section className="lp-hero" aria-labelledby="hero-title">
            <HeroScene className="lp-hero-scene" />
            <span aria-hidden className="lp-hero-shade" />

            <div className="lp-wrap lp-hero-inner">
              <div className="lp-hero-copy">
                <h1 id="hero-title" className="lp-display lp-hero-title">Arkadaşlarınla Zindana İn</h1>
                <p className="lp-hero-lead">
                  Tarayıcıda açılan, 1–4 kişilik co-op zindan oyunu.{' '}
                  <span>Oda kur, kodu gönder, on kat aşağıdaki krala birlikte inin.</span>
                </p>
                <PlayPanel state={play} idPrefix="hero" />
                <p className="lp-hero-note">Kurulum yok, hesap yok. Telefonda da oynanır.</p>
              </div>
            </div>
          </section>

          {/* ── How co-op works ───────────────────────────────── */}
          <Section
            id="nasil" floor={1} title="Üç Adımda Aynı Zindandasınız"
            lead="Kimsenin bir şey indirmesi ya da hesap açması gerekmiyor. Bağlantıyı açan oyuna girer."
          >
            <ol className="lp-steps">
              <li className="lp-step">
                <div className="lp-step-art" aria-hidden>
                  <span className="lp-code">
                    {['Z', '7', 'K', 'Q'].map((c) => <i key={c} className="lp-display">{c}</i>)}
                  </span>
                </div>
                <h3 className="lp-display"><span>1</span>Oda Kur</h3>
                <p>İsmini yaz, Oda Kur&apos;a bas. Sana dört haneli bir oda kodu verilir.</p>
              </li>
              <li className="lp-step">
                <div className="lp-step-art" aria-hidden>
                  <span className="lp-link">
                    <b>dungeon-mates</b>/game?room=<em>Z7KQ</em>
                  </span>
                </div>
                <h3 className="lp-display"><span>2</span>Kodu Gönder</h3>
                <p>Kodu ya da davet bağlantısını arkadaşlarına at. Bağlantıyı açan, ismini yazıp odaya girer.</p>
              </li>
              <li className="lp-step">
                <div className="lp-step-art lp-step-art--party" aria-hidden>
                  {PARTY_PREVIEW.map((c) => (
                    <SpriteCanvas key={c} kind="player" type={c} color={CLASS_STATS[c].color} scale={2} />
                  ))}
                </div>
                <h3 className="lp-display"><span>3</span>Birlikte İnin</h3>
                <p>Herkes sınıfını seçer; iki kişi olduğunuzda oyunu başlatabilirsiniz. Düşen arkadaşını yerden kaldırırsın.</p>
              </li>
            </ol>

            <dl className="lp-facts">
              <div><dt>Oyuncu</dt><dd className="lp-display">1–4</dd></div>
              <div><dt>Kat</dt><dd className="lp-display">{THEMED_FLOOR_COUNT}</dd></div>
              <div><dt>Sınıf</dt><dd className="lp-display">{CLASS_COUNT}</dd></div>
              <div><dt>Canavar</dt><dd className="lp-display">{MONSTERS.length}</dd></div>
              <div><dt>Boss</dt><dd className="lp-display">{BOSSES.length}</dd></div>
              <div><dt>Mod</dt><dd className="lp-display">{MODE_ORDER.length}</dd></div>
            </dl>
          </Section>

          {/* ── Classes ───────────────────────────────────────── */}
          <Section
            id="siniflar" floor={2} title={`${word(CLASS_COUNT)} Sınıf, Takımda ${word(CLASS_COUNT)} Ayrı Görev`}
            lead="Aynı sınıftan iki kişi de olur, ama birbirini tamamlayan bir ekip daha derine iner."
          >
            <ClassShowcase />
          </Section>

          {/* ── Core mechanic ─────────────────────────────────── */}
          <Section
            id="dovus" floor={3} title="Saldırıyı Gör, Zamanında Kaç"
            lead="Hiçbir düşman habersiz vurmaz. Her saldırı üç aşamadan geçer ve ilk aşama sana kaçacak zamanı verir."
          >
            <div className="lp-combat">
              <figure className="lp-combat-figure">
                <div className="lp-combat-frame lp-px">
                  <TelegraphScene floor={3} monster="dark_knight" timeScale={TELEGRAPH_SLOWDOWN} onPhase={onPhase} className="lp-combat-scene" />
                </div>
                <figcaption>
                  Oyunun kendi zamanlaması, rahat izlensin diye {TELEGRAPH_SLOWDOWN} kat yavaşlatıldı.
                </figcaption>
              </figure>

              <ol className="lp-phases">
                {PHASES.map(({ key, label, time, note }, i) => {
                  const on = phase.phase === key;
                  return (
                    <li key={key} className="lp-phase" data-on={on ? 'true' : undefined} data-kind={key}>
                      <span className="lp-phase-num lp-display" aria-hidden>{i + 1}</span>
                      <div>
                        <h3>{label}<span>{time}</span></h3>
                        <p>{note}</p>
                      </div>
                      <span className="lp-phase-meter" aria-hidden>
                        {on && <i key={phase.seq} style={{ animationDuration: `${phase.durationMs}ms` }} />}
                      </span>
                    </li>
                  );
                })}
                <li className="lp-phase-tip">
                  Hazırlık sırasında yeterince hasar alan düşmanın saldırısı bozulur ve kısa süre sersemler.
                </li>
              </ol>
            </div>
          </Section>

          {/* ── Bestiary ──────────────────────────────────────── */}
          <Section
            id="yaratiklar" floor={5} title="Aşağıda Seni Bekleyenler"
            lead={`${word(MONSTERS.length)} canavar türü var ve her birinin saldırısı zeminde farklı bir şekil çizer. Şekli tanırsan nereye kaçacağını bilirsin.`}
          >
            <MonsterGrid />
            <div className="lp-subhead">
              <h3 className="lp-display">{word(BOSSES.length)} Katın Bekçisi Var</h3>
              <p>Hiçbiri kendini kötü saymıyor. Hepsi altı yüz yıldır aynı görevin başında.</p>
            </div>
            <BossLineup />
          </Section>

          {/* ── Story ─────────────────────────────────────────── */}
          <Section id="hikaye" floor={6} title="Zephara Neden Karanlıkta?" className="lp-story">
            <div className="lp-story-grid">
              <div className="lp-prologue">
                {PROLOGUE.map((line) => <p key={line}>{line.replace(/"([^"]*)"/g, '“$1”')}</p>)}
              </div>
              <aside className="lp-calling lp-px">
                {CALLING.map((line) => <p key={line}>{line}</p>)}
                <p className="lp-calling-turn">
                  Aşağıda bulacağın şey bir canavar değil. Altı yüz yıldır sönmeyi reddeden bir adam.
                </p>
              </aside>
            </div>
          </Section>

          {/* ── Floors ────────────────────────────────────────── */}
          <Section
            id="katlar" floor={7} title={`${word(THEMED_FLOOR_COUNT)} Kat, ${word(ACTS.length)} Perde`}
            lead="Her kat ayrı bir mahalle: kendi taşı, kendi tehlikesi, kendi sırrı. Gördüğün zemin ve duvarlar oyundakilerin aynısı."
            className="lp-katlar"
          >
            <FloorShaft />
          </Section>

          {/* ── Modes ─────────────────────────────────────────── */}
          <Section
            id="modlar" floor={8} title={`${word(MODE_ORDER.length)} Mod, ${word(MODE_ORDER.length)} Ayrı İniş`}
            lead="Aynı zindan, aynı sınıflar, başka kurallar. Modu oda sahibi lobide ya da sınıf seçiminde belirler."
          >
            <ul className="lp-modes">
              {MODE_ORDER.map((id) => {
                const mode = GAME_MODES[id];
                return (
                  <li key={id} className="lp-mode" style={{ ['--mode' as string]: mode.color }}>
                    <h3 className="lp-display">{mode.name}</h3>
                    <p>{mode.description}</p>
                    <ul>
                      {mode.rules.split(' · ').map((rule) => <li key={rule}>{rule}</li>)}
                    </ul>
                  </li>
                );
              })}
            </ul>
          </Section>

          {/* ── Meta progression ──────────────────────────────── */}
          <Section
            id="kalintilar" floor={9} title="Ölsen de Eli Boş Dönmezsin"
            lead="İndiğin her kat sana kadim şard kazandırır. Şardlar bu tarayıcıda saklanır ve bir sonraki inişe daha güçlü başlamanı sağlar."
          >
            <div className="lp-relics">
              <ul className="lp-relic-list">
                {(Object.keys(META_UPGRADES) as MetaUpgradeId[]).map((id) => {
                  const def = META_UPGRADES[id];
                  const rank = meta ? rankOf(meta, id) : 0;
                  return (
                    <li key={id} className="lp-relic">
                      <div>
                        <h3>{def.name}</h3>
                        <p>{def.description}</p>
                      </div>
                      <span className="lp-pips" role="img" aria-label={`${rank} / ${def.maxRank} seviye`}>
                        {Array.from({ length: def.maxRank }, (_, i) => <i key={i} data-on={i < rank ? 'true' : undefined} />)}
                      </span>
                    </li>
                  );
                })}
              </ul>
              <div className="lp-relic-side lp-px">
                <p className="lp-relic-count lp-display">{shards}</p>
                <p className="lp-relic-label">{shards > 0 ? 'Harcanmayı Bekleyen Şardın Var' : 'Henüz Şardın Yok'}</p>
                <p className="lp-relic-hint">
                  {shards > 0 ? 'Yükseltmeleri buradan alabilirsin.' : 'İlk inişinden sonra burada birikmeye başlar.'}
                </p>
                <button type="button" className="lp-btn lp-btn--stone lp-btn--block" onClick={() => setMetaOpen(true)}>
                  Kalıntıları Aç
                </button>
              </div>
            </div>
          </Section>

          {/* ── Play again ────────────────────────────────────── */}
          <WallBand floor={10} />
          <section id="basla" className="lp-section lp-final" style={stone(10)} aria-labelledby="basla-title">
            <PixelFire className="lp-final-fire" stoke={stoke} height={0.36} />
            <div className="lp-wrap lp-final-grid">
              <div>
                <h2 id="basla-title" className="lp-display">Ekibini Topla, Aşağıda Buluşalım</h2>
                <p className="lp-lead">Bir oda kur ve kodu gruba at. Kimse yoksa tek başına da inebilirsin.</p>
                <PlayPanel state={play} idPrefix="final" onStoke={setStoke} />
              </div>
              <div className="lp-controls">
                <h3 className="lp-display">{touch ? 'Dokunmatik Kontroller' : 'Kontroller'}</h3>
                <ul>
                  {controls.map(([caps, does]) => (
                    <li key={does}>
                      <span>{caps.map((c) => <kbd key={c}>{c}</kbd>)}</span>
                      {does}
                    </li>
                  ))}
                </ul>
                <p>Chrome, Safari ve Edge&apos;de; masaüstü, tablet ve telefonda çalışır.</p>
              </div>
            </div>

            <footer className="lp-wrap lp-footer">
              <span>© Dungeon Mates</span>
              <span>Kahramanlar kodla çizilir; canavarlar ve dokular açık lisanslı boyamalardır.</span>
              <span className="lp-footer-links">
                <Link href="/kunye">Görsel Künyesi</Link>
                <button type="button" onClick={() => scrollToTarget(0)}>Başa Dön</button>
              </span>
            </footer>
          </section>
        </main>

        <MetaProgression open={metaOpen} onClose={() => setMetaOpen(false)} />
      </div>
    </MotionConfig>
  );
}
