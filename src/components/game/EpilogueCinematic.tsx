'use client';

import { CinematicPlayer } from './CinematicPlayer';
import { epilogueFilmFor, type PlayerClass } from '../../../shared/types';

type EpilogueCinematicProps = {
  solo: boolean;
  /** Oyuncunun kahramanı: kralın karşısında duran ve Arin'e cevap veren. */
  lead: { cls: PlayerClass; name?: string };
  party: readonly PlayerClass[];
  onComplete: () => void;
};

/**
 * Sonsöz: hikâye zaferinden sonra, sonuç ekranından önce (CinematicPlayer).
 * Karanmir ateşi bırakır, Arin sürgülerin sırrını açar, son planda yıldız
 * (takım) ya da boş merdiven (tek kişi). Metin: shared/lore.ts → EPILOGUE_FILM(_SOLO).
 */
export function EpilogueCinematic({ solo, lead, party, onComplete }: EpilogueCinematicProps) {
  return (
    <CinematicPlayer
      film={epilogueFilmFor(solo)}
      lead={lead}
      party={solo ? [lead.cls] : party}
      finishLabel="Seferin Sonucu"
      onComplete={onComplete}
    />
  );
}
