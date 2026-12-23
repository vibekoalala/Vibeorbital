import {
  computeRunShardBreakdown,
  saveMetaProfile,
  type MetaProfile,
  type ShardRewardBreakdown,
  type StorageLike,
} from '../game/metaProfile';
import type { GameState } from '../game/types';

export interface RunFinalizationResult {
  breakdown: ShardRewardBreakdown;
  isNewBestScore: boolean;
}

export interface MidRunRecordCheckResult {
  isNewBestScore: boolean;
  dirty: boolean;
}

/**
 * Computes end-of-run shard rewards and updates persistent meta-progression records.
 * Runs using invincibility grant 0 shards and do not update records or lifetime stats.
 */
export function finalizeRunRewardsAndRecords(
  gameState: GameState,
  metaProfile: MetaProfile,
  storage?: StorageLike,
): RunFinalizationResult {
  const extracted = gameState.player.runEndReason === 'extracted';
  const breakdown = computeRunShardBreakdown(gameState, metaProfile, extracted);
  let isNewBestScore = false;

  if (breakdown.totalShards > 0) {
    metaProfile.quantumShards += breakdown.totalShards;
    metaProfile.totalShardsEarned += breakdown.totalShards;
  }

  if (!gameState.player.usedInvincible && !gameState.player.invincible) {
    if (extracted) {
      metaProfile.extractionsCount += 1;
    }
    if (gameState.player.score > metaProfile.bestScore) {
      metaProfile.bestScore = gameState.player.score;
      isNewBestScore = true;
    }
    if (gameState.player.totalKills > metaProfile.bestKills) {
      metaProfile.bestKills = gameState.player.totalKills;
    }
    if (gameState.player.survivalTimeSec > metaProfile.bestSurvivalSec) {
      metaProfile.bestSurvivalSec = gameState.player.survivalTimeSec;
    }
    if (gameState.discoveredSystems.size > metaProfile.bestSystems) {
      metaProfile.bestSystems = gameState.discoveredSystems.size;
    }
    metaProfile.totalLifetimeKills += gameState.player.totalKills;
    metaProfile.totalBossKills += gameState.player.bossKills;
  }

  saveMetaProfile(metaProfile, storage);
  return { breakdown, isNewBestScore };
}

/**
 * Updates high-score and survival records mid-run when not using invincibility.
 * Saves to storage only when at least one record improved.
 */
export function checkMidRunRecords(
  gameState: GameState,
  metaProfile: MetaProfile,
  storage?: StorageLike,
): MidRunRecordCheckResult {
  if (gameState.player.usedInvincible || gameState.player.invincible) {
    return { isNewBestScore: false, dirty: false };
  }

  let dirty = false;
  let isNewBestScore = false;

  if (gameState.player.score > metaProfile.bestScore) {
    metaProfile.bestScore = gameState.player.score;
    isNewBestScore = true;
    dirty = true;
  }
  if (gameState.player.totalKills > metaProfile.bestKills) {
    metaProfile.bestKills = gameState.player.totalKills;
    dirty = true;
  }
  if (gameState.player.survivalTimeSec > metaProfile.bestSurvivalSec) {
    metaProfile.bestSurvivalSec = gameState.player.survivalTimeSec;
    dirty = true;
  }
  if (gameState.discoveredSystems.size > metaProfile.bestSystems) {
    metaProfile.bestSystems = gameState.discoveredSystems.size;
    dirty = true;
  }

  if (dirty) {
    saveMetaProfile(metaProfile, storage);
  }

  return { isNewBestScore, dirty };
}
