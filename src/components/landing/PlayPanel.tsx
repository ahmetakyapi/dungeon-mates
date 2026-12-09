'use client';

import { useCallback, useEffect, useRef, useState, type ClipboardEvent, type FormEvent } from 'react';
import { useTransitionRouter } from '@/components/fx/PageTransition';
import {
  PLAYER_NAME_MAX, cleanPlayerName, joinGameUrl, loadPlayerName, savePlayerName, soloGameUrl,
} from '@/lib/player-name';
import { clearActiveRun, loadActiveRun, runLine, type ActiveRun } from '@/lib/active-run'; // [rejoin]

const EMBER = '#ff8a3d';
const ROOM_CODE_LENGTH = 4;

export type PlayState = {
  name: string;
  setName: (v: string) => void;
  code: string;
  setCode: (v: string) => void;
};

/** One name and one room code for the whole page: both play panels edit the same values. */
export function usePlayState(): PlayState {
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  // The remembered name is client-only; read it after mount.
  useEffect(() => { setName((n) => n || loadPlayerName()); }, []);
  return { name, setName, code, setCode };
}

type Problem = { field: 'name' | 'code'; text: string } | null;

/**
 * Everything needed to start playing, in one block: a name, "Oda Kur",
 * "Tek Oyna" and, under a rule, joining by room code. The rest of the game
 * (challenges, the discovery book, profile, leaderboard) is `HeroMenu`.
 *
 * Every way in needs a name — solo too (owner, 8 Dec 2026: no nameless runs);
 * a missing one is said next to the field instead of failing silently.
 */
export function PlayPanel({ state, idPrefix, onStoke }: {
  state: PlayState;
  /** Two panels live on the page; ids must not collide. */
  idPrefix: string;
  /** Hover/focus on a play action, so the page can feed its fire. */
  onStoke?: (on: boolean) => void;
}) {
  const { navigate } = useTransitionRouter();
  const { name, setName, code, setCode } = state;
  const [problem, setProblem] = useState<Problem>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  // [rejoin] Cihazda yarım kalan sefer: montajdan sonra okunur (kayıt yalnız tarayıcıda).
  const [run, setRun] = useState<ActiveRun | null>(null);
  useEffect(() => { setRun(loadActiveRun()); }, []);
  const resume = useCallback(() => {
    navigate('/game?resume=1', { label: 'Seferine dönülüyor', edge: EMBER });
  }, [navigate]);
  const codeRef = useRef<HTMLInputElement>(null);

  const fail = useCallback((p: NonNullable<Problem>) => {
    setProblem(p);
    (p.field === 'name' ? nameRef : codeRef).current?.focus();
  }, []);

  const playSolo = useCallback(() => {
    const clean = cleanPlayerName(name);
    if (!clean) { fail({ field: 'name', text: 'Tek oynamak için önce bir isim yaz.' }); return; }
    savePlayerName(clean);
    navigate(soloGameUrl(), { label: 'Zindana iniliyor', edge: EMBER });
  }, [name, navigate, fail]);

  const createRoom = useCallback(() => {
    const clean = cleanPlayerName(name);
    if (!clean) { fail({ field: 'name', text: 'Oda kurmak için önce bir isim yaz.' }); return; }
    setProblem(null);
    savePlayerName(clean);
    navigate(joinGameUrl('new', clean), { label: 'Oda kuruluyor', edge: EMBER });
  }, [name, navigate, fail]);

  const joinRoom = useCallback(() => {
    const clean = cleanPlayerName(name);
    const room = code.trim().toUpperCase();
    if (room.length !== ROOM_CODE_LENGTH) { fail({ field: 'code', text: 'Oda kodu dört haneli olmalı.' }); return; }
    if (!clean) { fail({ field: 'name', text: 'Odaya katılmak için önce bir isim yaz.' }); return; }
    setProblem(null);
    savePlayerName(clean);
    navigate(joinGameUrl(room, clean), { label: 'Odaya katılınıyor', edge: EMBER });
  }, [name, code, navigate, fail]);

  const onSubmit = (e: FormEvent) => { e.preventDefault(); createRoom(); };

  // A pasted invite link would be cut to its first four characters by
  // maxLength; take the code out of it instead.
  const onPasteCode = (e: ClipboardEvent<HTMLInputElement>) => {
    const m = e.clipboardData.getData('text').match(/room=([A-Za-z0-9]{4})/);
    if (m) { e.preventDefault(); setCode(m[1].toUpperCase()); setProblem(null); }
  };

  const stoke = onStoke ? {
    onPointerEnter: () => onStoke(true), onPointerLeave: () => onStoke(false),
    onFocus: () => onStoke(true), onBlur: () => onStoke(false),
  } : undefined;

  const nameId = `${idPrefix}-name`;
  const codeId = `${idPrefix}-code`;
  const errId = `${idPrefix}-error`;

  return (
    <form className="lp-play" onSubmit={onSubmit} noValidate>
      {run && (
        <div className="lp-resume" role="group" aria-label="Yarım kalan sefer">
          <div className="lp-resume-text">
            <b>Yarım Kalan Seferin</b>
            <span>{runLine(run, Date.now())}</span>
          </div>
          <div className="lp-resume-actions">
            <button type="button" className="lp-btn lp-btn--ember" onClick={resume}>Seferine Dön</button>
            <button type="button" className="lp-resume-drop" onClick={() => { clearActiveRun(); setRun(null); }}>Bırak</button>
          </div>
        </div>
      )}
      <div className="lp-field">
        <label htmlFor={nameId}>İsmin</label>
        <input
          ref={nameRef} id={nameId} className="lp-input" value={name} maxLength={PLAYER_NAME_MAX}
          placeholder="Zindanda bu isimle görünürsün" autoComplete="nickname" enterKeyHint="go"
          aria-invalid={problem?.field === 'name' || undefined}
          aria-describedby={problem?.field === 'name' ? errId : undefined}
          onChange={(e) => { setName(e.target.value.slice(0, PLAYER_NAME_MAX)); if (problem?.field === 'name') setProblem(null); }}
        />
      </div>

      <div className="lp-play-actions">
        <button type="submit" className="lp-btn lp-btn--ember" {...stoke}>Oda Kur</button>
        <button type="button" className="lp-btn lp-btn--ghost" onClick={playSolo} {...stoke}>Tek Oyna</button>
      </div>

      <div className="lp-field lp-play-join">
        <label htmlFor={codeId}>Arkadaşın Oda Kurduysa, Kodunu Yaz</label>
        <div className="lp-play-code">
          <input
            ref={codeRef} id={codeId} className="lp-input lp-input--code" value={code} maxLength={ROOM_CODE_LENGTH}
            placeholder="KOD" autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false}
            enterKeyHint="go"
            aria-invalid={problem?.field === 'code' || undefined}
            aria-describedby={problem?.field === 'code' ? errId : undefined}
            onPaste={onPasteCode}
            onChange={(e) => { setCode(e.target.value.toUpperCase().slice(0, ROOM_CODE_LENGTH)); if (problem?.field === 'code') setProblem(null); }}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); joinRoom(); } }}
          />
          <button type="button" className="lp-btn lp-btn--ghost" onClick={joinRoom}>Katıl</button>
        </div>
      </div>

      <p id={errId} role="alert" className="lp-play-error" data-on={problem ? 'true' : undefined}>
        {problem?.text}
      </p>
    </form>
  );
}
