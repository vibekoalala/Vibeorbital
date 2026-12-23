import { isMusicMode, type MusicMode } from '../audio/musicEngine';
import {
  DIFFICULTIES,
  DIFFICULTY_ORDER,
  META_UPGRADES,
  META_UPGRADE_ORDER,
  SHIP_CLASSES,
  SHIP_CLASS_ORDER,
  SHIP_SKINS,
  SHIP_SKIN_ORDER,
} from './rogueliteConfig';
import type {
  DifficultyId,
  GameState,
  MetaUpgradeId,
  ShipClassId,
  ShipRunBonuses,
  ShipSkinId,
} from './types';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface MetaProfile {
  quantumShards: number;
  totalShardsEarned: number;
  unlockedShips: ShipClassId[];
  selectedShip: ShipClassId;
  unlockedSkins: ShipSkinId[];
  selectedSkin: ShipSkinId;
  selectedDifficulty: DifficultyId;
  metaUpgrades: Record<MetaUpgradeId, number>;
  runsPlayed: number;
  extractionsCount: number;
  bestScore: number;
  bestKills: number;
  bestSurvivalSec: number;
  bestSystems: number;
  totalLifetimeKills: number;
  totalBossKills: number;
  muted: boolean;
  musicMode: MusicMode;
}

export interface ShardRewardBreakdown {
  sandboxZero: boolean;
  totalKills: number;
  eliteKills: number;
  bossKills: number;
  killShards: number;
  objectiveShards: number;
  difficultyMul: number;
  metaMul: number;
  extractionMul: number;
  totalShards: number;
}

const META_STORAGE_KEY = 'vibeorbital_meta_v1';
const LEGACY_RECORDS_KEY = 'vibeorbital_records_v1';

function resolveStorage(storage?: StorageLike): StorageLike | null {
  if (storage) return storage;
  try {
    return typeof globalThis !== 'undefined' && 'localStorage' in globalThis
      ? ((globalThis as { localStorage?: StorageLike }).localStorage ?? null)
      : null;
  } catch {
    return null;
  }
}

function createEmptyMetaUpgrades(): Record<MetaUpgradeId, number> {
  return {
    meta_hull: 0,
    meta_energy: 0,
    meta_thrust: 0,
    meta_weapon: 0,
    meta_starting_debris: 0,
    meta_loot: 0,
    meta_cooldowns: 0,
    meta_shards: 0,
  };
}

function safeNum(v: unknown, fallback = 0): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

export function createDefaultMetaProfile(): MetaProfile {
  return {
    quantumShards: 0,
    totalShardsEarned: 0,
    unlockedShips: ['vanguard'],
    selectedShip: 'vanguard',
    unlockedSkins: ['classic'],
    selectedSkin: 'classic',
    selectedDifficulty: 'standard',
    metaUpgrades: createEmptyMetaUpgrades(),
    runsPlayed: 0,
    extractionsCount: 0,
    bestScore: 0,
    bestKills: 0,
    bestSurvivalSec: 0,
    bestSystems: 0,
    totalLifetimeKills: 0,
    totalBossKills: 0,
    muted: false,
    musicMode: 'ambient',
  };
}

export function loadMetaProfile(storage?: StorageLike): MetaProfile {
  const defaults = createDefaultMetaProfile();
  const targetStorage = resolveStorage(storage);
  if (!targetStorage) return defaults;

  try {
    const raw = targetStorage.getItem(META_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<MetaProfile>;
      const upgrades = createEmptyMetaUpgrades();
      if (parsed.metaUpgrades && typeof parsed.metaUpgrades === 'object') {
        for (const id of META_UPGRADE_ORDER) {
          const val = Math.floor(safeNum((parsed.metaUpgrades as Record<string, unknown>)[id], 0));
          upgrades[id] = Math.max(0, Math.min(META_UPGRADES[id].maxLevel, val));
        }
      }
      const unlocked: ShipClassId[] = Array.isArray(parsed.unlockedShips)
        ? parsed.unlockedShips.filter((s): s is ShipClassId => SHIP_CLASS_ORDER.includes(s as ShipClassId))
        : ['vanguard'];
      if (!unlocked.includes('vanguard')) unlocked.unshift('vanguard');

      const selectedShip: ShipClassId =
        parsed.selectedShip && unlocked.includes(parsed.selectedShip) ? parsed.selectedShip : 'vanguard';
      const unlockedSkins: ShipSkinId[] = Array.isArray(parsed.unlockedSkins)
        ? parsed.unlockedSkins.filter(
            (s, idx, arr): s is ShipSkinId =>
              SHIP_SKIN_ORDER.includes(s as ShipSkinId) && arr.indexOf(s) === idx,
          )
        : ['classic'];
      if (!unlockedSkins.includes('classic')) unlockedSkins.unshift('classic');

      const selectedSkin: ShipSkinId =
        parsed.selectedSkin && unlockedSkins.includes(parsed.selectedSkin)
          ? parsed.selectedSkin
          : 'classic';
      const selectedDifficulty: DifficultyId =
        parsed.selectedDifficulty && DIFFICULTY_ORDER.includes(parsed.selectedDifficulty)
          ? parsed.selectedDifficulty
          : 'standard';

      return {
        quantumShards: Math.max(0, Math.floor(safeNum(parsed.quantumShards))),
        totalShardsEarned: Math.max(0, Math.floor(safeNum(parsed.totalShardsEarned))),
        unlockedShips: unlocked,
        selectedShip,
        unlockedSkins,
        selectedSkin,
        selectedDifficulty,
        metaUpgrades: upgrades,
        runsPlayed: Math.max(0, Math.floor(safeNum(parsed.runsPlayed))),
        extractionsCount: Math.max(0, Math.floor(safeNum(parsed.extractionsCount))),
        bestScore: Math.max(0, Math.floor(safeNum(parsed.bestScore))),
        bestKills: Math.max(0, Math.floor(safeNum(parsed.bestKills))),
        bestSurvivalSec: Math.max(0, safeNum(parsed.bestSurvivalSec)),
        bestSystems: Math.max(0, Math.floor(safeNum(parsed.bestSystems))),
        totalLifetimeKills: Math.max(0, Math.floor(safeNum(parsed.totalLifetimeKills))),
        totalBossKills: Math.max(0, Math.floor(safeNum(parsed.totalBossKills))),
        muted: Boolean(parsed.muted),
        musicMode: isMusicMode(parsed.musicMode) ? parsed.musicMode : 'ambient',
      };
    }

    // Migrate legacy records if present
    const legacyRaw = targetStorage.getItem(LEGACY_RECORDS_KEY);
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw) as {
        bestScore?: number;
        bestKills?: number;
        bestSystems?: number;
        muted?: boolean;
      };
      defaults.bestScore = Math.max(0, Math.floor(safeNum(legacy.bestScore)));
      defaults.bestKills = Math.max(0, Math.floor(safeNum(legacy.bestKills)));
      defaults.bestSystems = Math.max(0, Math.floor(safeNum(legacy.bestSystems)));
      defaults.muted = Boolean(legacy.muted);
    }
  } catch {
    // Ignore storage errors.
  }
  return defaults;
}

export function saveMetaProfile(profile: MetaProfile, storage?: StorageLike): void {
  const targetStorage = resolveStorage(storage);
  if (!targetStorage) return;
  try {
    targetStorage.setItem(META_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors.
  }
}

export function getMetaUpgradeCost(id: MetaUpgradeId, currentLevel: number): number {
  const spec = META_UPGRADES[id];
  return Math.max(1, Math.round(spec.baseCost * Math.pow(1.55, currentLevel)));
}

export function buyMetaUpgrade(
  profile: MetaProfile,
  id: MetaUpgradeId,
  storage?: StorageLike,
): boolean {
  const spec = META_UPGRADES[id];
  const level = profile.metaUpgrades[id] ?? 0;
  if (level >= spec.maxLevel) return false;
  const cost = getMetaUpgradeCost(id, level);
  if (profile.quantumShards < cost) return false;

  profile.quantumShards -= cost;
  profile.metaUpgrades[id] = level + 1;
  saveMetaProfile(profile, storage);
  return true;
}

export function refundMetaUpgrades(profile: MetaProfile, storage?: StorageLike): number {
  let refunded = 0;
  for (const id of META_UPGRADE_ORDER) {
    const level = profile.metaUpgrades[id] ?? 0;
    for (let l = 0; l < level; l++) {
      refunded += getMetaUpgradeCost(id, l);
    }
    profile.metaUpgrades[id] = 0;
  }
  profile.quantumShards += refunded;
  saveMetaProfile(profile, storage);
  return refunded;
}

export function unlockOrSelectShip(
  profile: MetaProfile,
  shipId: ShipClassId,
  storage?: StorageLike,
): boolean {
  if (profile.unlockedShips.includes(shipId)) {
    profile.selectedShip = shipId;
    saveMetaProfile(profile, storage);
    return true;
  }
  const spec = SHIP_CLASSES[shipId];
  if (profile.quantumShards < spec.unlockCost) return false;
  profile.quantumShards -= spec.unlockCost;
  profile.unlockedShips.push(shipId);
  profile.selectedShip = shipId;
  saveMetaProfile(profile, storage);
  return true;
}

export function unlockOrSelectSkin(
  profile: MetaProfile,
  skinId: ShipSkinId,
  storage?: StorageLike,
): boolean {
  if (profile.unlockedSkins.includes(skinId)) {
    profile.selectedSkin = skinId;
    saveMetaProfile(profile, storage);
    return true;
  }
  const spec = SHIP_SKINS[skinId];
  if (!spec || profile.quantumShards < spec.unlockCost) return false;
  profile.quantumShards -= spec.unlockCost;
  profile.unlockedSkins.push(skinId);
  profile.selectedSkin = skinId;
  saveMetaProfile(profile, storage);
  return true;
}

export function computeShipRunBonuses(profile: MetaProfile, shipId: ShipClassId): ShipRunBonuses {
  const ship = SHIP_CLASSES[shipId] ?? SHIP_CLASSES.vanguard;
  const m = profile.metaUpgrades;
  const cdFactor = Math.pow(0.9, m.meta_cooldowns ?? 0);

  return {
    hullMul: ship.hullMul * (1 + (m.meta_hull ?? 0) * 0.12),
    shieldMul: ship.shieldMul * (1 + (m.meta_hull ?? 0) * 0.12),
    energyMul: ship.energyMul * (1 + (m.meta_energy ?? 0) * 0.15),
    thrustMul: ship.thrustMul * (1 + (m.meta_thrust ?? 0) * 0.08),
    fireRateMul: ship.fireRateMul * (1 + (m.meta_weapon ?? 0) * 0.1),
    damageMul: ship.damageMul * (1 + (m.meta_weapon ?? 0) * 0.1),
    lootMul: 1 + (m.meta_loot ?? 0) * 0.15,
    magnetMul: 1 + (m.meta_loot ?? 0) * 0.25,
    warpCdMul: ship.warpCdMul * cdFactor,
    empCdMul: ship.empCdMul * cdFactor,
    slingshotMul: ship.slingshotMul,
    startingDebris: (m.meta_starting_debris ?? 0) * 35,
    startingDrones: ship.startingDrones,
    startingWarpLevel: ship.startingWarpLevel,
    startingEmpLevel: ship.startingEmpLevel,
    startingWeapon: ship.startingWeapon,
    hullColor: ship.hullColor,
    accentColor: ship.accentColor,
  };
}

export function createDefaultShipRunBonuses(shipId: ShipClassId = 'vanguard'): ShipRunBonuses {
  return computeShipRunBonuses(createDefaultMetaProfile(), shipId);
}

export function computeRunShardBreakdown(
  state: GameState,
  profile: MetaProfile,
  extracted: boolean,
): ShardRewardBreakdown {
  const player = state.player;
  if (player.usedInvincible || player.invincible) {
    return {
      sandboxZero: true,
      totalKills: player.totalKills,
      eliteKills: player.eliteKills,
      bossKills: player.bossKills,
      killShards: 0,
      objectiveShards: 0,
      difficultyMul: 1,
      metaMul: 1,
      extractionMul: 1,
      totalShards: 0,
    };
  }

  const killShards = Math.floor(
    player.totalKills * 1.4 + player.eliteKills * 4 + player.bossKills * 18,
  );
  const objectiveShards = state.discoveredSystems.size * 4 + player.contractsCompleted * 10;
  const raw = killShards + objectiveShards;
  const difficultyMul = DIFFICULTIES[state.difficulty].shardMul;
  const metaMul = 1 + (profile.metaUpgrades.meta_shards ?? 0) * 0.15;
  const extractionMul = extracted ? 1.25 : 1.0;

  const totalShards =
    raw > 0 ? Math.max(1, Math.round(raw * difficultyMul * metaMul * extractionMul)) : 0;

  return {
    sandboxZero: false,
    totalKills: player.totalKills,
    eliteKills: player.eliteKills,
    bossKills: player.bossKills,
    killShards,
    objectiveShards,
    difficultyMul,
    metaMul,
    extractionMul,
    totalShards,
  };
}
