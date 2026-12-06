'use client';

import {
  motion, useInView, useScroll, useTransform,
  type MotionValue,
} from 'framer-motion';
import { useReducedMotionSafe } from './useReducedMotionSafe';
import { scrollToY } from './SmoothScroll';
import {
  Fragment, createElement, useEffect, useRef, useState,
  type CSSProperties, type ReactNode, type RefObject,
} from 'react';

/*
 * The landing's motion vocabulary, in one place.
 *
 * One curve (EASE, the calm deceleration the whole page uses), three
 * durations, and a handful of primitives:
 *
 *   Reveal      a block that rises 18px out of a faint fade, once, when it
 *               comes into view
 *   Lines       a heading whose words rise out of a mask, one after another
 *   Near        mounts its children only when the reader gets close, so the
 *               canvases further down cost nothing on load
 *   useScene    0→1 progress through a pinned (sticky) section
 *   useWindow   one segment of that progress, eased, as a MotionValue
 *
 * Two rules carried over from the design system: the hero (the LCP) is never
 * wrapped in a Reveal, and under reduced motion nothing waits to appear — the
 * starting state simply is the final one.
 */

export const EASE = [0.22, 1, 0.36, 1] as const;
export const DUR = { quick: 0.28, base: 0.72, slow: 1.1 } as const;

/**
 * Once, as soon as the block's top is a little way into the viewport: it is
 * still rising while it travels up into reading position, so no screen is
 * ever an empty frame waiting for its content.
 */
const VIEW = { once: true, amount: 0, margin: '0px 0px -6% 0px' } as const;

export function Reveal({
  children, className, delay = 0, y = 18, as = 'div', style,
}: {
  children: ReactNode;
  className?: string;
  /** Seconds. */
  delay?: number;
  y?: number;
  as?: 'div' | 'li' | 'p' | 'section' | 'header' | 'figure' | 'ul' | 'ol';
  style?: CSSProperties;
}) {
  const reduce = useReducedMotionSafe();
  const Tag = motion[as];
  return (
    <Tag
      className={className}
      style={style}
      data-reveal
      initial={reduce ? { opacity: 1, y: 0 } : { opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={VIEW}
      transition={{ duration: reduce ? 0.2 : 0.6, ease: EASE, delay: reduce ? 0 : Math.min(delay, 0.3) }}
    >
      {children}
    </Tag>
  );
}

/**
 * A heading whose words rise out of a mask. The words stay inline text in one
 * element, so the heading reads (and wraps, and is found by search) normally.
 */
export function Lines({
  text, as = 'h2', className, id, delay = 0, stagger = 0.055,
}: {
  text: string;
  as?: 'h1' | 'h2' | 'h3' | 'p';
  className?: string;
  id?: string;
  delay?: number;
  stagger?: number;
}) {
  const reduce = useReducedMotionSafe();
  const ref = useRef<HTMLElement>(null);
  const seen = useInView(ref, VIEW);
  const on = reduce || seen;
  const words = text.split(' ');
  return createElement(
    as,
    { ref, id, className: `lp-lines ${className ?? ''}`, 'data-on': on ? 'true' : undefined },
    words.map((w, i) => (
      // The space sits outside the clipped box: trailing white space inside an
      // inline-block collapses away, and the words would run together.
      <Fragment key={i}>
        <span className="lp-word">
          <span style={{ transitionDelay: reduce ? '0ms' : `${Math.round((delay + i * stagger) * 1000)}ms` }}>{w}</span>
        </span>
        {i < words.length - 1 ? ' ' : null}
      </Fragment>
    )),
  );
}

/**
 * Renders `children` once the placeholder is within `margin` of the viewport,
 * or, with `idle`, as soon as the browser is idle after load, whichever comes
 * first (for figures whose first draw is worth doing before the reader gets
 * there rather than during the scroll). The placeholder keeps the final size
 * (pass a className that sizes it), so nothing shifts when the content arrives.
 */
export function Near({
  children, className, margin = '120% 0px', style, idle = false,
}: {
  children: ReactNode;
  className?: string;
  margin?: string;
  style?: CSSProperties;
  idle?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || on) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setOn(true); io.disconnect(); } }, { rootMargin: margin });
    io.observe(el);
    let idleId = 0;
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
    if (idle && w.requestIdleCallback) idleId = w.requestIdleCallback(() => setOn(true), { timeout: 4000 });
    return () => { io.disconnect(); if (idleId) w.cancelIdleCallback?.(idleId); };
  }, [on, margin, idle]);
  return <div ref={ref} className={className} style={style}>{on ? children : null}</div>;
}

type SceneOffset = NonNullable<Parameters<typeof useScroll>[0]>['offset'];
const PIN_OFFSET: SceneOffset = ['start start', 'end end'];

/**
 * Progress through a pinned section: 0 when its top meets the viewport top, 1
 * when its bottom meets the viewport bottom (or across another `offset`).
 * One scroll listener per scene; every beat inside it is a transform of this
 * one value, never a scroll listener of its own.
 */
export function useScene(ref: RefObject<HTMLElement>, offset: SceneOffset = PIN_OFFSET): MotionValue<number> {
  // Raw progress: Lenis already turns wheel notches into a glide, and touch
  // scrolling is smooth on its own, so a spring here would only add lag.
  const { scrollYProgress } = useScroll({ target: ref, offset });
  return scrollYProgress;
}

/**
 * A pinned scene's hand-overs, as [from, to] windows of its progress. When
 * the reader stops scrolling inside one (a fast flick, a trackpad coasting
 * to rest), the page glides the short way to the nearest whole step, so a
 * scene never comes to rest on a half-faded frame. Only after the scroll has
 * been still for a moment, never while a finger or button is down, and only
 * a short distance: it finishes the reader's own move rather than taking
 * over.
 */
export function useSettle(ref: RefObject<HTMLElement>, p: MotionValue<number>, windows: ReadonlyArray<readonly [number, number]>) {
  const reduce = useReducedMotionSafe();
  useEffect(() => {
    if (reduce || windows.length === 0) return;
    let timer = 0;
    let held = false;
    const settle = () => {
      timer = 0;
      const el = ref.current;
      if (!el || held) return;
      const v = p.get();
      if (v <= 0 || v >= 1) return;
      const w = windows.find(([a, b]) => v > a && v < b);
      if (!w) return;
      const target = v - w[0] < w[1] - v ? w[0] - 0.002 : w[1] + 0.002;
      // One layout read, once the scroll is at rest.
      const r = el.getBoundingClientRect();
      const travel = r.height - window.innerHeight;
      if (travel <= 0) return;
      scrollToY(window.scrollY + r.top + target * travel, 0.5);
    };
    const onScroll = () => {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(settle, 360);
    };
    const down = () => { held = true; };
    const up = () => { held = false; onScroll(); };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('pointerdown', down, { passive: true });
    window.addEventListener('pointerup', up, { passive: true });
    window.addEventListener('touchstart', down, { passive: true });
    window.addEventListener('touchend', up, { passive: true });
    return () => {
      if (timer) window.clearTimeout(timer);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('pointerdown', down);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('touchstart', down);
      window.removeEventListener('touchend', up);
    };
  }, [ref, p, windows, reduce]);
}

/** 0→1 across [from, to] of a scene, clamped. */
export function useWindow(p: MotionValue<number>, from: number, to: number): MotionValue<number> {
  return useTransform(p, [from, to], [0, 1], { clamp: true });
}

/**
 * Fades something in over [a, b] and out over [c, d] of a scene, rising as it
 * comes and lifting as it goes. Returns style-ready motion values.
 */
export function useBeat(p: MotionValue<number>, a: number, b: number, c = 2, d = 2, rise = 28) {
  const inputs = c >= 1 ? [a, b] : [a, b, c, d];
  const opacity = useTransform(p, inputs, c >= 1 ? [0, 1] : [0, 1, 1, 0]);
  const y = useTransform(p, inputs, c >= 1 ? [rise, 0] : [rise, 0, 0, -rise]);
  return { opacity, y };
}
