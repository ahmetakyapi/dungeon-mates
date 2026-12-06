// ==========================================
// Dungeon Mates — takım sistemleri çizimi (renderer/CoopFx.ts)
//
// `GameState.coop` (shared/coop.ts) → dünyada okunur işaretler:
//   zemin katmanı   takım odası taşları / kolları ve ödül sandığı, işaretlerin
//                   yer halkası, uyum halkaları
//   üst katman      işaret iğneleri (ekran dışındakiler kenarda ok), uyumun
//                   iki kahramanı birleştiren bağ ışını, sözler kahramanın
//                   başında, ayrılmış / zarlanan silahın üstünde sahibi
//
// Her şey durum farkından: yeni bir uyum ilk görüldüğü anda saat tutulur (sabit
// halka tampon). Karede bellek ayrılmaz; metinler durumdaki dizgelerdir ve
// netlik geçişine (WorldText) gider.
// ==========================================

import type { GameState, PlayerState, CoopState } from '../../../shared/types';
import {
  TILE_SIZE, PING_INFO, SYNERGY_INFO, EMOTE_TEXT, CLASS_STATS,
  COOP_ROOM_DORMANT, COOP_ROOM_READY, COOP_ROOM_DONE,
} from '../../../shared/types';
import { TextKind, type WorldText } from './WorldText';
import { HERO_HEAD_ROOM } from './HeroSprites';
/** In-game head room (GameRenderer HERO_GAME_SCALE 0.74). */
const GAME_HEAD_ROOM = Math.round(HERO_HEAD_ROOM * 0.74);

const T = TILE_SIZE;
const FX_SLOTS = 8;
/** Uyum halkası ve bağ ışınının ömrü (sn). */
const RING_SEC = 0.7;
const LINK_SEC = 0.9;

function rect(ctx: CanvasRenderingContext2D, color: string, x: number, y: number, w: number, h: number): void {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

export class CoopFx {
  /** Son görülen uyumlar: sıra numarası ve ilk görüldüğü an (ms). */
  private readonly seenSeq = new Float64Array(FX_SLOTS);
  private readonly seenAt = new Float64Array(FX_SLOTS);
  private nextSlot = 0;
  private lastSeq = 0;

  /** Yeni uyumların saatini tut (sıra numarası artarak gelir). */
  private track(coop: CoopState, now: number): void {
    const fx = coop.fx;
    for (let i = 0; i < fx.length; i++) {
      const f = fx[i];
      if (f.seq <= this.lastSeq) continue;
      this.lastSeq = f.seq;
      this.seenSeq[this.nextSlot] = f.seq;
      this.seenAt[this.nextSlot] = now;
      this.nextSlot = (this.nextSlot + 1) % FX_SLOTS;
    }
  }

  private ageOf(seq: number, now: number): number {
    for (let i = 0; i < FX_SLOTS; i++) if (this.seenSeq[i] === seq) return (now - this.seenAt[i]) / 1000;
    return 99;
  }

  /** Index of the youngest synergy younger than `maxAge` seconds, or -1. */
  private youngest(fx: CoopState['fx'], now: number, maxAge: number): number {
    let best = -1;
    let bestAge = maxAge;
    for (let i = 0; i < fx.length; i++) {
      const age = this.ageOf(fx[i].seq, now);
      if (age <= bestAge) { bestAge = age; best = i; }
    }
    return best;
  }

  // ---------------------------------------------------------------------------
  // Zemin
  // ---------------------------------------------------------------------------

  renderGround(ctx: CanvasRenderingContext2D, state: GameState, camX: number, camY: number, frame: number, now: number): void {
    const coop = state.coop;
    if (!coop) return;
    this.track(coop, now);

    // Takım odaları
    const rooms = coop.rooms;
    for (let i = 0; i < rooms.length; i++) {
      const cr = rooms[i];
      const dormant = cr.status === COOP_ROOM_DORMANT;
      const done = cr.status === COOP_ROOM_DONE;
      const glow = cr.status === COOP_ROOM_READY ? 0.55 + Math.sin(frame * 0.25) * 0.2 : 0;
      for (let k = 0; k < 2; k++) {
        const sx = Math.floor(cr.pts[k * 2] * T - camX);
        const sy = Math.floor(cr.pts[k * 2 + 1] * T - camY);
        const on = (cr.mask & (1 << k)) !== 0;
        if (cr.kind === 'twin') {
          // Mühür taşı: koyu levha, ortada halka; basılınca parlar.
          rect(ctx, 'rgba(0,0,0,0.35)', sx, sy + T - 3, T, 3);
          rect(ctx, dormant ? '#2a2a33' : '#2d3442', sx + 1, sy + 1, T - 2, T - 2);
          rect(ctx, dormant ? '#3a3a45' : '#465066', sx + 1, sy + 1, T - 2, 1);
          const ring = done ? '#6b7280' : on ? '#ccfbf1' : dormant ? '#4b5563' : '#5eead4';
          ctx.strokeStyle = ring;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(sx + T / 2, sy + T / 2, T * 0.3, 0, Math.PI * 2);
          ctx.stroke();
          if (on || glow > 0) {
            ctx.globalAlpha = on ? 0.55 : glow * 0.35;
            rect(ctx, on ? '#99f6e4' : '#2dd4bf', sx + T / 2 - 2, sy + T / 2 - 2, 4, 4);
            ctx.globalAlpha = 1;
          }
        } else {
          // Kol: taban ve sap; çekilince sap aşağıda ve yanık.
          rect(ctx, 'rgba(0,0,0,0.35)', sx + 2, sy + T - 3, T - 4, 3);
          rect(ctx, dormant ? '#33302c' : '#4a3a28', sx + 3, sy + T - 6, T - 6, 4);
          const down = on || done;
          ctx.strokeStyle = done ? '#6b7280' : on ? '#fde68a' : dormant ? '#57534e' : '#d6a85a';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(sx + T / 2, sy + T - 6);
          ctx.lineTo(sx + T / 2 + (down ? 5 : -5), sy + (down ? T - 9 : 3));
          ctx.stroke();
          rect(ctx, down ? '#fbbf24' : '#b45309', sx + T / 2 + (down ? 4 : -6), sy + (down ? T - 11 : 1), 3, 3);
          if (glow > 0 && !on) {
            ctx.globalAlpha = glow * 0.3;
            rect(ctx, '#fcd34d', sx + 1, sy + 1, T - 2, T - 2);
            ctx.globalAlpha = 1;
          }
        }
      }
      // İkiz Mühür: iki taş birden basılıyken aralarında bağ ışını.
      if (cr.kind === 'twin' && cr.mask === 3 && !done) {
        ctx.globalAlpha = 0.5 + Math.sin(frame * 0.5) * 0.25;
        ctx.strokeStyle = '#99f6e4';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cr.pts[0] * T + T / 2 - camX, cr.pts[1] * T + T / 2 - camY);
        ctx.lineTo(cr.pts[2] * T + T / 2 - camX, cr.pts[3] * T + T / 2 - camY);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      // Ödül sandığı ve ilerlemesi.
      const cx = Math.floor(cr.cx * T - camX);
      const cy = Math.floor(cr.cy * T - camY);
      rect(ctx, 'rgba(0,0,0,0.35)', cx + 1, cy + T - 3, T - 2, 3);
      rect(ctx, done ? '#3b3226' : '#5b3a1e', cx + 2, cy + 6, T - 4, 8);
      rect(ctx, done ? '#6b5a3a' : '#d4a43a', cx + 2, cy + 6, T - 4, 1);
      rect(ctx, done ? '#6b5a3a' : '#d4a43a', cx + 7, cy + 8, 2, 4);
      if (!done) rect(ctx, '#3a2412', cx + 2, cy + 4, T - 4, 2);
      if (!dormant && !done && cr.need > 0) {
        const p = Math.min(1, cr.prog / cr.need);
        ctx.strokeStyle = 'rgba(0,0,0,0.5)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cx + T / 2, cy + T / 2, T * 0.75, 0, Math.PI * 2);
        ctx.stroke();
        if (p > 0) {
          ctx.strokeStyle = cr.kind === 'twin' ? '#5eead4' : '#fbbf24';
          ctx.beginPath();
          ctx.arc(cx + T / 2, cy + T / 2, T * 0.75, -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2);
          ctx.stroke();
        }
      }
    }

    // İşaretlerin yer halkası
    const pings = coop.pings;
    for (let i = 0; i < pings.length; i++) {
      const pg = pings[i];
      const info = PING_INFO[pg.kind];
      const left = pg.until - state.tick;
      if (left <= 0) continue;
      let wx = pg.x * T;
      let wy = pg.y * T;
      if (pg.on === 'monster' && pg.target) {
        const m = state.monsters[pg.target];
        if (m && m.alive) { wx = m.position.x * T + T / 2; wy = m.position.y * T + T * 0.85; }
      }
      const pulse = (frame % 16) / 16;
      ctx.globalAlpha = Math.min(1, left / 20) * (1 - pulse) * 0.8;
      ctx.strokeStyle = info.color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(wx - camX, wy - camY, 4 + pulse * 9, (4 + pulse * 9) * 0.55, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = Math.min(1, left / 20) * 0.9;
      ctx.beginPath();
      ctx.ellipse(wx - camX, wy - camY, 4, 2.2, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // Uyum halkaları. [calm-telegraph] Only the youngest: in a four-hero boss
    // fight Çapraz Ateş fires every few hits and its rings stacked round the
    // boss into a pile of red concentric ellipses that read like a telegraph.
    const fx = coop.fx;
    const ringI = this.youngest(fx, now, RING_SEC);
    if (ringI >= 0) {
      const f = fx[ringI];
      const age = this.ageOf(f.seq, now);
      const t = age / RING_SEC;
      const r = Math.max(6, f.r * T) * (0.3 + 0.7 * t);
      ctx.globalAlpha = (1 - t) * 0.6;
      ctx.strokeStyle = SYNERGY_INFO[f.id].color;
      ctx.lineWidth = 1.5 * (1 - t) + 0.5;
      ctx.beginPath();
      ctx.ellipse((f.x + 0.5) * T - camX, (f.y + 0.6) * T - camY, r, r * 0.6, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  // ---------------------------------------------------------------------------
  // Üst katman
  // ---------------------------------------------------------------------------

  renderOverlay(
    ctx: CanvasRenderingContext2D, state: GameState, camX: number, camY: number,
    viewW: number, viewH: number, frame: number, now: number, text: WorldText, localId: string,
  ): void {
    const coop = state.coop;
    if (!coop) return;
    const players = state.players;

    // Uyumun bağ ışını: iki kahraman arasında kısa bir parıltı, adı havada.
    // Only the youngest synergy (its name was stacking over the boss).
    const fx = coop.fx;
    const linkI = this.youngest(fx, now, LINK_SEC + 0.6);
    if (linkI >= 0) {
      const f = fx[linkI];
      const age = this.ageOf(f.seq, now);
      const color = SYNERGY_INFO[f.id].color;
      const a = players[f.a];
      const b = f.b ? players[f.b] : undefined;
      if (a && b && age <= LINK_SEC) {
        const t = age / LINK_SEC;
        ctx.globalAlpha = (1 - t) * 0.9;
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        const ax = a.position.x * T + T / 2 - camX;
        const ay = a.position.y * T + T / 2 - camY;
        const bx = b.position.x * T + T / 2 - camX;
        const by = b.position.y * T + T / 2 - camY;
        ctx.moveTo(ax, ay);
        // A slight arc, so the link reads as a bond rather than a laser.
        ctx.quadraticCurveTo((ax + bx) / 2, (ay + by) / 2 - 10, bx, by);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      const lift = Math.min(1, age / 0.25);
      const fade = age > LINK_SEC ? 1 - (age - LINK_SEC) / 0.6 : 1;
      text.push(TextKind.Label, (f.x + 0.5) * T - camX, (f.y - 0.6) * T - camY - lift * 8, 5, f.name, color, '#120a04', Math.max(0, fade));
    }

    // İşaret iğneleri; ekran dışındakiler kenarda ok.
    const pings = coop.pings;
    for (let i = 0; i < pings.length; i++) {
      const pg = pings[i];
      const left = pg.until - state.tick;
      if (left <= 0) continue;
      const info = PING_INFO[pg.kind];
      let wx = pg.x * T;
      let wy = pg.y * T;
      if (pg.on === 'monster' && pg.target) {
        const m = state.monsters[pg.target];
        if (m && m.alive) { wx = m.position.x * T + T / 2; wy = m.position.y * T; }
      }
      const sx = wx - camX;
      const sy = wy - camY;
      const alpha = Math.min(1, left / 20);
      const margin = 10;
      if (sx < margin || sy < margin + 6 || sx > viewW - margin || sy > viewH - margin) {
        const ex = Math.max(margin, Math.min(viewW - margin, sx));
        const ey = Math.max(margin + 6, Math.min(viewH - margin, sy));
        const ang = Math.atan2(sy - ey, sx - ex);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = info.color;
        ctx.beginPath();
        ctx.moveTo(ex + Math.cos(ang) * 6, ey + Math.sin(ang) * 6);
        ctx.lineTo(ex + Math.cos(ang + 2.4) * 5, ey + Math.sin(ang + 2.4) * 5);
        ctx.lineTo(ex + Math.cos(ang - 2.4) * 5, ey + Math.sin(ang - 2.4) * 5);
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = 1;
        continue;
      }
      const bob = Math.sin(frame * 0.3 + i) * 1.5;
      // A marker on a hero (a touch ping lands at your feet) rises above the head:
      // heroes draw last (hero overlay pass) and would cover it.
      let lift = 0;
      if (pg.on !== 'monster') {
        for (const pid in players) {
          const hp = players[pid];
          if (!hp.alive) continue;
          const hx = hp.position.x + 0.5 - pg.x;
          const hy = pg.y - hp.position.y;
          if (hx > -0.9 && hx < 0.9 && hy > -0.4 && hy < 1.8) { lift = GAME_HEAD_ROOM + 4; break; }
        }
      }
      const py = sy - 14 - lift + bob;
      ctx.globalAlpha = alpha;
      // Iğne: koyu kenarlı elmas, içinde türün işareti.
      ctx.fillStyle = '#0b0807';
      ctx.beginPath();
      ctx.moveTo(sx, py - 7); ctx.lineTo(sx + 6, py); ctx.lineTo(sx, py + 7); ctx.lineTo(sx - 6, py);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = info.color;
      ctx.beginPath();
      ctx.moveTo(sx, py - 5.5); ctx.lineTo(sx + 4.5, py); ctx.lineTo(sx, py + 5.5); ctx.lineTo(sx - 4.5, py);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#0b0807';
      switch (pg.kind) {
        case 'danger': rect(ctx, '#0b0807', sx - 0.5, py - 3, 1.5, 3.5); rect(ctx, '#0b0807', sx - 0.5, py + 1.5, 1.5, 1.5); break;
        case 'attack':
          ctx.strokeStyle = '#0b0807'; ctx.lineWidth = 1.2;
          ctx.beginPath(); ctx.moveTo(sx - 2.5, py - 2.5); ctx.lineTo(sx + 2.5, py + 2.5);
          ctx.moveTo(sx + 2.5, py - 2.5); ctx.lineTo(sx - 2.5, py + 2.5); ctx.stroke();
          break;
        case 'loot': ctx.beginPath(); ctx.arc(sx, py, 2, 0, Math.PI * 2); ctx.fill(); break;
        case 'help': rect(ctx, '#0b0807', sx - 0.6, py - 2.5, 1.4, 5); rect(ctx, '#0b0807', sx - 2.5, py - 0.6, 5, 1.4); break;
        default: ctx.beginPath(); ctx.moveTo(sx - 2.5, py - 1); ctx.lineTo(sx + 2.5, py - 1); ctx.lineTo(sx, py + 2.5); ctx.closePath(); ctx.fill();
      }
      // Stem down to the ground.
      ctx.fillStyle = info.color;
      ctx.globalAlpha = alpha * 0.6;
      ctx.fillRect(sx - 0.5, py + 7, 1, Math.max(0, sy - py - 8));
      ctx.globalAlpha = 1;
      const by = players[pg.by];
      // Lifted over a head: the word goes beside the pin, not into the HUD above.
      if (lift) text.push(TextKind.Item, sx + 9 + info.label.length * 1.6, py, 3.6, info.label, info.color, '#05060b', alpha, '', 0);
      else text.push(TextKind.Item, sx, py - 12, 3.6, info.label, info.color, '#05060b', alpha, '', 0);
      if (by && pg.by !== localId) text.push(TextKind.Item, sx, py + 13 + (sy - py > 20 ? 0 : 6), 3, by.name, '#d6cfc2', '#05060b', alpha * 0.85);
    }

    // Sözler: kahramanın başının üstünde (isim etiketinin üstüne kaldırılır).
    const emotes = coop.emotes;
    for (let i = 0; i < emotes.length; i++) {
      const e = emotes[i];
      if (e.until <= state.tick) continue;
      const pl: PlayerState | undefined = players[e.by];
      if (!pl) continue;
      const fade = Math.min(1, (e.until - state.tick) / 10);
      text.push(TextKind.Tag, pl.position.x * T + T / 2 - camX, pl.position.y * T - camY - GAME_HEAD_ROOM - 12, 4,
        EMOTE_TEXT[e.id], '#fff4dc', '#05060b', fade, '', pl.id === localId ? 1 : 0);
    }

    // Ayrılmış / zarlanan silahların üstünde sahibi.
    const claims = coop.claims;
    for (let i = 0; i < claims.length; i++) {
      const c = claims[i];
      const item = state.loot[c.lootId];
      const owner = players[c.owner];
      if (!item || !owner || c.until <= state.tick) continue;
      text.push(TextKind.Item, item.position.x * T + T / 2 - camX, item.position.y * T - camY - 25, 3.4,
        owner.name, CLASS_STATS[owner.class].color, '#05060b', 0.95);
    }
    const rolls = coop.rolls;
    for (let i = 0; i < rolls.length; i++) {
      const r = rolls[i];
      const item = state.loot[r.lootId];
      if (!item || r.roll !== 0) continue;
      text.push(TextKind.Item, item.position.x * T + T / 2 - camX, item.position.y * T - camY - 25, 3.4,
        'Zar Atılıyor', '#fde68a', '#05060b', 0.6 + Math.sin(frame * 0.4) * 0.3);
    }
  }
}
