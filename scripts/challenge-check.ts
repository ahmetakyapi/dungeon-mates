/**
 * Challenge + progression checks — sunucusuz, ağsız: `npm run check:challenges`
 *
 * Covers the rules in shared/challenges.ts and shared/progression.ts with fixed
 * dates and hand-made run summaries (selection is deterministic, ISO weeks
 * turn over on Monday 00:00 UTC, progress comes only from server counters,
 * rewards are granted once, the streak forgives one missed day), then drives
 * the real GameRoom with a recording stand-in for Socket.IO to show that the
 * weekly run is seeded per week and that its mutators change what the server
 * actually does.
 */
import type { Server, Socket } from 'socket.io';
import { GameRoom } from '../server/GameRoom';
import { Monster } from '../server/entities/Monster';
import type { Player } from '../server/entities/Player';
import {
  ACHIEVEMENTS, BOSS_TYPES, CLASS_ORDER, DAILY_CHALLENGE_COUNT, DAILY_POOL, FLOOR_MODIFIERS, GAME_MODES, MAX_RANK_LEVEL,
  MODE_ORDER, MODIFIER_EFFECTS, MONSTER_FAMILIES, MONSTER_FAMILY_ORDER, MONSTER_STATS, RANKS, ROLLABLE_MODIFIER_IDS,
  STREAK_BONUS_CAP, TITLES, TITLE_ORDER, WEEKLY_CHALLENGE_COUNT, WEEKLY_DIFFICULTY, WEEKLY_MUTATOR_COUNT, WEEKLY_MUTATOR_POOL,
  WEEKLY_POOL, WEEKLY_RUN_CHALLENGE,
  activeChallenges, applyRun, canSwap, challengeGain, createInitialState, createRng, dailyChallenges, dailyKey,
  effectiveStreak, emptyChallengeState, emptyFamilyKills, factsFor, familyOf, formatCountdown, isBossMonster, isTitleId,
  isoWeekKey, levelUpShards, modifierCount, msUntilDailyReset, msUntilWeeklyReset, normalizeChallengeState, previewRun,
  rankForLevel, rankLevelForXp, rankProgress, selectTitle, streakAfterDaily, swapChallenge, titleUnlocked,
  totalXpForRankLevel, weeklyChallenges, weeklyMutators, weeklySeed, xpToNext,
  type ChallengeState, type FloorModifierId, type GameModeId, type MonsterType, type PlayerClass,
  type PlayerRunStats, type RunPartyFacts, type RunProgress, type RunSummary, type ShopItem, type TileType,
  LAST_STAND_TICKS,
} from '../shared/types';
import { META_UPGRADES, buyUpgrade, grantShards, metaBonuses, recordRun, upgradeCost, type MetaState, type MetaUpgradeId } from '../src/lib/meta-progression';

import { check, section, finish } from './lib/check';
const utc = (iso: string): Date => new Date(`${iso}Z`);

// ---------- hand-made summaries ----------

let runSeq = 0;
function player(over: Partial<PlayerRunStats> = {}): PlayerRunStats {
  return {
    playerId: 'me', name: 'Ben', playerClass: 'warrior', level: 5, damageDealt: 0, damageTaken: 0, kills: 0, eliteKills: 0,
    healingDone: 0, revives: 0, goldCollected: 0, combosTriggered: 0, deaths: 0, blessings: [], secondaryUses: 0, ...over,
  };
}
function party(over: Partial<RunPartyFacts> = {}): RunPartyFacts {
  return {
    partySize: 1, durationSec: 600, floorsCleared: 0, flawlessFloors: 0, killsByFamily: emptyFamilyKills(), championKills: 0,
    bossKills: [], chestsOpened: 0, arenasCleared: 0, downs: 0, mutators: [], ...over,
  };
}
function summary(over: Partial<RunSummary> & { me?: Partial<PlayerRunStats>; facts?: Partial<RunPartyFacts>; mates?: PlayerRunStats[] } = {}): RunSummary {
  const { me, facts, mates, ...rest } = over;
  const players = [player(me)].concat(mates ?? []);
  return {
    runId: `run-${++runSeq}`, outcome: 'defeat', difficulty: 'normal', mode: 'story', floor: 3,
    players, awards: [], party: party({ partySize: players.length, ...facts }), ...rest,
  };
}
const progressOf = (state: ChallengeState, id: string): number =>
  (id in state.daily.progress ? state.daily.progress[id] : state.weekly.progress[id]) ?? 0;

// ---------------------------------------------------------------------------
section('Pools and data');
{
  const all = DAILY_POOL.concat(WEEKLY_POOL, [WEEKLY_RUN_CHALLENGE]);
  check('ids are unique', new Set(all.map((d) => d.id)).size === all.length);
  check('daily pool outlasts a week without repeats being forced', DAILY_POOL.length >= 14, String(DAILY_POOL.length));
  check('weekly pool is at least three weeks deep', WEEKLY_POOL.length >= 9, String(WEEKLY_POOL.length));
  check('every objective has a title, a description, a target and a reward',
    all.every((d) => d.title.length > 3 && d.description.length > 8 && d.target > 0 && d.reward.shards > 0 && d.reward.xp > 0));
  check('daily and weekly scopes are not mixed up',
    DAILY_POOL.every((d) => d.scope === 'daily') && WEEKLY_POOL.every((d) => d.scope === 'weekly'));
  check('weekly objectives pay more than daily ones',
    Math.min(...WEEKLY_POOL.map((d) => d.reward.xp)) > Math.max(...DAILY_POOL.map((d) => d.reward.xp)));
  check('enough groups for three distinct picks',
    new Set(DAILY_POOL.map((d) => d.group)).size >= DAILY_CHALLENGE_COUNT + 1 && new Set(WEEKLY_POOL.map((d) => d.group)).size >= WEEKLY_CHALLENGE_COUNT + 1);
  const types = Object.keys(MONSTER_STATS) as MonsterType[];
  check('every normal monster is in exactly one family, bosses in none',
    types.every((t) => {
      const n = MONSTER_FAMILY_ORDER.filter((f) => MONSTER_FAMILIES[f].members.includes(t)).length;
      return isBossMonster(t) ? n === 0 && familyOf(t) === null : n === 1 && familyOf(t) !== null;
    }));
  check('five bosses listed', BOSS_TYPES.length === 5 && BOSS_TYPES.every(isBossMonster));
}

// ---------------------------------------------------------------------------
section('Deterministic selection');
{
  const a = dailyChallenges('2026-12-05');
  const b = dailyChallenges('2026-12-05');
  check('three dailies for a day', a.length === DAILY_CHALLENGE_COUNT);
  check('same day → same three, same parameters', JSON.stringify(a.map((c) => [c.id, c.title, c.family, c.playerClass])) === JSON.stringify(b.map((c) => [c.id, c.title, c.family, c.playerClass])));
  check('the three come from different groups', new Set(a.map((c) => c.def.group)).size === a.length);
  check('placeholders are filled in', a.concat(weeklyChallenges('2026-W49')).every((c) => !c.title.includes('{') && !c.description.includes('{')));

  // Across a season: always three, always distinct groups, and the days differ.
  const seen = new Set<string>();
  let okShape = true;
  let different = 0;
  let prev = '';
  for (let d = 0; d < 120; d++) {
    const key = dailyKey(new Date(Date.UTC(2026, 0, 1 + d)));
    const list = dailyChallenges(key);
    if (list.length !== 3 || new Set(list.map((c) => c.def.group)).size !== 3) okShape = false;
    for (const c of list) seen.add(c.id);
    const sig = list.map((c) => c.id).join(',');
    if (sig !== prev) different++;
    prev = sig;
  }
  check('120 days: always three from distinct groups', okShape);
  check('the set changes from day to day', different >= 110, `${different}/120`);
  check('every daily objective comes up within 120 days', seen.size === DAILY_POOL.length, `${seen.size}/${DAILY_POOL.length}`);

  const w = weeklyChallenges('2026-W49');
  check('three weeklies plus the weekly run', w.length === WEEKLY_CHALLENGE_COUNT + 1 && w[w.length - 1].id === WEEKLY_RUN_CHALLENGE.id);
  check('same week → same weeklies', JSON.stringify(w.map((c) => [c.id, c.title])) === JSON.stringify(weeklyChallenges('2026-W49').map((c) => [c.id, c.title])));
  check('another week → another set', w.map((c) => c.id).join() !== weeklyChallenges('2026-W50').map((c) => c.id).join()
    || w.map((c) => c.title).join() !== weeklyChallenges('2026-W50').map((c) => c.title).join());
  const weeklySeen = new Set<string>();
  for (let i = 1; i <= 40; i++) for (const c of weeklyChallenges(`2026-W${String(i).padStart(2, '0')}`)) weeklySeen.add(c.id);
  check('every weekly objective comes up within 40 weeks', weeklySeen.size === WEEKLY_POOL.length + 1, `${weeklySeen.size}`);

  // Swap: one slot changes, the other two stay, and the newcomer is not a duplicate.
  const swapped = dailyChallenges('2026-12-05', 1);
  check('swap replaces exactly the chosen slot', swapped[0].id === a[0].id && swapped[2].id === a[2].id && swapped[1].id !== a[1].id);
  check('the replacement is not already on the list', new Set(swapped.map((c) => c.id)).size === 3);
}

// ---------------------------------------------------------------------------
section('ISO weeks and resets (UTC)');
{
  check('2026-12-05 (Saturday) is 2026-W49', isoWeekKey(utc('2026-12-05T12:00:00')) === '2026-W49');
  check('Sunday 23:59:59 is still that week', isoWeekKey(utc('2026-12-06T23:59:59')) === '2026-W49');
  check('Monday 00:00:00 is the next week', isoWeekKey(utc('2026-12-07T00:00:00')) === '2026-W50');
  check('29 Dec 2025 (Monday) opens 2026-W01', isoWeekKey(utc('2025-12-29T00:00:00')) === '2026-W01');
  check('28 Dec 2025 (Sunday) closes 2025-W52', isoWeekKey(utc('2025-12-28T23:00:00')) === '2025-W52');
  check('1 Jan 2027 (Friday) belongs to 2026-W53', isoWeekKey(utc('2027-01-01T10:00:00')) === '2026-W53');
  check('4 Jan 2027 (Monday) opens 2027-W01', isoWeekKey(utc('2027-01-04T00:00:00')) === '2027-W01');
  check('31 Dec 2024 (Tuesday) is 2025-W01', isoWeekKey(utc('2024-12-31T08:00:00')) === '2025-W01');
  // A local evening in UTC+3 that is already the next UTC day must use the UTC day.
  check('the key follows UTC, not the local clock', dailyKey(new Date('2026-12-06T01:30:00+03:00')) === '2026-12-05');
  check('daily reset: one hour before midnight', msUntilDailyReset(utc('2026-12-05T23:00:00')) === 3_600_000);
  check('weekly reset: Saturday noon → 36 h', msUntilWeeklyReset(utc('2026-12-05T12:00:00')) === 36 * 3_600_000);
  check('weekly reset: Monday 00:00 → a full week', msUntilWeeklyReset(utc('2026-12-07T00:00:00')) === 7 * 86_400_000);
  check('countdown labels', formatCountdown(36 * 3_600_000) === '1 gün 12 sa' && formatCountdown(3_720_000) === '1 sa 2 dk' && formatCountdown(480_000) === '8 dk');
}

// ---------------------------------------------------------------------------
section('Progress from run summaries');
{
  // 2026-12-05: pick whatever that day holds and build facts that match each.
  const now = utc('2026-12-05T10:00:00');
  const fresh = emptyChallengeState(now);
  const { daily } = activeChallenges(fresh);
  check('state starts on today and this week', fresh.daily.key === '2026-12-05' && fresh.weekly.key === '2026-W49');

  // A summary nobody could object to: generous counters on every metric.
  const rich = (over: Partial<RunSummary> = {}, cls: PlayerClass = 'warrior'): RunSummary => summary({
    outcome: 'victory', difficulty: 'nightmare', mode: 'story', floor: 10,
    me: { playerClass: cls, kills: 500, eliteKills: 60, revives: 10, combosTriggered: 40, goldCollected: 2000, damageDealt: 90_000, secondaryUses: 200 },
    mates: [player({ playerId: 'a', name: 'A' }), player({ playerId: 'b', name: 'B' })],
    facts: {
      floorsCleared: 10, flawlessFloors: 10, chestsOpened: 20, arenasCleared: 3, championKills: 2,
      killsByFamily: { undead: 200, beast: 200, ooze: 200, guardian: 200, ember: 200 },
      bossKills: BOSS_TYPES.concat(BOSS_TYPES).map((type) => ({ type, seconds: 40 })),
      hordeWaves: 20, eventsCompleted: 12, goblinsCaught: 3, heat: 10,
    },
    ...over,
  });

  // Every objective in both pools can actually be completed by some run.
  const reachable = (scope: 'daily' | 'weekly'): string[] => {
    const missing: string[] = [];
    const pool = scope === 'daily' ? DAILY_POOL : WEEKLY_POOL.concat([WEEKLY_RUN_CHALLENGE]);
    for (const def of pool) {
      let done = false;
      for (let d = 0; d < 400 && !done; d++) {
        const key = scope === 'daily' ? dailyKey(new Date(Date.UTC(2026, 0, 1 + d))) : `2026-W${String((d % 52) + 1).padStart(2, '0')}`;
        const inst = (scope === 'daily' ? dailyChallenges(key) : weeklyChallenges(key)).find((c) => c.id === def.id);
        if (!inst) continue;
        const modes: GameModeId[] = def.when?.modes ? def.when.modes.slice() : ['story'];
        const run = rich({ mode: modes[0], floor: modes[0] === 'endless' ? 30 : 10 }, inst.playerClass ?? 'warrior');
        const facts = factsFor(run, 'me');
        if (facts && challengeGain(inst, facts) >= inst.target) done = true;
      }
      if (!done) missing.push(def.id);
    }
    return missing;
  };
  check('every daily objective is reachable from a summary', reachable('daily').length === 0, reachable('daily').join(','));
  check('every weekly objective is reachable from a summary', reachable('weekly').length === 0, reachable('weekly').join(','));

  // Kills are summed across the party: co-op credit.
  const kills = DAILY_POOL.find((d) => d.id === 'd_kills')!;
  const day = (() => { for (let d = 0; d < 400; d++) { const k = dailyKey(new Date(Date.UTC(2026, 0, 1 + d))); if (dailyChallenges(k).some((c) => c.id === kills.id)) return k; } return ''; })();
  const dayNow = utc(`${day}T09:00:00`);
  let state = emptyChallengeState(dayNow);
  const r1 = applyRun(state, summary({ me: { kills: 10 }, mates: [player({ playerId: 'a', kills: 25 })] }), 'me', dayNow);
  check('party kills count for everyone (10 + 25)', progressOf(r1.state, 'd_kills') === 35, String(progressOf(r1.state, 'd_kills')));
  check('a partial run reports its line but no reward', r1.lines.some((l) => l.challenge.id === 'd_kills' && !l.completed) && r1.shards === 0 && r1.xp === 0);
  const r2 = applyRun(r1.state, summary({ me: { kills: 30 } }), 'me', dayNow);
  check('runs add up and stop at the target', progressOf(r2.state, 'd_kills') === kills.target);
  check('completion pays the reward once (plus the streak bonus)',
    r2.state.daily.claimed.includes('d_kills') && r2.xp === kills.reward.xp && r2.shards === kills.reward.shards + r2.streakBonus && r2.streakBonus === 1);
  const r3 = applyRun(r2.state, summary({ me: { kills: 500 } }), 'me', dayNow);
  check('a finished objective earns nothing more', !r3.lines.some((l) => l.challenge.id === 'd_kills') && !r3.state.daily.claimed.slice(1).includes('d_kills'));
  check('the claimed list holds it exactly once', r3.state.daily.claimed.filter((id) => id === 'd_kills').length === 1);

  // The same summary twice: nothing the second time.
  const once = summary({ me: { kills: 20 } });
  state = emptyChallengeState(dayNow);
  const first = applyRun(state, once, 'me', dayNow);
  const again = applyRun(first.state, once, 'me', dayNow);
  check('the same run id is applied once only', first.applied && !again.applied && again.state === first.state && again.shards === 0);
  check('a summary without the player changes nothing', !applyRun(state, summary(), 'stranger', dayNow).applied);

  // Conditions: mode, difficulty, party, class, boss timer.
  const find = (id: string): { key: string; date: Date } => {
    for (let d = 0; d < 400; d++) {
      const date = new Date(Date.UTC(2026, 0, 1 + d, 9));
      const key = dailyKey(date);
      if (dailyChallenges(key).some((c) => c.id === id)) return { key, date };
    }
    throw new Error(`no day holds ${id}`);
  };
  {
    const { date } = find('d_hard_floors');
    const s = emptyChallengeState(date);
    const easy = applyRun(s, summary({ difficulty: 'normal', facts: { floorsCleared: 5 } }), 'me', date);
    const hard = applyRun(s, summary({ difficulty: 'hard', facts: { floorsCleared: 5 } }), 'me', date);
    check('a Normal run does not count toward a Zor+ objective', progressOf(easy.state, 'd_hard_floors') === 0);
    check('a Zor run does', hard.state.daily.claimed.includes('d_hard_floors'));
  }
  {
    const { date } = find('d_fast_boss');
    const s = emptyChallengeState(date);
    const slow = applyRun(s, summary({ facts: { bossKills: [{ type: 'boss_forge_guardian', seconds: 140 }] } }), 'me', date);
    const fast = applyRun(s, summary({ facts: { bossKills: [{ type: 'boss_forge_guardian', seconds: 62 }] } }), 'me', date);
    check('a 140 s boss kill is too slow', !slow.state.daily.claimed.includes('d_fast_boss'));
    check('a 62 s boss kill counts', fast.state.daily.claimed.includes('d_fast_boss'));
  }
  {
    const { date } = find('d_party');
    const s = emptyChallengeState(date);
    const solo = applyRun(s, summary({ facts: { floorsCleared: 4 } }), 'me', date);
    const duo = applyRun(s, summary({ facts: { floorsCleared: 4 }, mates: [player({ playerId: 'a' })] }), 'me', date);
    check('solo floors do not count toward a party objective', progressOf(solo.state, 'd_party') === 0);
    check('a duo does', duo.state.daily.claimed.includes('d_party'));
    check('…and the mate gets the same credit from the same summary',
      applyRun(s, summary({ facts: { floorsCleared: 4 }, mates: [player({ playerId: 'a' })] }), 'a', date).state.daily.claimed.includes('d_party'));
  }
  {
    const { key, date } = find('d_class');
    const inst = dailyChallenges(key).find((c) => c.id === 'd_class')!;
    const other = CLASS_ORDER.find((c) => c !== inst.playerClass)!;
    const s = emptyChallengeState(date);
    const wrong = applyRun(s, summary({ me: { playerClass: other }, facts: { floorsCleared: 5 } }), 'me', date);
    const right = applyRun(s, summary({ me: { playerClass: inst.playerClass }, facts: { floorsCleared: 5 } }), 'me', date);
    check(`class objective (${inst.title}) ignores another class`, progressOf(wrong.state, 'd_class') === 0);
    check('…and counts the named class', right.state.daily.claimed.includes('d_class'));
  }
  {
    const { date } = find('d_endless');
    const s = emptyChallengeState(date);
    const story = applyRun(s, summary({ mode: 'story', floor: 9 }), 'me', date);
    const shallow = applyRun(s, summary({ mode: 'endless', floor: 3 }), 'me', date);
    const again = applyRun(shallow.state, summary({ mode: 'endless', floor: 4 }), 'me', date);
    check('story depth does not count for the endless objective', progressOf(story.state, 'd_endless') === 0);
    check('depth is a best-of, not a sum (3 then 4 → 4)', progressOf(again.state, 'd_endless') === 4, String(progressOf(again.state, 'd_endless')));
  }
  {
    const { key, date } = find('d_family');
    const inst = dailyChallenges(key).find((c) => c.id === 'd_family')!;
    const fam = emptyFamilyKills();
    for (const f of MONSTER_FAMILY_ORDER) fam[f] = f === inst.family ? 7 : 99;
    const res = applyRun(emptyChallengeState(date), summary({ facts: { killsByFamily: fam } }), 'me', date);
    check(`family objective (${inst.title}) counts only its family`, progressOf(res.state, 'd_family') === 7);
  }

  // Rollover: a new day clears the dailies, the week keeps going.
  {
    const sat = utc('2026-12-05T10:00:00');
    const sun = utc('2026-12-06T10:00:00');
    const mon = utc('2026-12-07T00:00:01');
    let s = applyRun(emptyChallengeState(sat), rich(), 'me', sat).state;
    const weeklyDone = s.weekly.claimed.length;
    check('one rich run finishes today\'s dailies', s.daily.claimed.length >= 1 && weeklyDone >= 1, `${s.daily.claimed.length} daily, ${weeklyDone} weekly`);
    s = applyRun(s, summary(), 'me', sun).state;
    check('next day: dailies start over', s.daily.key === '2026-12-06' && s.daily.claimed.length === 0);
    check('…the week is untouched', s.weekly.key === '2026-W49' && s.weekly.claimed.length === weeklyDone);
    s = applyRun(s, summary(), 'me', mon).state;
    check('Monday: weeklies start over', s.weekly.key === '2026-W50' && s.weekly.claimed.length === 0);
  }

  // Preview never writes.
  {
    const s = emptyChallengeState(now);
    const before = JSON.stringify(s);
    const { outcome: _o, awards: _a, ...progress } = rich();
    void _o; void _a;
    const lines = previewRun(s, progress satisfies RunProgress, 'me', now);
    check('the in-run preview lists objectives without touching the state', lines.length > 0 && JSON.stringify(s) === before);
    check('a win-only objective shows no progress mid-run', lines.every((l) => l.challenge.def.metric !== 'wins' || l.value === 0));
    check('today\'s three all show up for a matching run or are filtered by their conditions', lines.filter((l) => l.challenge.scope === 'daily').length <= daily.length);
  }
}

// ---------------------------------------------------------------------------
section('Swap');
{
  const now = utc('2026-12-05T10:00:00');
  const s0 = emptyChallengeState(now);
  check('a fresh day allows one swap', canSwap(s0, 'daily', 0) && canSwap(s0, 'daily', 2));
  const s1 = swapChallenge(s0, 'daily', 2, now);
  check('the swap is recorded and changes the list', s1.daily.swapSlot === 2 && activeChallenges(s1).daily[2].id !== activeChallenges(s0).daily[2].id);
  check('no second swap the same day', !canSwap(s1, 'daily', 0) && swapChallenge(s1, 'daily', 0, now) === s1);
  check('the weekly run cannot be swapped out', !canSwap(s0, 'weekly', WEEKLY_CHALLENGE_COUNT) && swapChallenge(s0, 'weekly', WEEKLY_CHALLENGE_COUNT, now).weekly.swapSlot === null);
  const next = swapChallenge(s1, 'daily', 0, utc('2026-12-06T00:00:10'));
  check('a new day brings the swap back', next.daily.key === '2026-12-06' && next.daily.swapSlot === 0);
}

// ---------------------------------------------------------------------------
section('Streak');
{
  let s = { count: 0, lastDay: '', best: 0 };
  s = streakAfterDaily(s, '2026-12-01');
  check('first daily starts the streak at 1', s.count === 1 && s.best === 1);
  check('a second daily the same day does not add a day', streakAfterDaily(s, '2026-12-01') === s);
  s = streakAfterDaily(s, '2026-12-02');
  s = streakAfterDaily(s, '2026-12-03');
  check('three days in a row → 3', s.count === 3);
  check('still 3 the next morning, before playing', effectiveStreak(s, '2026-12-04') === 3);
  check('one missed day is forgiven', effectiveStreak(s, '2026-12-05') === 3 && streakAfterDaily(s, '2026-12-05').count === 4);
  check('across a month boundary', streakAfterDaily({ count: 5, lastDay: '2026-11-30', best: 5 }, '2026-12-01').count === 6);
  const long = { count: 20, lastDay: '2026-12-01', best: 20 };
  check('a longer break halves the streak instead of wiping it', effectiveStreak(long, '2026-12-10') === 10 && streakAfterDaily(long, '2026-12-10').count === 11);
  check('…and the best streak is remembered', streakAfterDaily(long, '2026-12-10').best === 20);
  check('a tiny streak after a long break restarts from one', streakAfterDaily({ count: 1, lastDay: '2026-11-01', best: 1 }, '2026-12-10').count === 1);
  check('a clock set backwards does not wipe anything', effectiveStreak(long, '2026-11-20') === 20);

  // Through applyRun: the bonus is paid once a day and is capped.
  const kills = 'd_kills';
  let day = 0;
  let state = emptyChallengeState(new Date(Date.UTC(2026, 0, 1, 9)));
  let lastBonus = 0;
  let bonusDays = 0;
  for (let d = 0; d < 200 && bonusDays < 9; d++) {
    const date = new Date(Date.UTC(2026, 0, 1 + d, 9));
    if (!dailyChallenges(dailyKey(date)).some((c) => c.id === kills)) continue;
    // Play every day in between so the streak is unbroken: any daily will do.
    const res = applyRun(state, summary({
      outcome: 'victory', difficulty: 'hard', floor: 10,
      me: { kills: 500, eliteKills: 50, damageDealt: 50_000, secondaryUses: 100, combosTriggered: 30, goldCollected: 900, revives: 5 },
      facts: { floorsCleared: 10, flawlessFloors: 10, chestsOpened: 10, arenasCleared: 2, bossKills: [{ type: 'boss_demon', seconds: 30 }] },
    }), 'me', date);
    state = res.state;
    if (res.streak !== null) { bonusDays++; lastBonus = res.streakBonus; day = res.streak; }
  }
  check('streak bonus never exceeds its cap', lastBonus <= STREAK_BONUS_CAP && day >= 1, `${lastBonus} at streak ${day}`);
}

// ---------------------------------------------------------------------------
section('Rank, titles, achievements');
{
  check('level 1 at 0 XP', rankLevelForXp(0) === 1 && rankForLevel(1).name === RANKS[0].name);
  check('level thresholds are consistent', totalXpForRankLevel(2) === xpToNext(1) && rankLevelForXp(totalXpForRankLevel(7)) === 7 && rankLevelForXp(totalXpForRankLevel(7) - 1) === 6);
  check('the level is capped', rankLevelForXp(10_000_000) === MAX_RANK_LEVEL);
  check('ten named ranks in ascending order', RANKS.length === 10 && RANKS.every((r, i) => i === 0 || r.minLevel > RANKS[i - 1].minLevel) && RANKS[RANKS.length - 1].minLevel <= MAX_RANK_LEVEL);
  const p = rankProgress(totalXpForRankLevel(4) + 30);
  check('progress inside a level', p.level === 4 && p.into === 30 && p.span === xpToNext(4) && p.next?.minLevel === 7);
  // Pace: three dailies a day and four weeklies a week should take months, not days.
  const perWeek = 7 * 3 * 45 + 4 * 200;
  const weeks = totalXpForRankLevel(MAX_RANK_LEVEL) / perWeek;
  check('the top rank is a matter of months', weeks >= 8 && weeks <= 30, `${weeks.toFixed(1)} weeks at full pace`);

  check('about twenty achievements with unique ids', ACHIEVEMENTS.length >= 20 && new Set(ACHIEVEMENTS.map((a) => a.id)).size === ACHIEVEMENTS.length, String(ACHIEVEMENTS.length));
  check('every title is listed once and its unlock exists', TITLE_ORDER.length === Object.keys(TITLES).length && TITLE_ORDER.every((id) => {
    const u = TITLES[id].unlock;
    return isTitleId(id) && (u.kind === 'rank' ? u.level <= MAX_RANK_LEVEL : ACHIEVEMENTS.some((a) => a.id === u.id));
  }));
  check('unknown title ids are rejected', !isTitleId('admin') && !isTitleId(undefined) && !isTitleId('constructor'));

  const now = utc('2026-12-05T10:00:00');
  const s0 = emptyChallengeState(now);
  check('a locked title cannot be selected', selectTitle(s0, 'kingslayer') === s0 && !titleUnlocked(s0, 'kingslayer'));
  const win = applyRun(s0, summary({
    outcome: 'victory', difficulty: 'normal', mode: 'story', floor: 10, me: { playerClass: 'mage', kills: 120 },
    facts: { floorsCleared: 10, bossKills: BOSS_TYPES.map((type) => ({ type, seconds: 120 })), downs: 2 },
  }), 'me', now);
  const ids = win.achievements.map((a) => a.id);
  check('a Normal win grants the Normal clear and all five boss achievements',
    ids.includes('clear_normal') && BOSS_TYPES.every((b) => ids.includes(`boss_${b}`)) && !ids.includes('clear_hard') && !ids.includes('flawless_win'));
  check('…and unlocks its title', win.titles.some((t) => t.id === 'kingslayer') && selectTitle(win.state, 'kingslayer').title === 'kingslayer');
  check('the class is recorded at floor 10', win.state.stats.classesAtFloor10.join() === 'mage');
  check('achievement XP moves the rank and pays level-up shards', win.levelAfter > win.levelBefore
    && win.shards >= win.achievements.reduce((n, a) => n + a.reward.shards, 0) + levelUpShards(win.levelBefore + 1));
  const second = applyRun(win.state, summary({
    outcome: 'victory', difficulty: 'normal', mode: 'story', floor: 10, me: { playerClass: 'mage' },
    facts: { floorsCleared: 10, bossKills: BOSS_TYPES.map((type) => ({ type, seconds: 120 })), downs: 0 },
  }), 'me', now);
  check('achievements are granted once', !second.achievements.some((a) => a.id === 'clear_normal') && second.achievements.some((a) => a.id === 'flawless_win'));
  const four = applyRun(s0, summary({
    outcome: 'victory', mode: 'bossrush', floor: 10,
    mates: [player({ playerId: 'a' }), player({ playerId: 'b' }), player({ playerId: 'c' })],
  }), 'me', now);
  check('four-player and Boss Koşusu wins are tracked', four.state.stats.fullPartyWins === 1 && four.state.stats.bossRushWins === 1 && four.state.stats.clears.normal === 0);
  const deep = applyRun(s0, summary({ mode: 'endless', floor: 26 }), 'me', now);
  check('endless depth milestones', deep.achievements.map((a) => a.id).filter((id) => id.startsWith('endless_')).join() === 'endless_15,endless_25');
  const weekly = applyRun(s0, summary({ outcome: 'victory', mode: 'weekly', difficulty: 'hard', floor: 10, weeklySeed: '2026-W49', facts: { durationSec: 1234 } }), 'me', now);
  check('the weekly run stores its best result under its week', weekly.state.weeklyRuns['2026-W49']?.outcome === 'victory' && weekly.state.weeklyRuns['2026-W49'].time === 1234 && weekly.state.stats.weeklyRunWins === 1);
  const worse = applyRun(weekly.state, summary({ outcome: 'defeat', mode: 'weekly', difficulty: 'hard', floor: 4, weeklySeed: '2026-W49' }), 'me', now);
  check('a worse attempt does not replace it', worse.state.weeklyRuns['2026-W49'].outcome === 'victory');
}

// ---------------------------------------------------------------------------
section('Stored data: migration and repair');
{
  const now = utc('2026-12-05T10:00:00');
  const legacy = {
    bestEndless: 17, bestBossRush: 5, victories: 3,
    history: [
      { outcome: 'victory', playerClass: 'archer', floors: 10, difficulty: 'hard', mode: 'story' },
      { outcome: 'victory', playerClass: 'warrior', floors: 10 },
      { outcome: 'defeat', playerClass: 'rogue', floors: 6, mode: 'story' },
      { outcome: 'defeat', playerClass: 'healer', floors: 12, mode: 'endless' },
    ],
  };
  const init = createInitialState(legacy, now);
  const got = init.achievements.map((a) => a.id);
  check('old records seed the counters', init.state.stats.clears.hard === 1 && init.state.stats.clears.normal === 1 && init.state.stats.bestEndless === 17 && init.state.stats.bossRushWins === 1);
  check('classes that reached floor 10 are carried over', ['archer', 'warrior', 'healer'].every((c) => init.state.stats.classesAtFloor10.includes(c as PlayerClass)) && !init.state.stats.classesAtFloor10.includes('rogue'));
  check('earned achievements are granted on the spot', ['clear_normal', 'clear_hard', 'endless_15', 'bossrush_win', 'boss_boss_demon'].every((id) => got.includes(id)) && !got.includes('endless_25'));
  check('…with shards on top of what the player already has', init.shards > 0);
  const empty = createInitialState(null, now);
  check('a new player starts from nothing', empty.shards === 0 && empty.state.xp === 0 && empty.achievements.length === 0);

  // Existing meta data is only ever added to.
  const meta: MetaState = {
    shards: 42, lifetimeShards: 180, upgrades: { vitality: 3, might: 2 }, history: [], bestFloor: 8, totalRuns: 20,
    victories: 2, bestEndless: 13, bestBossRush: 2, daily: { '2026-12-01': { outcome: 'defeat', floors: 5, time: 300, playerClass: 'mage' } },
  };
  const after = grantShards(meta, init.shards);
  check('granting shards keeps upgrades, records and history', after.shards === 42 + init.shards && after.lifetimeShards === 180 + init.shards
    && JSON.stringify({ ...after, shards: 0, lifetimeShards: 0 }) === JSON.stringify({ ...meta, shards: 0, lifetimeShards: 0 }));
  check('granting nothing returns the same object', grantShards(meta, 0) === meta && grantShards(meta, -5) === meta);
  const recorded = recordRun(meta, { at: 1, outcome: 'defeat', playerClass: 'mage', floors: 6, kills: 1, damage: 1, gold: 1, level: 4, time: 300, difficulty: 'hard', mode: 'weekly' });
  check('a weekly run records like a story run in the meta history', recorded.totalRuns === 21 && recorded.bestFloor === 8 && recorded.shards > meta.shards);

  // Garbage in storage never throws and never loses what is valid.
  const junk: unknown[] = [null, 'x', 42, [], { v: 99, xp: 'lots', daily: 5, weekly: { key: 7 }, streak: null, stats: { clears: 'no' }, achievements: [1, 'clear_easy'], title: 'hax' }];
  let threw = false;
  let repaired: ChallengeState = emptyChallengeState(now);
  try { for (const j of junk) repaired = normalizeChallengeState(j, now); } catch { threw = true; }
  check('corrupt storage is repaired, not thrown', !threw && repaired.xp === 0 && repaired.title === null && repaired.achievements.join() === 'clear_easy' && repaired.daily.key === '2026-12-05');
  const round = normalizeChallengeState(JSON.parse(JSON.stringify(init.state)), now);
  check('a saved state survives a round trip', JSON.stringify(round) === JSON.stringify(init.state));
  const stale = normalizeChallengeState({ ...init.state, daily: { key: '2026-11-30', progress: { d_kills: 40 }, claimed: [], swapSlot: 1 } }, now);
  check('yesterday\'s progress is dropped on load, the rest stays', stale.daily.key === '2026-12-05' && Object.keys(stale.daily.progress).length === 0 && stale.xp === init.state.xp);
}

// ---------------------------------------------------------------------------
section('Kalıntılar (meta upgrades)');
{
  const ids = Object.keys(META_UPGRADES) as MetaUpgradeId[];
  const tier2 = ids.filter((id) => META_UPGRADES[id].tier === 2);
  const total = (list: MetaUpgradeId[]): number => list.reduce((sum, id) => {
    const d = META_UPGRADES[id];
    return sum + d.costPerRank * (d.maxRank * (d.maxRank + 1)) / 2;
  }, 0);
  check('six second-tier relics on top of the first five', tier2.length === 6 && ids.length === 11, `${tier2.length}/${ids.length}`);
  check('the second tier is something to save for', total(tier2) >= 2 * total(ids.filter((id) => !tier2.includes(id))), `${total(tier2)} vs ${total(ids.filter((id) => !tier2.includes(id)))}`);
  let meta: MetaState = { shards: 100_000, lifetimeShards: 0, upgrades: {}, history: [], bestFloor: 0, totalRuns: 0, victories: 0, bestEndless: 0, bestBossRush: 0, daily: {} };
  check('a fresh save sends neutral second-tier bonuses', JSON.stringify(metaBonuses(meta)) === JSON.stringify({
    maxHp: 0, attack: 0, goldMult: 1, dodgeCdrMult: 1, xpMult: 1, maxMana: 0, defense: 0, startGold: 0, potionMult: 1, critChance: 0, reviveHpBonus: 0,
  }));
  for (const id of ids) for (let i = 0; i < 10; i++) meta = buyUpgrade(meta, id);
  const b = metaBonuses(meta);
  check('maxed bonuses stay inside the server\'s clamps',
    b.maxMana <= 30 && b.defense <= 4 && b.startGold <= 80 && b.potionMult <= 1.3 + 1e-9 && b.critChance <= 0.08 + 1e-9 && b.reviveHpBonus <= 0.15 + 1e-9
    && b.maxMana === 30 && b.defense === 4 && b.startGold === 80);
  check('nothing can be bought past its max rank', ids.every((id) => (meta.upgrades[id] ?? 0) === META_UPGRADES[id].maxRank) && upgradeCost(meta, 'keen') > 0);
}

// ---------------------------------------------------------------------------
// From here on: the real GameRoom.
const broadcasts: Array<{ event: string; data: unknown }> = [];
const io: Server = Object.assign(Object.create(null), {
  to: () => ({ emit: (event: string, data: unknown) => { broadcasts.push({ event, data }); } }),
});
const socket = (id: string): Socket => Object.assign(Object.create(null), { id, emit: () => {}, join: () => {} });
const eventsOf = <T>(event: string): T[] => broadcasts.filter((b) => b.event === event).map((b) => b.data as T);

function startRun(mode: GameModeId, players: Array<[string, PlayerClass]>, solo = false, meta?: Parameters<GameRoom['handleClassSelect']>[2]): GameRoom {
  const room = new GameRoom(io, 'CHAL', () => {});
  room.isSolo = solo;
  for (const [id] of players) room.addPlayer(socket(id), `P-${id}`);
  if (solo) room.skipToClassSelect(); else room.startClassSelect(players[0][0]);
  room.handleSetMode(players[0][0], mode);
  for (const [id, cls] of players) { room.handleClassSelect(id, cls, meta); room.handleReady(id); }
  return room;
}
const tick = (room: GameRoom, n = 1): void => { for (let i = 0; i < n; i++) room['gameTick'](); };
const playersOf = (room: GameRoom): Map<string, Player> => room['players'] as Map<string, Player>;
const monstersOf = (room: GameRoom): Map<string, Monster> => room['monsters'] as Map<string, Monster>;
const modIds = (room: GameRoom): string[] => (room['currentFloorModifiers'] as Array<{ id: string }>).map((m) => m.id);
const setMods = (room: GameRoom, ids: FloorModifierId[]): void => { room['currentFloorModifiers'] = ids.map((id) => FLOOR_MODIFIERS[id]); };
const snapshot = (room: GameRoom): string =>
  (room['tiles'] as TileType[][]).map((r) => r.join(',')).join('\n') + '|' +
  (room['rooms'] as Array<{ category: string; x: number; y: number }>).map((r) => `${r.category}@${r.x},${r.y}`).join(';');

function finishFloor(room: GameRoom): void {
  const startFloor = room['currentFloor'] as number;
  const actor = playersOf(room).keys().next().value as string;
  for (let round = 0; round < 40; round++) {
    if (room.getPhase() !== 'playing' && room.getPhase() !== 'boss') return;
    if ((room['currentFloor'] as number) !== startFloor) return;
    for (const p of playersOf(room).values()) { p.state.alive = true; p.state.hp = p.state.maxHp; }
    for (const m of monstersOf(room).values()) m.state.alive = false;
    const start = (room['rooms'] as Array<{ isStartRoom: boolean; centerX: number; centerY: number }>).find((r) => r.isStartRoom)!;
    for (const p of playersOf(room).values()) { p.state.position.x = start.centerX + 0.5; p.state.position.y = start.centerY + 0.5; }
    tick(room, 2);
    const rooms = room['rooms'] as Array<{ cleared: boolean; isStartRoom: boolean }>;
    if (room.getPhase() !== 'playing' && room.getPhase() !== 'boss') return;
    if (!rooms.every((r) => r.cleared || r.isStartRoom)) continue;
    const tiles = room['tiles'] as TileType[][];
    for (let y = 0; y < tiles.length; y++) {
      const x = tiles[y].indexOf('stairs');
      if (x < 0) continue;
      const p = playersOf(room).get(actor)!;
      p.state.position.x = x + 0.5; p.state.position.y = y + 0.5;
      // [stairs-gather] The party stands at the stairs together (a scattered party gets a countdown).
      for (const q of playersOf(room).values()) { q.state.position.x = x + 0.5; q.state.position.y = y + 0.5; }
      room.handleInteract(actor);
      tick(room, 2);
      return;
    }
  }
}
function leaveShop(room: GameRoom): void {
  if (room.getPhase() !== 'shopping') return;
  for (const id of playersOf(room).keys()) room.handleShopDone(id);
  if (room.getPhase() === 'shopping') room['endShoppingPhase']();
}

// ---------------------------------------------------------------------------
section('Haftalık Sefer: the fifth mode');
{
  check('twelve modes, the weekly run among them', MODE_ORDER.length === 12 && MODE_ORDER.includes('weekly') && GAME_MODES.weekly.fixedDifficulty === WEEKLY_DIFFICULTY);
  check('no per-floor modifier roll in the weekly run', [1, 4, 7, 10].every((f) => modifierCount('weekly', f) === 0));
  const week = isoWeekKey();
  const muts = weeklyMutators(week);
  check('three mutators for the week, all from the pool, no repeats',
    muts.length === WEEKLY_MUTATOR_COUNT && new Set(muts).size === muts.length && muts.every((id) => WEEKLY_MUTATOR_POOL.includes(id)));
  check('the same week always gives the same three', weeklyMutators('2026-W49').join() === weeklyMutators('2026-W49').join() && weeklySeed('2026-W49') === weeklySeed('2026-W49'));
  let changed = 0;
  const used = new Set<string>();
  for (let w = 1; w <= 52; w++) {
    const a = weeklyMutators(`2026-W${String(w).padStart(2, '0')}`);
    const b = weeklyMutators(`2026-W${String(w + 1).padStart(2, '0')}`);
    if (a.join() !== b.join()) changed++;
    for (const id of a) used.add(id);
  }
  check('the set changes week to week and uses the whole pool over a year', changed >= 48 && used.size === WEEKLY_MUTATOR_POOL.length, `${changed}/52 changes, ${used.size} used`);
  check('seeds differ between weeks and from the daily seed', weeklySeed('2026-W49') !== weeklySeed('2026-W50') && createRng(weeklySeed('2026-W49'))() !== createRng(weeklySeed('2026-W50'))());
  check('mutators never enter the per-floor pool', ROLLABLE_MODIFIER_IDS.length === 10 && ROLLABLE_MODIFIER_IDS.every((id) => FLOOR_MODIFIERS[id].kind !== 'mutator'));

  const one = startRun('weekly', [['a', 'warrior']], true);
  const two = startRun('weekly', [['x', 'mage']], true);
  check('difficulty is fixed', one.getDifficulty() === WEEKLY_DIFFICULTY);
  check('the room carries this week\'s three mutators from floor 1', modIds(one).join() === muts.join(), modIds(one).join());
  check('two rooms get the same first floor', snapshot(one) === snapshot(two));
  let same = true;
  let modsHold = true;
  for (let f = 1; f < 5; f++) {
    finishFloor(one); leaveShop(one);
    finishFloor(two); leaveShop(two);
    if ((one['currentFloor'] as number) !== f + 1 || snapshot(one) !== snapshot(two)) same = false;
    if (modIds(one).join() !== muts.join() || modIds(two).join() !== muts.join()) modsHold = false;
  }
  check('…and the same floors 2-5', same, `floor ${String(one['currentFloor'])} / ${String(two['currentFloor'])}`);
  check('the mutators hold on every floor', modsHold);
  const daily = startRun('daily', [['d', 'warrior']], true);
  const story = startRun('story', [['s', 'warrior']], true);
  check('the weekly dungeon is neither the daily one nor a random one', snapshot(startRun('weekly', [['w', 'warrior']], true)) !== snapshot(daily) && snapshot(startRun('weekly', [['w2', 'warrior']], true)) !== snapshot(story));

  // An ordinary run never rolls a mutator.
  let leaked = false;
  for (let i = 0; i < 60; i++) {
    story['currentFloor'] = 7 + (i % 4);
    story['rollFloorModifiers']();
    if ((story['currentFloorModifiers'] as Array<{ kind: string }>).some((m) => m.kind === 'mutator')) leaked = true;
  }
  check('240 story rolls, no mutator', !leaked);

  broadcasts.length = 0;
  for (const p of playersOf(one).values()) { p.state.alive = false; p.state.hp = 0; p.totalDeaths = 99; p['respawnTimer'] = 9999; }
  tick(one, 3);
  const sum = eventsOf<RunSummary>('game:run_summary').pop();
  check('the summary names the week and the mutators', sum?.mode === 'weekly' && sum.weeklySeed === week && sum.party.mutators.join() === muts.join(), JSON.stringify(sum?.weeklySeed));
  check('…and counts the four floors cleared', sum?.party.floorsCleared === 4, String(sum?.party.floorsCleared));
  one.destroy(); two.destroy(); daily.destroy(); story.destroy();
}

// ---------------------------------------------------------------------------
section('Mutators change what the server does');
{
  const room = startRun('story', [['a', 'warrior'], ['b', 'mage']]);
  const [pa] = Array.from(playersOf(room).values());
  const base = { out: room['outgoingDamageMult']() as number, mon: room['monsterDamageMult']() as number, hp: (room['monsterHpMult'] as number) * (room['modifierHpMult'] as number) };

  setMods(room, ['glass_ball']);
  check('Cam Top doubles what players deal', (room['outgoingDamageMult']() as number) === base.out * MODIFIER_EFFECTS.glassBallDamageMult);
  check('…and what monsters deal', (room['monsterDamageMult']() as number) === base.mon * MODIFIER_EFFECTS.glassBallDamageMult);
  // The number actually lands: the same monster hit hurts twice as much.
  {
    const hit = (): number => {
      pa.state.alive = true; pa.state.hp = pa.state.maxHp = 100_000;
      const before = pa.state.hp;
      const m = monstersOf(room).values().next().value as Monster;
      const dmg = Math.floor(m.scaledAttack * (room['monsterDamageMult']() as number));
      pa.takeDamage(dmg, 'normal');
      return before - pa.state.hp;
    };
    setMods(room, []);
    pa['immunityTicks'] = 0;
    const plain = hit();
    setMods(room, ['glass_ball']);
    pa['immunityTicks'] = 0;
    const doubled = hit();
    check('a monster hit lands about twice as hard under Cam Top', plain > 0 && doubled > plain * 1.7, `${plain} → ${doubled}`);
  }

  setMods(room, ['bounty']);
  check('Bereket raises monster health', Math.abs((room['monsterHpMult'] as number) * (room['modifierHpMult'] as number) / base.hp - MODIFIER_EFFECTS.bountyHpMult) < 1e-9);
  {
    const goldDrops = (): number => {
      const loot = room['loot'] as Map<string, { type: string; value: number }>;
      loot.clear();
      for (let i = 0; i < 400; i++) room['dropLoot']({ x: 5, y: 5 });
      let max = 0;
      for (const l of loot.values()) if (l.type === 'gold') max = Math.max(max, l.value);
      return max;
    };
    setMods(room, []);
    const plain = goldDrops();
    setMods(room, ['bounty']);
    const rich = goldDrops();
    check('…and the gold that drops', plain > 0 && rich === Math.max(1, Math.round(plain * MODIFIER_EFFECTS.bountyGoldMult)), `${plain} → ${rich}`);
  }

  // Kıtlık: the stock the server rolls holds no consumable.
  {
    room['currentFloor'] = 5;
    for (const p of playersOf(room).values()) p.state.level = 9;
    const potions = (): number => {
      let n = 0;
      for (let i = 0; i < 40; i++) for (const item of room['rollStock']() as ShopItem[]) if (item.type === 'consumable') n++;
      return n;
    };
    setMods(room, []);
    const plain = potions();
    setMods(room, ['famine']);
    const starved = potions();
    check('Kıtlık takes every potion off the shelf', plain > 0 && starved === 0, `${plain} → ${starved}`);
    check('…but the shop still sells upgrades', (room['rollStock']() as ShopItem[]).length > 0);
    room['currentFloor'] = 1;
  }

  // Kısa Fitil: an elite with no volatile affix still blows up on death.
  {
    const explode = (mods: FloorModifierId[]): { hurt: number; booms: number } => {
      setMods(room, mods);
      const m = new Monster('goblin', { x: pa.state.position.x + 0.5, y: pa.state.position.y }, 0);
      m.state.isElite = true; // no affix: nothing volatile about it
      monstersOf(room).set(m.state.id, m);
      pa.state.alive = true; pa.state.maxHp = 100_000; pa.state.hp = 100_000;
      pa['immunityTicks'] = 0;
      broadcasts.length = 0;
      m.state.alive = false;
      room['handleMonsterKilled'](m, pa.state.id);
      monstersOf(room).delete(m.state.id);
      return { hurt: 100_000 - pa.state.hp, booms: eventsOf('game:elite_explosion').length };
    };
    const plain = explode([]);
    const fused = explode(['short_fuse']);
    check('a plain elite dies quietly', plain.booms === 0 && plain.hurt === 0, JSON.stringify(plain));
    check('under Kısa Fitil the same elite explodes and hurts', fused.booms === 1 && fused.hurt > 0, JSON.stringify(fused));
  }

  // Seçkin Akını: more elites over many generated floors.
  {
    const elites = (mods: FloorModifierId[]): number => {
      let n = 0;
      for (let i = 0; i < 150; i++) {
        setMods(room, mods);
        room['generateFloor'](2);
        for (const m of monstersOf(room).values()) if (m.state.isElite) n++;
      }
      return n;
    };
    const plain = elites([]);
    const tide = elites(['elite_tide']);
    check('Seçkin Akını puts clearly more elites on the floor', tide > plain + 25, `${plain} → ${tide} over 150 floors`);
  }

  // Existing trade-offs still work when drafted as weekly mutators.
  setMods(room, ['swarm']);
  check('Sürü (reused) still thins monster health', (room['monsterHpMult'] as number) * (room['modifierHpMult'] as number) < base.hp);
  setMods(room, []);
  room.destroy();
}

// ---------------------------------------------------------------------------
section('Server counters behind the objectives');
{
  broadcasts.length = 0;
  const room = startRun('story', [['a', 'warrior'], ['b', 'mage']]);
  const [pa, pb] = Array.from(playersOf(room).values());
  check('a progress packet goes out as the run starts', eventsOf<RunProgress>('game:run_progress').length === 1);
  const first = eventsOf<RunProgress>('game:run_progress')[0];
  check('…with a run id and the party size', typeof first.runId === 'string' && first.runId.length > 6 && first.party.partySize === 2);

  const kill = (type: MonsterType, killer: Player, elite = false): void => {
    const m = new Monster(type, { x: killer.state.position.x + 30, y: killer.state.position.y + 30 }, 0);
    if (elite) m.state.isElite = true;
    monstersOf(room).set(m.state.id, m);
    m.state.alive = false;
    room['handleMonsterKilled'](m, killer.state.id);
    monstersOf(room).delete(m.state.id);
  };
  kill('skeleton', pa); kill('skeleton', pb); kill('wraith', pa); kill('rat', pb); kill('slime', pa, true);
  room['bossFightStartTick'] = (room['tick'] as number) - 20 * 75;
  kill('boss_forge_guardian', pb);
  const facts = room['partyFacts'] as RunPartyFacts;
  check('family kills are counted for the party, whoever lands the hit', facts.killsByFamily.undead === 3 && facts.killsByFamily.beast === 1 && facts.killsByFamily.ooze === 1);
  check('a boss kill records its type and fight time', facts.bossKills.length === 1 && facts.bossKills[0].type === 'boss_forge_guardian' && facts.bossKills[0].seconds === 75);

  // A flawless floor, then a floor with a down.
  finishFloor(room); leaveShop(room);
  check('a floor with nobody down counts as flawless', facts === room['partyFacts'] && (room['partyFacts'] as RunPartyFacts).floorsCleared === 1 && (room['partyFacts'] as RunPartyFacts).flawlessFloors === 1);
  pb.state.alive = false;
  room['handlePlayerDeath'](pb);
  finishFloor(room); leaveShop(room);
  const after = room['partyFacts'] as RunPartyFacts;
  check('a down on the floor breaks flawless for that floor only', after.floorsCleared === 2 && after.flawlessFloors === 1 && after.downs === 1);

  // The periodic packet, and the final summary built from the same counters.
  broadcasts.length = 0;
  for (const p of playersOf(room).values()) { p.state.alive = true; p.state.hp = p.state.maxHp; }
  tick(room, 20 * 4 + 1);
  const packets = eventsOf<RunProgress>('game:run_progress');
  check('progress packets keep coming during play', packets.length >= 1 && packets[packets.length - 1].runId === first.runId);
  const mid = packets[packets.length - 1];
  const me = pa.state.id;
  const day = (() => { for (let d = 0; d < 400; d++) { const dt = new Date(Date.UTC(2026, 0, 1 + d, 9)); if (dailyChallenges(dailyKey(dt)).some((c) => c.id === 'd_boss')) return dt; } return new Date(); })();
  const live = previewRun(emptyChallengeState(day), mid, me, day);
  check('the tracker sees the boss objective done from a mid-run packet', live.some((l) => l.challenge.id === 'd_boss' && l.done));

  broadcasts.length = 0;
  for (const p of playersOf(room).values()) { p.state.alive = false; p.state.hp = 0; p.totalDeaths = 99; p['respawnTimer'] = 9999; }
  for (let i = 0; i <= LAST_STAND_TICKS + 2 && room.getPhase() !== 'defeat'; i++) tick(room); // Son Direniş penceresi
  const sum = eventsOf<RunSummary>('game:run_summary').pop();
  check('the run summary carries the id, the party facts and per-player second-skill counts',
    sum !== undefined && sum.runId === first.runId && sum.party.bossKills.length === 1 && sum.players.every((p) => typeof p.secondaryUses === 'number'));
  if (sum) {
    const a = applyRun(emptyChallengeState(day), sum, me, day);
    const b = applyRun(emptyChallengeState(day), sum, pb.state.id, day);
    check('both players are credited for the party\'s boss from the real summary',
      a.state.daily.claimed.includes('d_boss') && b.state.daily.claimed.includes('d_boss'));
    check('the lifetime boss counter moves', (a.state.stats.bossKills.boss_forge_guardian ?? 0) === 1);
  }
  check('no progress packets after the summary', (() => { broadcasts.length = 0; room['emitRunProgress'](); return eventsOf('game:run_progress').length === 0; })());
  room.destroy();

  // Titles: cosmetic, validated, visible to the lobby.
  broadcasts.length = 0;
  const lobby = new GameRoom(io, 'TITL', () => {});
  lobby.addPlayer(socket('h'), 'Host');
  lobby.handleSetTitle('h', 'kingslayer');
  const seen = eventsOf<{ player: { title?: string } }>('room:player_joined').pop();
  check('a chosen title reaches the lobby list', seen?.player.title === 'kingslayer');
  lobby.handleSetTitle('h', null);
  check('…and can be removed', (playersOf(lobby).get('h') as Player).state.title === undefined);
  lobby.destroy();

  // Second-tier relics arrive clamped and take effect.
  const relic = startRun('story', [['r', 'mage']], true, {
    maxHp: 0, attack: 0, goldMult: 1, dodgeCdrMult: 1, xpMult: 1,
    maxMana: 9999, defense: 9999, startGold: 9999, potionMult: 9, critChance: 1, reviveHpBonus: 1,
  });
  const plain = startRun('story', [['q', 'mage']], true);
  const r = Array.from(playersOf(relic).values())[0];
  const q = Array.from(playersOf(plain).values())[0];
  check('absurd relic values are clamped (mana +30, defence +4, gold +80)',
    r.state.maxMana - q.state.maxMana === 30 && r.state.defense - q.state.defense === 4 && r.state.gold - q.state.gold === 80,
    `${r.state.maxMana - q.state.maxMana}/${r.state.defense - q.state.defense}/${r.state.gold - q.state.gold}`);
  r.state.alive = false; q.state.alive = false;
  r.revive(); q.revive();
  check('Küllerden raises the health a revive gives', r.state.hp / r.state.maxHp > q.state.hp / q.state.maxHp);
  relic.destroy(); plain.destroy();
}

// ---------------------------------------------------------------------------
section('Lanetli Sefer reward');
{
  const now = utc('2026-12-05T10:00:00');
  const base = emptyChallengeState(now);
  const hot = applyRun(base, summary({ mode: 'cursed', outcome: 'victory', floor: 10, facts: { floorsCleared: 10, heat: 8 } }), 'me', now);
  const cold = applyRun(base, summary({ mode: 'story', outcome: 'victory', floor: 10, facts: { floorsCleared: 10, heat: 8 } }), 'me', now);
  check('heat pays extra shards in a cursed run', hot.curseBonus > 0 && hot.shards >= cold.shards + hot.curseBonus, `${hot.curseBonus} / ${hot.shards} vs ${cold.shards}`);
  check('…and nothing outside it', cold.curseBonus === 0);
}

finish('challenges');
