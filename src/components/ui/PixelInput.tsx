'use client';

import { forwardRef, type InputHTMLAttributes } from 'react';

type PixelInputProps = InputHTMLAttributes<HTMLInputElement> & {
  label?: string;
};

/** Text field in the game's frame (.gu-input), with an optional label above. */
export const PixelInput = forwardRef<HTMLInputElement, PixelInputProps>(function PixelInput({
  label,
  className = '',
  id,
  ...props
}, ref) {
  return (
    <div className="flex flex-col gap-1.5">
      {label && (
        <label htmlFor={id} className="text-[15px] font-semibold text-[color:var(--gu-parch)]">{label}</label>
      )}
      <input ref={ref} id={id} className={`gu-input ${className}`} {...props} />
    </div>
  );
});
