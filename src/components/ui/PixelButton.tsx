'use client';

import type { ButtonHTMLAttributes } from 'react';
import { Button, type ButtonVariant } from '@/components/game/ui/Button';

type PixelButtonVariant = 'primary' | 'secondary' | 'danger' | 'gold';

type PixelButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: PixelButtonVariant;
  fullWidth?: boolean;
};

const VARIANT: Record<PixelButtonVariant, ButtonVariant> = {
  primary: 'ember',
  gold: 'ember',
  secondary: 'stone',
  danger: 'danger',
};

/**
 * Older call sites (story screens) still import this name. It is the game's
 * one button underneath — see components/game/ui/Button.
 */
export function PixelButton({ variant = 'primary', fullWidth = false, ...props }: PixelButtonProps) {
  return <Button variant={VARIANT[variant]} block={fullWidth} {...props} />;
}
