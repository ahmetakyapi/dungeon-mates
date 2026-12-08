'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { cleanPlayerName, loadPlayerName, PLAYER_NAME_MAX } from '@/lib/player-name';
import { ROOM_CODE_LENGTH } from '../../../shared/types';
import { Button, Panel, Icon, Screen } from './ui';

type JoinPromptProps = {
  /** Invite: the room the link points at. Not used with `solo`. */
  roomCode?: string;
  /** A solo run opened without a name: same form, no room code. */
  solo?: boolean;
  onJoin: (name: string) => void;
  onBack: () => void;
};

/**
 * Where an invite link lands. The link carries only the room code, so the
 * friend picks a name here — before this screen the game page bounced any
 * link without a name back to the landing, and the code was lost on the way.
 * A solo link without a name lands here too: no run starts nameless.
 */
export function JoinPrompt({ roomCode = '', solo = false, onJoin, onBack }: JoinPromptProps) {
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const code = roomCode.toUpperCase();
  const validCode = solo || code.length === ROOM_CODE_LENGTH && /^[A-Z0-9]+$/.test(code);

  useEffect(() => {
    // Only fill an empty field: a name typed before this effect ran must stay.
    setName((n) => n || loadPlayerName());
    // Desktop only: on a phone, focusing pops the keyboard over the room code
    // before the player has seen which room they are joining.
    if (window.matchMedia?.('(pointer: fine)').matches) inputRef.current?.focus();
  }, []);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const clean = cleanPlayerName(name);
    if (!clean) {
      setError('Önce bir isim yaz.');
      inputRef.current?.focus();
      return;
    }
    onJoin(clean);
  };

  return (
    <Screen>
      <Panel size="lg" tone={validCode ? 'ember' : 'danger'} className="flex w-full max-w-[520px] flex-col items-center gap-5 p-5 text-center sm:p-8">
        <div className="flex flex-col items-center gap-2.5">
          {!validCode && <Icon name="door" size={36} color="var(--gu-danger-hi)" />}
          <h1 className="gu-title gu-title--lg">{solo ? 'İsmini Yaz' : validCode ? 'Odaya Katıl' : 'Davet Geçersiz'}</h1>
          <p className="gu-lede max-w-[38ch]">
            {solo
              ? 'Zindana inmeden önce bir isim seç. Liderlik Tablosunda ve takım çerçevende bu ad görünür.'
              : validCode
              ? 'Arkadaşın seni bu odaya çağırdı. Adını yaz, aynı zindanda buluşun.'
              : 'Bu bağlantıda geçerli bir oda kodu yok. Kodu arkadaşından yeniden iste ya da ana sayfadan yeni bir oda kur.'}
          </p>
        </div>

        {validCode && (
          <>
            {!solo && <div className="flex flex-col items-center gap-2">
              <span className="text-[15px] font-semibold text-[color:var(--gu-dim)]">Oda Kodu</span>
              <div className="gu-code" style={{ cursor: 'default' }} aria-label={`Oda kodu ${code.split('').join(' ')}`} role="img">
                {Array.from(code).map((ch, i) => (
                  <span key={`${ch}-${i}`} aria-hidden className="gu-code-cell">{ch}</span>
                ))}
              </div>
            </div>}

            <form className="flex w-full flex-col gap-3 text-left" onSubmit={submit} noValidate>
              <label htmlFor="join-name" className="text-[15px] font-semibold">İsmin</label>
              <input
                ref={inputRef}
                id="join-name"
                className="gu-input -mt-1"
                value={name}
                maxLength={PLAYER_NAME_MAX}
                autoComplete="nickname"
                enterKeyHint="go"
                placeholder="Zindanda görünecek adın"
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? 'join-error' : undefined}
                onChange={(e) => { setName(e.target.value.slice(0, PLAYER_NAME_MAX)); if (error) setError(''); }}
              />
              {error && (
                <p id="join-error" role="alert" className="gu-pop text-[14px] font-semibold text-[color:var(--gu-danger-hi)]">{error}</p>
              )}
              <Button type="submit" variant="ember" size="lg" block>{solo ? 'Zindana İn' : 'Katıl'}</Button>
            </form>
          </>
        )}

        <Button variant={validCode ? 'quiet' : 'ember'} size={validCode ? 'sm' : 'lg'} onClick={onBack}>
          <Icon name="home" size={16} /> Ana Sayfaya Dön
        </Button>
      </Panel>
    </Screen>
  );
}
