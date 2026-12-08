'use client';

import { useState, useEffect } from 'react';
import { ScreenAtmosphere } from '@/components/fx/ScreenAtmosphere';
import { useServerWake, WAKE_EXPECTED_MS } from '@/lib/server-wake';
import { openWaitStory } from '@/lib/wait-story';
import { Button, Chip, Panel, Icon } from './ui';
import { keyLabel, type BindAction } from '@/game/input/keybindings';
import { useKeyBindings } from '@/hooks/useKeyBinding';

type WaitingScreenProps = {
  connectionState: 'connecting' | 'disconnected';
  reconnectAttempt: number;
  error?: string;
  onRetry?: () => void;
  onBack?: () => void;
};

/** Tips name keys as {action} (keybindings.ts): the player's binding is filled in. */
const GAME_TIPS = [
  'Savaşçı öne geçer; Kalkan Duvarı açıkken darbeleri o alır, takım arkasında kalır.',
  'Büyücü güçlü ama kırılgandır. Mesafeni koru.',
  'Okçunun menzili en uzunudur; düşman sana ulaşmadan bitir.',
  'Sandığın yanında {interact} tuşuna bas. İçinden iksir ve güçlendirme çıkar.',
  'Her katta canavarlar güçlenir. Dükkânı boş geçme.',
  'Boss vurmadan önce yerde saldırı alanı belirir. Kırmızıyı görünce çekil.',
  'Merdiven, kattaki odalar temizlenince açılır.',
  'Altını biriktir: kat aralarında Tüccar Arin iksir ve kalıcı yükseltme satar.',
  '{ability} tuşu sınıfının yeteneğidir; bekleme süresi alttaki çubukta görünür.',
  '{dodge} ile takla at. Takla sırasında hasar almazsın.',
  '{map} tuşu haritayı büyütür; gidilmemiş geçitler turuncu yanıp söner.',
  'Tab tuşu karakter sayfasını açar: değerlerin ve aldığın ustalıklar orada.',
  'Yere düşen arkadaşının yanında {interact} tuşuna basılı tut, kaldır.',
  'Sunak odasında üç kutsamadan birini seçersin; inişin sonuna kadar kalır.',
] as const;

/** Socket.IO is configured for 10 attempts (useGameSocket). */
const MAX_ATTEMPTS = 10;
/** Past this the wait is unusual: say so and offer a retry. */
const STALL_MS = 75_000;
const TIP_MS = 6_000;

function useNow(): number {
  const [now, setNow] = useState(0);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, []);
  return now;
}

type StepState = 'done' | 'active' | 'todo';

function Step({ state, title, note }: { state: StepState; title: string; note?: string }) {
  return (
    <li className="gu-wake-step" data-s={state}>
      <span className="gu-wake-step-dot" aria-hidden>
        {state === 'done' ? <Icon name="check" size={14} /> : null}
      </span>
      <span className="gu-wake-step-text">
        <span className="gu-wake-step-title">{title}</span>
        {note && <span className="gu-wake-step-note">{note}</span>}
      </span>
    </li>
  );
}

/**
 * Full-screen wait while the socket connects. On the free tier the game server
 * sleeps when idle and a cold start takes ~30 s, so this screen says plainly
 * what is happening, how long it usually takes, shows it as a dungeon gate that
 * opens with the wait, and offers the prologue film meanwhile.
 */
export function WaitingScreen({ connectionState, reconnectAttempt, error, onRetry, onBack }: WaitingScreenProps) {
  // A random initial tip would differ between server and client; pick after mount.
  const [tipIndex, setTipIndex] = useState(0);
  const binds = useKeyBindings();
  useEffect(() => { setTipIndex(Math.floor(Math.random() * GAME_TIPS.length)); }, []);
  useEffect(() => {
    const id = setInterval(() => setTipIndex((prev) => (prev + 1) % GAME_TIPS.length), TIP_MS);
    return () => clearInterval(id);
  }, []);
  const [mountedAt] = useState(() => Date.now());
  const now = useNow();
  const wake = useServerWake();

  // The wake may have started on the landing page: count from then.
  const since = wake.startedAt > 0 ? Math.min(wake.startedAt, mountedAt) : mountedAt;
  const elapsed = now > 0 ? Math.max(0, now - since) : 0;
  const seconds = Math.floor(elapsed / 1000);
  const awake = wake.status === 'ready';
  const isDisconnected = connectionState === 'disconnected';
  const stalled = !awake && (elapsed > STALL_MS || wake.status === 'failed' || reconnectAttempt >= MAX_ATTEMPTS);
  const trouble = isDisconnected || stalled;

  // The gate opens with the expected wait (eased, never quite full until the
  // server answers); once awake it swings the rest of the way.
  const expected = WAKE_EXPECTED_MS;
  const share = awake ? 1 : 0.92 * (1 - Math.exp(-2.2 * elapsed / expected));
  const left = Math.max(0, Math.ceil((expected - elapsed) / 1000));

  const tone = isDisconnected ? 'var(--gu-danger-hi)' : stalled ? 'var(--gu-gold)' : 'var(--gu-torch)';
  const title = isDisconnected ? 'Bağlantı Koptu' : stalled ? 'Sunucu Gecikiyor' : awake ? 'Zindana Giriliyor' : 'Zindan Kapısı Açılıyor';
  const body = isDisconnected
    ? 'Sunucuya ulaşamadık. İnternetini kontrol edip yeniden dene.'
    : stalled
      ? 'Normalden uzun sürdü. Beklemeye devam edebilir ya da yeniden deneyebilirsin.'
      : 'Oyun sunucumuz bir süre kimse oynamayınca uykuya geçer. İlk girişte uyanması yarım dakika kadar sürer; uyandıktan sonra oyun anında başlar.';
  const wakeNote = awake
    ? 'Uyandı'
    : stalled
      ? `${seconds} sn oldu, hâlâ deneniyor`
      : left > 0 ? `${left} sn kaldı` : 'Birazdan hazır';

  return (
    <div className="gu gu-screen fixed inset-0 z-[90] overflow-y-auto" role="status" aria-live="polite">
      <ScreenAtmosphere tone="ember" density={0.45} />
      <div className="gu-screen-body">
        <div className="flex w-full max-w-[580px] flex-col items-center gap-5 text-center">
          <div className="gu-wake-gate" style={{ ['--p' as string]: share.toFixed(3) }} data-trouble={trouble ? 'true' : undefined} aria-hidden>
            <span className="gu-wake-glow" />
            <span className="gu-wake-arch">
              <span className="gu-wake-light" />
              <span className="gu-wake-door gu-wake-door--l" />
              <span className="gu-wake-door gu-wake-door--r" />
              <span className="gu-wake-key" />
            </span>
            <span className="gu-wake-steps" />
          </div>

          <h1 className="gu-title gu-title--lg" style={{ color: isDisconnected ? tone : undefined }}>{title}</h1>
          <p className="gu-lede max-w-[46ch]">{body}</p>

          {!isDisconnected && (
            <ol className="gu-wake-list" aria-label="Bağlantı adımları">
              <Step state="done" title="Sunucuya Seslenildi" />
              <Step state={awake ? 'done' : 'active'} title="Sunucu Uyanıyor" note={wakeNote} />
              <Step state={awake ? 'active' : 'todo'} title="Zindana Giriliyor" note={awake ? 'Oda hazırlanıyor' : undefined} />
            </ol>
          )}

          <div className="w-full max-w-[420px]">
            <div className="gu-wake-bar" style={{ ['--p' as string]: share.toFixed(3), ['--c' as string]: tone }}>
              <span />
            </div>
            <p className="gu-label mt-2 flex items-center justify-center gap-3">
              <span><span className="gu-num">{seconds}</span> saniyedir bekleniyor</span>
              {trouble && reconnectAttempt > 0 && <span><span className="gu-num">{Math.min(reconnectAttempt, MAX_ATTEMPTS)} / {MAX_ATTEMPTS}</span>. deneme</span>}
            </p>
          </div>

          {trouble && error && (
            <Panel tone={isDisconnected ? 'danger' : 'gold'} flat className="px-4 py-2 text-[14.5px] font-semibold" style={{ color: tone }}>
              {error}
            </Panel>
          )}

          <div className="flex flex-wrap justify-center gap-3">
            {trouble && onRetry && <Button variant="ember" onClick={onRetry}>Yeniden Dene</Button>}
            {!isDisconnected && (
              <Button variant={trouble ? 'stone' : 'ember'} onClick={openWaitStory}>
                <Icon name="book" size={16} /> Beklerken Hikâyeyi İzle
              </Button>
            )}
            {onBack && (
              <Button variant="quiet" size="sm" onClick={onBack}>
                <Icon name="home" size={16} /> Ana Sayfa
              </Button>
            )}
          </div>

          <Panel className="mt-1 w-full px-4 py-3.5 text-left">
            <Chip color="var(--gu-gold)"><Icon name="help" size={16} />İpucu</Chip>
            <p key={tipIndex} className="gu-pop mt-2 min-h-[3em] text-[16px] leading-snug text-[color:var(--gu-parch)]">
              {GAME_TIPS[tipIndex].replace(/\{(\w+)\}/g, (m, a: string) => (a in binds ? keyLabel(binds[a as BindAction]) : m))}
            </p>
          </Panel>
        </div>
      </div>
    </div>
  );
}
