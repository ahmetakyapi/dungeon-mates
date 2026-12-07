'use client';

import { CinematicPlayer } from './CinematicPlayer';
import { ACT_FILMS, type ActId, type PlayerClass } from '../../../shared/types';

/**
 * Perde geçişi: tek kişilik hikâyede yeni perde açılırken kısa konuşmalı film
 * (CinematicPlayer; dünya durur). Metin: shared/lore.ts → ACT_FILMS.
 */
export function ActCinematic({ act, lead, onComplete }: { act: ActId; lead: { cls: PlayerClass; name?: string }; onComplete: () => void }) {
  const film = ACT_FILMS[act];
  if (!film) return null;
  return <CinematicPlayer film={film} lead={lead} finishLabel="Devam Et" skipLabel="Sahneyi Geç" onComplete={onComplete} />;
}
