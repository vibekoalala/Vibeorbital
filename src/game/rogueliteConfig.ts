import type {
  DifficultyId,
  MetaUpgradeId,
  PerkId,
  ShipClassId,
  ShipSkinId,
  WeaponId,
} from './types';

export interface ShipSkinSpec {
  id: ShipSkinId;
  name: string;
  subtitle: string;
  description: string;
  unlockCost: number;
  accentColor: string;
}

export const SHIP_SKIN_ORDER: ShipSkinId[] = ['classic', 'aero', 'neon', 'scifi', 'relic'];

export const SHIP_SKINS: Record<ShipSkinId, ShipSkinSpec> = {
  classic: {
    id: 'classic',
    name: 'Classique',
    subtitle: 'Silhouette vectorielle d’origine',
    description: 'Le châssis triangulaire historique de Vibeorbital, sobre et familier.',
    unlockCost: 0,
    accentColor: '#56cfe1',
  },
  aero: {
    id: 'aero',
    name: 'Aéro-Tactique',
    subtitle: 'Chasseur multi-couches & relief',
    description:
      'Carlingue sculptée en 3 plans, plaques de blindage en relief, verrière effilée et feux de navigation.',
    unlockCost: 45,
    accentColor: '#72efdd',
  },
  neon: {
    id: 'neon',
    name: 'Néo-Vectoriel',
    subtitle: 'Coque sombre & doubles lignes néon',
    description:
      'Blindage noir profond souligné de doubles tracés lumineux haute lisibilité et cœur géométrique.',
    unlockCost: 60,
    accentColor: '#f72585',
  },
  scifi: {
    id: 'scifi',
    name: 'Hard Sci-Fi',
    subtitle: 'Alliage segmenté & nacelles motrices',
    description:
      'Architecture industrielle utilitaire en titane, moteurs sur pylônes et armement apparent.',
    unlockCost: 75,
    accentColor: '#ffd166',
  },
  relic: {
    id: 'relic',
    name: 'Relique Stellaire',
    subtitle: 'Courbes célestes & lévitation',
    description:
      'Lignes organiques fluides accompagnées d’ailettes et d’anneaux en lévitation magnétique.',
    unlockCost: 95,
    accentColor: '#c77dff',
  },
};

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
  'targeted_ricochet',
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
    description:
      'Vos tirs ricochent dans une direction aléatoire sur ennemis et astéroïdes (+1 rebond/niv., dégâts ×0.75 après rebond).',
  },
  targeted_ricochet: {
    id: 'targeted_ricochet',
    name: 'Ricochet Guidé',
    icon: '⤴',
    color: '#48bfe3',
    maxStacks: 1,
    description:
      'Vos ricochets visent automatiquement l’ennemi ou l’astéroïde le plus proche (portée 520 u).',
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
      'Débloque la prédiction de trajectoire dans le référentiel solaire et les orbites planétaires (mutualisée avec votre durée de prédiction).',
  },
};

export const PERK_BALANCE = {
  armorPlatingHullBonus: 35,
  armorPlatingDamageReductionPerStack: 0.2,
  shieldLeechPerStack: 8,
  hullScavengerChancePerStack: 0.18,
  hullScavengerHeal: 4,
  hyperMagnetRadiusPerStack: 0.8,
  hyperMagnetDebrisBonusPerStack: 0.25,
  solarMasteryShieldRegenPerStack: 18,
  slingshotDriveRewardBonusPerStack: 0.5,
  slingshotDriveOverdriveDurationPerStack: 6.0,
  chainBlastRadius: 55,
  chainBlastBaseDamage: 3.5,
  reactiveEmpCooldown: 12,
  reactiveEmpRadius: 220,
  reactiveEmpBaseDamage: 3.5,
  reactiveEmpStunDuration: 2.8,
  warpShockRadius: 95,
  warpShockBaseDamage: 6,
  warpShockStunDuration: 1.2,
} as const;
