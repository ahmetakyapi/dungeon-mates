import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { isProfileId } from '../../../../shared/types';
import { CLASS_ICON, Icon } from '@/components/game/ui';
import { RecordsFrame } from '@/components/records/RecordsFrame';
import { ProfileOwnerBar } from '@/components/records/HighlightMe';
import { RunHistory } from '@/components/records/RunHistory';
import { RecordsLinks } from '@/components/records/RecordsLinks';
import {
  className, classColor, difficultyColor, difficultyName, modeName, shortDate,
} from '@/components/records/records-format';
import { loadProfile } from '@/lib/leaderboard-cache';
import { HISTORY_PAGE } from '@/lib/leaderboard-store';
import { formatCount, formatDuration } from '@/lib/format';

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  if (!isProfileId(id)) return { title: 'Profil Bulunamadı' };
  const res = await loadProfile(id);
  const name = res.ok ? res.data.accountName ?? res.data.profile?.totals.name ?? null : null;
  return {
    title: name ? `${name} · Kahraman Profili` : 'Kahraman Profili',
    robots: { index: false, follow: true },
  };
}

export default async function ProfilePage({ params }: Props) {
  const { id } = await params;
  if (!isProfileId(id)) notFound();
  const res = await loadProfile(id);
  const nav = <RecordsLinks wrapClassName="rec-links rec-links--nav" />;

  if (!res.ok || !res.data.profile) {
    const accountName = res.ok ? res.data.accountName : null;
    return (
      <RecordsFrame nav={nav}>
        <header className="rec-head">
          <h1 className="gu-title gu-title--lg rec-profile-name">{accountName ?? 'Kahraman Profili'}</h1>
          <ProfileOwnerBar profileId={id} />
        </header>
        <section className="gu-panel rec-board">
          <div className="rec-empty">
            {!res.ok ? (
              <>
                <h2 className="gu-h">Profil Şu An Açılmıyor</h2>
                <p className="gu-text mt-1 max-w-[56ch]">
                  {res.reason === 'no_database'
                    ? 'Kayıt defteri henüz bağlanmadı. Seferlerin kaybolmaz; bağlantı kurulunca burada görünecek.'
                    : 'Kayıt defterine ulaşamadık. Birkaç dakika sonra sayfayı yenilemeyi dene.'}
                </p>
              </>
            ) : (
              <>
                <h2 className="gu-h">Henüz Yazılmış Bir Sefer Yok</h2>
                <p className="gu-text mt-1 max-w-[56ch]">
                  Bu profile ait bitmiş bir sefer bulamadık. En az bir kat inip seferi bitirdiğinde sayılar ve geçmiş maçlar burada toplanır.
                </p>
                <p className="mt-4"><Link href="/" className="gu-btn" data-variant="ember">Zindana İn</Link></p>
              </>
            )}
          </div>
        </section>
      </RecordsFrame>
    );
  }

  const { totals: t, classes, recent, ranks } = res.data.profile;
  const displayName = res.data.accountName ?? t.name; // [account]
  const favourite = classes[0];
  const winRate = t.runs > 0 ? Math.round((t.wins / t.runs) * 100) : 0;

  const stats: { label: string; value: string }[] = [
    { label: 'Sefer', value: formatCount(t.runs) },
    { label: 'Zafer', value: `${formatCount(t.wins)} · %${winRate}` },
    { label: 'Öldürülen canavar', value: formatCount(t.kills) },
    { label: 'Elit ve şampiyon', value: formatCount(t.eliteKills) },
    { label: 'Verilen hasar', value: formatCount(t.damage) },
    { label: 'İyileştirme', value: formatCount(t.healing) },
    { label: 'Kaldırılan yoldaş', value: formatCount(t.revives) },
    { label: 'Yere düşüş', value: formatCount(t.deaths) },
    { label: 'Toplanan altın', value: formatCount(t.gold) },
    { label: 'En derin kat', value: `Kat ${t.bestFloor}` },
    { label: 'En yüksek skor', value: formatCount(t.bestScore) },
    { label: 'En hızlı zafer', value: t.fastestWin != null ? formatDuration(t.fastestWin) : 'Henüz yok' },
  ];

  return (
    <RecordsFrame nav={nav}>
      <header className="rec-head rec-head--profile">
        {favourite && (
          <span className="rec-badge" style={{ color: classColor(favourite.playerClass) }} aria-hidden>
            <Icon name={CLASS_ICON[favourite.playerClass] ?? 'sword'} size={40} />
          </span>
        )}
        <div className="min-w-0">
          <h1 className="gu-title gu-title--lg rec-profile-name">{displayName}</h1>
          <p className="gu-lede mt-1">
            {favourite ? `En çok ${className(favourite.playerClass)} oynuyor` : 'Kahraman'} · ilk seferi {shortDate(t.firstAt)}
          </p>
          <ProfileOwnerBar profileId={id} />
        </div>
      </header>

      <div className="rec-grid">
        <section className="gu-panel rec-card" aria-labelledby="rec-totals">
          <h2 id="rec-totals" className="gu-h mb-2">Bütün Seferlerin Toplamı</h2>
          <dl className="rec-stats">
            {stats.map((s) => (
              <div key={s.label} className="gu-stat"><dt>{s.label}</dt><dd>{s.value}</dd></div>
            ))}
          </dl>
        </section>

        <div className="rec-side">
          <section className="gu-panel rec-card" aria-labelledby="rec-ranks">
            <h2 id="rec-ranks" className="gu-h mb-2">En İyi Sıraları</h2>
            {ranks.length === 0 ? (
              <p className="gu-text">Henüz bir tabloda sırası yok.</p>
            ) : (
              <ul className="rec-ranks">
                {ranks.map((r) => (
                  <li key={`${r.mode}-${r.difficulty}`}>
                    <Link href={`/leaderboard?${new URLSearchParams({ ...(r.mode !== 'story' ? { mode: r.mode } : {}), difficulty: r.difficulty })}`} className="rec-rank-link">
                      <span className="rec-rank-n gu-num">{r.rank}.</span>
                      <span className="min-w-0">
                        <span className="block font-semibold">{modeName(r.mode)} · <span style={{ color: difficultyColor(r.difficulty) }}>{difficultyName(r.difficulty)}</span></span>
                        <span className="gu-label">En Yüksek Skor · {formatCount(r.total)} kahraman arasında</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="gu-panel rec-card" aria-labelledby="rec-classes">
            <h2 id="rec-classes" className="gu-h mb-2">Sınıflara Göre Sefer</h2>
            <ul className="rec-classes">
              {classes.map((c) => (
                <li key={c.playerClass}>
                  <span className="flex items-center gap-2" style={{ color: classColor(c.playerClass) }}>
                    <Icon name={CLASS_ICON[c.playerClass] ?? 'sword'} size={18} />
                    <span className="text-[color:var(--gu-parch)]">{className(c.playerClass)}</span>
                  </span>
                  <span className="rec-bar" aria-hidden><span style={{ width: `${Math.max(6, (c.runs / classes[0].runs) * 100)}%`, background: classColor(c.playerClass) }} /></span>
                  <span className="gu-num">{c.runs}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>

      <section className="gu-panel rec-board" aria-labelledby="rec-recent">
        <div className="rec-board-head">
          <h2 id="rec-recent" className="gu-title gu-title--sm">Geçmiş Maçlar</h2>
          <p className="gu-label">Yeniden eskiye, oyun sunucusunun saydığı gibi · {formatCount(t.runs)} sefer</p>
        </div>
        <RunHistory profileId={id} initial={recent} pageSize={HISTORY_PAGE} />
      </section>
    </RecordsFrame>
  );
}
