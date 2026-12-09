'use client';

import { useEffect, useState } from 'react';
import { useAccount } from '@/lib/account';
import { getProfileId, profilePath } from '@/lib/profile';
import '@/styles/records.css';

/**
 * "Profilim" ve "Liderlik Tablosu" bağlantıları (landing oyna paneli, lobi,
 * oyun sonu, kayıt sayfaları) ve hesap girişi: girişliyken "Profilim" yerine
 * kullanıcı adı, değilse ayrıca "Giriş Yap" (`/account`). Profil kimliği yalnız
 * tarayıcıda bilinir; ilk boyamada /profile'e gider, o sayfa yerel profile
 * yönlendirir. Oyun içinden (lobi) yeni sekmede açılır, oda düşmesin.
 */
export function RecordsLinks({ className = 'gu-btn', newTab = false, wrapClassName = 'rec-links', account = true }: {
  className?: string;
  newTab?: boolean;
  wrapClassName?: string;
  /** Hesap girişini göster (giriş sayfasının kendisinde kapalı). */
  account?: boolean;
}) {
  const state = useAccount(); // [account]
  const [href, setHref] = useState('/profile');
  useEffect(() => { setHref(profilePath(getProfileId())); }, [state]);
  const target = newTab ? { target: '_blank', rel: 'noopener' } : {};
  const signedIn = state.status === 'in' ? state.account : null;
  return (
    <span className={wrapClassName}>
      {signedIn ? (
        <a href={profilePath(signedIn.profileId)} className={className} data-variant="quiet" data-size="sm" title="Profilin" {...target}>
          <span className="rec-link-user">{signedIn.username}</span>
        </a>
      ) : (
        <a href={href} className={className} data-variant="quiet" data-size="sm" {...target}>Profilim</a>
      )}
      <a href="/leaderboard" className={className} data-variant="quiet" data-size="sm" {...target}>Liderlik Tablosu</a>
      {account && state.status === 'anon' && (
        <a href="/account" className={className} data-variant="quiet" data-size="sm" {...target}>Giriş Yap</a>
      )}
    </span>
  );
}
