import type { AudioSink } from '../core/audio';
import { createStepContext, type Rng } from '../core/context';
import type { VisualEffectEvent } from '../core/effects';
import { pushTrailPoint, type CelestialBody } from '../simulation/body';
import type { PhysicsConfig } from '../simulation/physics';
import {
  spawnAsteroidsForGalaxy,
  spawnAsteroidsForSystem,
  spawnRichAsteroidNearPlayer,
  stepAsteroids,
} from './asteroids';
import {
  getEmpStats,
  getMaxEnergy,
  getMaxHull,
  getMaxShield,
  getUpgradeCost,
  getWarpStats,
  getWeaponPrice,
  UPGRADES,
  WEAPONS,
} from './catalog';
import { stepDebris } from './debris';
import { stepPlayerDrones } from './drones';
import {
  completeActiveContract,
  generateContractsForStation,
  stepContracts,
} from './contracts';
import { stepEnemies } from './enemies';
import {
  spawnElitePursuerSquad,
  stepEnemySpawner,
  stepLazyGuardianSpawning,
} from './enemySpawning';
import { pushAlert } from './feedback';
import {
  discoverSystem,
  stepProgression,
  updateOrbitalStatusLabel,
} from './progression';
import { stepPowerups } from './powerups';
import { createDefaultShipRunBonuses } from './metaProfile';
import { createPlayerShip, stepPlayerShip } from './ship';
import {
  evaluateDocking,
  spawnStationsForGalaxy,
  spawnStationsForSystem,
  stepStations,
} from './stations';
import {
  isUpgradeAvailableAtStation,
  isWeaponAvailableAtStation,
  STATION_SPECIALTIES,
} from './trade';
import type {
  DifficultyId,
  GameState,
  PlayerControlsState,
  ShipClassId,
  ShipRunBonuses,
  ShipSkinId,
  UpgradeId,
  WeaponId,
} from './types';
import { stepProjectiles, tryFirePlayerWeapon } from './weapons';
import { spawnWormholesForGalaxy, stepWormholes } from './wormholes';

export interface CreateGameOptions {
  preferInvincible?: boolean;
  shipClass?: ShipClassId;
  shipSkin?: ShipSkinId;
  difficulty?: DifficultyId;
  bonuses?: ShipRunBonuses;
  rng?: Rng;
}

export type WorldEventKind = 'asteroid_rain' | 'elite_squad' | 'solar_storm';

export interface StepWorldOptions {
  disableWaveSpawning?: boolean;
  disableGuardianSpawning?: boolean;
  disableRandomEvents?: boolean;
}

export function triggerWorldEvent(
  state: GameState,
  bodies: CelestialBody[],
  physics: PhysicsConfig,
  kind: WorldEventKind,
  rng: Rng = Math.random,
): void {
  if (kind === 'asteroid_rain') {
    for (let i = 0; i < 4; i++) {
      spawnRichAsteroidNearPlayer(state, bodies, physics, rng);
    }
    pushAlert(
      state,
      '✦ Événement : Pluie d’Astéroïdes Cristallins à proximité !',
      'info',
      5.0,
    );
  } else if (kind === 'elite_squad') {
    spawnElitePursuerSquad(state, bodies, 2, rng);
  } else {
    state.solarStormTimer = 15;
    pushAlert(
      state,
      '☀ Événement : Tempête Solaire (15 s) — portée & recharge solaire doublées !',
      'info',
      5.2,
    );
  }
}

export function createGameState(
  bodies: CelestialBody[],
  physics: PhysicsConfig,
  optionsOrInvincible: boolean | CreateGameOptions = false,
): GameState {
  const opts: CreateGameOptions =
    typeof optionsOrInvincible === 'boolean'
      ? { preferInvincible: optionsOrInvincible }
      : optionsOrInvincible;
  const preferInvincible = opts.preferInvincible ?? false;
  const shipClass: ShipClassId = opts.shipClass ?? 'vanguard';
  const shipSkin: ShipSkinId = opts.shipSkin ?? 'classic';
  const difficulty: DifficultyId = opts.difficulty ?? 'standard';
  const bonuses = opts.bonuses ?? createDefaultShipRunBonuses(shipClass);
  const rng: Rng = opts.rng ?? Math.random;

  const { stations, starterPlanet, starterStation } = spawnStationsForGalaxy(bodies, physics, rng);
  const player = createPlayerShip(
    starterPlanet,
    starterStation,
    bodies,
    physics,
    preferInvincible,
    bonuses,
    shipClass,
    shipSkin,
  );
  pushTrailPoint(player.trail, player.position.x, player.position.y);

  let nextEntityId = 1000;
  const enemies: GameState['enemies'] = [];
  const asteroids = spawnAsteroidsForGalaxy(bodies, physics, () => `ast-${nextEntityId++}`, rng);
  const wormholes = spawnWormholesForGalaxy(bodies, physics, rng);

  // Discover starter system immediately
  const discoveredSystems = new Set<string>();
  const systemSet = new Set<string>();
  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    if (b.type === 'sun' && b.systemName) {
      systemSet.add(b.systemName);
    }
  }
  if (starterStation) {
    starterStation.discovered = true;
    if (starterStation.systemName) {
      discoveredSystems.add(starterStation.systemName);
      for (let i = 0; i < stations.length; i++) {
        if (stations[i].systemName === starterStation.systemName) {
          stations[i].discovered = true;
        }
      }
    }
  }

  // Generate initial contracts for each station
  for (let i = 0; i < stations.length; i++) {
    stations[i].contracts = generateContractsForStation(
      stations[i],
      stations,
      bodies,
      () => `ct-${nextEntityId++}`,
      rng,
    );
  }

  const state: GameState = {
    player,
    stations,
    enemies,
    asteroids,
    wormholes,
    powerups: [],
    projectiles: [],
    debris: [],
    dockingStatus: evaluateDocking(player, stations),
    shopOpen: false,
    difficulty,
    threatLevel: 1,
    perkModalOpen: false,
    nextEventTimer: 38 + rng() * 14,
    solarStormTimer: 0,
    activeContract: null,
    discoveredSystems,
    populatedGuardianSystems: new Set<string>(),
    totalSystemsCount: Math.max(1, systemSet.size),
    slingshotCooldownByBody: new Map(),
    floatingTexts: [],
    nextFloatingTextId: 1,
    customWaypoint: null,
    pendingShake: 0,
    orbitalStatusLabel: 'Transit galactique',
    orbitalLabelElapsed: 0,
    alerts: [],
    nextWaveTimer: 9.0,
    waveCount: 0,
    nextAlertId: 1,
    nextEntityId,
  };

  updateOrbitalStatusLabel(state, bodies, physics);

  return state;
}

export function stepGameWorld(
  state: GameState,
  controls: PlayerControlsState,
  bodies: CelestialBody[],
  destroyedBodyIds: ReadonlySet<string>,
  dt: number,
  physDt: number,
  physics: PhysicsConfig,
  sound: AudioSink,
  rng: Rng = Math.random,
  options?: StepWorldOptions,
): VisualEffectEvent[] {
  const effects: VisualEffectEvent[] = [];

  state.threatLevel = 1 + state.player.survivalTimeSec / 135 + state.waveCount * 0.04;
  if (state.solarStormTimer > 0) {
    state.solarStormTimer = Math.max(0, state.solarStormTimer - dt);
  }

  if (!options?.disableRandomEvents && !state.player.gameOver && !state.player.dockedStationId) {
    state.nextEventTimer -= dt;
    if (state.nextEventTimer <= 0) {
      state.nextEventTimer = 38 + rng() * 14;
      const roll = Math.floor(rng() * 3);
      const kind: WorldEventKind =
        roll === 0 ? 'asteroid_rain' : roll === 1 ? 'elite_squad' : 'solar_storm';
      triggerWorldEvent(state, bodies, physics, kind, rng);
    }
  }

  const ctx = createStepContext(physics, sound, effects, rng);

  stepStations(state.stations, bodies, physDt, physics, destroyedBodyIds, effects);
  stepWormholes(state, bodies, physDt, ctx);
  stepAsteroids(state, bodies, physDt, ctx);
  stepPlayerShip(state, controls, bodies, state.stations, dt, physDt, ctx);
  tryFirePlayerWeapon(state, controls.firing, ctx);
  stepPlayerDrones(state, dt, ctx);
  if (!options?.disableGuardianSpawning) {
    stepLazyGuardianSpawning(state, bodies, physics, rng);
  }
  if (!options?.disableWaveSpawning) {
    stepEnemySpawner(state, bodies, dt, rng);
  }
  stepEnemies(state, bodies, dt, physDt, ctx);
  stepProjectiles(state, bodies, physDt, ctx);
  stepPowerups(state, dt, physDt, ctx);

  const collected = stepDebris(state, bodies, dt, physDt, ctx);
  if (collected > 0) {
    state.player.score += collected * 2;
    sound.playPickup(state.player.comboCount);
  }

  stepContracts(state, bodies, dt, ctx);
  stepProgression(state, bodies, dt, ctx);

  state.dockingStatus = evaluateDocking(state.player, state.stations);

  return effects;
}

export function tickAlerts(state: GameState, realDt: number): void {
  let writeIdx = 0;
  for (let i = 0; i < state.alerts.length; i++) {
    const a = state.alerts[i];
    a.age += realDt;
    if (a.age < a.duration) {
      state.alerts[writeIdx++] = a;
    }
  }
  state.alerts.length = writeIdx;
}

export function onNewStarSystemSpawned(
  state: GameState,
  spawnedBodies: CelestialBody[],
  allBodies: CelestialBody[],
  physics: PhysicsConfig,
  rng: Rng = Math.random,
): void {
  const newStations = spawnStationsForSystem(
    spawnedBodies,
    state.stations,
    physics,
    () => state.nextEntityId++,
    rng,
  );
  for (let i = 0; i < newStations.length; i++) {
    newStations[i].contracts = generateContractsForStation(
      newStations[i],
      state.stations,
      allBodies,
      () => `ct-${state.nextEntityId++}`,
      rng,
    );
  }
  spawnAsteroidsForSystem(
    spawnedBodies,
    state.asteroids,
    physics,
    () => `ast-${state.nextEntityId++}`,
    rng,
  );
}

export function dockAtNearestStation(
  state: GameState,
  bodies: CelestialBody[],
  effects: VisualEffectEvent[],
  sound: AudioSink,
  rng: Rng = Math.random,
): boolean {
  const status = state.dockingStatus;
  if (!status || !status.canDock || state.player.gameOver) return false;

  const st = status.station;
  st.discovered = true;
  discoverSystem(state, st.systemName, st.position.x, st.position.y, sound, rng);
  if (st.contracts.length === 0) {
    st.contracts = generateContractsForStation(
      st,
      state.stations,
      bodies,
      () => `ct-${state.nextEntityId++}`,
      rng,
    );
  }

  state.player.dockedStationId = st.id;
  state.player.dockedState = {
    stationX: st.position.x,
    stationY: st.position.y,
    stationVx: st.velocity.x,
    stationVy: st.velocity.y,
    position: { x: state.player.position.x, y: state.player.position.y },
    prevPosition: { x: state.player.prevPosition.x, y: state.player.prevPosition.y },
    velocity: { x: state.player.velocity.x, y: state.player.velocity.y },
    angle: state.player.angle,
  };
  state.player.thrustDir.x = 0;
  state.player.thrustDir.y = 0;
  state.player.localThrust.x = 0;
  state.player.localThrust.y = 0;
  state.player.isBoosting = false;
  state.player.isBraking = false;

  // Full station repair & recharge
  state.player.maxHull = getMaxHull(state.player);
  state.player.maxShield = getMaxShield(state.player);
  state.player.maxEnergy = getMaxEnergy(state.player);
  state.player.hull = state.player.maxHull;
  state.player.shield = Math.max(state.player.shield, state.player.maxShield);
  state.player.energy = state.player.maxEnergy;

  state.shopOpen = true;

  effects.push({
    kind: 'dock',
    x: st.position.x,
    y: st.position.y,
    radius: st.radius,
    maxRadius: st.radius * 5,
    color: 0x52b788,
    secondaryColor: 0xffffff,
    duration: 0.55,
  });

  sound.playDock();
  pushAlert(state, `Arrimé à ${st.name} — Coque & énergie restaurées`, 'success', 3.0);

  if (state.activeContract?.type === 'delivery' && state.activeContract.targetStationId === st.id) {
    completeActiveContract(state, sound, rng);
  }

  return true;
}

export function canExtractAtStation(state: GameState): boolean {
  return (
    !state.player.invincible &&
    !state.player.usedInvincible &&
    (state.waveCount >= 5 || state.player.bossKills >= 1)
  );
}

export function extractAtDockedStation(state: GameState, sound: AudioSink): boolean {
  if (!canExtractAtStation(state) || !state.player.dockedStationId) {
    return false;
  }
  state.player.runEndReason = 'extracted';
  state.player.gameOver = true;
  state.shopOpen = false;
  state.player.dockedStationId = null;
  state.player.dockedState = null;
  sound.playExtract();
  return true;
}

export function undockFromStation(state: GameState): void {
  const stId = state.player.dockedStationId;
  const ds = state.player.dockedState;
  if (stId && ds) {
    const st = state.stations.find((s) => s.id === stId);
    const dsx = st ? st.position.x - ds.stationX : 0;
    const dsy = st ? st.position.y - ds.stationY : 0;
    const dvx = st ? st.velocity.x - ds.stationVx : 0;
    const dvy = st ? st.velocity.y - ds.stationVy : 0;
    state.player.prevPosition.x = ds.prevPosition.x + dsx;
    state.player.prevPosition.y = ds.prevPosition.y + dsy;
    state.player.position.x = ds.position.x + dsx;
    state.player.position.y = ds.position.y + dsy;
    state.player.velocity.x = ds.velocity.x + dvx;
    state.player.velocity.y = ds.velocity.y + dvy;
    state.player.angle = ds.angle;
  }
  state.player.dockedStationId = null;
  state.player.dockedState = null;
  state.shopOpen = false;
}

export function getDockedStationDiscounts(state: GameState): {
  weaponDiscount: number;
  upgradeDiscount: number;
} {
  const st = state.player.dockedStationId
    ? state.stations.find((s) => s.id === state.player.dockedStationId)
    : undefined;
  if (!st) return { weaponDiscount: 1.0, upgradeDiscount: 1.0 };
  const meta = STATION_SPECIALTIES[st.specialty];
  return {
    weaponDiscount: meta.weaponDiscount,
    upgradeDiscount: meta.upgradeDiscount,
  };
}

export function buyOrEquipWeapon(
  state: GameState,
  weaponId: WeaponId,
  sound: AudioSink,
): boolean {
  const player = state.player;
  const spec = WEAPONS[weaponId];

  if (player.ownedWeapons.includes(weaponId)) {
    player.equippedWeapon = weaponId;
    return true;
  }

  const dockedStation = player.dockedStationId
    ? state.stations.find((s) => s.id === player.dockedStationId)
    : undefined;
  if (!dockedStation || !isWeaponAvailableAtStation(dockedStation.specialty, weaponId)) {
    return false;
  }

  const { weaponDiscount } = getDockedStationDiscounts(state);
  const price = getWeaponPrice(weaponId, weaponDiscount);
  if (player.debris < price) {
    return false;
  }

  player.debris -= price;
  player.ownedWeapons.push(weaponId);
  player.equippedWeapon = weaponId;
  sound.playBuy();
  pushAlert(state, `Arme achetée : ${spec.name}`, 'success', 3.2);
  return true;
}

export function buyUpgrade(
  state: GameState,
  upgradeId: UpgradeId,
  sound: AudioSink,
): boolean {
  const player = state.player;
  const spec = UPGRADES[upgradeId];
  const level = player.upgrades[upgradeId];
  if (level >= spec.maxLevel) return false;

  const dockedStation = player.dockedStationId
    ? state.stations.find((s) => s.id === player.dockedStationId)
    : undefined;
  if (!dockedStation || !isUpgradeAvailableAtStation(dockedStation.specialty, upgradeId)) {
    return false;
  }

  const { upgradeDiscount } = getDockedStationDiscounts(state);
  const cost = getUpgradeCost(upgradeId, level, upgradeDiscount);
  if (player.debris < cost) return false;

  player.debris -= cost;
  player.upgrades[upgradeId] = level + 1;

  // Resize hull/shield/energy immediately when upgraded
  const prevMaxHull = player.maxHull;
  const prevMaxShield = player.maxShield;
  const prevMaxEnergy = player.maxEnergy;
  player.maxHull = getMaxHull(player);
  player.maxShield = getMaxShield(player);
  player.maxEnergy = getMaxEnergy(player);
  if (player.maxHull > prevMaxHull) player.hull += player.maxHull - prevMaxHull;
  if (player.maxShield > prevMaxShield) player.shield += player.maxShield - prevMaxShield;
  if (player.maxEnergy > prevMaxEnergy) player.energy += player.maxEnergy - prevMaxEnergy;

  if (upgradeId === 'warp_drive') {
    player.warpMaxCooldown = getWarpStats(player).cooldown;
  } else if (upgradeId === 'emp_nova') {
    player.empMaxCooldown = getEmpStats(player).cooldown;
  }

  sound.playBuy();
  if ((upgradeId === 'warp_drive' || upgradeId === 'emp_nova') && level === 0) {
    pushAlert(state, `${spec.name} débloqué !`, 'success', 3.4);
  } else {
    pushAlert(state, `${spec.name} niv. ${level + 1} installé !`, 'success', 3.2);
  }
  return true;
}
