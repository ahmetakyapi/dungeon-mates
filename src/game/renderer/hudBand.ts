/**
 * Where the HUD's top row sits, measured by the HUD (`useHudBand`) and read by
 * the renderer each frame so the camera keeps the local hero out from under it.
 * One mutable record, no allocation: the HUD writes CSS px of the viewport,
 * the renderer turns them into shares of the game view.
 *
 * Three columns: left (player + party frames), centre (floor title, boss bar,
 * room status), right (gold, pause, map). `bottom` 0 = the column is absent.
 */
export type HudColumn = { left: number; right: number; bottom: number };

export const hudBand = {
  /** Viewport size the rects were measured in (CSS px); 0 = not measured yet. */
  vw: 0,
  vh: 0,
  tl: { left: 0, right: 0, bottom: 0 } as HudColumn,
  tc: { left: 0, right: 0, bottom: 0 } as HudColumn,
  tr: { left: 0, right: 0, bottom: 0 } as HudColumn,
  /** A transient card under the top row (the coach hint, FloorNotes); the camera eases the hero below it. */
  card: { left: 0, right: 0, bottom: 0 } as HudColumn,
  /**
   * The card is a decision that stays up (the card strip on an upright phone):
   * it holds the hero below it like a HUD column, also near the map's top edge.
   */
  cardHard: false,
  /** A story beat (act card, boss fell) is up: the guide's edge marker waits, it would sit on the card. */
  beat: false,
  /**
   * A card standing on the bottom edge (the level-up / relic strip, BuildPick):
   * its top edge and sides; `top` 0 = none. The camera keeps the hero's feet above it
   * where it spans, like the desktop ability bar.
   */
  foot: { left: 0, right: 0, top: 0 },
  /**
   * [guide] The corner minimap's box (CSS px of the viewport; `bottom` 0 = not
   * measured), written by Minimap; the guide's edge marker steps around it.
   */
  map: { left: 0, right: 0, top: 0, bottom: 0 },
  /** Bumped on every write, so readers can skip unchanged frames. */
  version: 0,
  /**
   * [camera-safe] The touch controls (TouchControls.publishArc), CSS px of the
   * viewport `vw × vh` (0 = no touch controls): the joystick's right edge and top,
   * the button arc's left edge and top, gaps included. Its own `version`, read by
   * the camera directly (the controls change only on resize / rotation).
   */
  touch: { vw: 0, vh: 0, joyR: 0, joyTop: 0, arcL: 0, arcTop: 0, version: 0 },
};

export function writeHudTouch(vw: number, vh: number, joyR: number, joyTop: number, arcL: number, arcTop: number): void {
  const t = hudBand.touch;
  t.vw = vw; t.vh = vh; t.joyR = joyR; t.joyTop = joyTop; t.arcL = arcL; t.arcTop = arcTop;
  t.version++;
}

export function writeHudColumn(col: HudColumn, el: HTMLElement | null): void {
  if (!el) { col.left = 0; col.right = 0; col.bottom = 0; return; }
  const r = el.getBoundingClientRect();
  // An empty column (nothing rendered in it) covers nothing.
  if (r.height < 2 || r.width < 2) { col.left = 0; col.right = 0; col.bottom = 0; return; }
  col.left = r.left; col.right = r.right; col.bottom = r.bottom;
}

export function writeHudFoot(el: HTMLElement | null): void {
  const f = hudBand.foot;
  const r = el ? el.getBoundingClientRect() : null;
  if (!r || r.height < 2) { f.left = 0; f.right = 0; f.top = 0; } else { f.left = r.left; f.right = r.right; f.top = r.top; }
  hudBand.version++;
}

export function clearHudBand(): void {
  hudBand.vw = 0; hudBand.vh = 0;
  writeHudColumn(hudBand.tl, null);
  writeHudColumn(hudBand.tc, null);
  writeHudColumn(hudBand.tr, null);
  hudBand.version++;
}
