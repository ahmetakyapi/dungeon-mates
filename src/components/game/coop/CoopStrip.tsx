'use client';

import { AnimatePresence, motion } from 'framer-motion';
import {
  COOP_ROOM_DONE,
  COOP_ROOM_INFO,
  COOP_ROOM_TUNING,
  GOAL_DONE,
  GOAL_FAILED,
  LOOT_TUNING,
  SYNERGY_INFO,
  TEAM_GOAL_INFO,
  TEAM_REWARD_INFO,
  TEAM_REWARD_TUNING,
  TICK_RATE,
  WEAPON_BY_ID,
  WEAPON_RARITY,
} from '../../../../shared/types';
import type { CoopAction, CoopFxState, CoopRoomState, GameState, LootRollState, TeamVoteState } from '../../../../shared/types';
import { Button, Chip, Icon, Panel } from '../ui';
import s from './coop.module.css';

/** Duyurunun ekranda kaldığı süre (tick). */
const CALLOUT_TICKS = Math.round(2.6 * TICK_RATE);
/** Zar / oy sonucu kartının kaldığı süre (tick). */
const RESULT_TICKS = 3 * TICK_RATE;

type CoopStripProps = {
  gameState: GameState;
  localId: string;
  compact?: boolean;
  onAction: (action: CoopAction) => void;
};

function nameOf(gs: GameState, id: string | undefined): string {
  if (!id) return '';
  return gs.players[id]?.name ?? 'Biri';
}

function Timer({ left, total }: { left: number; total: number }) {
  const pct = total > 0 ? Math.max(0, Math.min(1, left / total)) : 0;
  return (
    <div className={s.timer} aria-hidden>
      <div className={s.timerFill} style={{ transform: `scaleX(${pct})` }} />
    </div>
  );
}

function Callout({ fx, gs }: { fx: CoopFxState; gs: GameState }) {
  const info = SYNERGY_INFO[fx.id];
  const who = fx.b ? `${nameOf(gs, fx.a)} + ${nameOf(gs, fx.b)}` : nameOf(gs, fx.a);
  return (
    <motion.div
      key={fx.seq}
      className={s.callout}
      style={{ ['--c' as string]: info.color }}
      initial={{ opacity: 0, y: -6, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -4 }}
      transition={{ duration: 0.2 }}
      role="status"
    >
      <Icon name="link" size={16} color={info.color} />
      <span className={s.calloutName}>{fx.name}</span>
      <span className={s.calloutWho}>{who}</span>
    </motion.div>
  );
}

function RollCard({ roll, gs, localId, onAction }: { roll: LootRollState; gs: GameState; localId: string; onAction: CoopStripProps['onAction'] }) {
  const def = WEAPON_BY_ID[roll.weaponId];
  const rarity = def ? WEAPON_RARITY[def.rarity] : undefined;
  const mine = roll.choices[localId];
  const done = roll.until <= gs.tick || roll.winner !== '';
  const left = Math.max(0, roll.until - gs.tick);
  const ids = Object.keys(roll.choices);
  const waiting = ids.filter((id) => roll.choices[id] === 0).length;
  let result = '';
  if (done) result = roll.winner ? `${nameOf(gs, roll.winner)} kazandı (${roll.roll})` : 'Herkes Pas Geçti';
  return (
    <Panel hud tone="gold" className={`${s.card} gu-hud-tap`}>
      <div className={s.cardHead}>
        <span className={s.cardTitle} style={{ color: rarity?.color }}>{def?.name ?? 'Silah'}</span>
        <Chip color={rarity?.color ?? '#e9c172'}>{rarity?.label ?? 'Silah'}</Chip>
      </div>
      {done ? (
        <p className={s.cardText} style={{ display: 'block' }}>{result}</p>
      ) : mine === 0 ? (
        <>
          <p className={s.cardText}>İkiniz de kullanabilirsiniz: zar atın ya da pas geçin</p>
          <div className={s.row}>
            <Button size="sm" variant="ember" onClick={() => onAction({ t: 'roll', id: roll.id, need: true })}>İhtiyaç</Button>
            <Button size="sm" onClick={() => onAction({ t: 'roll', id: roll.id, need: false })}>Pas</Button>
          </div>
        </>
      ) : (
        <p className={s.cardText} style={{ display: 'block' }}>
          {mine === 1 ? 'Zar attın' : 'Pas geçtin'}{waiting > 0 ? ` · ${waiting} kişi bekleniyor` : ''}
        </p>
      )}
      {!done && <Timer left={left} total={LOOT_TUNING.rollTicks} />}
    </Panel>
  );
}

function VoteCard({ vote, gs, localId, onAction }: { vote: TeamVoteState; gs: GameState; localId: string; onAction: CoopStripProps['onAction'] }) {
  const mine = vote.votes[localId];
  const done = vote.result >= 0;
  const tally = vote.options.map((_, i) => Object.values(vote.votes).filter((v) => v === i).length);
  const left = Math.max(0, vote.until - gs.tick);
  return (
    <Panel hud tone="good" className={`${s.card} gu-hud-tap`}>
      <div className={s.cardHead}>
        <span className={s.cardTitle}>{done ? 'Takım Ödülü' : 'Ödülü Oylayın'}</span>
        <Icon name="trophy" size={16} color="var(--gu-gold)" />
      </div>
      <div className={s.row} role="group" aria-label="Takım ödülü oylaması">
        {vote.options.map((id, i) => {
          const info = TEAM_REWARD_INFO[id];
          const picked = mine === i;
          const won = done && vote.result === i;
          return (
            <Button
              key={id}
              size="sm"
              variant={won || picked ? 'ember' : 'stone'}
              disabled={done}
              aria-pressed={picked}
              title={info.text}
              onClick={() => onAction({ t: 'vote', id: vote.id, option: i })}
              className={s.option}
            >
              <span className={s.optionName} style={{ color: won ? undefined : info.color }}>{info.name}</span>
              <span className={s.optionVotes}>{tally[i]} oy</span>
            </Button>
          );
        })}
      </div>
      {!done && <Timer left={left} total={TEAM_REWARD_TUNING.voteTicks} />}
    </Panel>
  );
}

function RoomCard({ room, gs, localId }: { room: CoopRoomState; gs: GameState; localId: string }) {
  const info = COOP_ROOM_INFO[room.kind];
  const done = room.status === COOP_ROOM_DONE;
  const pct = room.need > 0 ? Math.round((room.prog / room.need) * 100) : 0;
  const me = gs.players[localId];
  const progress = room.kind === 'twin'
    ? `${room.mask === 3 ? 'İki taş basılı' : room.mask ? 'Bir taş basılı' : 'Taşlar boş'} · %${pct}`
    : `Tur ${room.prog}/${room.need}`;
  return (
    <Panel hud tone={done ? 'gold' : 'ember'} className={s.card} role="status">
      <div className={s.cardHead}>
        <span className="flex min-w-0 items-center gap-2">
          <Icon name={room.kind === 'twin' ? 'target' : 'link'} size={16} color="var(--gu-torch)" />
          <span className={s.cardTitle}>{info.name}</span>
        </span>
        <Chip color="#7dd3fc">Takım Odası</Chip>
      </div>
      <p className={s.cardText} style={done ? { display: 'block' } : undefined}>
        {done ? 'Açıldı: sandık takımın' : me && !me.alive ? 'Yerdesin: takımın açsın' : info.rule}
      </p>
      {!done && <p className={`${s.num} mt-1`}>{progress}</p>}
      {!done && room.kind === 'sync' && (
        <p className="gu-label mt-0.5">Pencere {(COOP_ROOM_TUNING.syncWindowTicks / TICK_RATE).toFixed(1)} sn</p>
      )}
    </Panel>
  );
}

/**
 * Takım şeridi (HUD başlığının altında): katın Takım Hedefi, son uyum
 * duyurusu (ad + kim), bekleyen silah zarı, ödül oylaması ve içinde
 * durulan takım odasının durumu. Hepsi sunucunun `GameState.coop`'undan.
 */
export function CoopStrip({ gameState: gs, localId, compact = false, onAction }: CoopStripProps) {
  const coop = gs.coop;
  if (!coop) return null;
  const tick = gs.tick;
  const me = gs.players[localId];

  const goal = coop.goal;
  let fx: CoopFxState | undefined;
  for (const f of coop.fx) if (tick - f.tick < CALLOUT_TICKS && (!fx || f.seq > fx.seq)) fx = f;

  const roll = coop.rolls.find((r) => localId in r.choices && (r.until > tick || tick - r.until < RESULT_TICKS));
  const vote = coop.vote && (coop.vote.result < 0 || coop.vote.until > tick) ? coop.vote : undefined;

  let room: CoopRoomState | undefined;
  if (me) {
    const rooms = gs.dungeon.rooms;
    for (const cr of coop.rooms) {
      const r = rooms.find((x) => x.id === cr.roomId);
      if (r && me.position.x >= r.x && me.position.x < r.x + r.width && me.position.y >= r.y && me.position.y < r.y + r.height) {
        room = cr;
        break;
      }
    }
  }

  return (
    <div className={`${s.strip} ${compact ? s.compact : ''}`}>
      {goal && (
        <div
          className={`${s.goal} gu-hud-tap`}
          data-done={goal.status === GOAL_DONE ? '' : undefined}
          data-failed={goal.status === GOAL_FAILED ? '' : undefined}
          title={`Takım Hedefi: ${TEAM_GOAL_INFO[goal.id].text(goal.target)}`}
        >
          <Icon name={goal.status === GOAL_DONE ? 'check' : goal.status === GOAL_FAILED ? 'x' : 'trophy'} size={14}
            color={goal.status === GOAL_DONE ? 'var(--gu-good)' : goal.status === GOAL_FAILED ? 'var(--gu-mute)' : 'var(--gu-gold)'} />
          <span className={s.goalName}>{TEAM_GOAL_INFO[goal.id].name}</span>
          {goal.target > 1 && <span className={s.num}>{goal.prog}/{goal.target}</span>}
          <span className={s.goalText}>{goal.status === GOAL_FAILED ? 'Kaçtı' : goal.status === GOAL_DONE ? 'Tamam' : TEAM_GOAL_INFO[goal.id].text(goal.target)}</span>
        </div>
      )}
      <AnimatePresence>{fx && <Callout key={fx.seq} fx={fx} gs={gs} />}</AnimatePresence>
      {vote && <VoteCard vote={vote} gs={gs} localId={localId} onAction={onAction} />}
      {!vote && roll && <RollCard roll={roll} gs={gs} localId={localId} onAction={onAction} />}
      {!vote && !roll && room && <RoomCard room={room} gs={gs} localId={localId} />}
    </div>
  );
}
