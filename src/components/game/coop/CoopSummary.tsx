'use client';

import { SYNERGY_INFO } from '../../../../shared/types';
import type { CoopRunSummary, TeamAwardId } from '../../../../shared/types';
import { Icon, Panel, type IconName } from '../ui';
import s from './coop.module.css';

const AWARD_ICON: Record<TeamAwardId, IconName> = {
  can_kurtaran: 'heart',
  kalkan_duvari: 'shield',
  hazine_avcisi: 'coin',
  uyum_ustasi: 'link',
  gozcu: 'eye',
  comert_kese: 'gem',
  sifa_kaynagi: 'plus',
  yikim_ustasi: 'bomb',
  avci: 'target',
  yoldas: 'user',
};

/**
 * Sefer sonu takım bloğu: sunucunun `RunSummary.coop`'u (ödüller sunucu
 * sayaçlarından hesaplanır; istemci yalnız gösterir).
 */
export function CoopSummary({ coop, localPlayerId }: { coop: CoopRunSummary; localPlayerId: string }) {
  if (coop.awards.length === 0) return null;
  const top = coop.topSynergy ? SYNERGY_INFO[coop.topSynergy] : undefined;
  return (
    <Panel tone="stone" className={`${s.summary} p-4 sm:p-5`}>
      <div className={s.summaryHead}>
        <h3 className={`gu-h ${s.summaryTitle}`}>Takım Ödülleri</h3>
        <span className={s.summaryFacts}>
          <span><span className={s.num}>{coop.synergies}</span> uyum</span>
          {coop.goalsTotal > 0 && <span><span className={s.num}>{coop.goalsDone}/{coop.goalsTotal}</span> takım hedefi</span>}
          {coop.coopRooms > 0 && <span><span className={s.num}>{coop.coopRooms}</span> takım odası</span>}
          {top && <span>En sık: <span style={{ color: top.color }}>{top.name}</span></span>}
        </span>
      </div>
      <div className={s.awards}>
        {coop.awards.map((a) => (
          <div key={a.id} className={s.award} style={a.playerId === localPlayerId ? { boxShadow: '0 0 0 1px var(--gu-edge-hi)' } : undefined}>
            <span className={s.awardTitle}><Icon name={AWARD_ICON[a.id]} size={15} color="var(--gu-gold)" />{a.title}</span>
            <span className={s.awardWho}>{a.playerName}{a.playerId === localPlayerId ? ' (Sen)' : ''}</span>
            <span className={s.awardDetail}>{a.detail}</span>
          </div>
        ))}
      </div>
    </Panel>
  );
}
