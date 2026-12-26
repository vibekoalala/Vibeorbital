import type { AudioSink } from '../core/audio';
import type { Rng } from '../core/context';
import { PERK_BALANCE, PERK_ORDER, PERKS } from './rogueliteConfig';
import type { GameState, PerkId, PlayerShip } from './types';

export function getPerkStacks(player: PlayerShip, id: PerkId): number {
  return player.perks[id] ?? 0;
}

export function getXpForNextLevel(currentXpToNextLevel: number): number {
  return Math.round(currentXpToNextLevel * 1.32 + 25);
}

export function rollPerkChoices(
  player: PlayerShip,
  count = 3,
  rng: Rng = Math.random,
): PerkId[] {
  const pool = PERK_ORDER.filter((id) => {
    if (getPerkStacks(player, id) >= PERKS[id].maxStacks) return false;
    if (id === 'warp_shock' && player.upgrades.warp_drive <= 0) return false;
    if (id === 'reactive_emp' && player.upgrades.emp_nova <= 0) return false;
    if (id === 'targeted_ricochet' && getPerkStacks(player, 'ricochet') <= 0) return false;
    return true;
  });
  const picked: PerkId[] = [];
  while (picked.length < count && pool.length > 0) {
    const idx = Math.floor(rng() * pool.length);
    picked.push(pool.splice(idx, 1)[0]);
  }
  return picked;
}

function openNextPerkDraft(state: GameState, rng: Rng = Math.random): void {
  const player = state.player;
  if (player.pendingPerkDrafts <= 0 || player.pendingPerkChoices.length > 0 || player.gameOver) {
    return;
  }
  const choices = rollPerkChoices(player, 3, rng);
  if (choices.length > 0) {
    player.pendingPerkChoices = choices;
    state.perkModalOpen = true;
  } else {
    player.pendingPerkDrafts = 0;
  }
}

export function grantPlayerXp(
  state: GameState,
  amount: number,
  sound: AudioSink,
  rng: Rng = Math.random,
): void {
  const player = state.player;
  if (amount <= 0 || player.gameOver) return;
  player.xp += amount;

  let leveledUp = false;
  while (player.xp >= player.xpToNextLevel && !player.gameOver) {
    player.xp -= player.xpToNextLevel;
    player.level++;
    player.xpToNextLevel = getXpForNextLevel(player.xpToNextLevel);
    player.pendingPerkDrafts++;
    leveledUp = true;
  }

  openNextPerkDraft(state, rng);

  if (leveledUp) {
    sound.playLevelUp();
  }
}

export function selectPerkChoice(
  state: GameState,
  perkId: PerkId,
  sound: AudioSink,
  rng: Rng = Math.random,
): boolean {
  const player = state.player;
  if (!player.pendingPerkChoices.includes(perkId)) return false;

  const spec = PERKS[perkId];
  const current = getPerkStacks(player, perkId);
  player.perks[perkId] = Math.min(spec.maxStacks, current + 1);

  if (perkId === 'armor_plating') {
    player.maxHull += PERK_BALANCE.armorPlatingHullBonus;
    player.hull += PERK_BALANCE.armorPlatingHullBonus;
  }

  player.pendingPerkDrafts = Math.max(0, player.pendingPerkDrafts - 1);
  player.pendingPerkChoices = [];
  state.perkModalOpen = false;
  sound.playPowerup();

  openNextPerkDraft(state, rng);
  return true;
}
