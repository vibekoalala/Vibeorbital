import type {
  PlayerShip,
  UpgradeId,
  UpgradeSpec,
  WeaponId,
} from './types';
import { PERK_BALANCE } from './rogueliteConfig';
import { COMMODITY_ORDER, getCargoCapacity, getCargoUsed } from './trade';
import { WEAPON_BALANCE, WEAPON_ORDER, WEAPONS } from './weaponConfig';

export { COMMODITY_ORDER, getCargoCapacity, getCargoUsed, WEAPON_BALANCE, WEAPON_ORDER, WEAPONS };

export const UPGRADE_ORDER: UpgradeId[] = [
  'thrusters',
  'stabilizer',
  'overclock',
  'caliber',
  'magnet',
  'shields',
  'reactor',
  'drones',
  'warp_drive',
  'emp_nova',
  'trajectory_computer',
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
  warp_drive: {
    id: 'warp_drive',
    name: 'Module Saut Warp',
    description:
      'Niv. 1 : débloque le Saut Warp [X]. Niv. 2–5 : réduit recharge/énergie et augmente la portée.',
    baseCost: 50,
    maxLevel: 5,
    bonusLabel: 'Débloque Warp · +35 u, -12% rech. / niv.',
  },
  emp_nova: {
    id: 'emp_nova',
    name: 'Générateur Nova IEM',
    description:
      'Niv. 1 : débloque la Nova IEM [C]. Niv. 2–5 : augmente rayon, dégâts, étourdissement et réduit recharge/énergie.',
    baseCost: 55,
    maxLevel: 5,
    bonusLabel: 'Débloque IEM · +35 u, +dégâts, -12% rech.',
  },
  trajectory_computer: {
    id: 'trajectory_computer',
    name: 'Calculateur de Trajectoire',
    description:
      'Étend la durée de prédiction orbitale (également appliquée au mode système solaire).',
    baseCost: 25,
    maxLevel: 5,
    bonusLabel: '+2.0 s de prédiction / niv. (2 s → 12 s)',
  },
};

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

export function getFireRateMultiplier(
  player: Pick<PlayerShip, 'upgrades' | 'bonuses'>,
): number {
  return (
    (1 + player.upgrades.overclock * WEAPON_BALANCE.upgrades.overclockFireRatePerLevel) *
    player.bonuses.fireRateMul
  );
}

export function getDamageMultiplier(
  player: Pick<PlayerShip, 'upgrades' | 'bonuses'>,
): number {
  return (
    (1 + player.upgrades.caliber * WEAPON_BALANCE.upgrades.caliberDamagePerLevel) *
    player.bonuses.damageMul
  );
}

export function getMuzzleSpeedMultiplier(
  player: Pick<PlayerShip, 'upgrades'>,
): number {
  return 1 + player.upgrades.caliber * WEAPON_BALANCE.upgrades.caliberMuzzleSpeedPerLevel;
}

export function getMagnetRadius(player: PlayerShip): number {
  const perkStacks = player.perks.hyper_magnet ?? 0;
  return (
    95 *
    (1 + player.upgrades.magnet * 0.45) *
    player.bonuses.magnetMul *
    (1 + perkStacks * PERK_BALANCE.hyperMagnetRadiusPerStack)
  );
}

export function getMagnetPullSpeed(player: PlayerShip): number {
  return 240 * (1 + player.upgrades.magnet * 0.28);
}

export function getMaxHull(
  player: Pick<PlayerShip, 'upgrades' | 'bonuses' | 'perks'>,
): number {
  const armorStacks = player.perks.armor_plating ?? 0;
  return Math.round(
    (100 + player.upgrades.shields * 25) * player.bonuses.hullMul +
      armorStacks * PERK_BALANCE.armorPlatingHullBonus,
  );
}

export function getMaxShield(
  player: Pick<PlayerShip, 'upgrades' | 'bonuses'>,
): number {
  return Math.round((80 + player.upgrades.shields * 28) * player.bonuses.shieldMul);
}

export function getShieldRegenRate(player: PlayerShip): number {
  return (20 + player.upgrades.shields * 9) * player.bonuses.shieldMul;
}

export function getMaxEnergy(
  player: Pick<PlayerShip, 'upgrades' | 'bonuses'>,
): number {
  return Math.round((100 + player.upgrades.reactor * 25) * player.bonuses.energyMul);
}

export function getEnergyRegenRate(player: PlayerShip): number {
  return 24 * (1 + player.upgrades.reactor * 0.32) * player.bonuses.energyMul;
}

export function hasWarpDrive(player: PlayerShip): boolean {
  return player.upgrades.warp_drive > 0;
}

export function hasEmpNova(player: PlayerShip): boolean {
  return player.upgrades.emp_nova > 0;
}

export function getWarpStats(
  player: Pick<PlayerShip, 'upgrades' | 'bonuses'>,
): {
  unlocked: boolean;
  cooldown: number;
  energyCost: number;
  maxDist: number;
  impulse: number;
} {
  const lv = player.upgrades.warp_drive;
  const extra = Math.max(0, lv - 1);
  return {
    unlocked: lv > 0,
    cooldown: Math.max(0.75, 2.2 * Math.pow(0.88, extra) * player.bonuses.warpCdMul),
    energyCost: Math.max(12, Math.round(32 - extra * 3)),
    maxDist: Math.round(260 + extra * 35),
    impulse: 135 + extra * 15,
  };
}

export function getEmpStats(
  player: Pick<PlayerShip, 'upgrades' | 'bonuses'>,
): {
  unlocked: boolean;
  cooldown: number;
  energyCost: number;
  radius: number;
  damage: number;
  stunDuration: number;
} {
  const lv = player.upgrades.emp_nova;
  const extra = Math.max(0, lv - 1);
  return {
    unlocked: lv > 0,
    cooldown: Math.max(1.8, 5.5 * Math.pow(0.88, extra) * player.bonuses.empCdMul),
    energyCost: Math.max(16, Math.round(40 - extra * 4)),
    radius: Math.round(265 + extra * 35),
    damage: (3.5 + extra * 1.4) * getDamageMultiplier(player),
    stunDuration: 2.8 + extra * 0.4,
  };
}

export function getTrajectoryPredictionDuration(player: PlayerShip): number {
  return 2.0 + player.upgrades.trajectory_computer * 2.0;
}

export function hasSolarTrajectoryPrediction(player: PlayerShip): boolean {
  return (player.perks.orbital_computer ?? 0) > 0;
}
