'use client';

import { useEffect, useRef, useState } from 'react';
import { bossPhaseName, bossLore, isDesperationPhase, isBossMonster, isMiniBoss } from '../../../../shared/types';
import type { GameState, MonsterType } from '../../../../shared/types';

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI'];
const SHOW_MS = 2600;

type Card = { key: string; numeral: string; name: string; boss: string; last: boolean };

/**
 * Boss faz başlık kartı: boss yeni bir faza geçtiğinde ("II · Ağ Tarlası")
 * üst bantta, boss çubuğunun hemen altında kısa bir an görünür (orta sütunun
 * akışında: kamera kahramanı onun da altında tutar, kart kahramanların üstüne
 * binmez); son faz "Çaresizlik" olarak
 * işaretlenir. Faz adları shared/bosses.ts → BOSS_PHASE_NAMES. Sunucu faz
 * geçişini `MonsterState.phaseShift` ile de bildirir (kamera vuruşu için).
 */
export function BossPhaseCard({ gameState }: { gameState: GameState }) {
  const seen = useRef<Map<string, number>>(new Map());
  const [card, setCard] = useState<Card | null>(null);

  // Find the engaged boss and its phase (cheap: a handful of monsters).
  let bossId = '';
  let bossType: MonsterType | null = null;
  let phase = 0;
  for (const id in gameState.monsters) {
    const m = gameState.monsters[id];
    if (!m.alive || !m.targetPlayerId) continue;
    const t = m.type as MonsterType;
    if (!isBossMonster(t) && !isMiniBoss(t)) continue;
    bossId = id;
    bossType = t;
    phase = m.bossPhase;
    break;
  }

  useEffect(() => {
    if (!bossType || !bossId) return;
    const prev = seen.current.get(bossId);
    seen.current.set(bossId, phase);
    // First sight sets the baseline; the intro card belongs to BossIntro.
    if (prev === undefined || phase <= prev) return;
    const name = bossPhaseName(bossType, phase);
    if (!name) return;
    setCard({
      key: `${bossId}:${phase}`,
      numeral: ROMAN[phase] ?? String(phase + 1),
      name,
      boss: bossLore(bossType)?.name ?? '',
      last: isDesperationPhase(bossType, phase),
    });
    const t = window.setTimeout(() => setCard(null), SHOW_MS);
    return () => window.clearTimeout(t);
  }, [bossId, bossType, phase]);

  if (!card) return null;
  return (
    <div className="gh-phase" key={card.key} role="status" aria-live="assertive" data-last={card.last ? '' : undefined}>
      <span className="gh-phase-boss">{card.boss}</span>
      <span className="gh-phase-title">
        <b className="gu-num">{card.numeral}</b>
        <i aria-hidden>·</i>
        {card.name}
      </span>
      {card.last && <span className="gh-phase-tag">Çaresizlik</span>}
    </div>
  );
}
