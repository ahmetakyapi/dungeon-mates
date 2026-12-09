'use client';

import { perfTier } from '@/game/perfTier';
import { memo, useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { GameState } from '../../../../shared/types';
import { CLASS_STATS, floorLore } from '../../../../shared/types';
import { floorHeading } from '@/lib/floor-label';
import { useHudWindow } from '@/lib/hud-windows';
import { MinimapModel, MinimapView, MAP_COLORS } from '@/game/minimap/MinimapModel';
import { GLYPHS } from '@/game/minimap/glyphs';
import { MAP_ICONS, SEAL, glyphFor, iconColor, iconLabel, roomMark, shade } from '@/game/minimap/icons';
import { Button, KeyHint, Modal, Panel, Icon, SkillIcon } from '../ui';
import { guideEnabled, onGuideEnabled, setGuideEnabled } from '@/game/guide-state';
import { hudBand } from '@/game/renderer/hudBand';
import { isBound } from '@/lib/keybind-store';
import { useKeyLabel } from '@/hooks/useKeyBinding';

/**
 * Redraw check rate. 20 per second matches the server tick, so the window can
 * glide after the player; a pass that finds nothing changed returns before it
 * touches the canvas.
 */
const TICK_MS = 50;

/** The same seal the canvas draws (icons.ts → drawBadge), as SVG, for the legend. */
function MapBadge({ icon, done = false, size = 20 }: { icon: string; done?: boolean; size?: number }) {
  const def = MAP_ICONS[icon];
  const glyph = glyphFor(icon);
  const color = done ? SEAL.spent : iconColor(icon);
  const ink = done ? SEAL.spentInk : SEAL.ink;
  const uid = useId().replace(/:/g, '');
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden className="gu-icon">
      <defs>
        <linearGradient id={`${uid}r`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={done ? SEAL.spentHi : SEAL.brassHi} />
          <stop offset="1" stopColor={done ? SEAL.spentLo : SEAL.brassLo} />
        </linearGradient>
        <radialGradient id={`${uid}d`} cx="0.36" cy="0.32" r="0.75">
          <stop offset="0" stopColor={shade(color, 0.42)} />
          <stop offset="0.55" stopColor={color} />
          <stop offset="1" stopColor={shade(color, -0.3)} />
        </radialGradient>
      </defs>
      <circle cx="12" cy="12" r="11.6" fill={SEAL.rim} />
      <circle cx="12" cy="12" r="10.5" fill={`url(#${uid}r)`} />
      <circle cx="12" cy="12" r="8.8" fill={`url(#${uid}d)`} />
      {glyph ? (
        <g transform="translate(6.4 6.4) scale(1.6)" fill={ink}>
          {GLYPHS[glyph].map((row, y) => Array.from(row).map((ch, x) => (ch === 'X' ? <rect key={`${x}-${y}`} x={x} y={y} width={1.02} height={1.02} /> : null)))}
        </g>
      ) : (
        <path
          d={(def ?? MAP_ICONS.generic).d}
          fill={ink}
          fillRule={def?.evenOdd ? 'evenodd' : 'nonzero'}
          transform="translate(4.8 4.8) scale(0.6)"
        />
      )}
    </svg>
  );
}

function LegendRow({ swatch, children }: { swatch: ReactNode; children: ReactNode }) {
  return (
    <li className="gu-legend-row">
      <span className="gu-legend-swatch">{swatch}</span>
      <span className="gu-legend-text">{children}</span>
    </li>
  );
}

const Disc = ({ color, ring }: { color: string; ring?: boolean }) => (
  <span className="block rounded-full" style={{ width: ring ? 12 : 10, height: ring ? 12 : 10, background: color, boxShadow: ring ? '0 0 0 2px #fff, 0 0 0 4px #05060b' : '0 0 0 2px #05060b' }} />
);
/** A room as the chart draws it: an inked, rounded wash (or a dashed outline). */
const Tile = ({ color, dashed }: { color: string; dashed?: boolean }) => (
  <span
    className="block h-3.5 w-4 rounded-[4px]"
    style={dashed ? { border: `1.5px dashed ${color}` } : { background: `linear-gradient(180deg, ${color}, color-mix(in srgb, ${color} 70%, #000))`, boxShadow: `inset 0 0 0 1px rgba(255,233,192,0.25), 0 0 0 1.5px ${MAP_COLORS.ink}` }}
  />
);

type Legend = {
  version: number;
  stairs: boolean; chest: boolean; sealed: boolean; lava: boolean; water: boolean;
  frontier: boolean; uncleared: boolean; unexplored: boolean;
  /** A room walked into and cleared (not the start). */
  clearedSeen: boolean;
  /** Room marks and event props the party has seen, in drawing order. */
  marks: string[];
  seenRooms: number;
  visitedRooms: number;
};

type MinimapProps = {
  gameState: GameState;
  localPlayerId: string;
  /** Edge of the corner window in CSS px. */
  size?: number;
  /** CSS px per tile in the corner window. */
  scale?: number;
  /** Swap red for amber on danger marks. */
  colorSafe?: boolean;
  /** No caption row under the map (phones). */
  compact?: boolean;
  className?: string;
  /** Takım işareti: büyük haritaya tıklanan karo (yalnız takım oyununda verilir). */
  onPing?: (x: number, y: number) => void;
};

/**
 * The floor as the party has seen it: real room and corridor shapes drawn on a
 * canvas from dungeon.tiles and revealed as you explore. Tap it, or press M,
 * for the whole floor with a legend.
 */
export const Minimap = memo(function Minimap({ gameState, localPlayerId, size = 168, scale = 3, colorSafe = false, compact = false, className = '', onPing }: MinimapProps) {
  const [open, setOpen] = useState(false);
  const mapKey = useKeyLabel('map');
  // The open full map is a window: the card strip folds under it (hud-windows).
  useHudWindow('map', open);
  const [legend, setLegend] = useState<Legend | null>(null);
  const [visited, setVisited] = useState(0);
  const [guideOn, setGuideOn] = useState(true);
  const titleId = useId();
  const guideId = useId();
  useEffect(() => { setGuideOn(guideEnabled()); return onGuideEnabled(setGuideOn); }, []);

  const stateRef = useRef(gameState);
  stateRef.current = gameState;
  const safeRef = useRef(colorSafe);
  safeRef.current = colorSafe;
  const openRef = useRef(open);
  openRef.current = open;

  const cornerRef = useRef<HTMLCanvasElement>(null);
  const fullRef = useRef<HTMLCanvasElement>(null);
  const fullBoxRef = useRef<HTMLDivElement>(null);
  const modelRef = useRef<MinimapModel | null>(null);
  const cornerViewRef = useRef<MinimapView | null>(null);
  const fullViewRef = useRef<MinimapView | null>(null);

  // One timer drives both canvases; it is not a render loop — a pass that
  // finds nothing changed returns before touching the canvas.
  useEffect(() => {
    const model = modelRef.current ?? new MinimapModel();
    modelRef.current = model;
    let n = 0;
    let lastVersion = -1;
    const tick = () => {
      if (document.hidden) return;
      n++;
      const state = stateRef.current;
      model.update(state, localPlayerId);
      if (process.env.NODE_ENV !== 'production' && (window as Window & { __dmRevealMap?: boolean }).__dmRevealMap) model.revealAll();
      const pulse = ((n >> 3) & 1) === 1;
      const corner = cornerRef.current;
      // [guide] Where the corner map sits, so the in-world edge marker steps around it.
      if ((n & 15) === 1) {
        const box = corner?.closest('.gu-minimap')?.getBoundingClientRect();
        const m = hudBand.map;
        if (box && box.width > 2) { m.left = box.left; m.right = box.right; m.top = box.top; m.bottom = box.bottom; } else m.bottom = 0;
      }
      // [lean-hud] Low tier: the corner map at 10 Hz (the dots still move; the canvas pass and its
      // layer re-render no longer compete with every other game frame on a struggling phone).
      if (corner && !openRef.current && (!perfTier.low || (n & 1) === 0)) {
        if (!cornerViewRef.current) cornerViewRef.current = new MinimapView(corner, 'corner');
        cornerViewRef.current.setWindow(size, scale);
        cornerViewRef.current.draw(model, state, localPlayerId, pulse, safeRef.current);
      }
      if (model.version !== lastVersion) {
        lastVersion = model.version;
        let v = 0;
        for (let i = 0; i < state.dungeon.rooms.length; i++) if (model.roomVisited[i] === 1) v++;
        setVisited((prev) => (prev === v ? prev : v));
      }
      if (openRef.current) {
        const full = fullRef.current;
        const box = fullBoxRef.current;
        if (full && box) {
          if (!fullViewRef.current) fullViewRef.current = new MinimapView(full, 'full');
          fullViewRef.current.setAvailable(Math.max(160, box.clientWidth - 16), Math.max(160, box.clientHeight - 16));
          fullViewRef.current.draw(model, state, localPlayerId, pulse, safeRef.current);
        }
        setLegend((prev) => {
          if (prev && prev.version === model.version) return prev;
          const rooms = state.dungeon.rooms;
          let seenRooms = 0;
          let visitedRooms = 0;
          let clearedSeen = false;
          const marks: string[] = [];
          for (let i = 0; i < rooms.length; i++) {
            if (model.roomSeen[i] === 1) seenRooms++;
            if (model.roomVisited[i] === 1) visitedRooms++;
            if (model.roomVisited[i] === 1 && rooms[i].cleared && !rooms[i].isStartRoom && !roomMark(rooms[i])) clearedSeen = true;
            if (model.roomSeen[i] !== 1) continue;
            const mk = roomMark(rooms[i]);
            if (mk && !marks.includes(mk.key)) marks.push(mk.key);
          }
          const props = state.runEvents?.props ?? [];
          for (const p of props) {
            const tx = Math.floor(p.x);
            const ty = Math.floor(p.y);
            if (model.seen[ty * model.dw + tx] === 1 && !marks.includes(p.kind)) marks.push(p.kind);
          }
          return {
            version: model.version,
            stairs: model.hasStairs, chest: model.hasChest, sealed: model.hasSealed, lava: model.hasLava, water: model.hasWater,
            frontier: model.frontierCount > 0, uncleared: model.hasUncleared, unexplored: model.hasUnexplored,
            clearedSeen, marks, seenRooms, visitedRooms,
          };
        });
      }
    };
    tick();
    const timer = window.setInterval(tick, TICK_MS);
    return () => { window.clearInterval(timer); hudBand.map.bottom = 0; };
  }, [localPlayerId, size, scale]);

  // The full-map canvas is created when the overlay opens; the corner one is
  // repainted when it closes.
  useEffect(() => {
    if (!open) { fullViewRef.current = null; setLegend(null); cornerViewRef.current?.invalidate(); }
  }, [open]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!isBound('map', e.code) || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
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
  const cleared = rooms.filter((r) => r.cleared).length;
  const danger = colorSafe ? MAP_COLORS.dangerSafe : MAP_COLORS.danger;

  return (
    <>
      <div
        className={`gu-minimap gh-map gu-hud-tap ${className}`}
        data-compact={compact ? '' : undefined}
        role="button"
        tabIndex={0}
        aria-label={`Haritayı Aç, girilen oda ${visited} / ${rooms.length}`}
        title={`Harita (${mapKey})`}
        onClick={() => setOpen(true)}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpen(true); } }}
      >
        <div className="gh-map-inner">
          <canvas ref={cornerRef} style={{ width: size, height: size }} />
        </div>
        <span className="gh-map-cap" aria-hidden>
          <span className="gh-map-count">{visited}/{rooms.length}</span>
          {compact ? <span className="gh-map-key"><SkillIcon name="map" size={13} /></span> : <span className="gh-map-key">{mapKey}</span>}
        </span>
      </div>

      <Modal open={open} onClose={close} labelledBy={titleId} width={1240}>
        <Panel size="lg" hud className="gu-mapdlg gh-orn">
          <header className="gu-mapdlg-head">
            <div className="min-w-0">
              <h2 id={titleId} className="gu-title gu-title--md truncate">{`${floorHeading(gameState.mode, floor)} · ${floorName}`}</h2>
              <p className="gu-mapdlg-stats">
                <span>Girilen Oda <b className="gu-num">{legend?.visitedRooms ?? visited}/{rooms.length}</b></span>
                <span>Temizlenen <b className="gu-num">{cleared}/{rooms.length}</b></span>
              </p>
            </div>
            <Button size="sm" variant="stone" onClick={close} aria-label="Haritayı Kapat">
              <Icon name="x" size={16} /> Kapat
            </Button>
          </header>

          <div className="gu-mapdlg-body">
            <div ref={fullBoxRef} className="gu-mapdlg-canvas gu-well">
              <canvas
                ref={fullRef}
                style={{ display: 'block', maxWidth: 'none', cursor: onPing ? 'crosshair' : undefined }}
                onClick={onPing ? (e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  const t = fullViewRef.current?.viewToTile(e.clientX - r.left, e.clientY - r.top);
                  if (t) onPing(t.x, t.y);
                } : undefined}
                aria-label={onPing ? 'Haritaya işaret koy' : undefined}
              />
            </div>

            <aside className="gu-mapdlg-legend" aria-label="Harita işaretleri">
              <div className="gu-mapdlg-guide">
                <span id={guideId} className="gu-legend-text">Yön İşaretleri</span>
                <button type="button" role="switch" aria-checked={guideOn} aria-labelledby={guideId} className="gu-switch" onClick={() => setGuideEnabled(!guideOn)} />
              </div>
              <h3 className="gu-mapdlg-legend-title">Takım</h3>
              <ul className="gu-legend">
                {Object.values(players).map((p) => (
                  <LegendRow key={p.id} swatch={<Disc color={p.alive ? CLASS_STATS[p.class].color : '#6b6b6b'} ring={p.id === localPlayerId} />}>
                    {p.id === localPlayerId ? `${p.name} (Sen)` : p.name}
                    {!p.alive && <span className="text-[color:var(--gu-danger-hi)]"> · Yerde</span>}
                  </LegendRow>
                ))}
              </ul>

              {legend && (legend.marks.length > 0 || legend.stairs || legend.chest || legend.sealed) && (
                <>
                  <h3 className="gu-mapdlg-legend-title">Yerler</h3>
                  <ul className="gu-legend">
                    {legend.marks.map((k) => <LegendRow key={k} swatch={<MapBadge icon={k} />}>{iconLabel(k)}</LegendRow>)}
                    {legend.stairs && <LegendRow swatch={<MapBadge icon="stairs" />}>{iconLabel('stairs')}</LegendRow>}
                    {legend.chest && <LegendRow swatch={<MapBadge icon="chest" />}>{iconLabel('chest')}</LegendRow>}
                    {legend.sealed && <LegendRow swatch={<MapBadge icon="sealed" />}>{iconLabel('sealed')}</LegendRow>}
                  </ul>
                </>
              )}

              <h3 className="gu-mapdlg-legend-title">Durum</h3>
              <ul className="gu-legend">
                <LegendRow swatch={<Tile color={MAP_COLORS.here} />}>Bulunduğun Oda</LegendRow>
                {legend?.uncleared && <LegendRow swatch={<MapBadge icon="uncleared" />}>Temizlenmemiş Oda</LegendRow>}
                {legend?.clearedSeen && <LegendRow swatch={<MapBadge icon="cleared" size={16} />}>Temizlenen Oda</LegendRow>}
                {guideOn && (
                  <LegendRow swatch={<span className="flex gap-[3px]">{[0, 1, 2].map((i) => <span key={i} className="block h-[5px] w-[5px] rounded-full" style={{ background: iconColor('uncleared'), boxShadow: '0 0 0 1px #05060b' }} />)}</span>}>
                    Sıradaki Hedefe Yol
                  </LegendRow>
                )}
                {legend?.unexplored && <LegendRow swatch={<Tile color={MAP_COLORS.dashed} dashed />}>Görülen Ama Girilmeyen Oda</LegendRow>}
                {legend?.frontier && <LegendRow swatch={<span className="gu-blink block h-2 w-2 rounded-full" style={{ background: MAP_COLORS.frontier }} />}>Gidilmemiş Geçit</LegendRow>}
                <LegendRow swatch={<span className="block h-2 w-2 rounded-full" style={{ background: colorSafe ? '#ffb070' : '#ff8a80', boxShadow: '0 0 0 1.5px #05060b' }} />}>Görünen Canavar</LegendRow>
                {legend?.uncleared && (
                  <LegendRow swatch={<span className="gu-num grid h-4 min-w-[18px] place-items-center rounded-full px-1 text-[11px] font-bold text-[#ffd6d2]" style={{ boxShadow: `inset 0 0 0 1.5px ${danger}`, background: '#05060b' }}>3</span>}>
                    Gözden Uzak Odadaki Canavar
                  </LegendRow>
                )}
                {legend?.lava && <LegendRow swatch={<Tile color={MAP_COLORS.lava} />}>Lav</LegendRow>}
                {legend?.water && <LegendRow swatch={<Tile color={MAP_COLORS.water} />}>Su</LegendRow>}
              </ul>
              <p className="gu-mapdlg-note">
                {onPing && <>Haritaya tıkla: takıma <b>Buraya</b> işareti. </>}
                Harita yalnız takımın gördüğü yerleri gösterir. Kapatmak için <KeyHint>{mapKey}</KeyHint> ya da <KeyHint>Esc</KeyHint>.
              </p>
            </aside>
          </div>
        </Panel>
      </Modal>
    </>
  );
});
