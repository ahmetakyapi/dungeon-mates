'use client';

import { useState, useEffect, useCallback, useId, type CSSProperties, type ReactNode } from 'react';
import { useSound } from '@/hooks/useSound';
import type { GameSettings } from '@/lib/settings';
import { Button, KeyHint, Modal, Panel, PixelIcon, type IconName } from './ui';

type QualityLevel = 'low' | 'medium' | 'high';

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
};

type Tab = 'controls' | 'sound' | 'display' | 'access';

const TABS: readonly { id: Tab; label: string; icon: IconName }[] = [
  { id: 'controls', label: 'Kontroller', icon: 'help' },
  { id: 'sound', label: 'Ses', icon: 'volume' },
  { id: 'display', label: 'Görüntü', icon: 'eye' },
  { id: 'access', label: 'Erişilebilirlik', icon: 'user' },
];

const TOUCH_CONTROLS: readonly [IconName, string, string][] = [
  ['boot', 'Yürü', 'Ekranın sol yarısına dokun ve sürükle'],
  ['sword', 'Saldır', 'Sağ alttaki büyük düğme; sürüklersen nişanı sen alırsın'],
  ['spark', 'Yetenek', 'Saldırının üstündeki düğme'],
  ['spark', 'İkinci Yetenek', 'Saldırı sütununun en üstündeki mavi düğme; mana harcar'],
  ['dash', 'Takla', 'Kısa atılış, o sırada hasar almazsın'],
  ['chest', 'Etkileşim', 'Sandık ya da merdivenin yanında düğme kendiliğinden çıkar'],
  ['map', 'Harita', 'Sağ üstteki haritaya dokun'],
];

const QUALITY_LABELS: Record<QualityLevel, string> = { low: 'Düşük', medium: 'Orta', high: 'Yüksek' };
const QUALITY_NOTES: Record<QualityLevel, string> = {
  low: 'Parçacıklar kapalı, sis sade, kare hızı 15 ile sınırlı. Eski cihazlar için.',
  medium: 'Daha az parçacık, kare hızı 45 ile sınırlı.',
  high: 'Bütün efektler açık, saniyede 60 kare.',
};

const CONTROLS: readonly [string[], string][] = [
  [['W', 'A', 'S', 'D'], 'Yürü'],
  [['Shift'], 'Koş'],
  [['Boşluk'], 'Saldır (sol tık da olur)'],
  [['Q'], 'Takla at, hasardan kaç'],
  [['E'], 'Yetenek'],
  [['C'], 'İkinci yetenek (sağ tık da olur)'],
  [['F'], 'Ulti (5. seviyede açılır)'],
  [['R'], 'Etkileşim, arkadaşını kaldır'],
  [['M'], 'Harita'],
  [['Tab'], 'Karakter sayfası'],
  [['Esc'], 'Bu menü'],
];

function Slider({ label, value, onChange, max = 100, step = 1, suffix = '%' }: {
  label: string; value: number; onChange: (v: number) => void; max?: number; step?: number; suffix?: string;
}) {
  const id = useId();
  const pct = Math.round((value / max) * 100);
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-[15px] font-semibold">{label}</label>
        <span className="gu-num text-[14px] text-[color:var(--gu-dim)]">{suffix}{pct}</span>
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
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="min-w-0">
        <p id={id} className="text-[15px] font-semibold">{label}</p>
        {note && <p className="gu-label mt-0.5">{note}</p>}
      </div>
      <button type="button" role="switch" aria-checked={checked} aria-labelledby={id} className="gu-switch" onClick={onChange} />
    </div>
  );
}

function SoundTab() {
  const sound = useSound();
  const [master, setMaster] = useState(() => sound.getMasterVolume() * 100);
  const [sfx, setSfx] = useState(() => sound.getSfxVolume() * 100);
  const [music, setMusic] = useState(() => sound.getMusicVolume() * 100);
  const [muted, setMuted] = useState(() => sound.isMuted());

  return (
    <div className="flex flex-col gap-4">
      <Slider label="Ana Ses" value={master} onChange={(v) => { setMaster(v); sound.setMasterVolume(v / 100); }} />
      <Slider label="Efektler" value={sfx} onChange={(v) => { setSfx(v); sound.setSfxVolume(v / 100); }} />
      <Slider label="Müzik" value={music} onChange={(v) => { setMusic(v); sound.setMusicVolume(v / 100); }} />
      <Toggle label="Sessize Al" checked={muted} onChange={() => setMuted(sound.toggleMute() ?? false)} />
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4">
      <h3 className="gu-display text-[26px] text-[color:var(--gu-torch)]">{title}</h3>
      {children}
    </section>
  );
}

export function PauseMenu({
  isOpen, isSolo, onResume, onRestart, onLeave,
  quality = 'high', onQualityChange, showFps = false, onToggleFps, settings, onSettingsChange,
}: PauseMenuProps) {
  const [tab, setTab] = useState<Tab>('controls');
  const [confirm, setConfirm] = useState<'leave' | 'restart' | null>(null);
  const [touch, setTouch] = useState(false);
  const titleId = useId();

  useEffect(() => {
    setTouch(window.matchMedia?.('(pointer: coarse)').matches ?? false);
  }, []);

  useEffect(() => {
    if (!isOpen) { setConfirm(null); setTab('controls'); }
  }, [isOpen]);

  const set = useCallback((patch: Partial<GameSettings>) => onSettingsChange?.(patch), [onSettingsChange]);

  return (
    <Modal open={isOpen} onClose={onResume} labelledBy={titleId} width={860} z={80}>
      <Panel size="lg" className="flex max-h-[calc(100dvh-32px)] flex-col md:flex-row">
        {/* Actions */}
        <div className="flex flex-none flex-col gap-3 p-4 sm:p-5 md:w-[270px]">
          <h2 id={titleId} className="gu-title gu-title--md">Oyun Durdu</h2>
          <p className="gu-label -mt-1">
            {isSolo ? 'Zindan seni bekliyor.' : 'Dikkat: çok oyunculu seferde zindan durmaz.'}
          </p>
          <Button variant="ember" size="lg" block onClick={onResume}>Devam Et</Button>

          {confirm ? (
            <Panel flat tone="danger" className="flex flex-col gap-3 p-3" role="alertdialog" aria-label="Onay">
              <p className="text-[14.5px] leading-snug">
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
            <>
              {isSolo && onRestart && (
                <Button variant="stone" block onClick={() => setConfirm('restart')}>
                  Baştan Başla
                </Button>
              )}
              <Button variant="danger" block onClick={() => setConfirm('leave')}>
                <PixelIcon name="door" size={12} /> Seferden Çık
              </Button>
            </>
          )}
          <p className="gu-label mt-auto hidden items-center gap-1 md:flex">Kapatmak için <KeyHint>Esc</KeyHint></p>
        </div>

        {/* Settings */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col border-t-2 border-[color:var(--gu-line)] md:border-l-2 md:border-t-0">
          <div role="tablist" aria-label="Ayarlar" className="gu-seg flex-none p-3 max-sm:!grid-flow-row max-sm:!grid-cols-2 sm:px-5 sm:pt-5">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                aria-pressed={tab === t.id}
                className="gu-seg-btn flex items-center justify-center gap-1.5"
                style={{ ['--c' as string]: 'var(--gu-torch)' } as CSSProperties}
                onClick={() => setTab(t.id)}
              >
                <PixelIcon name={t.icon} size={12} className="max-sm:!hidden" />
                {t.label}
              </button>
            ))}
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-4 pt-2 sm:p-5 sm:pt-2 md:min-h-[390px]" role="tabpanel">
            {tab === 'controls' && (
              <Section title="Kontroller">
                {touch ? (
                  <ul className="flex flex-col">
                    {TOUCH_CONTROLS.map(([icon, name, how]) => (
                      <li key={name} className="flex items-center gap-3 border-b-2 border-[color:var(--gu-line)] py-2.5 last:border-b-0">
                        <PixelIcon name={icon} size={24} color="var(--gu-torch)" />
                        <span className="w-[84px] flex-none text-[15px] font-semibold">{name}</span>
                        <span className="gu-text min-w-0 flex-1">{how}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                <dl className="flex flex-col">
                  {CONTROLS.map(([keys, what]) => (
                    <div key={what} className="gu-stat items-center">
                      <dt className="flex flex-wrap items-center">{keys.map((k) => <KeyHint key={k}>{k}</KeyHint>)}</dt>
                      <dd style={{ font: 'inherit', fontSize: 14.5, textAlign: 'right' }}>{what}</dd>
                    </div>
                  ))}
                </dl>
                )}
                {!touch && (
                  <p className="gu-text">
                    Fareyle nişan alabilirsin; almazsan saldırı en yakın düşmana gider.
                  </p>
                )}
              </Section>
            )}

            {tab === 'sound' && <Section title="Ses"><SoundTab /></Section>}

            {tab === 'display' && (
              <Section title="Görüntü">
                {onQualityChange && (
                  <div>
                    <p className="mb-2 text-[15px] font-semibold">Grafik Kalitesi</p>
                    <div role="radiogroup" aria-label="Grafik kalitesi" className="gu-seg">
                      {(['low', 'medium', 'high'] as QualityLevel[]).map((q) => (
                        <button
                          key={q}
                          type="button"
                          role="radio"
                          aria-checked={quality === q}
                          className="gu-seg-btn"
                          style={{ ['--c' as string]: 'var(--gu-torch)' } as CSSProperties}
                          onClick={() => onQualityChange(q)}
                        >
                          {QUALITY_LABELS[q]}
                        </button>
                      ))}
                    </div>
                    <p className="gu-label mt-2">{QUALITY_NOTES[quality]}</p>
                  </div>
                )}
                {onToggleFps && <Toggle label="Kare Hızı Sayacı" note="Sağ üstte saniyedeki kare sayısını gösterir." checked={showFps} onChange={onToggleFps} />}
                {settings && (
                  <Toggle
                    label="Atmosfer Efektleri"
                    note="Toz, kor ve hava efektleri."
                    checked={settings.ambientEffects}
                    onChange={() => set({ ambientEffects: !settings.ambientEffects })}
                  />
                )}
              </Section>
            )}

            {tab === 'access' && (
              <Section title="Erişilebilirlik">
                {settings ? (
                  <>
                    <Slider label="Ekran Sarsıntısı" value={settings.screenShake} max={1} step={0.1} onChange={(v) => set({ screenShake: v })} />
                    <Toggle label="Ekran Parlamaları" note="Darbe ve patlamalardaki tam ekran parlamalar." checked={settings.screenFlash} onChange={() => set({ screenFlash: !settings.screenFlash })} />
                    <Toggle label="Azaltılmış Hareket" note="Menü ve arayüz animasyonlarını sadeleştirir." checked={settings.reducedMotion} onChange={() => set({ reducedMotion: !settings.reducedMotion })} />
                    <Toggle label="Yüksek Kontrastlı Uyarılar" note="Düşman saldırı alanlarını daha belirgin çizer." checked={settings.highContrastTelegraph} onChange={() => set({ highContrastTelegraph: !settings.highContrastTelegraph })} />
                  </>
                ) : (
                  <p className="gu-text">Bu ayarlar şu an kullanılamıyor.</p>
                )}
              </Section>
            )}
          </div>
        </div>
      </Panel>
    </Modal>
  );
}
