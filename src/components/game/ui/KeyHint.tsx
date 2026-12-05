import type { ReactNode } from 'react';

/** A keycap. Use the label printed on the key: "E", "Esc", "Boşluk". */
export function KeyHint({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <kbd className={`gu-key ${className}`}>{children}</kbd>;
}
