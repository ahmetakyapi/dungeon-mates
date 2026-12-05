'use client';

import { memo, useEffect, useState, type CSSProperties } from 'react';
import { KeyHint, PixelIcon, type IconName } from '../ui';

/**
 * One slot of the action bar. The bar is plain data — to add an action (a
 * second class skill, an item) push one more entry in HUD.tsx; nothing in
 * here knows which slots exist.
 */
export type AbilitySlot = {
  id: string;
  /** Label of the key that fires it. */
  keyLabel: string;
  /** Short name under the slot. */
  label: string;
  icon: IconName;
  color: string;
  /** Remaining cooldown, 1 = just used, 0 = ready. */
  cooldown: number;
  /** Whole seconds left, shown over the icon when above zero. */
  seconds?: number;
  /** The effect is running right now. */
  active?: boolean;
  /** Not available yet; the text replaces the label ("Sv 5"). */
  locked?: string;
  /** Off cooldown but cannot be paid for; the text replaces the label ("Mana Yok"). */
  starved?: string;
  /** Room for a two-part key label ("C / Sağ Tık"); the label is centred over the box. */
  wide?: boolean;
  /** Bigger box for the main attack. */
  primary?: boolean;
  /** Spoken description: full skill name and what it does. */
  title?: string;
};

const Slot = memo(function Slot({ slot }: { slot: AbilitySlot }) {
  const state = slot.locked ? 'locked' : slot.active ? 'active' : slot.cooldown > 0.001 ? 'cooldown' : slot.starved ? 'starved' : 'ready';
  return (
    <div className="gu-slot" data-state={state} data-size={slot.primary ? 'lg' : undefined} data-wide={slot.wide ? '' : undefined} title={slot.title}>
      <div className="gu-slot-box" style={{ ['--c' as string]: slot.color } as CSSProperties}>
        <PixelIcon name={slot.icon} size={slot.primary ? 36 : 24} />
        {state === 'cooldown' && (
          <>
            <span className="gu-slot-cd" style={{ ['--cd' as string]: Math.min(1, slot.cooldown) } as CSSProperties} />
            {slot.seconds !== undefined && slot.seconds > 0 && <span className="gu-slot-secs">{slot.seconds}</span>}
          </>
        )}
        {state === 'locked' && <span className="absolute bottom-0.5 right-0.5 text-[color:var(--gu-mute)]"><PixelIcon name="lock" size={12} /></span>}
        {(state === 'ready' && !slot.primary) && <span className="gu-slot-ring gu-ready" />}
        {state === 'active' && <span className="gu-slot-ring gu-blink" />}
      </div>
      <KeyHint className="gu-slot-key">{slot.keyLabel}</KeyHint>
      <span className="gu-slot-label">{slot.locked ?? (state === 'starved' ? slot.starved : slot.label)}</span>
    </div>
  );
});

/** Shift is held, not pressed: a small tag that lights while you run. */
function SprintTag() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const down = (e: KeyboardEvent) => { if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') setOn(true); };
    const up = (e: KeyboardEvent) => { if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') setOn(false); };
    const blur = () => setOn(false);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, []);
  return (
    <div className="gu-slot" data-state={on ? 'active' : 'ready'} title="Basılı tutunca koşarsın; koşarken saldıramazsın">
      <div className="gu-slot-box" style={{ ['--c' as string]: on ? '#ffb85c' : '#8f8878', width: 44, height: 44 } as CSSProperties}>
        <PixelIcon name="boot" size={24} />
      </div>
      <KeyHint className="gu-slot-key">Shift</KeyHint>
      <span className="gu-slot-label">{on ? 'Koşuyorsun' : 'Koş'}</span>
    </div>
  );
}

/** Bottom-centre action bar (keyboard players; touch draws its own buttons). */
export const AbilityBar = memo(function AbilityBar({ slots }: { slots: AbilitySlot[] }) {
  return (
    <div className="gu-slots" role="group" aria-label="Yetenekler">
      <SprintTag />
      {slots.map((slot) => <Slot key={slot.id} slot={slot} />)}
    </div>
  );
});
