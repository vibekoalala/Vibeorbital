import type { AudioSink } from '../core/audio';
import type { Rng } from '../core/context';
import { randRange } from '../core/math';
import type {
  CommodityId,
  GameState,
  PlayerShip,
  Station,
  StationMarketEntry,
  StationSpecialty,
  UpgradeId,
  WeaponId,
} from './types';

export const COMMODITY_ORDER: CommodityId[] = ['iridium', 'he3', 'quantum', 'relic'];

export interface CommodityMeta {
  id: CommodityId;
  name: string;
  basePrice: number;
  color: string;
  hex: number;
}

export const COMMODITIES: Record<CommodityId, CommodityMeta> = {
  iridium: {
    id: 'iridium',
    name: 'Minerai d’Iridium',
    basePrice: 18,
    color: '#72efdd',
    hex: 0x72efdd,
  },
  he3: {
    id: 'he3',
    name: 'Hélium-3 Raffiné',
    basePrice: 32,
    color: '#ffbe55',
    hex: 0xffbe55,
  },
  quantum: {
    id: 'quantum',
    name: 'Cœurs Quantiques',
    basePrice: 58,
    color: '#56cfe1',
    hex: 0x56cfe1,
  },
  relic: {
    id: 'relic',
    name: 'Relique Stellaire',
    basePrice: 95,
    color: '#c77dff',
    hex: 0xc77dff,
  },
};

export interface SpecialtyMeta {
  id: StationSpecialty;
  label: string;
  badgeColor: string;
  weaponDiscount: number;
  upgradeDiscount: number;
  perkLabel: string;
  cheap: CommodityId[];
  expensive: CommodityId[];
  weapons: WeaponId[];
  upgrades: UpgradeId[];
}

export const SPECIALTY_ORDER: StationSpecialty[] = [
  'mining',
  'refinery',
  'tech',
  'military',
  'observatory',
];

export const STATION_SPECIALTIES: Record<StationSpecialty, SpecialtyMeta> = {
  mining: {
    id: 'mining',
    label: 'Colonie Minière',
    badgeColor: '#72efdd',
    weaponDiscount: 1.0,
    upgradeDiscount: 1.0,
    perkLabel: 'Iridium bon marché',
    cheap: ['iridium'],
    expensive: ['quantum', 'he3'],
    weapons: ['pulse_cannon', 'scatter_flak', 'grav_mortar'],
    upgrades: ['thrusters', 'stabilizer', 'magnet', 'shields', 'reactor'],
  },
  refinery: {
    id: 'refinery',
    label: 'Raffinerie Orbitale',
    badgeColor: '#ffbe55',
    weaponDiscount: 1.0,
    upgradeDiscount: 1.0,
    perkLabel: 'Hélium-3 bon marché',
    cheap: ['he3'],
    expensive: ['iridium', 'relic'],
    weapons: ['pulse_cannon', 'scatter_flak', 'seeker_swarm'],
    upgrades: ['thrusters', 'stabilizer', 'reactor', 'overclock', 'warp_drive'],
  },
  tech: {
    id: 'tech',
    label: 'Pôle Technologique',
    badgeColor: '#56cfe1',
    weaponDiscount: 1.0,
    upgradeDiscount: 0.85,
    perkLabel: '-15% Améliorations',
    cheap: ['quantum'],
    expensive: ['iridium', 'relic'],
    weapons: ['pulse_cannon', 'rail_lance', 'seeker_swarm', 'singularity_cannon'],
    upgrades: ['reactor', 'warp_drive', 'emp_nova', 'trajectory_computer', 'drones', 'magnet'],
  },
  military: {
    id: 'military',
    label: 'Bastion Militaire',
    badgeColor: '#ff595e',
    weaponDiscount: 0.85,
    upgradeDiscount: 1.0,
    perkLabel: '-15% Armes',
    cheap: ['iridium'],
    expensive: ['he3', 'quantum'],
    weapons: ['pulse_cannon', 'scatter_flak', 'grav_mortar', 'rail_lance', 'seeker_swarm'],
    upgrades: ['overclock', 'caliber', 'shields', 'drones', 'emp_nova'],
  },
  observatory: {
    id: 'observatory',
    label: 'Observatoire Astral',
    badgeColor: '#c77dff',
    weaponDiscount: 1.0,
    upgradeDiscount: 1.0,
    perkLabel: 'Reliques très demandées',
    cheap: ['quantum'],
    expensive: ['relic'],
    weapons: ['pulse_cannon', 'rail_lance', 'singularity_cannon'],
    upgrades: ['thrusters', 'shields', 'trajectory_computer', 'warp_drive', 'emp_nova', 'caliber'],
  },
};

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

export function getAvailableWeaponsForStation(specialty: StationSpecialty): WeaponId[] {
  return STATION_SPECIALTIES[specialty].weapons;
}

export function getAvailableUpgradesForStation(specialty: StationSpecialty): UpgradeId[] {
  return STATION_SPECIALTIES[specialty].upgrades;
}

export function isWeaponAvailableAtStation(
  specialty: StationSpecialty,
  weaponId: WeaponId,
): boolean {
  return STATION_SPECIALTIES[specialty].weapons.includes(weaponId);
}

export function isUpgradeAvailableAtStation(
  specialty: StationSpecialty,
  upgradeId: UpgradeId,
): boolean {
  return STATION_SPECIALTIES[specialty].upgrades.includes(upgradeId);
}

export function createStationMarket(
  specialty: StationSpecialty,
  rng: Rng = Math.random,
): Record<CommodityId, StationMarketEntry> {
  const meta = STATION_SPECIALTIES[specialty];
  const market = {} as Record<CommodityId, StationMarketEntry>;

  for (let i = 0; i < COMMODITY_ORDER.length; i++) {
    const id = COMMODITY_ORDER[i];
    const base = COMMODITIES[id].basePrice;
    let ratio = randRange(0.92, 1.08, rng);
    let maxStock = 6 + Math.floor(rng() * 5);

    if (meta.cheap.includes(id)) {
      ratio = randRange(0.58, 0.7, rng);
      maxStock = 10 + Math.floor(rng() * 6);
    } else if (meta.expensive.includes(id)) {
      ratio = randRange(1.38, 1.56, rng);
      maxStock = 2 + Math.floor(rng() * 3);
    }

    if (id === 'relic' && !meta.cheap.includes(id)) {
      maxStock = Math.min(maxStock, 2);
    }

    const buyPrice = Math.max(4, Math.round(base * ratio));
    const sellPrice = Math.max(3, Math.round(buyPrice * 0.92));

    market[id] = {
      buyPrice,
      sellPrice,
      stock: maxStock,
      maxStock,
      priceRatio: ratio,
    };
  }

  return market;
}

export function buyCommodity(
  state: GameState,
  station: Station,
  commodityId: CommodityId,
  requestedQty: number,
  sound: AudioSink,
): number {
  const entry = station.market[commodityId];
  const player = state.player;
  const freeSpace = getCargoCapacity(player) - getCargoUsed(player);
  const maxByMoney = Math.floor(player.debris / Math.max(1, entry.buyPrice));
  const qty = Math.max(0, Math.min(requestedQty, entry.stock, freeSpace, maxByMoney));
  if (qty <= 0) return 0;

  const cost = qty * entry.buyPrice;
  player.debris -= cost;
  entry.stock -= qty;
  player.cargo[commodityId] = (player.cargo[commodityId] ?? 0) + qty;
  sound.playBuy();
  return qty;
}

export function sellCommodity(
  state: GameState,
  station: Station,
  commodityId: CommodityId,
  requestedQty: number,
  sound: AudioSink,
): number {
  const entry = station.market[commodityId];
  const player = state.player;
  const owned = player.cargo[commodityId] ?? 0;
  const qty = Math.max(0, Math.min(requestedQty, owned));
  if (qty <= 0) return 0;

  const revenue = qty * entry.sellPrice;
  player.debris += revenue;
  player.totalDebrisCollected += revenue;
  player.score += Math.round(qty * entry.sellPrice * 1.2);
  player.cargo[commodityId] = owned - qty;
  entry.stock = Math.min(entry.maxStock + 8, entry.stock + qty);
  sound.playBuy();
  return qty;
}
