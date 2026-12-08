'use client';

// ==========================================
// Hamleler HUD — Kombo sayacı, zincir adımı, Odak
// Sayılar ve adlar shared/moves.ts'ten; istemci yalnız sunucunun gönderdiği
// comboCount / chain / focus değerlerini gösterir.
// ==========================================

import { motion, AnimatePresence } from 'framer-motion';
import type { PlayerState } from '../../../../shared/types';
import { CHAIN_LENGTH, COMBO_TIERS, comboTierOf, finisherFor } from '../../../../shared/types';

const EASE = [0.22, 1, 0.36, 1] as const;
/** A streak shorter than this is just two hits, not a rhythm worth a number. */
const SHOW_FROM = 2;

export function MoveHud({ player, compact = false }: { player: PlayerState; compact?: boolean }) {
  const combo = player.alive ? player.comboCount ?? 0 : 0;
  const tier = comboTierOf(combo);
  const def = tier > 0 ? COMBO_TIERS[tier - 1] : null;
  const next = tier < COMBO_TIERS.length ? COMBO_TIERS[tier] : null;
  const chain = player.alive ? player.chain ?? 0 : 0;
  const focus = player.alive && (player.focus ?? 0) > 0;
  const finisher = finisherFor(player.class, player.weapon);

  return (
    <div className={`gh-moves${compact ? ' is-compact' : ''}`} aria-live="off">
      <AnimatePresence>
        {combo >= SHOW_FROM && (
          <motion.div
            key={`kombo-${tier}`}
            className="gh-combo"
            data-tier={tier}
            style={{ ['--combo' as string]: def?.color ?? '#f3e3c3' }}
            initial={{ scale: 0.7, opacity: 0, x: 12 }}
            animate={{ scale: 1, opacity: 1, x: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2, ease: EASE }}
          >
            <span className="gh-combo-num">
              <motion.b
                key={combo}
                initial={{ scale: 1.28 }}
                animate={{ scale: 1 }}
                transition={{ type: 'spring', stiffness: 460, damping: 15 }}
              >
                {combo}
              </motion.b>
              <i>×</i>
            </span>
            <span className="gh-combo-side">
              <span className="gh-combo-name">{def ? def.label : 'Kombo'}</span>
              <span className="gh-combo-sub">
                {def ? `+%${Math.round(def.damagePct * 100)} Hasar` : next ? `${next.at} vuruşta +%${Math.round(next.damagePct * 100)}` : ''}
              </span>
              {next && (
                <span className="gh-combo-bar" aria-hidden>
                  <i style={{ width: `${Math.min(100, Math.round(((combo - (def?.at ?? 0)) / (next.at - (def?.at ?? 0))) * 100))}%` }} />
                </span>
              )}
            </span>
          </motion.div>
        )}
      </AnimatePresence>

      {(chain > 0 || focus) && (
        <div className="gh-chain" title={`${finisher.name}: ${finisher.text}`}>
          <span className="gh-chain-pips" aria-label={`Zincir ${chain} / ${CHAIN_LENGTH}`}>
            {Array.from({ length: CHAIN_LENGTH }, (_, i) => (
              <i key={i} className={i < chain ? (i === CHAIN_LENGTH - 1 ? 'is-fin' : 'is-on') : undefined} />
            ))}
          </span>
          <span className="gh-chain-name">{chain >= CHAIN_LENGTH ? finisher.name : chain === CHAIN_LENGTH - 1 ? `Sıradaki: ${finisher.name}` : 'Zincir'}</span>
        </div>
      )}

      <AnimatePresence>
        {focus && (
          <motion.div
            key="focus"
            className="gh-focus"
            initial={{ opacity: 0, x: 10 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: EASE }}
          >
            <i />Odak · Sıradaki Bitiriş Kritik
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
