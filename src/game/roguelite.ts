import type { SoundEngine } from '../audio/soundEngine';
import type {
  DifficultyId,
  GameState,
  MetaUpgradeId,
  PerkId,
  PlayerShip,
  ShipClassId,
  ShipRunBonuses,
  WeaponId,
} from './types';

export interface ShipClassSpec {
  id: ShipClassId;
  name: string;
  tagline: string;
  unlockCost: number;
  startingWeapon: WeaponId;
  startingDrones: number;
  startingWarpLevel: number;
  startingEmpLevel: number;
  hullColor: number;
  accentColor: number;
  hullMul: number;
  shieldMul: number;
  energyMul: number;
  thrustMul: number;
  fireRateMul: number;
  damageMul: number;
  warpCdMul: number;
  empCdMul: number;
  slingshotMul: number;
  statBadges: string[];
}

export const SHIP_CLASS_ORDER: ShipClassId[] = ['vanguard', 'bastion', 'phantom', 'archon'];

export const SHIP_CLASSES: Record<ShipClassId, ShipClassSpec> = {
  vanguard: {
    id: 'vanguard',
    name: 'Éclaireur Astral',
    tagline: 'Chasseur polyvalent conçu pour l’exploration orbitale.',
    unlockCost: 0,
    startingWeapon: 'pulse_cannon',
    startingDrones: 0,
    startingWarpLevel: 0,
    startingEmpLevel: 0,
    hullColor: 0xe6f7ff,
    accentColor: 0x56cfe1,
    hullMul: 1.0,
    shieldMul: 1.0,
    energyMul: 1.0,
    thrustMul: 1.1,
    fireRateMul: 1.0,
    damageMul: 1.0,
    warpCdMul: 1.0,
    empCdMul: 1.0,
    slingshotMul: 1.0,
    statBadges: ['+10% Poussée', 'Équilibré'],
  },
  phantom: {
    id: 'phantom',
    name: 'Intercepteur Nova',
    tagline: 'Agile et agressif, idéal pour esquiver et harceler.',
    unlockCost: 95,
    startingWeapon: 'rail_lance',
    startingDrones: 0,
    startingWarpLevel: 1,
    startingEmpLevel: 0,
    hullColor: 0xffe5ec,
    accentColor: 0xf72585,
    hullMul: 0.8,
    shieldMul: 0.92,
    energyMul: 1.05,
    thrustMul: 1.22,
    fireRateMul: 1.15,
    damageMul: 1.0,
    warpCdMul: 0.8,
    empCdMul: 1.0,
    slingshotMul: 1.0,
    statBadges: ['+22% Poussée', '+15% Cadence', 'Saut Warp intégré', '-20% Recharge Warp', '-20% Coque'],
  },
  bastion: {
    id: 'bastion',
    name: 'Bastion Orbital',
    tagline: 'Forteresse lourde accompagnée d’un drone de défense.',
    unlockCost: 55,
    startingWeapon: 'scatter_flak',
    startingDrones: 1,
    startingWarpLevel: 0,
    startingEmpLevel: 0,
    hullColor: 0xe8f8f5,
    accentColor: 0x80ed99,
    hullMul: 1.4,
    shieldMul: 1.4,
    energyMul: 1.0,
    thrustMul: 0.9,
    fireRateMul: 1.0,
    damageMul: 1.05,
    warpCdMul: 1.0,
    empCdMul: 1.0,
    slingshotMul: 1.0,
    statBadges: ['+40% Coque & Bouclier', '+1 Drone dès le départ', '-10% Poussée'],
  },
  archon: {
    id: 'archon',
    name: 'Archonte Gravitationnel',
    tagline: 'Maître des puits gravitationnels et des ondes IEM.',
    unlockCost: 130,
    startingWeapon: 'seeker_swarm',
    startingDrones: 0,
    startingWarpLevel: 0,
    startingEmpLevel: 1,
    hullColor: 0xf3e8ff,
    accentColor: 0xc77dff,
    hullMul: 1.0,
    shieldMul: 1.1,
    energyMul: 1.35,
    thrustMul: 1.05,
    fireRateMul: 1.0,
    damageMul: 1.05,
    warpCdMul: 0.92,
    empCdMul: 0.78,
    slingshotMul: 1.45,
    statBadges: ['+35% Énergie', 'Nova IEM intégrée', '-22% Recharge IEM', '+45% Bonus Fronde'],
  },
};

export interface DifficultySpec {
  id: DifficultyId;
  name: string;
  description: string;
  color: string;
  shardMul: number;
  enemyHpMul: number;
  enemySpeedMul: number;
  waveIntervalMul: number;
  eliteChance: number;
}

export const DIFFICULTY_ORDER: DifficultyId[] = ['standard', 'unstable', 'singularity'];

export const DIFFICULTIES: Record<DifficultyId, DifficultySpec> = {
  standard: {
    id: 'standard',
    name: 'Secteur Standard',
    description: 'Menace équilibrée pour découvrir et progresser sereinement.',
    color: '#56cfe1',
    shardMul: 1.0,
    enemyHpMul: 1.0,
    enemySpeedMul: 1.0,
    waveIntervalMul: 1.0,
    eliteChance: 0.14,
  },
  unstable: {
    id: 'unstable',
    name: 'Secteur Instable',
    description: 'Ennemis renforcés et élites plus fréquents (+35% ✦).',
    color: '#ffbe55',
    shardMul: 1.35,
    enemyHpMul: 1.28,
    enemySpeedMul: 1.12,
    waveIntervalMul: 0.85,
    eliteChance: 0.24,
  },
  singularity: {
    id: 'singularity',
    name: 'Singularité Critique',
    description: 'Vagues rapides et escadrons d’élites redoutables (+75% ✦).',
    color: '#ff595e',
    shardMul: 1.75,
    enemyHpMul: 1.6,
    enemySpeedMul: 1.22,
    waveIntervalMul: 0.72,
    eliteChance: 0.35,
  },
};

export interface MetaUpgradeSpec {
  id: MetaUpgradeId;
  name: string;
  description: string;
  baseCost: number;
  maxLevel: number;
  bonusLabel: string;
}

export const META_UPGRADE_ORDER: MetaUpgradeId[] = [
  'meta_hull',
  'meta_energy',
  'meta_thrust',
  'meta_weapon',
  'meta_starting_debris',
  'meta_loot',
  'meta_cooldowns',
  'meta_shards',
];

export const META_UPGRADES: Record<MetaUpgradeId, MetaUpgradeSpec> = {
  meta_hull: {
    id: 'meta_hull',
    name: 'Alliage Stellaire',
    description: 'Renforce durablement la coque et le bouclier de tous les vaisseaux.',
    baseCost: 12,
    maxLevel: 5,
    bonusLabel: '+12% Coque & Bouclier / niv.',
  },
  meta_energy: {
    id: 'meta_energy',
    name: 'Condensateur Point-Zéro',
    description: 'Augmente la réserve et la recharge énergétique.',
    baseCost: 12,
    maxLevel: 5,
    bonusLabel: '+15% Énergie & recharge / niv.',
  },
  meta_thrust: {
    id: 'meta_thrust',
    name: 'Injecteurs Ioniques',
    description: 'Améliore la poussée directionnelle et le frein relatif.',
    baseCost: 10,
    maxLevel: 5,
    bonusLabel: '+8% Poussée & Frein / niv.',
  },
  meta_weapon: {
    id: 'meta_weapon',
    name: 'Calibrage Quantique',
    description: 'Optimise la puissance de feu de tout votre arsenal.',
    baseCost: 15,
    maxLevel: 5,
    bonusLabel: '+10% Dégâts & Cadence / niv.',
  },
  meta_starting_debris: {
    id: 'meta_starting_debris',
    name: 'Fonds de Départ',
    description: 'Démarrez chaque expédition avec un capital de débris.',
    baseCost: 10,
    maxLevel: 5,
    bonusLabel: '+35 ◆ au départ / niv.',
  },
  meta_loot: {
    id: 'meta_loot',
    name: 'Extracteur de Débris',
    description: 'Augmente la valeur des débris ennemis et la portée magnétique.',
    baseCost: 14,
    maxLevel: 5,
    bonusLabel: '+15% Débris, +25% aimant / niv.',
  },
  meta_cooldowns: {
    id: 'meta_cooldowns',
    name: 'Refroidisseur Tactique',
    description: 'Réduit le temps de recharge du Saut Warp et de la Nova IEM.',
    baseCost: 16,
    maxLevel: 4,
    bonusLabel: '-10% recharge Warp & IEM / niv.',
  },
  meta_shards: {
    id: 'meta_shards',
    name: 'Résonateur d’Éclats',
    description: 'Amplifie la récolte d’Éclats Quantiques en fin d’expédition.',
    baseCost: 18,
    maxLevel: 5,
    bonusLabel: '+15% Éclats Quantiques ✦ / niv.',
  },
};

export interface PerkSpec {
  id: PerkId;
  name: string;
  icon: string;
  color: string;
  maxStacks: number;
  description: string;
}

export const PERK_ORDER: PerkId[] = [
  'ricochet',
  'crit_lens',
  'shield_leech',
  'hull_scavenger',
  'slingshot_drive',
  'multishot',
  'cryo_rounds',
  'reactive_emp',
  'warp_shock',
  'free_drone',
  'hyper_magnet',
  'solar_mastery',
  'chain_blast',
  'armor_plating',
  'orbital_computer',
];

export const PERKS: Record<PerkId, PerkSpec> = {
  ricochet: {
    id: 'ricochet',
    name: 'Tirs à Ricochet',
    icon: '↗',
    color: '#56cfe1',
    maxStacks: 2,
    description: 'Vos tirs rebondissent sur planètes/lunes (+1 rebond, +25% dégâts après rebond).',
  },
  crit_lens: {
    id: 'crit_lens',
    name: 'Optique Critique',
    icon: '◎',
    color: '#ffd166',
    maxStacks: 3,
    description: '+20% de chance d’infliger un coup critique (×2 dégâts).',
  },
  shield_leech: {
    id: 'shield_leech',
    name: 'Siphon de Bouclier',
    icon: '⛨',
    color: '#64dfdf',
    maxStacks: 3,
    description: 'Chaque ennemi détruit restaure +8 bouclier par niveau.',
  },
  hull_scavenger: {
    id: 'hull_scavenger',
    name: 'Nano-Récupérateur',
    icon: '✚',
    color: '#80ed99',
    maxStacks: 3,
    description: '18% de chance par niveau de réparer +4 coque en ramassant des débris.',
  },
  slingshot_drive: {
    id: 'slingshot_drive',
    name: 'Propulsion de Fronde',
    icon: '⚡',
    color: '#ffe66d',
    maxStacks: 2,
    description: 'Chaque fronde active 6 s de Surcharge et +50% récompense par niveau.',
  },
  multishot: {
    id: 'multishot',
    name: 'Salve Parallèle',
    icon: '⇶',
    color: '#ff924c',
    maxStacks: 2,
    description: '+1 projectile par tir (dégâts unitaires ×0.88).',
  },
  cryo_rounds: {
    id: 'cryo_rounds',
    name: 'Munitions Cryo',
    icon: '❄',
    color: '#90e0ef',
    maxStacks: 2,
    description: 'Vos tirs ralentissent les ennemis de 32% pendant 2.6 s+.',
  },
  reactive_emp: {
    id: 'reactive_emp',
    name: 'IEM Réactif',
    icon: '◉',
    color: '#00f5d4',
    maxStacks: 1,
    description: 'Déclenche une Nova IEM gratuite lorsque le bouclier tombe à 0 (recharge 12 s).',
  },
  warp_shock: {
    id: 'warp_shock',
    name: 'Onde de Saut',
    icon: '✦',
    color: '#c77dff',
    maxStacks: 2,
    description: 'Le Saut Warp libère une décharge à l’arrivée (dégâts + étourdissement 1.2 s).',
  },
  free_drone: {
    id: 'free_drone',
    name: 'Drone Auxiliaire',
    icon: '△',
    color: '#48cae4',
    maxStacks: 2,
    description: 'Déploie immédiatement +1 drone laser orbital supplémentaire.',
  },
  hyper_magnet: {
    id: 'hyper_magnet',
    name: 'Hyper-Aimant',
    icon: '🧲',
    color: '#ffd166',
    maxStacks: 2,
    description: '+80% portée magnétique et +25% valeur de débris par niveau.',
  },
  solar_mastery: {
    id: 'solar_mastery',
    name: 'Maîtrise Solaire',
    icon: '☀',
    color: '#ffbe55',
    maxStacks: 2,
    description: 'Près d’un soleil : +25% cadence de tir et +18 bouclier/s par niveau.',
  },
  chain_blast: {
    id: 'chain_blast',
    name: 'Réaction en Chaîne',
    icon: '✸',
    color: '#ff595e',
    maxStacks: 2,
    description: 'Les ennemis détruits explosent en infligeant des dégâts de zone (55 u).',
  },
  armor_plating: {
    id: 'armor_plating',
    name: 'Blindage Réactif',
    icon: '⬡',
    color: '#95d5b2',
    maxStacks: 3,
    description: '+35 coque max & actuelle, et -20% dégâts subis par niveau.',
  },
  orbital_computer: {
    id: 'orbital_computer',
    name: 'Calculateur Orbital',
    icon: '⟐',
    color: '#72efdd',
    maxStacks: 1,
    description:
      'Débloque la prédiction de trajectoire dans le référentiel solaire et planétaire (mutualisée avec votre durée de prédiction).',
  },
};

export interface MetaProfile {
  quantumShards: number;
  totalShardsEarned: number;
  unlockedShips: ShipClassId[];
  selectedShip: ShipClassId;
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

export function loadMetaProfile(): MetaProfile {
  const defaults: MetaProfile = {
    quantumShards: 0,
    totalShardsEarned: 0,
    unlockedShips: ['vanguard'],
    selectedShip: 'vanguard',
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
  };

  try {
    const raw = localStorage.getItem(META_STORAGE_KEY);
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
      const selectedDifficulty: DifficultyId =
        parsed.selectedDifficulty && DIFFICULTY_ORDER.includes(parsed.selectedDifficulty)
          ? parsed.selectedDifficulty
          : 'standard';

      return {
        quantumShards: Math.max(0, Math.floor(safeNum(parsed.quantumShards))),
        totalShardsEarned: Math.max(0, Math.floor(safeNum(parsed.totalShardsEarned))),
        unlockedShips: unlocked,
        selectedShip,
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
      };
    }

    // Migrate legacy records if present
    const legacyRaw = localStorage.getItem(LEGACY_RECORDS_KEY);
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

export function saveMetaProfile(profile: MetaProfile): void {
  try {
    localStorage.setItem(META_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors.
  }
}

export function getMetaUpgradeCost(id: MetaUpgradeId, currentLevel: number): number {
  const spec = META_UPGRADES[id];
  return Math.max(1, Math.round(spec.baseCost * Math.pow(1.55, currentLevel)));
}

export function buyMetaUpgrade(profile: MetaProfile, id: MetaUpgradeId): boolean {
  const spec = META_UPGRADES[id];
  const level = profile.metaUpgrades[id] ?? 0;
  if (level >= spec.maxLevel) return false;
  const cost = getMetaUpgradeCost(id, level);
  if (profile.quantumShards < cost) return false;

  profile.quantumShards -= cost;
  profile.metaUpgrades[id] = level + 1;
  saveMetaProfile(profile);
  return true;
}

export function refundMetaUpgrades(profile: MetaProfile): number {
  let refunded = 0;
  for (const id of META_UPGRADE_ORDER) {
    const level = profile.metaUpgrades[id] ?? 0;
    for (let l = 0; l < level; l++) {
      refunded += getMetaUpgradeCost(id, l);
    }
    profile.metaUpgrades[id] = 0;
  }
  profile.quantumShards += refunded;
  saveMetaProfile(profile);
  return refunded;
}

export function unlockOrSelectShip(profile: MetaProfile, id: ShipClassId): boolean {
  if (profile.unlockedShips.includes(id)) {
    profile.selectedShip = id;
    saveMetaProfile(profile);
    return true;
  }
  const spec = SHIP_CLASSES[id];
  if (profile.quantumShards < spec.unlockCost) return false;
  profile.quantumShards -= spec.unlockCost;
  profile.unlockedShips.push(id);
  profile.selectedShip = id;
  saveMetaProfile(profile);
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
  const ship = SHIP_CLASSES[shipId] ?? SHIP_CLASSES.vanguard;
  return {
    hullMul: ship.hullMul,
    shieldMul: ship.shieldMul,
    energyMul: ship.energyMul,
    thrustMul: ship.thrustMul,
    fireRateMul: ship.fireRateMul,
    damageMul: ship.damageMul,
    lootMul: 1.0,
    magnetMul: 1.0,
    warpCdMul: ship.warpCdMul,
    empCdMul: ship.empCdMul,
    slingshotMul: ship.slingshotMul,
    startingDebris: 0,
    startingDrones: ship.startingDrones,
    startingWarpLevel: ship.startingWarpLevel,
    startingEmpLevel: ship.startingEmpLevel,
    startingWeapon: ship.startingWeapon,
    hullColor: ship.hullColor,
    accentColor: ship.accentColor,
  };
}

export function getPerkStacks(player: PlayerShip, id: PerkId): number {
  return player.perks[id] ?? 0;
}

export function rollPerkChoices(player: PlayerShip, count = 3): PerkId[] {
  const pool = PERK_ORDER.filter((id) => {
    if (getPerkStacks(player, id) >= PERKS[id].maxStacks) return false;
    if (id === 'warp_shock' && player.upgrades.warp_drive <= 0) return false;
    if (id === 'reactive_emp' && player.upgrades.emp_nova <= 0) return false;
    return true;
  });
  const picked: PerkId[] = [];
  while (picked.length < count && pool.length > 0) {
    const idx = Math.floor(Math.random() * pool.length);
    picked.push(pool.splice(idx, 1)[0]);
  }
  return picked;
}

function openNextPerkDraft(state: GameState): void {
  const player = state.player;
  if (player.pendingPerkDrafts <= 0 || player.pendingPerkChoices.length > 0 || player.gameOver) {
    return;
  }
  const choices = rollPerkChoices(player, 3);
  if (choices.length > 0) {
    player.pendingPerkChoices = choices;
    state.perkModalOpen = true;
  } else {
    player.pendingPerkDrafts = 0;
  }
}

export function grantPlayerXp(state: GameState, amount: number, sound: SoundEngine): void {
  const player = state.player;
  if (amount <= 0 || player.gameOver) return;
  player.xp += amount;

  let leveledUp = false;
  while (player.xp >= player.xpToNextLevel && !player.gameOver) {
    player.xp -= player.xpToNextLevel;
    player.level++;
    player.xpToNextLevel = Math.round(player.xpToNextLevel * 1.32 + 25);
    player.pendingPerkDrafts++;
    leveledUp = true;
  }

  openNextPerkDraft(state);

  if (leveledUp) {
    sound.playLevelUp();
  }
}

export function selectPerkChoice(state: GameState, perkId: PerkId, sound: SoundEngine): boolean {
  const player = state.player;
  if (!player.pendingPerkChoices.includes(perkId)) return false;

  const spec = PERKS[perkId];
  const current = getPerkStacks(player, perkId);
  player.perks[perkId] = Math.min(spec.maxStacks, current + 1);

  if (perkId === 'armor_plating') {
    player.maxHull += 35;
    player.hull += 35;
  }

  player.pendingPerkDrafts = Math.max(0, player.pendingPerkDrafts - 1);
  player.pendingPerkChoices = [];
  state.perkModalOpen = false;
  sound.playPowerup();

  openNextPerkDraft(state);
  return true;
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
