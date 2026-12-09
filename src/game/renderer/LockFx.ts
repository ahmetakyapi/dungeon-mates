/**
 * [lock-on] Kilitli hedefin halkası (10 Ara 2026, sahibi: "bossa kitlenme mekaniği de ekleyelim").
 * Dört köşeli, yavaş dönen parantez + ince iç halka; kilit yeni kurulunca dışarıdan içeri kapanır.
 * Boss'ta sıcak kırmızı-altın, diğerlerinde altın. Bellek ayırmaz (yalnız yol çizimi).
 */

const CLOSE_MS = 260;

export function drawLockReticle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  boss: boolean,
  now: number,
  since: number,
  reduced: boolean,
): void {
  const k = Math.min(1, Math.max(0, (now - since) / CLOSE_MS));
  const ease = 1 - (1 - k) * (1 - k) * (1 - k);
  const rr = r * (1.7 - 0.7 * ease);
  const spin = reduced ? 0 : now * 0.0011;
  const pulse = reduced ? 0 : Math.sin(now * 0.006) * 0.06;
  const col = boss ? '#ff8a5c' : '#ffd56b';
  const alpha = 0.35 + 0.6 * ease;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.lineCap = 'round';
  // Koyu alt çizgi: aydınlık zeminde ve lavda okunsun.
  for (let pass = 0; pass < 2; pass++) {
    ctx.strokeStyle = pass === 0 ? 'rgba(10,6,4,0.75)' : col;
    ctx.lineWidth = pass === 0 ? 3.4 : 1.6;
    const R = rr * (1 + pulse);
    for (let i = 0; i < 4; i++) {
      const a = spin + i * (Math.PI / 2);
      ctx.beginPath();
      ctx.arc(x, y, R, a - 0.42, a + 0.42);
      ctx.stroke();
      // Köşe çentiği: merkeze bakan kısa çizgi.
      const cx = Math.cos(a), cy = Math.sin(a);
      ctx.beginPath();
      ctx.moveTo(x + cx * (R + 3), y + cy * (R + 3));
      ctx.lineTo(x + cx * (R - 3.5), y + cy * (R - 3.5));
      ctx.stroke();
    }
  }
  ctx.globalAlpha = alpha * 0.45;
  ctx.strokeStyle = col;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(x, y, rr * 0.62, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}
