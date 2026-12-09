'use client';

/**
 * [lock-on] Hedef kilidi çipi (10 Ara 2026, sahibi: "bossa kitlenme mekaniği de ekleyelim").
 * Kilitliyken sağ sütunda "Kilit · <ad>"; tıklayınca (ya da kilit tuşuyla) sıradakine geçer, ✕ bırakır.
 * Dokunmatikte boss ya da Bekçi varken kilitli değilken de "Kilitlen" düğmesi olarak durur (klavye yok).
 * Kilidin kendisi `src/game/lockOn.ts`; nişanı `useGameLoop` çevirir, halkayı renderer çizer.
 */
import type { CSSProperties } from 'react';
import { useSyncExternalStore } from 'react';
import type { GameState } from '../../../../shared/types';
import { isBossMonster, MONSTER_NAMES } from '../../../../shared/types';
import { cycleLock, lockOn, lockVersion, releaseLock, subscribeLock } from '@/game/lockOn';
import { stateFeed } from '@/game/stateFeed';
import { useKeyLabel } from '@/hooks/useKeyBinding';
import { Icon, KeyHint } from '../ui';

const serverVersion = () => 0;

type Props = { gameState: GameState; localId: string; isTouchDevice: boolean };

export function LockChip({ gameState, localId, isTouchDevice }: Props) {
  useSyncExternalStore(subscribeLock, lockVersion, serverVersion);
  const key = useKeyLabel('lock');
  const target = lockOn.targetId ? gameState.monsters[lockOn.targetId] : undefined;
  const live = target && target.alive ? target : null;

  let bossNear = false;
  if (!live && isTouchDevice) {
    for (const id in gameState.monsters) {
      const m = gameState.monsters[id];
      if (m.alive && (isBossMonster(m.type) || m.championName)) { bossNear = true; break; }
    }
  }
  if (!live && !bossNear) return null;

  const cycle = () => cycleLock(stateFeed.state ?? gameState, localId, performance.now());
  const name = live ? (live.championName || MONSTER_NAMES[live.type]?.name || 'Hedef') : '';
  const color = live && isBossMonster(live.type) ? 'var(--gu-danger-hi)' : 'var(--gu-gold)';

  return (
    <div className="gh-lock-wrap" data-touch={isTouchDevice ? '' : undefined}>
      <button
        type="button"
        className="gu-chip gh-lock-chip gu-hud-tap pointer-events-auto"
        data-on={live ? '' : undefined}
        onClick={cycle}
        onMouseDown={(e) => e.preventDefault()}
        aria-label={live ? `Kilitli hedef: ${name}. Sıradaki hedefe geç` : 'Hedefe kilitlen'}
        style={{ ['--c' as string]: color } as CSSProperties}
      >
        <Icon name="target" size={14} />
        <span>{live ? `Kilit · ${name}` : 'Kilitlen'}</span>
        {!isTouchDevice && <KeyHint>{key}</KeyHint>}
      </button>
      {live && (
        <button
          type="button"
          className="gh-lock-off gu-hud-tap pointer-events-auto"
          onClick={() => releaseLock(performance.now())}
          onMouseDown={(e) => e.preventDefault()}
          aria-label="Kilidi bırak"
        >
          <Icon name="x" size={12} />
        </button>
      )}
    </div>
  );
}
