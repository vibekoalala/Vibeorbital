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
    description: 'Nappes lentes, éclats cristallins et écho spatial.',
  },
  synth: {
    id: 'synth',
    badge: '🎵B',
    label: 'B — Synth-space adaptatif',
    shortName: 'Synth-space',
    description: 'Base atmosphérique + arpèges et pulsation douce en combat.',
  },
  cinematic: {
    id: 'cinematic',
    badge: '🎵C',
    label: 'C — Cinématique minimaliste',
    shortName: 'Cinématique',
    description: 'Accords organiques profonds, fort contraste soleil / trou noir.',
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
  padGain: number;
  padCutoffHz: number;
  subBassGain: number;
  subBassFreqHz: number;
  atmosphereGain: number;
  atmosphereFreqHz: number;
  detuneCents: number;
  noteIntervalSec: number;
  noteGain: number;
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
  /** Semitone intervals for pad voices [v1, v2, v3]. */
  voicing: readonly [number, number, number];
}

// Harmonic palettes per scale (4 chords each, non-repeating via Markov jumps)
const SCALE_CHORDS: Record<MusicScaleKind, readonly ChordDef[]> = {
  // Luminous cosmic Lydian (D Lydian: D, E, F#, G#, A, B, C#)
  lydian: [
    { rootMidi: 38, voicing: [0, 7, 14] }, // Dsus2
    { rootMidi: 45, voicing: [0, 7, 16] }, // A
    { rootMidi: 47, voicing: [0, 7, 15] }, // Bm
    { rootMidi: 42, voicing: [0, 7, 15] }, // F#m
  ],
  // Balanced Dorian (D Dorian: D, E, F, G, A, B, C)
  dorian: [
    { rootMidi: 38, voicing: [0, 7, 15] }, // Dm
    { rootMidi: 43, voicing: [0, 7, 16] }, // G
    { rootMidi: 45, voicing: [0, 7, 15] }, // Am
    { rootMidi: 41, voicing: [0, 7, 14] }, // Fsus2
  ],
  // Dark Gravitational Phrygian (C Phrygian)
  phrygian: [
    { rootMidi: 36, voicing: [0, 7, 13] }, // C2 + G2 + Db3
    { rootMidi: 37, voicing: [0, 7, 14] }, // Db2 + Ab2 + Eb3
    { rootMidi: 34, voicing: [0, 7, 15] }, // Bb1 + F2 + Db3
    { rootMidi: 36, voicing: [0, 6, 12] }, // C2 + Gb2 + C3 (deep tension)
  ],
  // Critical hull / danger minor (C minor)
  minor_tense: [
    { rootMidi: 36, voicing: [0, 7, 15] }, // Cm
    { rootMidi: 32, voicing: [0, 7, 14] }, // Ab
    { rootMidi: 34, voicing: [0, 7, 15] }, // Bb
    { rootMidi: 31, voicing: [0, 7, 15] }, // Gm
  ],
};

const SCALE_INTERVALS: Record<MusicScaleKind, readonly number[]> = {
  lydian: [0, 2, 4, 6, 7, 9, 11, 12, 14, 16, 19],
  dorian: [0, 2, 3, 5, 7, 9, 10, 12, 14, 15, 19],
  phrygian: [0, 1, 3, 5, 7, 8, 10, 12, 13, 15],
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
  const safeIdx = ((currentIndex % CHORD_TRANSITIONS.length) + CHORD_TRANSITIONS.length) % CHORD_TRANSITIONS.length;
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
  // Bias register upward near suns (+12..+24), lower near black hole (+12)
  const octaveOffset =
    blackHoleProximity > 0.55 ? 12 : sunProximity > 0.45 && rng() > 0.35 ? 24 : 12 + (rng() > 0.5 ? 12 : 0);
  const idx = Math.floor(clamp(rng(), 0, 0.999999) * scale.length);
  const midi = chord.rootMidi + octaveOffset + scale[idx];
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
      padGain: 0,
      padCutoffHz: 400,
      subBassGain: 0,
      subBassFreqHz: 48,
      atmosphereGain: 0,
      atmosphereFreqHz: 600,
      detuneCents: 0,
      noteIntervalSec: 4,
      noteGain: 0,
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

  // Determine harmonic scale based on situation priority
  let scaleKind: MusicScaleKind = 'lydian';
  if (lowHullDanger > 0.15) {
    scaleKind = 'minor_tense';
  } else if (bh > 0.42) {
    scaleKind = 'phrygian';
  } else if (combat > 0.38 || shieldDown > 0) {
    scaleKind = 'dorian';
  }

  // Base master gain (kept light so SFX always stay clear)
  let masterGain = mode === 'cinematic' ? 0.145 : mode === 'synth' ? 0.13 : 0.125;
  if (snapshot.inHomeScreen) {
    masterGain *= 0.78;
  } else if (snapshot.docked) {
    masterGain *= 0.65;
  }
  if (snapshot.paused) {
    masterGain *= 0.4;
  }
  if (snapshot.gameOver) {
    masterGain *= 0.35;
  }

  // Filter cutoff: warm & open near suns, darker near black hole / docked / low shield
  const baseCutoff = mode === 'cinematic' ? 540 : mode === 'synth' ? 620 : 460;
  let padCutoffHz =
    baseCutoff +
    sun * (mode === 'cinematic' ? 780 : 620) -
    bh * 240 -
    shieldDown * 90 -
    (snapshot.docked ? 160 : 0);
  padCutoffHz = clamp(padCutoffHz, 160, 1800);

  // Pad gain
  const padGain = mode === 'cinematic' ? 0.42 : mode === 'synth' ? 0.28 : 0.34;

  // Sub-bass: deep rumble rising near the central black hole
  const subBase = mode === 'cinematic' ? 0.11 : 0.03;
  const subBassGain = clamp(
    subBase + bh * (mode === 'cinematic' ? 0.34 : 0.26) + lowHullDanger * 0.08,
    0,
    0.45,
  );
  const subBassFreqHz = clamp(54 - bh * 16 - lowHullDanger * 4, 34, 60);

  // Atmosphere (filtered cosmic wind / solar shimmer)
  const atmosphereGain = clamp(0.02 + sun * 0.055 + bh * 0.025, 0.01, 0.095);
  const atmosphereFreqHz = clamp(520 + sun * 1550 - bh * 260, 220, 2400);

  // Subtle gravitational detune near black hole
  const detuneCents = bh * (mode === 'cinematic' ? 18 : 13) + lowHullDanger * 6;

  // Melodic note interval & level
  let noteIntervalSec: number;
  let noteGain: number;
  if (mode === 'ambient') {
    // Slow & sparse; stretches further near black hole (time dilation)
    noteIntervalSec = clamp(3.0 + bh * 1.8 - sun * 0.55 - combat * 0.35, 1.8, 5.2);
    noteGain = 0.22 + sun * 0.06;
  } else if (mode === 'synth') {
    // Responsive arpeggio that accelerates during combat
    noteIntervalSec = clamp(1.85 - combat * 1.15 + bh * 0.7 - lowHullDanger * 0.25, 0.48, 2.8);
    noteGain = 0.21 + combat * 0.09;
  } else {
    // Cinematic: deliberate, expressive swells
    noteIntervalSec = clamp(3.8 + bh * 1.6 - sun * 0.5, 2.4, 5.8);
    noteGain = 0.24 + sun * 0.05;
  }

  // Low pulse: heartbeat when hull is critical, or soft synth bass pulse in Mode B during combat
  let pulseGain = 0;
  let pulseIntervalSec = 1.2;
  if (lowHullDanger > 0.1 && !snapshot.docked && !snapshot.inHomeScreen && !snapshot.gameOver) {
    pulseGain = 0.14 + lowHullDanger * 0.16;
    pulseIntervalSec = clamp(1.05 - lowHullDanger * 0.35, 0.62, 1.1);
  } else if (mode === 'synth' && combat > 0.22 && !snapshot.docked && !snapshot.inHomeScreen) {
    pulseGain = clamp((combat - 0.15) * 0.22, 0, 0.2);
    pulseIntervalSec = clamp(0.75 - combat * 0.25, 0.42, 0.8);
  }

  return {
    masterGain,
    padGain,
    padCutoffHz,
    subBassGain,
    subBassFreqHz,
    atmosphereGain,
    atmosphereFreqHz,
    detuneCents,
    noteIntervalSec,
    noteGain,
    pulseGain,
    pulseIntervalSec,
    scaleKind,
  };
}

interface MusicGraph {
  ctx: AudioContext;
  musicGain: GainNode;
  padOscs: [OscillatorNode, OscillatorNode, OscillatorNode];
  padFilter: BiquadFilterNode;
  padGain: GainNode;
  padLfo: OscillatorNode;
  padLfoGain: GainNode;
  subOsc: OscillatorNode;
  subGain: GainNode;
  atmoSource: AudioBufferSourceNode | null;
  atmoFilter: BiquadFilterNode;
  atmoGain: GainNode;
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
  private noteTimer = 1.2;
  private pulseTimer = 0.6;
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
    if (changed && this.graph) {
      this.applyModeWaveforms();
      // Gently refresh chord on mode switch for immediate audible feedback
      this.applyChordFrequencies(this.currentScale, this.chordIndex, 0.45);
      this.noteTimer = Math.min(this.noteTimer, 0.5);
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
      musicGain.gain.setValueAtTime(0.0001, now);
      musicGain.connect(ctx.destination);

      // Stereo-ish ping-pong echo bus (lightweight alternative to ConvolverNode)
      const echoInput = ctx.createGain();
      echoInput.gain.value = 0.55;
      const delayL = ctx.createDelay(1.5);
      delayL.delayTime.value = 0.37;
      const delayR = ctx.createDelay(1.5);
      delayR.delayTime.value = 0.53;
      const feedbackL = ctx.createGain();
      feedbackL.gain.value = 0.32;
      const feedbackR = ctx.createGain();
      feedbackR.gain.value = 0.28;
      const echoFilter = ctx.createBiquadFilter();
      echoFilter.type = 'lowpass';
      echoFilter.frequency.value = 2100;
      const echoOutput = ctx.createGain();
      echoOutput.gain.value = 0.42;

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

      // Harmonic Pad Bus (3 persistent voices)
      const padFilter = ctx.createBiquadFilter();
      padFilter.type = 'lowpass';
      padFilter.frequency.setValueAtTime(480, now);
      padFilter.Q.value = 0.7;

      const padGain = ctx.createGain();
      padGain.gain.setValueAtTime(0.3, now);
      padFilter.connect(padGain);
      padGain.connect(musicGain);
      padGain.connect(echoInput);

      // Subtle slow LFO breathing on pad filter
      const padLfo = ctx.createOscillator();
      padLfo.type = 'sine';
      padLfo.frequency.value = 0.09;
      const padLfoGain = ctx.createGain();
      padLfoGain.gain.value = 70;
      padLfo.connect(padLfoGain);
      padLfoGain.connect(padFilter.frequency);

      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const osc3 = ctx.createOscillator();
      osc1.connect(padFilter);
      osc2.connect(padFilter);
      osc3.connect(padFilter);

      // Sub-bass drone (black hole proximity)
      const subOsc = ctx.createOscillator();
      subOsc.type = 'sine';
      subOsc.frequency.setValueAtTime(48, now);
      const subGain = ctx.createGain();
      subGain.gain.setValueAtTime(0.02, now);
      subOsc.connect(subGain);
      subGain.connect(musicGain);

      // Filtered atmospheric noise (solar wind / void texture)
      const atmoFilter = ctx.createBiquadFilter();
      atmoFilter.type = 'bandpass';
      atmoFilter.frequency.setValueAtTime(600, now);
      atmoFilter.Q.value = 1.4;
      const atmoGain = ctx.createGain();
      atmoGain.gain.setValueAtTime(0.02, now);
      atmoFilter.connect(atmoGain);
      atmoGain.connect(musicGain);

      let atmoSource: AudioBufferSourceNode | null = null;
      const noiseBuf = this.audioProvider.getNoiseBuffer();
      if (noiseBuf) {
        atmoSource = ctx.createBufferSource();
        atmoSource.buffer = noiseBuf;
        atmoSource.loop = true;
        atmoSource.connect(atmoFilter);
        atmoSource.start(now);
      }

      osc1.start(now);
      osc2.start(now);
      osc3.start(now);
      padLfo.start(now);
      subOsc.start(now);

      this.graph = {
        ctx,
        musicGain,
        padOscs: [osc1, osc2, osc3],
        padFilter,
        padGain,
        padLfo,
        padLfoGain,
        subOsc,
        subGain,
        atmoSource,
        atmoFilter,
        atmoGain,
        echoInput,
        delayL,
        delayR,
        feedbackL,
        feedbackR,
        echoFilter,
        echoOutput,
      };

      this.applyModeWaveforms();
      this.applyChordFrequencies(this.currentScale, this.chordIndex, 0.05);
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

    // Throttle smooth parameter updates (~5 Hz)
    this.paramUpdateElapsed += safeDt;
    if (this.paramUpdateElapsed >= 0.2) {
      this.paramUpdateElapsed = 0;
      const targets = computeMusicTargets(this.mode, snapshot);
      const scaleChanged = targets.scaleKind !== this.currentScale;
      this.currentScale = targets.scaleKind;
      this.lastTargets = targets;
      this.applyTargets(targets);
      if (scaleChanged) {
        this.applyChordFrequencies(this.currentScale, this.chordIndex, 1.8);
      }
    }

    // Don't spawn new melodic/pulse events while paused
    if (snapshot.paused) {
      return;
    }

    // Chord progression (Markov, never repeats identically)
    this.chordTimer += safeDt;
    if (this.chordTimer >= this.nextChordDuration) {
      this.chordTimer = 0;
      this.nextChordDuration = 10 + this.rng() * 8;
      this.chordIndex = pickNextChordIndex(this.chordIndex, this.rng);
      this.applyChordFrequencies(this.currentScale, this.chordIndex, 2.0);
    }

    // Generative melodic voice
    this.noteTimer -= safeDt;
    if (this.noteTimer <= 0) {
      const baseInterval = this.lastTargets.noteIntervalSec;
      const jitter = this.mode === 'synth' ? 0.75 + this.rng() * 0.5 : 0.65 + this.rng() * 0.75;
      this.noteTimer = Math.max(0.35, baseInterval * jitter);
      this.triggerMelodicNote(snapshot);
    }

    // Optional low pulse (critical hull heartbeat or synth combat pulse)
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
      for (const osc of g.padOscs) {
        osc.stop();
        osc.disconnect();
      }
      g.padLfo.stop();
      g.padLfo.disconnect();
      g.subOsc.stop();
      g.subOsc.disconnect();
      if (g.atmoSource) {
        g.atmoSource.stop();
        g.atmoSource.disconnect();
      }
      g.musicGain.disconnect();
    } catch {
      // Ignore Web Audio cleanup errors.
    }
  }

  private applyModeWaveforms(): void {
    if (!this.graph) return;
    const [osc1, osc2, osc3] = this.graph.padOscs;
    if (this.mode === 'ambient') {
      osc1.type = 'sine';
      osc2.type = 'triangle';
      osc3.type = 'sine';
      this.graph.padLfo.frequency.value = 0.07;
      this.graph.padLfoGain.gain.value = 60;
      this.graph.echoOutput.gain.value = 0.48;
    } else if (this.mode === 'synth') {
      osc1.type = 'triangle';
      osc2.type = 'sawtooth';
      osc3.type = 'sine';
      this.graph.padLfo.frequency.value = 0.14;
      this.graph.padLfoGain.gain.value = 95;
      this.graph.echoOutput.gain.value = 0.36;
    } else if (this.mode === 'cinematic') {
      osc1.type = 'triangle';
      osc2.type = 'triangle';
      osc3.type = 'sine';
      this.graph.padLfo.frequency.value = 0.05;
      this.graph.padLfoGain.gain.value = 110;
      this.graph.echoOutput.gain.value = 0.52;
    }
  }

  private applyChordFrequencies(
    scaleKind: MusicScaleKind,
    chordIndex: number,
    glideSec: number,
  ): void {
    if (!this.graph) return;
    const chord = getChordForScale(scaleKind, chordIndex);
    const now = this.graph.ctx.currentTime;
    const [osc1, osc2, osc3] = this.graph.padOscs;
    const f1 = midiToHz(chord.rootMidi + chord.voicing[0]);
    const f2 = midiToHz(chord.rootMidi + chord.voicing[1]);
    const f3 = midiToHz(chord.rootMidi + chord.voicing[2]);
    try {
      osc1.frequency.setTargetAtTime(f1, now, glideSec);
      osc2.frequency.setTargetAtTime(f2, now, glideSec);
      osc3.frequency.setTargetAtTime(f3, now, glideSec);
    } catch {
      // Ignore Web Audio errors.
    }
  }

  private applyTargets(targets: MusicTargets): void {
    if (!this.graph) return;
    const now = this.graph.ctx.currentTime;
    const tc = 0.9;
    try {
      this.graph.musicGain.gain.setTargetAtTime(
        this.suspended ? 0 : targets.masterGain,
        now,
        0.5,
      );
      this.graph.padGain.gain.setTargetAtTime(targets.padGain, now, tc);
      this.graph.padFilter.frequency.setTargetAtTime(targets.padCutoffHz, now, tc);
      this.graph.subGain.gain.setTargetAtTime(targets.subBassGain, now, tc);
      this.graph.subOsc.frequency.setTargetAtTime(targets.subBassFreqHz, now, 1.2);
      this.graph.atmoGain.gain.setTargetAtTime(targets.atmosphereGain, now, tc);
      this.graph.atmoFilter.frequency.setTargetAtTime(targets.atmosphereFreqHz, now, tc);

      // Gentle spread + gravitational detune
      const detune = targets.detuneCents;
      this.graph.padOscs[0].detune.setTargetAtTime(-4 - detune * 0.5, now, tc);
      this.graph.padOscs[1].detune.setTargetAtTime(5 + detune, now, tc);
      this.graph.padOscs[2].detune.setTargetAtTime(-3 - detune * 0.7, now, tc);
    } catch {
      // Ignore Web Audio errors.
    }
  }

  private triggerMelodicNote(snapshot: MusicContextSnapshot): void {
    if (!this.graph) return;
    const ctx = this.graph.ctx;
    const now = ctx.currentTime;
    const freq = pickMelodicNoteHz(
      this.currentScale,
      this.chordIndex,
      snapshot.sunProximity,
      snapshot.blackHoleProximity,
      this.rng,
    );

    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';

      let attack = 0.08;
      let duration = 2.6;
      if (this.mode === 'ambient') {
        osc.type = 'sine';
        filter.frequency.value = 1800 + snapshot.sunProximity * 1400;
        attack = 0.12;
        duration = 2.8 + this.rng() * 1.4;
      } else if (this.mode === 'synth') {
        osc.type = 'triangle';
        filter.frequency.value = 1200 + snapshot.combatIntensity * 1200 + snapshot.sunProximity * 800;
        attack = 0.018;
        duration = 0.85 + this.rng() * 0.65;
      } else {
        // cinematic warm swell
        osc.type = 'triangle';
        filter.frequency.value = 1000 + snapshot.sunProximity * 1100;
        attack = 0.45;
        duration = 3.2 + this.rng() * 1.5;
      }

      osc.frequency.setValueAtTime(freq, now);
      if (this.lastTargets.detuneCents > 1) {
        osc.detune.setValueAtTime((this.rng() * 2 - 1) * this.lastTargets.detuneCents, now);
      }

      const peak = this.lastTargets.noteGain * (0.75 + this.rng() * 0.35);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(peak, now + attack);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.graph.musicGain);
      gain.connect(this.graph.echoInput);

      osc.start(now);
      osc.stop(now + duration + 0.05);
    } catch {
      // Ignore Web Audio errors.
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
      const dur = isSynthCombat ? 0.24 : 0.36;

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
