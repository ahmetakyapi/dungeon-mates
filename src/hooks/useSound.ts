'use client';

import { useCallback, useEffect, useMemo, useRef } from 'react';
import type { SoundManager } from '@/game/audio/SoundManager';
import type { GamePhase, GameState } from '../../shared/types';
import type { WeaponKind, WeaponRarity } from '../../shared/weapons';

export function useSound() {
  const managerRef = useRef<SoundManager | null>(null);

  // The audio engine (synth kit, music sequencer, themes: ~150 KB of source)
  // is its own chunk, fetched right after the page mounts instead of riding in
  // the /game bundle. Until it lands every call is a silent no-op.
  const getManager = useCallback((): SoundManager | null => managerRef.current, []);
  const wantUnlockRef = useRef(false);
  useEffect(() => {
    let alive = true;
    import('@/game/audio/SoundManager').then(({ SoundManager: SM }) => {
      if (!alive) return;
      managerRef.current = SM.getInstance();
      // A gesture came first: try now (iOS may still want the next gesture,
      // which the manager listens for itself).
      if (wantUnlockRef.current) managerRef.current.unlock();
    }).catch(() => { /* offline: the game plays silent */ });
    return () => { alive = false; };
  }, []);

  // Create/resume the AudioContext inside the first user gesture (iOS needs
  // the gesture; the manager keeps listening for later resumes itself).
  useEffect(() => {
    const initAudio = () => {
      wantUnlockRef.current = true;
      getManager()?.unlock();
      window.removeEventListener('pointerdown', initAudio);
      window.removeEventListener('touchend', initAudio);
      window.removeEventListener('keydown', initAudio);
    };
    window.addEventListener('pointerdown', initAudio);
    window.addEventListener('touchend', initAudio);
    window.addEventListener('keydown', initAudio);
    return () => {
      window.removeEventListener('pointerdown', initAudio);
      window.removeEventListener('touchend', initAudio);
      window.removeEventListener('keydown', initAudio);
    };
  }, [getManager]);

  const syncWithState = useCallback(
    (phase: GamePhase, state: GameState | null, localId: string | null) => getManager()?.syncWithState(phase, state, localId),
    [getManager],
  );
  const playWeaponSwing = useCallback((kind: WeaponKind, x?: number, y?: number) => getManager()?.playWeaponSwing(kind, x, y), [getManager]);
  const playBlock = useCallback((x?: number, y?: number) => getManager()?.playBlock(x, y), [getManager]);
  const playMiss = useCallback((x?: number, y?: number) => getManager()?.playMiss(x, y), [getManager]);
  const playLootJingle = useCallback((r: WeaponRarity) => getManager()?.playLootJingle(r), [getManager]);
  const playUltimate = useCallback((x?: number, y?: number) => getManager()?.playUltimate(x, y), [getManager]);
  const playUiHover = useCallback(() => getManager()?.playUiHover(), [getManager]);
  const playDeny = useCallback(() => getManager()?.playDeny(), [getManager]);
  const setMuted = useCallback((m: boolean) => getManager()?.setMuted(m), [getManager]);
  const playSwordSlash = useCallback(() => getManager()?.playSwordSlash(), [getManager]);
  const playArrowShoot = useCallback(() => getManager()?.playArrowShoot(), [getManager]);
  const playFireball = useCallback(() => getManager()?.playFireball(), [getManager]);
  const playHit = useCallback((x?: number, y?: number) => getManager()?.playHit(x, y), [getManager]);
  const playCriticalHit = useCallback((x?: number, y?: number) => getManager()?.playCriticalHit(x, y), [getManager]);
  const playFireHit = useCallback((x?: number, y?: number) => getManager()?.playFireHit(x, y), [getManager]);
  const playIceHit = useCallback((x?: number, y?: number) => getManager()?.playIceHit(x, y), [getManager]);
  const playPoisonHit = useCallback((x?: number, y?: number) => getManager()?.playPoisonHit(x, y), [getManager]);
  const playHolyHit = useCallback((x?: number, y?: number) => getManager()?.playHolyHit(x, y), [getManager]);
  const playTechStrike = useCallback((kind: Parameters<SoundManager['playTechStrike']>[0], x?: number, y?: number) => getManager()?.playTechStrike(kind, x, y), [getManager]);
  const playComboTier = useCallback((tier: number) => getManager()?.playComboTier(tier), [getManager]);
  const playPlayerHurt = useCallback(() => getManager()?.playPlayerHurt(), [getManager]);
  const playMonsterHurt = useCallback((x?: number, y?: number) => getManager()?.playMonsterHurt(x, y), [getManager]);
  const playDeath = useCallback(() => getManager()?.playDeath(), [getManager]);
  const playLootPickup = useCallback(() => getManager()?.playLootPickup(), [getManager]);
  const playGoldPickup = useCallback(() => getManager()?.playGoldPickup(), [getManager]);
  const playHealthPotion = useCallback(() => getManager()?.playHealthPotion(), [getManager]);
  const playButtonClick = useCallback(() => getManager()?.playButtonClick(), [getManager]);
  const playMenuOpen = useCallback(() => getManager()?.playMenuOpen(), [getManager]);
  const playMenuClose = useCallback(() => getManager()?.playMenuClose(), [getManager]);
  const playRoomCleared = useCallback(() => getManager()?.playRoomCleared(), [getManager]);
  const playLevelUp = useCallback(() => getManager()?.playLevelUp(), [getManager]);
  const playBossAppear = useCallback(() => getManager()?.playBossAppear(), [getManager]);
  const playFloorComplete = useCallback(() => getManager()?.playFloorComplete(), [getManager]);
  const playVictory = useCallback(() => getManager()?.playVictory(), [getManager]);
  const playDefeat = useCallback(() => getManager()?.playDefeat(), [getManager]);
  const playDoorOpen = useCallback(() => getManager()?.playDoorOpen(), [getManager]);
  const playChestOpen = useCallback(() => getManager()?.playChestOpen(), [getManager]);
  const playStairsDescend = useCallback(() => getManager()?.playStairsDescend(), [getManager]);
  const playFootstep = useCallback((floor?: number) => getManager()?.playFootstep(floor), [getManager]);
  const playHolyBolt = useCallback(() => getManager()?.playHolyBolt(), [getManager]);
  const playDaggerSlash = useCallback(() => getManager()?.playDaggerSlash(), [getManager]);
  const playFlaskThrow = useCallback(() => getManager()?.playFlaskThrow(), [getManager]);
  const playBossPhaseMusic = useCallback((phase: number) => getManager()?.playBossPhaseMusic(phase), [getManager]);
  const duckMusic = useCallback((durationMs?: number, depth?: number) => getManager()?.duckMusic(durationMs, depth), [getManager]);
  const playFloorMusic = useCallback((floor: number) => getManager()?.playFloorMusic(floor), [getManager]);
  const playBossMusic = useCallback((type?: string) => getManager()?.playBossMusic(type), [getManager]);
  const stopMusic = useCallback(() => getManager()?.stopMusic(), [getManager]);
  const startAmbience = useCallback((floor: number) => getManager()?.startAmbience(floor), [getManager]);
  const stopAmbience = useCallback(() => getManager()?.stopAmbience(), [getManager]);
  const setMasterVolume = useCallback((v: number) => getManager()?.setMasterVolume(v), [getManager]);
  const setSfxVolume = useCallback((v: number) => getManager()?.setSfxVolume(v), [getManager]);
  const setMusicVolume = useCallback((v: number) => getManager()?.setMusicVolume(v), [getManager]);
  const toggleMute = useCallback(() => getManager()?.toggleMute(), [getManager]);
  const isMuted = useCallback(() => getManager()?.isMutedState() ?? false, [getManager]);
  const getMasterVolume = useCallback(() => getManager()?.getMasterVolume() ?? 0.5, [getManager]);
  const getSfxVolume = useCallback(() => getManager()?.getSfxVolume() ?? 0.7, [getManager]);
  const getMusicVolume = useCallback(() => getManager()?.getMusicVolume() ?? 0.3, [getManager]);

  return useMemo(() => ({
    syncWithState, playWeaponSwing, playBlock, playMiss, playLootJingle, playUltimate, playUiHover, playDeny, setMuted,
    playSwordSlash, playArrowShoot, playFireball, playHolyBolt, playDaggerSlash, playFlaskThrow,
    playHit, playCriticalHit, playFireHit, playIceHit, playPoisonHit, playHolyHit, playComboTier, playTechStrike,
    playPlayerHurt, playMonsterHurt, playDeath,
    playLootPickup, playGoldPickup, playHealthPotion,
    playButtonClick, playMenuOpen, playMenuClose,
    playRoomCleared, playLevelUp, playBossAppear, playFloorComplete,
    playVictory, playDefeat, playDoorOpen, playChestOpen, playStairsDescend,
    playFootstep,
    playFloorMusic, playBossMusic, playBossPhaseMusic, duckMusic, stopMusic,
    startAmbience, stopAmbience,
    setMasterVolume, setSfxVolume, setMusicVolume,
    toggleMute, isMuted, getMasterVolume, getSfxVolume, getMusicVolume,
  }), [
    syncWithState, playWeaponSwing, playBlock, playMiss, playLootJingle, playUltimate, playUiHover, playDeny, setMuted,
    playSwordSlash, playArrowShoot, playFireball, playHolyBolt, playDaggerSlash, playFlaskThrow,
    playHit, playCriticalHit, playFireHit, playIceHit, playPoisonHit, playHolyHit, playComboTier, playTechStrike,
    playPlayerHurt, playMonsterHurt, playDeath,
    playLootPickup, playGoldPickup, playHealthPotion,
    playButtonClick, playMenuOpen, playMenuClose,
    playRoomCleared, playLevelUp, playBossAppear, playFloorComplete,
    playVictory, playDefeat, playDoorOpen, playChestOpen, playStairsDescend,
    playFootstep,
    playFloorMusic, playBossMusic, playBossPhaseMusic, duckMusic, stopMusic,
    startAmbience, stopAmbience,
    setMasterVolume, setSfxVolume, setMusicVolume,
    toggleMute, isMuted, getMasterVolume, getSfxVolume, getMusicVolume,
  ]);
}
