'use client';

import { useEffect, useMemo, useRef, type CSSProperties, type ReactNode } from 'react';

import { animate, motion, useMotionValue, useReducedMotion, useTransform } from 'framer-motion';
import { ChallengeResults } from './challenges/ChallengeResults';
import { ScreenAtmosphere } from '@/components/fx/ScreenAtmosphere';
import { RunSummaryPanel } from '@/components/game/RunSummaryPanel';
import { formatCount, formatDuration } from '@/lib/format';
import type { GameModeId, RunSummary } from '../../../shared/types';
import { DEFAULT_MODE, DIFFICULTIES, STORY_ENDING_MODES, HORDE_WAVES, defeatLine, epilogueFor, floorLore, floorProgress, isArenaMode, DUEL_TEAM_INFO } from '../../../shared/types';
import { floorHeading } from '@/lib/floor-label';
import { ModeTag } from './ModeTag';
import { ModeResultPanel } from './ModeResultPanel';
import { CoopSummary } from './coop/CoopSummary';
import { RunHooks } from './floors/RunHooks';
import { RunLeaderboardResult } from '@/components/records/RunLeaderboardResult'; // [leaderboard]
import { Bar, Button, Chip, Panel, Icon, type IconName } from './ui';

type PartyMemberStat = {
  name: string;
  playerClass: string;
  kills: number;
  damage: number;
  gold: number;
};

type GameOverStats = {
  monstersKilled: number;
  damageDealt: number;
  goldCollected: number;
  floorsCleared: number;
  timePlayed: number;
  level: number;
  deaths: number;
  isMVP: boolean;
  partyStats?: PartyMemberStat[];
  /** Per-floor kills and time. A total says how the run went; this says where. */
  floorHistory?: Array<{ floor: number; kills: number; seconds: number }>;
  defeatCause?: string;
  bestTime?: number;
};

type GameOverScreenProps = {
  result: 'victory' | 'defeat';
  stats: GameOverStats;
  isSolo?: boolean;
  soloDeathsRemaining?: number;
  /** Meta currency awarded for this run. */
  earnedShards?: number;
  /** Deepest floor ever reached, for context on the summary. */
  bestFloor?: number;
  /** Server's per-player statistics and awards. */
  runSummary?: RunSummary | null;
  localPlayerId?: string;
  /** The run's mode; the server's summary wins when it has arrived. */
  mode?: GameModeId;
  /** Extra chips beside the difficulty and the mode. */
  headerExtra?: ReactNode;
  onPlayAgain: () => void;
  onMainMenu: () => void;
};

/** Seconds as "2 dk 57 sn" with small units: one line on the narrowest tile. */
function DurationValue({ seconds }: { seconds: number }) {
  const s = Math.max(0, Math.round(seconds));
  const m = Math.floor(s / 60);
  const unit = 'text-[0.55em] font-medium text-[color:var(--gu-mute)]';
  return (
    <span aria-label={formatDuration(s)}>
      {m > 0 && <>{m}<span className={unit}> dk </span></>}
      {m > 0 ? String(s % 60).padStart(2, '0') : s}<span className={unit}> sn</span>
    </span>
  );
}

/** A number that counts up once when the screen opens (still under reduced motion). */
function CountUp({ value, prefix = '', delay = 0 }: { value: number; prefix?: string; delay?: number }) {
  const reduce = useReducedMotion();
  const mv = useMotionValue(reduce ? value : 0);
  const text = useTransform(mv, (v) => `${prefix}${formatCount(Math.round(v))}`);
  useEffect(() => {
    if (reduce) { mv.set(value); return; }
    const c = animate(mv, value, { duration: 0.9, delay, ease: [0.22, 1, 0.36, 1] });
    return () => c.stop();
  }, [value, delay, reduce, mv]);
  return <motion.span aria-label={`${prefix}${formatCount(value)}`}>{text}</motion.span>;
}

/** Sections rise in one after another. */
const rise = (i: number) => ({
  initial: { opacity: 0, y: 14 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.45, delay: 0.15 + i * 0.08, ease: [0.22, 1, 0.36, 1] as const },
});

function Tile({ icon, label, value, note, color = 'var(--gu-parch)', className = '' }: { icon: IconName; label: string; value: ReactNode; note?: string; color?: string; className?: string }) {
  return (
    <Panel flat className={`go-tile gu-pop flex min-w-0 flex-col gap-1.5 px-3.5 py-3.5 sm:px-4 ${className}`}>
      <span className="flex items-center gap-2 text-[14px] font-medium text-[color:var(--gu-dim)]">
        <Icon name={icon} size={16} color={color} />
        {label}
      </span>
      <span className="gu-figure whitespace-nowrap pt-1 text-[clamp(20px,6vw,28px)] leading-tight sm:text-[32px]" style={{ color }}>{value}</span>
      {note && <span className="gu-label">{note}</span>}
    </Panel>
  );
}

export function GameOverScreen({
  result,
  stats,
  isSolo = false,
  soloDeathsRemaining = 0,
  earnedShards = 0,
  bestFloor = 0,
  runSummary = null,
  localPlayerId = '',
  mode: modeProp = DEFAULT_MODE,
  headerExtra,
  onPlayAgain,
  onMainMenu,
}: GameOverScreenProps) {
  // [duel] Maç her zaman 'victory' fazıyla biter; sonuç yerel oyuncunun takımına göre.
  const duelRes = runSummary?.modeResult?.kind === 'duel' ? runSummary.modeResult : null;
  const duelTeam = duelRes ? duelRes.teams[localPlayerId] : undefined;
  const isVictory = duelRes && duelTeam !== undefined ? duelTeam === duelRes.winner : result === 'victory';
  const accent = isVictory ? 'var(--gu-gold)' : 'var(--gu-danger-hi)';
  const primaryRef = useRef<HTMLButtonElement>(null);

  // Keyboard players land on the way forward.
  useEffect(() => {
    const t = window.setTimeout(() => primaryRef.current?.focus({ preventScroll: true }), 700);
    return () => window.clearTimeout(t);
  }, []);

  // Stars on a win: no deaths, under ten minutes, a steady kill pace.
  const starCount = useMemo(() => {
    let score = 0;
    if (stats.deaths === 0) score += 1;
    if (stats.timePlayed < 600) score += 1;
    const killRate = stats.timePlayed > 0 ? stats.monstersKilled / (stats.timePlayed / 15) : 0;
    if (killRate >= 1) score += 1;
    return Math.max(1, Math.min(3, score));
  }, [stats.deaths, stats.timePlayed, stats.monstersKilled]);

  const tier = runSummary ? DIFFICULTIES[runSummary.difficulty] : null;
  const floor = Math.max(1, stats.floorsCleared);
  const mode = runSummary?.mode ?? modeProp;
  const arena = isArenaMode(mode); // [training] [duel] kat, rekor ve ödül yok
  const floorName = floorLore(floor).name;
  // Ten floors, five bosses, or no end at all (Sonsuz Derinlik shows the depth alone).
  const progress = floorProgress(mode, floor);
  const hordeResult = runSummary?.modeResult?.kind === 'horde' ? runSummary.modeResult : null;
  const story = mode === 'story' || mode === 'daily';
  const storyEnding = STORY_ENDING_MODES.has(mode);
  // bestFloor is the story record; the other modes keep their own (shown in the mode picker).
  const newRecord = story && !isVictory && bestFloor > 0 && stats.floorsCleared >= bestFloor && stats.floorsCleared > 1;
  const hasSummary = !!runSummary && runSummary.players.length > 0;
  const history = stats.floorHistory ?? [];
  const slowest = Math.max(1, ...history.map((f) => f.seconds));

  return (
    <motion.div
      className="gu absolute inset-0 z-50 overflow-y-auto overflow-x-hidden"
      style={{ background: isVictory ? 'radial-gradient(ellipse 70% 50% at 50% 0%, rgba(240, 192, 90, 0.1), transparent 70%), #0b0a0c' : 'radial-gradient(ellipse 70% 50% at 50% 0%, rgba(229, 72, 77, 0.09), transparent 70%), #0b0a0c' }}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: 0.3 } }}
      transition={{ duration: 0.4 }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="gameover-title"
    >
      <div className="pointer-events-none fixed inset-0" aria-hidden>
        <ScreenAtmosphere tone={isVictory ? 'gold' : 'ash'} torches={false} density={isVictory ? 0.7 : 0.2} />
      </div>

      <div className="go-wrap relative mx-auto flex min-h-full w-full max-w-[1040px] flex-col justify-center gap-6 px-4 py-8 sm:px-6 sm:py-12">
        {/* Outcome */}
        {/* Short screens (phones): a compact header, so the numbers and the
            leaderboard row are on the first screen without scrolling. */}
        <header className="go-head flex flex-col items-center gap-3 text-center">
          <span className="go-head-icon"><Icon name={isVictory ? 'trophy' : 'skull'} size={44} color={accent} /></span>
          <h1 id="gameover-title" className="go-title gu-title gu-title--xl" style={{ color: accent, textShadow: isVictory ? '0 0 48px rgba(240, 192, 90, 0.35)' : '0 0 48px rgba(229, 72, 77, 0.3)' }}>
            {mode === 'training' ? 'Antrenman Bitti' : duelRes ? (isVictory ? 'Düelloyu Kazandın' : 'Düelloyu Kaybettin') : isVictory ? 'Zafer Kazanıldı' : 'Bu Sefer Yenildin'}
          </h1>
          {isVictory && !arena && (
            <div className="flex gap-2" role="img" aria-label={`Üç yıldızdan ${starCount}`}>
              {[0, 1, 2].map((i) => (
                <Icon key={i} name="star" size={26} color={i < starCount ? 'var(--gu-gold)' : '#3a3230'} />
              ))}
            </div>
          )}
          {arena ? (
            <p className="go-lede gu-lede max-w-[60ch]">
              {duelRes
                ? `${DUEL_TEAM_INFO[duelRes.winner].name} maçı ${duelRes.scores[duelRes.winner]} – ${duelRes.scores[duelRes.winner === 0 ? 1 : 0]} aldı. Ödül ve sıralama yok, yalnız onur.`
                : 'Kuklalar yerinde, sıradaki denemeyi bekliyor.'}
            </p>
          ) : isVictory && storyEnding ? (
            // The epilogue: line by line, the last one in gold (story-ui.css; still under reduced motion).
            <div className="st-epilogue st-serif text-[17px] italic leading-snug text-[color:var(--gu-parch)] sm:text-[19px]">
              {epilogueFor(isSolo).map((line, i) => (
                <p key={line} style={{ '--i': i } as CSSProperties}>{line}</p>
              ))}
            </div>
          ) : (
            <p className="go-lede gu-lede max-w-[60ch]">
              {isVictory
                ? 'Zafer senin. Zephara\'nın derinlikleri bu sefer boyun eğdi.'
                : storyEnding ? defeatLine(floor) : 'Zephara bu sefer seni yuttu. Kapıyı bir kez açan yine açar.'}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-center gap-1">
            {tier && <Chip color={tier.color}>Zorluk: {tier.name}</Chip>}
            <ModeTag mode={mode} dailySeed={runSummary?.dailySeed} />
            {headerExtra}
            <Chip color="var(--gu-dim)"><Icon name="user" size={16} />{isSolo ? 'Tek Kişilik' : `${runSummary?.players.length ?? stats.partyStats?.length ?? 2} Oyuncu`}</Chip>
            {story && bestFloor > 0 && !newRecord && <Chip color="var(--gu-gold)"><Icon name="trophy" size={16} />Rekor Kat {bestFloor}</Chip>}
            {isSolo && !arena && (
              <Chip color="var(--gu-danger-hi)"><Icon name="heart" size={16} />Kalan Can {soloDeathsRemaining} / {tier ? tier.soloLives : Math.max(2, soloDeathsRemaining)}</Chip>
            )}
            {stats.isMVP && !isSolo && <Chip color="var(--gu-gold)" solid><Icon name="crown" size={16} />Takımın Yıldızı</Chip>}
          </div>
          {!isVictory && !arena && stats.defeatCause && (
            <p className="flex items-center gap-2 text-[15px] font-semibold text-[color:var(--gu-danger-hi)]">
              <Icon name="skull" size={18} />{stats.defeatCause}
            </p>
          )}
        </header>

        {/* The run in five numbers */}
        {!arena && <motion.div {...rise(0)} className="go-tiles grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {hordeResult ? (
            <Tile
              icon="swords"
              label="Dayanılan Dalga"
              value={<>{hordeResult.wavesCleared}<span className="text-[0.6em] text-[color:var(--gu-mute)]"> / {HORDE_WAVES}</span></>}
              note={hordeResult.won ? 'Kuşatma kırıldı' : `${hordeResult.wavesCleared + 1}. dalgada düştün`}
            />
          ) : (
            <Tile
              icon="stairs"
              label={mode === 'bossrush' ? 'Ulaşılan Boss' : mode === 'endless' ? 'Ulaşılan Derinlik' : 'Ulaşılan Kat'}
              value={mode === 'endless' ? floor : <>{progress.step}<span className="text-[0.6em] text-[color:var(--gu-mute)]"> / {progress.total}</span></>}
              note={newRecord ? 'Yeni rekorun' : floorName}
              color={newRecord ? 'var(--gu-gold)' : undefined}
            />
          )}
          <Tile icon="clock" label="Süre" value={<DurationValue seconds={stats.timePlayed} />} note={stats.bestTime ? `En iyin ${formatDuration(stats.bestTime)}` : undefined} />
          <Tile icon="skull" label="Öldürülen Canavar" value={<CountUp value={stats.monstersKilled} delay={0.3} />} />
          <Tile icon="up" label="Seviye" value={stats.level} note={stats.deaths > 0 ? `${stats.deaths} kez yere düştün` : 'Hiç yere düşmedin'} />
          <Tile
            icon="gem"
            label="Kadim Altın"
            value={<CountUp value={earnedShards} prefix="+" delay={0.45} />}
            note="Kalıcı yükseltmeler için"
            color="#7fd6ff"
            className="max-sm:col-span-2 sm:max-lg:col-span-2"
          />
        </motion.div>}

        {/* [leaderboard] The rank row right under the numbers: on a phone it is on the first screen. */}
        {hasSummary && runSummary && <motion.div {...rise(1)}><RunLeaderboardResult summary={runSummary} /></motion.div>}

        <ModeResultPanel summary={runSummary} />

        {hasSummary && runSummary ? (
          <motion.div {...rise(2)} className="flex flex-col gap-6">
            <RunSummaryPanel summary={runSummary} localPlayerId={localPlayerId} />
            {runSummary.coop && <CoopSummary coop={runSummary.coop} localPlayerId={localPlayerId} />}
          </motion.div>
        ) : (
          // No summary from the server (a dropped connection): the client's own totals.
          <Panel className="p-4 sm:p-5">
            <h3 className="gu-h mb-2">Senin Seferin</h3>
            <dl className="grid gap-x-8 sm:grid-cols-2">
              <div className="gu-stat"><dt>Verilen hasar</dt><dd>{formatCount(stats.damageDealt)}</dd></div>
              <div className="gu-stat"><dt>Toplanan altın</dt><dd>{formatCount(stats.goldCollected)}</dd></div>
            </dl>
          </Panel>
        )}

        {/* Per-floor breakdown: each floor's time against the slowest one, so
            the floor that cost the run is obvious at a glance. */}
        {history.length > 0 && (
          <motion.div {...rise(3)}>
            <Panel className="p-4 sm:p-5">
              <h3 className="gu-h mb-3">Katlara Göre Süre</h3>
              <ul className="grid gap-x-8 gap-y-2 lg:grid-cols-2">
                {history.map((f) => (
                  <li key={f.floor} className="grid grid-cols-[minmax(0,150px)_minmax(0,1fr)_auto] items-center gap-3 max-sm:grid-cols-[auto_minmax(0,1fr)_auto]">
                    <span className="truncate text-[14px]">
                      <span className="gu-num font-semibold text-[color:var(--gu-torch)]">{floorHeading(mode, f.floor)}</span>
                      <span className="ml-2 text-[color:var(--gu-dim)] max-sm:hidden">{floorLore(f.floor).name}</span>
                    </span>
                    <Bar value={f.seconds} max={slowest} height={10} color="var(--gu-ember)" label={`${floorHeading(mode, f.floor)} süresi`} />
                    <span className="gu-num whitespace-nowrap text-right text-[13.5px] text-[color:var(--gu-dim)]">
                      {formatDuration(f.seconds)} · {f.kills} canavar
                    </span>
                  </li>
                ))}
              </ul>
            </Panel>
          </motion.div>
        )}

        <ChallengeResults runId={runSummary?.runId} className="mt-2 w-full" />

        <RunHooks summary={runSummary} victory={isVictory} floorsCleared={stats.floorsCleared} />

        {/* The way forward: pinned to the bottom, the page can scroll under it. */}
        <div className="go-actions sticky bottom-0 z-10 -mx-4 flex flex-row items-stretch justify-center gap-3 px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-6 sm:-mx-6 sm:items-center sm:px-6">
          <Button variant="stone" size="lg" onClick={onMainMenu} className="min-w-0 max-sm:flex-1">
            <Icon name="home" size={18} /> Ana Sayfa
          </Button>
          <Button ref={primaryRef} variant="ember" size="lg" onClick={onPlayAgain} className="min-w-0 max-sm:flex-[1.6] sm:min-w-[280px]">
            Tekrar Oyna
          </Button>
        </div>
      </div>
    </motion.div>
  );
}
