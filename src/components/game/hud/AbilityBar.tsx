'use client';

import { memo, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { SkillIconName } from '@/game/ui/skillIcons';
import { Icon, SkillIcon, type IconName } from '../ui';
import { useSound } from '@/hooks/useSound';

/**
 * One slot of the action bar. The bar is plain data — to add an action (a
 * second class skill, an item) push one more entry in HUD.tsx; nothing in
 * here knows which slots exist.
 */
export type AbilitySlot = {
  id: string;
  /** Label of the key that fires it. */
  keyLabel: string;
  /** Short name (spoken; shown in the tooltip). */
  label: string;
  /** Vector skill icon (src/game/ui/skillIcons.ts). */
  skill?: SkillIconName;
  /** Anything else drawn in the well (the equipped weapon). Wins over `skill`. */
  iconNode?: ReactNode;
  /** Pixel icon fallback for slots that come from elsewhere (items). */
  icon?: IconName;
  color: string;
  /** Remaining cooldown, 1 = just used, 0 = ready. */
  cooldown: number;
  /** Whole seconds left, shown over the icon when above zero. */
  seconds?: number;
  /** The effect is running right now. */
  active?: boolean;
  /** Not available yet; the text shows over the slot ("Sv 5"). */
  locked?: string;
  /** Off cooldown but cannot be paid for; the text shows over the slot ("Mana Yok"). */
  starved?: string;
  /** Reddedilen basışta sallanma ve ses yok (saldırı: basılı tutulur, beklemesi olağandır). */
  quiet?: boolean;
  /** Key label is two words ("C / Sağ Tık"): the badge is centred under the slot. */
  wide?: boolean;
  /** Bigger box for the main attack. */
  primary?: boolean;
  /** Smaller box for movement. */
  small?: boolean;
  /** Full name and description for the tooltip and screen readers. */
  title?: string;
  /** Tooltip heading; defaults to the part of `title` before the colon. */
  name?: string;
  /** Keyboard codes (KeyboardEvent.code) that fire it, for the press feedback. */
  codes?: string[];
  /** Mouse buttons that fire it (0 left, 2 right). */
  buttons?: number[];
};

const Slot = memo(function Slot({ slot, setRef }: { slot: AbilitySlot; setRef: (id: string, el: HTMLDivElement | null) => void }) {
  const state = slot.locked ? 'locked' : slot.active ? 'active' : slot.cooldown > 0.001 ? 'cooldown' : slot.starved ? 'starved' : 'ready';
  // A one-shot flash the moment a cooldown ends (the key restarts the animation).
  const readyFlash = useReadyFlash(state === 'ready');
  // A level gate opened (the locked slot's "Sv 5" went away): a bigger moment.
  const unlocked = useUnlocked(!!slot.locked);
  const bezelRef = useRef<HTMLDivElement>(null);
  // Ready-pop: the bezel springs out and back (Web Animations: no React render).
  useEffect(() => {
    if (readyFlash === 0 && unlocked === 0) return;
    const el = bezelRef.current;
    if (!el || typeof el.animate !== 'function') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const big = unlocked > 0 && readyFlash <= unlocked;
    el.animate(
      big
        ? [{ transform: 'scale(1)' }, { transform: 'scale(1.28) rotate(-4deg)', offset: 0.3 }, { transform: 'scale(0.94)', offset: 0.62 }, { transform: 'scale(1)' }]
        : [{ transform: 'scale(1)' }, { transform: 'scale(1.16)', offset: 0.35 }, { transform: 'scale(0.97)', offset: 0.7 }, { transform: 'scale(1)' }],
      { duration: big ? 720 : 380, easing: 'ease-out' },
    );
  }, [readyFlash, unlocked]);
  const iconSize = slot.primary ? 46 : slot.small ? 28 : 40; // [hud-art] grows with the wider sockets
  const [head, ...rest] = (slot.title ?? slot.label).split(': ');
  return (
    <div
      ref={(el) => setRef(slot.id, el)}
      className="gh-skill"
      data-state={state}
      data-size={slot.primary ? 'lg' : slot.small ? 'sm' : undefined}
      style={{ ['--c' as string]: slot.color } as CSSProperties}
      role="img"
      aria-label={`${slot.title ?? slot.label}${slot.locked ? `, ${slot.locked}` : ''}${state === 'starved' && slot.starved ? `, ${slot.starved}` : ''}`}
    >
      <div ref={bezelRef} className="gh-skill-bezel">
        <div className="gh-skill-well">
          <span className="gh-skill-icon">
            {slot.iconNode ?? (slot.skill ? <SkillIcon name={slot.skill} size={iconSize} /> : <Icon name={slot.icon ?? 'spark'} size={24} color={slot.color} />)}
          </span>
          {state === 'cooldown' && (
            <>
              <span className="gh-skill-cd" style={{ ['--cd' as string]: Math.min(1, slot.cooldown) } as CSSProperties} />
              {slot.seconds !== undefined && slot.seconds > 0 && <span className="gh-skill-secs">{slot.seconds}</span>}
            </>
          )}
          {state === 'locked' && <span className="gh-skill-lock" aria-hidden><SkillIcon name="lock" size={slot.small ? 16 : 20} /></span>}
        </div>
      </div>
      {readyFlash > 0 && <span key={readyFlash} className="gh-skill-flash" aria-hidden><span className="gh-skill-sheen" /></span>}
      {unlocked > 0 && <span key={`u${unlocked}`} className="gh-skill-unlock" aria-hidden><span className="gh-skill-rays" /><span className="gh-skill-new">Yeni</span></span>}
      {state === 'locked' && slot.locked && <span className="gh-skill-badge" aria-hidden>{slot.locked}</span>}
      {state === 'starved' && slot.starved && <span className="gh-skill-badge" data-tone="mana" aria-hidden>{slot.starved}</span>}
      <span className="gh-skill-key" data-wide={slot.wide ? '' : undefined} aria-hidden>{slot.keyLabel}</span>
      <span className="gh-skill-tip" aria-hidden>
        <b>{slot.name ?? head}</b>
        {rest.length > 0 ? rest.join(': ') : null}
      </span>
    </div>
  );
});

const DENY_FRAMES: Keyframe[] = [{ transform: 'translateX(0)' }, { transform: 'translateX(-3px)' }, { transform: 'translateX(3px)' }, { transform: 'translateX(-2px)' }, { transform: 'translateX(0)' }];
const DENY_TIMING: KeyframeAnimationOptions = { duration: 190, easing: 'ease-out' };

/** Counts the times `ready` turned true after being false (0 until the first). */
function useReadyFlash(ready: boolean): number {
  const [n, setN] = useState(0);
  const was = useRef(ready);
  useEffect(() => {
    if (ready && !was.current) setN((v) => v + 1);
    was.current = ready;
  }, [ready]);
  return n;
}

/** Counts the times the slot's lock came off (0 until the first; never on mount). */
function useUnlocked(locked: boolean): number {
  const [n, setN] = useState(0);
  const was = useRef(locked);
  useEffect(() => {
    if (!locked && was.current) setN((v) => v + 1);
    was.current = locked;
  }, [locked]);
  return n;
}

/**
 * Bottom-centre action bar (keyboard players; touch draws its own buttons).
 * Pressing a slot's key dips it for as long as the key is held; that is a DOM
 * attribute set from the listener, so it costs no React render.
 */
export const AbilityBar = memo(function AbilityBar({ slots, movement }: { slots: AbilitySlot[]; movement: AbilitySlot[] }) {
  const els = useRef(new Map<string, HTMLDivElement>());
  const sound = useSound();
  const denyRef = useRef(sound.playDeny);
  denyRef.current = sound.playDeny;
  const slotsRef = useRef<AbilitySlot[]>([]);
  slotsRef.current = slots.concat(movement);

  const setRef = useRef((id: string, el: HTMLDivElement | null) => {
    if (el) els.current.set(id, el);
    else els.current.delete(id);
  }).current;

  useEffect(() => {
    const mark = (match: (s: AbilitySlot) => boolean, on: boolean) => {
      for (const s of slotsRef.current) {
        if (!match(s)) continue;
        const el = els.current.get(s.id);
        if (!el) continue;
        if (on) {
          el.setAttribute('data-pressed', '');
          // Reddedilecek basış (bekleme, mana, kilit) sessiz kalmaz: yuva sallanır, kısık bir tık çıkar.
          const st = el.getAttribute('data-state');
          const blocked = st === 'cooldown' || st === 'starved' || st === 'locked';
          if (blocked && (!s.quiet || st === 'starved')) {
            if (typeof el.animate === 'function' && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
              el.animate(DENY_FRAMES, DENY_TIMING);
            }
            denyRef.current();
          }
        } else el.removeAttribute('data-pressed');
      }
    };
    const kd = (e: KeyboardEvent) => { if (!e.repeat) mark((s) => !!s.codes?.includes(e.code), true); };
    const ku = (e: KeyboardEvent) => mark((s) => !!s.codes?.includes(e.code), false);
    const md = (e: MouseEvent) => {
      const t = e.target as HTMLElement | null;
      if (t?.closest('.gu-hud-tap, .gu-scrim, button, a, input')) return;
      mark((s) => !!s.buttons?.includes(e.button), true);
    };
    const mu = (e: MouseEvent) => mark((s) => !!s.buttons?.includes(e.button), false);
    const clear = () => mark(() => true, false);
    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);
    window.addEventListener('mousedown', md);
    window.addEventListener('mouseup', mu);
    window.addEventListener('blur', clear);
    return () => {
      window.removeEventListener('keydown', kd);
      window.removeEventListener('keyup', ku);
      window.removeEventListener('mousedown', md);
      window.removeEventListener('mouseup', mu);
      window.removeEventListener('blur', clear);
    };
  }, []);

  return (
    <div className="gh-skills gh-frame gh-orn" role="group" aria-label="Yetenekler">
      {/* [hud-art] Carved end scrolls and the ember crest: decoration only. */}
      <span className="gh-skills-cap" data-side="l" aria-hidden />
      <span className="gh-skills-cap" data-side="r" aria-hidden />
      <span className="gh-skills-crest" aria-hidden />
      {slots.map((slot) => <Slot key={slot.id} slot={slot} setRef={setRef} />)}
      {movement.length > 0 && <span className="gh-skills-sep" aria-hidden />}
      {movement.map((slot) => (
        <Slot key={slot.id} slot={slot} setRef={setRef} />
      ))}
    </div>
  );
});
