'use client';

import { useEffect, useRef } from 'react';

/** Seçim bu kadar sonra hâlâ onaylanmadıysa yeniden gönderilir (ms). */
const RETRY_MS = 1400;
/** Bu kadar yeniden göndermeden sonra el açılır: oyuncu yeniden seçebilir. */
const MAX_RETRIES = 3;

/**
 * Bir seçim (kart, kutsama) gönderildi ama sunucunun teklifi değişmedi:
 * olay düştü (hız sınırı, kopma) ya da sunucu reddetti. Kilitli kalan el
 * oyuncuyu — solo duraklatmayla birlikte — sonsuza dek bekletmesin diye
 * aynı seçim birkaç kez yeniden gönderilir, sonra el açılır. Teklif değişince
 * (onay = sunucu teklifi kaldırdı ya da yeniledi) bileşen zaten sıfırlanır.
 */
export function usePickRetry(offerKey: string, chosen: string | null, resend: (id: string) => void, unlock: () => void): void {
  // Callbacks via refs: the parent re-renders with every state (20 Hz) and must not restart the timer.
  const resendRef = useRef(resend);
  const unlockRef = useRef(unlock);
  resendRef.current = resend;
  unlockRef.current = unlock;
  useEffect(() => {
    if (chosen === null) return;
    let tries = 0;
    const timer = window.setInterval(() => {
      tries += 1;
      if (tries > MAX_RETRIES) {
        window.clearInterval(timer);
        unlockRef.current();
        return;
      }
      resendRef.current(chosen);
    }, RETRY_MS);
    return () => window.clearInterval(timer);
    // offerKey: a new offer clears `chosen`, which stops this timer.
  }, [offerKey, chosen]);
}
