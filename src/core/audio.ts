import type { WeaponId } from '../game/types';

export interface AudioSink {
  playShoot(weaponId: WeaponId): void;
  playHit(): void;
  playShieldHit(): void;
  playHullHit(): void;
  playExplosion(sizeFactor?: number, distFromCamera?: number): void;
  playSupernova(distFromCamera?: number): void;
  playPickup(comboCount?: number): void;
  playPowerup(): void;
  playWarp(): void;
  playEmp(): void;
  playSlingshot(): void;
  playDock(): void;
  playBuy(): void;
  playContractComplete(): void;
  playDiscovery(): void;
  playSniperWarn(): void;
  playGameOver(): void;
  playLevelUp(): void;
  playExtract(): void;
}

const noop = (): void => {};

export const NOOP_AUDIO: AudioSink = {
  playShoot: noop,
  playHit: noop,
  playShieldHit: noop,
  playHullHit: noop,
  playExplosion: noop,
  playSupernova: noop,
  playPickup: noop,
  playPowerup: noop,
  playWarp: noop,
  playEmp: noop,
  playSlingshot: noop,
  playDock: noop,
  playBuy: noop,
  playContractComplete: noop,
  playDiscovery: noop,
  playSniperWarn: noop,
  playGameOver: noop,
  playLevelUp: noop,
  playExtract: noop,
};
