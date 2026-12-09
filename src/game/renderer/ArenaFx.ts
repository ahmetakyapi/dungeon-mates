// ==========================================================================
// Antrenman ve Düello — zemin çizimi ([training] [duel])
//
// Düello: güvenli halka (dışı kızıl perde, kenarda nabız atan kesikli çizgi), kahramanın
// ayağında takım rengi halka, yere serilişte genişleyen halka. Antrenman: kuklanın ayağında
// hedef halkası (durumunun renginde). Hepsi durumdan (`GameState.duel`, `.training`,
// `MonsterState.dummy`) türetilir; ayrı olay yok. Render döngüsünde bellek ayrılmaz.
// GameRenderer'da tek satır: güç kürelerinin hemen ardından (`renderArenaGround`).
// ==========================================================================
import { GROUND_OFFSET_X, GROUND_OFFSET_Y } from './SkillFx';
import {
  DUEL_TEAM_INFO, DUEL_TUNING, DUMMY_ELEMENT_INFO, TILE_SIZE,
  type GameState,
} from '../../../shared/types';

const TAU = Math.PI * 2;
const RING_DASH: number[] = [10, 7];
const NO_DASH: number[] = [];

/** Zemin katmanı: varlıkların altında. */
export function renderArenaGround(
  ctx: CanvasRenderingContext2D, state: GameState, camX: number, camY: number,
  viewW: number, viewH: number, frame: number,
): void {
  const duel = state.duel;
  if (duel) {
    const cx = duel.ring.x * TILE_SIZE - camX + GROUND_OFFSET_X;
    const cy = duel.ring.y * TILE_SIZE - camY + GROUND_OFFSET_Y;
    const r = duel.ring.r * TILE_SIZE;
    const fight = duel.phase === 'fight';
    const closing = fight && duel.ring.r < DUEL_TUNING.ringStartR - 0.05;
    // Halkanın dışı: dövüşte ve daralırken kızıl perde (çift yönlü yol: dikdörtgen + ters daire).
    if (closing) {
      ctx.save();
      ctx.globalAlpha = 0.22 + Math.sin(frame * 0.08) * 0.05;
      ctx.fillStyle = '#7f1d1d';
      ctx.beginPath();
      ctx.rect(0, 0, viewW, viewH);
      ctx.arc(cx, cy, r, 0, TAU, true);
      ctx.fill();
      ctx.restore();
    }
    // Kenar: daralırken kor rengi, nabızlı; beklerken soluk altın.
    ctx.save();
    ctx.lineWidth = closing ? 3 : 2;
    ctx.strokeStyle = closing ? '#fb923c' : '#facc15';
    ctx.globalAlpha = closing ? 0.75 + Math.sin(frame * 0.2) * 0.2 : 0.35;
    ctx.setLineDash(RING_DASH);
    ctx.lineDashOffset = -frame * 0.6;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, TAU);
    ctx.stroke();
    ctx.setLineDash(NO_DASH);
    ctx.restore();

    // Takım halkaları.
    ctx.save();
    ctx.lineWidth = 2;
    for (const id in state.players) {
      const p = state.players[id];
      const team = duel.teams[id];
      if (team === undefined || !p.alive) continue;
      const px = p.position.x * TILE_SIZE - camX + GROUND_OFFSET_X;
      const py = p.position.y * TILE_SIZE - camY + GROUND_OFFSET_Y;
      if (px < -20 || py < -20 || px > viewW + 20 || py > viewH + 20) continue;
      ctx.strokeStyle = DUEL_TEAM_INFO[team].color;
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.ellipse(px, py + 3, 9, 4, 0, 0, TAU);
      ctx.stroke();
    }
    ctx.restore();

    // Yere seriliş: genişleyen iki halka (kaybeden takımın renginde).
    const showTicks = DUEL_TUNING.killShowTicks;
    for (let i = 0; i < duel.kills.length; i++) {
      const k = duel.kills[i];
      const age = state.tick - k.tick;
      if (age < 0 || age > showTicks) continue;
      const t = age / showTicks;
      const kx = k.x * TILE_SIZE - camX + GROUND_OFFSET_X;
      const ky = k.y * TILE_SIZE - camY + GROUND_OFFSET_Y;
      const team = duel.teams[k.victimId];
      ctx.save();
      ctx.strokeStyle = team === undefined ? '#f8fafc' : DUEL_TEAM_INFO[team].color;
      ctx.lineWidth = 3 * (1 - t) + 1;
      ctx.globalAlpha = 1 - t;
      ctx.beginPath();
      ctx.arc(kx, ky, 6 + t * 34, 0, TAU);
      ctx.stroke();
      ctx.globalAlpha = (1 - t) * 0.6;
      ctx.beginPath();
      ctx.arc(kx, ky, 3 + t * 18, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
  }

  const training = state.training;
  if (training) {
    ctx.save();
    ctx.lineWidth = 1.5;
    for (let i = 0; i < training.dummies.length; i++) {
      const d = training.dummies[i];
      const m = state.monsters[d.id];
      if (!m) continue;
      const mx = m.position.x * TILE_SIZE - camX + GROUND_OFFSET_X;
      const my = m.position.y * TILE_SIZE - camY + GROUND_OFFSET_Y;
      if (mx < -24 || my < -24 || mx > viewW + 24 || my > viewH + 24) continue;
      const color = DUMMY_ELEMENT_INFO[d.element].color;
      // Hedef halkası: dış halka + iç nokta; vurulurken (zincir sürüyor) parlar.
      const hot = d.combo > 0 && d.dps > 0;
      ctx.strokeStyle = color;
      ctx.globalAlpha = hot ? 0.9 : 0.5;
      ctx.beginPath();
      ctx.ellipse(mx, my + 3, 11, 5, 0, 0, TAU);
      ctx.stroke();
      ctx.globalAlpha = hot ? 0.6 : 0.3;
      ctx.beginPath();
      ctx.ellipse(mx, my + 3, 6 + (hot ? Math.sin(frame * 0.3) : 0), 2.6, 0, 0, TAU);
      ctx.stroke();
      if (d.armored) {
        ctx.globalAlpha = 0.7;
        ctx.strokeStyle = '#e2e8f0';
        ctx.beginPath();
        ctx.ellipse(mx, my + 3, 14, 6.4, 0, 0, TAU);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
}
