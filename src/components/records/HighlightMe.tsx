'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { logOut, useAccount } from '@/lib/account';
import { getProfileId } from '@/lib/profile';

/** Sunucuda çizilen tabloda bu cihazın satırını işaretler (`data-profile` → `data-me`). */
export function HighlightMe() {
  useEffect(() => {
    const id = getProfileId();
    document.querySelectorAll<HTMLElement>('[data-profile]').forEach((el) => {
      if (el.dataset.profile === id) el.setAttribute('data-me', '');
    });
  }, []);
  return null;
}

/**
 * Profil sayfasında yalnız sahibine görünen satır: hesabınsa çıkış, bu cihazın
 * anonim profiliyse üyelik çağrısı (geçmiş hesaba taşınır).
 */
export function ProfileOwnerBar({ profileId }: { profileId: string }) {
  const router = useRouter();
  const state = useAccount();
  const [deviceId, setDeviceId] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => { setDeviceId(getProfileId()); }, [state]);

  if (state.status === 'in' && state.account.profileId === profileId) {
    const onLogout = async () => {
      setLeaving(true);
      await logOut();
      router.refresh();
    };
    return (
      <div className="rec-owner-bar">
        <p className="rec-owner">Bu senin hesabın. Bağlantıyı paylaşırsan arkadaşların da görebilir.</p>
        <button type="button" className="gu-btn" data-variant="quiet" data-size="sm" onClick={onLogout} disabled={leaving}>
          {leaving ? 'Çıkılıyor…' : 'Çıkış Yap'}
        </button>
      </div>
    );
  }
  if (state.status === 'loading' || state.status === 'in' || deviceId !== profileId) return null;
  return (
    <div className="rec-owner-bar">
      <p className="rec-owner">
        Bu senin profilin; şimdilik yalnız bu cihaza bağlı.{state.status === 'anon' && ' Üye olursan geçmiş maçların hesabına taşınır, her cihazdan girersin.'}
      </p>
      {state.status === 'anon' && (
        <span className="rec-owner-actions">
          <a href="/account?mode=signup" className="gu-btn" data-variant="ember" data-size="sm">Üye Ol</a>
          <a href="/account" className="gu-btn" data-variant="quiet" data-size="sm">Giriş Yap</a>
        </span>
      )}
    </div>
  );
}
