'use client';

import { useEffect, useMemo, useRef, type CSSProperties, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import { ChallengeResults } from './challenges/ChallengeResults';
import { ScreenAtmosphere } from '@/components/fx/ScreenAtmosphere';
import { RunSummaryPanel } from '@/components/game/RunSummaryPanel';
import { formatCount, formatDuration } from '@/lib/format';
import type { GameModeId, RunSummary } from '../../../shared/types';
import { DEFAULT_MODE, DIFFICULTIES, floorLore, floorProgress } from '../../../shared/types';
import { floorHeading } from '@/lib/floor-label';
import { ModeTag } from './ModeTag';
import { Bar, Button, Chip, Panel, PixelIcon, type IconName } from './ui';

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

function Tile({ icon, label, value, note, color = 'var(--gu-parch)', className = '' }: { icon: IconName; label: string; value: ReactNode; note?: string; color?: string; className?: string }) {
  return (
    <Panel flat className={`flex min-w-0 flex-col gap-1 px-3 py-3 sm:px-4 ${className}`}>
      <span className="flex items-center gap-2 text-[14px] font-medium text-[color:var(--gu-dim)]">
        <PixelIcon name={icon} size={12} color={color} />
        {label}
      </span>
      <span className="gu-display truncate text-[34px] sm:text-[40px]" style={{ color }}>{value}</span>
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
  const isVictory = result === 'victory';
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
  const floorName = floorLore(floor).name;
  // Ten floors, five bosses, or no end at all (Sonsuz Derinlik shows the depth alone).
  const progress = floorProgress(mode, floor);
  const story = mode === 'story' || mode === 'daily';
  const deepest = Math.max(bestFloor, stats.floorsCleared);
  // bestFloor is the story record; the other modes keep their own (shown in the mode picker).
  const newRecord = story && !isVictory && bestFloor > 0 && stats.floorsCleared >= bestFloor && stats.floorsCleared > 1;
  const hasSummary = !!runSummary && runSummary.players.length > 0;
  const history = stats.floorHistory ?? [];
  const slowest = Math.max(1, ...history.map((f) => f.seconds));

  return (
    <motion.div
      className="gu absolute inset-0 z-50 overflow-y-auto overflow-x-hidden"
      style={{ background: isVictory ? '#0b0903' : '#0c0506' }}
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

      <div className="relative mx-auto flex min-h-full w-full max-w-[1040px] flex-col justify-center gap-5 px-4 py-8 sm:px-6 sm:py-10">
        {/* Outcome */}
        <header className="flex flex-col items-center gap-3 text-center">
          <PixelIcon name={isVictory ? 'trophy' : 'skull'} size={48} color={accent} />
          <h1 id="gameover-title" className="gu-title gu-title--xl" style={{ color: accent, textShadow: isVictory ? '4px 4px 0 #5a3a08' : '4px 4px 0 #4a0f12' }}>
            {isVictory ? 'Zafer!' : 'Yenildin'}
          </h1>
          {isVictory && (
            <div className="flex gap-2" role="img" aria-label={`Üç yıldızdan ${starCount}`}>
              {[0, 1, 2].map((i) => (
                <PixelIcon key={i} name="star" size={24} color={i < starCount ? 'var(--gu-gold)' : 'var(--gu-stone-lo)'} />
              ))}
            </div>
          )}
          <p className="gu-lede max-w-[60ch] text-[color:var(--gu-parch)]">
            {isVictory
              ? 'Karanmir’in laneti kırıldı. Altı yüz yıl sonra Ateş-i Kadim yeniden ılık yanıyor; Zephara artık bir mezar değil.'
              : 'Zephara bu sefer seni yuttu. Karanmir hâlâ aşağıda bekliyor; kapıyı bir kez açan yine açar.'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-1">
            {tier && <Chip color={tier.color}>Zorluk: {tier.name}</Chip>}
            <ModeTag mode={mode} dailySeed={runSummary?.dailySeed} />
            {headerExtra}
            <Chip color="var(--gu-dim)"><PixelIcon name="user" size={12} />{isSolo ? 'Tek Kişilik' : `${runSummary?.players.length ?? stats.partyStats?.length ?? 2} Oyuncu`}</Chip>
            {stats.isMVP && !isSolo && <Chip color="var(--gu-gold)" solid><PixelIcon name="crown" size={12} />Takımın Yıldızı</Chip>}
          </div>
          {!isVictory && stats.defeatCause && (
            <Panel tone="danger" flat className="px-4 py-2 text-[15px] font-semibold text-[color:var(--gu-danger-hi)]">
              {stats.defeatCause}
            </Panel>
          )}
        </header>

        {/* The run in five numbers */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <Tile
            icon="stairs"
            label={mode === 'bossrush' ? 'Ulaşılan Boss' : mode === 'endless' ? 'Ulaşılan Derinlik' : 'Ulaşılan Kat'}
            value={mode === 'endless' ? floor : <>{progress.step}<span className="text-[0.6em] text-[color:var(--gu-mute)]"> / {progress.total}</span></>}
            note={newRecord ? 'Yeni rekorun' : floorName}
            color={newRecord ? 'var(--gu-gold)' : undefined}
          />
          <Tile icon="clock" label="Süre" value={formatDuration(stats.timePlayed)} note={stats.bestTime ? `En iyin ${formatDuration(stats.bestTime)}` : undefined} />
          <Tile icon="skull" label="Öldürülen Canavar" value={formatCount(stats.monstersKilled)} />
          <Tile icon="up" label="Seviye" value={stats.level} note={stats.deaths > 0 ? `${stats.deaths} kez yere düştün` : 'Hiç yere düşmedin'} />
          <Tile
            icon="gem"
            label="Kadim Şard"
            value={`+${formatCount(earnedShards)}`}
            note="Kalıcı yükseltmeler için"
            color="#7fd6ff"
            className="max-sm:col-span-2 sm:max-lg:col-span-2"
          />
        </div>

        {hasSummary && runSummary ? (
          <RunSummaryPanel summary={runSummary} localPlayerId={localPlayerId} />
        ) : (
          // No summary from the server (a dropped connection): the client's own totals.
          <Panel className="p-4 sm:p-5">
            <h3 className="gu-display mb-2 text-[26px] text-[color:var(--gu-torch)]">Senin Seferin</h3>
            <dl className="grid gap-x-8 sm:grid-cols-2">
              <div className="gu-stat"><dt>Verilen hasar</dt><dd>{formatCount(stats.damageDealt)}</dd></div>
              <div className="gu-stat"><dt>Toplanan altın</dt><dd>{formatCount(stats.goldCollected)}</dd></div>
            </dl>
          </Panel>
        )}

        <div className={history.length > 0 ? 'grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]' : 'grid'}>
          {/* Per-floor breakdown: each floor's time against the slowest one, so
              the floor that cost the run is obvious at a glance. */}
          {history.length > 0 ? (
            <Panel className="p-4 sm:p-5">
              <h3 className="gu-display mb-2 text-[26px] text-[color:var(--gu-torch)]">Kat Kat</h3>
              <ul className="flex flex-col gap-2">
                {history.map((f) => (
                  <li key={f.floor} className="grid grid-cols-[minmax(0,190px)_minmax(0,1fr)_auto] items-center gap-3 max-sm:grid-cols-[auto_minmax(0,1fr)_auto]">
                    <span className="truncate text-[14px]">
                      <span className="gu-num font-semibold text-[color:var(--gu-torch)]">{floorHeading(mode, f.floor)}</span>
                      <span className="ml-2 text-[color:var(--gu-dim)] max-sm:hidden">{floorLore(f.floor).name}</span>
                    </span>
                    <Bar value={f.seconds} max={slowest} height={10} color="var(--gu-ember)" label={`${floorHeading(mode, f.floor)} süresi`} />
                    <span className="gu-num text-right text-[13.5px] text-[color:var(--gu-dim)]">
                      {formatDuration(f.seconds)} · {f.kills} canavar
                    </span>
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}

          <Panel className="flex flex-col justify-center p-4 sm:p-5">
            <dl className={history.length > 0 ? undefined : 'grid gap-x-8 sm:grid-cols-2'}>
              {story && <div className="gu-stat"><dt>En derin inişin</dt><dd>Kat {Math.min(deepest, progress.total)} / {progress.total}</dd></div>}
              {!story && <div className="gu-stat"><dt>Bu seferde</dt><dd>{floorHeading(mode, floor)}</dd></div>}
              {isSolo && (
                <div className="gu-stat">
                  <dt>Kalan can</dt>
                  <dd>{soloDeathsRemaining} / {tier ? tier.soloLives : Math.max(2, soloDeathsRemaining)}</dd>
                </div>
              )}
              {story && bestFloor > 0 && <div className="gu-stat"><dt>Önceki rekorun</dt><dd>Kat {bestFloor}</dd></div>}
            </dl>
          </Panel>
        </div>

        <ChallengeResults runId={runSummary?.runId} className="mt-2 w-full" />

        {/* The way forward */}
        <div className="flex flex-col-reverse items-stretch justify-center gap-3 pb-[env(safe-area-inset-bottom)] sm:flex-row sm:items-center">
          <Button variant="stone" size="lg" onClick={onMainMenu}>
            <PixelIcon name="home" size={12} /> Ana Sayfa
          </Button>
          <Button ref={primaryRef} variant="ember" size="lg" onClick={onPlayAgain} style={{ minWidth: 'min(100%, 280px)' } as CSSProperties}>
            Tekrar Oyna
          </Button>
        </div>
      </div>
    </motion.div>
  );
}
