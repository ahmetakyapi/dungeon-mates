'use client';

import type { ReactNode } from 'react';
import type { BindAction } from '@/game/input/keybindings';
import { useKeyLabel } from '@/hooks/useKeyBinding';

/** A keycap. Use the label printed on the key: "E", "Esc", "Boşluk". */
export function KeyHint({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <kbd className={`gu-key ${className}`}>{children}</kbd>;
}

/** The keycap of a rebindable action: shows the player's current key (keybind-store). */
export function BoundKey({ action, className = '' }: { action: BindAction; className?: string }) {
  return <KeyHint className={className}>{useKeyLabel(action)}</KeyHint>;
}
