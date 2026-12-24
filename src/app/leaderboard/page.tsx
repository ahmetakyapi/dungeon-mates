import type { Metadata } from 'next';
import Link from 'next/link';
import {
  BOARDS, BOARD_ORDER, DEFAULT_MODE, DIFFICULTY_ORDER, MODE_ORDER, isArenaMode,
  isBoardId, isDifficultyId, isGameModeId, isTimeRange,
  type BoardId, type DifficultyId, type GameModeId, type TimeRange,
} from '../../../shared/types';
import { CLASS_ICON, Icon } from '@/components/game/ui';
import { RecordsFrame } from '@/components/records/RecordsFrame';
import { HighlightMe } from '@/components/records/HighlightMe';
import { RecordsLinks } from '@/components/records/RecordsLinks';
import {
  boardValue, className, classColor, difficultyColor, difficultyName, modeName, partyLabel, shortDate,
} from '@/components/records/records-format';
import { loadBoard } from '@/lib/leaderboard-cache';
import { OG_BASE } from '@/lib/site-meta';

export const metadata: Metadata = {
  title: 'Liderlik Tablosu',
  description: 'Zindanın en derine inenleri, en çok canavar devirenleri ve en hızlı zaferleri. Sayıları oyun sunucusu tutar.',
  alternates: { canonical: '/leaderboard' },
  openGraph: { ...OG_BASE, url: '/leaderboard', title: 'Liderlik Tablosu' },
};

type SearchParams = Record<string, string | string[] | undefined>;
type Props = { searchParams: Promise<SearchParams> };

type Filter = { board: BoardId; mode: GameModeId; difficulty: DifficultyId | null; range: TimeRange };

const first = (v: string | string[] | undefined): string | undefined => (Array.isArray(v) ? v[0] : v);

function readFilter(sp: SearchParams): Filter {
  const board = first(sp.board ?? sp.tablo);
  const mode = first(sp.mode ?? sp.mod);
  const diff = first(sp.difficulty ?? sp.zorluk);
  const range = first(sp.range ?? sp.zaman);
  return {
    board: isBoardId(board) ? board : 'score',
    mode: isGameModeId(mode) ? mode : DEFAULT_MODE,
    difficulty: isDifficultyId(diff) ? diff : null,
    range: isTimeRange(range) ? range : 'all',
  };
}

function hrefFor(f: Filter, patch: Partial<Filter>): string {
  const n = { ...f, ...patch };
  const q = new URLSearchParams();
  if (n.board !== 'score') q.set('board', n.board);
  if (n.mode !== DEFAULT_MODE) q.set('mode', n.mode);
  if (n.difficulty) q.set('difficulty', n.difficulty);
  if (n.range !== 'all') q.set('range', n.range);
  const s = q.toString();
  return s ? `/leaderboard?${s}` : '/leaderboard';
}

const RANGE_LABEL: Record<TimeRange, string> = { week: 'Bu Hafta', all: 'Tüm Zamanlar' };

export default async function LeaderboardPage({ searchParams }: Props) {
  const f = readFilter(await searchParams);
  const board = BOARDS[f.board];
  const result = await loadBoard(f.board, { mode: f.mode, difficulty: f.difficulty, range: f.range });

  return (
    <RecordsFrame nav={<RecordsLinks wrapClassName="rec-links rec-links--nav" />}>
      <header className="rec-head">
        <h1 className="gu-title gu-title--lg">Liderlik Tablosu</h1>
        <p className="gu-lede mt-2 max-w-[60ch]">
          Sayıları oyun sunucusu tutar, seferin sonunda kendisi yazar. Her oyuncu bir tabloda en iyi seferiyle bir kez görünür.
        </p>
      </header>

      <nav className="rec-tabs" aria-label="Tablolar">
        {BOARD_ORDER.map((id) => (
          <Link key={id} href={hrefFor(f, { board: id })} className="rec-tab" aria-current={id === f.board ? 'page' : undefined} scroll={false}>
            {/* [rec-tabs] Phone: the short name, so all five tabs fit (the long ones were cut at the edge). */}
            <span className="rec-tab-long">{BOARDS[id].title}</span>
            <span className="rec-tab-short" aria-hidden>{BOARDS[id].short}</span>
          </Link>
        ))}
      </nav>

      <div className="rec-filters">
        <FilterRow label="Mod">
          {/* Antrenman ve Düello sıralanmaz (arena modları): süzgeçte boş tablo göstermesinler. */}
          {MODE_ORDER.filter((m) => !isArenaMode(m)).map((m) => (
            <FilterLink key={m} href={hrefFor(f, { mode: m })} on={m === f.mode}>{modeName(m)}</FilterLink>
          ))}
        </FilterRow>
        <FilterRow label="Zorluk">
          <FilterLink href={hrefFor(f, { difficulty: null })} on={f.difficulty === null}>Hepsi</FilterLink>
          {DIFFICULTY_ORDER.map((d) => (
            <FilterLink key={d} href={hrefFor(f, { difficulty: d })} on={d === f.difficulty}>{difficultyName(d)}</FilterLink>
          ))}
        </FilterRow>
        <FilterRow label="Zaman">
          {(['week', 'all'] as const).map((r) => (
            <FilterLink key={r} href={hrefFor(f, { range: r })} on={r === f.range}>{RANGE_LABEL[r]}</FilterLink>
          ))}
        </FilterRow>
      </div>

      <section className="gu-panel rec-board" aria-labelledby="rec-board-title">
        <div className="rec-board-head">
          <h2 id="rec-board-title" className="gu-title gu-title--sm">{board.title}</h2>
          <p className="gu-label">
            {board.note} · {modeName(f.mode)} · {f.difficulty ? difficultyName(f.difficulty) : 'Bütün Zorluklar'} · {RANGE_LABEL[f.range]}
          </p>
        </div>

        {!result.ok ? (
          <Empty title="Tablo Şu An Açılmıyor">
            {result.reason === 'no_database'
              ? 'Kayıt defteri henüz bağlanmadı. Seferlerin sunucuda duruyor, bağlantı kurulunca burada görünecek.'
              : 'Kayıt defterine ulaşamadık. Birkaç dakika sonra sayfayı yenilemeyi dene.'}
          </Empty>
        ) : result.data.length === 0 ? (
          <Empty title="Burada Henüz Kimse Yok">
            {f.board === 'speed'
              ? 'Bu seçimde zaferle biten bir sefer yok. Karanmir hâlâ bekliyor; ilk adı sen yazabilirsin.'
              : 'Bu seçimde kayıtlı bir sefer yok. Bir sefer bitir, adın ilk sıraya yazılsın.'}
          </Empty>
        ) : (
          <ol className="rec-list">
            {result.data.map((e, i) => (
              <li key={e.profileId} className="rec-row" data-profile={e.profileId} data-podium={i < 3 ? i + 1 : undefined}>
                <span className="rec-rank gu-num" aria-label={`${i + 1}. sıra`}>{i + 1}</span>
                <span className="rec-cls" style={{ color: classColor(e.playerClass) }} aria-hidden>
                  <Icon name={CLASS_ICON[e.playerClass] ?? 'sword'} size={22} />
                </span>
                <span className="rec-who">
                  <Link href={`/profile/${e.profileId}`} className="rec-name">{e.name}</Link>
                  <span className="rec-meta">
                    {className(e.playerClass)}
                    {f.board === 'lifetime' ? ` · ${e.partySize} sefer` : ` · ${partyLabel(e.partySize)}`}
                    {!f.difficulty && f.board !== 'lifetime' && (
                      <> · <span style={{ color: difficultyColor(e.difficulty) }}>{difficultyName(e.difficulty)}</span></>
                    )}
                    {f.board !== 'lifetime' && <span className="rec-date"> · {shortDate(e.at)}</span>}
                  </span>
                </span>
                <span className="rec-val gu-num">{boardValue(f.board, f.mode, e.value)}</span>
              </li>
            ))}
          </ol>
        )}
      </section>
      <p className="gu-label rec-foot">
        Bot yoldaşlar ve geliştirme ayarlarıyla oynanan seferler tabloya girmez. Tablo dakikada bir yenilenir.
      </p>
      <HighlightMe />
    </RecordsFrame>
  );
}

function FilterRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rec-filter">
      <span className="rec-filter-label">{label}</span>
      <div className="rec-filter-opts">{children}</div>
    </div>
  );
}

function FilterLink({ href, on, children }: { href: string; on: boolean; children: React.ReactNode }) {
  return (
    <Link href={href} className="rec-opt" aria-current={on ? 'true' : undefined} scroll={false}>{children}</Link>
  );
}

function Empty({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rec-empty">
      <h3 className="gu-h">{title}</h3>
      <p className="gu-text mt-1 max-w-[52ch]">{children}</p>
    </div>
  );
}
