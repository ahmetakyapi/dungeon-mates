'use client';

import { LostRoom } from '@/components/records/LostRoom';

/** Any page under the root layout that throws while rendering lands here. */
export default function PageError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <LostRoom
      title="Tavan Bir Anlığına Çöktü"
      text="Sayfa açılırken bir şey ters gitti. Yeniden denersen çoğu zaman yol açılır; kayıtların bu cihazda duruyor."
      art="/art/tokens/mon_crystal_golem.webp"
    >
      <button type="button" className="gu-btn" data-variant="ember" onClick={reset}>Yeniden Dene</button>
      {/* A full load on purpose: it drops whatever state the page broke with. */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a href="/" className="gu-btn">Ana Sayfaya Dön</a>
    </LostRoom>
  );
}
