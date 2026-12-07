'use client';

import { narratorAvailable, narratorEnabled, setNarratorEnabled } from '@/game/audio/narrator';
import { useState, useEffect, useCallback, useId, useRef, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type ReactNode } from 'react';
import { useSound } from '@/hooks/useSound';
import type { GameSettings } from '@/lib/settings';
import { ULTIMATE_UNLOCK_LEVEL } from '../../../shared/types';
import { Button, KeyHint, Modal, Panel, Icon, SkillIcon, type IconName } from './ui';
import type { SkillIconName } from '@/game/ui/skillIcons';
import s from './PauseMenu.module.css';

type QualityLevel = 'low' | 'medium' | 'high';
type AnyIcon = Parameters<typeof Icon>[0]['name'];

/** The run at the moment the menu opened (GameClient snapshots it). */
export type PauseRun = {
  floor: number;
  /** From shared/lore.ts (floorLore), never typed here. */
  floorName: string;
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
  quality?: QualityLevel;
  onQualityChange?: (quality: QualityLevel) => void;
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

type Tab = 'controls' | 'sound' | 'display' | 'access';

const TABS: readonly { id: Tab; label: string; icon: IconName }[] = [
  { id: 'controls', label: 'Kontroller', icon: 'help' },
  { id: 'sound', label: 'Ses', icon: 'volume' },
  { id: 'display', label: 'Görüntü', icon: 'eye' },
  { id: 'access', label: 'Erişilebilirlik', icon: 'user' },
];

const QUALITY_LABELS: Record<QualityLevel, string> = { low: 'Düşük', medium: 'Orta', high: 'Yüksek' };
const QUALITY_NOTES: Record<QualityLevel, string> = {
  low: 'Parçacıklar kapalı, sis sade, kare hızı 15 ile sınırlı. Eski cihazlar için.',
  medium: 'Daha az parçacık, kare hızı 45 ile sınırlı.',
  high: 'Bütün efektler açık, saniyede 60 kare.',
};

/**
 * One row of the controls list. Keys are the bindings the game really reads:
 * src/game/input/InputManager.ts (KEY_BINDINGS: WASD/oklar, Space, E, C, Q,
 * Shift, R, F, Tab), Minimap (M), GameClient (B, Esc), PingWheel (G),
 * CoopStrip (V), ChatBox (Enter). Q is the roll (dodge), Shift held is the run.
 */
type KeyRow = { keys: string[]; label: string; note?: string };
type TouchRow = { icon?: AnyIcon; skill?: SkillIconName; label: string; note: string };
type Group<R> = { title: string; rows: R[] };

function keyGroups(coop: boolean, chat: boolean): Group<KeyRow>[] {
  const ui: KeyRow[] = [
    { keys: ['M'], label: 'Harita' },
    { keys: ['Tab'], label: 'Karakter Sayfası', note: 'Tılsımlar ve setler' },
    { keys: ['B'], label: 'Güç Kartları', note: 'Bekleyen seçimi açar' },
    { keys: ['I'], label: 'Silah Envanteri', note: 'Yan yana karşılaştır, kuşan' },
  ];
  if (coop) {
    ui.push({ keys: ['G'], label: 'İşaret', note: 'Basılı tut, çarktan seç' });
    ui.push({ keys: ['V'], label: 'Oy Ver', note: 'Takım oylamasında' });
  }
  if (chat) ui.push({ keys: ['Enter'], label: 'Sohbet' });
  ui.push({ keys: ['Esc'], label: 'Bu Menü' });
  return [
    {
      title: 'Hareket',
      rows: [
        { keys: ['WASD'], label: 'Yürü', note: 'Ok tuşları da olur' },
        { keys: ['Shift'], label: 'Koş', note: 'Basılı tut; koşarken saldıramazsın' },
        { keys: ['Q'], label: 'Takla', note: 'O an hasar almazsın' },
        { keys: ['R'], label: 'Etkileşim', note: 'Sandık, merdiven, yerdekini kaldır' },
      ],
    },
    {
      title: 'Dövüş',
      rows: [
        { keys: ['Boşluk'], label: 'Saldırı', note: 'Sol tık da olur' },
        { keys: ['Fare'], label: 'Nişan', note: 'Almazsan en yakın düşman' },
        { keys: ['E'], label: 'Yetenek' },
        { keys: ['C'], label: 'İkinci Yetenek', note: 'Sağ tık da olur; mana harcar' },
        { keys: ['F'], label: 'Ulti', note: `${ULTIMATE_UNLOCK_LEVEL}. seviyede açılır` },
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

function SoundTab() {
  const sound = useSound();
  const [master, setMaster] = useState(() => sound.getMasterVolume() * 100);
  const [sfx, setSfx] = useState(() => sound.getSfxVolume() * 100);
  const [music, setMusic] = useState(() => sound.getMusicVolume() * 100);
  const [muted, setMuted] = useState(() => sound.isMuted());
  const [voiceOn, setVoiceOn] = useState(() => narratorEnabled());
  const [voiceOk] = useState(() => narratorAvailable());

  return (
    <div className={s.tiles}>
      <Slider label="Ana Ses" value={master} onChange={(v) => { setMaster(v); sound.setMasterVolume(v / 100); }} />
      <Slider label="Efektler" value={sfx} onChange={(v) => { setSfx(v); sound.setSfxVolume(v / 100); }} />
      <Slider label="Müzik" value={music} onChange={(v) => { setMusic(v); sound.setMusicVolume(v / 100); }} />
      <Toggle label="Sessize Al" note="Bütün sesleri bir dokunuşla kapatır." checked={muted} onChange={() => setMuted(sound.toggleMute() ?? false)} />
      <Toggle
        label="Seslendirme"
        note={voiceOk ? 'Önsöz, perde kartları ve boss sözleri cihazın Türkçe sesiyle okunur.' : 'Bu cihazda Türkçe ses yok: hikâye altyazıyla kalır.'}
        checked={voiceOn && voiceOk}
        onChange={() => { if (!voiceOk) return; const on = !voiceOn; setVoiceOn(on); setNarratorEnabled(on); }}
      />
    </div>
  );
}

function ControlsTab({ touch, coop, chat }: { touch: boolean; coop: boolean; chat: boolean }) {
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
  return (
    <div className={s.groups}>
      {keyGroups(coop, chat).map((g) => (
        <section key={g.title} className={s.group} aria-label={g.title}>
          <h3 className={s.groupTitle}>{g.title}</h3>
          <dl className={s.rows}>
            {g.rows.map((r) => (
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
      ))}
    </div>
  );
}

function RunSummary({ run }: { run: PauseRun }) {
  return (
    <div className={s.summary}>
      <p className={s.floor}>
        <span className={s.floorName}>{run.floorName}</span>
        <span className={`gu-num ${s.floorNum}`}>Kat {run.floor}</span>
      </p>
      <dl className={s.stats}>
        <div className={`${s.stat} ${s.statWide}`}>
          <dt className="sr-only">Sınıf</dt>
          <dd className={s.statValue}>
            <span className={s.classDot} style={{ background: run.classColor }} aria-hidden />
            {run.className}
            <span className={s.statDim}>Sv {run.level}</span>
          </dd>
        </div>
        <div className={s.stat}>
          <dt className="sr-only">Süre</dt>
          <dd className={s.statValue}><Icon name="clock" size={15} color="var(--gu-dim)" /><span className="gu-num">{formatTime(run.seconds)}</span></dd>
        </div>
        <div className={s.stat}>
          <dt className="sr-only">Altın</dt>
          <dd className={s.statValue}><Icon name="coin" size={15} color="var(--gu-gold)" /><span className="gu-num">{run.gold}</span></dd>
        </div>
      </dl>
    </div>
  );
}

export function PauseMenu({
  isOpen, isSolo, onResume, onRestart, onLeave,
  quality = 'high', onQualityChange, showFps = false, onToggleFps, settings, onSettingsChange,
  run, coop = false, chat = false,
}: PauseMenuProps) {
  const [tab, setTab] = useState<Tab>('controls');
  const [confirm, setConfirm] = useState<'leave' | 'restart' | null>(null);
  const [touch, setTouch] = useState(false);
  const titleId = useId();
  const tabsId = useId();
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    setTouch(window.matchMedia?.('(pointer: coarse)').matches ?? false);
  }, []);

  useEffect(() => {
    if (!isOpen) { setConfirm(null); setTab('controls'); }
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
    controls: <ControlsTab touch={touch} coop={coop} chat={chat} />,
    sound: <SoundTab />,
    display: (
      <div className={s.tiles}>
        {onQualityChange && (
          <div className={`${s.tile} ${s.tileWide}`}>
            <p className={s.tileLabel} id={`${tabsId}-q`}>Grafik Kalitesi</p>
            <div role="radiogroup" aria-labelledby={`${tabsId}-q`} className={`gu-seg ${s.seg}`}>
              {(['low', 'medium', 'high'] as QualityLevel[]).map((q) => (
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
    ),
    access: settings ? (
      <div className={s.tiles}>
        <Slider label="Ekran Sarsıntısı" value={settings.screenShake} max={1} step={0.1} onChange={(v) => set({ screenShake: v })} />
        <Toggle label="Ekran Parlamaları" note="Darbe ve patlamalardaki tam ekran parlamalar." checked={settings.screenFlash} onChange={() => set({ screenFlash: !settings.screenFlash })} />
        <Toggle label="Azaltılmış Hareket" note="Menü ve arayüz animasyonlarını sadeleştirir." checked={settings.reducedMotion} onChange={() => set({ reducedMotion: !settings.reducedMotion })} />
        <Toggle label="Yüksek Kontrastlı Uyarılar" note="Düşman saldırı alanlarını daha belirgin çizer." checked={settings.highContrastTelegraph} onChange={() => set({ highContrastTelegraph: !settings.highContrastTelegraph })} />
      </div>
    ) : (
      <p className="gu-text">Bu ayarlar şu an kullanılamıyor.</p>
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

          <div className={s.actions}>
            <Button variant="ember" size="lg" block onClick={onResume} className={s.resume}>Devam Et</Button>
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
