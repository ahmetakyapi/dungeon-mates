/**
 * [guard] Socket olaylarının kapısı: istemciden gelen her yük güvenilmez.
 *
 * - `guard`: bir olay işleyicisindeki hata yalnız günlüğe yazılır; süreci ya da odayı düşürmez.
 * - `asRecord`: yük düz nesne değilse (null, sayı, dizi, metin) boş nesne — yapı bozma (destructuring) patlamaz.
 * - `sanitizeInput`: `player:input` yükünden yalnız bilinen alanlar, doğru türde. Sayı olmayan `dx`/`dy`
 *   (ör. "abc", {}) tick'te NaN konum üretip odanın her tick'ini düşürüyor, oda kurtarmaya gidip bütün takımı
 *   atıyordu (10 Ara 2026 denetimi).
 * - `TokenBucket`: soket başına jeton kovası (sohbet seli).
 */
import { AIM_DIST_MAX, type PlayerInput } from '../shared/types';

/** Bir olay işleyicisini sarar: fırlatılan hata günlüğe gider, çağırana taşmaz. */
export function guard<F extends (...args: never[]) => void>(event: string, fn: F): F {
  const wrapped = (...args: Parameters<F>): void => {
    try {
      fn(...args);
    } catch (err) {
      console.error(`[Socket] '${event}' işleyicisinde hata (yok sayıldı)`, err);
    }
  };
  return wrapped as F;
}

/** Düz nesne ise kendisi, değilse boş nesne. */
export function asRecord(data: unknown): Record<string, unknown> {
  return data !== null && typeof data === 'object' && !Array.isArray(data) ? (data as Record<string, unknown>) : {};
}

const axis = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? Math.max(-1, Math.min(1, v)) : 0);
const flag = (v: unknown): boolean => v === true;

/**
 * `player:input` yükü → temiz `PlayerInput`; nesne değilse null. Gerçek istemci (InputManager) eksenleri
 * zaten [-1, 1] aralığında yollar; burada da o aralığa kırpılır.
 */
export function sanitizeInput(raw: unknown): PlayerInput | null {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const input: PlayerInput = {
    dx: axis(r.dx),
    dy: axis(r.dy),
    attack: flag(r.attack),
    ability: flag(r.ability),
    interact: flag(r.interact),
    interactHeld: flag(r.interactHeld),
    sprint: flag(r.sprint),
    dodge: flag(r.dodge),
    toggleMap: flag(r.toggleMap),
    ultimate: flag(r.ultimate),
    skill2: flag(r.skill2),
  };
  if (typeof r.seq === 'number' && Number.isInteger(r.seq)) input.seq = r.seq;
  if (typeof r.aimAngle === 'number' && Number.isFinite(r.aimAngle)) input.aimAngle = r.aimAngle;
  if (typeof r.aimDist === 'number' && Number.isFinite(r.aimDist)) input.aimDist = Math.max(0, Math.min(AIM_DIST_MAX, r.aimDist));
  return input;
}

/** Anahtar başına jeton kovası: `capacity` hak, saniyede `perSecond` dolum. */
export class TokenBucket {
  private readonly buckets = new Map<string, { tokens: number; at: number }>();
  constructor(private readonly capacity: number, private readonly perSecond: number) {}

  take(key: string, now = Date.now()): boolean {
    let b = this.buckets.get(key);
    if (!b) {
      b = { tokens: this.capacity, at: now };
      this.buckets.set(key, b);
    }
    b.tokens = Math.min(this.capacity, b.tokens + ((now - b.at) / 1000) * this.perSecond);
    b.at = now;
    if (b.tokens < 1) return false;
    b.tokens -= 1;
    return true;
  }

  forget(key: string): void {
    this.buckets.delete(key);
  }
}
