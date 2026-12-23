import { clamp } from '../core/math';
import type { GameState } from '../game/types';
import type { CelestialBody } from '../simulation/body';

export type MusicMode = 'ambient' | 'synth' | 'cinematic' | 'off';

export const MUSIC_MODE_ORDER: readonly MusicMode[] = [
  'ambient',
  'synth',
  'cinematic',
  'off',
];

export interface MusicModeMeta {
  id: MusicMode;
  badge: string;
  label: string;
  shortName: string;
  description: string;
}

export const MUSIC_MODE_META: Record<MusicMode, MusicModeMeta> = {
  ambient: {
    id: 'ambient',
    badge: '🎵A',
    label: 'A — Ambient cosmique',
    shortName: 'Ambient',
    description: 'Notes chaudes éparses (médium-grave), chorus doux et réverbération spatiale.',
  },
  synth: {
    id: 'synth',
    badge: '🎵B',
    label: 'B — Synth-space adaptatif',
    shortName: 'Synth-space',
    description: 'Phrases d’arpèges feutrés et pulsation douce en combat.',
  },
  cinematic: {
    id: 'cinematic',
    badge: '🎵C',
    label: 'C — Cinématique minimaliste',
    shortName: 'Cinématique',
    description: 'Accords égrenés façon piano feutré, fort contraste soleil / trou noir.',
  },
  off: {
    id: 'off',
    badge: '🎵✕',
    label: 'Muet',
    shortName: 'Muet',
    description: 'Musique de fond désactivée.',
  },
};

export function isMusicMode(value: unknown): value is MusicMode {
  return (
    value === 'ambient' ||
    value === 'synth' ||
    value === 'cinematic' ||
    value === 'off'
  );
}

export function cycleMusicMode(current: MusicMode): MusicMode {
  const idx = MUSIC_MODE_ORDER.indexOf(current);
  if (idx < 0) return MUSIC_MODE_ORDER[0];
  return MUSIC_MODE_ORDER[(idx + 1) % MUSIC_MODE_ORDER.length];
}

export type MusicScaleKind = 'lydian' | 'dorian' | 'phrygian' | 'minor_tense';

export interface MusicContextSnapshot {
  /** 0 = vide interstellaire, 1 = collé à un soleil / collecte solaire. */
  sunProximity: number;
  /** 0 = loin du centre, 1 = très proche du trou noir central. */
  blackHoleProximity: number;
  /** 0..1 (1 si invincible ou écran d'accueil). */
  hullRatio: number;
  /** 0..1 (1 si invincible ou écran d'accueil). */
  shieldRatio: number;
  /** 0..1 selon ennemis proches, boss actif et tempête solaire. */
  combatIntensity: number;
  docked: boolean;
  inHomeScreen: boolean;
  paused: boolean;
  gameOver: boolean;
}

export interface MusicTargets {
  masterGain: number;
  masterCutoffHz: number;
  reverbMix: number;
  noteFilterHz: number;
  noteIntervalSec: number;
  noteGain: number;
  bassIntervalSec: number;
  bassGain: number;
  detuneCents: number;
  pulseGain: number;
  pulseIntervalSec: number;
  scaleKind: MusicScaleKind;
}

export interface AudioContextProvider {
  getAudioContext(): AudioContext | null;
  getNoiseBuffer(): AudioBuffer | null;
}

interface ChordDef {
  /** Warm low-mid MIDI root (36..47 = C2..B2). */
  rootMidi: number;
  /** Consonant semitone intervals for arpeggiated / rolled chords. */
  voicing: readonly [number, number, number];
}

// Warm, consonant harmonic palettes (roots kept in C2..B2 so melodies stay in C3..E5)
const SCALE_CHORDS: Record<MusicScaleKind, readonly ChordDef[]> = {
  // Warm major pentatonic / Lydian (D)
  lydian: [
    { rootMidi: 38, voicing: [12, 19, 26] }, // D3, A3, D4
    { rootMidi: 45, voicing: [12, 16, 19] }, // A3, C#4, E4
    { rootMidi: 47, voicing: [12, 15, 19] }, // B3, D4, F#4
    { rootMidi: 43, voicing: [12, 19, 24] }, // G3, D4, G4
  ],
  // Balanced warm Dorian (Dm)
  dorian: [
    { rootMidi: 38, voicing: [12, 15, 19] }, // D3, F3, A3
    { rootMidi: 43, voicing: [12, 16, 19] }, // G3, B3, D4
    { rootMidi: 45, voicing: [12, 15, 19] }, // A3, C4, E4
    { rootMidi: 41, voicing: [12, 19, 24] }, // F3, C4, F4
  ],
  // Deep Gravitational Dark Minor (C)
  phrygian: [
    { rootMidi: 36, voicing: [12, 15, 19] }, // C3, Eb3, G3
    { rootMidi: 41, voicing: [12, 15, 19] }, // F3, Ab3, C4
    { rootMidi: 34, voicing: [12, 17, 19] }, // Bb2, Eb3, F3
    { rootMidi: 39, voicing: [12, 19, 24] }, // Eb3, Bb3, Eb4
  ],
  // Critical hull / danger minor (Cm)
  minor_tense: [
    { rootMidi: 36, voicing: [12, 15, 19] }, // Cm
    { rootMidi: 44, voicing: [7, 12, 15] }, // Ab
    { rootMidi: 46, voicing: [7, 12, 15] }, // Bb
    { rootMidi: 43, voicing: [7, 12, 15] }, // Gm
  ],
};

// Consonant melodic intervals (capped to 1 octave + 3rd so notes stay in the warm sweet spot)
const SCALE_INTERVALS: Record<MusicScaleKind, readonly number[]> = {
  lydian: [0, 2, 4, 7, 9, 12, 14, 16],
  dorian: [0, 2, 3, 5, 7, 10, 12, 14],
  phrygian: [0, 3, 5, 7, 8, 10, 12],
  minor_tense: [0, 2, 3, 5, 7, 8, 12],
};

// Markov transition table avoiding immediate repetition and rigid 1-2-3-4 loops
const CHORD_TRANSITIONS: readonly (readonly number[])[] = [
  [1, 2, 3],
  [0, 2, 3],
  [0, 1, 3],
  [0, 1, 2],
];

/** Warm melodic frequency bounds (MIDI 48 = C3 ~130.8 Hz, MIDI 75 = Eb5 ~622 Hz). */
export const MIN_MELODIC_MIDI = 48;
export const MAX_MELODIC_MIDI = 75;

export function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function pickNextChordIndex(currentIndex: number, rng: () => number = Math.random): number {
  const safeIdx =
    ((currentIndex % CHORD_TRANSITIONS.length) + CHORD_TRANSITIONS.length) %
    CHORD_TRANSITIONS.length;
  const candidates = CHORD_TRANSITIONS[safeIdx];
  const pick = Math.floor(clamp(rng(), 0, 0.999999) * candidates.length);
  return candidates[pick];
}

export function getChordForScale(scaleKind: MusicScaleKind, chordIndex: number): ChordDef {
  const list = SCALE_CHORDS[scaleKind];
  const idx = ((chordIndex % list.length) + list.length) % list.length;
  return list[idx];
}

export function pickMelodicNoteHz(
  scaleKind: MusicScaleKind,
  chordIndex: number,
  sunProximity: number,
  blackHoleProximity: number,
  rng: () => number = Math.random,
): number {
  const chord = getChordForScale(scaleKind, chordIndex);
  const scale = SCALE_INTERVALS[scaleKind];
  // Stay squarely in the warm mid register (C3..Eb5, ~130-622 Hz)
  // Slightly warmer/brighter near suns (+19..+24), deeper near black hole (+12)
  const octaveOffset =
    blackHoleProximity > 0.5
      ? 12
      : sunProximity > 0.5 && rng() > 0.45
        ? 24
        : 12;
  const idx = Math.floor(clamp(rng(), 0, 0.999999) * scale.length);
  const maxMidi = blackHoleProximity > 0.5 ? 64 : sunProximity > 0.5 ? MAX_MELODIC_MIDI : 72;
  const midi = clamp(chord.rootMidi + octaveOffset + scale[idx], MIN_MELODIC_MIDI, maxMidi);
  return midiToHz(midi);
}

export function extractMusicSnapshot(
  state: GameState,
  bodies: readonly CelestialBody[],
  flags: { inHomeScreen: boolean; paused: boolean },
): MusicContextSnapshot {
  const player = state.player;
  const px = player.position.x;
  const py = player.position.y;

  let minSunDist = Infinity;
  let minBhDist = Infinity;

  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    if (b.type === 'sun') {
      const d = Math.hypot(b.position.x - px, b.position.y - py) - b.radius;
      if (d < minSunDist) minSunDist = d;
    } else if (b.type === 'black_hole') {
      const d = Math.hypot(b.position.x - px, b.position.y - py) - b.radius;
      if (d < minBhDist) minBhDist = d;
    }
  }

  let sunProximity = flags.inHomeScreen
    ? 0.25
    : clamp(1 - (minSunDist - 260) / 1340, 0, 1);
  if (!flags.inHomeScreen && player.solarScoopActive) {
    sunProximity = Math.max(sunProximity, 0.85);
  }

  const blackHoleProximity = flags.inHomeScreen
    ? 0.15
    : clamp(1 - (minBhDist - 380) / 2820, 0, 1);

  const hullRatio =
    flags.inHomeScreen || player.invincible
      ? 1
      : clamp(player.hull / Math.max(1, player.maxHull), 0, 1);
  const shieldRatio =
    flags.inHomeScreen || player.invincible
      ? 1
      : clamp(player.shield / Math.max(1, player.maxShield), 0, 1);

  const docked = Boolean(player.dockedStationId);
  let combatIntensity = 0;
  if (!flags.inHomeScreen && !docked && !player.gameOver) {
    let score = 0;
    for (let i = 0; i < state.enemies.length; i++) {
      const e = state.enemies[i];
      const dist = Math.hypot(e.position.x - px, e.position.y - py);
      if (e.type === 'boss' && dist < 2400) {
        score += 0.55;
      } else if (dist < 1450) {
        score += e.eliteAffix ? 0.28 : 0.16;
      }
    }
    if (state.solarStormTimer > 0) {
      score += 0.3;
    }
    combatIntensity = clamp(score, 0, 1);
  }

  return {
    sunProximity,
    blackHoleProximity,
    hullRatio,
    shieldRatio,
    combatIntensity,
    docked,
    inHomeScreen: flags.inHomeScreen,
    paused: flags.paused,
    gameOver: player.gameOver,
  };
}

export function computeMusicTargets(
  mode: MusicMode,
  snapshot: MusicContextSnapshot,
): MusicTargets {
  if (mode === 'off') {
    return {
      masterGain: 0,
      masterCutoffHz: 950,
      reverbMix: 0.45,
      noteFilterHz: 850,
      noteIntervalSec: 3.0,
      noteGain: 0,
      bassIntervalSec: 8.0,
      bassGain: 0,
      detuneCents: 0,
      pulseGain: 0,
      pulseIntervalSec: 1.2,
      scaleKind: 'lydian',
    };
  }

  const sun = clamp(snapshot.sunProximity, 0, 1);
  const bh = clamp(snapshot.blackHoleProximity, 0, 1);
  const hull = clamp(snapshot.hullRatio, 0, 1);
  const shield = clamp(snapshot.shieldRatio, 0, 1);
  const combat = clamp(snapshot.combatIntensity, 0, 1);

  const lowHullDanger = hull < 0.38 ? clamp((0.38 - hull) / 0.38, 0, 1) : 0;
  const shieldDown = shield < 0.05 ? 1 : 0;

  let scaleKind: MusicScaleKind = 'lydian';
  if (lowHullDanger > 0.15) {
    scaleKind = 'minor_tense';
  } else if (bh > 0.42) {
    scaleKind = 'phrygian';
  } else if (combat > 0.38 || shieldDown > 0) {
    scaleKind = 'dorian';
  }

  // Gentle master level (warm & unobtrusive behind SFX)
  let masterGain = mode === 'cinematic' ? 0.24 : mode === 'synth' ? 0.21 : 0.22;
  if (snapshot.inHomeScreen) {
    masterGain *= 0.85;
  } else if (snapshot.docked) {
    masterGain *= 0.72;
  }
  if (snapshot.paused) {
    masterGain *= 0.35;
  }
  if (snapshot.gameOver) {
    masterGain *= 0.3;
  }

  // Master lowpass strictly caps harsh highs (680-1350 Hz)
  const masterCutoffHz = clamp(
    980 + sun * 360 - bh * 260 - shieldDown * 120 - (snapshot.docked ? 180 : 0),
    650,
    1380,
  );
  const noteFilterHz = clamp(
    860 + sun * 380 - bh * 220 - (snapshot.docked ? 150 : 0),
    520,
    1300,
  );
  const reverbMix = clamp(
    (mode === 'synth' ? 0.38 : 0.52) + bh * 0.12 - combat * 0.08,
    0.28,
    0.65,
  );

  // Subtle chorus/gravitational warmth
  const detuneCents = 3.5 + bh * 5 + lowHullDanger * 2.5;

  let noteIntervalSec: number;
  let noteGain: number;
  let bassIntervalSec: number;
  let bassGain: number;

  if (mode === 'ambient') {
    noteIntervalSec = clamp(2.1 + bh * 1.4 - sun * 0.45 - combat * 0.2, 1.3, 3.8);
    noteGain = 0.28 + sun * 0.05;
    bassIntervalSec = clamp(6.2 + bh * 1.5 - sun * 0.7, 4.6, 8.8);
    bassGain = 0.24 + bh * 0.14;
  } else if (mode === 'synth') {
    noteIntervalSec = clamp(1.35 - combat * 0.75 + bh * 0.5 - sun * 0.15, 0.4, 2.0);
    noteGain = 0.25 + combat * 0.07;
    bassIntervalSec = clamp(4.6 - combat * 1.5 + bh * 1.0, 2.8, 6.2);
    bassGain = 0.22 + bh * 0.12 + combat * 0.06;
  } else {
    noteIntervalSec = clamp(2.8 + bh * 1.4 - sun * 0.45, 1.9, 4.6);
    noteGain = 0.26 + sun * 0.05;
    bassIntervalSec = clamp(5.0 + bh * 1.6 - sun * 0.6, 3.8, 7.2);
    bassGain = 0.3 + bh * 0.12;
  }

  let pulseGain = 0;
  let pulseIntervalSec = 1.2;
  if (lowHullDanger > 0.1 && !snapshot.docked && !snapshot.inHomeScreen && !snapshot.gameOver) {
    pulseGain = 0.15 + lowHullDanger * 0.15;
    pulseIntervalSec = clamp(1.05 - lowHullDanger * 0.35, 0.62, 1.1);
  } else if (mode === 'synth' && combat > 0.22 && !snapshot.docked && !snapshot.inHomeScreen) {
    pulseGain = clamp((combat - 0.15) * 0.2, 0, 0.18);
    pulseIntervalSec = clamp(0.76 - combat * 0.26, 0.42, 0.8);
  }

  return {
    masterGain,
    masterCutoffHz,
    reverbMix,
    noteFilterHz,
    noteIntervalSec,
    noteGain,
    bassIntervalSec,
    bassGain,
    detuneCents,
    pulseGain,
    pulseIntervalSec,
    scaleKind,
  };
}

/**
 * Generates a warm, dark-filtered stereo reverb impulse response once on startup.
 * Baking a gentle 1-pole lowpass into the impulse eliminates metallic high-end ring.
 */
function createWarmReverbImpulse(ctx: AudioContext, durationSec = 2.8): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.max(1, Math.floor(sampleRate * durationSec));
  const buffer = ctx.createBuffer(2, length, sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let lp = 0;
    // Gentle low-pass smoothing coefficient (~1.2 kHz warmth)
    const alpha = 0.14;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      // Soft pre-fade (first 15 ms) + smooth exponential tail
      const attack = i < sampleRate * 0.015 ? i / (sampleRate * 0.015) : 1;
      const decay = Math.pow(1 - t, 2.8);
      const white = Math.random() * 2 - 1;
      lp = lp + alpha * (white - lp);
      data[i] = lp * decay * attack;
    }
  }
  return buffer;
}

interface MusicGraph {
  ctx: AudioContext;
  musicGain: GainNode;
  masterFilter: BiquadFilterNode;
  reverbInput: GainNode;
  reverbWet: GainNode;
  convolver: ConvolverNode;
}

export class MusicEngine {
  private readonly audioProvider: AudioContextProvider;
  private readonly rng: () => number;
  private mode: MusicMode;
  private graph: MusicGraph | null = null;
  private suspended = false;

  private chordIndex = 0;
  private currentScale: MusicScaleKind = 'lydian';
  private chordTimer = 0;
  private nextChordDuration = 12;
  private noteTimer = 0.4;
  private bassTimer = 1.4;
  private pulseTimer = 0.6;
  private synthPhraseLeft = 0;
  private paramUpdateElapsed = 0;
  private lastTargets: MusicTargets;

  constructor(
    audioProvider: AudioContextProvider,
    initialMode: MusicMode = 'ambient',
    rng: () => number = Math.random,
  ) {
    this.audioProvider = audioProvider;
    this.mode = isMusicMode(initialMode) ? initialMode : 'ambient';
    this.rng = rng;
    this.lastTargets = computeMusicTargets(this.mode, {
      sunProximity: 0.2,
      blackHoleProximity: 0.15,
      hullRatio: 1,
      shieldRatio: 1,
      combatIntensity: 0,
      docked: false,
      inHomeScreen: true,
      paused: false,
      gameOver: false,
    });
  }

  public getMode(): MusicMode {
    return this.mode;
  }

  public setMode(mode: MusicMode): void {
    if (!isMusicMode(mode)) return;
    const changed = this.mode !== mode;
    this.mode = mode;

    if (mode === 'off') {
      if (this.graph) {
        const now = this.graph.ctx.currentTime;
        try {
          this.graph.musicGain.gain.setTargetAtTime(0, now, 0.15);
        } catch {
          // Ignore Web Audio errors.
        }
      }
      return;
    }

    this.ensureStarted();
    if (changed) {
      this.synthPhraseLeft = 0;
      this.noteTimer = Math.min(this.noteTimer, 0.25);
      this.bassTimer = Math.min(this.bassTimer, 0.65);
      if (this.graph) {
        const now = this.graph.ctx.currentTime;
        try {
          this.graph.musicGain.gain.setTargetAtTime(
            this.suspended ? 0 : this.lastTargets.masterGain,
            now,
            0.25,
          );
        } catch {
          // Ignore Web Audio errors.
        }
      }
    }
  }

  public cycleMode(): MusicMode {
    const next = cycleMusicMode(this.mode);
    this.setMode(next);
    return next;
  }

  public setSuspended(suspended: boolean): void {
    this.suspended = suspended;
    if (this.graph) {
      const now = this.graph.ctx.currentTime;
      const targetGain = suspended || this.mode === 'off' ? 0 : this.lastTargets.masterGain;
      try {
        this.graph.musicGain.gain.setTargetAtTime(targetGain, now, 0.2);
      } catch {
        // Ignore Web Audio errors.
      }
    }
  }

  public ensureStarted(): void {
    if (this.mode === 'off') return;
    if (this.graph) return;

    const ctx = this.audioProvider.getAudioContext();
    if (!ctx) return;

    try {
      const now = ctx.currentTime;

      const musicGain = ctx.createGain();
      musicGain.gain.setValueAtTime(this.lastTargets.masterGain, now);
      musicGain.connect(ctx.destination);

      // Master warm lowpass filter: guarantees zero piercing high frequencies
      const masterFilter = ctx.createBiquadFilter();
      masterFilter.type = 'lowpass';
      masterFilter.frequency.setValueAtTime(this.lastTargets.masterCutoffHz, now);
      masterFilter.Q.value = 0.7;
      masterFilter.connect(musicGain);

      // Shared warm procedural convolution reverb bus
      const reverbInput = ctx.createGain();
      reverbInput.gain.value = 0.85;
      const convolver = ctx.createConvolver();
      convolver.buffer = createWarmReverbImpulse(ctx, 2.8);
      const reverbWet = ctx.createGain();
      reverbWet.gain.setValueAtTime(this.lastTargets.reverbMix, now);

      reverbInput.connect(convolver);
      convolver.connect(reverbWet);
      reverbWet.connect(masterFilter);

      this.graph = {
        ctx,
        musicGain,
        masterFilter,
        reverbInput,
        reverbWet,
        convolver,
      };
    } catch {
      this.graph = null;
    }
  }

  public update(dt: number, snapshot: MusicContextSnapshot): void {
    const safeDt = clamp(dt, 0, 0.1);
    if (this.mode === 'off' || this.suspended) {
      return;
    }

    if (!this.graph) {
      this.ensureStarted();
    }
    if (!this.graph || this.graph.ctx.state !== 'running') {
      return;
    }

    this.paramUpdateElapsed += safeDt;
    if (this.paramUpdateElapsed >= 0.2) {
      this.paramUpdateElapsed = 0;
      const targets = computeMusicTargets(this.mode, snapshot);
      this.currentScale = targets.scaleKind;
      this.lastTargets = targets;
      this.applyTargets(targets);
    }

    if (snapshot.paused) {
      return;
    }

    // Harmonic root evolution (Markov, never repeats identically)
    this.chordTimer += safeDt;
    if (this.chordTimer >= this.nextChordDuration) {
      this.chordTimer = 0;
      this.nextChordDuration = 9 + this.rng() * 8;
      this.chordIndex = pickNextChordIndex(this.chordIndex, this.rng);
    }

    // Primary warm melodic voice
    this.noteTimer -= safeDt;
    if (this.noteTimer <= 0) {
      this.triggerMelodicNote(snapshot);
      this.noteTimer = this.computeNextNoteDelay();
    }

    // Warm grounded bass note (Mode A/B) or rolled felt-piano chord (Mode C)
    this.bassTimer -= safeDt;
    if (this.bassTimer <= 0) {
      const baseBass = this.lastTargets.bassIntervalSec;
      this.bassTimer = Math.max(2.4, baseBass * (0.8 + this.rng() * 0.45));
      if (this.mode === 'cinematic') {
        this.triggerRolledChord(snapshot);
      } else {
        this.triggerSoftBassNote(snapshot);
      }
    }

    // Optional soft pulse (critical hull heartbeat or synth combat pulse)
    if (this.lastTargets.pulseGain > 0.005) {
      this.pulseTimer -= safeDt;
      if (this.pulseTimer <= 0) {
        this.pulseTimer = this.lastTargets.pulseIntervalSec;
        this.triggerPulse(this.lastTargets.pulseGain);
      }
    }
  }

  public dispose(): void {
    if (!this.graph) return;
    const g = this.graph;
    this.graph = null;
    try {
      g.musicGain.disconnect();
      g.masterFilter.disconnect();
      g.reverbInput.disconnect();
      g.reverbWet.disconnect();
      g.convolver.disconnect();
    } catch {
      // Ignore Web Audio cleanup errors.
    }
  }

  private computeNextNoteDelay(): number {
    const base = this.lastTargets.noteIntervalSec;
    if (this.mode === 'synth') {
      if (this.synthPhraseLeft <= 0) {
        this.synthPhraseLeft = 1 + Math.floor(this.rng() * 3);
        return Math.max(0.75, base * (1.25 + this.rng() * 0.9));
      }
      this.synthPhraseLeft -= 1;
      return Math.max(0.28, base * (0.45 + this.rng() * 0.35));
    }
    return Math.max(0.7, base * (0.65 + this.rng() * 0.75));
  }

  private applyTargets(targets: MusicTargets): void {
    if (!this.graph) return;
    const now = this.graph.ctx.currentTime;
    try {
      this.graph.musicGain.gain.setTargetAtTime(
        this.suspended ? 0 : targets.masterGain,
        now,
        0.4,
      );
      this.graph.masterFilter.frequency.setTargetAtTime(targets.masterCutoffHz, now, 0.9);
      this.graph.reverbWet.gain.setTargetAtTime(targets.reverbMix, now, 0.9);
    } catch {
      // Ignore Web Audio errors.
    }
  }

  /**
   * Plays a warm, organic note using optional dual-oscillator micro-detune chorus,
   * per-voice lowpass filtering, smooth rounded envelope, stereo panning, and reverb send.
   */
  private playWarmNote(opts: {
    freqHz: number;
    type: OscillatorType;
    peakGain: number;
    attackSec: number;
    durationSec: number;
    filterHz: number;
    delaySec?: number;
    reverbSend?: boolean;
    chorus?: boolean;
    pan?: number;
  }): void {
    if (!this.graph) return;
    const ctx = this.graph.ctx;
    const start = ctx.currentTime + (opts.delaySec ?? 0);

    try {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(Math.max(120, opts.filterHz), start);
      filter.Q.value = 0.7;

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, start);
      env.gain.linearRampToValueAtTime(opts.peakGain, start + opts.attackSec);
      env.gain.exponentialRampToValueAtTime(0.0001, start + opts.durationSec);

      filter.connect(env);

      // Optional gentle stereo panning (melodic voices spread, bass centered)
      let outNode: AudioNode = env;
      if (opts.pan && Math.abs(opts.pan) > 0.01 && typeof ctx.createStereoPanner === 'function') {
        const panner = ctx.createStereoPanner();
        panner.pan.setValueAtTime(clamp(opts.pan, -0.6, 0.6), start);
        env.connect(panner);
        outNode = panner;
      }

      outNode.connect(this.graph.masterFilter);
      if (opts.reverbSend !== false) {
        outNode.connect(this.graph.reverbInput);
      }

      const detune = this.lastTargets.detuneCents;
      const osc1 = ctx.createOscillator();
      osc1.type = opts.type;
      osc1.frequency.setValueAtTime(Math.max(32, opts.freqHz), start);
      osc1.detune.setValueAtTime(opts.chorus ? -detune : 0, start);
      osc1.connect(filter);
      osc1.start(start);
      osc1.stop(start + opts.durationSec + 0.06);

      if (opts.chorus) {
        const osc2 = ctx.createOscillator();
        osc2.type = 'sine';
        osc2.frequency.setValueAtTime(Math.max(32, opts.freqHz), start);
        osc2.detune.setValueAtTime(detune, start);
        const osc2Gain = ctx.createGain();
        osc2Gain.gain.value = 0.65;
        osc2.connect(osc2Gain);
        osc2Gain.connect(filter);
        osc2.start(start);
        osc2.stop(start + opts.durationSec + 0.06);
      }
    } catch {
      // Ignore Web Audio errors.
    }
  }

  private triggerMelodicNote(snapshot: MusicContextSnapshot): void {
    const freq = pickMelodicNoteHz(
      this.currentScale,
      this.chordIndex,
      snapshot.sunProximity,
      snapshot.blackHoleProximity,
      this.rng,
    );
    const vel = 0.78 + this.rng() * 0.3;
    const peak = this.lastTargets.noteGain * vel;
    const pan = (this.rng() * 2 - 1) * 0.42;

    if (this.mode === 'ambient') {
      // Warm soft Rhodes/marimba-like pure sine with gentle chorus
      this.playWarmNote({
        freqHz: freq,
        type: 'sine',
        peakGain: peak,
        attackSec: 0.1,
        durationSec: 3.4 + this.rng() * 1.6,
        filterHz: this.lastTargets.noteFilterHz,
        chorus: true,
        pan,
      });
    } else if (this.mode === 'synth') {
      // Warm muted plucked harp / kalimba
      this.playWarmNote({
        freqHz: freq,
        type: 'triangle',
        peakGain: peak,
        attackSec: 0.035,
        durationSec: 1.3 + this.rng() * 0.8,
        filterHz: this.lastTargets.noteFilterHz * 0.9,
        chorus: true,
        pan,
      });
    } else {
      // Cinematic: soft felt-piano isolated note
      this.playWarmNote({
        freqHz: freq,
        type: 'sine',
        peakGain: peak * 0.9,
        attackSec: 0.14,
        durationSec: 4.0 + this.rng() * 1.6,
        filterHz: this.lastTargets.noteFilterHz * 0.85,
        chorus: true,
        pan,
      });
    }
  }

  private triggerSoftBassNote(snapshot: MusicContextSnapshot): void {
    const chord = getChordForScale(this.currentScale, this.chordIndex);
    // Warm low-end (C2..A2, or down to A1 near the black hole)
    const bassMidi = clamp(
      chord.rootMidi - (snapshot.blackHoleProximity > 0.5 ? 5 : 0),
      33,
      47,
    );
    this.playWarmNote({
      freqHz: midiToHz(bassMidi),
      type: 'sine',
      peakGain: this.lastTargets.bassGain * (0.85 + this.rng() * 0.2),
      attackSec: 0.85,
      durationSec: 4.2 + snapshot.blackHoleProximity * 1.8,
      filterHz: 360 + snapshot.sunProximity * 180,
      reverbSend: false,
      chorus: false,
      pan: 0,
    });
  }

  private triggerRolledChord(snapshot: MusicContextSnapshot): void {
    const chord = getChordForScale(this.currentScale, this.chordIndex);
    const shift = snapshot.blackHoleProximity > 0.5 ? -5 : snapshot.sunProximity > 0.55 ? 5 : 0;
    const strumStep = 0.24 + snapshot.blackHoleProximity * 0.12;

    for (let i = 0; i < chord.voicing.length; i++) {
      const midi = clamp(chord.rootMidi + chord.voicing[i] + shift, 36, 70);
      const isRoot = i === 0;
      const pan = isRoot ? 0 : (i === 1 ? -0.25 : 0.25);
      this.playWarmNote({
        freqHz: midiToHz(midi),
        type: isRoot ? 'sine' : 'triangle',
        peakGain: this.lastTargets.bassGain * (isRoot ? 0.82 : 0.48),
        attackSec: isRoot ? 0.2 : 0.12,
        durationSec: 4.2 + this.rng() * 1.4,
        filterHz: isRoot ? 460 : this.lastTargets.noteFilterHz * 0.78,
        delaySec: i * strumStep,
        reverbSend: true,
        chorus: !isRoot,
        pan,
      });
    }
  }

  private triggerPulse(volume: number): void {
    if (!this.graph) return;
    const ctx = this.graph.ctx;
    const now = ctx.currentTime;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const isSynthCombat = this.mode === 'synth' && this.lastTargets.scaleKind !== 'minor_tense';
      osc.type = 'sine';
      const startHz = isSynthCombat ? 98 : 68;
      const endHz = isSynthCombat ? 52 : 38;
      const dur = isSynthCombat ? 0.24 : 0.36;

      osc.frequency.setValueAtTime(startHz, now);
      osc.frequency.exponentialRampToValueAtTime(endHz, now + dur);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(volume, now + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      osc.connect(gain);
      gain.connect(this.graph.masterFilter);
      osc.start(now);
      osc.stop(now + dur + 0.03);
    } catch {
      // Ignore Web Audio errors.
    }
  }
}
