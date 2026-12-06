'use client';

import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import type { FloorNotePayload, FloorPropState, GameState, PlayerState } from '../../../../shared/types';
import {
  FLOOR_OBJECTIVES, FLOOR_PATHS, FLOOR_PROP_INFO, LORE_PAGE_BY_ID, SECRET_TUNING, SET_PIECES, TICK_RATE, ACTS,
} from '../../../../shared/types';
import { hintSeen, markHint } from '@/lib/hints';
import { KeyHint, Panel, Icon, type IconName } from '../ui';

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
const OBJ_FRESH_MS = 3200;
const LORE_MS = 9000;
const COACH_MS = 6500;
const PROMPT_RADIUS = 1.7;

type Chip = { id: number; icon: IconName; title: string; text?: string; color: string };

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
    case 'ambush': return { id: n._id, icon: 'skull', title: 'Lahitten Bir Ölü Kalktı', text: who ? `${who} yanlış kapağı kaldırdı` : undefined, color: 'var(--gu-danger-hi)' };
    default: return null;
  }
}

/** Yanındaki parçanın etkileşim ipucu. */
function propPrompt(p: FloorPropState, roomCleared: boolean): { name: string; detail: string; color: string } | null {
  const info = FLOOR_PROP_INFO[p.kind];
  if (p.kind === 'crack') return { name: info.name, detail: `Vur ya da R ile kır · ${(p.maxHp ?? 0) - (p.hp ?? 0)}/${p.maxHp ?? 0}`, color: info.color };
  if (p.kind === 'crystal') return { name: info.name, detail: `Vurarak kır · ${(p.maxHp ?? 0) - (p.hp ?? 0)}/${p.maxHp ?? 0}`, color: info.color };
  if (p.kind === 'vent') return { name: info.name, detail: `Vurarak mühürle · ${(p.maxHp ?? 0) - (p.hp ?? 0)}/${p.maxHp ?? 0}`, color: info.color };
  if (p.kind === 'sarcophagus') return { name: info.name, detail: roomCleared ? 'R ile kapağı kaldır' : 'Önce odayı temizle', color: info.color };
  return null;
}

/**
 * Kat keşfi bildirimleri (`game:floor_note`): kısa çipler, Kayıp Sayfa kartı,
 * kat hedefi çipi, parça ipucu ve ilk kez görülen şeyler için tek satırlık
 * yönlendirme (bu cihazda bir kez; modal yok).
 */
export function FloorNotes({ notes, gameState, player, isTouchDevice = false, slot }: FloorNotesProps) {
  const [chips, setChips] = useState<Chip[]>([]);
  const [lore, setLore] = useState<{ id: number; pageId: string; who: string } | null>(null);
  const [coach, setCoach] = useState<{ id: string; text: string } | null>(null);
  const seenRef = useRef(0);
  const nearHinted = useRef<number>(-1);
  const coachTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loreTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [objFresh, setObjFresh] = useState(false);
  const freshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showCoach = (id: string, text: string): void => {
    if (hintSeen(id)) return;
    markHint(id);
    setCoach({ id, text });
    if (coachTimer.current) clearTimeout(coachTimer.current);
    coachTimer.current = setTimeout(() => setCoach(null), COACH_MS);
  };

  useEffect(() => {
    const fresh = notes.filter((n) => n._id > seenRef.current);
    if (fresh.length === 0) return;
    seenRef.current = fresh[fresh.length - 1]._id;
    for (const n of fresh) {
      if (n.kind === 'lore' && n.pageId && LORE_PAGE_BY_ID[n.pageId]) {
        const who = n.playerId ? (n.playerId === player.id ? 'Sen buldun' : `${gameState.players[n.playerId]?.name ?? 'Biri'} buldu`) : '';
        setLore({ id: n._id, pageId: n.pageId, who });
        if (loreTimer.current) clearTimeout(loreTimer.current);
        loreTimer.current = setTimeout(() => setLore(null), LORE_MS);
        showCoach('lore_first', 'Kayıp Sayfalar Kodeks\'e yazılır; ana sayfadan, lobiden ya da oyun sonundan okuyabilirsin.');
        continue;
      }
      // The objective already sits in the HUD (tracker column or its float): flash it there
      // instead of a second banner over the playfield.
      if (n.kind === 'objective') {
        setObjFresh(true);
        if (freshTimer.current) clearTimeout(freshTimer.current);
        freshTimer.current = setTimeout(() => setObjFresh(false), OBJ_FRESH_MS);
        continue;
      }
      if (n.kind === 'setpiece_enter') showCoach('setpiece_first', 'Perde odası her perdede başka: Yüzey\'de lahitler, Derinlikler\'de kristaller, Ateşin Kalbi\'nde kor bacaları.');
      const chip = noteChip(n, gameState.players, player.id);
      if (!chip) continue;
      setChips((prev) => [...prev.slice(-1), chip]);
      setTimeout(() => setChips((prev) => prev.filter((c) => c.id !== chip.id)), NOTE_MS);
    }
  }, [notes]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => {
    if (freshTimer.current) clearTimeout(freshTimer.current);
    if (coachTimer.current) clearTimeout(coachTimer.current);
    if (loreTimer.current) clearTimeout(loreTimer.current);
  }, []);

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
      setChips((prev) => [...prev.slice(-2), chip]);
      setTimeout(() => setChips((prev) => prev.filter((c) => c.id !== chip.id)), NOTE_MS);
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
      if (p.status === 'done' || p.kind === 'lore' || p.kind === 'wisp') continue;
      const d = (p.x - px) ** 2 + (p.y - py) ** 2;
      if (d <= bestD) { bestD = d; best = p; }
    }
    if (!best) return null;
    const room = floor.setPiece ? gameState.dungeon.rooms.find((r) => r.id === floor.setPiece!.roomId) : undefined;
    return propPrompt(best, !!room?.cleared);
  }, [floor, px, py, player.alive, gameState.dungeon.rooms]);

  const obj = floor?.objective;
  const secsLeft = obj?.deadlineTick !== undefined ? Math.max(0, Math.ceil((obj.deadlineTick - gameState.tick) / TICK_RATE)) : null;
  const page = lore ? LORE_PAGE_BY_ID[lore.pageId] : null;

  const objectiveChip = obj && (
    <Panel
      hud
      className="gu fl-objective"
      data-status={obj.status}
      data-fresh={objFresh ? '' : undefined}
      style={{ ['--c' as string]: obj.status === 'done' ? 'var(--gu-good)' : obj.status === 'failed' ? 'var(--gu-mute)' : 'var(--gu-torch)' } as CSSProperties}
      data-floor-objective
    >
      <Icon name={obj.status === 'done' ? 'check' : obj.status === 'failed' ? 'x' : 'target'} size={16} />
      <span className="fl-objective-text">
        <span className="fl-objective-name">{FLOOR_OBJECTIVES[obj.kind].name}</span>
        <small>
          {obj.status === 'done' ? 'Tamamlandı' : obj.status === 'failed' ? 'Kaçtı' : obj.kind === 'swift' && secsLeft !== null
            ? `${Math.floor(secsLeft / 60)}:${String(secsLeft % 60).padStart(2, '0')} kaldı`
            : FLOOR_OBJECTIVES[obj.kind].text(obj.seconds ?? 0)}
        </small>
      </span>
    </Panel>
  );

  return (
    <>
      {objectiveChip && (slot ? createPortal(objectiveChip, slot) : <div className="fl-objective-float">{objectiveChip}</div>)}

      <div className="fl-notes" aria-live="polite">
        <AnimatePresence>
          {chips.map((c) => (
            <motion.div key={c.id} initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.22, ease: EASE }}>
              <Panel hud className="gu gu-event-chip fl-chip" style={{ ['--c' as string]: c.color } as CSSProperties}>
                <Icon name={c.icon} size={16} color={c.color} />
                <span style={{ color: c.color }}>{c.title}</span>
                {c.text && <small>{c.text}</small>}
              </Panel>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      <AnimatePresence>
        {page && lore && (
          <motion.aside
            key={lore.id}
            className="fl-lore"
            initial={{ opacity: 0, x: -24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -16 }}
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
        <div className="fl-coach" role="note">
          <span className="fl-hint-mark" aria-hidden>?</span>
          {coach.text}
        </div>
      )}

      {prompt && (
        <Panel hud className="gu gu-event-prompt fl-prompt" style={{ ['--c' as string]: prompt.color } as CSSProperties} data-floor-prompt>
          {!isTouchDevice && <KeyHint>R</KeyHint>}
          <span style={{ color: prompt.color }}>{prompt.name}</span>
          <small>{prompt.detail}</small>
        </Panel>
      )}
    </>
  );
}
