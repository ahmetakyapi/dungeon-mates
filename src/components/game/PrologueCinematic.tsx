'use client';

import { CinematicPlayer } from './CinematicPlayer';
import { PROLOGUE_FILM } from '../../../shared/types';

/**
 * Önsöz: kısa film (CinematicPlayer). Falcı Morvena krala ateşin söndüğünü
 * söyler, konsey üçe bölünür, Karanmir ateşi kendine bağlar, kapılar kapanır;
 * bugün altı kahraman Zephara'nın kapılarında. Metin: shared/lore.ts → PROLOGUE_FILM.
 */
export function PrologueCinematic({ onComplete }: { onComplete: () => void }) {
  return <CinematicPlayer film={PROLOGUE_FILM} finishLabel="Zephara'ya İn" onComplete={onComplete} />;
}
