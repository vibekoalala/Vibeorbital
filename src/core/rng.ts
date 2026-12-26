import type { Rng } from './context';

function hashString32(input: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/**
 * Normalizes a numeric or string seed into an unsigned 32-bit integer.
 */
export function normalizeSeed(seed: number | string): number {
  if (typeof seed === 'string') {
    return hashString32(seed);
  }
  if (!Number.isFinite(seed)) {
    return 0;
  }
  if (Number.isInteger(seed)) {
    return seed >>> 0;
  }
  return hashString32(String(seed));
}

/**
 * Serializable Mulberry32 pseudo-random number generator with deterministic stream forking.
 */
export class SeededRng {
  private state: number;

  constructor(seed: number | string) {
    this.state = normalizeSeed(seed);
    this.next = this.next.bind(this);
  }

  /**
   * Returns a pseudo-random floating-point number in [0, 1[.
   */
  next(): number {
    const s = (this.state + 0x6d2b79f5) >>> 0;
    this.state = s;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  }

  /**
   * Returns the internal uint32 PRNG state for snapshot serialization.
   */
  getState(): number {
    return this.state;
  }

  /**
   * Restores the internal uint32 PRNG state from a previously saved snapshot.
   */
  setState(state: number): void {
    if (!Number.isFinite(state)) {
      throw new RangeError('SeededRng state must be a finite number');
    }
    this.state = state >>> 0;
  }

  /**
   * Deterministically derives an independent child RNG stream without mutating this parent state.
   */
  fork(label: string): SeededRng {
    let h = (this.state ^ 0x9e3779b9) >>> 0;
    h = Math.imul(h ^ hashString32(label), 0x85ebca6b);
    h ^= h >>> 13;
    h = Math.imul(h, 0xc2b2ae35);
    h ^= h >>> 16;
    return new SeededRng(h >>> 0);
  }
}

export function createSeededRng(seed: number | string): Rng {
  return new SeededRng(seed).next;
}

/**
 * Parses an optional URL/CLI seed string into a safe integer (when purely integer)
 * or a trimmed string seed. Returns null when empty or missing.
 */
export function parseSeedParam(raw: string | null | undefined): number | string | null {
  if (raw == null) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^-?\d+$/.test(trimmed)) {
    const asNum = Number(trimmed);
    if (Number.isSafeInteger(asNum)) {
      return asNum;
    }
  }
  return trimmed;
}
