'use client';

import { useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ARENA_WAVES, BLESSINGS, WELL_TUNING, ELITE_AFFIXES, FOOT_DX, FOOT_DY, TICK_RATE, monsterDisplay,
} from '../../../../shared/types';
import { Bar, BoundKey, Panel, Icon, iconForEmoji, type IconName } from '../ui';
import { TipChip } from './FloorHeader';
import { PuzzleStatus } from './PuzzleStatus';
import type { BlessingId, DungeonRoom, GameState, MonsterState, PlayerState } from '../../../../shared/types';

type RoomStatusProps = {
  gameState: GameState;
  player: PlayerState;
  blessings?: BlessingId[];
  isTouchDevice?: boolean;
};

function roomOf(rooms: DungeonRoom[], x: number, y: number): DungeonRoom | null {
  for (const room of rooms) {
    if (x >= room.x && x < room.x + room.width && y >= room.y && y < room.y + room.height) return room;
  }
  return null;
}

/**
 * Top-centre status for the content rooms: the champion's mini boss bar, the
 * arena's wave clock, a one-line prompt for an unused altar / brazier, and the
 * blessings the player carries. Renders nothing in an ordinary room.
 */
export function RoomStatus({ gameState, player, blessings, isTouchDevice = false }: RoomStatusProps) {
  const room = roomOf(gameState.dungeon.rooms, player.position.x, player.position.y);

  // The champion is announced as soon as anyone has woken it, wherever it is.
  const champion = useMemo<MonsterState | null>(() => {
    for (const id in gameState.monsters) {
      const m = gameState.monsters[id];
      if (m.alive && m.championName) return m;
    }
    return null;
  }, [gameState.monsters]);
  const championRoom = champion && room && room.category === 'champion' && !room.cleared ? champion : null;

  const arena = room && room.category === 'arena' && (room.arenaWave ?? 0) > 0 && !room.cleared ? room : null;
  const arenaSeconds = arena ? Math.max(0, Math.ceil(((arena.arenaDeadlineTick ?? 0) - gameState.tick) / TICK_RATE)) : 0;

  const prompt: { icon: IconName; text: string } | null = room && (room.category === 'shrine' || room.category === 'arena' || room.category === 'well') && !room.featureUsed && !arena
    ? room.category === 'well'
      // [well] Bedel ve kalan dilek: sunucunun yazdığı sayılar.
      ? { icon: 'coin', text: `Kuyuya ${room.wellCost ?? '?'} altın at, bir dilek tut · ${Math.max(0, WELL_TUNING.wishes - (room.wellWishes ?? 0))} dilek kaldı` }
      : room.category === 'shrine'
      ? { icon: 'spark', text: isTouchDevice ? 'Sunağa etkileşim tuşuyla dokun, bir kutsama seç' : 'Sunağa dokun, bir kutsama seç' }
      : { icon: 'swords', text: isTouchDevice ? `Mangalı etkileşim tuşuyla yak, ${ARENA_WAVES} dalgaya dayan` : `Mangalı yak, ${ARENA_WAVES} dalgaya dayan` }
    : null;

  // Bulmaca odası: oyuncunun ayağı odanın içindeyken (shared/puzzles.ts → FOOT_DX/DY).
  const footRoom = roomOf(gameState.dungeon.rooms, player.position.x + FOOT_DX, player.position.y + FOOT_DY);
  const puzzleRoom = footRoom && footRoom.category === 'puzzle' && footRoom.puzzle ? footRoom : null;
  const puzzleState = puzzleRoom ? gameState.puzzles?.[puzzleRoom.id] : undefined;

  const hasBlessings = !!blessings && blessings.length > 0;
  if (!championRoom && !arena && !prompt && !hasBlessings && !puzzleState) return null;

  return (
    <div className="flex max-w-full flex-col items-center gap-2">
      <AnimatePresence>
        {puzzleRoom && puzzleState && (
          <PuzzleStatus key={`puzzle-${puzzleRoom.id}`} room={puzzleRoom} state={puzzleState} tick={gameState.tick} />
        )}

        {championRoom && (
          <motion.div
            key="champion"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.2 }}
            role="status"
          >
            <Panel hud tone="gold" className="w-[min(340px,calc(100vw-32px))] px-3 pb-2.5 pt-2">
              <div className="flex items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-2">
                  <Icon name="crown" size={16} color="var(--gu-gold)" />
                  <span className="gu-display truncate text-[19px] text-[color:var(--gu-gold)]">{championRoom.championName}</span>
                </span>
                <span className="gu-label shrink-0">{monsterDisplay(championRoom.type).name}</span>
              </div>
              <Bar value={championRoom.hp} max={championRoom.maxHp} color="#e0963a" height={16} ghost label="Şampiyon canı">
                {Math.max(0, Math.ceil(championRoom.hp))} / {championRoom.maxHp}
              </Bar>
              <div className="mt-1 flex flex-wrap items-center justify-center gap-1">
                {[championRoom.eliteAffix, championRoom.eliteAffix2].map((affix) => {
                  const def = affix ? ELITE_AFFIXES[affix] : null;
                  if (!def || !def.name) return null;
                  return <TipChip key={affix} color={def.color} label={def.name} tip={def.description} />;
                })}
              </div>
            </Panel>
          </motion.div>
        )}

        {arena && (
          <motion.div
            key="arena"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            role="status"
          >
            <Panel hud tone="danger" className="flex items-center gap-3 px-3 pb-1.5 pt-1">
              <Icon name="swords" size={16} color="var(--gu-danger-hi)" />
              <span className="gu-display text-[19px] text-[color:var(--gu-parch)]">
                Dalga {arena.arenaWave}/{ARENA_WAVES}
              </span>
              {(arena.arenaWave ?? 0) < ARENA_WAVES && (
                <span className={`gu-num text-[13px] font-semibold ${arenaSeconds <= 5 ? 'text-[color:var(--gu-danger-hi)]' : 'text-[color:var(--gu-dim)]'}`}>
                  Sonraki {String(arenaSeconds).padStart(2, '0')} sn
                </span>
              )}
            </Panel>
          </motion.div>
        )}

        {prompt && (
          <motion.div
            key="prompt"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
          >
            <Panel hud tone="ember" className="flex items-center gap-2 px-3 py-1.5 text-[14px] font-medium">
              <Icon name={prompt.icon} size={16} color="var(--gu-torch)" />
              {!isTouchDevice && <BoundKey action="interact" />}
              <span>{prompt.text}</span>
            </Panel>
          </motion.div>
        )}
      </AnimatePresence>

      {hasBlessings && (
        <ul className="flex flex-wrap items-center justify-center gap-0.5" aria-label="Kutsamalar">
          {blessings.map((id, i) => {
            const def = BLESSINGS[id];
            if (!def) return null;
            return (
              <li key={`${id}-${i}`}>
                <TipChip
                  color={def.kind === 'pact' ? '#ff8fa3' : '#f5c04a'}
                  icon={iconForEmoji(def.emoji)}
                  label={def.name}
                  tip={def.description}
                />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
