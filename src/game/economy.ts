import type { SoundEngine } from '../audio/soundEngine';
import type { CelestialBody } from '../simulation/body';
import type { VisualEffectEvent } from '../simulation/collisions';
import type { PhysicsConfig } from '../simulation/physics';
import { COMMODITY_ORDER, getCargoCapacity, getCargoUsed } from './catalog';
import { spawnBountyBoss } from './enemies';
import { discoverSystem, pushAlert, pushFloatingText } from './progression';
import { grantPlayerXp } from './roguelite';
import type {
  CommodityId,
  Contract,
  ContractDistanceTier,
  GameState,
  HyperdriveTarget,
  Station,
  StationMarketEntry,
  StationSpecialty,
  UpgradeId,
  WeaponId,
} from './types';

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

const BOSS_NAMES = [
  'Valkyrie Noire',
  'Léviathan Korr',
  'Dreadnought Éclipse',
  'Spectre de Sagittarius',
  'Marteau Solaire',
  'Roi des Cendres',
  'Titan Obscur',
  'Seigneur Vortex',
];

function randRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

export function createStationMarket(specialty: StationSpecialty): Record<CommodityId, StationMarketEntry> {
  const meta = STATION_SPECIALTIES[specialty];
  const market = {} as Record<CommodityId, StationMarketEntry>;

  for (let i = 0; i < COMMODITY_ORDER.length; i++) {
    const id = COMMODITY_ORDER[i];
    const base = COMMODITIES[id].basePrice;
    let ratio = randRange(0.92, 1.08);
    let maxStock = 6 + Math.floor(Math.random() * 5);

    if (meta.cheap.includes(id)) {
      ratio = randRange(0.58, 0.7);
      maxStock = 10 + Math.floor(Math.random() * 6);
    } else if (meta.expensive.includes(id)) {
      ratio = randRange(1.38, 1.56);
      maxStock = 2 + Math.floor(Math.random() * 3);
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
  sound: SoundEngine,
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
  sound: SoundEngine,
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

const TIER_REWARD_MUL: Record<ContractDistanceTier, number> = {
  near: 1.0,
  relay: 1.15,
  deep: 1.35,
};

function distBetween(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, ay - by);
}

function shuffledTiers(): ContractDistanceTier[] {
  const tiers: ContractDistanceTier[] = ['near', 'relay', 'deep'];
  for (let i = tiers.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = tiers[i];
    tiers[i] = tiers[j];
    tiers[j] = tmp;
  }
  return tiers;
}

interface ContractTargetSelection<T> {
  target: T;
  tier: ContractDistanceTier;
  directDist: number;
  effectiveTravelDist: number;
  recommendedRelayStationId?: string;
}

function selectContractTargetByTier<T>(
  candidates: T[],
  tier: ContractDistanceTier,
  station: Station,
  allStations: Station[],
  getPos: (c: T) => { x: number; y: number },
  getSystemName: (c: T) => string,
  getTargetStationId: (c: T) => string | undefined,
): ContractTargetSelection<T> | null {
  if (candidates.length === 0) return null;

  const scored = candidates.map((target) => {
    const pos = getPos(target);
    const targetSys = getSystemName(target);
    const targetStId = getTargetStationId(target);
    const directDist = distBetween(pos.x, pos.y, station.position.x, station.position.y);

    // Closest relay station in a DIFFERENT system than the target (and not origin or target itself)
    let bestRelay: Station | null = null;
    let bestRelayDist = Infinity;
    let bestFarRelay: Station | null = null;
    let bestFarRelayDist = Infinity;
    // Closest reachable station (origin or discovered) outside target system for "deep" metric
    let closestAnchorDist = directDist;

    for (let i = 0; i < allStations.length; i++) {
      const s = allStations[i];
      if (targetStId && s.id === targetStId) continue;
      if (targetSys && s.systemName && s.systemName === targetSys) continue;

      const d = distBetween(s.position.x, s.position.y, pos.x, pos.y);
      if ((s.id === station.id || s.discovered) && d < closestAnchorDist) {
        closestAnchorDist = d;
      }

      if (s.id === station.id) continue;
      if (station.systemName && s.systemName === station.systemName) continue;
      if (d < bestRelayDist) {
        bestRelayDist = d;
        bestRelay = s;
      }
      if (distBetween(s.position.x, s.position.y, station.position.x, station.position.y) >= 4_000 && d < bestFarRelayDist) {
        bestFarRelayDist = d;
        bestFarRelay = s;
      }
    }

    const chosenRelay = bestFarRelay ?? bestRelay;
    const chosenRelayDist = bestFarRelay ? bestFarRelayDist : bestRelayDist;

    return {
      target,
      directDist,
      bestRelay: chosenRelay,
      bestRelayDist: chosenRelayDist,
      closestAnchorDist,
    };
  });

  if (tier === 'near') {
    const sorted = [...scored].sort((a, b) => a.directDist - b.directDist);
    const nearby = sorted.filter((x) => x.directDist <= 12_000);
    const pool = nearby.length > 0 ? nearby.slice(0, 5) : sorted.slice(0, 3);
    const pick = pool[Math.floor(Math.random() * pool.length)];
    return {
      target: pick.target,
      tier: 'near',
      directDist: pick.directDist,
      effectiveTravelDist: pick.directDist,
    };
  }

  if (tier === 'relay') {
    const sortedByDist = [...scored].sort((a, b) => a.directDist - b.directDist);
    const outerStart = Math.floor(sortedByDist.length * 0.5);
    const outerPool = sortedByDist.slice(outerStart).filter((x) => x.bestRelay !== null);
    const closeRelayPool = scored.filter(
      (x) => x.directDist >= 12_000 && x.bestRelay !== null && x.bestRelayDist <= 9_500,
    );
    const fallbackRelayPool = scored.filter((x) => x.bestRelay !== null);
    const pool =
      closeRelayPool.length > 0
        ? closeRelayPool
        : outerPool.length > 0
          ? outerPool
          : fallbackRelayPool;

    if (pool.length > 0) {
      pool.sort((a, b) => a.bestRelayDist - b.bestRelayDist);
      const pick = pool[Math.floor(Math.random() * Math.min(4, pool.length))];
      return {
        target: pick.target,
        tier: 'relay',
        directDist: pick.directDist,
        effectiveTravelDist: pick.bestRelayDist,
        recommendedRelayStationId: pick.bestRelay!.id,
      };
    }
  }

  // 'deep' (or fallback when no relay exists)
  const deepCandidates = scored.filter((x) => x.directDist >= 15_000);
  const deepPool = deepCandidates.length > 0 ? deepCandidates : scored;
  const sortedDeep = [...deepPool].sort((a, b) => b.closestAnchorDist - a.closestAnchorDist);
  const pick = sortedDeep[Math.floor(Math.random() * Math.min(4, sortedDeep.length))];
  return {
    target: pick.target,
    tier: 'deep',
    directDist: pick.directDist,
    effectiveTravelDist: pick.closestAnchorDist,
  };
}

function computeContractReward(
  base: number,
  directDist: number,
  effectiveTravelDist: number,
  tier: ContractDistanceTier,
): number {
  const distBonus = Math.min(320, directDist * 0.008 + effectiveTravelDist * 0.018);
  return Math.round(((base + distBonus) * TIER_REWARD_MUL[tier]) / 10) * 10;
}

export function isStationInContractTargetSystem(
  station: Station,
  contract: Contract | null,
): boolean {
  if (!contract) return false;
  if (contract.targetStationId && contract.targetStationId === station.id) {
    return true;
  }
  if (contract.targetSystemName && station.systemName === contract.targetSystemName) {
    return true;
  }
  return false;
}

export function generateContractsForStation(
  station: Station,
  allStations: Station[],
  bodies: CelestialBody[],
  nextId: () => string,
): Contract[] {
  const contracts: Contract[] = [];
  const tiers = shuffledTiers();

  const isOtherSystemBody = (b: CelestialBody): boolean => {
    if (!station.systemName) return true;
    const sys = b.systemName || b.name;
    return sys !== station.systemName;
  };

  // 1. Bounty contract targeting a planet or sun (preferring another system)
  const allBountyCandidates = bodies.filter(
    (b) => (b.type === 'planet' || b.type === 'sun') && b.id !== station.hostPlanetId,
  );
  const crossBounty = allBountyCandidates.filter(isOtherSystemBody);
  const bountyPool = crossBounty.length > 0 ? crossBounty : allBountyCandidates;
  const bountyPick = selectContractTargetByTier(
    bountyPool,
    tiers[0],
    station,
    allStations,
    (b) => b.position,
    (b) => b.systemName || b.name,
    () => undefined,
  );
  if (bountyPick) {
    const targetBody = bountyPick.target;
    const targetSystemName = targetBody.systemName || targetBody.name;
    const bossName = BOSS_NAMES[Math.floor(Math.random() * BOSS_NAMES.length)];
    const reward = computeContractReward(
      170,
      bountyPick.directDist,
      bountyPick.effectiveTravelDist,
      bountyPick.tier,
    );

    contracts.push({
      id: nextId(),
      type: 'bounty',
      title: `Prime : ${bossName}`,
      description: `Interceptez et éliminez le dreadnought ${bossName} repéré près de ${targetBody.name}.`,
      reward,
      originStationId: station.id,
      targetBodyId: targetBody.id,
      targetBodyName: targetBody.name,
      targetSystemName,
      distanceTier: bountyPick.tier,
      effectiveTravelDist: bountyPick.effectiveTravelDist,
      recommendedRelayStationId: bountyPick.recommendedRelayStationId,
      bossName,
      scanProgress: 0,
      scanRequired: 0,
      completed: false,
    });
  }

  // 2. Delivery contract to another station (preferring another system)
  const allOtherStations = allStations.filter((s) => s.id !== station.id);
  const crossStations = allOtherStations.filter(
    (s) => !station.systemName || s.systemName !== station.systemName,
  );
  const deliveryPool = crossStations.length > 0 ? crossStations : allOtherStations;
  const deliveryPick = selectContractTargetByTier(
    deliveryPool,
    tiers[1],
    station,
    allStations,
    (s) => s.position,
    (s) => s.systemName || s.name,
    (s) => s.id,
  );
  if (deliveryPick) {
    const dest = deliveryPick.target;
    const targetSystemName = dest.systemName || dest.name;
    const reward = computeContractReward(
      110,
      deliveryPick.directDist,
      deliveryPick.effectiveTravelDist,
      deliveryPick.tier,
    );

    contracts.push({
      id: nextId(),
      type: 'delivery',
      title: `Courrier : ${dest.name}`,
      description: `Transportez des données prioritaires et arrimez-vous à ${dest.name}.`,
      reward,
      originStationId: station.id,
      targetStationId: dest.id,
      targetStationName: dest.name,
      targetSystemName,
      distanceTier: deliveryPick.tier,
      effectiveTravelDist: deliveryPick.effectiveTravelDist,
      recommendedRelayStationId: deliveryPick.recommendedRelayStationId,
      scanProgress: 0,
      scanRequired: 0,
      completed: false,
    });
  }

  // 3. Stellar Scan contract around a sun or black hole (preferring another system)
  const allStars = bodies.filter((b) => b.type === 'sun' || b.type === 'black_hole');
  const crossStars = allStars.filter(isOtherSystemBody);
  const starPool = crossStars.length > 0 ? crossStars : allStars;
  const starPick = selectContractTargetByTier(
    starPool,
    tiers[2],
    station,
    allStations,
    (b) => b.position,
    (b) => (b.type === 'black_hole' ? b.name : b.systemName || b.name),
    () => undefined,
  );
  if (starPick) {
    const star = starPick.target;
    const targetSystemName = star.type === 'black_hole' ? star.name : star.systemName || star.name;
    const scanReq = star.type === 'black_hole' ? 4.5 : 3.5;
    const base = star.type === 'black_hole' ? 215 : 140;
    const reward = computeContractReward(
      base,
      starPick.directDist,
      starPick.effectiveTravelDist,
      starPick.tier,
    );

    contracts.push({
      id: nextId(),
      type: 'stellar_scan',
      title: `Analyse : ${star.name}`,
      description: `Maintenez votre vaisseau près de ${star.name} pendant ${scanReq.toFixed(1)} s pour scanner son champ.`,
      reward,
      originStationId: station.id,
      targetBodyId: star.id,
      targetBodyName: star.name,
      targetSystemName,
      distanceTier: starPick.tier,
      effectiveTravelDist: starPick.effectiveTravelDist,
      recommendedRelayStationId: starPick.recommendedRelayStationId,
      scanProgress: 0,
      scanRequired: scanReq,
      completed: false,
    });
  }

  return contracts;
}

export function acceptContract(
  state: GameState,
  contract: Contract,
  bodies: CelestialBody[],
  physics: PhysicsConfig,
  sound: SoundEngine,
): boolean {
  if (state.activeContract) {
    pushAlert(state, 'Terminez ou abandonnez d’abord votre contrat actif.', 'warning', 3.5);
    return false;
  }

  const copy: Contract = { ...contract, scanProgress: 0, completed: false };

  if (copy.type === 'bounty' && copy.targetBodyId) {
    const anchor = bodies.find((b) => b.id === copy.targetBodyId);
    if (!anchor) {
      pushAlert(state, 'La cible astronomique n’existe plus.', 'warning', 3.5);
      return false;
    }
    const boss = spawnBountyBoss(
      state.enemies,
      anchor,
      copy.bossName ?? 'Léviathan Pirate',
      physics,
      () => `en-${state.nextEntityId++}`,
    );
    copy.targetEnemyId = boss.id;
  }

  // Remove from origin station list
  const origin = state.stations.find((s) => s.id === contract.originStationId);
  if (origin) {
    origin.contracts = origin.contracts.filter((c) => c.id !== contract.id);
  }

  state.activeContract = copy;
  pushAlert(state, `Contrat accepté : ${copy.title}`, 'info', 3.8);
  sound.playBuy();
  return true;
}

export function completeActiveContract(state: GameState, sound: SoundEngine): void {
  const contract = state.activeContract;
  if (!contract || contract.completed) return;

  contract.completed = true;
  state.player.debris += contract.reward;
  state.player.totalDebrisCollected += contract.reward;
  state.player.score += 450;
  state.player.contractsCompleted++;
  pushAlert(
    state,
    `Contrat terminé : ${contract.title} (+${contract.reward} ◆, +450 pts) !`,
    'success',
    5.2,
  );
  pushFloatingText(
    state,
    state.player.position.x,
    state.player.position.y - 24,
    `★ CONTRAT +${contract.reward} ◆`,
    '#ffe66d',
    2.0,
  );
  sound.playContractComplete();
  grantPlayerXp(state, 90, sound);
  state.activeContract = null;
}

export function abandonActiveContract(state: GameState): void {
  if (!state.activeContract) return;
  const { title, targetEnemyId } = state.activeContract;
  if (targetEnemyId) {
    const target = state.enemies.find((e) => e.id === targetEnemyId);
    if (target) {
      target.isContractTarget = false;
    }
  }
  state.activeContract = null;
  pushAlert(state, `Contrat abandonné : ${title}`, 'warning', 3.0);
}

export function stepContracts(
  state: GameState,
  bodies: CelestialBody[],
  dt: number,
  sound: SoundEngine,
): void {
  const c = state.activeContract;
  if (!c || c.completed) return;

  if (c.type === 'bounty') {
    const alive = state.enemies.some((e) => e.id === c.targetEnemyId && e.hp > 0);
    if (!alive) {
      if (c.targetDefeated) {
        completeActiveContract(state, sound);
      } else {
        pushAlert(
          state,
          `Contrat annulé : ${c.bossName ?? 'la cible'} détruit hors combat.`,
          'warning',
          4.0,
        );
        state.activeContract = null;
      }
    }
    return;
  }

  if (c.type === 'delivery') {
    const exists = state.stations.some((s) => s.id === c.targetStationId);
    if (!exists) {
      pushAlert(state, `Contrat annulé : ${c.targetStationName ?? 'station'} détruite.`, 'warning', 4.0);
      state.activeContract = null;
      return;
    }
    if (state.player.dockedStationId === c.targetStationId) {
      completeActiveContract(state, sound);
    }
    return;
  }

  if (c.type === 'stellar_scan' && c.targetBodyId) {
    const body = bodies.find((b) => b.id === c.targetBodyId);
    if (!body) {
      pushAlert(state, `Contrat annulé : ${c.targetBodyName ?? 'astre'} détruit.`, 'warning', 4.0);
      state.activeContract = null;
      return;
    }
    if (state.player.dockedStationId || state.player.gameOver) return;
    const dist = Math.hypot(
      state.player.position.x - body.position.x,
      state.player.position.y - body.position.y,
    );
    const scanR = body.radius * 5.8 + 75;
    if (dist <= scanR) {
      c.scanProgress = Math.min(c.scanRequired, c.scanProgress + dt);
      if (c.scanProgress >= c.scanRequired) {
        completeActiveContract(state, sound);
      }
    }
  }
}

export function getHyperdriveJumpCost(state: GameState): number {
  return state.player.upgrades.reactor >= 3 ? 0 : 15;
}

export function getHyperdriveTargets(
  state: GameState,
  currentStation: Station,
): HyperdriveTarget[] {
  const isDifferentSystem = (s: Station): boolean =>
    s.id !== currentStation.id &&
    (!currentStation.systemName || s.systemName !== currentStation.systemName);

  const distOf = (s: Station): number =>
    distBetween(s.position.x, s.position.y, currentStation.position.x, currentStation.position.y);

  const blockedReasonFor = (s: Station): string | null =>
    isStationInContractTargetSystem(s, state.activeContract)
      ? 'Système cible de mission — sautez vers un relais voisin'
      : null;

  const addedIds = new Set<string>();
  const targets: HyperdriveTarget[] = [];

  const otherSystemStations = state.stations.filter(isDifferentSystem);

  // Collect recommended relays from both the active contract and offered contracts at this station
  const missionRelayByStationId = new Map<string, string>();
  if (state.activeContract?.recommendedRelayStationId) {
    missionRelayByStationId.set(
      state.activeContract.recommendedRelayStationId,
      state.activeContract.targetSystemName ??
        state.activeContract.targetBodyName ??
        state.activeContract.targetStationName ??
        '',
    );
  }
  for (let i = 0; i < currentStation.contracts.length; i++) {
    const c = currentStation.contracts[i];
    if (c.recommendedRelayStationId && !missionRelayByStationId.has(c.recommendedRelayStationId)) {
      missionRelayByStationId.set(
        c.recommendedRelayStationId,
        c.targetSystemName ?? c.targetBodyName ?? c.targetStationName ?? '',
      );
    }
  }

  // 1. Discovered stations outside the current station's system
  for (let i = 0; i < otherSystemStations.length; i++) {
    const s = otherSystemStations[i];
    if (!s.discovered) continue;
    const blockedReason = blockedReasonFor(s);
    const relayForSystem = !blockedReason ? missionRelayByStationId.get(s.id) : undefined;
    addedIds.add(s.id);
    targets.push({
      station: s,
      distance: distOf(s),
      kind: relayForSystem !== undefined ? 'mission_relay' : 'discovered',
      blockedReason,
      ...(relayForSystem ? { relayForSystem } : {}),
    });
  }

  // 2. Recommended mission relays (neighboring systems, never the active contract's exact target system)
  for (const [recRelayId, relayForSystem] of missionRelayByStationId.entries()) {
    if (addedIds.has(recRelayId)) continue;
    const recRelay = otherSystemStations.find((s) => s.id === recRelayId);
    if (recRelay && !isStationInContractTargetSystem(recRelay, state.activeContract)) {
      addedIds.add(recRelay.id);
      targets.push({
        station: recRelay,
        distance: distOf(recRelay),
        kind: 'mission_relay',
        blockedReason: null,
        ...(relayForSystem ? { relayForSystem } : {}),
      });
    }
  }

  // 3. Generic undiscovered long-range relay outside current system (prefer >= 5 000 u away)
  const undiscovered = otherSystemStations.filter((s) => !s.discovered && !addedIds.has(s.id));
  const unblockedUndiscovered = undiscovered.filter(
    (s) => !isStationInContractTargetSystem(s, state.activeContract),
  );
  const relayCandidates = unblockedUndiscovered.length > 0 ? unblockedUndiscovered : undiscovered;
  if (relayCandidates.length > 0) {
    const farCandidates = relayCandidates.filter((s) => distOf(s) >= 5_000);
    let chosen: Station;
    if (farCandidates.length > 0) {
      farCandidates.sort((a, b) => distOf(a) - distOf(b));
      chosen = farCandidates[0];
    } else {
      relayCandidates.sort((a, b) => distOf(b) - distOf(a));
      chosen = relayCandidates[0];
    }
    addedIds.add(chosen.id);
    targets.push({
      station: chosen,
      distance: distOf(chosen),
      kind: 'relay',
      blockedReason: blockedReasonFor(chosen),
    });
  }

  targets.sort((a, b) => a.distance - b.distance);
  return targets;
}

export function executeHyperdriveJump(
  state: GameState,
  targetStation: Station,
  effects: VisualEffectEvent[],
  sound: SoundEngine,
): boolean {
  if (isStationInContractTargetSystem(targetStation, state.activeContract)) {
    pushAlert(
      state,
      'Hyperdrive bloqué : saut direct interdit dans le système cible de la mission. Utilisez un relais voisin.',
      'warning',
      4.2,
    );
    return false;
  }

  const cost = getHyperdriveJumpCost(state);
  if (state.player.debris < cost) {
    pushAlert(state, `Hyperdrive : ${cost} ◆ requis.`, 'warning', 3.0);
    return false;
  }

  const originX = state.player.position.x;
  const originY = state.player.position.y;
  state.player.debris -= cost;
  state.player.dockedStationId = null;
  state.player.dockedState = null;
  state.shopOpen = false;

  const angle = Math.random() * Math.PI * 2;
  const destX = targetStation.position.x + Math.cos(angle) * 110;
  const destY = targetStation.position.y + Math.sin(angle) * 110;
  state.player.prevPosition.x = destX;
  state.player.prevPosition.y = destY;
  state.player.position.x = destX;
  state.player.position.y = destY;
  state.player.velocity.x = targetStation.velocity.x;
  state.player.velocity.y = targetStation.velocity.y;
  state.player.trail.head = 0;
  state.player.trail.count = 0;
  targetStation.discovered = true;
  discoverSystem(state, targetStation.systemName, destX, destY, sound);

  effects.push(
    {
      kind: 'warp_flash',
      x: originX,
      y: originY,
      radius: 10,
      maxRadius: 95,
      color: 0x56cfe1,
      secondaryColor: 0xffffff,
      duration: 0.55,
    },
    {
      kind: 'warp_flash',
      x: destX,
      y: destY,
      radius: 12,
      maxRadius: 120,
      color: 0xc77dff,
      secondaryColor: 0xffffff,
      duration: 0.7,
    },
  );
  state.pendingShake = Math.max(state.pendingShake, 12);
  pushAlert(
    state,
    `Saut Hyperdrive vers ${targetStation.name}${cost > 0 ? ` (-${cost} ◆)` : ' (gratuit)'}`,
    'success',
    3.6,
  );
  sound.playWarp();
  return true;
}
