'use client';

// [duel] Lobide takım seçimi: herkes bir takıma geçer, seçmeyenler ve botlar boş yerlere dağılır
// (server/DuelDirector.ts → onRunStart). Seçim `duel:set_team` ile sunucuya gider.

import type { DuelTeam, GameModeId, PlayerState } from '../../../../shared/types';
import { DUEL_TEAM_INFO, duelTeamSize } from '../../../../shared/types';
import { Panel } from '../ui';

const TEAMS: readonly DuelTeam[] = [0, 1];

export function DuelTeamPicker({ mode, players, playerId, teams, onPick }: {
  mode: GameModeId; players: readonly PlayerState[]; playerId: string;
  teams: Record<string, DuelTeam>; onPick: (team: DuelTeam) => void;
}) {
  const size = duelTeamSize(mode);
  if (size === 0) return null;
  const humans = players.filter((p) => !p.isBot);
  return (
    <Panel className="gu-duel-pick" data-testid="duel-teams">
      <h3 className="gu-tr-h">Takımını Seç</h3>
      <div className="gu-duel-cols">
        {TEAMS.map((t) => {
          const members = humans.filter((p) => teams[p.id] === t);
          const mine = teams[playerId] === t;
          return (
            <button key={t} type="button" className="gu-duel-col" data-on={mine ? '' : undefined}
              style={{ ['--c' as string]: DUEL_TEAM_INFO[t].color }} onClick={() => onPick(t)} aria-pressed={mine}>
              <span className="gu-duel-name">{DUEL_TEAM_INFO[t].name}</span>
              <span className="gu-tr-note">{members.length > 0 ? members.map((p) => p.name).join(', ') : 'Henüz kimse yok'}</span>
              <span className="gu-tr-note">{members.length}/{size}</span>
            </button>
          );
        })}
      </div>
      <p className="gu-tr-note">Seçmeyenler ve botlar boş yerlere dağılır</p>
    </Panel>
  );
}
