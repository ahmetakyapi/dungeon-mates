'use client';

import { useEffect, useState } from 'react';
import { getProfileId, profilePath } from '@/lib/profile';
import '@/styles/records.css';

/**
 * "Profilim" ve "Liderlik Tablosu" bağlantıları (landing oyna paneli, lobi,
 * oyun sonu). Profil kimliği yalnız tarayıcıda bilinir; ilk boyamada /profile'e
 * gider, o sayfa yerel profile yönlendirir. Oyun içinden (lobi) yeni sekmede
 * açılır, oda düşmesin.
 */
export function RecordsLinks({ className = 'gu-btn', newTab = false, wrapClassName = 'rec-links' }: {
  className?: string;
  newTab?: boolean;
  wrapClassName?: string;
}) {
  const [href, setHref] = useState('/profile');
  useEffect(() => { setHref(profilePath(getProfileId())); }, []);
  const target = newTab ? { target: '_blank', rel: 'noopener' } : {};
  return (
    <span className={wrapClassName}>
      <a href={href} className={className} data-variant="quiet" data-size="sm" {...target}>Profilim</a>
      <a href="/leaderboard" className={className} data-variant="quiet" data-size="sm" {...target}>Liderlik Tablosu</a>
    </span>
  );
}
