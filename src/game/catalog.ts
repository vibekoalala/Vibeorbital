import type {
  CommodityId,
  PlayerShip,
  UpgradeId,
  UpgradeSpec,
  WeaponId,
} from './types';
import { WEAPON_BALANCE, WEAPON_ORDER, WEAPONS } from './weaponConfig';

export { WEAPON_BALANCE, WEAPON_ORDER, WEAPONS };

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
  return (
    (1 + player.upgrades.overclock * WEAPON_BALANCE.upgrades.overclockFireRatePerLevel) *
    player.bonuses.fireRateMul
  );
}

export function getDamageMultiplier(player: PlayerShip): number {
  return (
    (1 + player.upgrades.caliber * WEAPON_BALANCE.upgrades.caliberDamagePerLevel) *
    player.bonuses.damageMul
  );
}

export function getMuzzleSpeedMultiplier(player: PlayerShip): number {
  return 1 + player.upgrades.caliber * WEAPON_BALANCE.upgrades.caliberMuzzleSpeedPerLevel;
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
