/**
 * [resume] Kat başı kaydı: imza, doğrulama ve kahramanın düz kopyası (biçim shared/checkpoint.ts).
 *
 * İmza anahtarı `DM_CHECKPOINT_SECRET`. Yoksa süreç başına rastgele bir anahtar: o zaman yeniden başlayan
 * sunucu eski imzayı doğrulayamaz, sefer yine kurulur ama liderliğe sayılmaz (istemci kaydı değiştirebilir).
 */
import { createHmac, randomBytes, timingSafeEqual } from 'crypto';
import {
  CHECKPOINT_MAX_AGE_MS, CHECKPOINT_MAX_BYTES, CHECKPOINT_VERSION, DIFFICULTIES, GAME_MODES,
  type RunCheckpoint,
} from '../shared/types';
import { Player } from './entities/Player';

const KEY = process.env.DM_CHECKPOINT_SECRET || randomBytes(32).toString('hex');

export function signCheckpoint(blob: string): string {
  return createHmac('sha256', KEY).update(blob).digest('base64url');
}

function sigMatches(blob: string, sig: string): boolean {
  const want = Buffer.from(signCheckpoint(blob));
  const got = Buffer.from(typeof sig === 'string' ? sig : '');
  return want.length === got.length && timingSafeEqual(want, got);
}

/** [guard] Nesnenin prototipine ya da kurucusuna dokunan anahtarlar: kayıttan hiç okunmaz. */
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/** Kahramanın sunucu nesnesinden kayda girmeyecek, tick içi geçici alanlar. */
const TRANSIENT = new Set(['moveEvents', 'extraProjectiles', 'attackBufferAim', 'aimDist', 'skillBuffer']);

export function heroToJson(player: Player): unknown {
  return JSON.parse(JSON.stringify(player, (k, v: unknown) => (TRANSIENT.has(k) ? undefined : v))) as unknown;
}

/** Kayıttaki kopyadan kahramanı yeniden kurar: kurucu varsayılanları, üstüne kaydın alanları. */
export function heroFromJson(id: string, name: string, data: unknown): Player | null {
  if (!data || typeof data !== 'object') return null;
  const raw = data as { state?: { class?: unknown } };
  if (!raw.state || typeof raw.state !== 'object' || typeof raw.state.class !== 'string') return null;
  const player = new Player(id, name, { x: 5, y: 5 });
  const fresh = player.state;
  const saved = (data as { state: Record<string, unknown> }).state;
  // Bilinmeyen alan eklenmez: yalnız kurucunun tanıdığı anahtarlar kayıttan okunur.
  // [guard] Kayıt imzasız da gelebilir (istemcinin elinde): `__proto__` anahtarı nesnenin prototipini,
  // bir yöntem adı ("processInput") yöntemi ezebiliyordu. Prototip anahtarları ve yöntem adları atlanır.
  const own = player as unknown as Record<string, unknown>;
  for (const k of Object.keys(data as object)) {
    if (k === 'state' || TRANSIENT.has(k) || UNSAFE_KEYS.has(k) || !(k in player) || typeof own[k] === 'function') continue;
    own[k] = (data as Record<string, unknown>)[k];
  }
  const clean: Record<string, unknown> = {};
  for (const k of Object.keys(saved)) if (!UNSAFE_KEYS.has(k)) clean[k] = saved[k];
  Object.assign(fresh, clean);
  fresh.id = id;
  fresh.name = name;
  player.away = false;
  return player;
}

export type ParsedCheckpoint = { cp: RunCheckpoint; signed: boolean };

/** Biçimi, sürümü, yaşı ve oda kodunu sınar. Geçersizse null. */
export function parseCheckpoint(blob: unknown, sig: unknown, roomCode: string, now = Date.now()): ParsedCheckpoint | null {
  if (typeof blob !== 'string' || blob.length > CHECKPOINT_MAX_BYTES) return null;
  let cp: RunCheckpoint;
  try { cp = JSON.parse(blob) as RunCheckpoint; } catch { return null; }
  if (!cp || typeof cp !== 'object' || cp.v !== CHECKPOINT_VERSION || cp.code !== roomCode) return null;
  if (typeof cp.at !== 'number' || now - cp.at > CHECKPOINT_MAX_AGE_MS || cp.at > now + 60_000) return null;
  if (!(cp.mode in GAME_MODES) || !(cp.difficulty in DIFFICULTIES)) return null;
  if (!Number.isInteger(cp.floor) || cp.floor < 1 || cp.floor > 500) return null;
  if (!Array.isArray(cp.heroes) || cp.heroes.length === 0 || cp.heroes.length > 4) return null;
  for (const h of cp.heroes) {
    if (!h || typeof h.id !== 'string' || typeof h.name !== 'string' || h.name.length > 24) return null;
  }
  if (!cp.heroes.some((h) => !h.bot)) return null;
  return { cp, signed: sigMatches(blob, typeof sig === 'string' ? sig : '') };
}
