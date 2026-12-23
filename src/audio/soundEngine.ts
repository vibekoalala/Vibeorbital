import type { AudioSink } from '../core/audio';

export type SoundCueStep =
  | {
      kind: 'tone';
      type: OscillatorType;
      startFreq: number;
      endFreq: number;
      duration: number;
      volume: number;
      delay?: number;
    }
  | {
      kind: 'noise';
      filterType: BiquadFilterType;
      startFreq: number;
      endFreq: number;
      duration: number;
      volume: number;
      q?: number;
      delay?: number;
    };

const DEFAULT_WEAPON_CUE: readonly SoundCueStep[] = [
  { kind: 'tone', type: 'triangle', startFreq: 680, endFreq: 220, duration: 0.095, volume: 0.22 },
  { kind: 'tone', type: 'square', startFreq: 420, endFreq: 140, duration: 0.06, volume: 0.06 },
];

export const WEAPON_SOUND_CUES: Record<string, readonly SoundCueStep[]> = {
  pulse_cannon: DEFAULT_WEAPON_CUE,
  scatter_flak: [
    { kind: 'noise', filterType: 'bandpass', startFreq: 1100, endFreq: 280, duration: 0.14, volume: 0.3, q: 0.8 },
    { kind: 'tone', type: 'triangle', startFreq: 190, endFreq: 68, duration: 0.13, volume: 0.26 },
  ],
  grav_mortar: [
    { kind: 'tone', type: 'sine', startFreq: 180, endFreq: 55, duration: 0.24, volume: 0.4 },
    { kind: 'tone', type: 'triangle', startFreq: 260, endFreq: 82, duration: 0.18, volume: 0.15 },
  ],
  rail_lance: [
    { kind: 'tone', type: 'sawtooth', startFreq: 1400, endFreq: 320, duration: 0.19, volume: 0.22 },
    { kind: 'noise', filterType: 'highpass', startFreq: 2400, endFreq: 900, duration: 0.12, volume: 0.2, q: 1.4 },
  ],
  seeker_swarm: [
    { kind: 'tone', type: 'sine', startFreq: 600, endFreq: 980, duration: 0.16, volume: 0.18 },
    { kind: 'noise', filterType: 'bandpass', startFreq: 1800, endFreq: 2600, duration: 0.14, volume: 0.12, q: 2.2 },
  ],
  singularity_cannon: [
    { kind: 'tone', type: 'sine', startFreq: 110, endFreq: 45, duration: 0.38, volume: 0.45 },
    { kind: 'tone', type: 'sawtooth', startFreq: 220, endFreq: 64, duration: 0.32, volume: 0.14 },
    { kind: 'tone', type: 'sine', startFreq: 165, endFreq: 58, duration: 0.34, volume: 0.18, delay: 0.03 },
  ],
};

export function computeDistanceAttenuation(dist: number, falloff: number): number {
  if (falloff <= 0) {
    return dist <= 0 ? 1 : 0;
  }
  return 1 / (1 + Math.max(0, dist) / falloff);
}

export function computeComboPitchMultiplier(combo: number): number {
  return Math.pow(2, Math.min(12, Math.max(0, combo)) / 12);
}

export class SoundEngine implements AudioSink {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private readonly now: () => number;
  private readonly lastPlayedMs = new Map<string, number>();

  constructor(initialMuted = false, now: () => number = () => performance.now()) {
    this.muted = initialMuted;
    this.now = now;
  }

  public getAudioContext(): AudioContext | null {
    return this.ctx;
  }

  public getNoiseBuffer(): AudioBuffer | null {
    return this.noiseBuffer;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      try {
        this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.26, this.ctx.currentTime, 0.015);
      } catch {
        // Ignore Web Audio errors.
      }
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0 : 0.26;
        this.masterGain.connect(this.ctx.destination);
        this.createNoiseBuffer();
      }
      const state = this.ctx.state as AudioContextState | 'interrupted';
      if (state === 'suspended' || state === 'interrupted') {
        void this.ctx.resume().catch(() => {
          // Ignore resume rejections (e.g. autoplay policy or iOS interrupted state).
        });
      }
    } catch {
      // Ignore Web Audio initialization failures.
    }
  }

  public dispose(): void {
    this.lastPlayedMs.clear();
    this.noiseBuffer = null;
    this.masterGain = null;
    if (this.ctx) {
      const ctx = this.ctx;
      this.ctx = null;
      try {
        void ctx.close();
      } catch {
        // Ignore Web Audio close errors.
      }
    }
  }

  /**
   * Checks mute state and per-cue cooldown throttling using the injected clock.
   * Safe to call in headless environments without Web Audio.
   */
  public canPlayCue(key: string, minIntervalMs = 35): boolean {
    if (this.muted) {
      return false;
    }
    const nowMs = this.now();
    const prev = this.lastPlayedMs.get(key) ?? -Infinity;
    if (nowMs - prev < minIntervalMs) {
      return false;
    }
    this.lastPlayedMs.set(key, nowMs);
    return true;
  }

  private createNoiseBuffer(): void {
    if (!this.ctx) return;
    const sampleRate = this.ctx.sampleRate;
    const length = Math.floor(sampleRate * 0.6);
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
  }

  private canPlay(key: string, minIntervalMs = 35): boolean {
    if (!this.ctx || !this.masterGain || this.ctx.state !== 'running') {
      return false;
    }
    return this.canPlayCue(key, minIntervalMs);
  }

  private playTone(
    type: OscillatorType,
    startFreq: number,
    endFreq: number,
    duration: number,
    volume: number,
    delay = 0,
  ): void {
    if (!this.ctx || !this.masterGain) return;
    try {
      const now = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(20, startFreq), now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(volume, now + Math.min(0.012, duration * 0.25));
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    } catch {
      // Ignore Web Audio errors.
    }
  }

  private playNoise(
    filterType: BiquadFilterType,
    startFreq: number,
    endFreq: number,
    duration: number,
    volume: number,
    q = 1.0,
    delay = 0,
  ): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    try {
      const now = this.ctx.currentTime + delay;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.setValueAtTime(Math.max(40, startFreq), now);
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
      filter.Q.value = q;

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(volume, now + Math.min(0.015, duration * 0.2));
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      src.start(now);
      src.stop(now + duration + 0.02);
    } catch {
      // Ignore Web Audio errors.
    }
  }

  public playShoot(weaponId: string): void {
    if (!this.canPlay(`shoot_${weaponId}`, 38)) return;
    const steps = WEAPON_SOUND_CUES[weaponId] ?? DEFAULT_WEAPON_CUE;
    for (let i = 0; i < steps.length; i++) {
      const step = steps[i];
      if (step.kind === 'tone') {
        this.playTone(
          step.type,
          step.startFreq,
          step.endFreq,
          step.duration,
          step.volume,
          step.delay,
        );
      } else {
        this.playNoise(
          step.filterType,
          step.startFreq,
          step.endFreq,
          step.duration,
          step.volume,
          step.q,
          step.delay,
        );
      }
    }
  }

  public playHit(): void {
    if (!this.canPlay('hit', 42)) return;
    this.playTone('triangle', 980, 420, 0.055, 0.14);
  }

  public playShieldHit(): void {
    if (!this.canPlay('shield_hit', 65)) return;
    this.playTone('sine', 740, 1180, 0.11, 0.18);
    this.playTone('triangle', 520, 320, 0.09, 0.1);
  }

  public playHullHit(): void {
    if (!this.canPlay('hull_hit', 85)) return;
    this.playTone('sawtooth', 145, 48, 0.18, 0.32);
    this.playNoise('lowpass', 600, 120, 0.15, 0.25);
  }

  public playExplosion(sizeFactor = 1.0, distFromCamera = 0): void {
    if (!this.canPlay('explosion', 45)) return;
    const att = computeDistanceAttenuation(distFromCamera, 1800);
    if (att < 0.05) return;
    const dur = Math.min(0.58, 0.22 + sizeFactor * 0.12);
    const vol = Math.min(0.45, (0.24 + sizeFactor * 0.08) * att);
    this.playNoise('lowpass', 900 + sizeFactor * 180, 90, dur, vol, 0.9);
    this.playTone('sine', 135, 36, dur * 0.85, vol * 0.95);
  }

  public playSupernova(distFromCamera = 0): void {
    if (!this.canPlay('supernova', 250)) return;
    const att = computeDistanceAttenuation(distFromCamera, 2400);
    const vol = Math.max(0.08, Math.min(0.52, 0.48 * att));
    this.playNoise('lowpass', 1400, 70, 0.58, vol, 0.7);
    this.playTone('sine', 120, 28, 0.55, vol);
    this.playTone('triangle', 260, 52, 0.45, vol * 0.45, 0.04);
  }

  public playPickup(comboCount = 1): void {
    if (!this.canPlay('pickup', 40)) return;
    const base = 587.33 * computeComboPitchMultiplier(comboCount);
    this.playTone('sine', base, base * 1.26, 0.11, 0.16);
  }

  public playPowerup(): void {
    if (!this.canPlay('powerup', 120)) return;
    this.playTone('sine', 523.25, 523.25, 0.12, 0.2, 0);
    this.playTone('sine', 659.25, 659.25, 0.12, 0.2, 0.075);
    this.playTone('sine', 783.99, 1046.5, 0.22, 0.22, 0.15);
  }

  public playWarp(): void {
    if (!this.canPlay('warp', 120)) return;
    this.playTone('sine', 220, 1280, 0.2, 0.22);
    this.playTone('triangle', 980, 140, 0.26, 0.2, 0.12);
    this.playNoise('bandpass', 600, 2400, 0.24, 0.18, 1.5);
  }

  public playEmp(): void {
    if (!this.canPlay('emp', 140)) return;
    this.playTone('sawtooth', 920, 75, 0.36, 0.26);
    this.playTone('sine', 280, 48, 0.4, 0.36);
    this.playNoise('bandpass', 1800, 220, 0.32, 0.22, 1.8);
  }

  public playSlingshot(): void {
    if (!this.canPlay('slingshot', 180)) return;
    this.playTone('sine', 330, 880, 0.28, 0.2);
    this.playTone('triangle', 495, 1320, 0.28, 0.14, 0.04);
  }

  public playDock(): void {
    if (!this.canPlay('dock', 150)) return;
    this.playTone('sine', 392, 523.25, 0.14, 0.2, 0);
    this.playTone('sine', 523.25, 659.25, 0.22, 0.2, 0.1);
  }

  public playBuy(): void {
    if (!this.canPlay('buy', 60)) return;
    this.playTone('triangle', 660, 880, 0.09, 0.18, 0);
    this.playTone('sine', 990, 1320, 0.14, 0.16, 0.06);
  }

  public playContractComplete(): void {
    if (!this.canPlay('contract', 200)) return;
    this.playTone('triangle', 523.25, 523.25, 0.12, 0.2, 0);
    this.playTone('triangle', 659.25, 659.25, 0.12, 0.2, 0.09);
    this.playTone('triangle', 783.99, 783.99, 0.12, 0.22, 0.18);
    this.playTone('sine', 1046.5, 1046.5, 0.32, 0.24, 0.27);
  }

  public playDiscovery(): void {
    if (!this.canPlay('discovery', 250)) return;
    this.playTone('sine', 440, 440, 0.16, 0.18, 0);
    this.playTone('sine', 659.25, 659.25, 0.18, 0.2, 0.11);
    this.playTone('sine', 880, 1174.66, 0.36, 0.22, 0.22);
  }

  public playSniperWarn(): void {
    if (!this.canPlay('sniper_warn', 180)) return;
    this.playTone('sawtooth', 980, 1340, 0.14, 0.11, 0);
    this.playTone('sawtooth', 1120, 1520, 0.12, 0.1, 0.16);
  }

  public playGameOver(): void {
    if (!this.canPlay('game_over', 500)) return;
    this.playTone('sawtooth', 260, 58, 0.55, 0.34, 0);
    this.playTone('sine', 165, 38, 0.65, 0.38, 0.08);
    this.playNoise('lowpass', 720, 80, 0.58, 0.28, 1.0);
  }

  public playLevelUp(): void {
    if (!this.canPlay('level_up', 180)) return;
    this.playTone('sine', 440, 440, 0.14, 0.2, 0);
    this.playTone('triangle', 554.37, 554.37, 0.14, 0.18, 0.065);
    this.playTone('sine', 659.25, 659.25, 0.16, 0.2, 0.13);
    this.playTone('sine', 880, 1046.5, 0.34, 0.22, 0.195);
  }

  public playExtract(): void {
    if (!this.canPlay('extract', 250)) return;
    this.playTone('sine', 110, 220, 0.55, 0.26, 0);
    this.playTone('triangle', 392, 523.25, 0.2, 0.2, 0.04);
    this.playTone('triangle', 523.25, 659.25, 0.2, 0.2, 0.14);
    this.playTone('sine', 659.25, 783.99, 0.22, 0.22, 0.24);
    this.playTone('sine', 783.99, 1046.5, 0.42, 0.26, 0.34);
  }
}
