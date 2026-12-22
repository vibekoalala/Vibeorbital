import type { SoundEngine } from '../audio/soundEngine';
import { pushTrailPoint, type CelestialBody } from '../simulation/body';
import type { VisualEffectEvent } from '../simulation/collisions';
import type { PhysicsConfig } from '../simulation/physics';
import {
  spawnAsteroidsForGalaxy,
  spawnAsteroidsForSystem,
  spawnWormholesForGalaxy,
  stepAsteroids,
  stepPlayerDrones,
  stepPowerups,
  stepWormholes,
} from './anomalies';
import {
  getMaxEnergy,
  getMaxHull,
  getMaxShield,
  getUpgradeCost,
  getWeaponPrice,
  UPGRADES,
  WEAPONS,
} from './catalog';
import { stepDebris } from './debris';
import {
  completeActiveContract,
  generateContractsForStation,
  STATION_SPECIALTIES,
  stepContracts,
} from './economy';
import {
  spawnGuardiansForGalaxy,
  spawnGuardiansForSystemBodies,
  stepEnemies,
  stepEnemySpawner,
} from './enemies';
import { pushAlert, stepProgression, updateOrbitalStatusLabel } from './progression';
import { createPlayerShip, stepPlayerShip } from './ship';
import {
  evaluateDocking,
  spawnStationsForGalaxy,
  spawnStationsForSystem,
  stepStations,
} from './stations';
import type {
  GameState,
  PlayerControlsState,
  UpgradeId,
  WeaponId,
} from './types';
import { stepProjectiles, tryFirePlayerWeapon } from './weapons';

export function createGameState(
  bodies: CelestialBody[],
  physics: PhysicsConfig,
  preferInvincible = false,
): GameState {
  const { stations, starterPlanet, starterStation } = spawnStationsForGalaxy(bodies, physics);
  const player = createPlayerShip(starterPlanet, starterStation, bodies, physics, preferInvincible);
  pushTrailPoint(player.trail, player.position.x, player.position.y);

  let nextEntityId = 1000;
  const enemies = spawnGuardiansForGalaxy(
    bodies,
    stations,
    starterPlanet ? starterPlanet.id : null,
    physics,
    () => `en-${nextEntityId++}`,
  );
  const asteroids = spawnAsteroidsForGalaxy(bodies, physics, () => `ast-${nextEntityId++}`);
  const wormholes = spawnWormholesForGalaxy(bodies, physics);

  // Discover starter system immediately
  const discoveredSystems = new Set<string>();
  const systemSet = new Set<string>();
  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    if (b.type === 'sun' && b.systemName) {
      systemSet.add(b.systemName);
    }
  }
  if (starterStation && starterStation.systemName) {
    discoveredSystems.add(starterStation.systemName);
    for (let i = 0; i < stations.length; i++) {
      if (stations[i].systemName === starterStation.systemName) {
        stations[i].discovered = true;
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
    activeContract: null,
    discoveredSystems,
    totalSystemsCount: Math.max(1, systemSet.size),
    slingshotCooldownByBody: new Map(),
    floatingTexts: [],
    nextFloatingTextId: 1,
    customWaypoint: null,
    pendingShake: 0,
    orbitalStatusLabel: 'Transit galactique',
    alerts: [],
    nextWaveTimer: 6.0,
    waveCount: 0,
    nextAlertId: 1,
    nextEntityId,
  };

  updateOrbitalStatusLabel(state, bodies, physics);

  if (starterStation) {
    pushAlert(
      state,
      `Bienvenue ! Approchez ${starterStation.name} (Shift frein · E arrimer · X warp · C IEM).`,
      'info',
      6.5,
    );
  }

  return state;
}

export function stepGameWorld(
  state: GameState,
  controls: PlayerControlsState,
  bodies: CelestialBody[],
  destroyedBodyIds: Set<string>,
  dt: number,
  physics: PhysicsConfig,
  sound: SoundEngine,
): VisualEffectEvent[] {
  const effects: VisualEffectEvent[] = [];

  stepStations(state.stations, bodies, dt, physics, destroyedBodyIds, effects);
  stepWormholes(state, bodies, dt, physics, effects, sound);
  stepAsteroids(state, bodies, dt, physics, effects);
  stepPlayerShip(state, controls, bodies, state.stations, dt, physics, effects, sound);
  tryFirePlayerWeapon(state, controls.firing, sound);
  stepPlayerDrones(state, dt, effects, sound);
  stepEnemySpawner(state, bodies, dt);
  stepEnemies(state, bodies, dt, physics, effects, sound);
  stepProjectiles(state, bodies, dt, physics, effects, sound);
  stepPowerups(state, dt, effects, sound);

  const collected = stepDebris(state.debris, state.player, bodies, dt, physics, effects);
  if (collected > 0) {
    state.player.score += collected * 2;
    sound.playPickup(state.player.comboCount);
  }

  stepContracts(state, bodies, dt, sound);
  stepProgression(state, bodies, dt, physics, effects, sound);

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
): void {
  const newStations = spawnStationsForSystem(
    spawnedBodies,
    state.stations,
    physics,
    () => state.nextEntityId++,
  );
  for (let i = 0; i < newStations.length; i++) {
    newStations[i].contracts = generateContractsForStation(
      newStations[i],
      state.stations,
      allBodies,
      () => `ct-${state.nextEntityId++}`,
    );
  }
  spawnGuardiansForSystemBodies(
    spawnedBodies,
    newStations,
    null,
    physics,
    () => `en-${state.nextEntityId++}`,
    state.enemies,
  );
  spawnAsteroidsForSystem(spawnedBodies, state.asteroids, physics, () => `ast-${state.nextEntityId++}`);
}

export function dockAtNearestStation(
  state: GameState,
  bodies: CelestialBody[],
  effects: VisualEffectEvent[],
  sound: SoundEngine,
): boolean {
  const status = state.dockingStatus;
  if (!status || !status.canDock || state.player.gameOver) return false;

  const st = status.station;
  st.discovered = true;
  if (st.systemName) {
    state.discoveredSystems.add(st.systemName);
  }
  if (st.contracts.length === 0) {
    st.contracts = generateContractsForStation(
      st,
      state.stations,
      bodies,
      () => `ct-${state.nextEntityId++}`,
    );
  }

  state.player.dockedStationId = st.id;
  state.player.position.x = st.position.x;
  state.player.position.y = st.position.y;
  state.player.velocity.x = st.velocity.x;
  state.player.velocity.y = st.velocity.y;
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
    completeActiveContract(state, sound);
  }

  return true;
}

export function undockFromStation(state: GameState): void {
  const stId = state.player.dockedStationId;
  if (stId) {
    const st = state.stations.find((s) => s.id === stId);
    if (st) {
      const outAngle = state.player.angle;
      state.player.position.x = st.position.x + Math.cos(outAngle) * (st.radius + 14);
      state.player.position.y = st.position.y + Math.sin(outAngle) * (st.radius + 14);
      state.player.velocity.x = st.velocity.x + Math.cos(outAngle) * 18;
      state.player.velocity.y = st.velocity.y + Math.sin(outAngle) * 18;
    }
  }
  state.player.dockedStationId = null;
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
  sound: SoundEngine,
): boolean {
  const player = state.player;
  const spec = WEAPONS[weaponId];

  if (player.ownedWeapons.includes(weaponId)) {
    player.equippedWeapon = weaponId;
    return true;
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
  sound: SoundEngine,
): boolean {
  const player = state.player;
  const spec = UPGRADES[upgradeId];
  const level = player.upgrades[upgradeId];
  if (level >= spec.maxLevel) return false;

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

  sound.playBuy();
  pushAlert(state, `${spec.name} niv. ${level + 1} installé !`, 'success', 3.2);
  return true;
}
