/**
 * [lock-on] Hedefe kilitlenme (10 Ara 2026, sahibi: "bossa kitlenme mekaniği de ekleyelim").
 *
 * Yalnız istemcide: kilitliyken nişan açısı (`PlayerInput.aimAngle`) her karede hedefe çevrilir; sunucu
 * işaretçiye yakın düşmana zaten kendisi kilitlendiği için (`Player.resolveBasicAim`, `AIM_SNAP_TOLERANCE`)
 * temel saldırı ve yetenekler hedefe gider. Hasar ve isabet yine yalnız sunucuda. Kamera hedefi de çerçeveler,
 * hedefte kilit halkası çizilir (`renderer/LockFx.ts`).
 *
 * Seçim: görüşte boss varsa boss; yoksa en yakın şampiyon/elit; yoksa en yakın canavar (`LOCK_PICK_RANGE`).
 * Tuşa yeniden basınca sıradaki adaya geçer, aday kalmayınca kilit kalkar. Hedef ölünce, `LOCK_BREAK_RANGE`
 * dışına çıkınca ya da kahraman yere düşünce kilit kalkar.
 */
import { isBossMonster, type GameState, type MonsterState } from '../../shared/types';

/** Kilitlenecek adayın kahramana en çok uzaklığı (karo). */
export const LOCK_PICK_RANGE = 13;
/** Kilitli hedef bundan uzaklaşınca kilit kalkar (karo). */
export const LOCK_BREAK_RANGE = 18;

type LockState = { targetId: string | null; changedAt: number };
export const lockOn: LockState = { targetId: null, changedAt: 0 };

// HUD çipi (`useSyncExternalStore`) için: kilit değişince haber ver.
const listeners = new Set<() => void>();
let version = 0;
function bump(): void { version++; listeners.forEach((l) => l()); }
export function subscribeLock(l: () => void): () => void { listeners.add(l); return () => { listeners.delete(l); }; }
export function lockVersion(): number { return version; }

function rank(m: MonsterState): number {
  if (isBossMonster(m.type)) return 0;
  if (m.championName) return 1;
  if (m.isElite) return 2;
  return 3;
}

/** Tuş basışı: kilitlen, sıradaki adaya geç ya da kilidi bırak. Dönen: yeni hedefin kimliği (yoksa null). */
export function cycleLock(state: GameState | null, localId: string, now: number): string | null {
  const me = state?.players[localId];
  if (!state || !me || !me.alive) return releaseLock(now);
  const px = me.position.x;
  const py = me.position.y;
  let best: MonsterState | null = null;
  let bestKey = Infinity;
  // Sıra: önce rütbe (boss, şampiyon, elit, sıradan), sonra uzaklık. Kilitliyken bir sonraki aday.
  const current = lockOn.targetId ? state.monsters[lockOn.targetId] : undefined;
  const curKey = current && current.alive ? keyOf(current, px, py) : -1;
  for (const id in state.monsters) {
    const m = state.monsters[id];
    if (!m.alive || m.phased || m.hidden) continue;
    const dx = m.position.x - px;
    const dy = m.position.y - py;
    if (dx * dx + dy * dy > LOCK_PICK_RANGE * LOCK_PICK_RANGE) continue;
    const k = keyOf(m, px, py);
    if (k <= curKey) continue;
    if (k < bestKey) { bestKey = k; best = m; }
  }
  lockOn.targetId = best ? best.id : null;
  lockOn.changedAt = now;
  bump();
  return lockOn.targetId;
}

function keyOf(m: MonsterState, px: number, py: number): number {
  const dx = m.position.x - px;
  const dy = m.position.y - py;
  return rank(m) * 1000 + Math.sqrt(dx * dx + dy * dy);
}

export function releaseLock(now: number): null {
  if (lockOn.targetId) { lockOn.changedAt = now; lockOn.targetId = null; bump(); }
  return null;
}

/** Kilitli ve geçerli hedef; geçersizse kilidi bırakır. */
export function lockedTarget(state: GameState | null, localId: string, now: number): MonsterState | null {
  const id = lockOn.targetId;
  if (!id || !state) return null;
  const m = state.monsters[id];
  const me = state.players[localId];
  if (!m || !m.alive || !me || !me.alive) { releaseLock(now); return null; }
  const dx = m.position.x - me.position.x;
  const dy = m.position.y - me.position.y;
  if (dx * dx + dy * dy > LOCK_BREAK_RANGE * LOCK_BREAK_RANGE) { releaseLock(now); return null; }
  return m;
}

/** Kilitliyken nişan: `lockAim` doldurulur (açı radyan, uzaklık karo), değilse false. Bellek ayırmaz. */
export const lockAim = { angle: 0, dist: 0 };
export function resolveLockAim(state: GameState | null, localId: string, now: number): boolean {
  const m = lockedTarget(state, localId, now);
  if (!m || !state) return false;
  // Kaybolan ya da saklanan hedefte kilit durur ama nişanı çekmez (boss ışınlanırken kilit düşmesin).
  if (m.phased || m.hidden) return false;
  const me = state.players[localId];
  const dx = m.position.x - me.position.x;
  const dy = m.position.y - me.position.y;
  lockAim.angle = Math.atan2(dy, dx);
  lockAim.dist = Math.sqrt(dx * dx + dy * dy);
  return true;
}
