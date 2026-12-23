import type { PhysicsConfig } from '../simulation/physics';
import { NOOP_AUDIO, type AudioSink } from './audio';
import type { VisualEffectEvent } from './effects';

export type Rng = () => number;

export interface StepContext {
  physics: PhysicsConfig;
  effects: VisualEffectEvent[];
  audio: AudioSink;
  rng: Rng;
}

export function createStepContext(
  physics: PhysicsConfig,
  audio: AudioSink = NOOP_AUDIO,
  effects: VisualEffectEvent[] = [],
  rng: Rng = Math.random,
): StepContext {
  return {
    physics,
    effects,
    audio,
    rng,
  };
}
