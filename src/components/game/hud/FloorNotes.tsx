'use client';

import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import type { FloorNotePayload, FloorPropState, GameState, PlayerState } from '../../../../shared/types';
import {
  WELL_OUTCOME_INFO,
  FLOOR_LORE, FLOOR_MEMORIES, MEMORY_CAST, FLOOR_OBJECTIVES, FLOOR_PATHS, FLOOR_PROP_INFO, LORE_PAGE_BY_ID, SECRET_TUNING, SET_PIECES, TICK_RATE, ACTS,
} from '../../../../shared/types';
import { hintSeen, markHint } from '@/lib/hints';
import { hudBand, writeHudColumn } from '@/game/renderer/hudBand';
import { BoundKey, Panel, Icon, type IconName } from '../ui';
import { useKeyLabel } from '@/hooks/useKeyBinding';

type Entry = FloorNotePayload & { _id: number };

type FloorNotesProps = {
  notes: Entry[];
  gameState: GameState;
  player: PlayerState;
  isTouchDevice?: boolean;
  /** HUD'un sağ sütunu: kat hedefi çipi oraya yerleşir (yoksa üst ortada). */
  slot?: HTMLElement | null;
};

const EASE = [0.22, 1, 0.36, 1] as const;
const NOTE_MS = 3200;
/** The goal's rule line stays this long after the floor starts (then name + live count only). */
const OBJ_FRESH_MS = 6000;
const LORE_MS = 9000;
const COACH_MS = 6500;
const PROMPT_RADIUS = 1.7;

/** A whisper is a sentence: it stays longer than a chip of a few words. */
const WHISPER_MS = 6500;

type Chip = { id: number; icon: IconName; title: string; text?: string; color: string; ms?: number };
type TimedChip = Chip & { until: number };
type Lore = { id: number; pageId: string; who: string; chip?: boolean };
/** One thing waiting for the phone's single transient slot. */
type Slot = { kind: 'chips'; chips: Chip[] } | { kind: 'lore'; lore: Lore };

/** Most items waiting for the slot; older chips drop first, pages never. */
const QUEUE_MAX = 4;

/**
 * Notes already handled, by entry identity. Module scope on purpose: the
 * socket hook keeps the last few notes in its list, and FloorNotes unmounts
 * and mounts again (shop, boss intro, reconnect). With a per-mount counter
 * every remount replayed those notes, so a Kayıp Sayfa read on the floor came
 * back again and again, through the boss fight. Each note shows once.
 */
const handledNotes = new WeakSet<object>();

/** Phone (upright or held sideways): one slot, cards wait their turn. */
const COMPACT_QUERY = '(max-height: 499px), (max-width: 699px) and (orientation: portrait)';

/**
 * `html[data-dm-combat]` (HUD.tsx): a fight is on near the local hero. Read
 * here so a phone's page card turns into a one-line chip mid-fight.
 */
function useCombatFlag(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const root = document.documentElement;
    const read = () => setOn(root.hasAttribute('data-dm-combat'));
    read();
    const mo = new MutationObserver(read);
    mo.observe(root, { attributes: true, attributeFilter: ['data-dm-combat'] });
    return () => mo.disconnect();
  }, []);
  return on;
}

function useCompactSlot(): boolean {
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(COMPACT_QUERY);
    const read = () => setCompact(mq.matches);
    read();
    mq.addEventListener('change', read);
    return () => mq.removeEventListener('change', read);
  }, []);
  return compact;
}

function noteChip(n: Entry, players: GameState['players'], selfId: string): Chip | null {
  const who = n.playerId ? (n.playerId === selfId ? 'Sen' : players[n.playerId]?.name ?? 'Biri') : '';
  switch (n.kind) {
    case 'secret_found': return { id: n._id, icon: 'door', title: 'Gizli Kasa Bulundu', text: who ? `${who} çatlağı kırdı` : undefined, color: FLOOR_PROP_INFO.crack.color };
    case 'setpiece_enter': {
      const sp = Object.values(SET_PIECES).find((s) => s.name === n.text);
      return { id: n._id, icon: 'eye', title: n.text ?? 'Perde Odası', text: sp?.hint, color: sp?.color ?? 'var(--gu-torch)' };
    }
    case 'setpiece_done': return { id: n._id, icon: 'trophy', title: `${n.text ?? 'Perde Odası'} Tamamlandı`, text: 'Ödül odanın ortasında', color: 'var(--gu-gold)' };
    case 'objective': return { id: n._id, icon: 'target', title: 'Kat Hedefi', text: n.text, color: 'var(--gu-torch)' };
    case 'objective_done': return { id: n._id, icon: 'check', title: 'Hedef Tamamlandı', text: `${n.text ?? ''} · altın ve XP herkese`, color: 'var(--gu-good)' };
    case 'objective_failed': return { id: n._id, icon: 'x', title: 'Hedef Kaçtı', text: n.text, color: 'var(--gu-danger-hi)' };
    case 'wisp': return { id: n._id, icon: 'ghost', title: 'Gezgin Ruh Belirdi', text: 'Odadan odaya atlıyor: haritada izini sür', color: FLOOR_PROP_INFO.wisp.color };
    case 'wisp_caught': return { id: n._id, icon: 'ghost', title: 'Gezgin Ruh Yakalandı', text: 'Çatlaklar artık haritada', color: FLOOR_PROP_INFO.wisp.color };
    case 'stairs_open': return { id: n._id, icon: 'stairs', title: 'Bütün Odalar Temiz', text: 'Merdiven haritada işaretli', color: '#7fd6ff' };
    case 'path': return n.path ? { id: n._id, icon: n.path === 'blood' ? 'sword' : 'star', title: FLOOR_PATHS[n.path].name, text: FLOOR_PATHS[n.path].tagline, color: FLOOR_PATHS[n.path].color } : null;
    case 'lone_wolf': return { id: n._id, icon: 'moon', title: 'Yalnız Kurt', text: 'Tek başınasın: iksir ve XP biraz daha bol, yol rüzgârı daha güçlü', color: 'var(--gu-torch)' };
    case 'whisper': {
      const line = n.floor !== undefined && n.line !== undefined ? FLOOR_LORE[n.floor]?.whispers?.[n.line] : undefined;
      return line ? { id: n._id, icon: 'book', title: 'Bir İz', text: line, color: '#e8d9b0', ms: WHISPER_MS } : null;
    }
    case 'memory': {
      const mem = n.floor !== undefined ? FLOOR_MEMORIES[n.floor] : undefined;
      return mem ? { id: n._id, icon: 'flame', title: 'Köz Anısı', text: `${mem.title} · Deftere yazıldı`, color: FLOOR_PROP_INFO.memory.color } : null;
    }
    case 'well': {
      // [well] Dileğin sonucu (shared/rooms.ts WELL_OUTCOME_INFO).
      if (!n.well || (n.well === 'poor' && n.playerId !== selfId)) return null;
      const info = WELL_OUTCOME_INFO[n.well];
      const icon: IconName = n.well === 'heal' ? 'heart' : n.well === 'orb' ? 'orb' : n.well === 'gold' || n.well === 'poor' ? 'coin' : n.well === 'relic' ? 'gem' : 'drop';
      const threw = n.playerId === selfId ? `Kuyuya ${n.amount ?? ''} altın attın` : `${who} kuyuya ${n.amount ?? ''} altın attı`;
      const text = n.well === 'poor' ? `Bir dilek ${n.amount ?? '?'} altın` : who ? `${threw} · ${info.text}` : info.text;
      return { id: n._id, icon, title: info.title, text, color: info.color };
    }
    case 'ambush': return { id: n._id, icon: 'skull', title: 'Lahitten Bir Ölü Kalktı', text: who ? `${who} yanlış kapağı kaldırdı` : undefined, color: 'var(--gu-danger-hi)' };
    default: return null;
  }
}

/** Yanındaki parçanın etkileşim ipucu. */
function propPrompt(p: FloorPropState, roomCleared: boolean, key: string): { name: string; detail: string; color: string } | null {
  const info = FLOOR_PROP_INFO[p.kind];
  if (p.kind === 'crack') return { name: info.name, detail: `Vur ya da ${key} ile kır · ${(p.maxHp ?? 0) - (p.hp ?? 0)}/${p.maxHp ?? 0}`, color: info.color };
  if (p.kind === 'crystal') return { name: info.name, detail: `Vurarak kır · ${(p.maxHp ?? 0) - (p.hp ?? 0)}/${p.maxHp ?? 0}`, color: info.color };
  if (p.kind === 'vent') return { name: info.name, detail: `Vurarak mühürle · ${(p.maxHp ?? 0) - (p.hp ?? 0)}/${p.maxHp ?? 0}`, color: info.color };
  if (p.kind === 'sarcophagus') return { name: info.name, detail: roomCleared ? `${key} ile kapağı kaldır` : 'Önce odayı temizle', color: info.color };
  return null;
}

/**
 * Kat keşfi bildirimleri (`game:floor_note`): kısa çipler, Kayıp Sayfa kartı,
 * kat hedefi çipi, parça ipucu ve ilk kez görülen şeyler için tek satırlık
 * yönlendirme (bu cihazda bir kez; modal yok).
 */
export function FloorNotes({ notes, gameState, player, isTouchDevice = false, slot }: FloorNotesProps) {
  const interactKey = useKeyLabel('interact');
  const compact = useCompactSlot();
  const compactRef = useRef(compact);
  compactRef.current = compact;
  const combat = useCombatFlag();
  const combatRef = useRef(combat);
  combatRef.current = combat;
  // Desktop: chips under the floor title, the page card bottom-left (they never meet).
  const [chips, setChips] = useState<TimedChip[]>([]);
  // Pages wait for each other everywhere; on a phone chips wait for them too.
  const [queue, setQueue] = useState<Slot[]>([]);
  const [active, setActive] = useState<Slot | null>(null);
  const [coach, setCoach] = useState<{ id: string; text: string } | null>(null);
  const nearHinted = useRef<number>(-1);
  const coachRef = useRef<HTMLDivElement | null>(null);
  // [camera-safe] The coach card sits just under the top HUD row, where the
  // camera would otherwise park the local hero: it tells the camera (once on
  // show, once on hide) so the hero eases below it while it is up.
  useEffect(() => {
    // Only a card hanging from the top band counts (desktop and upright phone
    // put the coach low, away from where the camera parks the hero).
    const el = coach ? coachRef.current : null;
    writeHudColumn(hudBand.card, el && el.getBoundingClientRect().top < window.innerHeight * 0.4 ? el : null);
    hudBand.version++;
    return () => { writeHudColumn(hudBand.card, null); hudBand.version++; };
  }, [coach]);
  // Fresh-goal flash: a sequence number (0 = calm), so a new goal restarts it.
  const [objFresh, setObjFresh] = useState(0);

  // Every expiry below is an effect keyed on the state it clears. Timers kept
  // in refs and cleared on unmount broke under React's dev double-mount: the
  // first mount's cleanup killed the timer, the note was already handled, and
  // the chip ("Yalnız Kurt"), the goal flash and the coach card never left.
  useEffect(() => {
    if (!coach) return;
    const t = setTimeout(() => setCoach(null), COACH_MS);
    return () => clearTimeout(t);
  }, [coach]);
  useEffect(() => {
    if (!objFresh) return;
    const t = setTimeout(() => setObjFresh(0), OBJ_FRESH_MS);
    return () => clearTimeout(t);
  }, [objFresh]);
  useEffect(() => {
    if (chips.length === 0) return;
    let next = Infinity;
    for (const c of chips) next = Math.min(next, c.until);
    const t = setTimeout(() => {
      const now = Date.now();
      setChips((prev) => prev.filter((c) => c.until > now));
    }, Math.max(0, next - Date.now()) + 20);
    return () => clearTimeout(t);
  }, [chips]);

  const showCoach = (id: string, text: string): void => {
    if (hintSeen(id)) return;
    markHint(id);
    setCoach({ id, text });
  };

  const enqueue = (item: Slot): void => {
    setQueue((prev) => {
      const next = [...prev, item];
      while (next.length > QUEUE_MAX) {
        const drop = next.findIndex((q) => q.kind === 'chips');
        if (drop < 0) break;
        next.splice(drop, 1);
      }
      return next;
    });
  };

  const pushChip = (chip: Chip, keep = 1): void => {
    if (compactRef.current) { enqueue({ kind: 'chips', chips: [chip] }); return; }
    setChips((prev) => [...prev.slice(-keep), { ...chip, until: Date.now() + (chip.ms ?? NOTE_MS) }]);
  };

  // The slot: the next item shows when the current one has had its time; it
  // always expires (the timer is the only way in, and it is set with the item).
  useEffect(() => {
    if (active || queue.length === 0) return;
    const [head, ...rest] = queue;
    let item = head;
    let remaining = rest;
    // Two chips in a row share the slot (as on desktop), a page stands alone.
    if (head.kind === 'chips' && rest[0]?.kind === 'chips') {
      item = { kind: 'chips', chips: [...head.chips, ...rest[0].chips].slice(-2) };
      remaining = rest.slice(1);
    }
    // Phone mid-fight: a page is one line (its title), never a card over the
    // fight; the whole text waits in the Keşif Defteri. Decided once, so the
    // chip does not grow into a card when the fight ends under it.
    if (item.kind === 'lore' && compactRef.current && combatRef.current) item = { kind: 'lore', lore: { ...item.lore, chip: true } };
    setQueue(remaining);
    setActive(item);
  }, [active, queue]);
  useEffect(() => {
    if (!active) return;
    const ms = active.kind === 'lore'
      ? (active.lore.chip ? NOTE_MS : LORE_MS)
      : active.chips.reduce((m, c) => Math.max(m, c.ms ?? NOTE_MS), NOTE_MS);
    const t = setTimeout(() => setActive(null), ms);
    return () => clearTimeout(t);
  }, [active]);

  // Turning the phone sideways mid-card: desktop chips move into the queue.
  useEffect(() => {
    if (!compact || chips.length === 0) return;
    enqueue({ kind: 'chips', chips: chips.map(({ until: _until, ...c }) => c) });
    setChips([]);
  }, [compact, chips]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    for (const n of notes) {
      if (handledNotes.has(n)) continue;
      handledNotes.add(n);
      if (n.kind === 'lore' && n.pageId && LORE_PAGE_BY_ID[n.pageId]) {
        const who = n.playerId ? (n.playerId === player.id ? 'Sen buldun' : `${gameState.players[n.playerId]?.name ?? 'Biri'} buldu`) : '';
        enqueue({ kind: 'lore', lore: { id: n._id, pageId: n.pageId, who } });
        showCoach('lore_first', 'Kayıp Sayfalar Keşif Defterine yazılır; ana sayfadan, lobiden ya da oyun sonundan okuyabilirsin.');
        continue;
      }
      // The objective already sits in the HUD (tracker column or its float): flash it there
      // instead of a second banner over the playfield.
      if (n.kind === 'objective') {
        setObjFresh(n._id || 1);
        continue;
      }
      if (n.kind === 'setpiece_enter') showCoach('setpiece_first', 'Perde odası her perdede başka: Yüzey\'de lahitler, Derinlikler\'de kristaller, Ateşin Kalbi\'nde kor bacaları.');
      const chip = noteChip(n, gameState.players, player.id);
      if (chip) pushChip(chip);
    }
  }, [notes]); // eslint-disable-line react-hooks/exhaustive-deps

  const floor = gameState.floor;
  const px = player.position.x;
  const py = player.position.y;

  // Çatlağa yaklaşınca bir kez "rüzgâr sesi" (kat başına) ve ilk kez görülünce ipucu.
  useEffect(() => {
    if (!floor || !player.alive) return;
    const r2 = SECRET_TUNING.hintRadius * SECRET_TUNING.hintRadius;
    for (const p of floor.props) {
      if (p.kind !== 'crack' || p.status === 'done') continue;
      if ((p.x - px) ** 2 + (p.y - py) ** 2 > r2) continue;
      const key = gameState.dungeon.currentFloor * 1000 + p.id;
      if (nearHinted.current === key) return;
      nearHinted.current = key;
      const chip: Chip = { id: -key, icon: 'eye', title: 'Rüzgâr Sesi', text: 'Duvarlardan birinin ardı boş gibi', color: FLOOR_PROP_INFO.crack.color };
      pushChip(chip);
      showCoach('crack_first', 'Çatlak duvarı vurarak ya da yanında R\'ye basarak kır. Ardında hazine var.');
      return;
    }
  }, [floor, px, py, player.alive, gameState.dungeon.currentFloor]); // eslint-disable-line react-hooks/exhaustive-deps

  // Yol rüzgârı ilk kez estiğinde.
  useEffect(() => {
    if (player.speedBoosted && !player.sprinting) showCoach('haste_first', 'Yol Rüzgârı: temizlenmiş yerlerde daha hızlı yürürsün.');
  }, [player.speedBoosted]); // eslint-disable-line react-hooks/exhaustive-deps

  const prompt = useMemo(() => {
    if (!floor || !player.alive) return null;
    let best: FloorPropState | null = null;
    let bestD = PROMPT_RADIUS * PROMPT_RADIUS;
    for (const p of floor.props) {
      if (p.status === 'done' || p.kind === 'lore' || p.kind === 'wisp' || p.kind === 'memory') continue;
      const d = (p.x - px) ** 2 + (p.y - py) ** 2;
      if (d <= bestD) { bestD = d; best = p; }
    }
    if (!best) return null;
    const room = floor.setPiece ? gameState.dungeon.rooms.find((r) => r.id === floor.setPiece!.roomId) : undefined;
    return propPrompt(best, !!room?.cleared, isTouchDevice ? 'etkileşim' : interactKey);
  }, [floor, px, py, player.alive, gameState.dungeon.rooms, isTouchDevice, interactKey]);

  // [memory] Balon tuvalde çizilir; ekran okuyucu aynı satırı buradan duyar.
  const memory = floor?.props.find((p) => p.kind === 'memory' && p.status === 'active');
  const memoryLine = memory?.line !== undefined ? FLOOR_MEMORIES[gameState.dungeon.currentFloor]?.lines[memory.line] : undefined;
  const memoryWho = !memoryLine ? '' : memoryLine.who === 'hero' ? gameState.players[memory?.by ?? '']?.name ?? '' : MEMORY_CAST[memoryLine.who].name;

  const obj = floor?.objective;
  const secsLeft = obj?.deadlineTick !== undefined ? Math.max(0, Math.ceil((obj.deadlineTick - gameState.tick) / TICK_RATE)) : null;
  // Desktop: chips keep their own row and pages use the slot; phone: the slot holds either.
  const lore = active?.kind === 'lore' ? active.lore : null;
  const page = lore ? LORE_PAGE_BY_ID[lore.pageId] : null;
  const shownChips = compact ? (active?.kind === 'chips' ? active.chips : []) : chips;

  // Quiet by default: icon + name (+ the live clock of a timed goal). The rule
  // line shows only while the goal is fresh; it stays in the tooltip after.
  const objRule = obj ? FLOOR_OBJECTIVES[obj.kind].text(obj.seconds ?? 0) : '';
  const objClock = obj && obj.status === 'active' && obj.kind === 'swift' && secsLeft !== null
    ? `${Math.floor(secsLeft / 60)}:${String(secsLeft % 60).padStart(2, '0')}` : null;
  const objStatus = obj?.status === 'done' ? 'Tamamlandı' : obj?.status === 'failed' ? 'Kaçtı' : null;
  const objectiveChip = obj && (
    <Panel
      hud
      className="gu fl-objective"
      data-status={obj.status}
      data-fresh={objFresh > 0 && obj.status === 'active' ? '' : undefined}
      title={`Kat Hedefi · ${FLOOR_OBJECTIVES[obj.kind].name}: ${objStatus ?? objRule}`}
      style={{ ['--c' as string]: obj.status === 'done' ? 'var(--gu-good)' : obj.status === 'failed' ? 'var(--gu-mute)' : 'var(--gu-torch)' } as CSSProperties}
      data-floor-objective
    >
      <Icon name={obj.status === 'done' ? 'check' : obj.status === 'failed' ? 'x' : 'target'} size={16} />
      <span className="fl-objective-text">
        <span className="fl-objective-name">
          {FLOOR_OBJECTIVES[obj.kind].name}
          {objClock && <span className="fl-objective-num">{objClock}</span>}
        </span>
        {objFresh > 0 && obj.status === 'active' && <small>{objRule}</small>}
      </span>
      <span className="sr-only">{objStatus ?? objRule}</span>
    </Panel>
  );

  return (
    <>
      {objectiveChip && (slot ? createPortal(objectiveChip, slot) : <div className="fl-objective-float">{objectiveChip}</div>)}

      <p className="sr-only" aria-live="polite" data-floor-memory>{memoryLine ? `${memoryWho}: ${memoryLine.text}` : ''}</p>

      <div className="fl-notes" data-compact={compact ? '' : undefined} aria-live="polite">
        <AnimatePresence>
          {shownChips.map((c) => (
            <motion.div key={c.id} initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.22, ease: EASE }}>
              <Panel hud className="gu gu-event-chip fl-chip" style={{ ['--c' as string]: c.color } as CSSProperties}>
                <Icon name={c.icon} size={16} color={c.color} />
                <span style={{ color: c.color }}>{c.title}</span>
                {c.text && <small>{c.text}</small>}
              </Panel>
            </motion.div>
          ))}
          {page && lore && lore.chip && (
            <motion.div
              key={`lore-${lore.id}`}
              className="fl-lore-chip"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.22, ease: EASE }}
              aria-label={`Kayıp Sayfa: ${page.title}. Tamamı Keşif Defterinde.`}
              data-lore-card
            >
              <Panel hud className="gu gu-event-chip fl-chip" style={{ ['--c' as string]: 'var(--gu-torch)' } as CSSProperties}>
                <Icon name="book" size={16} color="var(--gu-torch)" />
                <span style={{ color: 'var(--gu-torch)' }}>Kayıp Sayfa</span>
                <small>{page.title} · Defterde</small>
              </Panel>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <AnimatePresence>
        {page && lore && !lore.chip && (
          <motion.aside
            key={lore.id}
            className="fl-lore"
            data-compact={compact ? '' : undefined}
            data-touch={isTouchDevice && !compact ? '' : undefined}
            initial={compact ? { opacity: 0, y: 10 } : { opacity: 0, x: -24 }}
            animate={compact ? { opacity: 1, y: 0 } : { opacity: 1, x: 0 }}
            exit={compact ? { opacity: 0, y: 6 } : { opacity: 0, x: -16 }}
            transition={{ duration: 0.32, ease: EASE }}
            aria-label={`Kayıp Sayfa: ${page.title}`}
            data-lore-card
          >
            <p className="fl-lore-kicker"><Icon name="book" size={16} /> Kayıp Sayfa · {ACTS[page.act - 1].name}</p>
            <h3 className="fl-lore-title">{page.title}</h3>
            <p className="fl-lore-text">{page.text}</p>
            <p className="fl-lore-source">{page.source}{lore.who ? ` · ${lore.who}` : ''}</p>
          </motion.aside>
        )}
      </AnimatePresence>

      {coach && (
        <div ref={coachRef} className="fl-coach" role="note">
          <span className="fl-hint-mark" aria-hidden>?</span>
          {coach.text}
        </div>
      )}

      {prompt && (
        <Panel hud className="gu gu-event-prompt fl-prompt" style={{ ['--c' as string]: prompt.color } as CSSProperties} data-floor-prompt>
          {!isTouchDevice && <BoundKey action="interact" />}
          <span style={{ color: prompt.color }}>{prompt.name}</span>
          <small>{prompt.detail}</small>
        </Panel>
      )}
    </>
  );
}
