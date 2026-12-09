'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { activeChallenges, codexProgress, rankProgress } from '../../../shared/types';
import { ChallengesPanel } from '@/components/game/challenges/ChallengesPanel';
import { CodexPanel } from '@/components/game/codex/CodexPanel';
import { useChallenges } from '@/lib/challenge-store';
import { useCodex } from '@/lib/codex-store';
import { loadMeta } from '@/lib/meta-progression';
import { useAccount } from '@/lib/account';
import { getProfileId, profilePath } from '@/lib/profile';

/**
 * Everything besides playing, as a menu that says what each place is.
 *
 * Four destinations, each with a mark, its name, one line on what is inside
 * and, where this browser knows something, the reader's own state: today's
 * goals left, how full the discovery book is, rank and deepest floor. The
 * reader's data lives in localStorage, so the server renders the same cells
 * with the plain descriptions and the state fills in after mount.
 *
 * Two panels open in place (challenges, the discovery book); profile and
 * leaderboard are pages. Under the strip, one line for the account: sign up /
 * log in, or (signed in) the profile cell carries the username instead.
 */

type Glyph = 'flag' | 'book' | 'crest' | 'podium';

/** Line marks on a 24 grid, 1.6 stroke: the parchment outline plus one ember detail. */
function MenuGlyph({ name }: { name: Glyph }) {
  const common = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  return (
    <svg viewBox="0 0 24 24" width={24} height={24} aria-hidden focusable="false">
      {name === 'flag' && (
        <>
          <path {...common} d="M6 21V3.5" />
          <path className="lp-menu-glow" d="M6.8 4.5h10.4l-2.6 3.9 2.6 3.9H6.8Z" />
          <path {...common} d="M6 4.5h11.2l-2.6 3.9 2.6 3.9H6" />
        </>
      )}
      {name === 'book' && (
        <>
          <path {...common} d="M12 6.6C10 5.1 7.2 4.6 4 5v13.2c3.2-.4 6 .1 8 1.6 2-1.5 4.8-2 8-1.6V5c-3.2-.4-6 .1-8 1.6Z" />
          <path {...common} d="M12 6.6v13.2" />
          <path className="lp-menu-glow" d="M15 9.2 16.6 8l1.6 1.2-.6 1.9h-2Z" />
        </>
      )}
      {name === 'crest' && (
        <>
          <path {...common} d="M12 3.2 19 6v5.2c0 4.4-2.9 7.8-7 9.6-4.1-1.8-7-5.2-7-9.6V6Z" />
          <path className="lp-menu-glow" d="m12 8.2 1.15 2.3 2.55.37-1.85 1.8.44 2.53L12 14.01 9.71 15.2l.44-2.53-1.85-1.8 2.55-.37Z" />
        </>
      )}
      {name === 'podium' && (
        <>
          <path {...common} d="M3 20.5h18M9 20.5V11h6v9.5M3.5 20.5v-6H9M15 20.5V15h5.5v5.5" />
          <path className="lp-menu-glow" d="m12 3.6.9 1.8 2 .3-1.45 1.4.35 2L12 8.15l-1.8.95.35-2L9.1 5.7l2-.3Z" />
        </>
      )}
    </svg>
  );
}

function Cell({ glyph, name, desc, side, ...action }: {
  glyph: Glyph;
  name: string;
  desc: ReactNode;
  side?: ReactNode;
} & ({ href: string; onClick?: never } | { onClick: () => void; href?: never })) {
  const body = (
    <>
      <span className="lp-menu-mark"><MenuGlyph name={glyph} /></span>
      <span className="lp-menu-text">
        <span className="lp-menu-head">
          <span className="lp-menu-name">{name}</span>
          <span className="lp-menu-side">{side || <Chevron />}</span>
        </span>
        <span className="lp-menu-desc">{desc}</span>
      </span>
    </>
  );
  return (
    <li>
      {action.href !== undefined
        ? <a className="lp-menu-item" href={action.href}>{body}</a>
        : <button type="button" className="lp-menu-item" aria-haspopup="dialog" onClick={action.onClick}>{body}</button>}
    </li>
  );
}

function Chevron() {
  return (
    <svg className="lp-menu-chev" viewBox="0 0 16 16" width={16} height={16} aria-hidden focusable="false">
      <path d="M6 3.5 10.5 8 6 12.5" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

type Me = { bestFloor: number; runs: number };

export function HeroMenu({ className = '', label = 'Oyun menüsü' }: { className?: string; label?: string }) {
  const challenges = useChallenges();
  const codex = useCodex();
  const [open, setOpen] = useState<'challenges' | 'codex' | null>(null);
  const [href, setHref] = useState('/profile');
  const [me, setMe] = useState<Me | null>(null);
  const close = useCallback(() => setOpen(null), []);
  const account = useAccount(); // [account]
  const signedIn = account.status === 'in' ? account.account : null;

  useEffect(() => {
    setHref(profilePath(getProfileId()));
    const meta = loadMeta();
    setMe({ bestFloor: meta.bestFloor, runs: meta.totalRuns });
  }, [open, account]);

  let left: number | null = null;
  if (challenges) {
    left = 0;
    for (const c of activeChallenges(challenges).daily) if (!challenges.daily.claimed.includes(c.id)) left++;
  }
  const pct = codex ? Math.floor(codexProgress(codex).pct * 100) : null;
  const rank = challenges ? rankProgress(challenges.xp) : null;

  return (
    <nav className={`lp-menu-list ${className}`} aria-label={label}>
      <ul>
        <Cell
          glyph="flag" name="Mücadeleler" onClick={() => setOpen('challenges')}
          desc="Günlük ve haftalık hedefler; kadim altın ve rütbe kazandırır"
          side={left !== null && (
            <span className="lp-menu-pill" data-done={left === 0 ? 'true' : undefined}>
              {left === 0 ? 'Bugün Tamam' : `${left} Hedef Kaldı`}
            </span>
          )}
        />
        <Cell
          glyph="book" name="Keşif Defteri" onClick={() => setOpen('codex')}
          desc="Karşılaştığın canavarlar, bosslar, tılsımlar ve hikâye sayfaları"
          side={pct !== null && (
            <span className="lp-menu-meter" aria-label={`Yüzde ${pct} dolu`}>
              <i aria-hidden><b style={{ transform: `scaleX(${Math.max(0.02, pct / 100)})` }} /></i>
              <span>%{pct}</span>
            </span>
          )}
        />
        <Cell
          glyph="crest" name={signedIn ? signedIn.username : 'Profilim'} href={signedIn ? profilePath(signedIn.profileId) : href}
          desc={rank && me && me.runs > 0
            ? `${rank.rank.name} rütbesi, en derin ${me.bestFloor}. kat, ${me.runs} sefer`
            : 'Rütben, seviyen ve en iyi seferlerin'}
          side={rank && <span className="lp-menu-pill">Seviye {rank.level}</span>}
        />
        <Cell
          glyph="podium" name="Liderlik Tablosu" href="/leaderboard"
          desc="Zindanın en derine inenleri ve en hızlı zaferler"
        />
      </ul>
      {account.status === 'anon' && (
        <p className="lp-menu-account">
          <span>Seferlerini bir hesapta topla, her cihazdan aynı profille gir.</span>
          <span className="lp-menu-account-links">
            <a href="/account?mode=signup" className="lp-btn lp-btn--ghost lp-btn--sm">Üye Ol</a>
            <a href="/account" className="lp-btn lp-btn--quiet lp-btn--sm">Giriş Yap</a>
          </span>
        </p>
      )}
      {open === 'challenges' && typeof document !== 'undefined' && createPortal(<ChallengesPanel open onClose={close} />, document.body)}
      {open === 'codex' && typeof document !== 'undefined' && createPortal(<div className="gu"><CodexPanel onClose={close} /></div>, document.body)}
    </nav>
  );
}
