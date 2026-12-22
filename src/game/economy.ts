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
  GameState,
  Station,
  StationMarketEntry,
  StationSpecialty,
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
  },
};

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

export function generateContractsForStation(
  station: Station,
  allStations: Station[],
  bodies: CelestialBody[],
  nextId: () => string,
): Contract[] {
  const contracts: Contract[] = [];

  // 1. Bounty contract targeting a nearby planet or sun
  const targetCandidates = bodies.filter(
    (b) => (b.type === 'planet' || b.type === 'sun') && b.id !== station.hostPlanetId,
  );
  if (targetCandidates.length > 0) {
    targetCandidates.sort(
      (a, b) =>
        Math.hypot(a.position.x - station.position.x, a.position.y - station.position.y) -
        Math.hypot(b.position.x - station.position.x, b.position.y - station.position.y),
    );
    const pool = targetCandidates.slice(0, Math.min(8, targetCandidates.length));
    const targetBody = pool[Math.floor(Math.random() * pool.length)];
    const bossName = BOSS_NAMES[Math.floor(Math.random() * BOSS_NAMES.length)];
    const dist = Math.hypot(
      targetBody.position.x - station.position.x,
      targetBody.position.y - station.position.y,
    );
    const reward = Math.round((190 + Math.min(dist * 0.025, 130)) / 10) * 10;

    contracts.push({
      id: nextId(),
      type: 'bounty',
      title: `Prime : ${bossName}`,
      description: `Interceptez et éliminez le dreadnought ${bossName} repéré près de ${targetBody.name}.`,
      reward,
      originStationId: station.id,
      targetBodyId: targetBody.id,
      targetBodyName: targetBody.name,
      bossName,
      scanProgress: 0,
      scanRequired: 0,
      completed: false,
    });
  }

  // 2. Delivery contract to another station
  const otherStations = allStations.filter((s) => s.id !== station.id);
  if (otherStations.length > 0) {
    otherStations.sort(
      (a, b) =>
        Math.hypot(a.position.x - station.position.x, a.position.y - station.position.y) -
        Math.hypot(b.position.x - station.position.x, b.position.y - station.position.y),
    );
    const pool = otherStations.slice(0, Math.min(6, otherStations.length));
    const dest = pool[Math.floor(Math.random() * pool.length)];
    const dist = Math.hypot(dest.position.x - station.position.x, dest.position.y - station.position.y);
    const reward = Math.round((105 + Math.min(dist * 0.02, 160)) / 10) * 10;

    contracts.push({
      id: nextId(),
      type: 'delivery',
      title: `Courrier : ${dest.name}`,
      description: `Transportez des données prioritaires et arrimez-vous à ${dest.name}.`,
      reward,
      originStationId: station.id,
      targetStationId: dest.id,
      targetStationName: dest.name,
      scanProgress: 0,
      scanRequired: 0,
      completed: false,
    });
  }

  // 3. Stellar Scan contract around a sun or black hole
  const stars = bodies.filter((b) => b.type === 'sun' || b.type === 'black_hole');
  if (stars.length > 0) {
    stars.sort(
      (a, b) =>
        Math.hypot(a.position.x - station.position.x, a.position.y - station.position.y) -
        Math.hypot(b.position.x - station.position.x, b.position.y - station.position.y),
    );
    const pool = stars.slice(0, Math.min(5, stars.length));
    const star = pool[Math.floor(Math.random() * pool.length)];
    const scanReq = star.type === 'black_hole' ? 4.5 : 3.5;
    const reward = star.type === 'black_hole' ? 240 : 155;

    contracts.push({
      id: nextId(),
      type: 'stellar_scan',
      title: `Analyse : ${star.name}`,
      description: `Maintenez votre vaisseau près de ${star.name} pendant ${scanReq.toFixed(1)} s pour scanner son champ.`,
      reward,
      originStationId: station.id,
      targetBodyId: star.id,
      targetBodyName: star.name,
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

export function executeHyperdriveJump(
  state: GameState,
  targetStation: Station,
  effects: VisualEffectEvent[],
  sound: SoundEngine,
): boolean {
  const cost = getHyperdriveJumpCost(state);
  if (state.player.debris < cost) {
    pushAlert(state, `Hyperdrive : ${cost} ◆ requis.`, 'warning', 3.0);
    return false;
  }

  const originX = state.player.position.x;
  const originY = state.player.position.y;
  state.player.debris -= cost;
  state.player.dockedStationId = null;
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
