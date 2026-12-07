'use client';

import { CinematicPlayer } from './CinematicPlayer';
import { ACT_FILMS, FINAL_BOSS_FILM, type ActId, type PlayerClass } from '../../../shared/types';

/**
 * Perde geçişi: tek kişilik hikâyede yeni perde açılırken kısa konuşmalı film
 * (CinematicPlayer; dünya durur). Metin: shared/lore.ts → ACT_FILMS.
 */
export function ActCinematic({ act, lead, onComplete }: { act: ActId; lead: { cls: PlayerClass; name?: string }; onComplete: () => void }) {
  const film = ACT_FILMS[act];
  if (!film) return null;
  return <CinematicPlayer film={film} lead={lead} finishLabel="Devam Et" skipLabel="Sahneyi Geç" onComplete={onComplete} />;
}

/** Karanmir'le karşılaşma: final boss girişinin yerine (lore.ts → FINAL_BOSS_FILM). */
export function FinalBossCinematic({ lead, onComplete }: { lead: { cls: PlayerClass; name?: string }; onComplete: () => void }) {
  return <CinematicPlayer film={FINAL_BOSS_FILM} lead={lead} finishLabel="Savaş" skipLabel="Sahneyi Geç" onComplete={onComplete} />;
}
