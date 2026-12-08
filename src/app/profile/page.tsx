'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { getProfileId, profilePath } from '@/lib/profile';

/** /profile — kimlik yalnız bu cihazda bilinir: yerel profile yönlendirir. */
export default function MyProfileRedirect() {
  const router = useRouter();
  useEffect(() => { router.replace(profilePath(getProfileId())); }, [router]);
  return (
    <main className="gu gu-screen">
      <div className="gu-screen-body">
        <p className="gu-lede">Profilin açılıyor…</p>
      </div>
    </main>
  );
}
