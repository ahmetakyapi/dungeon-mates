'use client';

import { memo, useCallback, useEffect, useId, useRef, useState } from 'react';
import type { GameState, RoomCategory } from '../../../../shared/types';
import { CLASS_STATS, ROOM_CATEGORY_INFO, floorLore } from '../../../../shared/types';
import { floorHeading } from '@/lib/floor-label';
import { MinimapModel, MinimapView } from '@/game/minimap/MinimapModel';
import { GLYPHS, type GlyphName } from '@/game/minimap/glyphs';
import { Button, KeyHint, Modal, Panel, PixelIcon } from '../ui';

/** Redraw check rate. The map only repaints when something on it changed. */
const TICK_MS = 125;

const CATEGORY_ORDER: RoomCategory[] = ['treasure', 'rest', 'trap', 'shrine', 'arena', 'champion'];

function MapGlyph({ name, color, size = 14 }: { name: GlyphName; color: string; size?: number }) {
  const rows = GLYPHS[name];
  return (
    <svg width={size} height={size} viewBox="0 0 7 7" shapeRendering="crispEdges" aria-hidden className="gu-icon">
      {rows.map((row, y) => Array.from(row).map((ch, x) => (ch === 'X' ? <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill={color} /> : null)))}
    </svg>
  );
}

function LegendRow({ swatch, children }: { swatch: React.ReactNode; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-2.5">
      <span className="grid h-5 w-5 flex-none place-items-center">{swatch}</span>
      <span className="gu-text text-[14px] leading-tight text-[color:var(--gu-parch)]">{children}</span>
    </li>
  );
}

const Swatch = ({ color, ring }: { color: string; ring?: string }) => (
  <span className="block h-2.5 w-2.5" style={{ background: color, boxShadow: ring ? `0 0 0 2px ${ring}, 0 0 0 3px #05060b` : '0 0 0 1px #05060b' }} />
);

type Legend = {
  version: number;
  stairs: boolean; chest: boolean; sealed: boolean; lava: boolean; water: boolean; frontier: boolean; uncleared: boolean;
  seenRooms: number;
};

type MinimapProps = {
  gameState: GameState;
  localPlayerId: string;
  /** Edge of the corner window in px. */
  size?: number;
  /** Pixels per tile in the corner window. */
  scale?: number;
  /** Swap red for amber on danger marks. */
  colorSafe?: boolean;
  /** No caption row under the map (phones). */
  compact?: boolean;
  className?: string;
};

/**
 * The floor as the party has seen it: real room and corridor shapes drawn on a
 * canvas from dungeon.tiles and revealed as you explore. Tap it, or press M,
 * for the whole floor with a legend.
 */
export const Minimap = memo(function Minimap({ gameState, localPlayerId, size = 168, scale = 3, colorSafe = false, compact = false, className = '' }: MinimapProps) {
  const [open, setOpen] = useState(false);
  const [legend, setLegend] = useState<Legend | null>(null);
  const titleId = useId();

  const stateRef = useRef(gameState);
  stateRef.current = gameState;
  const safeRef = useRef(colorSafe);
  safeRef.current = colorSafe;
  const openRef = useRef(open);
  openRef.current = open;

  const cornerRef = useRef<HTMLCanvasElement>(null);
  const fullRef = useRef<HTMLCanvasElement>(null);
  const modelRef = useRef<MinimapModel | null>(null);
  const cornerViewRef = useRef<MinimapView | null>(null);
  const fullViewRef = useRef<MinimapView | null>(null);

  // One slow timer drives both canvases; it is not a render loop — a pass that
  // finds nothing changed returns before touching the canvas.
  useEffect(() => {
    const model = modelRef.current ?? new MinimapModel();
    modelRef.current = model;
    let n = 0;
    const tick = () => {
      if (document.hidden) return;
      n++;
      const state = stateRef.current;
      model.update(state, localPlayerId);
      const pulse = ((n >> 2) & 1) === 1;
      const corner = cornerRef.current;
      if (corner) {
        if (!cornerViewRef.current) cornerViewRef.current = new MinimapView(corner, 'corner');
        cornerViewRef.current.setWindow(size, scale);
        cornerViewRef.current.draw(model, state, localPlayerId, pulse, safeRef.current);
      }
      if (openRef.current) {
        const full = fullRef.current;
        if (full) {
          if (!fullViewRef.current) fullViewRef.current = new MinimapView(full, 'full');
          const side = window.innerWidth >= 900;
          const availW = Math.min(window.innerWidth - 48 - (side ? 268 : 0), 920);
          const availH = side ? window.innerHeight - 190 : Math.max(200, window.innerHeight * 0.46);
          fullViewRef.current.setAvailable(Math.max(160, Math.floor(availW)), Math.max(160, Math.floor(availH)));
          fullViewRef.current.draw(model, state, localPlayerId, pulse, safeRef.current);
        }
        setLegend((prev) => {
          if (prev && prev.version === model.version) return prev;
          let seenRooms = 0;
          for (let i = 0; i < state.dungeon.rooms.length; i++) if (model.roomSeen[i] === 1) seenRooms++;
          return {
            version: model.version,
            stairs: model.hasStairs, chest: model.hasChest, sealed: model.hasSealed, lava: model.hasLava, water: model.hasWater,
            frontier: model.frontierCount > 0, uncleared: model.hasUncleared, seenRooms,
          };
        });
      }
    };
    tick();
    const timer = window.setInterval(tick, TICK_MS);
    return () => window.clearInterval(timer);
  }, [localPlayerId, size, scale]);

  // The full-map canvas is created when the overlay opens.
  useEffect(() => {
    if (!open) { fullViewRef.current = null; setLegend(null); }
  }, [open]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'KeyM' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
      // Another dialog (pause, talent, shop) owns the screen.
      if (!openRef.current && document.querySelector('.gu-scrim')) return;
      e.preventDefault();
      setOpen((v) => !v);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const close = useCallback(() => setOpen(false), []);

  const floor = gameState.dungeon.currentFloor;
  const rooms = gameState.dungeon.rooms;
  // floorLore also names the generated floors past 10 (Sonsuz Derinlik).
  const floorName = floorLore(floor).name;
  const players = gameState.players;
  const danger = colorSafe ? '#fb923c' : '#ff7b7b';

  return (
    <>
      <Panel
        hud
        as="div"
        className={`gu-minimap gu-hud-tap hud-minimap ${className}`}
        role="button"
        tabIndex={0}
        aria-label="Haritayı Aç"
        onClick={() => setOpen(true)}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); setOpen(true); } }}
      >
        <canvas ref={cornerRef} width={size} height={size} style={{ width: size, height: size }} />
        {!compact && (
          <span className="gu-minimap-cap">
            <span className="gu-label text-[color:var(--gu-dim)]">Harita</span>
            <KeyHint>M</KeyHint>
          </span>
        )}
      </Panel>

      <Modal open={open} onClose={close} labelledBy={titleId} width={1220}>
        <Panel size="lg" className="p-4 sm:p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 id={titleId} className="gu-title gu-title--md">{`${floorHeading(gameState.mode, floor)} · ${floorName}`}</h2>
              <p className="gu-label mt-1">
                Keşfedilen oda <span className="gu-num text-[color:var(--gu-parch)]">{legend?.seenRooms ?? 0}/{rooms.length}</span>
                {' · '}Temizlenen <span className="gu-num text-[color:var(--gu-parch)]">{rooms.filter((r) => r.cleared).length}/{rooms.length}</span>
              </p>
            </div>
            <Button size="sm" variant="stone" onClick={close} aria-label="Haritayı Kapat">
              <PixelIcon name="x" size={12} /> Kapat
            </Button>
          </div>

          <div className="flex flex-col gap-4 min-[900px]:flex-row">
            <div className="gu-well m-[2px] flex min-h-[200px] flex-1 items-center justify-center overflow-auto p-2">
              <canvas ref={fullRef} style={{ imageRendering: 'pixelated', display: 'block', maxWidth: 'none' }} />
            </div>

            <aside className="min-[900px]:w-[244px] min-[900px]:flex-none" aria-label="Harita işaretleri">
              <h3 className="gu-display mb-2 text-[24px] text-[color:var(--gu-torch)]">İşaretler</h3>
              <ul className="grid grid-cols-2 gap-x-4 gap-y-2 min-[900px]:grid-cols-1">
                {Object.values(players).map((p) => (
                  <LegendRow key={p.id} swatch={<Swatch color={p.alive ? CLASS_STATS[p.class].color : '#6b6b6b'} ring={p.id === localPlayerId ? '#ffffff' : undefined} />}>
                    {p.id === localPlayerId ? `${p.name} (Sen)` : p.name}
                  </LegendRow>
                ))}
                {rooms.some((r) => r.isStartRoom) && <LegendRow swatch={<MapGlyph name="start" color="#a9b8cf" />}>Başlangıç</LegendRow>}
                {rooms.some((r) => r.isBossRoom) && <LegendRow swatch={<MapGlyph name="boss" color={danger} />}>Boss Odası</LegendRow>}
                {/* Only the special rooms this floor actually has */}
                {CATEGORY_ORDER.filter((c) => rooms.some((r) => r.category === c)).map((c) => (
                  <LegendRow key={c} swatch={<MapGlyph name={c as GlyphName} color={ROOM_CATEGORY_INFO[c].color} />}>{ROOM_CATEGORY_INFO[c].name}</LegendRow>
                ))}
                {legend?.stairs && <LegendRow swatch={<MapGlyph name="stairs" color="#9fe0ff" />}>Merdiven</LegendRow>}
                {legend?.chest && <LegendRow swatch={<MapGlyph name="chest" color="#f5c04a" />}>Açılmamış Sandık</LegendRow>}
                {legend?.sealed && <LegendRow swatch={<MapGlyph name="lock" color={danger} />}>Mühürlü Kapı</LegendRow>}
                {legend?.uncleared && <LegendRow swatch={<span className="block h-3 w-3" style={{ boxShadow: `inset 2px 2px 0 ${danger}` }} />}>Temizlenmemiş Oda</LegendRow>}
                {legend?.uncleared && <LegendRow swatch={<span className="gu-num text-[13px] font-semibold text-[color:var(--gu-dim)]">3</span>}>Odadaki Canavar Sayısı</LegendRow>}
                {legend?.frontier && <LegendRow swatch={<span className="gu-blink block h-2.5 w-2.5" style={{ background: '#ff8a3d' }} />}>Gidilmemiş Geçit</LegendRow>}
                {legend?.lava && <LegendRow swatch={<Swatch color="#d9541e" />}>Lav</LegendRow>}
                {legend?.water && <LegendRow swatch={<Swatch color="#2f6fb5" />}>Su</LegendRow>}
              </ul>
              <p className="gu-label mt-3 hidden min-[900px]:block">
                Harita, takımın gördüğü yerleri gösterir. Kapatmak için <KeyHint>M</KeyHint> ya da <KeyHint>Esc</KeyHint>.
              </p>
            </aside>
          </div>
        </Panel>
      </Modal>
    </>
  );
});
