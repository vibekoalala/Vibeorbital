import type { StorageLike } from '../game/metaProfile';
import { DIFFICULTY_ORDER, SHIP_CLASS_ORDER } from '../game/rogueliteConfig';
import {
  deserializeWorldSnapshot,
  serializeWorldSnapshot,
  WORLD_SNAPSHOT_VERSION,
  type DeserializedWorldSnapshot,
  type WorldSnapshot,
  type WorldSnapshotInput,
} from '../game/snapshot';
import type { DifficultyId, GameState, ShipClassId } from '../game/types';

export const ACTIVE_RUN_STORAGE_KEY = 'vibeorbital_active_run_v1';
export const ACTIVE_RUN_SAVE_ENVELOPE_VERSION = 1;
export const AUTOSAVE_INTERVAL_SEC = 25;
export const AUTOSAVE_BIG_XP_THRESHOLD = 45;
export const AUTOSAVE_MIN_COOLDOWN_SEC = 1.5;

export interface RunSaveStorage extends StorageLike {
  removeItem(key: string): void;
}

export interface SavedRunSummary {
  shipClass: ShipClassId;
  difficulty: DifficultyId;
  level: number;
  score: number;
  survivalTimeSec: number;
  waveCount: number;
  debris: number;
  dockedStationName: string | null;
  invincible: boolean;
  savedAt: number;
}

export interface ActiveRunSaveEnvelope {
  envelopeVersion: number;
  savedAt: number;
  summary: SavedRunSummary;
  snapshot: WorldSnapshot;
}

export interface LoadedActiveRun {
  summary: SavedRunSummary;
  snapshot: DeserializedWorldSnapshot;
}

export type AutosaveTriggerReason = 'interval' | 'level_up' | 'xp_gain';

export interface RunAutosaveTrackerOptions {
  intervalSec?: number;
  bigXpThreshold?: number;
  minCooldownSec?: number;
}

function resolveStorage(storage?: RunSaveStorage): RunSaveStorage | null {
  if (storage) return storage;
  try {
    return typeof globalThis !== 'undefined' && 'localStorage' in globalThis
      ? ((globalThis as { localStorage?: RunSaveStorage }).localStorage ?? null)
      : null;
  } catch {
    return null;
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNonNeg(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

export function buildSavedRunSummary(state: GameState, savedAt: number): SavedRunSummary {
  const player = state.player;
  const dockedStation = player.dockedStationId
    ? state.stations.find((st) => st.id === player.dockedStationId)
    : undefined;

  return {
    shipClass: player.shipClass,
    difficulty: state.difficulty,
    level: Math.max(1, Math.floor(player.level)),
    score: Math.max(0, Math.floor(player.score)),
    survivalTimeSec: Math.max(0, player.survivalTimeSec),
    waveCount: Math.max(0, Math.floor(state.waveCount)),
    debris: Math.max(0, Math.floor(player.debris)),
    dockedStationName: dockedStation ? dockedStation.name : null,
    invincible: Boolean(player.invincible),
    savedAt,
  };
}

function validateSavedRunSummary(raw: unknown): SavedRunSummary | null {
  if (!isPlainObject(raw)) return null;
  if (!SHIP_CLASS_ORDER.includes(raw.shipClass as ShipClassId)) return null;
  if (!DIFFICULTY_ORDER.includes(raw.difficulty as DifficultyId)) return null;
  if (!isFiniteNonNeg(raw.level) || raw.level < 1) return null;
  if (!isFiniteNonNeg(raw.score)) return null;
  if (!isFiniteNonNeg(raw.survivalTimeSec)) return null;
  if (!isFiniteNonNeg(raw.waveCount)) return null;
  if (!isFiniteNonNeg(raw.debris)) return null;
  if (raw.dockedStationName !== null && typeof raw.dockedStationName !== 'string') return null;
  if (typeof raw.invincible !== 'boolean') return null;
  if (!isFiniteNonNeg(raw.savedAt)) return null;

  return {
    shipClass: raw.shipClass as ShipClassId,
    difficulty: raw.difficulty as DifficultyId,
    level: Math.floor(raw.level),
    score: Math.floor(raw.score),
    survivalTimeSec: raw.survivalTimeSec,
    waveCount: Math.floor(raw.waveCount),
    debris: Math.floor(raw.debris),
    dockedStationName: raw.dockedStationName,
    invincible: raw.invincible,
    savedAt: raw.savedAt,
  };
}

function parseEnvelope(raw: string): { summary: SavedRunSummary; snapshotRaw: unknown } | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }

  if (!isPlainObject(parsed)) return null;
  if (parsed.envelopeVersion !== ACTIVE_RUN_SAVE_ENVELOPE_VERSION) return null;
  if (!isFiniteNonNeg(parsed.savedAt)) return null;

  const summary = validateSavedRunSummary(parsed.summary);
  if (!summary) return null;

  const snap = parsed.snapshot;
  if (!isPlainObject(snap) || snap.version !== WORLD_SNAPSHOT_VERSION) return null;
  if (!isPlainObject(snap.gameState) || !isPlainObject(snap.gameState.player)) return null;
  if (snap.gameState.player.gameOver === true) return null;

  return { summary, snapshotRaw: snap };
}

/**
 * Removes any active run save from storage immediately.
 */
export function clearActiveRun(storage?: RunSaveStorage): void {
  const targetStorage = resolveStorage(storage);
  if (!targetStorage) return;
  try {
    targetStorage.removeItem(ACTIVE_RUN_STORAGE_KEY);
  } catch {
    // Ignore storage errors.
  }
}

/**
 * Serializes the active run without trails and persists it to localStorage.
 * Refuses to save finished runs (death or extraction).
 */
export function saveActiveRun(
  input: WorldSnapshotInput,
  storage?: RunSaveStorage,
  nowMs: number = Date.now(),
): SavedRunSummary | null {
  if (input.gameState.player.gameOver) {
    return null;
  }

  const targetStorage = resolveStorage(storage);
  if (!targetStorage) return null;

  try {
    const snapshot = serializeWorldSnapshot(input, { includeTrails: false });
    const summary = buildSavedRunSummary(input.gameState, nowMs);
    const envelope: ActiveRunSaveEnvelope = {
      envelopeVersion: ACTIVE_RUN_SAVE_ENVELOPE_VERSION,
      savedAt: nowMs,
      summary,
      snapshot,
    };
    targetStorage.setItem(ACTIVE_RUN_STORAGE_KEY, JSON.stringify(envelope));
    return summary;
  } catch {
    // Ignore serialization or storage quota errors.
    return null;
  }
}

/**
 * Reads and validates the active run summary for the home menu.
 * Automatically clears corrupted, incompatible, or finished saves.
 */
export function readSavedRunSummary(storage?: RunSaveStorage): SavedRunSummary | null {
  const targetStorage = resolveStorage(storage);
  if (!targetStorage) return null;

  let raw: string | null = null;
  try {
    raw = targetStorage.getItem(ACTIVE_RUN_STORAGE_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;

  const parsed = parseEnvelope(raw);
  if (!parsed) {
    clearActiveRun(targetStorage);
    return null;
  }
  return parsed.summary;
}

/**
 * Loads and fully deserializes the active run snapshot from storage.
 * Automatically clears corrupted, incompatible, or finished saves.
 */
export function loadActiveRun(storage?: RunSaveStorage): LoadedActiveRun | null {
  const targetStorage = resolveStorage(storage);
  if (!targetStorage) return null;

  let raw: string | null = null;
  try {
    raw = targetStorage.getItem(ACTIVE_RUN_STORAGE_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;

  const parsed = parseEnvelope(raw);
  if (!parsed) {
    clearActiveRun(targetStorage);
    return null;
  }

  try {
    const snapshot = deserializeWorldSnapshot(parsed.snapshotRaw);
    if (snapshot.gameState.player.gameOver) {
      clearActiveRun(targetStorage);
      return null;
    }
    const summary = buildSavedRunSummary(snapshot.gameState, parsed.summary.savedAt);
    return { summary, snapshot };
  } catch {
    clearActiveRun(targetStorage);
    return null;
  }
}

/**
 * Tracks active gameplay progression (interval, level-up, large XP gain)
 * to decide when an automatic save should be triggered.
 */
export class RunAutosaveTracker {
  private readonly intervalSec: number;
  private readonly bigXpThreshold: number;
  private readonly minCooldownSec: number;

  private initialized = false;
  private elapsedSinceSaveSec = 0;
  private cooldownRemainingSec = 0;
  private lastLevel = 1;
  private lastXp = 0;

  constructor(options?: RunAutosaveTrackerOptions) {
    this.intervalSec = options?.intervalSec ?? AUTOSAVE_INTERVAL_SEC;
    this.bigXpThreshold = options?.bigXpThreshold ?? AUTOSAVE_BIG_XP_THRESHOLD;
    this.minCooldownSec = options?.minCooldownSec ?? AUTOSAVE_MIN_COOLDOWN_SEC;
  }

  public reset(state: GameState): void {
    this.initialized = true;
    this.elapsedSinceSaveSec = 0;
    this.cooldownRemainingSec = 0;
    this.lastLevel = state.player.level;
    this.lastXp = state.player.xp;
  }

  public markSaved(state: GameState): void {
    this.initialized = true;
    this.elapsedSinceSaveSec = 0;
    this.cooldownRemainingSec = this.minCooldownSec;
    this.lastLevel = state.player.level;
    this.lastXp = state.player.xp;
  }

  public evaluate(state: GameState, activeDt: number): AutosaveTriggerReason | null {
    if (state.player.gameOver) {
      return null;
    }
    if (!this.initialized) {
      this.reset(state);
      return null;
    }

    const dt = Math.max(0, activeDt);
    this.elapsedSinceSaveSec += dt;
    this.cooldownRemainingSec = Math.max(0, this.cooldownRemainingSec - dt);

    const curLevel = state.player.level;
    const curXp = state.player.xp;
    const leveledUp = curLevel > this.lastLevel;
    const xpGain = leveledUp ? 0 : Math.max(0, curXp - this.lastXp);

    this.lastLevel = curLevel;
    this.lastXp = curXp;

    if (leveledUp) {
      return 'level_up';
    }
    if (xpGain >= this.bigXpThreshold) {
      return 'xp_gain';
    }
    if (this.elapsedSinceSaveSec >= this.intervalSec && this.cooldownRemainingSec <= 0) {
      return 'interval';
    }
    return null;
  }
}
