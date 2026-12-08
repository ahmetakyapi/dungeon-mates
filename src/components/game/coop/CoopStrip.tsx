'use client';

import { useEffect, useState } from 'react';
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
import type { CoopAction, CoopFxState, CoopRoomState, GameState, LootRollState, TeamGoalState, TeamVoteState } from '../../../../shared/types';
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

/**
 * [boss-fold] Boss phase: the centre column already carries the boss bar and
 * the phase card, so the strip does not stack more chips under them into the
 * play field. On a phone the Takım Hedefi moves to the left column
 * (`CoopGoalSide`, hidden upright) and the synergy callout is not shown in the
 * HUD at all: its name already rises in the world over the pair (CoopFx). On
 * desktop both stay, the callout as a small chip.
 */
type StripFold = 'none' | 'boss' | 'bossPhone';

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

function Callout({ fx, gs, small = false }: { fx: CoopFxState; gs: GameState; small?: boolean }) {
  const info = SYNERGY_INFO[fx.id];
  const who = fx.b ? `${nameOf(gs, fx.a)} + ${nameOf(gs, fx.b)}` : nameOf(gs, fx.a);
  return (
    <motion.div
      key={fx.seq}
      className={`${s.callout} ${small ? s.calloutSmall : ''}`}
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

function VoteCard({ vote, gs, localId, onAction, keyHint }: { vote: TeamVoteState; gs: GameState; localId: string; onAction: CoopStripProps['onAction']; keyHint?: boolean }) {
  const mine = vote.votes[localId];
  const done = vote.result >= 0;
  const tally = vote.options.map((_, i) => Object.values(vote.votes).filter((v) => v === i).length);
  const left = Math.max(0, vote.until - gs.tick);
  return (
    <Panel hud tone="good" className={`${s.card} ${s.vote} gu-hud-tap`}>
      <div className={s.cardHead}>
        <span className={s.cardTitle}>{done ? 'Takım Ödülü' : 'Ödülü Oylayın'}</span>
        {keyHint && !done ? <span className={s.keyHint}><kbd>V</kbd> seçeneği değiştirir</span> : <Icon name="trophy" size={16} color="var(--gu-gold)" />}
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
              <span className={s.optionName} style={{ color: won || picked ? undefined : info.color }}>{info.name}</span>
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
    <Panel hud tone={done ? 'gold' : 'ember'} className={`${s.card} ${s.roomCard}`} role="status" title={`Takım Odası · ${info.name}: ${info.rule}`}>
      <div className={s.cardHead}>
        <span className="flex min-w-0 items-center gap-2">
          <Icon name={room.kind === 'twin' ? 'target' : 'link'} size={16} color="var(--gu-torch)" />
          <span className={s.cardTitle}>{info.name}</span>
          {/* Phone mid-fight the card folds to this one line (coop.module.css). */}
          <span className={`${s.num} ${s.roomInline}`}>{done ? 'Açıldı' : progress}</span>
        </span>
        <span className={s.roomTag}><Chip color="#7dd3fc">Takım Odası</Chip></span>
      </div>
      <p className={s.cardText} style={done ? { display: 'block' } : undefined}>
        {done ? 'Açıldı: sandık takımın' : me && !me.alive ? 'Yerdesin: takımın açsın' : info.rule}
      </p>
      {!done && <p className={`${s.num} ${s.roomFull} mt-1`}>{progress}</p>}
      {!done && room.kind === 'sync' && (
        <p className={`gu-label ${s.roomFull} mt-0.5`}>Pencere {(COOP_ROOM_TUNING.syncWindowTicks / TICK_RATE).toFixed(1)} sn</p>
      )}
    </Panel>
  );
}

/** How long the team goal's rule line stays after it appears or changes, ms. */
const GOAL_FRESH_MS = 6000;

/**
 * The floor's Takım Hedefi as one chip: name + count. The rule line shows only
 * for a few seconds when the goal appears or its state changes; after that it
 * lives in the tooltip, so the chip does not repeat a sentence all floor long.
 * Link icon (the team's sign, as in the synergy callouts): the trophy belongs
 * to the challenge tracker.
 */
function TeamGoal({ goal, quiet = false }: { goal: TeamGoalState; quiet?: boolean }) {
  const key = `${goal.id}:${goal.status}`;
  const [fresh, setFresh] = useState(true);
  useEffect(() => {
    setFresh(true);
    const t = setTimeout(() => setFresh(false), GOAL_FRESH_MS);
    return () => clearTimeout(t);
  }, [key]);
  const done = goal.status === GOAL_DONE;
  const failed = goal.status === GOAL_FAILED;
  const rule = TEAM_GOAL_INFO[goal.id].text(goal.target);
  return (
    <div
      className={`${s.goal} gu-hud-tap`}
      data-done={done ? '' : undefined}
      data-failed={failed ? '' : undefined}
      title={`Takım Hedefi: ${rule}`}
    >
      <Icon name={done ? 'check' : failed ? 'x' : 'link'} size={16}
        color={done ? 'var(--gu-good)' : failed ? 'var(--gu-mute)' : 'var(--gu-torch)'} />
      <span className={s.goalName}>{TEAM_GOAL_INFO[goal.id].name}</span>
      {goal.target > 1 && !done && !failed && <span className={s.num}>{goal.prog}/{goal.target}</span>}
      {fresh && !quiet && <span className={s.goalText}>{failed ? 'Kaçtı' : done ? 'Tamam' : rule}</span>}
    </div>
  );
}

/**
 * Takım şeridi (HUD başlığının altında): katın Takım Hedefi, son uyum
 * duyurusu (ad + kim), bekleyen silah zarı, ödül oylaması ve içinde
 * durulan takım odasının durumu. Hepsi sunucunun `GameState.coop`'undan.
 */
export function CoopStrip({ gameState: gs, localId, compact = false, fold = 'none' }: CoopStripProps & { fold?: StripFold }) {
  const coop = gs.coop;
  if (!coop) return null;
  const tick = gs.tick;
  const me = gs.players[localId];

  const goal = fold === 'bossPhone' ? undefined : coop.goal;
  let fx: CoopFxState | undefined;
  if (fold !== 'bossPhone') for (const f of coop.fx) if (tick - f.tick < CALLOUT_TICKS && (!fx || f.seq > fx.seq)) fx = f;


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
    <div className={`${s.strip} ${compact ? s.compact : ''} gu-coop-strip`}>
      {goal && <TeamGoal goal={goal} />}
      <AnimatePresence>{fx && <Callout key={fx.seq} fx={fx} gs={gs} small={fold === 'boss'} />}</AnimatePresence>
      {room && <RoomCard room={room} gs={gs} localId={localId} />}
    </div>
  );
}

/**
 * [boss-fold] The Takım Hedefi in the left column during a phone boss fight
 * (name + count, the rule in the tooltip); upright phones hide it (coop.module.css).
 */
export function CoopGoalSide({ gameState: gs }: { gameState: GameState }) {
  const goal = gs.coop?.goal;
  if (!goal) return null;
  return <div className={s.goalSide}><TeamGoal goal={goal} quiet /></div>;
}

function activeVote(gs: GameState): TeamVoteState | undefined {
  const v = gs.coop?.vote;
  return v && (v.result < 0 || v.until > gs.tick) ? v : undefined;
}

function activeRoll(gs: GameState, localId: string): LootRollState | undefined {
  return gs.coop?.rolls.find((r) => localId in r.choices && (r.until > gs.tick || gs.tick - r.until < RESULT_TICKS));
}

/**
 * Takım kararları (ödül oylaması, silah zarı): oyun alanının ortasında değil,
 * HUD'un yanında. Masaüstünde sol sütunda parti çerçevelerinin altında,
 * telefonda başlığın altında ince bir şerit. Dövüşte (`html[data-dm-combat]`)
 * tek satırlık bir çipe katlanır; çipe dokununca / tıklayınca açılır. Klavyede
 * V oylamadaki seçeneği sırayla değiştirir (oy değiştirilebilir, sunucu son
 * oyu sayar); düğmeler Tab ile de seçilir.
 */
export function CoopDock({ gameState: gs, localId, compact = false, onAction }: CoopStripProps) {
  const vote = activeVote(gs);
  const roll = vote ? undefined : activeRoll(gs, localId);
  const voteId = vote?.id ?? -1;
  const [open, setOpen] = useState(false);
  useEffect(() => { setOpen(false); }, [voteId, roll?.id]);

  const live = vote && vote.result < 0 ? vote : undefined;
  const mine = live ? live.votes[localId] : undefined;
  useEffect(() => {
    if (!live) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'KeyV' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target;
      if (t instanceof HTMLElement && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      e.preventDefault();
      const next = mine === undefined || mine < 0 ? 0 : (mine + 1) % live.options.length;
      onAction({ t: 'vote', id: live.id, option: next });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [live, mine, onAction]);

  if (!vote && !roll) return null;
  const pending = vote ? vote.result < 0 && (mine === undefined || mine < 0) : !!roll && roll.choices[localId] === 0 && roll.winner === '' && roll.until > gs.tick;
  const label = vote ? (vote.result >= 0 ? 'Takım Ödülü' : 'Ödül Oylaması') : 'Silah Zarı';
  return (
    <div className={`${s.dock} ${compact ? s.compact : ''}`} data-open={open ? '' : undefined}>
      <button
        type="button"
        className={`${s.dockChip} gu-hud-tap`}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        data-pending={pending ? '' : undefined}
      >
        <Icon name="trophy" size={14} color="var(--gu-gold)" />
        <span>{label}</span>
        {pending && <span className={s.dockDot} aria-label="Seçim bekliyor" />}
      </button>
      <div className={s.dockBody}>
        {vote && <VoteCard vote={vote} gs={gs} localId={localId} onAction={onAction} keyHint={!compact} />}
        {roll && <RollCard roll={roll} gs={gs} localId={localId} onAction={onAction} />}
      </div>
    </div>
  );
}
