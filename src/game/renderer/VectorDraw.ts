// ==========================================
// Dungeon Mates — küçük vektör çizim yardımcıları
//
// Zemin nesneleri (bulmaca parçaları, sefer olayı nesneleri) kare piksel yerine yumuşak şekillerle
// çizilir: yuvarlak köşeli dolgu/çizgi, daire, temas gölgesi. Ayırma yok; çağıran durumu geri bırakır.
// ==========================================

export const TAU = Math.PI * 2;

/** Yuvarlak köşeli dolgu. */
export function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
}

/** Yuvarlak köşeli çerçeve. */
export function rrLine(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, color: string, lw: number): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.stroke();
}

export function dot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();
}

/** Parçanın altında yumuşak temas gölgesi. */
export function shadow(ctx: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number, a = 0.35): void {
  ctx.globalAlpha = a;
  ctx.fillStyle = '#000000';
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, TAU);
  ctx.fill();
  ctx.globalAlpha = 1;
}
