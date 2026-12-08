'use client';

import { useEffect, useRef, type ReactNode } from 'react';

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Laid out, not visibility-hidden (stacked tab panels) and not tabindex=-1 (roving tabs). */
function isTabbable(el: HTMLElement): boolean {
  return el.offsetParent !== null && el.tabIndex >= 0 && getComputedStyle(el).visibility !== 'hidden';
}

type ModalProps = {
  open: boolean;
  /** Esc and a click on the scrim call this. Leave out for choices that must be made. */
  onClose?: () => void;
  /** id of the heading inside, or a plain label. */
  labelledBy?: string;
  label?: string;
  tone?: 'stone' | 'danger' | 'gold';
  /** Max width of the dialog in px. */
  width?: number;
  /** z-index of the scrim; the default sits above the HUD and chat. */
  z?: number;
  /** Keep Tab for the page (the build sheet is toggled with it). */
  freeTab?: boolean;
  className?: string;
  children: ReactNode;
};

/**
 * Dialog on a flat scrim: traps focus, restores it on close, closes on Esc
 * when that is safe. No blur — the game stays visible, dimmed, behind it.
 */
export function Modal({ open, onClose, labelledBy, label, tone = 'stone', width = 560, z, freeTab, className = '', children }: ModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = dialogRef.current;
    // Focus the dialog itself, not its first button: a key already held down
    // (Space to attack) must not press whatever happens to be first.
    dialog?.focus({ preventScroll: true });

    const onKey = (e: KeyboardEvent) => {
      // A key is being captured for a binding (PauseMenu): that listener owns the key.
      if (document.documentElement.hasAttribute('data-dm-keycapture')) return;
      if (e.key === 'Escape' && closeRef.current) {
        e.preventDefault();
        e.stopImmediatePropagation();
        closeRef.current();
        return;
      }
      if (e.key !== 'Tab' || freeTab || !dialog) return;
      const items = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(isTabbable);
      if (items.length === 0) { e.preventDefault(); return; }
      // Move focus here, not by the browser's default: a page-level Tab
      // handler (GameClient's build-sheet toggle) may cancel the default.
      e.preventDefault();
      const i = items.indexOf(document.activeElement as HTMLElement);
      const n = items.length;
      const next = i < 0 ? (e.shiftKey ? n - 1 : 0) : (i + (e.shiftKey ? n - 1 : 1)) % n;
      items[next].focus();
    };
    // Capture, so Esc closes this dialog before the page's own Esc handler
    // (pause menu) sees the key.
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      if (previous && document.contains(previous)) previous.focus({ preventScroll: true });
    };
  }, [open, freeTab]);

  if (!open) return null;

  return (
    <div
      className="gu gu-scrim"
      data-tone={tone === 'stone' ? undefined : tone}
      style={z ? { zIndex: z } : undefined}
      onPointerDown={(e) => { if (e.target === e.currentTarget && onClose) onClose(); }}
    >
      <div
        ref={dialogRef}
        className={`gu-dialog gu-pop ${className}`}
        style={{ maxWidth: width }}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        aria-label={labelledBy ? undefined : label}
        tabIndex={-1}
      >
        {children}
      </div>
    </div>
  );
}
