import type { Metadata } from 'next';
import Link from 'next/link';
import { LostRoom } from '@/components/records/LostRoom';

export const metadata: Metadata = { title: 'Bu Kapı Duvara Açılıyor', robots: { index: false } };

export default function NotFound() {
  return (
    <LostRoom
      title="Bu Kapı Duvara Açılıyor"
      text="Aradığın sayfa bu zindanda yok. Adres yanlış yazılmış ya da oda taşınmış olabilir. Sandık sandığın şey de sandık değil."
      art="/art/tokens/mon_mimic.webp"
    >
      <Link href="/" className="gu-btn" data-variant="ember">Ana Sayfaya Dön</Link>
      <Link href="/leaderboard" className="gu-btn">Liderlik Tablosu</Link>
    </LostRoom>
  );
}
