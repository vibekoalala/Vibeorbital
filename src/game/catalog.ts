import type { PlayerShip, UpgradeId, UpgradeSpec, WeaponId, WeaponSpec } from './types';

export const WEAPON_ORDER: WeaponId[] = [
  'pulse_cannon',
  'twin_autocannon',
  'scatter_flak',
  'grav_mortar',
  'rail_lance',
];

export const WEAPONS: Record<WeaponId, WeaponSpec> = {
  pulse_cannon: {
    id: 'pulse_cannon',
    name: 'Canon à Impulsions',
    description: 'Tir rapide équilibré qui suit la gravité locale.',
    price: 0,
    damage: 1,
    fireRate: 5.5,
    muzzleSpeed: 520,
    gravityScale: 1.0,
    count: 1,
    spread: 0.01,
    lateralOffset: 0,
    radius: 2.2,
    maxAge: 3.6,
    pierce: 1,
    splashRadius: 0,
    color: 0x56cfe1,
  },
  twin_autocannon: {
    id: 'twin_autocannon',
    name: 'Double Autocanon',
    description: 'Deux canons parallèles à forte cadence.',
    price: 45,
    damage: 1,
    fireRate: 6.2,
    muzzleSpeed: 560,
    gravityScale: 1.0,
    count: 2,
    spread: 0.03,
    lateralOffset: 2.2,
    radius: 2.0,
    maxAge: 3.4,
    pierce: 1,
    splashRadius: 0,
    color: 0x80ff72,
  },
  scatter_flak: {
    id: 'scatter_flak',
    name: 'Canon Mitraille',
    description: 'Salve de 5 projectiles incurvés pour les hordes.',
    price: 90,
    damage: 1.2,
    fireRate: 2.2,
    muzzleSpeed: 460,
    gravityScale: 1.15,
    count: 5,
    spread: 0.34,
    lateralOffset: 0,
    radius: 2.3,
    maxAge: 2.4,
    pierce: 1,
    splashRadius: 0,
    color: 0xffbe55,
  },
  grav_mortar: {
    id: 'grav_mortar',
    name: 'Mortier Gravitationnel',
    description: 'Obus lourd très courbé avec explosion de zone.',
    price: 150,
    damage: 5,
    fireRate: 1.25,
    muzzleSpeed: 340,
    gravityScale: 1.35,
    count: 1,
    spread: 0.01,
    lateralOffset: 0,
    radius: 4.0,
    maxAge: 5.5,
    pierce: 1,
    splashRadius: 60,
    color: 0xff6b6b,
  },
  rail_lance: {
    id: 'rail_lance',
    name: 'Lance Railgun',
    description: 'Trait hyper-véloce perforant jusqu’à 3 cibles.',
    price: 240,
    damage: 7,
    fireRate: 1.6,
    muzzleSpeed: 900,
    gravityScale: 0.85,
    count: 1,
    spread: 0.0,
    lateralOffset: 0,
    radius: 2.8,
    maxAge: 4.5,
    pierce: 3,
    splashRadius: 0,
    color: 0xc77dff,
  },
};

export const UPGRADE_ORDER: UpgradeId[] = [
  'thrusters',
  'stabilizer',
  'overclock',
  'caliber',
  'magnet',
];

export const UPGRADES: Record<UpgradeId, UpgradeSpec> = {
  thrusters: {
    id: 'thrusters',
    name: 'Propulseurs',
    description: 'Augmente l’accélération de vol et le boost.',
    baseCost: 30,
    maxLevel: 5,
    bonusLabel: '+22% poussée / niv.',
  },
  stabilizer: {
    id: 'stabilizer',
    name: 'Stabilisateur d’Arrimage',
    description: 'Frein relatif plus fort et tolérance d’arrimage élargie.',
    baseCost: 25,
    maxLevel: 5,
    bonusLabel: '+30% frein, +18% tol. / niv.',
  },
  overclock: {
    id: 'overclock',
    name: 'Cadence de Tir',
    description: 'Accélère la fréquence de tir de toutes les armes.',
    baseCost: 35,
    maxLevel: 5,
    bonusLabel: '+18% cadence / niv.',
  },
  caliber: {
    id: 'caliber',
    name: 'Surcharge Balistique',
    description: 'Augmente les dégâts et la vitesse initiale des balles.',
    baseCost: 40,
    maxLevel: 5,
    bonusLabel: '+20% dégâts, +10% vélocité / niv.',
  },
  magnet: {
    id: 'magnet',
    name: 'Collecteur Magnétique',
    description: 'Attire les débris plus loin et plus rapidement.',
    baseCost: 25,
    maxLevel: 5,
    bonusLabel: '+45% portée aimant / niv.',
  },
};

export function getUpgradeCost(id: UpgradeId, currentLevel: number): number {
  const spec = UPGRADES[id];
  const raw = spec.baseCost * Math.pow(1.65, currentLevel);
  return Math.round(raw / 5) * 5;
}

export function getShipThrust(player: PlayerShip): number {
  return 260 * (1 + player.upgrades.thrusters * 0.22);
}

export function getShipBrakeAccel(player: PlayerShip): number {
  return 340 * (1 + player.upgrades.stabilizer * 0.30);
}

export function getDockTolerances(player: PlayerShip): {
  maxDistance: number;
  maxRelSpeed: number;
} {
  const bonus = 1 + player.upgrades.stabilizer * 0.18;
  return {
    maxDistance: 54 * bonus,
    maxRelSpeed: 58 * bonus,
  };
}

export function getFireRateMultiplier(player: PlayerShip): number {
  return 1 + player.upgrades.overclock * 0.18;
}

export function getDamageMultiplier(player: PlayerShip): number {
  return 1 + player.upgrades.caliber * 0.20;
}

export function getMuzzleSpeedMultiplier(player: PlayerShip): number {
  return 1 + player.upgrades.caliber * 0.10;
}

export function getMagnetRadius(player: PlayerShip): number {
  return 95 * (1 + player.upgrades.magnet * 0.45);
}

export function getMagnetPullSpeed(player: PlayerShip): number {
  return 240 * (1 + player.upgrades.magnet * 0.28);
}
