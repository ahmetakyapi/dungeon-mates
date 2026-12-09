'use client';

import { useState, useEffect } from 'react';
import { Bar, Button, Modal, Panel, Icon } from './ui';

const SHOW_LEAVE_AFTER_MS = 10_000;
const RETRY_SECONDS = 5;

type DisconnectOverlayProps = {
  isDisconnected: boolean;
  /** [resume] Sunucu yeni sürüme geçiyor: kopuş beklenen bir şey, sefer kat başı kaydından sürer. */
  restarting?: boolean;
  /** [stable] `recover`: oda bir hatadan sonra bu katın başından yeniden kuruluyor. */
  reason?: 'update' | 'recover';
  /** [rejoin] Beklemeden yeniden bağlan. */
  onRetry?: () => void;
  onLeave: () => void;
};

/** Shown over a running game when the socket drops; the game view stays behind it. */
export function DisconnectOverlay({ isDisconnected, restarting = false, reason = 'update', onRetry, onLeave }: DisconnectOverlayProps) {
  const [showLeave, setShowLeave] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const [countdown, setCountdown] = useState(RETRY_SECONDS);

  useEffect(() => {
    if (!isDisconnected) {
      setShowLeave(false);
      setRetryCount(0);
      setCountdown(RETRY_SECONDS);
      return;
    }
    const leaveTimer = setTimeout(() => setShowLeave(true), restarting ? SHOW_LEAVE_AFTER_MS * 4 : SHOW_LEAVE_AFTER_MS);
    return () => clearTimeout(leaveTimer);
  }, [isDisconnected, restarting]);

  useEffect(() => {
    if (!isDisconnected) return;
    const interval = setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          setRetryCount((r) => r + 1);
          return RETRY_SECONDS;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [isDisconnected]);

  return (
    <Modal open={isDisconnected} labelledBy="disconnect-title" tone={restarting ? 'stone' : 'danger'} width={460} z={95}>
      <Panel size="lg" tone={restarting ? 'ember' : 'danger'} className="flex flex-col items-center gap-4 p-6 text-center sm:p-7">
        <Icon name={restarting ? 'up' : 'plug'} size={36} color={restarting ? 'var(--gu-torch)' : 'var(--gu-danger-hi)'} className="gu-blink" />
        <h2 id="disconnect-title" className="gu-title gu-title--md">{restarting ? (reason === 'recover' ? 'Zindan Toparlanıyor' : 'Zindan Güncelleniyor') : 'Bağlantı Koptu'}</h2>
        <p className="gu-lede text-[15.5px]">
          {restarting
            ? reason === 'recover'
              ? 'Odada bir aksaklık oldu. Birkaç saniye içinde bu katın başından devam edersin: seviyen, tılsımların, silahların ve altının yerinde.'
              : 'Yeni sürüm yükleniyor. Sunucu dönünce bu katın başından devam edersin: seviyen, tılsımların, silahların ve altının yerinde.'
            : 'Yeniden bağlanmayı deniyoruz. Kahramanın seferde seni bekliyor, bağlantı gelince kaldığın yerden sürer.'}
        </p>
        <div className="w-full" role="status" aria-live="polite">
          <Bar value={RETRY_SECONDS - countdown} max={RETRY_SECONDS - 1} height={10} color="var(--gu-torch)" label="Sonraki denemeye kalan süre" />
          <p className="gu-label mt-2">
            <span className="gu-num">{retryCount + 1}</span>. deneme · sıradaki <span className="gu-num">{countdown}</span> sn sonra
          </p>
        </div>
        {onRetry && !restarting && (
          <Button variant="ember" onClick={onRetry}>
            <Icon name="plug" size={16} /> Şimdi Bağlan
          </Button>
        )}
        {showLeave ? (
          <Button variant="danger" onClick={onLeave}>
            <Icon name="home" size={16} /> Ana Sayfaya Dön
          </Button>
        ) : (
          <p className="gu-label">Uzun sürerse buradan ana sayfaya dönebileceksin.</p>
        )}
      </Panel>
    </Modal>
  );
}
