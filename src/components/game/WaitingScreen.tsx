'use client';

import { useState, useEffect } from 'react';
import { ScreenAtmosphere } from '@/components/fx/ScreenAtmosphere';
import { Bar, Button, Chip, Panel, PixelIcon } from './ui';

type WaitingScreenProps = {
  connectionState: 'connecting' | 'disconnected';
  reconnectAttempt: number;
  error?: string;
  onRetry?: () => void;
  onBack?: () => void;
};

const GAME_TIPS = [
  'Savaşçı öne geçer; Kalkan Duvarı açıkken darbeleri o alır, takım arkasında kalır.',
  'Büyücü güçlü ama kırılgandır. Mesafeni koru.',
  'Okçunun menzili en uzunudur; düşman sana ulaşmadan bitir.',
  'Sandığın yanında R tuşuna bas. İçinden iksir ve güçlendirme çıkar.',
  'Her katta canavarlar güçlenir. Dükkânı boş geçme.',
  'Boss vurmadan önce yerde saldırı alanı belirir. Kırmızıyı görünce çekil.',
  'Merdiven, kattaki odalar temizlenince açılır.',
  'Altını biriktir: kat aralarında Vezneci Arin iksir ve kalıcı yükseltme satar.',
  'E tuşu sınıfının yeteneğidir; bekleme süresi alttaki çubukta görünür.',
  'Q ile takla at. Takla sırasında hasar almazsın.',
  'M tuşu haritayı büyütür; gidilmemiş geçitler turuncu yanıp söner.',
  'Tab tuşu karakter sayfasını açar: değerlerin ve aldığın ustalıklar orada.',
  'Yere düşen arkadaşının yanında R tuşuna basılı tut, kaldır.',
  'Sunak odasında üç kutsamadan birini seçersin; inişin sonuna kadar kalır.',
] as const;

/** Socket.IO is configured for 10 attempts (useGameSocket). */
const MAX_ATTEMPTS = 10;
/** Roughly how long a cold server takes; the bar is a patience meter against it. */
const EXPECTED_SECONDS = 45;

function useElapsed(): number {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const start = Date.now();
    const interval = setInterval(() => setSeconds(Math.floor((Date.now() - start) / 1000)), 500);
    return () => clearInterval(interval);
  }, []);
  return seconds;
}

/** Full-screen wait while the socket connects (the server may be waking from sleep). */
export function WaitingScreen({ connectionState, reconnectAttempt, error, onRetry, onBack }: WaitingScreenProps) {
  // A random initial tip would differ between server and client; pick after mount.
  const [tipIndex, setTipIndex] = useState(0);
  useEffect(() => { setTipIndex(Math.floor(Math.random() * GAME_TIPS.length)); }, []);
  useEffect(() => {
    const interval = setInterval(() => setTipIndex((prev) => (prev + 1) % GAME_TIPS.length), 6_000);
    return () => clearInterval(interval);
  }, []);
  const seconds = useElapsed();

  const isDisconnected = connectionState === 'disconnected';
  const stalled = reconnectAttempt >= 5;
  const showActions = isDisconnected || stalled;
  const tone = isDisconnected ? 'var(--gu-danger-hi)' : stalled ? 'var(--gu-gold)' : 'var(--gu-torch)';
  const title = isDisconnected ? 'Bağlantı Koptu' : stalled ? 'Sunucu Gecikiyor' : 'Sunucu Uyanıyor';
  const body = isDisconnected
    ? 'Sunucuya ulaşamadık. İnternetini kontrol edip yeniden dene.'
    : stalled
      ? 'Normalden uzun sürdü. Beklemeye devam edebilir ya da yeniden deneyebilirsin.'
      : 'Sunucu bir süre boş kalınca uyur; ilk bağlantı yarım dakikayı bulabilir.';

  return (
    <div className="gu gu-screen fixed inset-0 z-[90] overflow-y-auto" role="status" aria-live="polite">
      <ScreenAtmosphere tone="ember" density={0.35} />
      <div className="gu-screen-body">
        <div className="flex w-full max-w-[560px] flex-col items-center gap-5 text-center">
          <PixelIcon name={isDisconnected ? 'plug' : 'door'} size={48} color={tone} className={isDisconnected ? '' : 'gu-blink'} />
          <h1 className="gu-title gu-title--lg">{title}</h1>
          <p className="gu-lede max-w-[44ch]">{body}</p>

          {error && (
            <Panel tone={isDisconnected ? 'danger' : 'gold'} flat className="px-4 py-2 text-[14.5px] font-semibold" style={{ color: tone }}>
              {error}
            </Panel>
          )}

          <div className="w-full max-w-[400px]">
            <Bar value={Math.min(seconds, EXPECTED_SECONDS)} max={EXPECTED_SECONDS} height={12} color={tone} ticks label="Bekleme süresi" />
            <p className="gu-label mt-2 flex items-center justify-center gap-3">
              <span><span className="gu-num">{seconds}</span> saniyedir bekleniyor</span>
              {reconnectAttempt > 0 && <span><span className="gu-num">{Math.min(reconnectAttempt, MAX_ATTEMPTS)} / {MAX_ATTEMPTS}</span>. deneme</span>}
            </p>
          </div>

          {(showActions || onBack) && (
            <div className="flex flex-wrap justify-center gap-3">
              {showActions && onRetry && <Button variant="ember" onClick={onRetry}>Yeniden Dene</Button>}
              {onBack && (
                <Button variant={showActions ? 'stone' : 'quiet'} size={showActions ? 'md' : 'sm'} onClick={onBack}>
                  <PixelIcon name="home" size={12} /> Ana Sayfa
                </Button>
              )}
            </div>
          )}

          <Panel className="mt-2 w-full px-4 py-3.5 text-left">
            <Chip color="var(--gu-gold)"><PixelIcon name="help" size={12} />İpucu</Chip>
            <p key={tipIndex} className="gu-pop mt-2 min-h-[3em] text-[15.5px] leading-snug text-[color:var(--gu-parch)]">
              {GAME_TIPS[tipIndex]}
            </p>
          </Panel>
        </div>
      </div>
    </div>
  );
}
