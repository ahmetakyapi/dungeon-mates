'use client';

import { forwardRef, type ButtonHTMLAttributes, type MouseEvent, type PointerEvent } from 'react';
import { useSound } from '@/hooks/useSound';

export type ButtonVariant = 'ember' | 'stone' | 'danger' | 'quiet';

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  /** ember = the one primary action on a screen; danger = leave / destroy. */
  variant?: ButtonVariant;
  size?: 'sm' | 'md' | 'lg';
  block?: boolean;
  /** Square button that holds only an icon (needs aria-label). */
  iconOnly?: boolean;
};

/**
 * The game's button: a stone slab that sinks one pixel step on press.
 * Every click plays the UI click (and a mouse hover a softer tick), so call
 * sites never wire the sound.
 */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'stone', size = 'md', block, iconOnly, className = '', type = 'button', onClick, onPointerEnter, children, ...rest },
  ref,
) {
  const sound = useSound();
  const handleClick = (e: MouseEvent<HTMLButtonElement>) => {
    sound.playButtonClick();
    onClick?.(e);
  };
  // A soft tick on hover, mouse only (a touch "hover" is just the press).
  const handlePointerEnter = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === 'mouse' && !e.currentTarget.disabled) sound.playUiHover();
    onPointerEnter?.(e);
  };
  return (
    <button
      ref={ref}
      type={type}
      className={`gu-btn ${className}`}
      data-variant={variant}
      data-size={size === 'md' ? undefined : size}
      data-block={block ? '' : undefined}
      data-icon={iconOnly ? '' : undefined}
      onClick={handleClick}
      onPointerEnter={handlePointerEnter}
      {...rest}
    >
      {children}
    </button>
  );
});
