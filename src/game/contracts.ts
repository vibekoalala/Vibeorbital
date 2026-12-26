import type { AudioSink } from '../core/audio';
import type { Rng, StepContext } from '../core/context';
import type { CelestialBody } from '../simulation/body';
import type { PhysicsConfig } from '../simulation/physics';
import { spawnBountyBoss } from './enemySpawning';
import { pushAlert, pushFloatingText } from './feedback';
import { grantPlayerXp } from './perks';
import type {
  Contract,
  ContractDistanceTier,
  GameState,
  Station,
} from './types';

export const BOSS_NAMES = [
  'Valkyrie Noire',
  'Léviathan Korr',
  'Dreadnought Éclipse',
  'Spectre de Sagittarius',
  'Marteau Solaire',
  'Roi des Cendres',
  'Titan Obscur',
  'Seigneur Vortex',
];

const TIER_REWARD_MUL: Record<ContractDistanceTier, number> = {
  near: 1.0,
  relay: 1.15,
  deep: 1.35,
};

function distBetween(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, ay - by);
}

function shuffledTiers(rng: Rng): ContractDistanceTier[] {
  const tiers: ContractDistanceTier[] = ['near', 'relay', 'deep'];
  for (let i = tiers.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = tiers[i];
    tiers[i] = tiers[j];
    tiers[j] = tmp;
  }
  return tiers;
}

interface ScoredContractCandidate<T> {
  target: T;
  directDist: number;
  bestRelay: Station | null;
  bestRelayDist: number;
  closestAnchorDist: number;
}

interface ContractTargetSelection<T> {
  target: T;
  tier: ContractDistanceTier;
  directDist: number;
  effectiveTravelDist: number;
  recommendedRelayStationId?: string;
}

function scoreContractCandidate<T>(
  target: T,
  station: Station,
  allStations: Station[],
  pos: { x: number; y: number },
  targetSys: string,
  targetStId: string | undefined,
): ScoredContractCandidate<T> {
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
    if (
      distBetween(s.position.x, s.position.y, station.position.x, station.position.y) >= 4_000 &&
      d < bestFarRelayDist
    ) {
      bestFarRelayDist = d;
      bestFarRelay = s;
    }
  }

  return {
    target,
    directDist,
    bestRelay: bestFarRelay ?? bestRelay,
    bestRelayDist: bestFarRelay ? bestFarRelayDist : bestRelayDist,
    closestAnchorDist,
  };
}

function selectContractTargetByTier<T>(
  candidates: T[],
  tier: ContractDistanceTier,
  station: Station,
  allStations: Station[],
  getPos: (c: T) => { x: number; y: number },
  getSystemName: (c: T) => string,
  getTargetStationId: (c: T) => string | undefined,
  rng: Rng,
): ContractTargetSelection<T> | null {
  if (candidates.length === 0) return null;

  const scored = candidates.map((target) =>
    scoreContractCandidate(
      target,
      station,
      allStations,
      getPos(target),
      getSystemName(target),
      getTargetStationId(target),
    ),
  );

  if (tier === 'near') {
    const sorted = [...scored].sort((a, b) => a.directDist - b.directDist);
    const nearby = sorted.filter((x) => x.directDist <= 12_000);
    const pool = nearby.length > 0 ? nearby.slice(0, 5) : sorted.slice(0, 3);
    const pick = pool[Math.floor(rng() * pool.length)];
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
      const pick = pool[Math.floor(rng() * Math.min(4, pool.length))];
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
  const pick = sortedDeep[Math.floor(rng() * Math.min(4, sortedDeep.length))];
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
  rng: Rng = Math.random,
): Contract[] {
  const contracts: Contract[] = [];
  const tiers = shuffledTiers(rng);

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
    rng,
  );
  if (bountyPick) {
    const targetBody = bountyPick.target;
    const targetSystemName = targetBody.systemName || targetBody.name;
    const bossName = BOSS_NAMES[Math.floor(rng() * BOSS_NAMES.length)];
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
    rng,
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
    rng,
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
  sound: AudioSink,
  rng: Rng = Math.random,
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
      state.difficulty,
      state.threatLevel,
      rng,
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

export function completeActiveContract(
  state: GameState,
  sound: AudioSink,
  rng: Rng = Math.random,
): void {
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
  grantPlayerXp(state, 90, sound, rng);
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
  ctx: Pick<StepContext, 'audio'> & { rng?: Rng },
): void {
  const sound = ctx.audio;
  const c = state.activeContract;
  if (!c || c.completed) return;

  if (c.type === 'bounty') {
    const alive = state.enemies.some((e) => e.id === c.targetEnemyId && e.hp > 0);
    if (!alive) {
      if (c.targetDefeated) {
        completeActiveContract(state, sound, ctx.rng);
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
      completeActiveContract(state, sound, ctx.rng);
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
        completeActiveContract(state, sound, ctx.rng);
      }
    }
  }
}
