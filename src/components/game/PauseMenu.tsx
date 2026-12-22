'use client';

import { useState, useEffect, useCallback, useId, useRef, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import { useSound } from '@/hooks/useSound';
import type { GameSettings, GraphicsChoice } from '@/lib/settings';
import { ULTIMATE_UNLOCK_LEVEL } from '../../../shared/types';
import type { PlayerClass } from '../../../shared/types';
import { SkillsTab } from './PauseSkills';
import { Button, KeyHint, Modal, Panel, Icon, SkillIcon, type IconName } from './ui';
import type { SkillIconName } from '@/game/ui/skillIcons';
import s from './PauseMenu.module.css';
import {
  BIND_ACTION_LABELS, KEY_LAYOUT_IDS, KEY_LAYOUT_LABELS, keyLabel, type BindAction, type KeyLayout,
} from '@/game/input/keybindings';
import { assignKey, resetBindings, setLayout } from '@/lib/keybind-store';
import { useKeyBindings, useKeyLayout } from '@/hooks/useKeyBinding';
import { PAD_ROWS } from '@/game/input/PadReader';
import { GAME_TIPS, fillTip } from '@/lib/game-tips';

type AnyIcon = Parameters<typeof Icon>[0]['name'];

/** The run at the moment the menu opened (GameClient snapshots it). */
export type PauseRun = {
  floor: number;
  /** The run's floors in order (shared/modes.ts firstFloor → nextFloor); empty for open-ended modes. */
  path: { floor: number; boss: boolean }[];
  /** From shared/lore.ts (floorLore), never typed here. */
  floorName: string;
  cls: PlayerClass;
  /** The weapon in hand (shared/weapons.ts resolveWeapon). */
  weaponName: string;
  className: string;
  classColor: string;
  level: number;
  gold: number;
  seconds: number;
};

type PauseMenuProps = {
  isOpen: boolean;
  isSolo: boolean;
  onResume: () => void;
  onRestart?: () => void;
  onLeave: () => void;
  quality?: GraphicsChoice;
  onQualityChange?: (quality: GraphicsChoice) => void;
  showFps?: boolean;
  onToggleFps?: () => void;
  settings?: GameSettings;
  onSettingsChange?: (patch: Partial<GameSettings>) => void;
  run?: PauseRun;
  /** Co-op tools are live (ping wheel on G, team votes on V). */
  coop?: boolean;
  /** In-game chat is on (Enter). */
  chat?: boolean;
};

type Tab = 'skills' | 'controls' | 'settings';

const TABS: readonly { id: Tab; label: string; icon: IconName }[] = [
  { id: 'skills', label: 'Yetenekler', icon: 'spark' },
  { id: 'controls', label: 'Kontroller', icon: 'help' },
  { id: 'settings', label: 'Ayarlar', icon: 'gear' },
];

const QUALITY_LABELS: Record<GraphicsChoice, string> = { auto: 'Otomatik', low: 'Düşük', medium: 'Orta', high: 'Yüksek' };
const QUALITY_NOTES: Record<GraphicsChoice, string> = {
  auto: 'Oyun, cihazının akıcı çizebildiği kademeyi kendisi seçer.',
  low: 'Sis ve ışık sade, parçacık az; telefonda saniyede 30 kare. Eski cihazlar için.',
  medium: 'Daha az parçacık, ışık parlaması yok.',
  high: 'Bütün efektler açık.',
};

/**
 * One row of the controls list. Keys are the bindings the game really reads:
 * the player's own (src/game/input/keybindings.ts layouts + keybind-store
 * overrides; InputManager, Minimap, WeaponInventory, GameClient B, PingWheel
 * read the same) and the fixed ones: Tab, Esc, CoopStrip V, ChatBox Enter,
 * mouse buttons. A row with `actions` is rebindable: its caps are buttons.
 */
type KeyRow = { label: string; note?: string; actions?: BindAction[]; keys?: string[] };
type TouchRow = { icon?: AnyIcon; skill?: SkillIconName; label: string; note: string };
type Group<R> = { title: string; rows: R[] };

function keyGroups(coop: boolean, chat: boolean, layout: KeyLayout): Group<KeyRow>[] {
  const ui: KeyRow[] = [
    { actions: ['map'], label: 'Harita' },
    { keys: ['Tab'], label: 'Karakter Sayfası', note: 'Tılsımlar ve setler' },
    { actions: ['cards'], label: 'Güç Kartları', note: 'Bekleyen seçimi açar' },
    { actions: ['inventory'], label: 'Silah Envanteri', note: 'Yan yana karşılaştır, kuşan' },
  ];
  if (coop) {
    ui.push({ actions: ['ping'], label: 'İşaret', note: 'Basılı tut, çarktan seç' });
    ui.push({ keys: ['V'], label: 'Oy Ver', note: 'Takım oylamasında' });
  }
  if (chat) ui.push({ keys: ['Enter'], label: 'Sohbet' });
  ui.push({ keys: ['Esc'], label: 'Bu Menü' });
  return [
    {
      title: 'Hareket',
      rows: [
        { actions: ['up', 'left', 'down', 'right'], label: 'Yürü', note: layout === 'wasd' ? 'Ok tuşları da olur' : 'Yukarı, sol, aşağı, sağ' },
        { actions: ['dodge'], label: 'Takla', note: 'O an hasar almazsın' },
        { actions: ['interact'], label: 'Etkileşim', note: 'Merdiven, sunak; sandık yanına gelince açılır' },
        { actions: ['revive'], label: 'Arkadaşı Kaldır', note: 'Yerdeki arkadaşın yanında basılı tut; iki kişi daha hızlı' },
      ],
    },
    {
      title: 'Dövüş',
      rows: [
        { actions: ['attack'], label: 'Saldırı', note: 'Sol tık da olur' },
        { keys: ['Fare'], label: 'Nişan', note: 'Almazsan en yakın düşman' },
        { actions: ['lock'], label: 'Kilitlen', note: 'Önce boss; yeniden bas, sıradaki' },
        { actions: ['ability'], label: 'Yetenek' },
        { actions: ['skill2'], label: 'İkinci Yetenek', note: 'Sağ tık da olur; mana harcar' },
        { actions: ['ultimate'], label: 'Ulti', note: `${ULTIMATE_UNLOCK_LEVEL}. seviyede açılır` },
      ],
    },
    { title: 'Arayüz', rows: ui },
  ];
}

// What a phone actually shows (src/game/input/TouchControls.ts, HUD.tsx).
function touchGroups(coop: boolean): Group<TouchRow>[] {
  const ui: TouchRow[] = [
    { icon: 'map', label: 'Harita', note: 'Sağ üstteki harita' },
    { icon: 'up', label: 'Güç Kartları', note: 'Soldaki bekleyen çip' },
    { icon: 'sword', label: 'Silah Envanteri', note: 'Sağdaki Envanter çipi' },
    { icon: 'gear', label: 'Bu Menü', note: 'Sağ üstteki çark' },
  ];
  if (coop) ui.splice(2, 0, { icon: 'target', label: 'İşaret', note: 'Sağ üstteki düğme' });
  return [
    {
      title: 'Hareket',
      rows: [
        { icon: 'boot', label: 'Yürü', note: 'Sol yarıda sürükle' },
        { skill: 'dodge', label: 'Takla', note: 'O an hasar almazsın' },
        { skill: 'interact', label: 'Etkileşim', note: 'Yanına gelince çıkar' },
      ],
    },
    {
      title: 'Dövüş',
      rows: [
        { icon: 'sword', label: 'Saldırı', note: 'Sağ alttaki düğme' },
        { icon: 'target', label: 'Nişan', note: 'Saldırıyı sürükle' },
        { icon: 'spark', label: 'Yetenek', note: 'Saldırının üstünde' },
        { skill: 'mana', label: 'İkinci Yetenek', note: 'Üstteki mavi, mana' },
        { icon: 'star', label: 'Ulti', note: `Yıldız, ${ULTIMATE_UNLOCK_LEVEL}. seviyede` },
      ],
    },
    { title: 'Arayüz', rows: ui },
  ];
}

function formatTime(sec: number): string {
  const t = Math.max(0, Math.floor(sec));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const ss = String(t % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

function Slider({ label, value, onChange, max = 100, step = 1 }: {
  label: string; value: number; onChange: (v: number) => void; max?: number; step?: number;
}) {
  const id = useId();
  const pct = Math.round((value / max) * 100);
  return (
    <div className={s.tile}>
      <div className={s.tileHead}>
        <label htmlFor={id} className={s.tileLabel}>{label}</label>
        <span className={`gu-num ${s.tileValue}`}>%{pct}</span>
      </div>
      <input
        id={id}
        type="range"
        className="gu-range"
        min={0}
        max={max}
        step={step}
        value={value}
        style={{ ['--v' as string]: `${pct}%` } as CSSProperties}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  );
}

function Toggle({ label, note, checked, onChange }: { label: string; note?: string; checked: boolean; onChange: () => void }) {
  const id = useId();
  const noteId = useId();
  return (
    <div className={`${s.tile} ${s.tileRow}`}>
      <div className="min-w-0">
        <p id={id} className={s.tileLabel}>{label}</p>
        {note && <p id={noteId} className={s.tileNote}>{note}</p>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={id}
        aria-describedby={note ? noteId : undefined}
        className="gu-switch"
        onClick={onChange}
      />
    </div>
  );
}

function SoundTiles() {
  const sound = useSound();
  const [master, setMaster] = useState(() => sound.getMasterVolume() * 100);
  const [sfx, setSfx] = useState(() => sound.getSfxVolume() * 100);
  const [music, setMusic] = useState(() => sound.getMusicVolume() * 100);
  const [muted, setMuted] = useState(() => sound.isMuted());

  return (
    <div className={s.tiles}>
      <Slider label="Ana Ses" value={master} onChange={(v) => { setMaster(v); sound.setMasterVolume(v / 100); }} />
      <Slider label="Efektler" value={sfx} onChange={(v) => { setSfx(v); sound.setSfxVolume(v / 100); }} />
      <Slider label="Müzik" value={music} onChange={(v) => { setMusic(v); sound.setMusicVolume(v / 100); }} />
      <Toggle label="Sessize Al" note="Bütün sesleri bir dokunuşla kapatır." checked={muted} onChange={() => setMuted(sound.toggleMute() ?? false)} />
    </div>
  );
}

/** [pad] Takılı kol varsa düğmeleri listenin başında (tablo `PadReader.PAD_ROWS`). */
function PadControls() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const sync = () => { try { setOn(navigator.getGamepads().some((g) => g !== null)); } catch { setOn(false); } };
    sync();
    window.addEventListener('gamepadconnected', sync);
    window.addEventListener('gamepaddisconnected', sync);
    return () => { window.removeEventListener('gamepadconnected', sync); window.removeEventListener('gamepaddisconnected', sync); };
  }, []);
  if (!on) return null;
  return (
    <section className={s.group} aria-label="Oyun Kolu">
      <h3 className={s.groupTitle}>Oyun Kolu</h3>
      <dl className={s.rows}>
        {PAD_ROWS.map((r) => (
          <div key={r.label} className={s.row}>
            <dt className={s.keys}>{r.keys.map((k) => <KeyHint key={k} className={s.key}>{k}</KeyHint>)}</dt>
            <dd className={s.rowText}>
              <span className={s.rowLabel}>{r.label}</span>
              {r.note && <span className={s.rowNote}>{r.note}</span>}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function ControlsTab({ touch, coop, chat, active }: { touch: boolean; coop: boolean; chat: boolean; active: boolean }) {
  if (touch) {
    return (
      <div className={s.groups}>
        {touchGroups(coop).map((g) => (
          <section key={g.title} className={s.group} aria-label={g.title}>
            <h3 className={s.groupTitle}>{g.title}</h3>
            <ul className={s.rows}>
              {g.rows.map((r) => (
                <li key={r.label} className={s.row}>
                  <span className={s.touchIcon} aria-hidden>
                    {r.skill ? <SkillIcon name={r.skill} size={20} /> : <Icon name={r.icon ?? 'help'} size={18} color="var(--gu-torch)" />}
                  </span>
                  <span className={s.rowText}>
                    <span className={s.rowLabel}>{r.label}</span>
                    <span className={s.rowNote}>{r.note}</span>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    );
  }
  return <div className={s.groups}><PadControls /><KeyboardControls coop={coop} chat={chat} active={active} /></div>;
}

/** Keyboard controls: layout switch, rebindable caps, reset. */
function KeyboardControls({ coop, chat, active }: { coop: boolean; chat: boolean; active: boolean }) {
  const binds = useKeyBindings();
  const { layout, custom } = useKeyLayout();
  const [capturing, setCapturing] = useState<BindAction | null>(null);
  const [notice, setNotice] = useState<{ text: string; bad?: boolean } | null>(null);
  const layoutId = useId();

  // Leaving the tab or closing the menu ends a capture and clears the note.
  useEffect(() => {
    if (!active) { setCapturing(null); setNotice(null); }
  }, [active]);

  // While capturing, the next key is the binding: taken in the capture phase,
  // before the menu (Esc closes it), the game (InputManager) or the HUD react.
  useEffect(() => {
    if (!capturing) return;
    const root = document.documentElement;
    root.setAttribute('data-dm-keycapture', '');
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.repeat) return;
      if (e.code === 'Escape') { setCapturing(null); setNotice(null); return; }
      const res = assignKey(capturing, e.code);
      if (!res.ok) { setNotice({ text: `${res.reason} · başka bir tuşa bas (Esc iptal)`, bad: true }); return; }
      const key = keyLabel(res.bindings[capturing]);
      const name = BIND_ACTION_LABELS[capturing];
      setNotice({
        text: res.swapped
          ? `${key} artık ${name}; ${BIND_ACTION_LABELS[res.swapped.action]} eski tuşu aldı: ${keyLabel(res.swapped.code)}`
          : `${name}: ${key}`,
      });
      setCapturing(null);
    };
    const onKeyUp = (e: KeyboardEvent) => { e.stopImmediatePropagation(); };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('keyup', onKeyUp, true);
    return () => {
      root.removeAttribute('data-dm-keycapture');
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('keyup', onKeyUp, true);
    };
  }, [capturing]);

  const startCapture = (action: BindAction) => {
    setCapturing((cur) => (cur === action ? null : action));
    setNotice(null);
  };

  const status = capturing
    ? { text: `${BIND_ACTION_LABELS[capturing]}: bir tuşa bas… (Esc iptal)`, bad: false }
    : notice ?? { text: 'Değiştirmek için bir tuşa tıkla', bad: false };

  return (
    <div className={s.keyboard}>
      <div className={s.bindBar}>
        <span className={s.bindLabel} id={layoutId}>Klavye Düzeni</span>
        <div role="radiogroup" aria-labelledby={layoutId} className={`gu-seg ${s.bindSeg}`}>
          {KEY_LAYOUT_IDS.map((id) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={layout === id}
              className="gu-seg-btn"
              onClick={() => { setCapturing(null); setLayout(id); setNotice({ text: `Düzen: ${KEY_LAYOUT_LABELS[id]}` }); }}
            >
              {KEY_LAYOUT_LABELS[id]}
            </button>
          ))}
          {custom && <span className={s.customTag}>Özel</span>}
        </div>
        <Button
          size="sm"
          variant="stone"
          className={s.resetBtn}
          disabled={!custom}
          onClick={() => { setCapturing(null); resetBindings(); setNotice({ text: `${KEY_LAYOUT_LABELS[layout]} tuşlarına dönüldü` }); }}
        >
          Varsayılana Dön
        </Button>
      </div>
      <p className={s.bindNote} data-bad={status.bad ? '' : undefined} aria-live="polite">{status.text}</p>

      <div className={s.groups}>
        {keyGroups(coop, chat, layout).map((g) => (
          <section key={g.title} className={s.group} aria-label={g.title}>
            <h3 className={s.groupTitle}>{g.title}</h3>
            <dl className={s.rows}>
              {g.rows.map((r) => {
                const cap = (a: BindAction) => (
                  <button
                    key={a}
                    type="button"
                    className={s.keyBtn}
                    data-capturing={capturing === a ? '' : undefined}
                    data-dir={r.actions && r.actions.length === 4 ? a : undefined}
                    aria-label={`${BIND_ACTION_LABELS[a]}: ${keyLabel(binds[a])}. Değiştir`}
                    title="Değiştir"
                    onClick={() => startCapture(a)}
                  >
                    <KeyHint className={s.key}>{capturing === a ? '…' : keyLabel(binds[a])}</KeyHint>
                  </button>
                );
                return (
                  <div key={r.label} className={s.row}>
                    <dt className={s.keys}>
                      {/* [pause-menu] Movement keys sit as a small cross (up over left/down/right). */}
                      {r.actions && r.actions.length === 4
                        ? <span className={s.dpad}>{r.actions.map(cap)}</span>
                        : r.actions
                          ? r.actions.map(cap)
                          : r.keys?.map((k) => <KeyHint key={k} className={s.key}>{k}</KeyHint>)}
                    </dt>
                    <dd className={s.rowText}>
                      <span className={s.rowLabel}>{r.label}</span>
                      {r.note && <span className={s.rowNote}>{r.note}</span>}
                    </dd>
                  </div>
                );
              })}
            </dl>
          </section>
        ))}
      </div>
    </div>
  );
}

/** [pause-menu] Run card: floor name, the run's floor path as pips (boss floors marked), class and stats. */
function RunSummary({ run }: { run: PauseRun }) {
  const n = run.path.length;
  const at = run.path.findIndex((p) => p.floor === run.floor);
  return (
    <div className={s.summary} style={{ ['--class' as string]: run.classColor } as CSSProperties}>
      <p className={s.floor}>
        <span className={s.floorName}>{run.floorName}</span>
        <span className={`gu-num ${s.floorNum}`}>Kat {run.floor}</span>
      </p>
      {n > 1 && (
        <ol className={s.path} aria-label={`İniş ${at + 1} / ${n}`}>
          {run.path.map((p) => (
            <li
              key={p.floor}
              className={s.pip}
              data-state={p.floor < run.floor ? 'done' : p.floor === run.floor ? 'here' : undefined}
              data-boss={p.boss ? '' : undefined}
              title={p.boss ? `Kat ${p.floor} · Boss` : `Kat ${p.floor}`}
            />
          ))}
        </ol>
      )}
      <p className={s.classLine}>
        <span className={s.classDot} aria-hidden />
        <span className={s.className}>{run.className}</span>
        <span className={`gu-num ${s.levelChip}`}>Sv {run.level}</span>
      </p>
      <dl className={s.stats}>
        <div className={s.stat}>
          <dt className={s.statLabel}>Süre</dt>
          <dd className={s.statValue}><Icon name="clock" size={15} color="var(--gu-dim)" /><span className="gu-num">{formatTime(run.seconds)}</span></dd>
        </div>
        <div className={s.stat}>
          <dt className={s.statLabel}>Altın</dt>
          <dd className={s.statValue}><Icon name="coin" size={15} color="var(--gu-gold)" /><span className="gu-num">{run.gold}</span></dd>
        </div>
      </dl>
    </div>
  );
}

/** [pause-menu] A tip fills the side column's free space; the button shows the next one. */
function TipCard() {
  const binds = useKeyBindings();
  const [i, setI] = useState(0);
  useEffect(() => { setI(Math.floor(Math.random() * GAME_TIPS.length)); }, []);
  return (
    <div className={s.tip}>
      <div className={s.tipHead}>
        <span className={s.tipTitle}><Icon name="help" size={15} color="var(--gu-gold)" /> İpucu</span>
        <button type="button" className={s.tipNext} onClick={() => setI((v) => (v + 1) % GAME_TIPS.length)}>Sonraki</button>
      </div>
      <p key={i} className={`gu-pop ${s.tipText}`} aria-live="polite">{fillTip(GAME_TIPS[i], binds)}</p>
    </div>
  );
}

export function PauseMenu({
  isOpen, isSolo, onResume, onRestart, onLeave,
  quality = 'auto', onQualityChange, showFps = false, onToggleFps, settings, onSettingsChange,
  run, coop = false, chat = false,
}: PauseMenuProps) {
  const [tab, setTab] = useState<Tab>('skills');
  const [confirm, setConfirm] = useState<'leave' | 'restart' | null>(null);
  const [touch, setTouch] = useState(false);
  const titleId = useId();
  const tabsId = useId();
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    setTouch(window.matchMedia?.('(pointer: coarse)').matches ?? false);
  }, []);

  useEffect(() => {
    if (!isOpen) { setConfirm(null); setTab('skills'); }
  }, [isOpen]);

  const set = useCallback((patch: Partial<GameSettings>) => onSettingsChange?.(patch), [onSettingsChange]);

  // Arrow keys move between tabs (WAI-ARIA tabs pattern); Tab leaves the list.
  const onTabKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const i = TABS.findIndex((t) => t.id === tab);
    let next = -1;
    if (e.key === 'ArrowRight') next = (i + 1) % TABS.length;
    else if (e.key === 'ArrowLeft') next = (i - 1 + TABS.length) % TABS.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = TABS.length - 1;
    if (next < 0) return;
    e.preventDefault();
    setTab(TABS[next].id);
    tabRefs.current[next]?.focus();
  };

  const panels: Record<Tab, ReactNode> = {
    skills: run ? <SkillsTab cls={run.cls} level={run.level} weaponName={run.weaponName} touch={touch} /> : null,
    controls: <ControlsTab touch={touch} coop={coop} chat={chat} active={isOpen && tab === 'controls'} />,
    // [pause-settings] One tab, three headed groups: sound, display and accessibility held four tiles each on
    // their own tab and left two thirds of the card empty.
    settings: (
      <div className={`${s.groups} ${s.settings}`}>
        <section className={s.group} aria-label="Ses">
          <h3 className={s.groupTitle}>Ses</h3>
          <SoundTiles />
        </section>
        <section className={s.group} aria-label="Görüntü">
          <h3 className={s.groupTitle}>Görüntü</h3>
          <div className={s.tiles}>
            {onQualityChange && (
              <div className={`${s.tile} ${s.tileWide}`}>
                <p className={s.tileLabel} id={`${tabsId}-q`}>Grafik Kalitesi</p>
                <div role="radiogroup" aria-labelledby={`${tabsId}-q`} className={`gu-seg ${s.seg}`}>
                  {(['auto', 'low', 'medium', 'high'] as GraphicsChoice[]).map((q) => (
                    <button
                      key={q}
                      type="button"
                      role="radio"
                      aria-checked={quality === q}
                      className="gu-seg-btn"
                      onClick={() => onQualityChange(q)}
                    >
                      {QUALITY_LABELS[q]}
                    </button>
                  ))}
                </div>
                <p className={s.tileNote}>{QUALITY_NOTES[quality]}</p>
              </div>
            )}
            {onToggleFps && <Toggle label="Kare Hızı Sayacı" note="Sağ üstte saniyedeki kare sayısı." checked={showFps} onChange={onToggleFps} />}
            {settings && (
              <Toggle
                label="Atmosfer Efektleri"
                note="Toz, kor ve hava efektleri."
                checked={settings.ambientEffects}
                onChange={() => set({ ambientEffects: !settings.ambientEffects })}
              />
            )}
          </div>
        </section>
        {settings && (
          <section className={s.group} aria-label="Erişilebilirlik">
            <h3 className={s.groupTitle}>Erişilebilirlik</h3>
            <div className={s.tiles}>
              <Slider label="Ekran Sarsıntısı" value={settings.screenShake} max={1} step={0.1} onChange={(v) => set({ screenShake: v })} />
              <Toggle label="Ekran Parlamaları" note="Darbe ve patlamalardaki tam ekran parlamalar." checked={settings.screenFlash} onChange={() => set({ screenFlash: !settings.screenFlash })} />
              <Toggle label="Azaltılmış Hareket" note="Menü ve arayüz animasyonlarını sadeleştirir." checked={settings.reducedMotion} onChange={() => set({ reducedMotion: !settings.reducedMotion })} />
              <Toggle label="Yüksek Kontrastlı Uyarılar" note="Düşman saldırı alanlarını daha belirgin çizer." checked={settings.highContrastTelegraph} onChange={() => set({ highContrastTelegraph: !settings.highContrastTelegraph })} />
            </div>
          </section>
        )}
      </div>
    ),
  };

  return (
    <Modal open={isOpen} onClose={onResume} labelledBy={titleId} width={980} z={80} className={s.dialog}>
      <Panel size="lg" className={s.panel} data-touch={touch ? '' : undefined}>
        {/* Run + actions */}
        <div className={s.side}>
          <div className={s.head}>
            <h2 id={titleId} className={`gu-title ${s.title}`}>{isSolo ? 'Oyun Durdu' : 'Sefer Sürüyor'}</h2>
            <p className={s.sub}>
              {isSolo ? 'Zindan seni bekliyor.' : 'Çok oyunculu seferde zindan durmaz.'}
            </p>
          </div>

          {run && <RunSummary run={run} />}
          <TipCard />

          <div className={s.actions}>
            <Button variant="ember" size="lg" block onClick={onResume} className={s.resume}>
              <Icon name="play" size={20} /> Devam Et
            </Button>
            {confirm ? (
              <Panel flat tone="danger" className={s.confirm} role="alertdialog" aria-label="Onay">
                <p className={s.confirmText}>
                  {confirm === 'leave'
                    ? 'Seferden çıkarsan bu inişteki ilerlemen kaybolur.'
                    : 'Baştan başlarsan bu inişteki ilerlemen kaybolur.'}
                </p>
                <div className="flex gap-2">
                  <Button size="sm" variant="stone" className="flex-1" onClick={() => setConfirm(null)}>Vazgeç</Button>
                  <Button size="sm" variant="danger" className="flex-1" onClick={confirm === 'leave' ? onLeave : onRestart}>
                    {confirm === 'leave' ? 'Evet, Çık' : 'Evet, Başla'}
                  </Button>
                </div>
              </Panel>
            ) : (
              <div className={s.secondary}>
                {isSolo && onRestart && (
                  <Button variant="stone" block onClick={() => setConfirm('restart')}>
                    <Icon name="campfire" size={17} /> Baştan Başla
                  </Button>
                )}
                <Button variant="danger" block onClick={() => setConfirm('leave')}>
                  <Icon name="door" size={17} /> Seferden Çık
                </Button>
              </div>
            )}
          </div>
        </div>

        {/* Settings */}
        <div className={s.main}>
          <div role="tablist" aria-label="Ayarlar" className={s.tabs} onKeyDown={onTabKey}>
            {TABS.map((t, i) => (
              <button
                key={t.id}
                ref={(el) => { tabRefs.current[i] = el; }}
                id={`${tabsId}-tab-${t.id}`}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                aria-controls={`${tabsId}-panel-${t.id}`}
                tabIndex={tab === t.id ? 0 : -1}
                className={s.tab}
                onClick={() => setTab(t.id)}
              >
                <Icon name={t.icon} size={15} className={s.tabIcon} />
                {t.label}
              </button>
            ))}
          </div>

          {/* Every panel sits in the same grid cell, inactive ones hidden: the
              menu keeps one size whichever tab is open (no jump on switch). */}
          <div className={s.stack}>
            {TABS.map((t) => (
              <div
                key={t.id}
                id={`${tabsId}-panel-${t.id}`}
                role="tabpanel"
                aria-labelledby={`${tabsId}-tab-${t.id}`}
                className={s.tabPanel}
                data-active={tab === t.id ? '' : undefined}
              >
                {panels[t.id]}
              </div>
            ))}
          </div>
        </div>
      </Panel>
    </Modal>
  );
}
