// ==========================================
// Dungeon Mates — canvas compatibility shims
//
// `CanvasRenderingContext2D.roundRect` arrived in Safari 16 / Firefox 112;
// on an older iPhone a single call throws inside the frame and the game loop
// dies. Installed once, only where it is missing.
// ==========================================

type RadiiArg = number | DOMPointInit | Array<number | DOMPointInit> | undefined;

function radius(r: RadiiArg): number {
  if (typeof r === 'number') return r;
  if (Array.isArray(r)) { const f = r[0]; return typeof f === 'number' ? f : (f?.x ?? 0); }
  return r?.x ?? 0;
}

export function installCanvasShims(): void {
  if (typeof CanvasRenderingContext2D === 'undefined') return;
  const proto = CanvasRenderingContext2D.prototype as CanvasRenderingContext2D & { roundRect?: unknown };
  if (typeof proto.roundRect === 'function') return;
  Object.defineProperty(proto, 'roundRect', {
    configurable: true,
    writable: true,
    value: function roundRect(this: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, radii?: RadiiArg): void {
      const r = Math.max(0, Math.min(radius(radii), Math.abs(w) / 2, Math.abs(h) / 2));
      this.moveTo(x + r, y);
      this.arcTo(x + w, y, x + w, y + h, r);
      this.arcTo(x + w, y + h, x, y + h, r);
      this.arcTo(x, y + h, x, y, r);
      this.arcTo(x, y, x + w, y, r);
      this.closePath();
    },
  });
}
