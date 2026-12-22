// ==========================================
// Dungeon Mates — [floor-life] zeminin yaşayan katmanı
//
// Oda pişmiş taştır; burada kıpırdayan üç şey var: duvar diplerinde ve odanın içinde salınan bitkiler
// (kökü sabit, tepesi oynar; kahraman yanından geçince yana yatar, sonra doğrulur), havada süzülen ışıltılar
// (Yüzey ateş böceği, Derinlikler spor, Ateşin Kalbi kor) ve yaklaşınca duvara kaçıp kaybolan küçük canlılar.
//
// Yalnız görüntü: yer tohumdan gelir (her istemci aynı odayı görür), çarpışma yok, telegrafların ve
// varlıkların ALTINDA çizilir. Kat başında bir kez kurulur; karede bellek ayrılmaz.
// ==========================================
import type { DungeonRoom, GameState, PlayerState, TileType } from '../../../shared/types';
import { TILE_SIZE } from '../../../shared/types';
import type { Decor } from './Decor';
import { softLight } from './Lighting';
import { tileHash } from './SpriteRenderer';

const T = TILE_SIZE;
const TAU = Math.PI * 2;
/** Pişirme yoğunluğu: bitki boyu ~14 mantıksal piksel, yakın planda 5-6 kat büyür. */
const HD = 6;
const MAX_PLANTS = 420;
const MAX_MOTES = 160;
const MAX_CRITTERS = 24;

/** Bitki boyu (mantıksal piksel): tuval genişliği, yüksekliği; kök alt ortada. */
const PLANT_W = 18;
const PLANT_H = 18;
const VARIANTS = 4;
/** Duvar dibi karosunda ve oda içinde bitki öbeği olasılığı (perde 0/1/2). */
const EDGE_RATE = [0.42, 0.34, 0.22] as const;
const OPEN_RATE = [0.035, 0.022, 0.012] as const;
/** Kahramanın bitkiyi yatırdığı uzaklık ve en büyük yatış (yana kayma / boy). */
const PUSH_R = 13;
const PUSH_LEAN = 0.85;
/** Yatış ve doğrulma hızı (1/sn). */
const LEAN_IN = 16;
const LEAN_OUT = 3.2;

/** Küçük canlı: bu uzaklıkta ürker, bu kadar sürede kaçıp kaybolur. */
const SCARE_R = 42;
const FLEE_S = 0.95;
const FLEE_SPEED = 92;
/** Kayboluştan sonra bu kadar geçince (ve kimse yakında değilken) geri çıkar. */
const RETURN_S = 14;

const MOTE_COLORS = ['#e8ff8a', '#7ff5e0', '#ffa04a'] as const;

type Paint = (g: CanvasRenderingContext2D, rnd: () => number) => void;

function rng(seed: number): () => number {
  let s = (seed >>> 0) || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

/** Kökten yukarı daralan, yana kıvrılan bir yaprak. */
function blade(g: CanvasRenderingContext2D, x: number, h: number, lean: number, w: number, dark: string, light: string): void {
  const y = PLANT_H - 1;
  const tx = x + lean, ty = y - h;
  g.fillStyle = dark;
  g.beginPath();
  g.moveTo(x - w / 2, y);
  g.quadraticCurveTo(x - w / 2 + lean * 0.15, y - h * 0.6, tx, ty);
  g.quadraticCurveTo(x + w / 2 + lean * 0.3, y - h * 0.5, x + w / 2, y);
  g.closePath();
  g.fill();
  g.strokeStyle = light;
  g.lineWidth = 0.35;
  g.beginPath();
  g.moveTo(x - w * 0.1, y - h * 0.15);
  g.quadraticCurveTo(x + lean * 0.12, y - h * 0.6, tx, ty + 0.4);
  g.stroke();
}

const grass = (dark: string, light: string, tip: string | null): Paint => (g, rnd) => {
  const n = 7 + Math.floor(rnd() * 4);
  for (let i = 0; i < n; i++) {
    const k = i / (n - 1) - 0.5;
    const h = (1 - Math.abs(k) * 0.9) * (8 + rnd() * 6);
    blade(g, PLANT_W / 2 + k * 7, h, k * 7 + (rnd() - 0.5) * 2.4, 1.5 + rnd() * 0.5, dark, light);
    if (tip && rnd() < 0.3) {
      g.fillStyle = tip;
      g.beginPath();
      g.arc(PLANT_W / 2 + k * 7 + k * 7, PLANT_H - 1 - h, 0.9, 0, TAU);
      g.fill();
    }
  }
};

/** Eğrelti: ortadan iki yana açılan dişli kollar. */
const fern = (dark: string, light: string): Paint => (g, rnd) => {
  const n = 5;
  for (let i = 0; i < n; i++) {
    const k = i / (n - 1) - 0.5;
    const h = (1 - Math.abs(k) * 0.55) * (10 + rnd() * 4);
    const lean = k * 13;
    const x0 = PLANT_W / 2 + k * 2, y0 = PLANT_H - 1;
    for (let s = 1; s <= 8; s++) {
      const u = s / 8;
      const px = x0 + lean * u * u, py = y0 - h * u;
      const r = 1.9 * (1 - u * 0.75);
      g.fillStyle = s % 2 ? dark : light;
      g.beginPath();
      g.ellipse(px - r * 0.8, py + 0.3, r, r * 0.42, 0.5, 0, TAU);
      g.ellipse(px + r * 0.8, py + 0.3, r, r * 0.42, -0.5, 0, TAU);
      g.fill();
    }
    g.strokeStyle = dark; g.lineWidth = 0.5;
    g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(x0 + lean * 0.2, y0 - h * 0.6, x0 + lean, y0 - h); g.stroke();
  }
};

/** İnce saplı küçük mantarlar; şapkanın altı ışıldar. */
const shrooms = (cap: string, capHi: string, glow: string): Paint => (g, rnd) => {
  const n = 3 + Math.floor(rnd() * 2);
  for (let i = 0; i < n; i++) {
    const x = PLANT_W / 2 + (i - (n - 1) / 2) * 4 + (rnd() - 0.5), y = PLANT_H - 1;
    const h = 5 + rnd() * 6, lean = (rnd() - 0.5) * 2, r = 1.8 + rnd() * 1.2;
    g.strokeStyle = '#d8e4d8'; g.lineWidth = 0.9;
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x, y - h * 0.6, x + lean, y - h); g.stroke();
    g.fillStyle = glow;
    g.beginPath(); g.ellipse(x + lean, y - h + 0.2, r, r * 0.45, 0, 0, TAU); g.fill();
    g.fillStyle = cap;
    g.beginPath(); g.ellipse(x + lean, y - h, r, r * 0.95, 0, Math.PI, TAU); g.fill();
    g.fillStyle = capHi;
    g.beginPath(); g.ellipse(x + lean - r * 0.3, y - h - r * 0.45, r * 0.35, r * 0.2, -0.4, 0, TAU); g.fill();
  }
};

/** Kömürleşmiş dallar, uçlarında sönmemiş kor. */
const charred: Paint = (g, rnd) => {
  const n = 4 + Math.floor(rnd() * 2);
  g.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const k = i / (n - 1) - 0.5;
    const x = PLANT_W / 2 + k * 5, y = PLANT_H - 1, h = 7 + rnd() * 6, lean = k * 8 + (rnd() - 0.5) * 2;
    g.strokeStyle = '#2b1f1f'; g.lineWidth = 0.9;
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x, y - h * 0.6, x + lean, y - h);
    g.moveTo(x + lean * 0.35, y - h * 0.55); g.lineTo(x + lean * 0.35 - 2, y - h * 0.82);
    g.stroke();
    g.fillStyle = '#ff8a3a';
    g.beginPath(); g.arc(x + lean, y - h, 0.75, 0, TAU); g.fill();
    g.fillStyle = '#ffe0a0';
    g.beginPath(); g.arc(x + lean, y - h, 0.32, 0, TAU); g.fill();
  }
};

/** Perde başına iki tür (yaygın, seyrek). */
const PAINTS: ReadonlyArray<readonly [Paint, Paint]> = [
  [grass('#4d7a33', '#a4d468', '#f4e79a'), fern('#3d6b3a', '#7fb45c')],
  [shrooms('#2f8f8a', '#b8fff0', '#7ff5e0'), grass('#2f5f6a', '#7fc4c8', null)],
  [charred, grass('#5a3026', '#c8663a', '#ffb060')],
];

const plantSprites = new Map<number, HTMLCanvasElement>();
function plantSprite(act: number, kind: number, variant: number): HTMLCanvasElement | null {
  const key = act * 100 + kind * 10 + variant;
  const hit = plantSprites.get(key);
  if (hit) return hit;
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = PLANT_W * HD; c.height = PLANT_H * HD;
  const g = c.getContext('2d');
  if (!g) return null;
  g.scale(HD, HD);
  g.lineJoin = 'round';
  PAINTS[act][kind](g, rng(key * 7919 + 13));
  plantSprites.set(key, c);
  return c;
}

/** Küçük canlı, sağa bakar; perde 0 fare, 1 kın kanatlı böcek, 2 kor semenderi. İki adım karesi. */
const critterSprites = new Map<number, HTMLCanvasElement>();
const CRIT_W = 14;
const CRIT_H = 9;
function critterSprite(act: number, step: number): HTMLCanvasElement | null {
  const key = act * 2 + step;
  const hit = critterSprites.get(key);
  if (hit) return hit;
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = CRIT_W * HD; c.height = CRIT_H * HD;
  const g = c.getContext('2d');
  if (!g) return null;
  g.scale(HD, HD);
  g.lineCap = 'round';
  const s = step ? 1 : -1;
  g.fillStyle = 'rgba(0,0,0,0.3)';
  g.beginPath(); g.ellipse(7, 7.6, 4.2, 1, 0, 0, TAU); g.fill();
  if (act === 0) {
    g.strokeStyle = '#c78f86'; g.lineWidth = 0.6;
    g.beginPath(); g.moveTo(3.6, 6); g.quadraticCurveTo(1.6, 6.6 + s * 0.4, 0.8, 4.8); g.stroke();
    g.strokeStyle = '#6b5a50'; g.lineWidth = 0.8;
    g.beginPath(); g.moveTo(5, 7); g.lineTo(5 + s * 0.7, 8); g.moveTo(8.4, 7); g.lineTo(8.4 - s * 0.7, 8); g.stroke();
    g.fillStyle = '#8f7b6c';
    g.beginPath(); g.ellipse(6.4, 5.8, 3.3, 2.1, 0, 0, TAU); g.fill();
    g.beginPath(); g.ellipse(9.8, 5.9, 1.9, 1.4, 0.15, 0, TAU); g.fill();
    g.fillStyle = '#b6a08e';
    g.beginPath(); g.ellipse(6, 4.9, 2, 0.8, -0.1, 0, TAU); g.fill();
    g.fillStyle = '#d6a29a';
    g.beginPath(); g.arc(9.1, 4.4, 0.95, 0, TAU); g.fill();
    g.beginPath(); g.arc(11.7, 6, 0.4, 0, TAU); g.fill();
    g.fillStyle = '#1b1412';
    g.beginPath(); g.arc(10.5, 5.5, 0.36, 0, TAU); g.fill();
  } else if (act === 1) {
    g.strokeStyle = '#0f2a30'; g.lineWidth = 0.6;
    g.beginPath();
    for (let i = 0; i < 3; i++) { const x = 5 + i * 1.8; g.moveTo(x, 6.4); g.lineTo(x + (i % 2 ? s : -s) * 0.9, 8); }
    g.moveTo(10, 5); g.lineTo(12, 3.8 + s * 0.3);
    g.stroke();
    g.fillStyle = '#1f6f78';
    g.beginPath(); g.ellipse(6.6, 5.6, 3.3, 2.2, 0, 0, TAU); g.fill();
    g.fillStyle = '#7ff5e0';
    g.beginPath(); g.ellipse(5.8, 4.8, 1.6, 0.6, -0.2, 0, TAU); g.fill();
    g.fillStyle = '#123c44';
    g.beginPath(); g.arc(9.8, 5.9, 1.3, 0, TAU); g.fill();
  } else {
    g.strokeStyle = '#a53a1e'; g.lineWidth = 1.3;
    g.beginPath(); g.moveTo(5, 6); g.quadraticCurveTo(2.8, 6 + s, 0.9, 5); g.stroke();
    g.lineWidth = 0.8;
    g.beginPath(); g.moveTo(5.6, 6.4); g.lineTo(5.6 - s * 0.9, 8); g.moveTo(8.8, 6.4); g.lineTo(8.8 + s * 0.9, 8); g.stroke();
    g.fillStyle = '#c94a22';
    g.beginPath(); g.ellipse(7.2, 5.8, 3.1, 1.5, 0, 0, TAU); g.fill();
    g.beginPath(); g.ellipse(11, 5.6, 1.8, 1.2, 0, 0, TAU); g.fill();
    g.fillStyle = '#ffc46a';
    for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(5.6 + i * 1.7, 5.1, 0.42, 0, TAU); g.fill(); }
    g.fillStyle = '#1b0a06';
    g.beginPath(); g.arc(11.6, 5.2, 0.32, 0, TAU); g.fill();
  }
  critterSprites.set(key, c);
  return c;
}

export class FloorLife {
  private key = 0;
  private act = 0;
  private plants = 0;
  private readonly pX = new Float32Array(MAX_PLANTS);
  private readonly pY = new Float32Array(MAX_PLANTS);
  private readonly pScale = new Float32Array(MAX_PLANTS);
  private readonly pSeed = new Float32Array(MAX_PLANTS);
  private readonly pKind = new Uint8Array(MAX_PLANTS);
  private readonly pVar = new Uint8Array(MAX_PLANTS);
  /** Kahramanın yatırdığı pay (−1..1, yumuşatılmış). */
  private readonly pLean = new Float32Array(MAX_PLANTS);
  private motes = 0;
  private readonly mX = new Float32Array(MAX_MOTES);
  private readonly mY = new Float32Array(MAX_MOTES);
  private readonly mSeed = new Float32Array(MAX_MOTES);
  private critters = 0;
  private readonly cHomeX = new Float32Array(MAX_CRITTERS);
  private readonly cHomeY = new Float32Array(MAX_CRITTERS);
  private readonly cX = new Float32Array(MAX_CRITTERS);
  private readonly cY = new Float32Array(MAX_CRITTERS);
  private readonly cVX = new Float32Array(MAX_CRITTERS);
  private readonly cVY = new Float32Array(MAX_CRITTERS);
  /** 0 yerinde · >0 kaçış süresi (FLEE_S'ten iner) · <0 gizli (RETURN_S'e dek sıfıra çıkar). */
  private readonly cT = new Float32Array(MAX_CRITTERS);
  private readonly cFace = new Int8Array(MAX_CRITTERS);

  /** Yeni katta yeniden kurar; `decor` aynı kat için kurulmuş olmalı (eşyanın durduğu karo boş kalır). */
  build(state: GameState, decor: Decor): void {
    if (this.key === decor.key) return;
    this.key = decor.key;
    this.act = decor.act;
    this.plants = 0; this.motes = 0; this.critters = 0;
    const d = state.dungeon;
    for (const room of d.rooms) {
      if (room.isBossRoom) continue;
      this.fillRoom(room, d.tiles, decor);
    }
  }

  private fillRoom(room: DungeonRoom, tiles: TileType[][], decor: Decor): void {
    const rnd = rng(tileHash(room.x * 53 + room.id * 19 + 3, room.y * 29 + decor.floor * 613 + 7));
    const at = (x: number, y: number): TileType | undefined => tiles[y]?.[x];
    // Meydan ve bulmaca odası okunur kalsın: yalnız duvar dibi.
    const open = room.category === 'arena' || room.category === 'puzzle' ? 0 : OPEN_RATE[this.act];
    const x1 = room.x + room.width, y1 = room.y + room.height;
    let critterAt = -1;
    for (let y = room.y; y < y1; y++) {
      for (let x = room.x; x < x1; x++) {
        if (at(x, y) !== 'floor' || decor.taken(x, y)) continue;
        const edge = at(x, y - 1) === 'wall' || at(x, y + 1) === 'wall' || at(x - 1, y) === 'wall' || at(x + 1, y) === 'wall';
        const roll = rnd();
        if (roll < (edge ? EDGE_RATE[this.act] : open)) {
          const n = edge ? 1 + Math.floor(rnd() * 3) : 2 + Math.floor(rnd() * 3);
          for (let i = 0; i < n; i++) {
            // Kuzey duvarının dibinde kök duvara yakın durur; ötekilerde karonun içinde dağılır.
            const north = at(x, y - 1) === 'wall';
            this.addPlant((x + 0.15 + rnd() * 0.7) * T, (y + (north ? 0.25 + rnd() * 0.35 : 0.4 + rnd() * 0.55)) * T, rnd);
          }
        } else if (edge && critterAt < 0 && roll > 0.94) {
          critterAt = y * 4096 + x;
        }
      }
    }
    const area = room.width * room.height;
    const motes = Math.min(9, 2 + Math.floor(area / 26));
    for (let i = 0; i < motes && this.motes < MAX_MOTES; i++) {
      const k = this.motes++;
      this.mX[k] = (room.x + 1 + rnd() * (room.width - 2)) * T;
      this.mY[k] = (room.y + 1 + rnd() * (room.height - 2)) * T;
      this.mSeed[k] = rnd() * 100;
    }
    if (critterAt >= 0 && this.critters < MAX_CRITTERS && room.category !== 'puzzle') {
      const k = this.critters++;
      this.cX[k] = this.cHomeX[k] = ((critterAt % 4096) + 0.5) * T;
      this.cY[k] = this.cHomeY[k] = (Math.floor(critterAt / 4096) + 0.6) * T;
      this.cT[k] = 0;
      this.cFace[k] = rnd() < 0.5 ? -1 : 1;
    }
  }

  private addPlant(x: number, y: number, rnd: () => number): void {
    if (this.plants >= MAX_PLANTS) return;
    const k = this.plants++;
    this.pX[k] = x; this.pY[k] = y;
    this.pScale[k] = 0.7 + rnd() * 0.45;
    this.pSeed[k] = rnd() * 100;
    this.pKind[k] = rnd() < 0.72 ? 0 : 1;
    this.pVar[k] = Math.floor(rnd() * VARIANTS);
    this.pLean[k] = 0;
  }

  /** Bitkiler ve küçük canlılar: ışık haritasından ÖNCE çizilir, odanın ışığını alır. */
  render(
    ctx: CanvasRenderingContext2D, camX: number, camY: number, x0: number, y0: number, x1: number, y1: number,
    t: number, dt: number, players: ReadonlyArray<PlayerState>, tiles: TileType[][], still: boolean,
  ): void {
    const inK = 1 - Math.exp(-LEAN_IN * dt), outK = 1 - Math.exp(-LEAN_OUT * dt);
    for (let i = 0; i < this.plants; i++) {
      const x = this.pX[i], y = this.pY[i];
      if (x < x0 - PLANT_W || x > x1 + PLANT_W || y < y0 - 2 || y > y1 + PLANT_H * 1.4) continue;
      let want = 0;
      for (let p = 0; p < players.length; p++) {
        const pl = players[p];
        if (!pl.alive) continue;
        const dx = x - (pl.position.x + 0.5) * T, dy = y - (pl.position.y + 0.9) * T;
        const d2 = dx * dx + dy * dy;
        if (d2 > PUSH_R * PUSH_R) continue;
        const k = 1 - Math.sqrt(d2) / PUSH_R;
        want += (dx >= 0 ? 1 : -1) * k;
      }
      if (want > 1) want = 1; else if (want < -1) want = -1;
      const lean = this.pLean[i] + (want - this.pLean[i]) * (Math.abs(want) > Math.abs(this.pLean[i]) ? inK : outK);
      this.pLean[i] = lean;
      const spr = plantSprite(this.act, this.pKind[i], this.pVar[i]);
      if (!spr) continue;
      const seed = this.pSeed[i];
      // Esinti odadan dalga gibi geçer: komşu bitkiler birbirini izler.
      const sway = still ? 0 : Math.sin(t * 1.35 - x * 0.028 + seed * 0.08) * 0.11 + Math.sin(t * 3.1 + seed) * 0.03;
      const s = this.pScale[i];
      ctx.save();
      ctx.transform(s, 0, -(sway + lean * PUSH_LEAN) * s, s * (1 - Math.abs(lean) * 0.35), x - camX, y - camY);
      ctx.drawImage(spr, -PLANT_W / 2, -PLANT_H + 1, PLANT_W, PLANT_H);
      ctx.restore();
    }
    if (still) return;
    for (let i = 0; i < this.critters; i++) this.stepCritter(ctx, i, camX, camY, x0, y0, x1, y1, t, dt, players, tiles);
  }

  private stepCritter(
    ctx: CanvasRenderingContext2D, i: number, camX: number, camY: number, x0: number, y0: number, x1: number, y1: number,
    t: number, dt: number, players: ReadonlyArray<PlayerState>, tiles: TileType[][],
  ): void {
    const cx = this.cX[i], cy = this.cY[i];
    let near = Infinity, ax = 0, ay = 0;
    for (let p = 0; p < players.length; p++) {
      const pl = players[p];
      const dx = cx - (pl.position.x + 0.5) * T, dy = cy - (pl.position.y + 0.7) * T;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < near) { near = d; ax = dx; ay = dy; }
    }
    if (this.cT[i] < 0) {
      this.cT[i] += dt;
      if (this.cT[i] >= 0) {
        // Yalnız kimse bakmıyorken yuvasına döner; göz önünde belirmez.
        const seen = this.cHomeX[i] > x0 && this.cHomeX[i] < x1 && this.cHomeY[i] > y0 && this.cHomeY[i] < y1;
        if (seen) this.cT[i] = -1;
        else { this.cT[i] = 0; this.cX[i] = this.cHomeX[i]; this.cY[i] = this.cHomeY[i]; }
      }
      return;
    }
    if (this.cT[i] === 0 && near < SCARE_R) {
      const inv = near > 0.01 ? FLEE_SPEED / near : 0;
      this.cVX[i] = ax * inv; this.cVY[i] = ay * inv;
      this.cT[i] = FLEE_S;
    }
    let alpha = 1;
    const fleeing = this.cT[i] > 0;
    if (fleeing) {
      this.cT[i] -= dt;
      const nx = cx + this.cVX[i] * dt, ny = cy + this.cVY[i] * dt;
      // Duvara gelince kıyısından koşar: engelli eksenin hızı ötekine geçer.
      if (tiles[Math.floor(cy / T)]?.[Math.floor(nx / T)] === 'floor') this.cX[i] = nx;
      else { this.cVY[i] = this.cVY[i] >= 0 ? FLEE_SPEED : -FLEE_SPEED; this.cVX[i] = 0; }
      if (tiles[Math.floor(ny / T)]?.[Math.floor(this.cX[i] / T)] === 'floor') this.cY[i] = ny;
      else { this.cVX[i] = this.cVX[i] >= 0 ? FLEE_SPEED : -FLEE_SPEED; this.cVY[i] = 0; }
      if (this.cVX[i] !== 0) this.cFace[i] = this.cVX[i] > 0 ? 1 : -1;
      alpha = Math.min(1, this.cT[i] / 0.3);
      if (this.cT[i] <= 0) { this.cT[i] = -RETURN_S; return; }
    }
    if (cx < x0 - 10 || cx > x1 + 10 || cy < y0 - 10 || cy > y1 + 10) return;
    // Yerindeyken arada bir kıpırdanır, sonra durur.
    const fidget = !fleeing && Math.sin(t * 0.9 + i * 2.3) > 0.86;
    const step = fleeing ? Math.floor(t * 18) & 1 : fidget ? Math.floor(t * 9) & 1 : 0;
    const spr = critterSprite(this.act, step);
    if (!spr) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(this.cX[i] - camX, this.cY[i] - camY);
    if (this.cFace[i] < 0) ctx.scale(-1, 1);
    ctx.drawImage(spr, -CRIT_W / 2, -CRIT_H + 1, CRIT_W, CRIT_H);
    ctx.restore();
  }

  /** Süzülen ışıltılar: ışık haritasından SONRA, toplamsal; telegraflar üstlerine çizilir. */
  renderMotes(
    ctx: CanvasRenderingContext2D, camX: number, camY: number, x0: number, y0: number, x1: number, y1: number, t: number,
  ): void {
    if (this.motes === 0) return;
    const color = MOTE_COLORS[this.act];
    const glow = softLight(color);
    if (!glow) return;
    const rise = this.act === 2 ? 26 : 0;
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = color;
    for (let i = 0; i < this.motes; i++) {
      const s = this.mSeed[i];
      const x = this.mX[i] + Math.sin(t * 0.33 + s) * 17 + Math.sin(t * 0.81 + s * 2.1) * 6;
      const drift = rise > 0 ? ((t * 0.16 + s) % 1) : 0;
      const y = this.mY[i] + Math.cos(t * 0.27 + s * 1.7) * 11 - drift * rise;
      if (x < x0 - 8 || x > x1 + 8 || y < y0 - 8 || y > y1 + 8) continue;
      // Ateş böceği yanıp söner; spor ve kor yavaşça soluklanır.
      const w = Math.sin(t * (this.act === 0 ? 1.5 : 0.9) + s * 5);
      const k = (this.act === 0 ? Math.max(0, w) : 0.45 + 0.4 * w) * (rise > 0 ? Math.sin(drift * Math.PI) : 1);
      if (k < 0.04) continue;
      const r = 5.5 + k * 2;
      ctx.globalAlpha = k * 0.5;
      ctx.drawImage(glow, x - camX - r, y - camY - r, r * 2, r * 2);
      ctx.globalAlpha = Math.min(1, k * 1.2);
      ctx.beginPath();
      ctx.arc(x - camX, y - camY, 0.55, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }
}
