'use client';

import type { CSSProperties, ReactNode } from 'react';
import type { DifficultyId, PlayerClass, PlayerState } from '../../../shared/types';
import { MAX_PLAYERS, CLASS_ORDER } from '../../../shared/types';
import { HudPortrait } from './hud/HudPortrait';
import { ChatBox, type ChatMessage } from './ChatBox';
import { DifficultyPicker } from './DifficultyPicker';
import { Button, Chip, Panel, Icon, Screen } from './ui';
import { PlayerTitle } from './challenges/PlayerTitle';
import { BotChip } from './BotControls';

/** One colour per seat, so four people in a room read as four people. */
const SEAT_COLORS = ['#ffb85c', '#7fb4ff', '#6cc47a', '#e58fd0'] as const;

type LobbyProps = {
  isSolo: boolean;
  /** The server refused the join; there is no room to show. */
  joinFailed: boolean;
  error: string | null;
  /** What to do about `error`, in a sentence. */
  errorHint?: string;
  roomCode: string | null;
  players: PlayerState[];
  playerId: string | null;
  hostId: string | null;
  difficulty: DifficultyId;
  onDifficultyChange: (d: DifficultyId) => void;
  /** The mode fixes the tier (Günlük Sefer): nobody can change it. */
  difficultyLocked?: boolean;
  minPlayers: number;
  onStart: () => void;
  onCopyCode: () => void;
  copied: boolean;
  onShareLink: () => void;
  linkShared: 'copied' | 'shared' | null;
  onMainMenu: () => void;
  chatMessages: ChatMessage[];
  onSendChat: (text: string) => void;
  /** More run settings next to the difficulty (game mode, map). */
  rulesExtra?: ReactNode;
  /** Beside the main-menu button (challenges). */
  headerExtra?: ReactNode;
  /** Under the player list (bot companions). */
  playersExtra?: ReactNode;
};

/**
 * Waiting room. The code is the largest thing on the screen because sharing it
 * is the one job this screen has; everything else answers "who is here" and
 * "what are we about to play".
 */
export function Lobby({
  isSolo, joinFailed, error, errorHint, roomCode, players, playerId, hostId, difficulty, onDifficultyChange, difficultyLocked = false,
  minPlayers, onStart, onCopyCode, copied, onShareLink, linkShared, onMainMenu, chatMessages, onSendChat, rulesExtra, headerExtra, playersExtra,
}: LobbyProps) {
  if (isSolo) {
    return (
      <Screen>
        <div className="flex flex-col items-center gap-4 text-center">
          <h1 className="gu-title gu-title--lg">Zindan Hazırlanıyor</h1>
          <span className="gu-dots" aria-hidden><i /><i /><i /></span>
        </div>
      </Screen>
    );
  }

  if (joinFailed) {
    return (
      <Screen tone="ember">
        <Panel size="lg" tone="danger" className="flex w-full max-w-[520px] flex-col items-center gap-4 p-6 text-center sm:p-8">
          <Icon name="door" size={36} color="var(--gu-danger-hi)" />
          <h1 className="gu-title gu-title--lg">Odaya Girilemedi</h1>
          {error && <p role="alert" className="text-[16px] font-semibold text-[color:var(--gu-danger-hi)]">{error}</p>}
          <p className="gu-lede">{errorHint ?? 'Ana menüden yeniden dene ya da kendi odanı kur.'}</p>
          <Button variant="ember" size="lg" onClick={onMainMenu}>Ana Sayfaya Dön</Button>
        </Panel>
      </Screen>
    );
  }

  const isHost = !!playerId && hostId === playerId;
  const canStart = players.length >= minPlayers;
  const missing = Math.max(0, minPlayers - players.length);
  const emptySeats = Math.max(0, MAX_PLAYERS - players.length);
  // [lobby-chibi] Each row's chibi: a bot's or a held class as it is; anyone still undecided gets
  // a hero nobody else in the list shows, starting from their seat.
  const avatarClass: PlayerClass[] = players.map((p) => p.class);
  const shown = new Set<PlayerClass>(players.filter((p) => p.isBot || p.classHeld).map((p) => p.class));
  players.forEach((p, i) => {
    if (p.isBot || p.classHeld) return;
    for (let k = 0; k < CLASS_ORDER.length; k++) {
      const c = CLASS_ORDER[(i + k) % CLASS_ORDER.length];
      if (!shown.has(c)) { avatarClass[i] = c; shown.add(c); return; }
    }
  });

  return (
    <Screen>
      <div className="flex w-full max-w-[1080px] flex-col gap-5">
        <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <div className="min-w-0">
            <h1 className="gu-title gu-title--lg">Bekleme Odası</h1>
            <p className="gu-lede mt-2 max-w-[52ch]">
              Kodu ya da bağlantıyı arkadaşlarına gönder. Dört kişiye kadar aynı zindana inebilirsiniz.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {headerExtra}
            <Button variant="quiet" size="sm" onClick={onMainMenu}>
              <Icon name="home" size={16} /> Ana Sayfa
            </Button>
          </div>
        </header>

        {error && (
          <Panel tone="danger" role="alert" className="px-4 py-3 text-[15px] font-semibold text-[color:var(--gu-danger-hi)]">
            {error}
          </Panel>
        )}

        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
          {/* Left: the code and the rules of the run */}
          <div className="flex min-w-0 flex-col gap-5">
            {roomCode && (
              <Panel size="lg" tone="ember" className="flex flex-col items-center gap-3 px-4 py-5 sm:px-6">
                <p className="text-[15px] font-semibold text-[color:var(--gu-dim)]">Oda Kodu</p>
                <button
                  type="button"
                  className="gu-code"
                  onClick={onCopyCode}
                  aria-label={`Oda kodu ${roomCode}, kopyalamak için bas`}
                  data-room-code={roomCode}
                >
                  {Array.from(roomCode).map((ch, i) => (
                    <span key={`${ch}-${i}`} className="gu-code-cell">{ch}</span>
                  ))}
                </button>
                <p className="gu-label min-h-[18px]" aria-live="polite" style={{ color: copied ? 'var(--gu-good)' : undefined }}>
                  {copied ? 'Kod kopyalandı' : 'Kopyalamak için koda bas'}
                </p>
                <div className="flex flex-wrap justify-center gap-3">
                  <Button variant="stone" onClick={onCopyCode}>
                    <Icon name={copied ? 'check' : 'copy'} size={16} />
                    {copied ? 'Kopyalandı' : 'Kodu Kopyala'}
                  </Button>
                  <Button variant="stone" onClick={onShareLink}>
                    <Icon name={linkShared ? 'check' : 'link'} size={16} />
                    <span aria-live="polite">
                      {linkShared === 'copied' ? 'Bağlantı Kopyalandı' : linkShared === 'shared' ? 'Bağlantı Gönderildi' : 'Davet Bağlantısı'}
                    </span>
                  </Button>
                </div>
              </Panel>
            )}

            {playerId && (
              <Panel className="flex flex-col gap-4 p-4 sm:p-5">
                <h2 className="gu-title gu-title--sm">Sefer Ayarları</h2>
                <DifficultyPicker value={difficulty} canEdit={isHost && !difficultyLocked} onChange={onDifficultyChange} />
                {rulesExtra}
              </Panel>
            )}
          </div>

          {/* Right: who is here, and the way forward */}
          <div className="flex min-w-0 flex-col gap-5">
            <Panel className="p-4 sm:p-5">
              <div className="mb-3 flex items-baseline justify-between gap-3">
                <h2 className="gu-title gu-title--sm">Odadaki Oyuncular</h2>
                <span className="gu-num text-[15px] font-semibold text-[color:var(--gu-torch)]">{players.length} / {MAX_PLAYERS}</span>
              </div>
              <ul className="flex flex-col gap-2.5">
                {players.map((p, i) => {
                  const me = p.id === playerId;
                  const color = SEAT_COLORS[i % SEAT_COLORS.length];
                  return (
                    <li key={p.id} className="gu-well gu-slot-row gu-pop" style={{ ['--c' as string]: color } as CSSProperties}>
                      {/* [lobby-chibi] 10 Ara 2026, sahibi: "başlangıç ikonu falan da ekleyelim chibilerden": seçilmiş ya da
                          bota verilmiş sınıfın chibisi; sınıfı henüz belli değilse yerinin sırasına göre bir kahraman. */}
                      <span className="gu-avatar gu-avatar--chibi">
                        <HudPortrait playerClass={avatarClass[i]} cosmetic={p.isBot || p.classHeld ? p.cosmetic : undefined} />
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate text-[17px] font-semibold">{p.name}</span>
                        <PlayerTitle id={p.title} />
                      </span>
                      {p.isBot && <BotChip />}
                      {me && <Chip color="var(--gu-torch)">Sen</Chip>}
                      {p.id === hostId && <Chip color="var(--gu-gold)"><Icon name="crown" size={16} />Oda Sahibi</Chip>}
                    </li>
                  );
                })}
                {/* [lobby-seats] Boş yerler tek satır: üç ayrı 64 px satır 1080p'de "Oyunu Başlat"ı ekranın altına itiyordu. */}
                {emptySeats > 0 && (
                  <li className="gu-slot-row" data-empty="">
                    <span className="gu-avatar" style={{ boxShadow: 'none', background: 'transparent' }}><Icon name="plus" size={16} /></span>
                    <span className="text-[15px]">{emptySeats} boş yer · kodu paylaş, arkadaşın katılsın</span>
                  </li>
                )}
              </ul>
            </Panel>

            {playersExtra}

            <Panel tone={canStart ? 'ember' : 'stone'} className="flex flex-col gap-3 p-4 sm:p-5">
              <Button variant="ember" size="lg" block disabled={!canStart} onClick={onStart}>
                Oyunu Başlat
              </Button>
              {canStart ? (
                <p className="gu-text">
                  Herkes geldiyse başlat; sıradaki adım sınıf seçimi. Geç kalan arkadaşın sınıf seçimi sırasında da katılabilir.
                </p>
              ) : (
                <p className="gu-text flex items-center gap-2.5">
                  <span className="gu-dots flex-none" aria-hidden><i /><i /><i /></span>
                  <span>
                    Oyun en az {minPlayers} kişiyle başlar, {missing} kişi daha gerekiyor. Arkadaşın yoksa yukarıdan bot ekleyebilirsin.
                  </span>
                </p>
              )}
            </Panel>

            {players.length > 1 && <ChatBox messages={chatMessages} onSend={onSendChat} />}
          </div>
        </div>
      </div>
    </Screen>
  );
}
