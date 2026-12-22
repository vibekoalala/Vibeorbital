import type {
  CommodityId,
  PlayerShip,
  UpgradeId,
  UpgradeSpec,
  WeaponId,
  WeaponSpec,
} from './types';

export const WEAPON_ORDER: WeaponId[] = [
  'pulse_cannon',
  'twin_autocannon',
  'scatter_flak',
  'grav_mortar',
  'rail_lance',
  'seeker_swarm',
  'singularity_cannon',
];

export const WEAPONS: Record<WeaponId, WeaponSpec> = {
  pulse_cannon: {
    id: 'pulse_cannon',
    name: 'Canon à Impulsions',
    shortName: 'Impulsion',
    description: 'Tir rapide équilibré qui suit la gravité locale.',
    price: 0,
    damage: 1,
    fireRate: 9.0,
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
    shortName: 'Autocanon',
    description: 'Deux canons parallèles à forte cadence.',
    price: 45,
    damage: 1,
    fireRate: 10.5,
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
    shortName: 'Mitraille',
    description: 'Salve de 5 projectiles incurvés pour les hordes.',
    price: 90,
    damage: 1.2,
    fireRate: 3.6,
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
    shortName: 'Mortier',
    description: 'Obus lourd très courbé avec explosion de zone.',
    price: 150,
    damage: 5,
    fireRate: 2.1,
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
    shortName: 'Railgun',
    description: 'Trait hyper-véloce perforant jusqu’à 3 cibles.',
    price: 240,
    damage: 7,
    fireRate: 2.7,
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
  seeker_swarm: {
    id: 'seeker_swarm',
    name: 'Essaim Traqueur',
    shortName: 'Traqueurs',
    description: 'Salve de 3 micro-missiles guidés vers les ennemis proches.',
    price: 195,
    damage: 1.9,
    fireRate: 2.5,
    muzzleSpeed: 390,
    gravityScale: 0.7,
    count: 3,
    spread: 0.42,
    lateralOffset: 0,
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
    fireRate: 1.15,
    muzzleSpeed: 300,
    gravityScale: 0.45,
    count: 1,
    spread: 0,
    lateralOffset: 0,
    radius: 5.5,
    maxAge: 3.5,
    pierce: 99,
    splashRadius: 95,
    color: 0x9d4edd,
    vortexPullRadius: 155,
  },
};

export const UPGRADE_ORDER: UpgradeId[] = [
  'thrusters',
  'stabilizer',
  'overclock',
  'caliber',
  'magnet',
  'shields',
  'reactor',
  'drones',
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
    description: 'Frein relatif plus fort, tolérance d’arrimage et soute élargies.',
    baseCost: 25,
    maxLevel: 5,
    bonusLabel: '+30% frein, +4 soute / niv.',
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
    description: 'Attire les débris et bonus plus loin et plus rapidement.',
    baseCost: 25,
    maxLevel: 5,
    bonusLabel: '+45% portée aimant / niv.',
  },
  shields: {
    id: 'shields',
    name: 'Bouclier Déflecteur',
    description: 'Renforce la coque, la capacité du bouclier et sa régénération.',
    baseCost: 35,
    maxLevel: 5,
    bonusLabel: '+28 bouclier, +25 coque / niv.',
  },
  reactor: {
    id: 'reactor',
    name: 'Réacteur Solaire',
    description: 'Augmente l’énergie et sa recharge. Niv. 3+ : Hyperdrive gratuit.',
    baseCost: 35,
    maxLevel: 5,
    bonusLabel: '+25 énergie, +32% recharge / niv.',
  },
  drones: {
    id: 'drones',
    name: 'Drones de Défense',
    description: 'Déploie un drone laser orbital qui tire sur ennemis et astéroïdes.',
    baseCost: 65,
    maxLevel: 3,
    bonusLabel: '+1 drone laser orbital / niv.',
  },
};

export const COMMODITY_ORDER: CommodityId[] = ['iridium', 'he3', 'quantum', 'relic'];

export function getUpgradeCost(id: UpgradeId, currentLevel: number, discountMul = 1.0): number {
  const spec = UPGRADES[id];
  const raw = spec.baseCost * Math.pow(1.65, currentLevel) * discountMul;
  return Math.max(5, Math.round(raw / 5) * 5);
}

export function getWeaponPrice(id: WeaponId, discountMul = 1.0): number {
  const base = WEAPONS[id].price;
  if (base <= 0) return 0;
  return Math.max(5, Math.round((base * discountMul) / 5) * 5);
}

export function getShipThrust(player: PlayerShip): number {
  return 280 * (1 + player.upgrades.thrusters * 0.22) * player.bonuses.thrustMul;
}

export function getShipBrakeAccel(player: PlayerShip): number {
  return 360 * (1 + player.upgrades.stabilizer * 0.30) * player.bonuses.thrustMul;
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
  return (1 + player.upgrades.overclock * 0.18) * player.bonuses.fireRateMul;
}

export function getDamageMultiplier(player: PlayerShip): number {
  return (1 + player.upgrades.caliber * 0.20) * player.bonuses.damageMul;
}

export function getMuzzleSpeedMultiplier(player: PlayerShip): number {
  return 1 + player.upgrades.caliber * 0.10;
}

export function getMagnetRadius(player: PlayerShip): number {
  const perkStacks = player.perks.hyper_magnet ?? 0;
  return 95 * (1 + player.upgrades.magnet * 0.45) * player.bonuses.magnetMul * (1 + perkStacks * 0.8);
}

export function getMagnetPullSpeed(player: PlayerShip): number {
  return 240 * (1 + player.upgrades.magnet * 0.28);
}

export function getMaxHull(player: PlayerShip): number {
  const armorStacks = player.perks.armor_plating ?? 0;
  return Math.round((100 + player.upgrades.shields * 25) * player.bonuses.hullMul + armorStacks * 35);
}

export function getMaxShield(player: PlayerShip): number {
  return Math.round((80 + player.upgrades.shields * 28) * player.bonuses.shieldMul);
}

export function getShieldRegenRate(player: PlayerShip): number {
  return (20 + player.upgrades.shields * 9) * player.bonuses.shieldMul;
}

export function getMaxEnergy(player: PlayerShip): number {
  return Math.round((100 + player.upgrades.reactor * 25) * player.bonuses.energyMul);
}

export function getEnergyRegenRate(player: PlayerShip): number {
  return 24 * (1 + player.upgrades.reactor * 0.32) * player.bonuses.energyMul;
}

export function getCargoCapacity(player: PlayerShip): number {
  return 12 + player.upgrades.stabilizer * 4;
}

export function getCargoUsed(player: PlayerShip): number {
  let total = 0;
  for (let i = 0; i < COMMODITY_ORDER.length; i++) {
    total += player.cargo[COMMODITY_ORDER[i]] ?? 0;
  }
  return total;
}
