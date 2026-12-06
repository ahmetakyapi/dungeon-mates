'use client';

import { useEffect, useState } from 'react';
import { hintSeen, markHint } from '@/lib/hints';

/**
 * Bir ekranda ilk kez görünen tek satırlık ipucu. Bu cihazda bir kez çıkar;
 * "Anladım" ya da bir sonraki açılış onu kapatır.
 */
export function HintNote({ id, text }: { id: string; text: string }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (hintSeen(id)) return;
    setShow(true);
    markHint(id);
  }, [id]);
  if (!show) return null;
  return (
    <p className="fl-hint mb-3" role="note">
      <span className="fl-hint-mark" aria-hidden>?</span>
      <span className="flex-1">{text}</span>
      <button type="button" className="fl-hint-close" onClick={() => setShow(false)}>Anladım</button>
    </p>
  );
}
