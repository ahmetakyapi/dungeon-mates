'use client';

import { useEffect, useId, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import {
  AUTH_ERROR_TEXT, PASSWORD_HINT, PASSWORD_MAX, PASSWORD_PROBLEM_TEXT, USERNAME_HINT, USERNAME_MAX,
  USERNAME_PROBLEM_TEXT, passwordProblem, usernameProblem,
} from '../../../shared/account';
import { logIn, logOut, signUp, useAccount } from '@/lib/account';
import { profilePath } from '@/lib/profile';

type Mode = 'login' | 'signup';
type Field = 'username' | 'password' | 'confirm';

const COPY: Record<Mode, { title: string; lede: string; submit: string; busy: string }> = {
  login: {
    title: 'Hesabına Giriş Yap',
    lede: 'Hesabınla girdiğin her cihazda aynı profil açılır; bu cihazda oynadığın yeni seferler de hesabına yazılır.',
    submit: 'Giriş Yap',
    busy: 'Giriliyor…',
  },
  signup: {
    title: 'Yeni Hesap Aç',
    lede: 'Bu cihazdaki seferlerin ve profilin hesabına taşınır. Yalnız bir kullanıcı adı ve şifre yeter; e-posta istemiyoruz.',
    submit: 'Hesap Aç',
    busy: 'Hesap açılıyor…',
  },
};

/** Giriş / üyelik formu; girişliyken hesabın özeti ve çıkış. */
export function AccountPanel({ initialMode, next }: { initialMode: Mode; next: string | null }) {
  const router = useRouter();
  const state = useAccount();
  const [mode, setMode] = useState<Mode>(initialMode);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [reveal, setReveal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; field?: Field } | null>(null);
  const [leaving, setLeaving] = useState(false);
  const id = useId();

  useEffect(() => { setError(null); }, [mode]);

  const switchMode = (m: Mode) => {
    setMode(m);
    const url = new URL(window.location.href);
    url.searchParams.set('mode', m);
    window.history.replaceState(null, '', url);
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (mode === 'signup') {
      const u = usernameProblem(username);
      if (u) return setError({ message: USERNAME_PROBLEM_TEXT[u], field: 'username' });
      const p = passwordProblem(password, username);
      if (p) return setError({ message: PASSWORD_PROBLEM_TEXT[p], field: 'password' });
      if (confirm !== password) return setError({ message: 'İki şifre aynı değil.', field: 'confirm' });
    } else if (!username.trim() || !password) {
      return setError({ message: 'Kullanıcı adını ve şifreni yaz.', field: !username.trim() ? 'username' : 'password' });
    }
    setBusy(true);
    setError(null);
    const out = mode === 'signup' ? await signUp(username.trim(), password) : await logIn(username.trim(), password);
    if (!out.ok) {
      setBusy(false);
      setError({ message: out.message, field: out.field });
      return;
    }
    setPassword('');
    setConfirm('');
    router.push(next ?? profilePath(out.account.profileId));
    router.refresh();
  };

  const onLogout = async () => {
    setLeaving(true);
    await logOut();
    setLeaving(false);
    router.refresh();
  };

  if (state.status === 'in') {
    return (
      <section className="gu-panel acc-panel" aria-labelledby={`${id}-t`}>
        <h1 id={`${id}-t`} className="gu-title gu-title--md">Hesabın Açık</h1>
        <p className="acc-lede">
          <b className="acc-name">{state.account.username}</b> olarak girdin. Bu cihazda bitirdiğin seferler hesabının profiline yazılır.
        </p>
        <div className="acc-actions">
          <a href={profilePath(state.account.profileId)} className="gu-btn" data-variant="ember" data-block>Profiline Git</a>
          <button type="button" className="gu-btn" data-variant="quiet" data-block onClick={onLogout} disabled={leaving}>
            {leaving ? 'Çıkılıyor…' : 'Çıkış Yap'}
          </button>
        </div>
        <p className="acc-note">Çıkış yaparsan bu cihaz girişten önceki anonim profiline döner; hesabın ve geçmiş maçların silinmez.</p>
      </section>
    );
  }

  const off = state.status === 'off';
  const copy = COPY[mode];
  const invalid = (f: Field) => (error?.field === f ? true : undefined);

  return (
    <section className="gu-panel acc-panel" aria-labelledby={`${id}-t`}>
      <div className="acc-switch" role="tablist" aria-label="Giriş ya da üyelik">
        {(['login', 'signup'] as const).map((m) => (
          <button
            key={m} type="button" role="tab" className="acc-tab" aria-selected={mode === m}
            onClick={() => switchMode(m)}
          >
            {m === 'login' ? 'Giriş Yap' : 'Üye Ol'}
          </button>
        ))}
      </div>

      <h1 id={`${id}-t`} className="gu-title gu-title--md">{copy.title}</h1>
      <p className="acc-lede">{copy.lede}</p>

      {off && (
        <p className="acc-alert" role="status">{AUTH_ERROR_TEXT.no_database}</p>
      )}

      <form className="acc-form" onSubmit={onSubmit} noValidate>
        <label className="acc-field" htmlFor={`${id}-u`}>
          <span className="acc-label">Kullanıcı adı</span>
          <input
            id={`${id}-u`} className="gu-input" name="username" type="text" value={username}
            onChange={(e) => setUsername(e.target.value)} maxLength={USERNAME_MAX + 4}
            autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false}
            aria-invalid={invalid('username')} aria-describedby={mode === 'signup' ? `${id}-uh` : undefined}
            disabled={off || busy} required
          />
          {mode === 'signup' && <span id={`${id}-uh`} className="acc-hint">{USERNAME_HINT}</span>}
        </label>

        <label className="acc-field" htmlFor={`${id}-p`}>
          <span className="acc-label-row">
            <span className="acc-label">Şifre</span>
            <button type="button" className="acc-reveal" onClick={() => setReveal((v) => !v)} aria-pressed={reveal} disabled={off}>
              {reveal ? 'Gizle' : 'Göster'}
            </button>
          </span>
          <input
            id={`${id}-p`} className="gu-input" name="password" type={reveal ? 'text' : 'password'} value={password}
            onChange={(e) => setPassword(e.target.value)} maxLength={PASSWORD_MAX}
            autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
            aria-invalid={invalid('password')} aria-describedby={mode === 'signup' ? `${id}-ph` : undefined}
            disabled={off || busy} required
          />
          {mode === 'signup' && <span id={`${id}-ph`} className="acc-hint">{PASSWORD_HINT}</span>}
        </label>

        {mode === 'signup' && (
          <label className="acc-field" htmlFor={`${id}-c`}>
            <span className="acc-label">Şifre tekrar</span>
            <input
              id={`${id}-c`} className="gu-input" name="confirm" type={reveal ? 'text' : 'password'} value={confirm}
              onChange={(e) => setConfirm(e.target.value)} maxLength={PASSWORD_MAX} autoComplete="new-password"
              aria-invalid={invalid('confirm')} disabled={off || busy} required
            />
          </label>
        )}

        {error && <p className="acc-error" role="alert">{error.message}</p>}

        <button type="submit" className="gu-btn" data-variant="ember" data-size="lg" data-block disabled={off || busy}>
          {busy ? copy.busy : copy.submit}
        </button>
      </form>

      <p className="acc-swap">
        {mode === 'login' ? 'Hesabın yok mu?' : 'Zaten hesabın var mı?'}{' '}
        <button type="button" className="gu-link acc-swap-btn" onClick={() => switchMode(mode === 'login' ? 'signup' : 'login')}>
          {mode === 'login' ? 'Üye Ol' : 'Giriş Yap'}
        </button>
      </p>
      {mode === 'signup' && (
        <p className="acc-note">
          E-posta tutmadığımız için unutulan şifre geri alınamaz; şifreni tarayıcına kaydet ya da bir yere not et.
        </p>
      )}
    </section>
  );
}
