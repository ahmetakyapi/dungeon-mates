'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { useCoarsePointer, skipHint } from './useCoarsePointer';
import { motion, AnimatePresence } from 'framer-motion';
import { floorLore } from '../../../shared/types';
import { Button } from './ui';

const EASE = [0.22, 1, 0.36, 1] as const;
const PARTICLE_COUNT = 30;
const LINE_INTERVAL_MS = 1500;
const AUTO_ADVANCE_MS = 12000;
const FLOOR_AUTO_ADVANCE_MS = 4000;

type StoryIntroProps = {
  onComplete: () => void;
  floor?: number;
};

type Particle = {
  id: number;
  x: number;
  y: number;
  size: number;
  duration: number;
  delay: number;
  color: string;
};

const STORY_LINES = [
  'Yerin yedi kat altında, güneşin ulaşamadığı bir şehir vardı.',
  'Zephara: Ateş-i Kadim\'in ışığıyla parlayan bir medeniyet.',
  'Kral Karanmir, sönen ateşi kurtarmak için bedenini yakıt olarak sundu.',
  'Ritüel başarısız oldu. Ateş yenilendi ama dönüştü. Halk canavar oldu. Kral... başka bir şeye.',
  'Altı yüz yıl sonra kapılar tekrar açılıyor. İlk adımı atan sensin.',
] as const;


function generateParticles(): Particle[] {
  // Warm embers only — the descent is lit by fire, nothing else.
  const colors = [
    'rgba(255, 158, 74, 0.32)',
    'rgba(255, 196, 120, 0.22)',
    'rgba(230, 110, 50, 0.26)',
    'rgba(255, 226, 168, 0.16)',
  ];
  return Array.from({ length: PARTICLE_COUNT }, (_, i) => ({
    id: i,
    x: Math.random() * 100,
    y: Math.random() * 100,
    size: 1 + Math.random() * 4,
    duration: 3 + Math.random() * 4,
    delay: Math.random() * 2,
    color: colors[i % colors.length],
  }));
}

export function StoryIntro({ onComplete, floor }: StoryIntroProps) {
  const touch = useCoarsePointer();
  const [visibleLines, setVisibleLines] = useState(0);
  const [showPrompt, setShowPrompt] = useState(false);
  const [skipped, setSkipped] = useState(false);
  const particles = useMemo(generateParticles, []);

  const handleSkip = useCallback(() => {
    if (skipped) return;
    setSkipped(true);
    onComplete();
  }, [skipped, onComplete]);

  // Keyboard skip handler
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopImmediatePropagation();
        handleSkip();
      }
    };
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [handleSkip]);

  // Floor intro: auto-advance after 4s
  useEffect(() => {
    if (floor == null) return;
    const timer = setTimeout(onComplete, FLOOR_AUTO_ADVANCE_MS);
    return () => clearTimeout(timer);
  }, [floor, onComplete]);

  // Main story: reveal lines one by one
  useEffect(() => {
    if (floor != null) return;

    if (visibleLines < STORY_LINES.length) {
      const timer = setTimeout(() => {
        setVisibleLines((prev) => prev + 1);
      }, visibleLines === 0 ? 1800 : LINE_INTERVAL_MS);
      return () => clearTimeout(timer);
    }

    // All lines shown — show prompt
    const promptTimer = setTimeout(() => setShowPrompt(true), 800);
    return () => clearTimeout(promptTimer);
  }, [visibleLines, floor]);

  // Main story: auto-advance after ~12s
  useEffect(() => {
    if (floor != null) return;
    const timer = setTimeout(onComplete, AUTO_ADVANCE_MS);
    return () => clearTimeout(timer);
  }, [floor, onComplete]);

  // ── Floor-specific intro ──
  if (floor != null) {
    const floorData = floorLore(floor);
    if (!floorData) {
      onComplete();
      return null;
    }

    return (
      <motion.div
        className="gu fixed inset-0 z-[95] flex flex-col items-center justify-center overflow-hidden"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.4, ease: EASE }}
        onClick={handleSkip}
      >
        {/* Background: warm near-black with a low ember glow (no blur filters). */}
        <div className="absolute inset-0" style={{ background: 'radial-gradient(ellipse 55% 45% at 50% 52%, rgba(255, 140, 60, 0.09), transparent 70%), #0b0a0c' }} />

        {/* Particles */}
        {particles.map((p) => (
          <motion.div
            key={p.id}
            className="absolute rounded-full"
            style={{
              left: `${p.x}%`,
              top: `${p.y}%`,
              width: p.size,
              height: p.size,
              backgroundColor: p.color,
            }}
            animate={{
              y: [0, -30, 0],
              opacity: [0.05, 0.5, 0.05],
            }}
            transition={{
              duration: p.duration,
              delay: p.delay,
              repeat: Infinity,
              ease: 'easeInOut',
            }}
          />
        ))}

        {/* Content */}
        <div className="relative z-10 flex flex-col items-center gap-4 px-6 text-center">
          <motion.p
            className="gu-figure text-[14px] tracking-[0.08em] text-[color:var(--gu-torch)]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.2, duration: 0.4 }}
          >
            Kat {floor}
          </motion.p>

          <motion.h1
            className="gu-title gu-title--xl text-[color:var(--gu-parch)]"
            style={{ textShadow: '0 0 40px rgba(255, 150, 70, 0.28)' }}
            initial={{ y: 10, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ duration: 0.7, delay: 0.3, ease: EASE }}
          >
            {floorData.name}
          </motion.h1>

          <motion.p
            className="gu-lede mt-1 max-w-[46ch]"
            initial={{ y: 15, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ delay: 0.8, duration: 0.5, ease: EASE }}
          >
            {floorData.lore}
          </motion.p>

          {/* Auto-advance bar */}
          <motion.div className="mt-6 h-[3px] w-28 overflow-hidden rounded-full bg-[color:var(--gu-line-2)]">
            <motion.div
              className="h-full rounded-full bg-[color:var(--gu-torch)]"
              initial={{ width: '0%' }}
              animate={{ width: '100%' }}
              transition={{
                duration: FLOOR_AUTO_ADVANCE_MS / 1000,
                ease: 'linear',
              }}
            />
          </motion.div>

          <motion.p
            className="gu-label mt-1"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 1 }}
          >
            {touch ? 'Dokun ve geç' : 'Tıkla veya Enter ile geç'}
          </motion.p>
        </div>
      </motion.div>
    );
  }

  // ── Main story intro ──
  return (
    <motion.div
      className="gu fixed inset-0 z-[95] flex flex-col items-center justify-center overflow-hidden"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.5, ease: EASE }}
      onClick={handleSkip}
    >
      {/* Background: warm near-black, ember light rising from below. */}
      <div className="absolute inset-0" style={{ background: 'radial-gradient(ellipse 60% 40% at 50% 100%, rgba(255, 130, 50, 0.12), transparent 70%), radial-gradient(ellipse 50% 40% at 50% 30%, rgba(255, 200, 130, 0.05), transparent 70%), #0b0a0c' }} />

      {/* Floating particles */}
      {particles.map((p) => (
        <motion.div
          key={p.id}
          className="absolute rounded-full"
          style={{
            left: `${p.x}%`,
            top: `${p.y}%`,
            width: p.size,
            height: p.size,
            backgroundColor: p.color,
          }}
          animate={{
            y: [0, -50, 0],
            x: [0, (p.id % 2 === 0 ? 10 : -10), 0],
            opacity: [0.05, 0.5, 0.05],
            scale: [1, 1.2, 1],
          }}
          transition={{
            duration: p.duration,
            delay: p.delay,
            repeat: Infinity,
            ease: 'easeInOut',
          }}
        />
      ))}

      {/* Content */}
      <div className="relative z-10 flex flex-col items-center gap-6 px-6 text-center">
        {/* Title — letter by letter reveal with individual glow pulse */}
        <motion.h1
          className="gu-title gu-title--xl flex gap-[0.04em] text-[color:var(--gu-parch)]"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.3 }}
        >
          {'Zephara'.split('').map((ch, i) => (
            <motion.span
              key={i}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                delay: 0.15 + i * 0.09,
                duration: 0.6,
                ease: EASE,
              }}
              style={{
                display: 'inline-block',
                textShadow: '0 0 36px rgba(255, 150, 70, 0.3)',
              }}
            >
              {ch}
            </motion.span>
          ))}
        </motion.h1>

        {/* Divider */}
        <motion.div
          className="gu-orn-rule w-48 lg:w-64"
          initial={{ scaleX: 0, opacity: 0 }}
          animate={{ scaleX: 1, opacity: 1 }}
          transition={{ delay: 0.6, duration: 0.5, ease: EASE }}
        />

        {/* Story lines */}
        <div className="mt-2 flex max-w-lg flex-col gap-3 lg:max-w-xl">
          {STORY_LINES.map((line, i) => (
            <AnimatePresence key={i}>
              {i < visibleLines && (
                <motion.p
                  className="font-[family-name:var(--font-serif)] text-[17px] leading-relaxed text-[color:var(--gu-parch)] sm:text-[19px]"
                  initial={{ y: 15, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  transition={{ duration: 0.6, ease: EASE }}
                >
                  {line}
                </motion.p>
              )}
            </AnimatePresence>
          ))}
        </div>

        {/* Ready prompt */}
        <AnimatePresence>
          {showPrompt && (
            <motion.div
              className="mt-6 flex flex-col items-center gap-4"
              initial={{ y: 20, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ duration: 0.5, ease: EASE }}
            >
              <p className="text-[16px] font-semibold text-[color:var(--gu-torch)]">
                Hazır mısın?
              </p>

              <Button
                variant="ember"
                size="lg"
                onClick={(e) => {
                  e.stopPropagation();
                  handleSkip();
                }}
              >
                Zephara&apos;ya İn
              </Button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Skip hint */}
        <motion.p
          className="gu-label mt-2"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 2, duration: 0.5 }}
        >
          {skipHint(touch)}
        </motion.p>
      </div>
    </motion.div>
  );
}
