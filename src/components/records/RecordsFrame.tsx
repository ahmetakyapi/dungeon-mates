import type { ReactNode } from 'react';
import { Fraunces } from 'next/font/google';
import Link from 'next/link';
import { ScreenAtmosphere } from '@/components/fx/ScreenAtmosphere';
import { Icon } from '@/components/game/ui';
import '@/styles/records.css';

// Oyunun menü ekranlarıyla aynı başlık yazısı (app/game/layout.tsx).
const fraunces = Fraunces({
  subsets: ['latin', 'latin-ext'],
  variable: '--font-serif',
  display: 'swap',
  axes: ['opsz', 'SOFT'],
});

/** Liderlik ve profil sayfalarının odası: oyunun menü ekranı, kaydırılabilir. */
export function RecordsFrame({ children, nav }: { children: ReactNode; nav?: ReactNode }) {
  return (
    <div className={fraunces.variable} style={{ display: 'contents' }}>
      <main className="gu rec">
        <ScreenAtmosphere tone="ember" torches density={0.3} />
        <div className="rec-body">
          <nav className="rec-nav" aria-label="Sayfalar">
            <Link href="/" className="gu-btn" data-variant="quiet" data-size="sm">
              <Icon name="home" size={16} /> Ana Sayfa
            </Link>
            <span className="rec-nav-end">{nav}</span>
          </nav>
          {children}
        </div>
      </main>
    </div>
  );
}
