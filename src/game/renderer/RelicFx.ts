// ==========================================
// Dungeon Mates — Kalıntı Görselleri
//
// Sefer içi build'in iki görünüm kancası (shared/relics.ts):
//   · Ruhlar (`PlayerState.wisps`): oyuncunun çevresinde dönen küçük piksel
//     ışık ruhları (yumuşak çekirdek + hale, WorldFx). Vuruşu sunucu yapar; burada yalnız kaç tane olduğu çizilir.
//   · Evrilmiş silah (`PlayerState.evolved`): evrimin renginde, ayakta nabız
//     atan basamaklı bir hale ve yukarı süzülen iki kıvılcım.
// Kare başına nesne üretilmez; yalnız fillRect.
// ==========================================

import { glowSprite, softDot } from './WorldFx';
import { EVOLUTIONS, TILE_SIZE, isEvolutionId, type PlayerState, type Vec2 } from '../../../shared/types';

type Ctx = CanvasRenderingContext2D;

const WISP_COLOR = '#c4b5fd';
const WISP_CORE = '#f5f3ff';
const WISP_RADIUS = 15;
/** Basamaklı hale satırları: [yarı genişlik]. */
const SPARKS = 3;

export function renderRelicFx(
  ctx: Ctx,
  players: readonly PlayerState[],
  renderPos: ReadonlyMap<string, Vec2>,
  camX: number,
  camY: number,
  frame: number,
): void {
  const prevAlpha = ctx.globalAlpha;
  for (let i = 0; i < players.length; i++) {
    const p = players[i];
    if (!p.alive || (!p.wisps && !p.evolved)) continue;
    const pos = renderPos.get(p.id) ?? p.position;
    const cx = Math.floor(pos.x * TILE_SIZE - camX + TILE_SIZE / 2);
    const feetY = Math.floor(pos.y * TILE_SIZE - camY + TILE_SIZE - 2);

    if (p.evolved && isEvolutionId(p.evolved)) {
      const color = EVOLUTIONS[p.evolved].color;
      const pulse = 0.5 + Math.sin(frame * 0.1) * 0.5;
      // Ring on the floor around the feet (the HP bar sits right under them):
      // a soft band with a crisp inner line.
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.18 + pulse * 0.14;
      ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.ellipse(cx, feetY - 4, 13, 5, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = 0.55 + pulse * 0.3;
      ctx.lineWidth = 0.7;
      ctx.beginPath(); ctx.ellipse(cx, feetY - 4, 13, 5, 0, 0, Math.PI * 2); ctx.stroke();
      // Sparks rising up the figure, offset in phase.
      const spark = softDot(color);
      for (let k = 0; k < SPARKS && spark; k++) {
        const t = ((frame * 0.7 + k * 17 + i * 7) % 50) / 50;
        const side = k % 2 === 0 ? -1 : 1;
        const sx = cx + side * (8 + k * 2) + Math.sin((frame + k * 30) * 0.08) * 2;
        const sy = feetY - 4 - t * 34;
        ctx.globalAlpha = 0.95 * (1 - t);
        ctx.drawImage(spark, sx - 2.4, sy - 2.4, 4.8, 4.8);
      }
    }

    const n = Math.min(4, p.wisps ?? 0);
    if (n > 0) {
      const midY = feetY - 20;
      const halo = glowSprite(WISP_COLOR);
      const core = softDot(WISP_CORE);
      for (let k = 0; k < n && halo && core; k++) {
        const a = frame * 0.06 + (k * Math.PI * 2) / n;
        const wx = cx + Math.cos(a) * WISP_RADIUS;
        const wy = midY + Math.sin(a) * WISP_RADIUS * 0.45 + Math.sin(frame * 0.15 + k) * 1.5;
        ctx.globalAlpha = 0.8;
        ctx.drawImage(halo, wx - 6, wy - 6, 12, 12);
        ctx.globalAlpha = 1;
        ctx.drawImage(core, wx - 2.6, wy - 2.6, 5.2, 5.2);
      }
    }
  }
  ctx.globalAlpha = prevAlpha;
}
