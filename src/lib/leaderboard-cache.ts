// ==========================================
// Dungeon Mates — Liderlik okumalarının önbelleği (yalnız sunucu)
//
// Sayfalar arama parametresiyle süzüldüğü için dinamik; veritabanına her
// ziyarette gitmemek için okumalar ~60 sn önbellekte durur. Yeni bir sefer
// yazılınca /api/runs etiketi boşaltır.
// ==========================================

import { unstable_cache } from 'next/cache';
import type { BoardId } from '../../shared/leaderboard';
import { getSql } from './db';
import { readBoard, readProfile, type BoardEntry, type BoardFilter, type ProfileData } from './leaderboard-store';
import { accountNameForProfile } from './account-store';

export const LEADERBOARD_TAG = 'leaderboard';
const REVALIDATE_S = 60;

export type Loaded<T> = { ok: true; data: T } | { ok: false; reason: 'no_database' | 'error' };

const cachedBoard = unstable_cache(
  async (board: BoardId, filter: BoardFilter): Promise<BoardEntry[] | null> => {
    const sql = await getSql();
    if (!sql) return null;
    return readBoard(sql, board, filter);
  },
  ['dm-board-v1'],
  { revalidate: REVALIDATE_S, tags: [LEADERBOARD_TAG] },
);

/** Profil sayfası: seferlerden toplananlar ve (varsa) profile bağlı hesabın adı. */
export type ProfilePage = { profile: ProfileData | null; accountName: string | null };

const cachedProfile = unstable_cache(
  async (profileId: string): Promise<ProfilePage | 'no_database'> => {
    const sql = await getSql();
    if (!sql) return 'no_database';
    const [profile, accountName] = await Promise.all([readProfile(sql, profileId), accountNameForProfile(sql, profileId)]);
    return { profile, accountName };
  },
  ['dm-profile-v2'],
  { revalidate: REVALIDATE_S, tags: [LEADERBOARD_TAG] },
);

export async function loadBoard(board: BoardId, filter: BoardFilter): Promise<Loaded<BoardEntry[]>> {
  try {
    const rows = await cachedBoard(board, filter);
    return rows ? { ok: true, data: rows } : { ok: false, reason: 'no_database' };
  } catch {
    return { ok: false, reason: 'error' };
  }
}

export async function loadProfile(profileId: string): Promise<Loaded<ProfilePage>> {
  try {
    const data = await cachedProfile(profileId);
    return data === 'no_database' ? { ok: false, reason: 'no_database' } : { ok: true, data };
  } catch {
    return { ok: false, reason: 'error' };
  }
}
