// ==========================================
// Dungeon Mates — Son durum kanalı (socket → oyun döngüsü, React'siz)
//
// `game:frame` gelince durum React state'ine de yazılır (HUD için), ama oyun
// döngüsü onu `useEffect` sonrasında, bir ya da iki kare gecikmeyle ve
// React'in render zamanlamasına bağlı titremeyle görüyordu. Renderer'ın ara
// değerlemesi (`renderer/Interp.ts`) gerçek varış zamanını ister: socket
// dinleyicisi burada durumu ve `performance.now()` damgasını bırakır, döngü
// her karede doğrudan okur.
// ==========================================

import type { GameState } from '../../shared/types';

export type StateFeed = { state: GameState | null; arrivedAt: number };

export const stateFeed: StateFeed = { state: null, arrivedAt: 0 };

export function publishState(state: GameState): void {
  stateFeed.state = state;
  stateFeed.arrivedAt = performance.now();
}

export function clearStateFeed(): void {
  stateFeed.state = null;
  stateFeed.arrivedAt = 0;
}
