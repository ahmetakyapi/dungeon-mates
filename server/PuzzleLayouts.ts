// ==========================================================================
// PuzzleLayouts — bulmaca odalarının yerleşimi (kat üretiminde bir kez).
//
// DungeonGenerator bir odayı bulmaca odası seçince buraya sorar:
//   findPlayArea  odanın içinde hepsi zemin olan, merkeze yaslı en büyük
//                 dikdörtgen (kenar halkası kapılar ve yürüme payı için boş kalır)
//   buildPuzzleLayout  türün parçalarını o alana yerleştirir; çözülebilirliği
//                 kurarken sınar (Taş İtme için küçük bir sokoban araması,
//                 Işık Aynası için bütün ayna yönleri denenir)
//
// Bütün rastgelelik verilen `rng`den gelir: Günlük / Haftalık Sefer'de aynı
// tohum aynı odayı kurar. Sonuç düz sayı listeleridir (shared/puzzles.ts →
// PuzzleLayout), ağ paketine olduğu gibi girer.
// ==========================================================================
import {
  PUZZLE_INFO,
  PUZZLE_KIND_WEIGHTS_BY_FLOOR,
  beamHitsCrystal,
  courseLength,
  courseWidth,
  courseX,
  courseY,
  memoryTileX,
  memoryTileY,
  puzzleFits,
  BOULDER_WARN_TICKS,
  BOULDER_SPEED,
  TICK_RATE,
  type DungeonRoom,
  type PuzzleKind,
  type PuzzleLayout,
  type Rng,
  type TileType,
} from '../shared/types';

export type PlayArea = { x: number; y: number; w: number; h: number };

/**
 * Merkezden büyüyen, hepsi düz zemin olan dikdörtgen. Odanın kenar halkası
 * (kapıların durduğu sıra) dışarıda kalır.
 */
export function findPlayArea(tiles: TileType[][], room: DungeonRoom): PlayArea {
  const minX = room.x + 1;
  const minY = room.y + 1;
  const maxX = room.x + room.width - 2;
  const maxY = room.y + room.height - 2;
  let x0 = room.centerX;
  let x1 = room.centerX;
  let y0 = room.centerY;
  let y1 = room.centerY;
  // Ayak gövdenin yarım karo sağ-altında (FOOT_DX/DY): ayaklar bir karonun
  // ortasındayken çarpışma kutusu sol ve üst komşuya da taşar. Alanın her
  // karosunun solu, üstü ve sol üstü de geçilebilir olmalı; yoksa kenardaki
  // taş, mangal ya da karo ancak piksel avıyla basılır.
  const open = (x: number, y: number): boolean => {
    const t = tiles[y]?.[x];
    return t !== undefined && t !== 'wall' && t !== 'void' && t !== 'door_sealed';
  };
  const floor = (x: number, y: number): boolean =>
    tiles[y]?.[x] === 'floor' && open(x, y - 1) && open(x - 1, y) && open(x - 1, y - 1);
  if (!floor(x0, y0)) return { x: x0, y: y0, w: 0, h: 0 };
  const colOk = (x: number): boolean => {
    if (x < minX || x > maxX) return false;
    for (let y = y0; y <= y1; y++) if (!floor(x, y)) return false;
    return true;
  };
  const rowOk = (y: number): boolean => {
    if (y < minY || y > maxY) return false;
    for (let x = x0; x <= x1; x++) if (!floor(x, y)) return false;
    return true;
  };
  let grew = true;
  while (grew) {
    grew = false;
    if (colOk(x0 - 1)) { x0--; grew = true; }
    if (colOk(x1 + 1)) { x1++; grew = true; }
    if (rowOk(y0 - 1)) { y0--; grew = true; }
    if (rowOk(y1 + 1)) { y1++; grew = true; }
  }
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/** Bu katın ağırlık tablosundan, alana sığan türler arasından bir tür. */
export function pickPuzzleKind(themeFloor: number, area: PlayArea, rng: Rng): PuzzleKind | null {
  const table = PUZZLE_KIND_WEIGHTS_BY_FLOOR[themeFloor] ?? PUZZLE_KIND_WEIGHTS_BY_FLOOR[1];
  let total = 0;
  for (const [kind, w] of table) if (puzzleFits(kind, area.w, area.h)) total += w;
  if (total <= 0) return null;
  let roll = rng() * total;
  for (const [kind, w] of table) {
    if (!puzzleFits(kind, area.w, area.h)) continue;
    roll -= w;
    if (roll <= 0) return kind;
  }
  for (const [kind] of table) if (puzzleFits(kind, area.w, area.h)) return kind;
  return null;
}

/** Bir türün herhangi bir alana sığıp sığmadığı (DM_ROOM ile zorlanan oda için). */
export function anyKindFits(area: PlayArea): boolean {
  for (const kind of Object.keys(PUZZLE_INFO) as PuzzleKind[]) if (puzzleFits(kind, area.w, area.h)) return true;
  return false;
}

const randInt = (rng: Rng, min: number, max: number): number => min + Math.floor(rng() * (max - min + 1));

function shuffle<T>(rng: Rng, a: T[]): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}

/**
 * Yerleşimi kurar. Alan türe yetmiyorsa ya da (çok nadiren) çözülebilir bir
 * düzen bulunamazsa null döner; üretici o zaman odayı düz bırakır.
 */
/** Başlangıç taşının en yakın kapı karosuna en az uzaklığı (Chebyshev). */
const START_DOOR_GAP = 3;

export function buildPuzzleLayout(
  kind: PuzzleKind, area: PlayArea, room: DungeonRoom, rng: Rng, themeFloor: number,
  doors: readonly number[] = [],
): PuzzleLayout | null {
  if (!puzzleFits(kind, area.w, area.h)) return null;
  const l: PuzzleLayout = {
    kind,
    ax: area.x, ay: area.y, aw: area.w, ah: area.h,
    axis: area.w >= area.h ? 0 : 1,
    dir: rng() < 0.5 ? 1 : -1,
    sx: 0, sy: 0, cx: 0, cy: 0, gx: -1, gy: -1,
    seed: Math.floor(rng() * 0x7fffffff),
    rx: room.x, ry: room.y, rw: room.width, rh: room.height,
  };
  const L = courseLength(l);
  const S = courseWidth(l);
  const mid = Math.floor(S / 2);
  const at = (u: number, v: number): [number, number] => [courseX(l, u, v), courseY(l, u, v)];
  // Başlangıç taşı bir kapının giriş şeridinde durmasın: içeri adım atan oyuncu
  // odayı farkında olmadan başlatırdı. Taraf yazı-turadan gelir; o taraf bir
  // kapıya yakın, öteki değilse parkur ters çevrilir (rng tüketimi aynı kalır).
  const doorGap = (x: number, y: number): number => {
    let best = Infinity;
    for (let i = 0; i < doors.length; i += 2) best = Math.min(best, Math.max(Math.abs(doors[i] - x), Math.abs(doors[i + 1] - y)));
    return best;
  };
  const gapHere = doorGap(...at(0, mid));
  if (gapHere < START_DOOR_GAP) {
    l.dir = l.dir === 1 ? -1 : 1;
    if (doorGap(...at(0, mid)) <= gapHere) l.dir = l.dir === 1 ? -1 : 1;
  }
  [l.sx, l.sy] = at(0, mid);
  const timing = PUZZLE_INFO[kind].family === 'timing';
  if (timing) {
    [l.gx, l.gy] = at(L - 1, mid);
    [l.cx, l.cy] = at(L - 1, mid + 1 < S ? mid + 1 : mid - 1);
  } else {
    [l.cx, l.cy] = at(L - 1, mid);
  }

  let built = false;
  switch (kind) {
    case 'plates': built = buildPlates(l, rng); break;
    case 'blocks': built = buildBlocks(l, rng); break;
    case 'braziers': built = buildBraziers(l, rng); break;
    case 'mirror': built = buildMirror(l, rng); break;
    case 'memory': built = buildMemory(l, rng, themeFloor); break;
    case 'spikes': built = buildSpikes(l, rng, themeFloor); break;
    case 'flames': built = buildFlames(l, themeFloor); break;
    case 'boulders': built = buildBoulders(l, rng, themeFloor); break;
    case 'collapse': built = buildCollapse(l, rng, themeFloor); break;
    case 'turret': built = true; break;
    default: built = false;
  }
  if (!built) return null;
  // İki uç da bir kapıya yakınsa taş başlangıç sırasında yana kayar (Çöken
  // Zemin hariç: deliksiz yol taştan başlar). Parçaların karosuna konmaz.
  if (kind !== 'collapse' && doorGap(l.sx, l.sy) < START_DOOR_GAP) {
    const taken = occupiedTiles(l);
    let bx = l.sx;
    let by = l.sy;
    let bestGap = doorGap(l.sx, l.sy);
    for (let v = 0; v < S; v++) {
      const [x, y] = at(0, v);
      if (taken.has(y * 4096 + x)) continue;
      const g = doorGap(x, y);
      if (g > bestGap) { bestGap = g; bx = x; by = y; }
    }
    const ox = l.sx;
    const oy = l.sy;
    l.sx = bx;
    l.sy = by;
    if (kind === 'blocks' && solveBlocks(l) === null) { l.sx = ox; l.sy = oy; }
  }
  // Hâlâ bir kapının hemen önündeyse (dar, iki ucu kapılı oda) bu oda olmaz:
  // içeri giren taşa basmadan geçemezdi. Üretici sıradaki odayı dener.
  if (doorGap(l.sx, l.sy) < START_DOOR_GAP) return null;
  return l;
}

/** Bir düzenin parçalarının durduğu karolar (y * 4096 + x). */
function occupiedTiles(l: PuzzleLayout): Set<number> {
  const out = new Set<number>();
  const add = (x: number, y: number): void => { out.add(y * 4096 + x); };
  add(l.cx, l.cy);
  if (l.gx >= 0) add(l.gx, l.gy);
  const pairs = (a: readonly number[] | undefined): void => { if (a) for (let i = 0; i + 1 < a.length; i += 2) add(a[i], a[i + 1]); };
  if (l.kind !== 'spikes' && l.kind !== 'boulders') pairs(l.pts);
  if (l.kind === 'blocks') pairs(l.aux);
  if (l.kind === 'mirror' && l.beam) { add(l.beam[0], l.beam[1]); add(l.beam[3], l.beam[4]); }
  if (l.kind === 'memory' && l.grid) for (let i = 0; i < l.grid[2] * l.grid[3]; i++) add(memoryTileX(l, i), memoryTileY(l, i));
  return out;
}

// --- Bulmaca türleri ----------------------------------------------------

function buildPlates(l: PuzzleLayout, rng: Rng): boolean {
  const L = courseLength(l);
  const S = courseWidth(l);
  const flip = rng() < 0.5;
  const v0 = flip ? S - 1 : 0;
  const v1 = flip ? 0 : S - 1;
  // Birbirinden uzak iki taş, üçüncüsü ortada karşı kenarda: iki kişi aynı anda
  // ikisine basamaz, yalnız kalan koşarak yetişir.
  const pts = [
    courseX(l, 1, v0), courseY(l, 1, v0),
    courseX(l, L - 2, v1), courseY(l, L - 2, v1),
    courseX(l, Math.floor(L / 2), v1), courseY(l, Math.floor(L / 2), v1),
  ];
  // Ortadaki taş ikinciyle çakışmasın (çok kısa parkurda).
  if (pts[4] === pts[2] && pts[5] === pts[3]) {
    pts[4] = courseX(l, Math.floor(L / 2), v0);
    pts[5] = courseY(l, Math.floor(L / 2), v0);
  }
  l.pts = pts;
  return true;
}

/**
 * İki blok, iki işaret. Her blok işaretinden 2-3 karo geride, düz bir itişle
 * yerine gider; ardından küçük bir sokoban araması bütünün çözülebildiğini
 * (bir bloğun ötekinin yolunu kapatmadığını) doğrular.
 */
function buildBlocks(l: PuzzleLayout, rng: Rng): boolean {
  const L = courseLength(l);
  const S = courseWidth(l);
  const D: ReadonlyArray<readonly [number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (let attempt = 0; attempt < 60; attempt++) {
    const used = new Set<string>();
    const key = (u: number, v: number): string => `${u},${v}`;
    used.add(key(0, Math.floor(S / 2)));
    used.add(key(L - 1, Math.floor(S / 2)));
    const targets: number[] = [];
    const blocks: number[] = [];
    let ok = true;
    for (let b = 0; b < 2 && ok; b++) {
      let placed = false;
      for (let t = 0; t < 30 && !placed; t++) {
        const tu = randInt(rng, 1, L - 2);
        const tv = randInt(rng, 0, S - 1);
        const [du, dv] = D[Math.floor(rng() * 4)];
        const k = randInt(rng, 2, 3);
        const bu = tu - du * k;
        const bv = tv - dv * k;
        const su = bu - du; // itenin durduğu yer
        const sv = bv - dv;
        // Blok kenara yapışmasın: kenarda duran blok bir daha çekilemez.
        if (bu < 1 || bu > L - 2 || bv < 1 || bv > S - 2) continue;
        if (su < 0 || su > L - 1 || sv < 0 || sv > S - 1) continue;
        const cells: Array<[number, number]> = [[su, sv]];
        for (let i = 0; i <= k; i++) cells.push([bu + du * i, bv + dv * i]);
        if (cells.some(([u, v]) => used.has(key(u, v)))) continue;
        for (const [u, v] of cells) used.add(key(u, v));
        targets.push(courseX(l, tu, tv), courseY(l, tu, tv));
        blocks.push(courseX(l, bu, bv), courseY(l, bu, bv));
        placed = true;
      }
      if (!placed) ok = false;
    }
    if (!ok) continue;
    l.pts = targets;
    l.aux = blocks;
    if (solveBlocks(l) !== null) return true;
  }
  return false;
}

/**
 * Taş İtme için genişlik öncelikli arama: oyuncu alanın içinde yürür, bir
 * bloğa yürüyünce onu bir karo iter (öteki karo boş ve alanın içindeyse).
 * Sandığın karosu bloğa kapalıdır. Çözüm varsa itiş sayısını, yoksa null döner.
 * check:puzzles aynı fonksiyonu kullanır.
 */
export function solveBlocks(l: PuzzleLayout, cap = 250_000): number | null {
  const pts = l.pts ?? [];
  const start = l.aux ?? [];
  const W = l.aw;
  const H = l.ah;
  const idx = (x: number, y: number): number => (y - l.ay) * W + (x - l.ax);
  const N = W * H;
  const chest = idx(l.cx, l.cy);
  const t0 = idx(pts[0], pts[1]);
  const t1 = idx(pts[2], pts[3]);
  const encode = (p: number, a: number, b: number): number => {
    const lo = a < b ? a : b;
    const hi = a < b ? b : a;
    return (p * N + lo) * N + hi;
  };
  const p0 = idx(l.sx, l.sy);
  const b0 = idx(start[0], start[1]);
  const b1 = idx(start[2], start[3]);
  const seen = new Map<number, number>();
  const queue: Array<[number, number, number, number]> = [[p0, b0, b1, 0]];
  seen.set(encode(p0, b0, b1), 0);
  const dx = [1, -1, 0, 0];
  const dy = [0, 0, 1, -1];
  for (let head = 0; head < queue.length; head++) {
    const [p, a, b, pushes] = queue[head];
    if ((a === t0 && b === t1) || (a === t1 && b === t0)) return pushes;
    if (seen.size > cap) return null;
    const px = p % W;
    const py = (p - px) / W;
    for (let d = 0; d < 4; d++) {
      const nx = px + dx[d];
      const ny = py + dy[d];
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const n = ny * W + nx;
      let na = a;
      let nb = b;
      let push = 0;
      if (n === a || n === b) {
        const fx = nx + dx[d];
        const fy = ny + dy[d];
        if (fx < 0 || fy < 0 || fx >= W || fy >= H) continue;
        const f = fy * W + fx;
        if (f === a || f === b || f === chest) continue;
        if (n === a) na = f; else nb = f;
        push = 1;
      }
      const k = encode(n, na, nb);
      if (seen.has(k)) continue;
      seen.set(k, 0);
      queue.push([n, na, nb, pushes + push]);
    }
  }
  return null;
}

function buildBraziers(l: PuzzleLayout, rng: Rng): boolean {
  const L = courseLength(l);
  const S = courseWidth(l);
  const four = L >= 7 && S >= 6;
  const spots: Array<[number, number]> = [[1, 0], [L - 2, S - 1], [L - 2, 0], [1, S - 1]];
  const use = four ? spots : spots.slice(0, 3);
  const pts: number[] = [];
  for (const [u, v] of use) pts.push(courseX(l, u, v), courseY(l, u, v));
  const runes = shuffle(rng, [0, 1, 2, 3, 4, 5]).slice(0, use.length);
  const order = shuffle(rng, use.map((_, i) => i));
  l.pts = pts;
  l.aux = runes;
  l.order = order;
  return true;
}

/**
 * Işık Aynası: yayıcı bir köşeden parkur boyunca ışık verir. Işın birinci
 * aynada kesite döner, ikincide yeniden parkur boyunca kristale gider. Yanlış
 * yöndeki ikinci ayna ışını bir tuzak aynaya yollar. Bütün yön birleşimleri
 * denenir: en az biri çözmeli, başlangıç yönleri çözmemeli.
 */
function buildMirror(l: PuzzleLayout, rng: Rng): boolean {
  const L = courseLength(l);
  const S = courseWidth(l);
  const dirOf = (du: number, dv: number): number => {
    // Parkur birimini mutlak yöne çevir (0 sağ, 1 aşağı, 2 sol, 3 yukarı).
    const x = courseX(l, du, dv) - courseX(l, 0, 0);
    const y = courseY(l, du, dv) - courseY(l, 0, 0);
    return x > 0 ? 0 : y > 0 ? 1 : x < 0 ? 2 : 3;
  };
  for (let attempt = 0; attempt < 40; attempt++) {
    const ev = rng() < 0.5 ? 0 : S - 1; // yayıcının kenarı
    const tv = ev === 0 ? 1 : -1;       // ışının döneceği yön (kesit boyunca içeri)
    const m1u = randInt(rng, 2, L - 3);
    const span = randInt(rng, 2, S - 2);
    const m2v = ev + tv * span;
    if (m2v < 0 || m2v > S - 1) continue;
    const crystalU = L - 1;
    if (m2v === Math.floor(S / 2) && crystalU === L - 1) {
      // Sandığın karosu; kristal bir yukarı/aşağı kayar.
      continue;
    }
    // Tuzak: ikinci aynadan geri (başlangıca doğru) giden hat üstünde.
    const du = randInt(rng, 1, m1u - 1);
    const decoy: [number, number] = [du, m2v];
    const mirrors: Array<[number, number]> = [[m1u, ev], [m1u, m2v], decoy];
    // Dördüncü ayna büyük odada: ilk hattın ötesinde, kesitin öbür yanında.
    if (L >= 10 && S >= 7) {
      const extraU = randInt(rng, m1u + 1, L - 2);
      const extraV = ev === 0 ? S - 1 : 0;
      mirrors.push([extraU, extraV]);
    }
    const pts: number[] = [];
    const occupied = new Set<string>();
    let clash = false;
    for (const [u, v] of mirrors) {
      const k = `${u},${v}`;
      if (occupied.has(k) || (u === 0 && v === Math.floor(S / 2))) clash = true;
      occupied.add(k);
      pts.push(courseX(l, u, v), courseY(l, u, v));
    }
    if (clash || occupied.has(`${crystalU},${m2v}`) || occupied.has(`0,${ev}`)) continue;
    l.pts = pts;
    l.beam = [courseX(l, 0, ev), courseY(l, 0, ev), dirOf(1, 0), courseX(l, crystalU, m2v), courseY(l, crystalU, m2v), 0];
    // Başlangıç taşı yayıcıyla çakışmasın.
    if (l.beam[0] === l.sx && l.beam[1] === l.sy) continue;
    const n = mirrors.length;
    const solutions: number[] = [];
    for (let mask = 0; mask < 1 << n; mask++) if (beamHitsCrystal(l, mask)) solutions.push(mask);
    if (solutions.length === 0 || solutions.length > (1 << n) / 4) continue;
    // Başlangıç: tercihen hiçbir çözüme bir çevirme uzaklıkta olmayan, yoksa
    // yalnız çözüm olmayan bir birleşim.
    const far: number[] = [];
    const wrong: number[] = [];
    for (let mask = 0; mask < 1 << n; mask++) {
      if (solutions.includes(mask)) continue;
      wrong.push(mask);
      let nearOne = false;
      for (const sol of solutions) {
        let diff = mask ^ sol;
        let bits = 0;
        while (diff) { bits += diff & 1; diff >>= 1; }
        if (bits < 2) nearOne = true;
      }
      if (!nearOne) far.push(mask);
    }
    const candidates = far.length > 0 ? far : wrong;
    if (candidates.length === 0) continue;
    l.beam[5] = candidates[Math.floor(rng() * candidates.length)];
    l.aux = [solutions[0]];
    return true;
  }
  return false;
}

function buildMemory(l: PuzzleLayout, rng: Rng, themeFloor: number): boolean {
  const cols = 3;
  const rows = 3;
  const step = 2;
  const spanX = (cols - 1) * step + 1;
  const spanY = (rows - 1) * step + 1;
  // Izgara alanın ortasında; başlangıç ve sandık parkurun iki ucunda dışarıda kalır.
  const L = courseLength(l);
  const S = courseWidth(l);
  const spanU = l.axis === 0 ? spanX : spanY;
  const spanV = l.axis === 0 ? spanY : spanX;
  if (spanU > L - 2 || spanV > S) return false;
  const u0 = 1 + Math.floor((L - 2 - spanU) / 2);
  const v0 = Math.floor((S - spanV) / 2);
  // Izgaranın sol üst köşesi (mutlak): iki uçtan küçük olanı.
  const xa = courseX(l, u0, v0);
  const xb = courseX(l, u0 + spanU - 1, v0 + spanV - 1);
  const ya = courseY(l, u0, v0);
  const yb = courseY(l, u0 + spanU - 1, v0 + spanV - 1);
  const len = 4 + (themeFloor >= 6 ? 1 : 0) + (rng() < 0.25 ? 1 : 0);
  l.grid = [Math.min(xa, xb), Math.min(ya, yb), cols, rows, step, len];
  return true;
}

// --- Zamanlama türleri --------------------------------------------------

function buildSpikes(l: PuzzleLayout, rng: Rng, themeFloor: number): boolean {
  const L = courseLength(l);
  // İkişer diken sırası, aralarında bir güvenli sıra. Başlangıç ve kolun iki
  // sırası her zaman güvenli.
  const period = Math.max(28, 38 - Math.floor(themeFloor * 0.8));
  const strips: number[] = [];
  const phases: number[] = [];
  let group = 0;
  let groupPhase = Math.floor(rng() * period);
  for (let u = 2; u <= L - 3; u++) {
    const inGroup = (u - 2) % 3;
    if (inGroup === 2) {
      group++;
      // Her grup bir öncekinden ritmin bir kesri kadar sonra kalkar: dalga gibi.
      groupPhase = (groupPhase + Math.floor(period / 3) + Math.floor(rng() * 6)) % period;
      continue;
    }
    strips.push(u);
    phases.push(groupPhase);
  }
  if (strips.length === 0) return false;
  l.strips = strips;
  l.phases = phases;
  l.period = period;
  return group >= 0;
}

function buildFlames(l: PuzzleLayout, themeFloor: number): boolean {
  // Kollar odanın bütün dikdörtgenini süpürür: köşeden dolanıp geçilemez.
  const px = l.ax + Math.floor(l.aw / 2) + 0.5;
  const py = l.ay + Math.floor(l.ah / 2) + 0.5;
  let reach = 0;
  for (const [x, y] of [[l.rx, l.ry], [l.rx + l.rw, l.ry], [l.rx, l.ry + l.rh], [l.rx + l.rw, l.ry + l.rh]]) {
    reach = Math.max(reach, Math.hypot(x - px, y - py));
  }
  l.armLen = Math.ceil(reach * 10) / 10;
  l.arms = themeFloor >= 7 ? 3 : 2;
  // Daha çok kol, biraz daha yavaş tur: bir noktanın üstünden geçme aralığı ~2,3 sn kalır.
  l.period = l.arms === 3 ? 150 : 100;
  return true;
}

/**
 * Kaya Yağmuru: odanın satır ve sütunlarından kayalar yuvarlanır. Aynı anda
 * en çok iki kaya hatta olur, aynı hat art arda seçilmez; check:puzzles ileriye
 * bakan bir kaçışla her yerleşimin hasarsız geçilebildiğini sınar.
 */
function buildBoulders(l: PuzzleLayout, rng: Rng, themeFloor: number): boolean {
  const duration = PUZZLE_INFO.boulders.limitSec * TICK_RATE;
  const rolls: number[] = [];
  let t = 20;
  let lastAxis = -1;
  let lastLane = -1;
  const gap0 = Math.max(16, 30 - themeFloor);
  while (t < duration - 10) {
    const axis = rng() < 0.5 ? 0 : 1;
    // Hat oyun alanının bir satırı (yatay kaya) ya da sütunu (dikey kaya).
    const lane = axis === 0 ? randInt(rng, l.ay, l.ay + l.ah - 1) : randInt(rng, l.ax, l.ax + l.aw - 1);
    if (axis === lastAxis && Math.abs(lane - lastLane) <= 1) continue;
    const dir = rng() < 0.5 ? 1 : -1;
    rolls.push(t, axis, lane, dir);
    lastAxis = axis;
    lastLane = lane;
    const travel = ((axis === 0 ? l.rw : l.rh) + 2) / BOULDER_SPEED;
    // Bir sonraki kaya, bu kayanın yolunun yarısı bitmeden gelmez: hatta en çok iki kaya.
    t += Math.max(gap0, Math.floor((BOULDER_WARN_TICKS + travel) * 0.5)) + randInt(rng, 0, 8);
  }
  l.rolls = rolls;
  return rolls.length > 0;
}

/**
 * Çöken Zemin: baştan açık delikler. Önce başlangıçtan kola uzanan, her adımda
 * bir ileri giden kıvrımlı bir yol seçilir; delikler yalnız o yolun dışına açılır.
 */
function buildCollapse(l: PuzzleLayout, rng: Rng, themeFloor: number): boolean {
  const L = courseLength(l);
  const S = courseWidth(l);
  const keep = new Set<string>();
  let v = Math.floor(S / 2);
  for (let u = 0; u < L; u++) {
    keep.add(`${u},${v}`);
    if (u >= 1 && u < L - 2 && rng() < 0.6) {
      const nv = Math.max(0, Math.min(S - 1, v + (rng() < 0.5 ? -1 : 1)));
      keep.add(`${u},${nv}`);
      v = nv;
    }
  }
  keep.add(`${L - 1},${Math.floor(S / 2)}`);
  keep.add(`${L - 2},${Math.floor(S / 2)}`);
  keep.add(`${L - 1},${courseWidth(l) > 1 ? (Math.floor(S / 2) + 1 < S ? Math.floor(S / 2) + 1 : Math.floor(S / 2) - 1) : 0}`);
  const holes: number[] = [];
  const density = 0.18 + Math.min(0.08, themeFloor * 0.01);
  for (let u = 2; u <= L - 3; u++) {
    for (let vv = 0; vv < S; vv++) {
      if (keep.has(`${u},${vv}`)) continue;
      if (rng() < density) holes.push(courseX(l, u, vv), courseY(l, u, vv));
    }
  }
  l.pts = holes;
  l.period = Math.max(7, 10 - Math.floor(themeFloor / 3));
  return true;
}
