import type { Metadata } from 'next';
import { safeNextPath } from '../../../shared/account';
import { RecordsFrame } from '@/components/records/RecordsFrame';
import { RecordsLinks } from '@/components/records/RecordsLinks';
import { AccountPanel } from '@/components/records/AccountPanel';

export const metadata: Metadata = {
  title: 'Giriş Yap ya da Üye Ol',
  description: 'Dungeon Mates hesabı: seferlerin ve profilin her cihazda seninle.',
  alternates: { canonical: '/account' },
  robots: { index: false, follow: true },
};

type Props = { searchParams: Record<string, string | string[] | undefined> };

const first = (v: string | string[] | undefined): string | undefined => (Array.isArray(v) ? v[0] : v);

/** /account?mode=signup|login&next=/yol — giriş ve üyelik formu (istemci bileşeni). */
export default function AccountPage({ searchParams }: Props) {
  const mode = first(searchParams.mode) === 'signup' ? 'signup' : 'login';
  const next = safeNextPath(first(searchParams.next));
  return (
    <RecordsFrame nav={<RecordsLinks wrapClassName="rec-links rec-links--nav" account={false} />}>
      <AccountPanel initialMode={mode} next={next} />
    </RecordsFrame>
  );
}
