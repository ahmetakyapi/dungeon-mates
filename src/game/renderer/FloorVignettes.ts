// [vignette] Floor set pieces: a room is a place, not a sheet of stone. Each
// room gets one or two flat scenes painted into the ground bake — a puddle,
// a moss carpet, broken flagstones, a leaf drift, a lava seam — picked from its
// floor's set. They are walk-over (never collision), seeded from the room, so
// every client sees the same; drawn only while a chunk bakes (no frame cost).
// A scene that crosses a chunk edge is drawn in each chunk from the same seed.
const V_MOSS = 0;
const V_FLAGS = 1;
const V_PUDDLE = 2;
const V_SCORCH = 3;
const V_SCRAP = 4;
const V_LEAVES = 5;
const V_CLOTH = 6;
const V_SILK = 7;
const V_LICHEN = 8;
const V_POOL = 9;
const V_PAGES = 10;
const V_SHROOMS = 11;
const V_LAVA = 12;
const V_ASH = 13;
const V_RUNES = 14;

export type Vignette = { kind: number; x: number; y: number; r: number; seed: number; rx0: number; ry0: number; rx1: number; ry1: number };

/** Scenes per themed floor (1-10); repeats weight the pick. */
export const VIGNETTES_BY_FLOOR: Readonly<Record<number, readonly number[]>> = {
  1: [V_MOSS, V_MOSS, V_FLAGS, V_LEAVES],
  2: [V_PUDDLE, V_PUDDLE, V_MOSS, V_FLAGS],
  3: [V_SCORCH, V_SCRAP, V_SCRAP, V_FLAGS],
  4: [V_LEAVES, V_LEAVES, V_CLOTH, V_FLAGS],
  5: [V_SILK, V_SILK, V_LICHEN, V_POOL],
  6: [V_PAGES, V_PAGES, V_LICHEN, V_FLAGS],
  7: [V_MOSS, V_SHROOMS, V_SHROOMS, V_POOL],
  8: [V_LAVA, V_LAVA, V_ASH, V_SCORCH],
  9: [V_RUNES, V_ASH, V_ASH, V_FLAGS],
  10: [V_LAVA, V_ASH, V_SCORCH, V_RUNES],
};

/** Light a scene gives off (colour, radius px, intensity), or null. */
export function vignetteLight(kind: number): [string, number, number] | null {
  switch (kind) {
    case V_LICHEN: return ['#4ff0c4', 40, 0.42];
    case V_POOL: return ['#5ee0e8', 44, 0.4];
    case V_SHROOMS: return ['#ee78de', 36, 0.42];
    case V_LAVA: return ['#ff6a26', 36, 0.34];
    case V_RUNES: return ['#8ab8ff', 30, 0.3];
    default: return null;
  }
}

function rng(seed: number): () => number {
  let s = (seed >>> 0) || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

/** World-space bounds the scene may paint into (its square, clipped to its room). */
export function vignetteBounds(v: Vignette): [number, number, number, number] {
  // Blobs reach ~1.25 r from the centre; a tighter square left a straight seam at
  // the edge of the ground chunk that the bake skipped.
  const p = v.r * 1.4 + 8;
  return [Math.max(v.rx0, v.x - p), Math.max(v.ry0, v.y - p), Math.min(v.rx1, v.x + p), Math.min(v.ry1, v.y + p)];
}

/** An irregular closed blob of `n` points round (cx, cy). */
function blob(g: CanvasRenderingContext2D, R: () => number, cx: number, cy: number, rx: number, ry: number, n = 10, jag = 0.3): void {
  g.beginPath();
  const pts = n;
  let fx = 0, fy = 0;
  for (let i = 0; i <= pts + 1; i++) {
    const a = ((i % pts) / pts) * Math.PI * 2;
    const k = 1 - jag / 2 + R() * jag;
    const x = cx + Math.cos(a) * rx * k;
    const y = cy + Math.sin(a) * ry * k;
    if (i === 0) { g.moveTo(x, y); fx = x; fy = y; } else if (i <= pts) g.lineTo(x, y);
  }
  g.lineTo(fx, fy);
  g.closePath();
}

export function drawVignette(g: CanvasRenderingContext2D, v: Vignette): void {
  const R = rng(v.seed);
  g.save();
  g.beginPath();
  g.rect(v.rx0, v.ry0, v.rx1 - v.rx0, v.ry1 - v.ry0);
  g.clip();
  g.lineJoin = 'round';
  g.lineCap = 'round';
  const { x, y, r } = v;
  switch (v.kind) {
    case V_MOSS: {
      // Two tones of soft blobs, then tufts on the rim.
      for (let i = 0; i < 9; i++) {
        const a = R() * Math.PI * 2, d = R() * r * 0.6;
        g.fillStyle = i % 3 === 0 ? 'rgba(58,96,52,0.34)' : 'rgba(92,140,70,0.28)';
        blob(g, R, x + Math.cos(a) * d, y + Math.sin(a) * d * 0.7, r * (0.3 + R() * 0.25), r * (0.22 + R() * 0.18), 9, 0.4);
        g.fill();
      }
      g.lineWidth = 0.8;
      for (let i = 0; i < 26; i++) {
        const a = R() * Math.PI * 2, d = r * (0.35 + R() * 0.5);
        const tx = x + Math.cos(a) * d, ty = y + Math.sin(a) * d * 0.7;
        g.strokeStyle = R() < 0.5 ? 'rgba(150,196,96,0.75)' : 'rgba(96,150,70,0.75)';
        g.beginPath();
        g.moveTo(tx, ty); g.lineTo(tx - 1.2, ty - 2.6 - R() * 1.5);
        g.moveTo(tx, ty); g.lineTo(tx + 0.4, ty - 3 - R() * 1.5);
        g.moveTo(tx, ty); g.lineTo(tx + 1.6, ty - 2.2 - R());
        g.stroke();
      }
      break;
    }
    case V_FLAGS: {
      // Sunken, cracked slabs: thin dark grout, each slab its own tone, a few lifted edges.
      const n = 4;
      const s = (r * 2) / n;
      for (let j = 0; j < n; j++) {
        for (let i = 0; i < n; i++) {
          const corner = (i === 0 || i === n - 1) && (j === 0 || j === n - 1);
          if (corner && R() < 0.6) continue;
          const sx = x - r + i * s + (j % 2) * s * 0.35 + (R() - 0.5) * 1.5;
          const sy = y - r * 0.75 + j * s * 0.75 + (R() - 0.5) * 1.5;
          const w = s - 1.2, h = s * 0.75 - 1.2;
          g.fillStyle = 'rgba(16,12,10,0.34)';
          g.beginPath();
          g.moveTo(sx - 0.6, sy - 0.6); g.lineTo(sx + w + 0.6, sy - 0.6 + R()); g.lineTo(sx + w + 0.6, sy + h + 0.6); g.lineTo(sx - 0.6, sy + h + 0.6 - R());
          g.closePath();
          g.fill();
          const tone = R();
          g.fillStyle = tone < 0.4 ? 'rgba(196,186,166,0.42)' : tone < 0.8 ? 'rgba(168,160,144,0.42)' : 'rgba(120,112,100,0.4)';
          g.fillRect(sx, sy, w, h);
          g.fillStyle = 'rgba(255,250,235,0.18)';
          g.fillRect(sx, sy, w, 0.8);
          g.fillStyle = 'rgba(0,0,0,0.16)';
          g.fillRect(sx, sy + h - 0.8, w, 0.8);
          if (R() < 0.45) {
            g.strokeStyle = 'rgba(30,24,20,0.5)'; g.lineWidth = 0.5;
            g.beginPath();
            g.moveTo(sx + R() * w, sy + 0.5); g.lineTo(sx + R() * w, sy + h * 0.5); g.lineTo(sx + R() * w, sy + h - 0.5);
            g.stroke();
          }
          if (R() < 0.25) {
            // A tuft in the seam.
            g.strokeStyle = 'rgba(110,150,80,0.7)'; g.lineWidth = 0.6;
            g.beginPath(); g.moveTo(sx + w, sy + h); g.lineTo(sx + w - 1, sy + h - 2.4); g.moveTo(sx + w, sy + h); g.lineTo(sx + w + 1, sy + h - 2); g.stroke();
          }
        }
      }
      for (let i = 0; i < 6; i++) {
        const cx = x + (R() - 0.5) * r * 2.4, cy = y + (R() - 0.5) * r * 1.8;
        g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(cx, cy + 0.6, 2, 1.2);
        g.fillStyle = 'rgba(176,166,150,0.8)'; g.fillRect(cx, cy, 2, 1.4);
      }
      break;
    }
    case V_PUDDLE:
    case V_POOL: {
      const pool = v.kind === V_POOL;
      // Dark wet rim, the water, a sky streak, ripples.
      g.fillStyle = pool ? 'rgba(10,40,44,0.42)' : 'rgba(20,24,30,0.32)';
      blob(g, R, x, y, r * 1.08, r * 0.66, 12, 0.22);
      g.fill();
      const gr = g.createRadialGradient(x - r * 0.2, y - r * 0.2, 0, x, y, r);
      if (pool) { gr.addColorStop(0, 'rgba(120,240,236,0.62)'); gr.addColorStop(1, 'rgba(24,110,120,0.5)'); }
      else { gr.addColorStop(0, 'rgba(170,196,214,0.55)'); gr.addColorStop(1, 'rgba(70,90,110,0.45)'); }
      g.fillStyle = gr;
      blob(g, R, x, y, r * 0.96, r * 0.56, 12, 0.2);
      g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.45)'; g.lineWidth = 1;
      g.beginPath();
      g.moveTo(x - r * 0.5, y - r * 0.2); g.lineTo(x - r * 0.1, y - r * 0.3);
      g.moveTo(x + r * 0.1, y - r * 0.12); g.lineTo(x + r * 0.35, y - r * 0.18);
      g.stroke();
      g.strokeStyle = pool ? 'rgba(200,255,250,0.35)' : 'rgba(230,240,250,0.3)'; g.lineWidth = 0.6;
      for (let i = 0; i < 2; i++) {
        const px = x + (R() - 0.5) * r, py = y + (R() - 0.5) * r * 0.4;
        g.beginPath(); g.ellipse(px, py, 2.5 + i * 2, 1.2 + i, 0, 0, Math.PI * 2); g.stroke();
      }
      break;
    }
    case V_SCORCH: {
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, 'rgba(14,10,8,0.6)'); gr.addColorStop(0.6, 'rgba(24,16,12,0.34)'); gr.addColorStop(1, 'rgba(24,16,12,0)');
      g.fillStyle = gr;
      g.save();
      g.translate(x, y); g.scale(1, 0.72); g.translate(-x, -y);
      g.fillRect(x - r, y - r, r * 2, r * 2);
      g.restore();
      g.strokeStyle = 'rgba(10,8,6,0.4)'; g.lineWidth = 0.9;
      for (let i = 0; i < 7; i++) {
        const a = R() * Math.PI * 2;
        g.beginPath();
        g.moveTo(x + Math.cos(a) * r * 0.3, y + Math.sin(a) * r * 0.22);
        g.lineTo(x + Math.cos(a) * r * (0.6 + R() * 0.3), y + Math.sin(a) * r * (0.42 + R() * 0.2));
        g.stroke();
      }
      break;
    }
    case V_SCRAP: {
      // Rust stain and smithy leavings: nails, a horseshoe, a bent bar.
      g.fillStyle = 'rgba(140,70,30,0.26)';
      blob(g, R, x, y, r * 0.8, r * 0.5, 10, 0.5); g.fill();
      g.fillStyle = 'rgba(100,46,20,0.3)';
      blob(g, R, x + r * 0.2, y + r * 0.05, r * 0.4, r * 0.25, 8, 0.5); g.fill();
      for (let i = 0; i < 9; i++) {
        const px = x + (R() - 0.5) * r * 1.8, py = y + (R() - 0.5) * r * 1.1, a = R() * Math.PI;
        g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 1.4;
        g.beginPath(); g.moveTo(px, py + 0.8); g.lineTo(px + Math.cos(a) * 4, py + 0.8 + Math.sin(a) * 2); g.stroke();
        g.strokeStyle = 'rgba(150,150,156,0.9)'; g.lineWidth = 0.9;
        g.beginPath(); g.moveTo(px, py); g.lineTo(px + Math.cos(a) * 4, py + Math.sin(a) * 2); g.stroke();
      }
      g.strokeStyle = 'rgba(30,30,34,0.55)'; g.lineWidth = 2.2;
      g.beginPath(); g.arc(x - r * 0.3, y + r * 0.1, 3.2, 0.3, Math.PI * 2 - 0.3); g.stroke();
      g.strokeStyle = 'rgba(120,120,128,0.95)'; g.lineWidth = 1.4;
      g.beginPath(); g.arc(x - r * 0.3, y, 3.2, 0.3, Math.PI * 2 - 0.3); g.stroke();
      break;
    }
    case V_LEAVES: {
      const cols = ['rgba(196,120,48,0.9)', 'rgba(170,70,40,0.9)', 'rgba(214,170,70,0.9)', 'rgba(130,96,50,0.9)'];
      for (let i = 0; i < 34; i++) {
        const a = R() * Math.PI * 2, d = Math.sqrt(R()) * r;
        const px = x + Math.cos(a) * d, py = y + Math.sin(a) * d * 0.7, rot = R() * Math.PI;
        g.save();
        g.translate(px, py); g.rotate(rot);
        g.fillStyle = 'rgba(0,0,0,0.25)';
        g.beginPath(); g.ellipse(0.4, 0.8, 2.6, 1.3, 0, 0, Math.PI * 2); g.fill();
        g.fillStyle = cols[Math.floor(R() * cols.length)];
        g.beginPath(); g.ellipse(0, 0, 2.6, 1.3, 0, 0, Math.PI * 2); g.fill();
        g.strokeStyle = 'rgba(80,40,20,0.6)'; g.lineWidth = 0.35;
        g.beginPath(); g.moveTo(-2.4, 0); g.lineTo(2.6, 0); g.stroke();
        g.restore();
      }
      break;
    }
    case V_CLOTH: {
      // A fallen, torn awning: striped cloth with a fold.
      const w = r * 1.8, h = r * 0.9, x0 = x - w / 2, y0 = y - h / 2;
      g.save();
      g.translate(x, y); g.rotate((R() - 0.5) * 0.5); g.translate(-x, -y);
      g.fillStyle = 'rgba(0,0,0,0.3)';
      g.fillRect(x0 + 1.5, y0 + 2, w, h);
      g.beginPath();
      g.moveTo(x0, y0); g.lineTo(x0 + w, y0 + 1);
      const teeth = 7;
      for (let i = 0; i <= teeth; i++) g.lineTo(x0 + w - (i / teeth) * w, y0 + h + (i % 2 ? -2.5 : 1) + R() * 1.5);
      g.closePath();
      g.save();
      g.clip();
      const stripe = w / 8;
      for (let i = 0; i < 9; i++) {
        g.fillStyle = i % 2 ? 'rgba(232,214,180,0.86)' : 'rgba(170,52,44,0.86)';
        g.fillRect(x0 + i * stripe, y0 - 2, stripe, h + 6);
      }
      const sh = g.createLinearGradient(x0, y0, x0, y0 + h);
      sh.addColorStop(0, 'rgba(255,255,255,0.12)'); sh.addColorStop(0.45, 'rgba(0,0,0,0.22)'); sh.addColorStop(0.55, 'rgba(255,255,255,0.08)'); sh.addColorStop(1, 'rgba(0,0,0,0.18)');
      g.fillStyle = sh;
      g.fillRect(x0, y0 - 2, w, h + 6);
      g.restore();
      g.restore();
      break;
    }
    case V_SILK: {
      // A web sheet across the floor: radial threads, sagging rings. Each thread
      // gets a dark shadow under it: pale threads alone blurred into a haze.
      const spokes = 9;
      const ang: number[] = [];
      for (let i = 0; i < spokes; i++) ang.push((i / spokes) * Math.PI * 2 + R() * 0.3);
      for (let pass = 0; pass < 2; pass++) {
        const oy = pass === 0 ? 0.7 : 0;
        g.lineWidth = pass === 0 ? 1 : 0.7;
        g.strokeStyle = pass === 0 ? 'rgba(10,14,18,0.32)' : 'rgba(240,242,248,0.62)';
        g.beginPath();
        for (const a of ang) { g.moveTo(x, y + oy); g.lineTo(x + Math.cos(a) * r, y + oy + Math.sin(a) * r * 0.7); }
        g.stroke();
        if (pass === 1) g.strokeStyle = 'rgba(240,242,248,0.48)';
        for (let k = 1; k <= 4; k++) {
          const d = (k / 4.4) * r;
          g.beginPath();
          for (let i = 0; i <= spokes; i++) {
            const a = ang[i % spokes];
            const px = x + Math.cos(a) * d, py = y + oy + Math.sin(a) * d * 0.7;
            if (i === 0) g.moveTo(px, py); else {
              const am = (ang[(i - 1) % spokes] + (i === spokes ? a + Math.PI * 2 : a)) / 2;
              g.quadraticCurveTo(x + Math.cos(am) * d * 0.86, y + oy + Math.sin(am) * d * 0.6, px, py);
            }
          }
          g.stroke();
        }
      }
      // A wrapped bundle in it.
      g.fillStyle = 'rgba(230,226,214,0.75)';
      g.beginPath(); g.ellipse(x + r * 0.35, y + r * 0.1, 3, 4.5, 0.6, 0, Math.PI * 2); g.fill();
      break;
    }
    case V_LICHEN:
    case V_SHROOMS: {
      const sh = v.kind === V_SHROOMS;
      const glow = g.createRadialGradient(x, y, 0, x, y, r);
      glow.addColorStop(0, sh ? 'rgba(238,120,222,0.16)' : 'rgba(79,240,196,0.16)');
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = glow;
      g.fillRect(x - r, y - r, r * 2, r * 2);
      const n = sh ? 11 : 26;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + R() * 0.3, d = r * (0.62 + R() * 0.22);
        const px = x + Math.cos(a) * d, py = y + Math.sin(a) * d * 0.7;
        if (sh) {
          g.fillStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.ellipse(px, py + 1, 2.6, 1.1, 0, 0, Math.PI * 2); g.fill();
          g.fillStyle = 'rgba(230,220,210,0.9)'; g.fillRect(px - 0.5, py - 2, 1, 2.4);
          g.fillStyle = R() < 0.5 ? 'rgba(238,120,222,0.95)' : 'rgba(190,110,250,0.95)';
          g.beginPath(); g.ellipse(px, py - 2.2, 2.4, 1.4, 0, Math.PI, 0); g.fill();
          g.fillStyle = 'rgba(255,240,255,0.8)'; g.fillRect(px - 0.8, py - 3, 0.8, 0.6);
        } else {
          g.fillStyle = R() < 0.6 ? 'rgba(79,240,196,0.8)' : 'rgba(160,255,220,0.85)';
          g.beginPath(); g.arc(px, py, 0.8 + R() * 1.1, 0, Math.PI * 2); g.fill();
        }
      }
      break;
    }
    case V_PAGES: {
      for (let i = 0; i < 14; i++) {
        const a = R() * Math.PI * 2, d = Math.sqrt(R()) * r;
        const px = x + Math.cos(a) * d, py = y + Math.sin(a) * d * 0.7;
        g.save();
        g.translate(px, py); g.rotate((R() - 0.5) * 1.6);
        g.fillStyle = 'rgba(0,0,0,0.26)'; g.fillRect(-3.5, -2.2, 7.4, 5.2);
        g.fillStyle = R() < 0.3 ? 'rgba(214,196,150,0.95)' : 'rgba(236,224,192,0.95)';
        g.fillRect(-4, -3, 7.4, 5.2);
        g.fillStyle = 'rgba(80,60,40,0.55)';
        for (let l = 0; l < 4; l++) g.fillRect(-3.2, -2.1 + l * 1.1, 4 + R() * 1.6, 0.35);
        g.restore();
      }
      // A book lying open.
      g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(x - 6, y - 2, 13, 8);
      g.fillStyle = 'rgba(110,40,36,0.95)'; g.fillRect(x - 6.5, y - 3.5, 13, 8);
      g.fillStyle = 'rgba(240,230,204,0.95)'; g.fillRect(x - 5.5, y - 3, 5.2, 7); g.fillRect(x + 0.3, y - 3, 5.2, 7);
      break;
    }
    case V_LAVA: {
      // A cooled seam still glowing: dark crust, orange bleed, hot core.
      const pts: number[] = [];
      const a0 = R() * Math.PI;
      const n = 10;
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1) - 0.5;
        const side = (R() - 0.5) * 7 + Math.sin(t * 5 + a0) * 4;
        pts.push(x + Math.cos(a0) * t * r * 2 - Math.sin(a0) * side, y + Math.sin(a0) * t * r * 1.4 + Math.cos(a0) * side);
      }
      // A cooling crust round the seam.
      const cg = g.createRadialGradient(x, y, 0, x, y, r);
      cg.addColorStop(0, 'rgba(30,14,10,0.35)'); cg.addColorStop(1, 'rgba(30,14,10,0)');
      g.fillStyle = cg;
      g.fillRect(x - r, y - r, r * 2, r * 2);
      const path = (): void => { g.beginPath(); g.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]); };
      // Cooled, not live: a dark crust with a dull ember line (a live lava tile is a hazard, this must not read as one).
      path(); g.strokeStyle = 'rgba(20,10,8,0.6)'; g.lineWidth = 6; g.stroke();
      path(); g.strokeStyle = 'rgba(150,50,24,0.55)'; g.lineWidth = 2.2; g.stroke();
      path(); g.strokeStyle = 'rgba(230,110,50,0.55)'; g.lineWidth = 0.8; g.stroke();
      // Side cracks.
      for (let i = 2; i < pts.length - 2; i += 2) {
        const a = R() * Math.PI * 2;
        g.strokeStyle = 'rgba(40,18,12,0.55)'; g.lineWidth = 1;
        g.beginPath(); g.moveTo(pts[i], pts[i + 1]); g.lineTo(pts[i] + Math.cos(a) * 6, pts[i + 1] + Math.sin(a) * 4); g.stroke();
      }
      break;
    }
    case V_ASH: {
      for (let i = 0; i < 7; i++) {
        // Soot, not mist: pale grey blobs read as fog over the whole room.
        const a = R() * Math.PI * 2, d = R() * r * 0.5;
        const bx = x + Math.cos(a) * d, by = y + Math.sin(a) * d * 0.7, br = r * (0.28 + R() * 0.24);
        const ag = g.createRadialGradient(bx, by, 0, bx, by, br);
        ag.addColorStop(0, i % 2 ? 'rgba(40,32,30,0.3)' : 'rgba(78,68,62,0.26)');
        ag.addColorStop(1, 'rgba(60,50,46,0)');
        g.fillStyle = ag;
        g.fillRect(bx - br, by - br, br * 2, br * 2);
      }
      for (let i = 0; i < 22; i++) {
        const px = x + (R() - 0.5) * r * 1.8, py = y + (R() - 0.5) * r * 1.2;
        g.fillStyle = R() < 0.2 ? 'rgba(255,140,60,0.8)' : 'rgba(226,222,216,0.7)';
        g.fillRect(px, py, 0.9, 0.9);
      }
      break;
    }
    case V_RUNES: {
      // Fallen rune stones, scattered (no ring: a ring on the floor reads as a telegraph).
      for (let i = 0; i < 6; i++) {
        const a = R() * Math.PI * 2, d = r * (0.2 + R() * 0.75);
        const px = x + Math.cos(a) * d, py = y + Math.sin(a) * d * 0.7;
        g.save();
        g.translate(px, py); g.rotate((R() - 0.5) * 0.8);
        g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(-4, -2, 9, 6);
        g.fillStyle = 'rgba(120,124,140,0.95)'; g.fillRect(-4.5, -3, 9, 6);
        g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(-4.5, -3, 9, 0.8);
        g.strokeStyle = 'rgba(160,200,255,0.9)'; g.lineWidth = 0.6;
        g.beginPath();
        g.moveTo(-2, -1.5); g.lineTo(-2, 1.5); g.moveTo(-2, 0); g.lineTo(1.5 * (R() < 0.5 ? 1 : -1) + 0.5, -1.5);
        g.moveTo(1, 1.5); g.lineTo(2.5, -1);
        g.stroke();
        g.restore();
      }
      break;
    }
  }
  g.restore();
}
