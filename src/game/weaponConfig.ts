import type { WeaponId, WeaponSpec } from './types';

/**
 * Ordre d'affichage et de sélection clavier (touches 1-6) des armes du joueur.
 */
export const WEAPON_ORDER: WeaponId[] = [
  'pulse_cannon',
  'scatter_flak',
  'grav_mortar',
  'rail_lance',
  'seeker_swarm',
  'singularity_cannon',
];

/**
 * Caractéristiques individuelles de chaque arme du joueur.
 * Point d'entrée principal pour l'équilibrage de l'arsenal.
 */
export const WEAPONS: Record<WeaponId, WeaponSpec> = {
  pulse_cannon: {
    id: 'pulse_cannon',
    name: 'Canon à Impulsions',
    shortName: 'Impulsion',
    description: 'Tir rapide équilibré qui suit la gravité locale.',
    price: 0,
    damage: 1,
    fireRate: 4.5,
    muzzleSpeed: 520,
    gravityScale: 1.0,
    count: 1,
    spread: 0.01,
    radius: 2.2,
    maxAge: 3.6,
    pierce: 1,
    splashRadius: 0,
    color: 0x56cfe1,
  },
  scatter_flak: {
    id: 'scatter_flak',
    name: 'Canon Mitraille',
    shortName: 'Mitraille',
    description: 'Salve de 5 projectiles incurvés pour les hordes.',
    price: 80,
    damage: 0.65,
    fireRate: 1.8,
    muzzleSpeed: 460,
    gravityScale: 1.15,
    count: 5,
    spread: 0.34,
    radius: 2.3,
    maxAge: 2.4,
    pierce: 1,
    splashRadius: 0,
    color: 0xffbe55,
  },
  grav_mortar: {
    id: 'grav_mortar',
    name: 'Mortier Gravitationnel',
    shortName: 'Mortier',
    description: 'Obus lourd très courbé avec explosion de zone.',
    price: 150,
    damage: 5,
    fireRate: 1.05,
    muzzleSpeed: 340,
    gravityScale: 1.35,
    count: 1,
    spread: 0.01,
    radius: 4.0,
    maxAge: 5.5,
    pierce: 1,
    splashRadius: 60,
    color: 0xff6b6b,
  },
  rail_lance: {
    id: 'rail_lance',
    name: 'Lance Railgun',
    shortName: 'Railgun',
    description: 'Trait hyper-véloce perforant jusqu’à 3 cibles.',
    price: 240,
    damage: 7,
    fireRate: 1.35,
    muzzleSpeed: 900,
    gravityScale: 0.85,
    count: 1,
    spread: 0.0,
    radius: 2.8,
    maxAge: 4.5,
    pierce: 3,
    splashRadius: 0,
    color: 0xc77dff,
  },
  seeker_swarm: {
    id: 'seeker_swarm',
    name: 'Essaim Traqueur',
    shortName: 'Traqueurs',
    description: 'Salve de 3 micro-missiles guidés vers les ennemis proches.',
    price: 195,
    damage: 1.9,
    fireRate: 1.25,
    muzzleSpeed: 390,
    gravityScale: 0.7,
    count: 3,
    spread: 0.42,
    radius: 2.4,
    maxAge: 4.2,
    pierce: 1,
    splashRadius: 0,
    color: 0x00f5d4,
    homingTurnRate: 4.6,
  },
  singularity_cannon: {
    id: 'singularity_cannon',
    name: 'Orbe de Singularité',
    shortName: 'Singularité',
    description: 'Vortex attirant ennemis, débris et tirs avant d’imploser.',
    price: 340,
    damage: 8.5,
    fireRate: 0.65,
    muzzleSpeed: 300,
    gravityScale: 0.45,
    count: 1,
    spread: 0,
    radius: 5.5,
    maxAge: 3.5,
    pierce: 99,
    splashRadius: 95,
    color: 0x9d4edd,
    vortexPullRadius: 155,
  },
};

/**
 * Paramètres globaux d'équilibrage des armes, projectiles, guidage,
 * zones d'explosion, vortex et modificateurs de tir (upgrades / perks).
 */
export const WEAPON_BALANCE = {
  /** Limites et paramètres généraux des projectiles */
  projectiles: {
    maxActive: 240,
    spawnNoseOffset: 5,
    multiShotJitter: 0.04,
    defaultTrailLength: 28,
    singularityTrailLength: 32,
    enemyHitPadding: 2.0,
    asteroidHitPadding: 1.5,
    playerHitPadding: 2.0,
  },

  /** Multiplicateurs issus des améliorations de station liées aux armes */
  upgrades: {
    overclockFireRatePerLevel: 0.18,
    caliberDamagePerLevel: 0.2,
    caliberMuzzleSpeedPerLevel: 0.1,
  },

  /** Bonus temporaires et modules tactiques (perks) affectant les tirs */
  modifiers: {
    overdriveFireRateMul: 1.45,
    solarMasteryFireRatePerStack: 0.25,
    multishotMinSpread: 0.14,
    multishotDamagePerStack: 0.88,
    critChancePerStack: 0.2,
    critDamageMul: 2.0,
    critColor: 0xffd166,
    ricochetDamageMul: 1.25,
    ricochetBouncePadding: 2,
    cryoBaseDuration: 2.0,
    cryoDurationPerStack: 0.6,
  },

  /** Paramètres des dégâts de zone (Mortier & implosion de Singularité) */
  splash: {
    edgeFalloff: 0.55,
    asteroidDamageMul: 0.85,
    singularityImplosionDamageMul: 1.15,
    singularityCameraShake: 8,
  },

  /** Paramètres du guidage des micro-missiles (Essaim Traqueur) */
  homing: {
    acquireRange: 580,
    retainRange: 720,
    switchTargetDistSqRatio: 0.35,
    fallbackBaseSpeed: 390,
    speedBoost: 1.15,
    maxRelSpeedMul: 1.75,
    accelMul: 1.15,
    responseTau: 0.12,
    maxTimeToGo: 2.2,
    minTimeToGo: 0.04,
    maxGravLeadTime: 1.0,
    maxGravLeadSpeedRatio: 0.75,
  },

  /** Paramètres du champ d'attraction gravitationnelle (Orbe de Singularité) */
  vortex: {
    minPullDistSq: 16,
    enemyPullForce: 380,
    enemyPullFalloff: 0.45,
    debrisPullForce: 420,
    enemyProjectilePullForce: 480,
    consumeEnemyProjectileRadius: 22,
  },
} as const;
