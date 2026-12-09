'use client';

// [duel] 10 Ara 2026, sahibi: "bir de 1v1 ve 2v2 modu da ekleyelim arena düello tarzında olsun",
// "düello modu falan da çok keyifli olmalı beraber oynayarak eğlenebilmeliyiz".
// Skor tablosu (ModeHud), ortadaki raunt afişi ve yan sütunda yere seriliş akışı.
// Hepsi `GameState.duel`'den türetilir; kurallar server/DuelDirector.ts'te.

import { memo } from 'react';
import type { GameState, DuelState, DuelTeam } from '../../../../shared/types';
import { TICK_RATE, DUEL_TUNING, DUEL_TEAM_INFO } from '../../../../shared/types';
import { Panel, Icon } from '../ui';

const TEAMS: readonly DuelTeam[] = [0, 1];

function secsLeft(duel: DuelState, tick: number): number {
  return Math.max(0, Math.ceil((duel.phaseEndTick - tick) / TICK_RATE));
}

/** Üst orta: iki takımın skoru, raunt, halka durumu. */
export const DuelScore = memo(function DuelScore({ gameState, localId }: { gameState: GameState; localId: string }) {
  const duel = gameState.duel;
  if (!duel) return null;
  const mine = duel.teams[localId];
  const since = gameState.tick - duel.fightTick;
  let ring = '';
  if (duel.phase === 'fight') {
    const until = Math.ceil((DUEL_TUNING.ringDelayTicks - since) / TICK_RATE);
    ring = until > 0 ? `Halka ${until} sn sonra daralır` : 'Halka daralıyor';
  } else if (duel.phase === 'countdown') ring = `Raunt ${secsLeft(duel, gameState.tick)} sn sonra başlar`;
  return (
    <Panel hud className="gu-mode-hud gu-duel-score" data-testid="duel-hud" aria-live="polite">
      <div className="gu-duel-row">
        {TEAMS.map((t, i) => (
          <span key={t} className="contents">
            {i === 1 && <span className="gu-duel-mid">Raunt {duel.round}</span>}
            <span className="gu-duel-team" style={{ ['--c' as string]: DUEL_TEAM_INFO[t].color }} data-mine={mine === t ? '' : undefined}>
              <span className="gu-duel-name">{DUEL_TEAM_INFO[t].name}{mine === t && <span className="gu-duel-you"> · Sen</span>}</span>
              <span className="gu-duel-pips" aria-label={`${duel.scores[t]} raunt`}>
                {Array.from({ length: DUEL_TUNING.roundsToWin }, (_, k) => (
                  <span key={k} className="gu-duel-pip" data-on={k < duel.scores[t] ? '' : undefined} />
                ))}
              </span>
            </span>
          </span>
        ))}
      </div>
      {ring && <div className="gu-mode-row">{ring}</div>}
    </Panel>
  );
});

/** Ekranın ortası: geri sayım, "Dövüş!", raunt ve maç sonucu. */
export const DuelBanner = memo(function DuelBanner({ gameState, localId }: { gameState: GameState; localId: string }) {
  const duel = gameState.duel;
  if (!duel) return null;
  const tick = gameState.tick;
  const mine = duel.teams[localId];
  let title = '';
  let sub = '';
  let color = 'var(--gu-parch)';
  if (duel.phase === 'countdown') {
    title = String(Math.max(1, secsLeft(duel, tick)));
    sub = duel.round === 1 ? `Raunt 1 · ${DUEL_TUNING.roundsToWin} raunt alan kazanır` : `Raunt ${duel.round}`;
  } else if (duel.phase === 'fight' && tick - duel.fightTick < TICK_RATE) {
    title = 'Dövüş!';
    color = 'var(--gu-torch)';
  } else if (duel.phase === 'round_end' && duel.roundWinner !== null) {
    if (duel.roundWinner === -1) title = 'Berabere';
    else {
      title = `${DUEL_TEAM_INFO[duel.roundWinner].name} Rauntu Aldı`;
      color = DUEL_TEAM_INFO[duel.roundWinner].color;
    }
    sub = `${duel.scores[0]} – ${duel.scores[1]}`;
  } else if (duel.phase === 'over' && duel.winner !== null) {
    title = `${DUEL_TEAM_INFO[duel.winner].name} Kazandı`;
    color = DUEL_TEAM_INFO[duel.winner].color;
    sub = mine === undefined ? '' : mine === duel.winner ? 'Zafer senin' : 'Bu sefer olmadı';
  }
  if (!title) return null;
  return (
    <div className="gu-duel-banner" role="status" key={`${duel.phase}-${duel.round}-${title}`}>
      <span className="gu-duel-title" style={{ color }}>{title}</span>
      {sub && <span className="gu-duel-sub">{sub}</span>}
    </div>
  );
});

/** Sağ sütun: son yere serilişler. */
export const DuelSide = memo(function DuelSide({ gameState }: { gameState: GameState }) {
  const duel = gameState.duel;
  if (!duel || duel.kills.length === 0) return null;
  const name = (id: string) => gameState.players[id]?.name ?? '?';
  const color = (id: string) => {
    const t = duel.teams[id];
    return t === undefined ? 'var(--gu-parch)' : DUEL_TEAM_INFO[t].color;
  };
  return (
    <div className="gu-duel-feed" aria-label="Yere serilişler">
      {duel.kills.map((k) => (
        <Panel hud key={`${k.tick}-${k.victimId}`} className="gu-duel-kill">
          <b style={{ color: color(k.killerId) }}>{k.killerId === k.victimId || !gameState.players[k.killerId] ? 'Halka' : name(k.killerId)}</b>
          <Icon name="swords" size={14} color="var(--gu-dim)" />
          <b style={{ color: color(k.victimId) }}>{name(k.victimId)}</b>
        </Panel>
      ))}
    </div>
  );
});
