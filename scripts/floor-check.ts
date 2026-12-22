/**
 * Kat keşfi ve kalıcılık denetimi — sunucusuz: `npm run check:floors`
 *
 * Gizli kasalar (çatlak duvar → kasa; kırılmadan ulaşılmaz, kırılınca ulaşılır),
 * Kayıp Sayfalar, kat arası yol seçimi (oylama, Kanlı Geçit'in tılsımı, çarpanlar),
 * Yalnız Kurt, Başlangıç Lütfu, sefer sayaçları, Kodeks'in özetten dolması ve
 * rütbe / başarım / nişan açılma koşulları. Gerçek GameRoom, sahte Socket.IO.
 */
import type { Server, Socket } from 'socket.io';
import { GameRoom } from '../server/GameRoom';
import type { Player } from '../server/entities/Player';
import type { Monster } from '../server/entities/Monster';
import type { FloorDirector } from '../server/FloorDirector';
import { DungeonGenerator } from '../server/dungeon/DungeonGenerator';
import { placeVaults, type SecretVault } from '../server/dungeon/SecretRooms';
import {
  ACTS, ACHIEVEMENTS, FLOOR_LORE, WHISPER_ROOMS, MARK_IDS, MARK_UNLOCKS, FLOOR_PATHS, FLOOR_PATH_ORDER, LAYOUT_INFO, LORE_PAGES, LORE_PAGE_BY_ID,
  RANK_REWARDS, START_BOON_RANK, applyRunToCodex, codexProgress, createRng, emptyChallengeState, emptyCodex,
  emptyFloorFacts, floorStatsAfterRun, isMarkId, lorePagesForFloor, nearestCodexSection, nextRankReward,
  normalizeCodex, objectivesBlockedBy, pathsAllowed, rankLevelForXp, resolvePathVote, startBoonUnlocked, totalXpForRankLevel,
  interactVerb, memoryLineTicks, unlockedMarks, type GameState, type DungeonRoom, type FloorNotePayload, type FloorRunFacts, type LayoutId, type MetaBonusPayload,
  type PathOfferPayload, type PlayerClass, type RunSummary, type TileType,
} from '../shared/types';

import { check, section, finish } from './lib/check';
import { existsSync } from 'node:fs';
import { STORY_BOSS_BY_FLOOR } from '../shared/bosses';
import { STORY_FLOORS } from '../shared/modes';
import { join } from 'node:path';
import { ACT_FILMS, FINAL_BOSS_FILM, FINAL_BOSS_TYPE, CINEMA_ACTORS, CINEMA_BEATS, EPILOGUE_FILM, EPILOGUE_FILM_SOLO, PROLOGUE_FILM, cinemaBeats, cinemaPlainText, epilogueFilmFor, type CinemaFilm } from '../shared/lore';
import * as LORE from '../shared/lore';

const broadcasts: Array<{ event: string; data: unknown }> = [];
const io: Server = Object.assign(Object.create(null), {
  to: () => ({ emit: (event: string, data: unknown) => { broadcasts.push({ event, data }); } }),
});
const socket = (id: string): Socket => Object.assign(Object.create(null), { id, emit: () => {}, join: () => {} });
const notes = (): FloorNotePayload[] => broadcasts.filter((b) => b.event === 'game:floor_note').map((b) => b.data as FloorNotePayload);

const META: MetaBonusPayload = { maxHp: 0, attack: 0, goldMult: 1, dodgeCdrMult: 1, xpMult: 1 };

function startRun(players: Array<[string, PlayerClass, boolean?]>, solo = false): GameRoom {
  const room = new GameRoom(io, 'FLOR', () => {});
  room.isSolo = solo;
  for (const [id] of players) room.addPlayer(socket(id), `P-${id}`);
  if (solo) room.skipToClassSelect(); else room.startClassSelect(players[0][0]);
  for (const [id, cls, boon] of players) { room.handleClassSelect(id, cls, { ...META, startBoon: boon === true }); room.handleReady(id); }
  return room;
}
const tick = (room: GameRoom, n = 1): void => { for (let i = 0; i < n; i++) room['gameTick'](); };
const playersOf = (room: GameRoom): Map<string, Player> => room['players'] as Map<string, Player>;
const monstersOf = (room: GameRoom): Map<string, Monster> => room['monsters'] as Map<string, Monster>;
const floorsOf = (room: GameRoom): FloorDirector => room['floors'] as FloorDirector;
const factsOf = (room: GameRoom): FloorRunFacts => floorsOf(room).partyFacts().floors;
function sustain(room: GameRoom): void {
  for (const p of playersOf(room).values()) { p.state.alive = true; p.state.hp = p.state.maxHp; }
}
const walkable = (t: TileType | undefined): boolean => t !== undefined && t !== 'wall' && t !== 'void';

/** Bir noktadan yürünerek ulaşılan karolar (kapılar açık sayılır). */
function reach(tiles: TileType[][], sx: number, sy: number): Set<number> {
  const w = tiles[0].length;
  const seen = new Set<number>([sy * w + sx]);
  const q: Array<[number, number]> = [[sx, sy]];
  while (q.length) {
    const [x, y] = q.pop()!;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (!walkable(tiles[ny]?.[nx]) || seen.has(ny * w + nx)) continue;
      seen.add(ny * w + nx);
      q.push([nx, ny]);
    }
  }
  return seen;
}

// ---------------------------------------------------------------------------
section('Veri');
{
  check('15 Kayıp Sayfa, perde başına 5, kimlikler tekil', LORE_PAGES.length === 15
    && ACTS.every((a) => LORE_PAGES.filter((p) => p.act === a.id).length === 5)
    && new Set(LORE_PAGES.map((p) => p.id)).size === LORE_PAGES.length);
  check('her sayfanın başlığı, metni ve kaynağı var', LORE_PAGES.every((p) => p.title && p.text.length > 40 && p.source && LORE_PAGE_BY_ID[p.id] === p));
  check('lorePagesForFloor perdeye göre', lorePagesForFloor(1).every((p) => p.act === 1) && lorePagesForFloor(9).every((p) => p.act === 3));
  check('üç yol, hepsinin artısı, riskli yolların eksisi var', FLOOR_PATH_ORDER.length === 3 && FLOOR_PATH_ORDER.every((id) => FLOOR_PATHS[id].pros.length > 0) && FLOOR_PATHS.blood.cons.length > 0 && FLOOR_PATHS.whisper.cons.length > 0);
  check('Kanlı Geçit riskli ve ödüllü', FLOOR_PATHS.blood.monsterHp > 1 && FLOOR_PATHS.blood.monsterDamage > 1 && FLOOR_PATHS.blood.gold > 1 && FLOOR_PATHS.blood.relicOnClear);
  check('yol seçimi hikâye modlarında var, Kuşatma / Boss Koşusu / Hız Koşusu’nda yok',
    pathsAllowed('story') && pathsAllowed('daily') && pathsAllowed('endless') && !pathsAllowed('horde') && !pathsAllowed('bossrush') && !pathsAllowed('timerush'));
  check('oy: çoğunluk kazanır', resolvePathVote({ a: 'blood', b: 'blood', c: 'whisper' }, 'c') === 'blood');
  check('oy: eşitlikte oda sahibinin oyu', resolvePathVote({ a: 'blood', b: 'whisper' }, 'b') === 'whisper');
  check('oy: eşitlikte sahip oy vermediyse sıradaki ilk', resolvePathVote({ a: 'whisper', b: 'blood' }, 'z') === 'blood');
  check('oy: oy yoksa Kervan Yolu', resolvePathVote({}, 'a') === 'steady');
  check('nişan kimlikleri tek kaynakta, her birinin koşulu var',
    MARK_IDS.every((id) => MARK_UNLOCKS.some((c) => c.id === id)) && MARK_UNLOCKS.every((c) => isMarkId(c.id)));
}

// ---------------------------------------------------------------------------
section('Gizli kasalar (üretilmiş haritalarda)');
{
  let attempts = 0, placed = 0, crackWall = 0, sealed = 0, opened = 0, carved = 0, apart = 0, chestIn = 0;
  for (const layout of Object.keys(LAYOUT_INFO) as LayoutId[]) {
    for (let seed = 1; seed <= 10; seed++) {
      for (const floor of [2, 4, 6, 9]) {
        const rng = createRng(seed * 7919 + floor * 31 + layout.length);
        const d = new DungeonGenerator().generate(floor, 2, { rng, layout, hasBoss: false });
        attempts++;
        const vaults: SecretVault[] = placeVaults(d.tiles, d.rooms, 1, rng);
        if (vaults.length === 0) continue;
        placed++;
        const v = vaults[0];
        const room = d.rooms.find((r: DungeonRoom) => r.id === v.roomId)!;
        if (d.tiles[v.crackY][v.crackX] === 'wall') crackWall++;
        let ok = true;
        for (let y = v.y; y < v.y + v.h; y++) for (let x = v.x; x < v.x + v.w; x++) if (!walkable(d.tiles[y][x])) ok = false;
        if (ok) carved++;
        if (d.tiles[v.chestY]?.[v.chestX] === 'chest') chestIn++;
        // Kasa başka bir odanın ayak izine girmez.
        if (!d.rooms.some((r: DungeonRoom) => v.x < r.x + r.width && v.x + v.w > r.x && v.y < r.y + r.height && v.y + v.h > r.y)) apart++;
        const w = d.tiles[0].length;
        const inside = v.y * w + v.x;
        const from = reach(d.tiles, room.centerX, room.centerY);
        if (!from.has(inside)) sealed++;
        d.tiles[v.crackY][v.crackX] = 'floor';
        if (reach(d.tiles, room.centerX, room.centerY).has(inside)) opened++;
      }
    }
  }
  console.log(`    ${placed}/${attempts} haritaya kasa sığdı`);
  check('çoğu haritada kasa yeri bulunur (≥ %60)', placed / attempts >= 0.6, `${placed}/${attempts}`);
  check('çatlak her zaman duvar karosu', crackWall === placed);
  check('kasanın içi oyulmuş, sandık içeride', carved === placed && chestIn === placed, `${carved}/${chestIn}/${placed}`);
  check('kasa başka bir odaya taşmaz', apart === placed, `${apart}/${placed}`);
  check('kırılmadan kasaya yürünerek ulaşılmaz', sealed === placed, `${sealed}/${placed}`);
  check('çatlak açılınca kasaya ulaşılır', opened === placed, `${opened}/${placed}`);
}

// ---------------------------------------------------------------------------
section('Dokunmatik etkileşim düğmesi [touch-interact]');
{
  // Gerçek kat, gerçek nesneler: düğmenin dediği ile sunucunun basışa verdiği yanıt aynı mı?
  const late = new Set(['İn', 'Aç', 'Dua Et', 'Dilek', 'Yak', 'Kaldır']); // tryInteract zincirinden sonra işlenenler
  const seen = new Map<string, number>();
  let points = 0, silent = 0, empty = 0;
  for (let run = 0; run < 12; run++) {
    const room = startRun([['a', 'warrior']], true);
    const p = playersOf(room).get('a')!;
    for (let floor = 2; floor <= 9; floor++) {
      room['currentFloor'] = floor;
      room['generateFloor'](floor);
      sustain(room);
      const rooms = room['rooms'] as DungeonRoom[];
      for (const r of rooms) r.cleared = true;
      const at: Array<[number, number]> = [];
      for (const r of rooms) {
        if (r.puzzle) { at.push([r.puzzle.sx, r.puzzle.sy]); for (let i = 0; i + 1 < (r.puzzle.pts?.length ?? 0); i += 2) at.push([r.puzzle.pts![i], r.puzzle.pts![i + 1]]); }
        else at.push([r.centerX, r.centerY]);
      }
      const view = (): GameState => {
        broadcasts.length = 0;
        room['broadcastState']();
        return broadcasts.find((b) => b.event === 'game:state')!.data as GameState;
      };
      const st0 = view();
      for (const o of [...(st0.runEvents?.props ?? []), ...(st0.floor?.props ?? [])]) at.push([o.x - 0.5, o.y - 0.5]);
      for (const [x, y] of at) {
        for (const [dx, dy] of [[0, 0.8], [1.2, 0], [-0.9, -0.9], [3, 0]]) {
          p.state.position = { x: x + dx, y: y + dy };
          const verb = interactVerb(view(), p.state);
          const took = room['puzzles'].interact(p) || room['coop'].interact(p) || room['events'].tryInteract(p) || room['floors'].tryInteract(p);
          points++;
          if (verb) seen.set(verb, (seen.get(verb) ?? 0) + 1);
          if (took && !verb) silent++;
          if (verb && !took && !late.has(verb)) empty++;
        }
      }
    }
  }
  console.log(`    ${points} nokta: ${[...seen].map(([k, n]) => `${k} ${n}`).join(', ')}`);
  check('sunucunun aldığı her basışın düğmesi var', silent === 0, `${silent}/${points}`);
  check('düğme görünüyorsa basış boşa gitmez', empty === 0, `${empty}/${points}`);
  check('düğme olay, bulmaca, kat keşfi ve oda ortası nesnelerini tanır', ['Başla', 'Kır', 'Al', 'İn'].every((v) => seen.has(v)), [...seen.keys()].join(', '));
}

// ---------------------------------------------------------------------------
section('Yol seçimi ve gizli kasa (gerçek oda)');
{
  const room = startRun([['a', 'warrior'], ['b', 'mage']]);
  check('sefer başladı', room.getPhase() === 'playing');
  // Dükkânı aç: yol oylaması gelir.
  sustain(room);
  for (const m of monstersOf(room).values()) m.state.alive = false;
  room['startShoppingPhase']();
  const offer = broadcasts.filter((b) => b.event === 'game:path_offer').map((b) => b.data as PathOfferPayload).pop();
  check('dükkânda yol teklifi yayınlandı', !!offer && offer.options.length === 3);
  check('botsuz insan oyu kabul, saçma yol reddedilir', room.handlePickPath('a', 'whisper') && !room.handlePickPath('a', 'bogus'));
  room.handlePickPath('b', 'whisper');
  for (const id of playersOf(room).keys()) room.handleShopDone(id);
  if (room.getPhase() === 'shopping') room['endShoppingPhase']();
  check('sonraki katın yolu Fısıltı Patikası', floorsOf(room).currentPath() === 'whisper');
  const st = floorsOf(room).state();
  const cracks = st?.props.filter((p) => p.kind === 'crack') ?? [];
  check('Fısıltı Patikası katında çatlak var', cracks.length >= 1, `${cracks.length}`);
  check('Fısıltı Patikası perde odası kurdu', !!st?.setPiece);

  if (cracks.length > 0) {
    const crack = cracks[0];
    const tiles = room['tiles'] as TileType[][];
    const cx = Math.floor(crack.x), cy = Math.floor(crack.y);
    const dir = crack.dir ?? 0;
    const [ox, oy] = [[0, 1], [-1, 0], [0, -1], [1, 0]][dir];
    const pl = playersOf(room).get('a')!;
    pl.state.position.x = cx + ox + 0.5;
    pl.state.position.y = cy + oy + 0.5;
    check('oyuncu çatlağın oda tarafında duruyor', walkable(tiles[cy + oy]?.[cx + ox]), `${tiles[cy + oy]?.[cx + ox]}`);
    const before = factsOf(room).secretsFound;
    sustain(room);
    tick(room); // ilk tick son saldırı anını kaydeder
    for (let i = 0; i < 3; i++) {
      sustain(room);
      pl.state.lastAttackTime = 1000 + i * 500;
      tick(room);
    }
    check('üç vuruşta çatlak açıldı (karo zemin oldu)', tiles[cy][cx] === 'floor', `${tiles[cy][cx]}`);
    check('gizli oda sayacı arttı', factsOf(room).secretsFound === before + 1);
    check('secret_found duyurusu', notes().some((n) => n.kind === 'secret_found' && n.playerId === 'a'));
    const lore = floorsOf(room).state()?.props.find((p) => p.kind === 'lore' && p.status !== 'done');
    check('kasada bir Kayıp Sayfa', !!lore);
    if (lore) {
      pl.state.position.x = lore.x;
      pl.state.position.y = lore.y;
      sustain(room);
      tick(room);
      const f = factsOf(room);
      check('sayfa alındı ve sefer sayaçlarına girdi', f.lorePages.length >= 1 && f.lorePages.every((id) => !!LORE_PAGE_BY_ID[id]));
      check('lore duyurusu sayfa kimliğiyle', notes().some((n) => n.kind === 'lore' && !!n.pageId && LORE_PAGE_BY_ID[n.pageId] !== undefined));
      const n = f.lorePages.length;
      pl.state.position.x = lore.x; pl.state.position.y = lore.y;
      tick(room, 2);
      check('aynı sayfa ikinci kez sayılmaz', factsOf(room).lorePages.length === n);
    }
  }
  const progress = room['buildRunProgress'](room['buildRunStats']()) as { party: { floors?: FloorRunFacts } };
  check('ara sayaçlar (run_progress) kat keşfini taşır', !!progress.party.floors && progress.party.floors.secretsFound >= 1);
}

// ---------------------------------------------------------------------------
section('Kanlı Geçit');
{
  const room = startRun([['a', 'archer'], ['b', 'healer']]);
  for (const m of monstersOf(room).values()) m.state.alive = false;
  room['startShoppingPhase']();
  room.handlePickPath('a', 'blood');
  room.handlePickPath('b', 'steady');
  // Eşitlik: oda sahibi (a) kazanır.
  for (const id of playersOf(room).keys()) room.handleShopDone(id);
  if (room.getPhase() === 'shopping') room['endShoppingPhase']();
  const fd = floorsOf(room);
  check('eşitlikte oda sahibinin yolu (Kanlı Geçit)', fd.currentPath() === 'blood');
  check('altın ve XP çarpanı', fd.mult('gold') === FLOOR_PATHS.blood.gold && fd.mult('xp') === FLOOR_PATHS.blood.xp);
  check('kanlı geçit duyurusu', notes().some((n) => n.kind === 'path' && n.path === 'blood'));
  fd.onFloorComplete();
  const offers = (room['relics'] as { offersRecord: (p: Map<string, Player>) => Record<string, unknown> }).offersRecord(playersOf(room));
  check('kat bitince herkese tılsım teklifi', Object.keys(offers).length === 2);
  check('kanlı kat sayacı', factsOf(room).bloodFloors === 1);
}

// ---------------------------------------------------------------------------
section('Yalnız Kurt ve Başlangıç Lütfu');
{
  const solo = startRun([['s', 'rogue', true]], true);
  check('botsuz solo: Yalnız Kurt', floorsOf(solo).loneWolf() && floorsOf(solo).state()?.loneWolf === true);
  check('Yalnız Kurt XP ve iksir çarpanı', floorsOf(solo).mult('xp') > 1 && floorsOf(solo).mult('potionDrop') > 1);
  check('lone_wolf duyurusu', notes().some((n) => n.kind === 'lone_wolf'));
  const offers = (solo['relics'] as { offersRecord: (p: Map<string, Player>) => Record<string, unknown> }).offersRecord(playersOf(solo));
  check('Başlangıç Lütfu: sefer başında tılsım teklifi', !!offers.s);

  const duo = startRun([['a', 'warrior', true], ['b', 'mage', false]]);
  const o2 = (duo['relics'] as { offersRecord: (p: Map<string, Player>) => Record<string, unknown> }).offersRecord(playersOf(duo));
  check('lütuf yalnız isteyen oyuncuya', !!o2.a && !o2.b);
  check('co-op’ta Yalnız Kurt yok', !floorsOf(duo).loneWolf() && floorsOf(duo).mult('xp') === 1);
}

// ---------------------------------------------------------------------------
section('Kodeks (yalnız sunucu özetinden)');
{
  const f: FloorRunFacts = {
    ...emptyFloorFacts(),
    seen: ['skeleton', 'slime'],
    killsByType: { skeleton: 4, boss_demon: 1 },
    relics: ['kor_tasi'],
    weapons: ['warrior_axe'],
    lorePages: ['y_surgu', 'nope'],
  };
  const run = { runId: 'r1', party: { floors: f } } as Pick<RunSummary, 'runId' | 'party'>;
  const mid = applyRunToCodex(emptyCodex(), run, false);
  check('ara sayaç: kümeler birleşir', mid.applied && mid.state.seen.includes('skeleton') && mid.state.seen.includes('boss_demon') && mid.state.pages.includes('y_surgu'));
  check('ara sayaç: öldürme sayılmaz, sefer işlenmiş sayılmaz', Object.keys(mid.state.kills).length === 0 && !mid.state.appliedRuns.includes('r1') && mid.state.runs === 0);
  check('geçersiz sayfa kimliği atılır', !mid.state.pages.includes('nope'));
  const again = applyRunToCodex(mid.state, run, false);
  check('ara sayaç tekrar edilebilir (yeni bir şey yoksa değişmez)', !again.applied && again.state === mid.state);
  const fin = applyRunToCodex(mid.state, run, true);
  check('bitiş: öldürmeler eklenir, boss anlatısı açılır', fin.applied && fin.state.kills.skeleton === 4 && fin.reveal.bosses.includes('boss_demon') && fin.state.runs === 1);
  check('bitiş: ara sayaçta görülenler yeniden "yeni" sayılmaz', fin.reveal.monsters.length === 0);
  const dup = applyRunToCodex(fin.state, run, true);
  check('aynı sefer ikinci kez işlenmez', !dup.applied && dup.state.kills.skeleton === 4);
  const noFloors = applyRunToCodex(emptyCodex(), { runId: 'r2', party: {} } as Pick<RunSummary, 'runId' | 'party'>, true);
  check('eski sunucunun özeti (floors yok) Kodeks’i değiştirmez', !noFloors.applied);
  const n = normalizeCodex({ seen: ['skeleton', 42, 'unicorn'], kills: { skeleton: 3, x: 9 }, pages: ['y_surgu', 'y_surgu'], runs: -4 });
  check('bozuk kayıt güvenli duruma çevrilir', n.seen.length === 1 && n.kills.skeleton === 3 && n.pages.length === 1 && n.runs === 0);
  check('normalizeCodex(çöp) fırlatmaz', normalizeCodex('x').seen.length === 0 && normalizeCodex(null).runs === 0);
  const p = codexProgress(fin.state);
  check('ilerleme oranı 0-1 arası', p.pct > 0 && p.pct < 1);
  check('en yakın bölüm önizlemesi', !!nearestCodexSection(fin.state));
}

// ---------------------------------------------------------------------------
section('Rütbe, başarım, nişan');
{
  const s = emptyChallengeState();
  const f: FloorRunFacts = { ...emptyFloorFacts(), secretsFound: 2, setPieces: 1, objectives: 3, bloodFloors: 1, wispsCaught: 1, lorePages: ['y_surgu', 'y_sofra'] };
  const stats = floorStatsAfterRun(s.stats, { party: { floors: f } } as Pick<RunSummary, 'party'>);
  check('kat sayaçları ömür boyu istatistiğe eklenir', stats.secrets === 2 && stats.setPieces === 1 && stats.floorObjectives === 3 && stats.bloodFloors === 1 && stats.wisps === 1 && stats.lorePages.length === 2);
  const stats2 = floorStatsAfterRun(stats, { party: { floors: f } } as Pick<RunSummary, 'party'>);
  check('aynı sayfa ömür boyu bir kez sayılır', stats2.lorePages.length === 2 && stats2.secrets === 4);
  const ids = ['secrets_1', 'secrets_15', 'lore_5', 'lore_all', 'setpieces_8', 'objectives_20', 'blood_10', 'wisps_3'];
  check('yeni başarımlar tanımlı', ids.every((id) => ACHIEVEMENTS.some((a) => a.id === id)));
  check('başarım kimlikleri tekil', new Set(ACHIEVEMENTS.map((a) => a.id)).size === ACHIEVEMENTS.length);
  const sec1 = ACHIEVEMENTS.find((a) => a.id === 'secrets_1')!;
  check('İlk gizli oda başarımı sayaçtan okunur', sec1.value({ ...s, stats }) >= sec1.target);
  check('sıfır rütbede nişan yok, Başlangıç Lütfu kapalı', unlockedMarks(s).length === 0 && !startBoonUnlocked(s));
  const atBoon = { ...s, xp: totalXpForRankLevel(START_BOON_RANK) };
  check('Başlangıç Lütfu rütbe ' + START_BOON_RANK + '’te açılır', rankLevelForXp(atBoon.xp) >= START_BOON_RANK && startBoonUnlocked(atBoon));
  check('rütbe 3 nişanı (Meşale İzi) açılır', unlockedMarks(atBoon).includes('torch_trail'));
  check('başarım nişanı başarımla açılır', unlockedMarks({ ...s, achievements: ['lore_5'] }).includes('archivist_quill'));
  check('rütbe ödülleri sıralı ve sıradaki ödül bulunur', RANK_REWARDS.every((r, i) => i === 0 || RANK_REWARDS[i - 1].level <= r.level) && nextRankReward(0)?.level === RANK_REWARDS[0].level);
  check('Başlangıç Lütfu rütbe ödülü listesinde', RANK_REWARDS.some((r) => r.kind === 'start_boon' && r.level === START_BOON_RANK));
  check('nişan ödülleri geçerli kimlik', RANK_REWARDS.every((r) => r.kind !== 'mark' || isMarkId(r.id)));
}

section('Kat hedefi ile Takım Hedefi çakışmaz');
{
  check('"Kimse Düşmesin" ile "Kırılmayan Zincir" çakışma tablosunda', objectivesBlockedBy('flawless').includes('unbroken') && objectivesBlockedBy(null).length === 0);
  // Direct draw: with "unbroken" blocked, no seed lands on it.
  const fd = floorsOf(startRun([['a', 'warrior'], ['b', 'healer']]));
  let blockedHit = 0; let rolled = 0;
  for (let seed = 1; seed <= 200; seed++) {
    fd['rollObjective'](createRng(seed), ['unbroken']);
    const o = fd['objective'];
    if (o) { rolled++; if (o.kind === 'unbroken') blockedHit++; }
  }
  check('engellenen kat hedefi hiç çekilmez (200 tohum)', rolled === 200 && blockedHit === 0, `${blockedHit}/${rolled}`);
  // Through the room: whenever the team goal is "flawless", the floor goal is not "unbroken".
  let pairs = 0; let clashes = 0;
  for (let i = 0; i < 40; i++) {
    const room = startRun([['a', 'warrior'], ['b', 'archer']]);
    const goal = room['coop'].currentGoalId();
    const obj = floorsOf(room)['objective'];
    if (goal === 'flawless' && obj) { pairs++; if (obj.kind === 'unbroken') clashes++; }
  }
  check('odada "Kimse Düşmesin" çıkınca kat hedefi "Kırılmayan Zincir" olmaz', clashes === 0, `${clashes}/${pairs}`);
}

section('Kat fısıltıları');
{
  let ok = true;
  for (let f = 1; f <= 10; f++) {
    const w = FLOOR_LORE[f]?.whispers;
    if (!w || w.length !== WHISPER_ROOMS.length || w.some((t) => t.length < 20 || t.length > 110)) ok = false;
  }
  check('1-10. katın her birinde iki fısıltı, 20-110 harf', ok);
  const room = startRun([['a', 'warrior']], true);
  sustain(room);
  const rooms = (room['rooms'] as DungeonRoom[]).filter((r) => !r.isBossRoom);
  const pl = playersOf(room).get('a')!;
  const before = notes().filter((n) => n.kind === 'whisper').length;
  for (let i = 0; i < Math.min(rooms.length, 6); i++) {
    const r = rooms[i];
    pl.state.position.x = r.centerX + 0.5;
    pl.state.position.y = r.centerY + 0.5;
    sustain(room);
    tick(room, 10);
  }
  const ws = notes().filter((n) => n.kind === 'whisper').slice(before);
  check('odalar keşfedildikçe iki fısıltı, sırayla, bir kez', ws.length === 2 && ws[0].line === 0 && ws[1].line === 1 && ws[0].floor === room['currentFloor'],
    ws.map((n) => `${n.floor}:${n.line}`).join(' '));
  room.destroy();
}

// ---------------------------------------------------------------------------
section('Köz Anıları [memory]');
{
  let shape = true;
  const bad: string[] = [];
  for (let f = 1; f <= STORY_FLOORS; f++) {
    const m = LORE.FLOOR_MEMORIES[f];
    if (!m) { shape = false; bad.push(`${f}: yok`); continue; }
    const said = new Set(m.lines.map((l) => l.who));
    if (m.cast[0] === m.cast[1] || !m.cast.every((c) => said.has(c)) || m.lines.some((l) => l.who !== 'hero' && !m.cast.includes(l.who))) { shape = false; bad.push(`${f}: kadro`); }
    if (m.lines[m.lines.length - 1].who !== 'hero' || m.lines.filter((l) => l.who === 'hero').length !== 1) { shape = false; bad.push(`${f}: son söz`); }
    for (const l of m.lines) if (l.text.length > 80 || l.text.includes('**') || l.text.includes('!')) { shape = false; bad.push(`${f}: "${l.text}"`); }
  }
  check('her hikâye katında bir anı: iki kişi konuşur, son söz kahramanın, satır en çok 80 harf', shape, bad.join(' · '));
  check('anı figürlerinin görselleri yerinde', Object.values(LORE.MEMORY_CAST).every((c) => existsSync(join('public/art/cinema', `ch_${c.art}.webp`))));
  check('tüccarın her hikâye katı için ayrı sözü var', new Set(Array.from({ length: STORY_FLOORS }, (_, i) => LORE.merchantLine(i + 1))).size === STORY_FLOORS
    && LORE.merchantLine(STORY_FLOORS + 1) === LORE.MERCHANT_ENDLESS_LINE);

  const room = startRun([['a', 'warrior'], ['b', 'mage']]);
  const memory = () => floorsOf(room).state()?.props.find((p) => p.kind === 'memory');
  const put = (id: string, x: number, y: number): void => { const s = playersOf(room).get(id)!.state; s.position.x = x; s.position.y = y; };
  const start = (room['rooms'] as DungeonRoom[]).find((r) => r.isStartRoom)!;
  const m0 = memory()!;
  check('katta bir köz var, başlangıç odasında değil', !!m0 && m0.status === 'idle'
    && !(m0.x >= start.x && m0.x < start.x + start.width && m0.y >= start.y && m0.y < start.y + start.height));
  const home = (room['rooms'] as DungeonRoom[]).find((r) => m0.x >= r.x && m0.x < r.x + r.width && m0.y >= r.y && m0.y < r.y + r.height)!;
  for (const m of monstersOf(room).values()) m.state.alive = false;
  home.cleared = false;
  put('a', m0.x, m0.y + 1); put('b', start.centerX, start.centerY);
  floorsOf(room)['tickMemory']();
  check('oda temizlenmeden başlamaz', memory()?.status === 'idle');
  home.cleared = true;
  floorsOf(room)['tickMemory']();
  check('temiz odada yaklaşınca başlar, ilk satır', memory()?.status === 'active' && memory()?.line === 0 && memory()?.by === 'a');
  const run = (n: number): void => { for (let i = 0; i < n; i++) floorsOf(room)['tickMemory'](); };
  const lines = LORE.FLOOR_MEMORIES[1].lines;
  const total = lines.reduce((s, l) => s + memoryLineTicks(l.text), 0);
  put('a', start.centerX, start.centerY);
  run(total * 2);
  check('dinleyen uzaklaşınca bekler', memory()?.status === 'active' && memory()?.line === 0);
  put('b', m0.x, m0.y + 1);
  const seen = new Set<number>();
  let guard = 0;
  while (memory()?.status === 'active' && guard++ < total * 2) { run(1); const l = memory()?.line; if (l !== undefined) seen.add(l); }
  check('dönen (başka) oyuncuyla kaldığı yerden sırayla biter', memory()?.status === 'done' && seen.size === lines.length, `satır ${seen.size}/${lines.length}`);
  check('sahne 12-30 saniye', total / 20 >= 12 && total / 20 <= 30, `${(total / 20).toFixed(1)} sn`);
  check('bitince deftere yazılır, bir kez duyurulur', factsOf(room).memories.join() === '1' && notes().filter((n) => n.kind === 'memory').length === 1);
  run(40);
  check('biten anı yeniden başlamaz', memory()?.status === 'done' && factsOf(room).memories.length === 1);
  const cx = applyRunToCodex(emptyCodex(), { runId: 'mem', party: { floors: { ...emptyFloorFacts(), memories: [1, 1, 99] } } } as Pick<RunSummary, 'runId' | 'party'>, true);
  check('Keşif Defteri geçerli katı bir kez alır; eski kayıt boş listeyle açılır', cx.state.memories.join() === '1' && normalizeCodex({ v: 1, pages: ['y_surgu'] }).memories.length === 0);
  room.destroy();
}

// ---------------------------------------------------------------------------
section('Ara sahne filmleri');
{
  const films: Array<[string, CinemaFilm]> = [['önsöz', PROLOGUE_FILM], ['sonsöz', EPILOGUE_FILM], ['tek kişi sonsöz', EPILOGUE_FILM_SOLO], ['Perde II', ACT_FILMS[2]!], ['Perde III', ACT_FILMS[3]!], ['final', FINAL_BOSS_FILM]];
  const heroes = new Set<string>(['warrior', 'mage', 'archer', 'healer', 'rogue', 'alchemist']);
  for (const [name, film] of films) {
    let bad = 0; let missing = 0; let empty = 0;
    for (const shot of film.shots) {
      if (shot.lines.length === 0) empty++;
      if (!existsSync(join('public/art/cinema', `bg_${shot.backdrop}.webp`))) missing++;
      for (const c of shot.cast) {
        if (c === 'party' || c === 'lead') continue;
        if (!existsSync(join('public/art/cinema', `ch_${c === 'gatekeeper' ? 'arin' : c}.webp`))) missing++;
      }
      // Konuşan sahnede durur: anlatıcı, oyuncunun kahramanı (lead/party) ya da kadroda.
      const hasHeroSlot = shot.cast.includes('lead') || shot.cast.includes('party');
      for (const l of shot.lines) {
        if (l.who === 'narrator') continue;
        if (l.who === 'lead') { if (!hasHeroSlot) bad++; continue; }
        if (!shot.cast.includes(l.who) && !(hasHeroSlot && heroes.has(l.who))) bad++;
        if (cinemaPlainText(l.text).length > 110 || /^["“]/.test(cinemaPlainText(l.text))) bad++;
      }
      for (const late of shot.late ?? []) if (!shot.lines.some((l) => l.who === late)) bad++;
    }
    check(`${name}: her satırın konuşanı sahnede, satırlar kısa`, bad === 0, String(bad));
    check(`${name}: bütün arka plan ve karakter görselleri var`, missing === 0, String(missing));
    check(`${name}: boş plan yok, başlık ve alt başlık dolu`, empty === 0 && film.title.length > 0 && film.subtitle.length > 0);

    // Vuruşlar ve vurgu.
    let badBeat = 0; let badTarget = 0; let badEm = 0; let unlit = 0; let fires = 0; let narrLong = 0;
    for (const shot of film.shots) {
      const hasHeroSlot = shot.cast.includes('lead') || shot.cast.includes('party');
      for (const l of shot.lines) {
        const list = cinemaBeats(l);
        if (list.length > 3 || new Set(list).size !== list.length || list.some((b) => !CINEMA_BEATS.includes(b))) badBeat++;
        // Bir satırda tek kamera sarsıntısı: kısa (shake) ya da uzun (rumble).
        if (list.includes('shake') && list.includes('rumble')) badBeat++;
        if (list.includes('fire')) fires++;
        // Alevin hedefi sahnede durur; hedef yalnız alevli satırda yazılır.
        if (l.at) {
          if (!list.includes('fire')) badTarget++;
          const onStage = l.at === 'party' || l.at === 'lead' ? hasHeroSlot : shot.cast.includes(l.at) || (hasHeroSlot && heroes.has(l.at));
          if (!onStage) badTarget++;
        }
        // Vurgu işaretleri çift, boş vurgu yok.
        const marks = l.text.split('**').length - 1;
        if (marks % 2 !== 0 || l.text.includes('****')) badEm++;
        // Biri yanıyorsa ya da yakılmak isteniyorsa alev görünür.
        if (/yan(ıyor|arak)|yaksın|yakıyor/i.test(cinemaPlainText(l.text)) && !list.includes('fire') && !list.includes('ember')) unlit++;
        if (l.who === 'narrator' && cinemaPlainText(l.text).length > 110) narrLong++;
      }
    }
    check(`${name}: vuruşlar tanımlı, satır başına en çok üç ve tek sarsıntı`, badBeat === 0, String(badBeat));
    check(`${name}: alev hedefi sahnede ve yalnız alevli satırda`, badTarget === 0, String(badTarget));
    check(`${name}: vurgu işaretleri (**) çift ve dolu`, badEm === 0, String(badEm));
    check(`${name}: yanan / yakılan satırda alev ya da kor var`, unlit === 0, String(unlit));
    check(`${name}: anlatıcı satırı da kısa (işaretsiz en çok 110)`, narrLong === 0, String(narrLong));
    if (film === PROLOGUE_FILM || film === FINAL_BOSS_FILM || film === EPILOGUE_FILM || film === EPILOGUE_FILM_SOLO) {
      check(`${name}: ateşin el değiştirdiği filmde alev görünür`, fires > 0, String(fires));
    }
  }
  check('vuruş türleri: parlama, sarsıntı, gürleme, yaklaşma, karartma, kor, alev', CINEMA_BEATS.length === 7 && ['flash', 'shake', 'rumble', 'push', 'dark', 'ember', 'fire'].every((b) => (CINEMA_BEATS as readonly string[]).includes(b)));
  check('vurgu işareti ekranda görünmez', cinemaPlainText('Ve **Ateş-i Kadim** sönüyordu.') === 'Ve Ateş-i Kadim sönüyordu.');
  const loreText = JSON.stringify(Object.values(LORE));
  check('anlatıda eski adlar yok (Mor\'Khan, İlk Ateş)', !/Mor'?Khan|İlk Ateş/i.test(loreText));
  check('vurgu işareti yalnız filmlerde (başka ekran işareti çizmez)', JSON.stringify([LORE.FLOOR_LORE, LORE.BOSS_LORE, LORE.MINI_BOSS_LORE, LORE.LORE_PAGES, LORE.ACTS, LORE.PROLOGUE, LORE.EPILOGUE, LORE.EPILOGUE_SOLO, LORE.MERCHANT_LINES, LORE.BOSS_FIGHT_LINES, LORE.BOSS_LAST_STAND_LINES]).indexOf('**') < 0);
  check('her karakterin ad levhası var', (['karanmir', 'morvena', 'selvira', 'priest', 'arin', 'gatekeeper'] as const).every((a) => CINEMA_ACTORS[a].name.length > 0));
  check('perde filmi yalnız perde başlarında (II, III)', !ACT_FILMS[1] && !!ACT_FILMS[2] && !!ACT_FILMS[3]);
  check('final filmi hikâyenin son boss\'u için', STORY_BOSS_BY_FLOOR[STORY_FLOORS] === FINAL_BOSS_TYPE, String(STORY_BOSS_BY_FLOOR[STORY_FLOORS]));
  check('sonsöz tek kişi / takım ayrımı', epilogueFilmFor(true) === EPILOGUE_FILM_SOLO && epilogueFilmFor(false) === EPILOGUE_FILM);
}

finish('floors');
