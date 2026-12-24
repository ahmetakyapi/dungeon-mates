// ==========================================
// Dungeon Mates — İkinci yetenek görselleri
//
// Her sınıfın ikinci yeteneğinin (sağ tık / C) yerdeki izi, tek seferlik
// parçacık patlaması ve varlıkların üstündeki işaretler. ClassFx durum farkını
// izler ve buradaki saf çizim/parçacık fonksiyonlarını çağırır; burada durum
// tutulmaz, hiçbir şey allocate edilmez.
//
//   quake  Yer Sarsıntısı — genişleyen şok halkası + çatlaklar
//   ember  Işınlanma'nın bıraktığı alev alanı
//   blink  ışınlanma varışı
//   snare  Okçu tuzağı (kurulu / kapanmış)
//   smoke  Sis Bombası
//   frost  Buz Şişesi'nin buzu
//   puff   Simyacı pasifinin iksir buharı
// ==========================================

import type { GroundZoneState } from '../../../shared/types';
import { TILE_SIZE } from '../../../shared/types';
import type { ParticleSystem } from './ParticleSystem';
import { softDot, glowSprite } from './WorldFx';

/**
 * Bir varlığın mantıksal konumu sprite'ının sol üst köşesidir; ayaklarının
 * bastığı nokta yarım kare sağda, yarım kareden biraz fazla aşağıdadır.
 */
export const GROUND_OFFSET_X = TILE_SIZE / 2;
export const GROUND_OFFSET_Y = Math.floor(TILE_SIZE * 0.7);

const px = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string): void => {
  ctx.fillStyle = color;
  ctx.fillRect(Math.floor(x), Math.floor(y), w, h);
};

/** Deterministik 0..1 — aynı alan her karede aynı deseni çizer. */
const hash01 = (n: number): number => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/**
 * Halka: `n` yumuşak nokta (WorldFx.softDot), zeminde hafif basık
 * (izometrik his). Eskiden kare piksellerdi; yoğun karede gürültü gibi okunuyordu.
 */
const ring = (
  ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, n: number,
  size: number, color: string, phase = 0,
): void => {
  const dot = softDot(color);
  if (!dot) return;
  const prev = ctx.imageSmoothingEnabled;
  ctx.imageSmoothingEnabled = true;
  const d = Math.max(1, size) * 1.1;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + phase;
    ctx.drawImage(dot, cx + Math.cos(a) * r - d + size / 2, cy + Math.sin(a) * r * 0.82 - d + size / 2, d * 2, d * 2);
  }
  ctx.imageSmoothingEnabled = prev;
};

/**
 * Kenarı dalgalı leke: tek bir yumuşak yol (eskiden piksel tarama satırları).
 * Gövde dolu, kenarında iki tonlu ince bir çizgi; dalga aynı tohumdan gelir,
 * yani alan her karede aynı biçimi korur ve yavaşça kıpırdar.
 */
const BLOT_STEPS = 28;
const blot = (
  ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, seed: number, frame: number,
  body: string, rimA: string, rimB: string, bodyAlpha: number, rimAlpha: number,
): void => {
  if (r <= 0.5) return;
  ctx.beginPath();
  for (let i = 0; i <= BLOT_STEPS; i++) {
    const a = (i / BLOT_STEPS) * Math.PI * 2;
    const wob = Math.sin(a * 3 + seed + frame * 0.07) * 1.3 + Math.sin(a * 5 + seed * 2.3) * 1.1;
    const rr = Math.max(0.5, r + wob);
    const x = cx + Math.cos(a) * rr;
    const y = cy + Math.sin(a) * rr * 0.82;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.globalAlpha = bodyAlpha;
  ctx.fillStyle = body;
  ctx.fill();
  ctx.globalAlpha = rimAlpha * 0.8;
  ctx.strokeStyle = rimA;
  ctx.lineWidth = 0.9;
  ctx.stroke();
  ctx.globalAlpha = rimAlpha * 0.35;
  ctx.strokeStyle = rimB;
  ctx.lineWidth = 2.2;
  ctx.stroke();
};

const FLAME = ['#f97316', '#fb923c', '#fbbf24', '#fef08a'];
// Mid greys with a cold tint: dark slate vanished on the dungeon floor.
const SMOKE = ['#64748b', '#7c8799', '#94a3b8', '#cbd5e1'];
const ICE = ['#e0f2fe', '#bae6fd', '#7dd3fc', '#f0f9ff'];
const PERFECT_COLORS = ['#a5f3fc', '#ecfeff', '#67e8f9'];
const PARRY_COLORS = ['#fde68a', '#fef9c3', '#f59e0b'];

/** Yeni alan türleri. `sx, sy` alanın merkezinin ekran konumu. */
export function drawSkillZone(
  ctx: CanvasRenderingContext2D, zone: GroundZoneState, sx: number, sy: number, frame: number,
): void {
  const r = zone.radius * TILE_SIZE;
  const seed = zone.position.x * 13.7 + zone.position.y * 7.3;
  const age = zone.totalTicks - zone.ticksLeft;
  const life = zone.ticksLeft / Math.max(1, zone.totalTicks);

  switch (zone.kind) {
    case 'ember': {
      const fade = Math.min(1, zone.ticksLeft / 14);
      const grow = Math.min(1, age / 3);
      const rr = r * (0.5 + 0.5 * grow);
      blot(ctx, sx, sy, rr, seed, frame, '#7c2d12', '#fb923c', '#f97316', 0.42 * fade, 0.85 * fade);
      // Hot core
      ctx.globalAlpha = 0.22 * fade;
      blot(ctx, sx, sy, rr * 0.55, seed + 5, frame, '#ea580c', '#fbbf24', '#fbbf24', 0.3 * fade, 0.5 * fade);
      // Flame tongues: each flickers on its own cycle and relocates when it dies
      for (let i = 0; i < 11; i++) {
        const cycle = 7 + (i % 4) * 2;
        const t = (frame + i * 3) % cycle;
        const gen = Math.floor((frame + i * 3) / cycle);
        const a = hash01(seed + i * 5.1 + gen) * Math.PI * 2;
        const d = Math.sqrt(hash01(seed + i * 2.7 + gen * 1.3)) * rr * 0.85;
        const fx = sx + Math.cos(a) * d;
        const fy = sy + Math.sin(a) * d * 0.82;
        const h = 2 + Math.floor((1 - Math.abs(t / cycle - 0.5) * 2) * 5);
        // Soft flame tongue: a tall glow with a hot core, not a pixel bar.
        const glow = glowSprite(FLAME[i % 2]);
        const core = softDot(FLAME[3]);
        ctx.globalAlpha = 0.85 * fade;
        if (glow) ctx.drawImage(glow, fx - 3.5, fy - h * 1.6, 7, h * 2);
        ctx.globalAlpha = 0.9 * fade;
        if (core) ctx.drawImage(core, fx - 1.5, fy - h * 1.1, 3, h * 1.2);
      }
      break;
    }

    case 'frost': {
      const fade = Math.min(1, zone.ticksLeft / 14);
      const grow = Math.min(1, age / 3);
      const rr = r * (0.55 + 0.45 * grow);
      blot(ctx, sx, sy, rr, seed, 0, '#7dd3fc', '#f0f9ff', '#e0f2fe', 0.3 * fade, 0.9 * fade);
      blot(ctx, sx, sy, rr * 0.6, seed + 9, 0, '#bae6fd', '#f0f9ff', '#f0f9ff', 0.22 * fade, 0.35 * fade);
      // Crack lines across the sheet
      ctx.globalAlpha = 0.55 * fade;
      for (let i = 0; i < 6; i++) {
        const a = hash01(seed + i * 3.3) * Math.PI * 2;
        const len = rr * (0.35 + hash01(seed + i * 8.1) * 0.5);
        for (let s = 2; s < len; s += 2) {
          const bend = Math.sin(s * 0.4 + i) * 1.5;
          px(ctx, sx + Math.cos(a) * s + bend, sy + Math.sin(a) * s * 0.82, 1, 1, '#f0f9ff');
        }
      }
      // Ice shards standing at the rim
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2 + hash01(seed + i) * 0.6;
        const d = rr * (0.72 + hash01(seed + i * 4.4) * 0.2);
        const bx = sx + Math.cos(a) * d;
        const by = sy + Math.sin(a) * d * 0.82;
        const h = 3 + Math.floor(hash01(seed + i * 6.6) * 4);
        // A crystal: a slim lit diamond, not a pixel stack.
        ctx.globalAlpha = 0.9 * fade;
        ctx.fillStyle = ICE[2];
        ctx.beginPath();
        ctx.moveTo(bx + 1, by - h - 1.5); ctx.lineTo(bx + 2.4, by - h * 0.4); ctx.lineTo(bx + 1, by + 0.5); ctx.lineTo(bx - 0.4, by - h * 0.4);
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = ICE[3];
        ctx.beginPath();
        ctx.moveTo(bx + 1, by - h - 1.5); ctx.lineTo(bx + 1, by + 0.5); ctx.lineTo(bx - 0.4, by - h * 0.4);
        ctx.closePath(); ctx.fill();
      }
      // Twinkles
      for (let i = 0; i < 5; i++) {
        const cycle = 16 + i * 5;
        const t = (frame + i * 7) % cycle;
        if (t > 3) continue;
        const gen = Math.floor((frame + i * 7) / cycle);
        const a = hash01(seed + i * 9.9 + gen) * Math.PI * 2;
        const d = hash01(seed + i * 1.9 + gen) * rr * 0.7;
        const tx = sx + Math.cos(a) * d;
        const ty = sy + Math.sin(a) * d * 0.82;
        ctx.globalAlpha = fade;
        px(ctx, tx - 1, ty, 3, 1, '#ffffff');
        px(ctx, tx, ty - 1, 1, 3, '#ffffff');
      }
      break;
    }

    case 'smoke': {
      const fade = Math.min(1, age / 4) * Math.min(1, zone.ticksLeft / 18);
      // Soft floor shadow so the cloud reads as sitting on the ground
      ctx.globalAlpha = 0.28 * fade;
      blot(ctx, sx, sy, r * 0.95, seed, frame, '#0f172a', '#334155', '#334155', 0.28 * fade, 0.3 * fade);
      // Billows: soft round puffs that swell, drift up and are replaced — a
      // cloud, not the square pixels it used to be. Dark body puffs first,
      // lighter crowns on top so the cloud has volume.
      {
        const prevS = ctx.imageSmoothingEnabled;
        ctx.imageSmoothingEnabled = true;
        for (let i = 0; i < 20; i++) {
          const cycle = 46 + (i % 5) * 9;
          const t = ((frame + i * 11) % cycle) / cycle;
          const gen = Math.floor((frame + i * 11) / cycle);
          const a = hash01(seed + i * 3.7 + gen) * Math.PI * 2;
          const d = Math.sqrt(hash01(seed + i * 6.1 + gen * 2.1)) * r * 0.8;
          const size = 7 + hash01(seed + i * 1.3) * 7 + Math.sin(t * Math.PI) * 5;
          const bx = sx + Math.cos(a) * d + Math.sin(t * 6 + i) * 2;
          const by = sy + Math.sin(a) * d * 0.78 - t * 8 - (i % 3) * 3;
          const dot = softDot(SMOKE[i < 12 ? i % 3 : 3]);
          if (!dot) continue;
          ctx.globalAlpha = Math.sin(t * Math.PI) * (i < 12 ? 0.75 : 0.45) * fade;
          ctx.drawImage(dot, bx - size, by - size, size * 2, size * 2);
        }
        ctx.imageSmoothingEnabled = prevS;
      }
      // Dotted edge: where "inside the smoke" ends
      ctx.globalAlpha = 0.5 * fade;
      ring(ctx, sx, sy, r, 28, 1, '#94a3b8', frame * 0.01);
      break;
    }

    case 'snare': {
      if (zone.phase === 1) {
        // Sprung: jaws shut, thorns thrown out to the radius, then gone
        const k = life; // 1 → 0
        const reach = r * (1 - k * 0.55);
        ctx.globalAlpha = Math.min(1, k * 1.6);
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2 + hash01(seed + i) * 0.4;
          for (let s = 3; s < reach; s += 2) {
            const tx = sx + Math.cos(a) * s;
            const ty = sy + Math.sin(a) * s * 0.82;
            px(ctx, tx, ty, 1, 1, s % 4 === 3 ? '#bef264' : '#4d7c0f');
            if (s % 6 === 3) px(ctx, tx + (i % 2 ? 1 : -1), ty - 1, 1, 1, '#a3e635');
          }
        }
        ring(ctx, sx, sy, reach, 24, 1, '#d9f99d');
        // Shut jaws
        px(ctx, sx - 5, sy - 1, 10, 3, '#3f3f46');
        px(ctx, sx - 5, sy - 2, 10, 1, '#e4e4e7');
        for (let i = -4; i <= 4; i += 2) px(ctx, sx + i, sy - 3, 1, 1, '#f4f4f5');
      } else {
        const arming = age < 10;
        // The archer needs to see what it covers; enemies get only a hint
        ctx.globalAlpha = arming ? 0.7 : 0.42 + Math.sin(frame * 0.12) * 0.12;
        ring(ctx, sx, sy, r, 26, 1, '#bef264', frame * 0.006);
        ctx.globalAlpha = (arming ? 0.7 : 0.42) * 0.6;
        ring(ctx, sx, sy, r, 26, 1, '#365314', frame * 0.006 + 0.06);
        ctx.globalAlpha = arming && frame % 4 < 2 ? 0.5 : 1;
        // Soft ground shadow so the steel reads on any floor (a black box read as a missing sprite)
        const ga = ctx.globalAlpha;
        ctx.globalAlpha = ga * 0.45;
        ctx.fillStyle = '#09090b';
        ctx.beginPath(); ctx.ellipse(sx, sy + 1, 11, 6, 0, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = ga;
        // Base plate
        px(ctx, sx - 8, sy - 2, 16, 5, '#27272a');
        px(ctx, sx - 7, sy - 3, 14, 1, '#52525b');
        px(ctx, sx - 7, sy + 3, 14, 1, '#18181b');
        // Open jaws: two rows of teeth
        for (let i = -7; i <= 6; i += 2) {
          px(ctx, sx + i, sy - 5, 1, 2, '#f4f4f5');
          px(ctx, sx + i + 1, sy + 3, 1, 2, '#d4d4d8');
        }
        px(ctx, sx - 8, sy - 4, 1, 8, '#a1a1aa');
        px(ctx, sx + 7, sy - 4, 1, 8, '#a1a1aa');
        // Poisoned trigger plate
        px(ctx, sx - 3, sy - 2, 6, 4, '#4d7c0f');
        px(ctx, sx - 2, sy - 1, 4, 2, frame % 20 < 10 ? '#bef264' : '#84cc16');
      }
      break;
    }

    case 'quake': {
      const t = 1 - life; // 0 → 1
      const ease = 1 - (1 - t) * (1 - t);
      // Cracks stay put while the ring runs out over them
      ctx.globalAlpha = 0.75 * (1 - t * 0.6);
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2 + hash01(seed + i) * 0.5;
        const len = r * (0.5 + hash01(seed + i * 2.2) * 0.45) * Math.min(1, t * 3);
        for (let s = 2; s < len; s += 1) {
          const bend = Math.sin(s * 0.5 + i * 2) * 1.6;
          px(ctx, sx + Math.cos(a) * s - Math.sin(a) * bend, sy + (Math.sin(a) * s + Math.cos(a) * bend) * 0.82, 1, 1, '#1c1917');
        }
      }
      // [skill-fx] A real shock front: a solid bright rim with a dust band
      // behind it (was a row of dots that read as a faint outline).
      {
        const prevW = ctx.lineWidth;
        const dust = glowSprite('#a8a29e');
        if (dust) {
          ctx.globalAlpha = (1 - t) * 0.45;
          ctx.drawImage(dust, sx - r * ease * 1.2, sy - r * ease, r * ease * 2.4, r * ease * 2);
        }
        ctx.globalAlpha = (1 - t) * 0.95;
        ctx.strokeStyle = '#fde68a';
        ctx.lineWidth = 3.5 * (1 - t) + 1;
        ctx.beginPath();
        ctx.ellipse(sx, sy, Math.max(1, r * ease), Math.max(1, r * ease * 0.82), 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = (1 - t) * 0.7;
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.ellipse(sx, sy, Math.max(1, r * ease - 4), Math.max(1, (r * ease - 4) * 0.82), 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.lineWidth = prevW;
      }
      break;
    }

    case 'blink': {
      const t = 1 - life;
      // A ring closing in on the arrival point and a column of light
      ctx.globalAlpha = 1 - t;
      ring(ctx, sx, sy, r * (1.6 - t * 1.3), 20, 2, '#c4b5fd', frame * 0.2);
      ring(ctx, sx, sy, r * (1.1 - t), 12, 1, '#f5f3ff', -frame * 0.25);
      // A soft beam of arcane light where the mage lands (was a 4-px bar).
      const h = 30 * (1 - t);
      const beam = glowSprite('#8b5cf6');
      const core = softDot('#ede9fe');
      ctx.globalAlpha = (1 - t) * 0.8;
      if (beam) ctx.drawImage(beam, sx - 8, sy - h * 1.1, 16, h * 1.25);
      if (core) ctx.drawImage(core, sx - 2, sy - h, 4, h);
      break;
    }

    case 'puff': {
      const t = 1 - life;
      ctx.globalAlpha = (1 - t) * 0.9;
      ring(ctx, sx, sy, r * (0.2 + t * 0.8), 22, 2, '#86efac', frame * 0.05);
      ring(ctx, sx, sy, r * (0.1 + t * 0.55), 14, 2, '#f0abfc', -frame * 0.07);
      // Little plus signs: this one heals
      for (let i = 0; i < 6; i++) {
        const a = hash01(seed + i * 4.1) * Math.PI * 2;
        const d = r * (0.15 + t * 0.6) * (0.5 + hash01(seed + i) * 0.5);
        const cx = sx + Math.cos(a) * d;
        const cy = sy + Math.sin(a) * d * 0.82 - t * 10;
        px(ctx, cx - 1, cy, 3, 1, '#dcfce7');
        px(ctx, cx, cy - 1, 1, 3, '#dcfce7');
      }
      break;
    }

    // Hamleler — Kaynatma: the pool boils up, bubbles burst on its rim.
    case 'catalyst': {
      const t = 1 - life;
      const ease = 1 - (1 - t) * (1 - t);
      ctx.globalAlpha = (1 - t) * 0.9;
      ring(ctx, sx, sy, r * (0.35 + ease * 0.75), 28, 2, '#d9f99d', frame * 0.08);
      ring(ctx, sx, sy, r * (0.2 + ease * 0.5), 18, 1, '#65a30d', -frame * 0.1);
      for (let i = 0; i < 7; i++) {
        const a = hash01(seed + i * 3.3) * Math.PI * 2;
        const d = r * (0.25 + hash01(seed + i) * 0.6);
        const bx = sx + Math.cos(a) * d;
        const by = sy + Math.sin(a) * d * 0.82 - t * 6;
        const s = 1 + Math.floor(hash01(seed + i * 1.7) * 2 * (1 - t));
        px(ctx, bx - s, by - s, s * 2 + 1, s * 2 + 1, i % 2 === 0 ? '#bef264' : '#ecfccb');
      }
      break;
    }

    // Hamleler — Işık Patlaması: the broken ward bursts outward in gold.
    case 'ward_burst': {
      const t = 1 - life;
      const ease = 1 - (1 - t) * (1 - t);
      ctx.globalAlpha = 1 - t;
      ring(ctx, sx, sy, r * ease, 40, 3, '#fef3c7');
      ring(ctx, sx, sy, r * ease - 3, 32, 1, '#fbbf24', 0.1);
      ctx.globalAlpha = (1 - t) * 0.6;
      ring(ctx, sx, sy, r * ease * 0.55, 24, 2, '#fde68a', frame * 0.1);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const d = r * ease;
        px(ctx, sx + Math.cos(a) * d - 1, sy + Math.sin(a) * d * 0.82 - 1, 3, 3, '#fffbeb');
      }
      break;
    }

    default:
      break;
  }
  ctx.globalAlpha = 1;
}

/** Kutsal Kalkan: taşıyıcının çevresinde dönen altın kabuk. `sx, sy` sprite'ın sol üstü. */
export function drawWard(ctx: CanvasRenderingContext2D, sx: number, sy: number, frame: number): void {
  const cx = sx + TILE_SIZE / 2;
  const cy = sy + TILE_SIZE / 2 + 1;
  const pulse = 0.8 + Math.sin(frame * 0.18) * 0.2;
  // Faint inner tint first, so the shell sits on top of it
  ctx.globalAlpha = 0.16;
  ctx.fillStyle = '#fbbf24';
  ctx.fillRect(cx - 9, cy - 9, 18, 18);
  ctx.fillRect(cx - 7, cy - 12, 14, 24);
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * Math.PI * 2;
    // A gap travels round the shell so it reads as turning, not as a flat ring
    const lit = Math.sin(a * 2 - frame * 0.14);
    ctx.globalAlpha = pulse * (0.45 + Math.max(0, lit) * 0.55);
    ctx.fillStyle = '#b45309';
    ctx.fillRect(Math.floor(cx + Math.cos(a) * 12), Math.floor(cy + Math.sin(a) * 14), 1, 1);
    ctx.fillStyle = lit > 0.4 ? '#fffbeb' : '#fde68a';
    ctx.fillRect(Math.floor(cx + Math.cos(a) * 11), Math.floor(cy + Math.sin(a) * 13), 1, 1);
  }
  ctx.globalAlpha = pulse * 0.9;
  ctx.fillStyle = '#fffbeb';
  for (let i = 0; i < 4; i++) {
    const a = frame * 0.09 + (i / 4) * Math.PI * 2;
    const gx = Math.floor(cx + Math.cos(a) * 11);
    const gy = Math.floor(cy + Math.sin(a) * 13);
    ctx.fillRect(gx - 1, gy, 3, 1);
    ctx.fillRect(gx, gy - 1, 1, 3);
  }
  ctx.globalAlpha = 1;
}

/** Sis sonrası pusu hazır: Haydut'un ayaklarında dönen iki hançer parıltısı. */
export function drawAmbushMark(ctx: CanvasRenderingContext2D, sx: number, sy: number, frame: number): void {
  const cx = sx + TILE_SIZE / 2;
  const cy = sy + TILE_SIZE - 1;
  ctx.globalAlpha = 0.7 + Math.sin(frame * 0.3) * 0.25;
  for (let i = 0; i < 2; i++) {
    const a = frame * 0.16 + i * Math.PI;
    const gx = Math.floor(cx + Math.cos(a) * 8);
    const gy = Math.floor(cy + Math.sin(a) * 3);
    ctx.fillStyle = '#67e8f9';
    ctx.fillRect(gx, gy - 2, 1, 4);
    ctx.fillStyle = '#ecfeff';
    ctx.fillRect(gx, gy - 3, 1, 1);
  }
  ctx.globalAlpha = 1;
}

/** Büyücünün sıradaki ateş topu güçlü: asanın ucunda bekleyen kor. */
export function drawEmpoweredMark(ctx: CanvasRenderingContext2D, sx: number, sy: number, frame: number): void {
  const cx = sx + TILE_SIZE / 2;
  for (let i = 0; i < 3; i++) {
    const a = frame * 0.2 + (i / 3) * Math.PI * 2;
    const gx = Math.floor(cx + Math.cos(a) * 9);
    const gy = Math.floor(sy + 3 + Math.sin(a) * 3);
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = FLAME[1 + (i % 3)];
    ctx.fillRect(gx, gy, 2, 2);
    ctx.fillStyle = FLAME[3];
    ctx.fillRect(gx, gy, 1, 1);
  }
  ctx.globalAlpha = 1;
}

/** Güçlenmiş ateş topunun çevresindeki hale. `sx, sy` merminin merkezi. */
export function drawEmpoweredHalo(ctx: CanvasRenderingContext2D, sx: number, sy: number, frame: number): void {
  ctx.globalAlpha = 0.85;
  ring(ctx, sx, sy, 7 + (frame % 4 < 2 ? 0 : 1), 10, 2, '#fbbf24', frame * 0.35);
  ctx.globalAlpha = 0.6;
  ring(ctx, sx, sy, 10, 8, 1, '#fef08a', -frame * 0.3);
  ctx.globalAlpha = 1;
}

/**
 * Sınıf tekniği taşıyan mermi (shared/moves.ts → CLASS_TECHS): Arkan Mızrağı mor-beyaz uzun
 * bir ışın, Sıçrama Atışı yeşil ince bir rüzgâr izi, Kutsanmış Ok altın bir iz bırakır. `dx, dy` uçuş yönü (birim).
 */
export function drawTechTrail(
  ctx: CanvasRenderingContext2D, sx: number, sy: number, dx: number, dy: number, kind: 'lance' | 'leap_shot' | 'blessed', frame: number,
): void {
  const lance = kind === 'lance';
  const blessed = kind === 'blessed';
  const len = lance ? 34 : 22;
  const tx = sx - dx * len;
  const ty = sy - dy * len;
  ctx.lineCap = 'round';
  ctx.globalAlpha = lance ? 0.45 : 0.35;
  ctx.strokeStyle = lance ? '#7c3aed' : blessed ? '#d97706' : '#16a34a';
  ctx.lineWidth = lance ? 9 : 5;
  ctx.beginPath();
  ctx.moveTo(tx, ty);
  ctx.lineTo(sx, sy);
  ctx.stroke();
  ctx.globalAlpha = 0.9;
  ctx.strokeStyle = lance ? '#c4b5fd' : blessed ? '#fde68a' : '#86efac';
  ctx.lineWidth = lance ? 4 : 2;
  ctx.beginPath();
  ctx.moveTo(sx - dx * len * 0.7, sy - dy * len * 0.7);
  ctx.lineTo(sx, sy);
  ctx.stroke();
  if (lance) {
    ctx.globalAlpha = 1;
    ctx.strokeStyle = '#f5f3ff';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(sx - dx * 14, sy - dy * 14);
    ctx.lineTo(sx + dx * 4, sy + dy * 4);
    ctx.stroke();
    // A faint ring breathing around the tip.
    ctx.globalAlpha = 0.5 + Math.sin(frame * 0.6) * 0.2;
    ctx.strokeStyle = '#ddd6fe';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(sx, sy, 6 + (frame % 4 < 2 ? 0 : 1), 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.lineCap = 'butt';
  ctx.globalAlpha = 1;
}

// ---------------------------------------------------------------------------
// Hamleler (shared/moves.ts): marks over entities
// ---------------------------------------------------------------------------

/** Gölge İşareti: four corner ticks closing on the marked monster, sharper as it runs out. */
export function drawShadowMark(ctx: CanvasRenderingContext2D, sx: number, sy: number, size: number, frame: number, left: number): void {
  const cx = sx + size / 2;
  const cy = sy + size / 2;
  const urgent = left < 20;
  const h = Math.floor(size * 0.55 + Math.sin(frame * 0.25) * 1.5);
  ctx.globalAlpha = urgent && frame % 6 < 3 ? 0.55 : 0.95;
  for (let i = 0; i < 4; i++) {
    const sxn = i & 1 ? 1 : -1;
    const syn = i & 2 ? 1 : -1;
    const x = cx + sxn * h;
    const y = cy + syn * h;
    px(ctx, x - (sxn > 0 ? 3 : 0), y, 4, 1, '#67e8f9');
    px(ctx, x, y - (syn > 0 ? 3 : 0), 1, 4, '#67e8f9');
  }
  px(ctx, cx - 1, cy - h - 4, 3, 3, '#0e7490');
  px(ctx, cx, cy - h - 3, 1, 1, '#ecfeff');
  ctx.globalAlpha = 1;
}

/** Odak (after a perfect dodge or a parry): the next finisher is a sure crit. */
export function drawFocusAura(ctx: CanvasRenderingContext2D, sx: number, sy: number, frame: number): void {
  const cx = sx + TILE_SIZE / 2;
  const cy = sy + TILE_SIZE - 4;
  ctx.globalAlpha = 0.55 + Math.sin(frame * 0.4) * 0.2;
  ring(ctx, cx, cy, 10, 16, 1, '#a5f3fc', frame * 0.12);
  ctx.globalAlpha = 0.9;
  for (let i = 0; i < 2; i++) {
    const a = frame * 0.22 + i * Math.PI;
    px(ctx, Math.floor(cx + Math.cos(a) * 10), Math.floor(cy - 12 + Math.sin(a) * 3), 2, 2, '#ecfeff');
  }
  ctx.globalAlpha = 1;
}

/** Savuşturma window: the first beats of the warrior's shield flash white at the rim. */
export function drawGuardFlash(ctx: CanvasRenderingContext2D, sx: number, sy: number, frame: number): void {
  const cx = sx + TILE_SIZE / 2;
  const cy = sy + TILE_SIZE / 2 + 2;
  ctx.globalAlpha = 0.9;
  ring(ctx, cx, cy, 13, 18, 2, '#fef9c3', frame * 0.3);
  ctx.globalAlpha = 1;
}

/** A finisher in flight: a hot white core ringed in the class colour. */
export function drawFinisherHalo(ctx: CanvasRenderingContext2D, sx: number, sy: number, frame: number, color: string): void {
  ctx.globalAlpha = 0.8;
  ring(ctx, sx, sy, 6 + (frame % 4 < 2 ? 0 : 1), 10, 2, color, frame * 0.4);
  ctx.globalAlpha = 0.9;
  px(ctx, sx - 1, sy - 1, 3, 3, '#ffffff');
  ctx.globalAlpha = 1;
}

/** Hamleler: Kusursuz Kaçış — a ring of frozen time around the hero. */
export function emitPerfectDodge(p: ParticleSystem, x: number, y: number): void {
  p.emit({
    x, y, count: 16, color: PERFECT_COLORS,
    speedMin: 40, speedMax: 90, sizeMin: 1, sizeMax: 2, lifeMin: 0.2, lifeMax: 0.4,
    gravity: 0, friction: 0.86, fadeOut: true, shrink: true, priority: 2,
  });
}

/** Hamleler: Savuşturma — sparks off the shield. */
export function emitParry(p: ParticleSystem, x: number, y: number): void {
  p.emit({
    x, y, count: 18, color: PARRY_COLORS,
    speedMin: 50, speedMax: 120, sizeMin: 1, sizeMax: 2, lifeMin: 0.15, lifeMax: 0.35,
    gravity: 120, friction: 0.88, fadeOut: true, priority: 2,
  });
}

/** Tuzağa yakalanmış canavar: ayaklarını saran dikenli sarmaşık. */
export function drawRootMark(ctx: CanvasRenderingContext2D, sx: number, sy: number, size: number, frame: number): void {
  const cx = sx + size / 2;
  const by = sy + size - 2;
  const half = Math.max(5, Math.floor(size * 0.42));
  ctx.globalAlpha = 0.95;
  for (let x = -half; x <= half; x++) {
    const y = Math.round(Math.sin(x * 0.9 + frame * 0.1) * 1.4);
    px(ctx, cx + x, by + y, 1, 2, x % 3 === 0 ? '#bef264' : '#4d7c0f');
    if (x % 4 === 0) px(ctx, cx + x, by + y - 2, 1, 2, '#a3e635');
  }
  ctx.globalAlpha = 1;
}

/** Sisin içinde kör canavar: başının üstünde dönen gri girdap. */
export function drawBlindMark(ctx: CanvasRenderingContext2D, sx: number, sy: number, size: number, frame: number): void {
  const cx = sx + size / 2;
  const cy = sy - 3;
  ctx.globalAlpha = 0.95;
  for (let i = 0; i < 3; i++) {
    const a = frame * 0.25 + (i / 3) * Math.PI * 2;
    px(ctx, cx + Math.cos(a) * 4 - 1, cy + Math.sin(a) * 2, 2, 2, i === 0 ? '#f1f5f9' : '#94a3b8');
  }
  ctx.globalAlpha = 1;
}

// ---------------------------------------------------------------------------
// Tek seferlik parçacıklar. Koordinatlar dünya pikseli.
// ---------------------------------------------------------------------------

const QUAKE_DUST = ['#a8a29e', '#78716c', '#d6d3d1', '#57534e'];
const QUAKE_SPARK = ['#fde68a', '#fbbf24', '#ffffff'];
const BLINK_MOTES = ['#c4b5fd', '#a78bfa', '#ede9fe', '#8b5cf6'];
const TRAP_GREENS = ['#a3e635', '#65a30d', '#bef264', '#4d7c0f'];
const WARD_GOLD = ['#fde68a', '#fbbf24', '#fffbeb'];
const PUFF_COLORS = ['#86efac', '#f0abfc', '#dcfce7', '#4ade80'];

/** Yer Sarsıntısı: taş parçaları dışa, toz yukarı. */
export function emitQuake(p: ParticleSystem, x: number, y: number, radius: number): void {
  const n = 22;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    p.emit({
      x: x + Math.cos(a) * 4, y: y + Math.sin(a) * 3,
      count: 1, color: QUAKE_DUST,
      speedMin: radius * 2.2, speedMax: radius * 3.4,
      sizeMin: 1, sizeMax: 3, lifeMin: 0.22, lifeMax: 0.4,
      gravity: 60, friction: 0.88, fadeOut: true, shrink: true,
      angleMin: a - 0.12, angleMax: a + 0.12, priority: 2,
    });
  }
  p.emit({
    x, y, count: 12, color: QUAKE_SPARK,
    speedMin: 40, speedMax: 120, sizeMin: 1, sizeMax: 2, lifeMin: 0.12, lifeMax: 0.3,
    gravity: 0, friction: 0.85, fadeOut: true, priority: 2,
  });
  p.emit({
    x, y, count: 10, color: QUAKE_DUST,
    speedMin: 5, speedMax: 22, sizeMin: 2, sizeMax: 4, lifeMin: 0.4, lifeMax: 0.8,
    gravity: -14, friction: 0.94, fadeOut: true, shrink: true, priority: 1,
  });
}

/** Işınlanma: çıkışta içe çöken, varışta dışa saçılan mor zerreler. */
export function emitBlink(p: ParticleSystem, x: number, y: number, arriving: boolean): void {
  p.emit({
    x, y: y - 6, count: arriving ? 18 : 12, color: BLINK_MOTES,
    speedMin: arriving ? 40 : 10, speedMax: arriving ? 110 : 40,
    sizeMin: 1, sizeMax: 2, lifeMin: 0.2, lifeMax: 0.45,
    gravity: arriving ? 0 : -40, friction: 0.88, fadeOut: true, priority: 2,
  });
}

/** Alev alanından yükselen tek kor. Seyrek çağrılır. */
export function emitEmber(p: ParticleSystem, x: number, y: number, radius: number): void {
  const a = Math.random() * Math.PI * 2;
  const d = Math.random() * radius * 0.8;
  p.emit({
    x: x + Math.cos(a) * d, y: y + Math.sin(a) * d * 0.82,
    count: 1, color: FLAME,
    speedMin: 8, speedMax: 26, sizeMin: 1, sizeMax: 2, lifeMin: 0.3, lifeMax: 0.7,
    gravity: -30, friction: 0.96, fadeOut: true,
    angleMin: -Math.PI * 0.7, angleMax: -Math.PI * 0.3, priority: 0,
  });
}

/** Tuzak kapanıyor: metal kıvılcımı + zehir damlaları. */
export function emitSnareSnap(p: ParticleSystem, x: number, y: number, radius: number): void {
  p.emit({
    x, y, count: 10, color: ['#f4f4f5', '#d4d4d8', '#fde68a'],
    speedMin: 50, speedMax: 120, sizeMin: 1, sizeMax: 1, lifeMin: 0.1, lifeMax: 0.25,
    gravity: 120, fadeOut: true, priority: 2,
  });
  const n = 14;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    p.emit({
      x, y, count: 1, color: TRAP_GREENS,
      speedMin: radius * 2.4, speedMax: radius * 3.2,
      sizeMin: 1, sizeMax: 3, lifeMin: 0.2, lifeMax: 0.34,
      gravity: 0, friction: 0.87, fadeOut: true, shrink: true,
      angleMin: a - 0.1, angleMax: a + 0.1, priority: 1,
    });
  }
}

/** Sis Bombası patlıyor: dışa doğru yuvarlanan koyu duman. */
export function emitSmokeBurst(p: ParticleSystem, x: number, y: number, radius: number): void {
  p.emit({
    x, y, count: 26, color: SMOKE,
    speedMin: radius * 0.8, speedMax: radius * 2.6,
    sizeMin: 3, sizeMax: 6, lifeMin: 0.35, lifeMax: 0.8,
    gravity: -8, friction: 0.9, fadeOut: true, shrink: false, priority: 1,
  });
  p.emit({
    x, y, count: 8, color: ['#e2e8f0', '#67e8f9'],
    speedMin: 60, speedMax: 130, sizeMin: 1, sizeMax: 1, lifeMin: 0.1, lifeMax: 0.22,
    gravity: 0, friction: 0.85, fadeOut: true, priority: 2,
  });
}

/** Buz Şişesi düşüyor: cam + buz kıymıkları + beyaz buğu. */
export function emitFrostBurst(p: ParticleSystem, x: number, y: number, radius: number): void {
  const n = 18;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    p.emit({
      x, y, count: 1, color: ICE,
      speedMin: radius * 1.8, speedMax: radius * 3,
      sizeMin: 1, sizeMax: 3, lifeMin: 0.22, lifeMax: 0.4,
      gravity: 0, friction: 0.86, fadeOut: true, shrink: true,
      angleMin: a - 0.14, angleMax: a + 0.14, priority: 2,
    });
  }
  p.emit({
    x, y: y - 2, count: 10, color: ['#f0f9ff', '#e0f2fe'],
    speedMin: 4, speedMax: 18, sizeMin: 2, sizeMax: 4, lifeMin: 0.4, lifeMax: 0.9,
    gravity: -10, friction: 0.95, fadeOut: true, priority: 0,
  });
}

/** Kutsal Kalkan sarıyor: yukarı süzülen altın zerreler. */
export function emitWard(p: ParticleSystem, x: number, y: number): void {
  const n = 14;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    p.emit({
      x: x + Math.cos(a) * 10, y: y + Math.sin(a) * 12,
      count: 1, color: WARD_GOLD,
      speedMin: 8, speedMax: 26, sizeMin: 1, sizeMax: 2, lifeMin: 0.35, lifeMax: 0.7,
      gravity: -26, friction: 0.94, fadeOut: true,
      angleMin: -Math.PI * 0.75, angleMax: -Math.PI * 0.25, priority: 2,
    });
  }
}

/** Kalkan kırıldı ya da süresi doldu. */
export function emitWardBreak(p: ParticleSystem, x: number, y: number): void {
  p.emit({
    x, y, count: 12, color: WARD_GOLD,
    speedMin: 30, speedMax: 90, sizeMin: 1, sizeMax: 2, lifeMin: 0.15, lifeMax: 0.35,
    gravity: 90, friction: 0.9, fadeOut: true, priority: 1,
  });
}

/** Simyacı pasifi: iksir buharı. */
export function emitPuff(p: ParticleSystem, x: number, y: number, radius: number): void {
  p.emit({
    x, y, count: 20, color: PUFF_COLORS,
    speedMin: radius * 0.6, speedMax: radius * 2,
    sizeMin: 1, sizeMax: 3, lifeMin: 0.35, lifeMax: 0.8,
    gravity: -24, friction: 0.92, fadeOut: true, shrink: true, priority: 1,
  });
}
