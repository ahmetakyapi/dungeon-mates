'use client';

import { useEffect, type ReactNode } from 'react';
import { getProfileId } from '@/lib/profile';

/** Sunucuda çizilen tabloda bu cihazın satırını işaretler (`data-profile` → `data-me`). */
export function HighlightMe() {
  useEffect(() => {
    const id = getProfileId();
    document.querySelectorAll<HTMLElement>('[data-profile]').forEach((el) => {
      if (el.dataset.profile === id) el.setAttribute('data-me', '');
    });
  }, []);
  return null;
}

/** Profil sayfasında yalnız sahibine görünen not. */
export function OwnerNote({ profileId, children }: { profileId: string; children: ReactNode }) {
  useEffect(() => {
    if (getProfileId() !== profileId) return;
    document.querySelectorAll<HTMLElement>('[data-owner-only]').forEach((el) => { el.hidden = false; });
  }, [profileId]);
  return <p className="rec-owner" data-owner-only hidden>{children}</p>;
}
