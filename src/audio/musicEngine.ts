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
    description: 'Notes cristallines éparses, basses rondes ponctuelles et écho spatial.',
  },
  synth: {
    id: 'synth',
    badge: '🎵B',
    label: 'B — Synth-space adaptatif',
    shortName: 'Synth-space',
    description: 'Arpèges légers en phrases et pulsation douce en combat.',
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
  echoCutoffHz: number;
  echoFeedback: number;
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
  /** MIDI root note (around C2..A2). */
  rootMidi: number;
  /** Consonant semitone intervals for arpeggiated / rolled notes. */
  voicing: readonly [number, number, number];
}

// Consonant harmonic palettes per scale (4 chords each, non-repeating via Markov jumps)
const SCALE_CHORDS: Record<MusicScaleKind, readonly ChordDef[]> = {
  // Luminous cosmic Lydian / major pentatonic feel (D)
  lydian: [
    { rootMidi: 50, voicing: [0, 7, 14] }, // Dsus2
    { rootMidi: 45, voicing: [0, 7, 16] }, // A major
    { rootMidi: 47, voicing: [0, 7, 15] }, // Bm7 feel
    { rootMidi: 43, voicing: [0, 7, 14] }, // Gsus2
  ],
  // Balanced Dorian (Dm)
  dorian: [
    { rootMidi: 50, voicing: [0, 7, 15] }, // Dm
    { rootMidi: 43, voicing: [0, 7, 16] }, // G
    { rootMidi: 45, voicing: [0, 7, 15] }, // Am
    { rootMidi: 48, voicing: [0, 7, 14] }, // Csus2
  ],
  // Deep Gravitational Dark Minor (C)
  phrygian: [
    { rootMidi: 36, voicing: [0, 7, 15] }, // Cm deep
    { rootMidi: 41, voicing: [0, 7, 15] }, // Fm
    { rootMidi: 34, voicing: [0, 7, 14] }, // Bbsus2
    { rootMidi: 39, voicing: [0, 7, 14] }, // Ebsus2
  ],
  // Critical hull / danger minor (Cm)
  minor_tense: [
    { rootMidi: 48, voicing: [0, 7, 15] }, // Cm
    { rootMidi: 44, voicing: [0, 7, 14] }, // Absus2
    { rootMidi: 46, voicing: [0, 7, 15] }, // Bbm
    { rootMidi: 43, voicing: [0, 7, 15] }, // Gm
  ],
};

// Consonant melodic intervals above chord root
const SCALE_INTERVALS: Record<MusicScaleKind, readonly number[]> = {
  lydian: [0, 2, 4, 7, 9, 11, 12, 14, 16, 19],
  dorian: [0, 2, 3, 5, 7, 9, 10, 12, 14, 15, 19],
  phrygian: [0, 3, 5, 7, 8, 10, 12, 15, 17],
  minor_tense: [0, 2, 3, 5, 7, 8, 10, 12, 15],
};

// Markov transition table avoiding immediate repetition and rigid 1-2-3-4 loops
const CHORD_TRANSITIONS: readonly (readonly number[])[] = [
  [1, 2, 3],
  [0, 2, 3],
  [0, 1, 3],
  [0, 1, 2],
];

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
  // Shift register upward near suns, downward near black hole
  const octaveOffset =
    blackHoleProximity > 0.55
      ? 12
      : sunProximity > 0.45 && rng() > 0.35
        ? 24
        : 12 + (rng() > 0.55 ? 12 : 0);
  const idx = Math.floor(clamp(rng(), 0, 0.999999) * scale.length);
  const midi = clamp(chord.rootMidi + octaveOffset + scale[idx], 45, 92);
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
      echoCutoffHz: 1400,
      echoFeedback: 0.28,
      noteFilterHz: 1600,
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

  // Harmonic scale chosen by situational priority
  let scaleKind: MusicScaleKind = 'lydian';
  if (lowHullDanger > 0.15) {
    scaleKind = 'minor_tense';
  } else if (bh > 0.42) {
    scaleKind = 'phrygian';
  } else if (combat > 0.38 || shieldDown > 0) {
    scaleKind = 'dorian';
  }

  // Gentle master level (leaves SFX crisp and clear)
  let masterGain = mode === 'cinematic' ? 0.21 : mode === 'synth' ? 0.19 : 0.2;
  if (snapshot.inHomeScreen) {
    masterGain *= 0.82;
  } else if (snapshot.docked) {
    masterGain *= 0.7;
  }
  if (snapshot.paused) {
    masterGain *= 0.35;
  }
  if (snapshot.gameOver) {
    masterGain *= 0.3;
  }

  // Tone brightness & echo color: brighter near suns, darker/deeper near black hole or docked
  const noteFilterHz = clamp(
    1450 + sun * 1400 - bh * 620 - shieldDown * 220 - (snapshot.docked ? 350 : 0),
    550,
    3200,
  );
  const echoCutoffHz = clamp(
    1500 + sun * 1000 - bh * 550 - (snapshot.docked ? 300 : 0),
    700,
    2800,
  );
  const echoFeedback = clamp(
    (mode === 'synth' ? 0.28 : 0.36) + bh * 0.1 - combat * 0.06,
    0.2,
    0.48,
  );

  // Very subtle gravitational pitch drift near black hole (kept musical)
  const detuneCents = bh * 9 + lowHullDanger * 4;

  // Melodic note cadence & level
  let noteIntervalSec: number;
  let noteGain: number;
  let bassIntervalSec: number;
  let bassGain: number;

  if (mode === 'ambient') {
    // Sparse crystalline notes + occasional soft round bass note
    noteIntervalSec = clamp(2.1 + bh * 1.4 - sun * 0.55 - combat * 0.25, 1.2, 3.9);
    noteGain = 0.34 + sun * 0.08;
    bassIntervalSec = clamp(6.8 + bh * 1.6 - sun * 0.8, 4.8, 9.2);
    bassGain = 0.2 + bh * 0.14;
  } else if (mode === 'synth') {
    // Light arpeggio phrases accelerating gently in combat
    noteIntervalSec = clamp(1.35 - combat * 0.78 + bh * 0.55 - sun * 0.18, 0.38, 2.1);
    noteGain = 0.3 + combat * 0.09;
    bassIntervalSec = clamp(4.8 - combat * 1.6 + bh * 1.0, 2.8, 6.4);
    bassGain = 0.18 + bh * 0.12 + combat * 0.06;
  } else {
    // Cinematic: rolled felt-piano chords + expressive isolated notes
    noteIntervalSec = clamp(2.7 + bh * 1.4 - sun * 0.5, 1.8, 4.5);
    noteGain = 0.32 + sun * 0.07;
    bassIntervalSec = clamp(5.2 + bh * 1.8 - sun * 0.7, 3.8, 7.6);
    bassGain = 0.28 + bh * 0.14;
  }

  // Soft detached low pulse: heartbeat on critical hull or subtle bass pulse in Mode B combat
  let pulseGain = 0;
  let pulseIntervalSec = 1.2;
  if (lowHullDanger > 0.1 && !snapshot.docked && !snapshot.inHomeScreen && !snapshot.gameOver) {
    pulseGain = 0.14 + lowHullDanger * 0.16;
    pulseIntervalSec = clamp(1.05 - lowHullDanger * 0.35, 0.62, 1.1);
  } else if (mode === 'synth' && combat > 0.22 && !snapshot.docked && !snapshot.inHomeScreen) {
    pulseGain = clamp((combat - 0.15) * 0.2, 0, 0.18);
    pulseIntervalSec = clamp(0.76 - combat * 0.26, 0.42, 0.8);
  }

  return {
    masterGain,
    echoCutoffHz,
    echoFeedback,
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

interface MusicGraph {
  ctx: AudioContext;
  musicGain: GainNode;
  echoInput: GainNode;
  delayL: DelayNode;
  delayR: DelayNode;
  feedbackL: GainNode;
  feedbackR: GainNode;
  echoFilter: BiquadFilterNode;
  echoOutput: GainNode;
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
  private bassTimer = 1.6;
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
      // Trigger a fresh note soon so switching modes gives immediate feedback
      this.noteTimer = Math.min(this.noteTimer, 0.25);
      this.bassTimer = Math.min(this.bassTimer, 0.7);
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

      // Lightweight ping-pong cosmic echo bus (zero continuous oscillators or drone)
      const echoInput = ctx.createGain();
      echoInput.gain.value = 0.6;
      const delayL = ctx.createDelay(1.5);
      delayL.delayTime.value = 0.38;
      const delayR = ctx.createDelay(1.5);
      delayR.delayTime.value = 0.57;
      const feedbackL = ctx.createGain();
      feedbackL.gain.value = 0.34;
      const feedbackR = ctx.createGain();
      feedbackR.gain.value = 0.3;
      const echoFilter = ctx.createBiquadFilter();
      echoFilter.type = 'lowpass';
      echoFilter.frequency.setValueAtTime(1600, now);
      const echoOutput = ctx.createGain();
      echoOutput.gain.value = 0.48;

      echoInput.connect(delayL);
      echoInput.connect(delayR);
      delayL.connect(echoFilter);
      delayR.connect(echoFilter);
      echoFilter.connect(echoOutput);
      echoOutput.connect(musicGain);

      delayL.connect(feedbackL);
      feedbackL.connect(delayR);
      delayR.connect(feedbackR);
      feedbackR.connect(delayL);

      this.graph = {
        ctx,
        musicGain,
        echoInput,
        delayL,
        delayR,
        feedbackL,
        feedbackR,
        echoFilter,
        echoOutput,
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

    // Throttle smooth bus parameter updates (~5 Hz)
    this.paramUpdateElapsed += safeDt;
    if (this.paramUpdateElapsed >= 0.2) {
      this.paramUpdateElapsed = 0;
      const targets = computeMusicTargets(this.mode, snapshot);
      this.currentScale = targets.scaleKind;
      this.lastTargets = targets;
      this.applyTargets(targets);
    }

    // Do not spawn new notes while paused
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

    // Primary melodic note voice
    this.noteTimer -= safeDt;
    if (this.noteTimer <= 0) {
      this.triggerMelodicNote(snapshot);
      this.noteTimer = this.computeNextNoteDelay();
    }

    // Soft grounded bass note (Mode A/B) or rolled felt-piano chord (Mode C)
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
      g.echoInput.disconnect();
      g.echoOutput.disconnect();
    } catch {
      // Ignore Web Audio cleanup errors.
    }
  }

  private computeNextNoteDelay(): number {
    const base = this.lastTargets.noteIntervalSec;
    if (this.mode === 'synth') {
      // Short 2-4 note arpeggio phrases separated by calm breathing pauses
      if (this.synthPhraseLeft <= 0) {
        this.synthPhraseLeft = 1 + Math.floor(this.rng() * 3);
        return Math.max(0.7, base * (1.25 + this.rng() * 0.9));
      }
      this.synthPhraseLeft -= 1;
      return Math.max(0.24, base * (0.45 + this.rng() * 0.35));
    }
    return Math.max(0.65, base * (0.65 + this.rng() * 0.75));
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
      this.graph.echoFilter.frequency.setTargetAtTime(targets.echoCutoffHz, now, 0.9);
      this.graph.feedbackL.gain.setTargetAtTime(targets.echoFeedback, now, 0.9);
      this.graph.feedbackR.gain.setTargetAtTime(targets.echoFeedback * 0.88, now, 0.9);
    } catch {
      // Ignore Web Audio errors.
    }
  }

  private playEnvelopedNote(opts: {
    freqHz: number;
    type: OscillatorType;
    peakGain: number;
    attackSec: number;
    durationSec: number;
    filterHz: number;
    delaySec?: number;
    echoSend?: number;
    shimmerRatio?: number;
  }): void {
    if (!this.graph) return;
    const ctx = this.graph.ctx;
    const start = ctx.currentTime + (opts.delaySec ?? 0);

    try {
      const osc = ctx.createOscillator();
      osc.type = opts.type;
      osc.frequency.setValueAtTime(Math.max(28, opts.freqHz), start);
      if (this.lastTargets.detuneCents > 0.5) {
        osc.detune.setValueAtTime((this.rng() * 2 - 1) * this.lastTargets.detuneCents, start);
      }

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(Math.max(120, opts.filterHz), start);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, start);
      env.gain.linearRampToValueAtTime(opts.peakGain, start + opts.attackSec);
      env.gain.exponentialRampToValueAtTime(0.0001, start + opts.durationSec);

      osc.connect(filter);
      filter.connect(env);
      env.connect(this.graph.musicGain);

      if ((opts.echoSend ?? 1) > 0) {
        env.connect(this.graph.echoInput);
      }

      osc.start(start);
      osc.stop(start + opts.durationSec + 0.06);

      // Optional gentle bell overtone (pure sine at octave or fifth, very quiet)
      if (opts.shimmerRatio && opts.shimmerRatio > 0) {
        const over = ctx.createOscillator();
        const overGain = ctx.createGain();
        over.type = 'sine';
        over.frequency.setValueAtTime(opts.freqHz * 2, start);
        const overPeak = opts.peakGain * opts.shimmerRatio;
        const overDur = opts.durationSec * 0.65;
        overGain.gain.setValueAtTime(0.0001, start);
        overGain.gain.linearRampToValueAtTime(overPeak, start + opts.attackSec * 0.8);
        overGain.gain.exponentialRampToValueAtTime(0.0001, start + overDur);
        over.connect(overGain);
        overGain.connect(this.graph.musicGain);
        overGain.connect(this.graph.echoInput);
        over.start(start);
        over.stop(start + overDur + 0.05);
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
    const vel = 0.75 + this.rng() * 0.35;
    const peak = this.lastTargets.noteGain * vel;

    if (this.mode === 'ambient') {
      // Crystalline space bell: pure sine + gentle sun-reactive octave shimmer
      this.playEnvelopedNote({
        freqHz: freq,
        type: 'sine',
        peakGain: peak,
        attackSec: 0.07,
        durationSec: 2.8 + this.rng() * 1.5,
        filterHz: this.lastTargets.noteFilterHz,
        shimmerRatio: 0.14 + snapshot.sunProximity * 0.14,
      });
    } else if (this.mode === 'synth') {
      // Soft plucked kalimba / electric harp tone
      this.playEnvelopedNote({
        freqHz: freq,
        type: 'triangle',
        peakGain: peak,
        attackSec: 0.015,
        durationSec: 0.95 + this.rng() * 0.65,
        filterHz: this.lastTargets.noteFilterHz * 0.95,
        shimmerRatio: 0.08 + snapshot.sunProximity * 0.1,
      });
    } else {
      // Cinematic: soft expressive high/mid note
      this.playEnvelopedNote({
        freqHz: freq,
        type: 'sine',
        peakGain: peak * 0.9,
        attackSec: 0.1,
        durationSec: 3.4 + this.rng() * 1.5,
        filterHz: this.lastTargets.noteFilterHz * 0.85,
        shimmerRatio: 0.1 + snapshot.sunProximity * 0.12,
      });
    }
  }

  private triggerSoftBassNote(snapshot: MusicContextSnapshot): void {
    const chord = getChordForScale(this.currentScale, this.chordIndex);
    // Drop an octave deeper when approaching the central black hole
    const bassMidi = clamp(
      chord.rootMidi - (snapshot.blackHoleProximity > 0.45 ? 12 : 0),
      28,
      52,
    );
    this.playEnvelopedNote({
      freqHz: midiToHz(bassMidi),
      type: 'sine',
      peakGain: this.lastTargets.bassGain * (0.85 + this.rng() * 0.25),
      attackSec: 0.65,
      durationSec: 3.8 + snapshot.blackHoleProximity * 1.8,
      filterHz: 420 + snapshot.sunProximity * 260,
      echoSend: 0,
    });
  }

  private triggerRolledChord(snapshot: MusicContextSnapshot): void {
    const chord = getChordForScale(this.currentScale, this.chordIndex);
    const octaveShift = snapshot.blackHoleProximity > 0.5 ? -12 : snapshot.sunProximity > 0.5 ? 12 : 0;
    const baseMidi = clamp(chord.rootMidi + octaveShift, 31, 64);
    const strumStep = 0.22 + snapshot.blackHoleProximity * 0.12;

    for (let i = 0; i < chord.voicing.length; i++) {
      const midi = clamp(baseMidi + chord.voicing[i], 31, 84);
      const isRoot = i === 0;
      this.playEnvelopedNote({
        freqHz: midiToHz(midi),
        type: isRoot ? 'sine' : 'triangle',
        peakGain: this.lastTargets.bassGain * (isRoot ? 0.85 : 0.55),
        attackSec: isRoot ? 0.14 : 0.08,
        durationSec: 3.6 + this.rng() * 1.4,
        filterHz: isRoot ? 550 : this.lastTargets.noteFilterHz * 0.72,
        delaySec: i * strumStep,
        echoSend: isRoot ? 0 : 1,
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
      osc.type = isSynthCombat ? 'triangle' : 'sine';
      const startHz = isSynthCombat ? 110 : 72;
      const endHz = isSynthCombat ? 55 : 40;
      const dur = isSynthCombat ? 0.22 : 0.34;

      osc.frequency.setValueAtTime(startHz, now);
      osc.frequency.exponentialRampToValueAtTime(endHz, now + dur);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(volume, now + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      osc.connect(gain);
      gain.connect(this.graph.musicGain);
      osc.start(now);
      osc.stop(now + dur + 0.03);
    } catch {
      // Ignore Web Audio errors.
    }
  }
}
