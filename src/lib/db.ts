// ==========================================
// Dungeon Mates — Neon bağlantısı (yalnız sunucu: route handler ve server component)
//
// DATABASE_URL Vercel ortamında tanımlı; yerelde .env.local. Değer hiçbir yere
// yazılmaz, günlüğe basılmaz. Tablolar ilk kullanımda kurulur (IF NOT EXISTS):
// liderlik (runs, run_players) ve üyelik (accounts, sessions, auth_attempts) [account].
// ==========================================

import { neon } from '@neondatabase/serverless';
import { SCHEMA_STATEMENTS, type SqlFn } from './leaderboard-store';
import { ACCOUNT_SCHEMA_STATEMENTS } from './account-store';

let client: SqlFn | null = null;
let schemaReady: Promise<void> | null = null;

/** Tablolar hazır bir sql işlevi; veritabanı tanımlı değilse null. */
export async function getSql(): Promise<SqlFn | null> {
  const url = process.env.DATABASE_URL;
  if (!url) return null;
  if (!client) {
    const sql = neon(url);
    const tagged: SqlFn = (strings, ...values) => sql(strings, ...values);
    client = tagged;
    schemaReady = (async () => {
      for (const statement of [...SCHEMA_STATEMENTS, ...ACCOUNT_SCHEMA_STATEMENTS]) await sql.query(statement);
    })().catch((err: unknown) => {
      // Bir sonraki istek yeniden denesin.
      client = null;
      schemaReady = null;
      throw err;
    });
  }
  const sql = client;
  if (schemaReady) await schemaReady;
  return sql;
}
