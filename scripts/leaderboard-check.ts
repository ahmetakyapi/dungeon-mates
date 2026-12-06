/**
 * Liderlik tablosu denetimi — sunucusuz: `npm run check:leaderboard`
 *
 * Kimlik biçimleri, sıralama bayrağı (geliştirme yardımcıları), özetten satıra
 * dönüşüm (botlar ve profilsizler dışarıda), skor, yazımın idempotent olması
 * (sahte sql işleviyle) ve gerçek GameRoom'un özetine profil kimliğinin ve
 * arşivin girmesi.
 */
import type { Server, Socket } from 'socket.io';
import { nanoid } from 'nanoid';
import { GameRoom } from '../server/GameRoom';
import { archiveRun, getArchivedRun, runsAreRanked } from '../server/RunArchive';
import {
  isProfileId, isRunId, rankable, summaryToRows, playerScore, SCORE_WEIGHTS,
  type RunSummary, type PlayerRunStats, type PlayerClass,
} from '../shared/types';
import { ingestSummary, readScoreRank, weekStartUtc, type SqlFn } from '../src/lib/leaderboard-store';

let failures = 0;
const check = (name: string, cond: boolean, detail = ''): void => {
  if (cond) { console.log(`  ok   ${name}`); return; }
  failures++;
  console.log(`  FAIL ${name}${detail ? ' — ' + detail : ''}`);
};
const section = (title: string): void => console.log(`\n${title}`);

// --- Kimlikler ---
section('Kimlik biçimleri');
const pid = nanoid();
check('nanoid profile id is valid', isProfileId(pid));
check('short / odd profile ids are rejected', !isProfileId('abc') && !isProfileId(`${pid}!`.slice(1)) && !isProfileId(null) && !isProfileId(42));
check('profile id with SQL-ish text is rejected', !isProfileId("x'; drop table runs;--xxxxx"));
const sampleRunId = `run_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
check('server run id format is valid', isRunId(sampleRunId), sampleRunId);
check('bad run ids are rejected', !isRunId('run_') && !isRunId('../etc/passwd') && !isRunId('run_ABC_def') && !isRunId(`run_${'a'.repeat(60)}_x1`) && !isRunId(undefined));

// --- Sıralama bayrağı ---
section('Sıralama bayrağı');
check('production always ranked', runsAreRanked({ NODE_ENV: 'production', DM_GOD: '1' }));
check('dev with no aids ranked', runsAreRanked({ NODE_ENV: 'development' }));
check('dev with DM_GOD unranked', !runsAreRanked({ NODE_ENV: 'development', DM_GOD: '1' }));
check('dev with DM_START_FLOOR unranked', !runsAreRanked({ NODE_ENV: 'development', DM_START_FLOOR: '4' }));
check('dev aid set to 0 ignored', runsAreRanked({ NODE_ENV: 'development', DM_WEAPON_DROPS: '0' }));
check('DM_RANK_DEV overrides in dev', runsAreRanked({ NODE_ENV: 'development', DM_SPAWN: 'minotaur', DM_RANK_DEV: '1' }));

// --- Dönüşüm ---
section('Özetten satırlar');
const stats = (o: Partial<PlayerRunStats>): PlayerRunStats => ({
  playerId: 'p', name: 'Ada', playerClass: 'warrior', level: 5, damageDealt: 12345.6, damageTaken: 800, kills: 40,
  eliteKills: 3, healingDone: 250, revives: 1, goldCollected: 300, combosTriggered: 2, deaths: 1, blessings: [],
  secondaryUses: 4, ...o,
});
const pidB = nanoid();
const makeSummary = (o: Partial<RunSummary> = {}): RunSummary => ({
  outcome: 'defeat', difficulty: 'hard', mode: 'story', floor: 4, runId: sampleRunId, awards: [], ranked: true,
  players: [
    stats({ playerId: 'a', profileId: pid }),
    stats({ playerId: 'b', name: 'Bora', playerClass: 'mage', profileId: pidB, kills: 10, eliteKills: 0 }),
    stats({ playerId: 'bot_1', name: 'Bot', isBot: true, profileId: nanoid() }),
    stats({ playerId: 'c', name: 'Eski', profileId: undefined }),
    stats({ playerId: 'd', name: 'Tekrar', profileId: pid }),
  ],
  party: {
    partySize: 5, durationSec: 612, floorsCleared: 3, flawlessFloors: 1, killsByFamily: { undead: 0, beast: 0, ooze: 0, guardian: 0, ember: 0 },
    championKills: 0, bossKills: [], chestsOpened: 0, arenasCleared: 0, downs: 2, mutators: [],
  },
  ...o,
});
const base = makeSummary();
const { run, players } = summaryToRows(base);
check('run row carries mode, difficulty, floors, duration, party', run.mode === 'story' && run.difficulty === 'hard' && run.floors === 3 && run.duration_s === 612 && run.party_size === 5);
check('bots, profile-less and duplicate profiles get no row', players.length === 2 && players.every((p) => p.profile_id === pid || p.profile_id === pidB), String(players.length));
check('numbers rounded to integers', players[0].damage === 12346);
const expected = Math.round((3 * SCORE_WEIGHTS.floor + 40 * SCORE_WEIGHTS.kill + 3 * SCORE_WEIGHTS.eliteKill + 123 * SCORE_WEIGHTS.damage100
  + 2 * SCORE_WEIGHTS.heal100 + SCORE_WEIGHTS.revive + SCORE_WEIGHTS.death) * 1.35);
check('score follows the weights and difficulty', players[0].score === expected, `${players[0].score} vs ${expected}`);
check('victory adds to the score', playerScore(base.players[0], 3, true, 'hard') > playerScore(base.players[0], 3, false, 'hard'));
check('score never negative', playerScore(stats({ kills: 0, eliteKills: 0, damageDealt: 0, healingDone: 0, revives: 0, deaths: 50 }), 0, false, 'easy') === 0);
check('weird counters clamp to 0', summaryToRows(makeSummary({ players: [stats({ profileId: pid, kills: -5, damageDealt: Number.NaN })] })).players[0].kills === 0);

section('Sıralamaya giriş');
check('ranked run with a floor is rankable', rankable(base).ok);
const v1 = rankable(makeSummary({ ranked: false }));
check('unranked run rejected', !v1.ok && v1.reason === 'unranked');
const v2 = rankable(makeSummary({ ranked: undefined }));
check('missing ranked flag (old server) rejected', !v2.ok && v2.reason === 'unranked');
const v3 = rankable(makeSummary({ party: { ...base.party, floorsCleared: 0 } }));
check('run without a cleared floor rejected', !v3.ok && v3.reason === 'no_floor');
const v4 = rankable(makeSummary({ players: [stats({ isBot: true, profileId: pid })] }));
check('bot-only run rejected', !v4.ok && v4.reason === 'no_players');
const v5 = rankable(makeSummary({ runId: 'nope' }));
check('bad run id rejected', !v5.ok && v5.reason === 'invalid');

async function main(): Promise<void> {
// --- Yazım (sahte sql) ---
section('Idempotent yazım');
function fakeSql(): { sql: SqlFn; runs: Set<string>; rows: Map<string, Record<string, unknown>>; calls: string[] } {
  const runs = new Set<string>();
  const rows = new Map<string, Record<string, unknown>>();
  const calls: string[] = [];
  const sql: SqlFn = async (strings, ...values) => {
    const text = strings.join('?');
    calls.push(text);
    if (text.includes('INSERT INTO runs')) {
      const id = String(values[0]);
      if (runs.has(id)) return [];
      runs.add(id);
      return [{ run_id: id }];
    }
    if (text.includes('INSERT INTO run_players')) {
      const key = `${values[0]}|${values[1]}`;
      if (rows.has(key)) return [];
      rows.set(key, { run_id: values[0], profile_id: values[1], score: values[13] });
      return [{ profile_id: values[1] }];
    }
    if (text.includes('WITH best')) return [{ rank: 1, total: 2 }];
    return [];
  };
  return { sql, runs, rows, calls };
}
{
  const db = fakeSql();
  const first = await ingestSummary(db.sql, base);
  check('first ingest stores run + 2 player rows', first.status === 'stored' && db.runs.size === 1 && db.rows.size === 2, JSON.stringify(first));
  const second = await ingestSummary(db.sql, base);
  check('second ingest is a duplicate and adds nothing', second.status === 'duplicate' && db.rows.size === 2, JSON.stringify(second));
  check('every insert uses ON CONFLICT DO NOTHING', db.calls.filter((c) => c.includes('INSERT')).every((c) => c.includes('ON CONFLICT')));
  // A half-written run (run row present, players missing) completes itself.
  db.rows.clear();
  const heal = await ingestSummary(db.sql, base);
  check('half-written run completes on retry', heal.status === 'stored' && db.rows.size === 2);
  const rejected = await ingestSummary(db.sql, makeSummary({ ranked: false, runId: `run_${Date.now().toString(36)}_zz99` }));
  check('unranked summary never touches the database', rejected.status === 'rejected' && db.runs.size === 1);
  const rank = await readScoreRank(db.sql, pid, 'story', 'hard');
  check('rank is read for a profile', rank?.rank === 1 && rank.total === 2);
  const values: unknown[][] = [];
  const spy: SqlFn = async (_s, ...v) => { values.push(v); return []; };
  await ingestSummary(spy, base);
  check('values are passed as parameters, not spliced into SQL', values.some((v) => v.includes(pid)));
}

section('Hafta başlangıcı');
const wk = weekStartUtc(new Date(Date.UTC(2026, 11, 6, 15))); // Pazar
check('week starts on Monday 00:00 UTC', wk.toISOString() === '2026-11-30T00:00:00.000Z', wk.toISOString());
check('Monday maps to itself', weekStartUtc(new Date(Date.UTC(2026, 10, 30, 1))).toISOString() === '2026-11-30T00:00:00.000Z');

// --- Gerçek oda ---
section('GameRoom özeti ve arşiv');
{
  const broadcasts: Array<{ event: string; data: unknown }> = [];
  const io: Server = Object.assign(Object.create(null), {
    to: () => ({ emit: (event: string, data: unknown) => { broadcasts.push({ event, data }); } }),
  });
  const socket = (id: string): Socket => Object.assign(Object.create(null), { id, emit: () => {}, join: () => {} });
  const room = new GameRoom(io, 'LBRD', () => {});
  const ids: Array<[string, PlayerClass, unknown]> = [['s1', 'warrior', pid], ['s2', 'mage', 'bad id']];
  for (const [id] of ids) room.addPlayer(socket(id), `P-${id}`);
  room.startClassSelect('s1');
  for (const [id, cls, prof] of ids) { room.handleClassSelect(id, cls, undefined, undefined, prof); room.handleReady(id); }
  room['emitRunSummary']('defeat');
  const summary = broadcasts.filter((b) => b.event === 'game:run_summary').map((b) => b.data as RunSummary).pop();
  check('summary emitted', !!summary);
  if (summary) {
    const a = summary.players.find((p) => p.playerId === 's1');
    const b = summary.players.find((p) => p.playerId === 's2');
    check('valid profile id reaches the summary', a?.profileId === pid);
    check('invalid profile id is dropped server-side', b?.profileId === undefined);
    check('ranked flag is set by the server', typeof summary.ranked === 'boolean');
    check('summary is archived under its run id', getArchivedRun(summary.runId) === summary);
  }
  room.destroy();
  check('unknown run id not in archive', getArchivedRun('run_zzzzzzzz_zzzz') === undefined);
  archiveRun({ ...base, runId: 'not-a-run' });
  check('malformed run id never archived', getArchivedRun('not-a-run') === undefined);
}

console.log(failures === 0 ? '\nAll leaderboard checks passed.\n' : `\n${failures} leaderboard check(s) failed.\n`);
process.exit(failures === 0 ? 0 : 1);
}

void main();
