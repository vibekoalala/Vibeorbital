import { pushTrailPoint, type CelestialBody } from '../simulation/body';
import type { VisualEffectEvent } from '../simulation/collisions';
import type { PhysicsConfig } from '../simulation/physics';
import { getUpgradeCost, UPGRADES, WEAPONS } from './catalog';
import { stepDebris } from './debris';
import {
  pushAlert,
  spawnGuardiansForGalaxy,
  spawnGuardiansForSystemBodies,
  stepEnemies,
  stepEnemySpawner,
} from './enemies';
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
): GameState {
  const { stations, starterPlanet, starterStation } = spawnStationsForGalaxy(bodies, physics);
  const player = createPlayerShip(starterPlanet, starterStation, bodies, physics);
  pushTrailPoint(player.trail, player.position.x, player.position.y);

  let nextEntityId = 1000;
  const enemies = spawnGuardiansForGalaxy(
    bodies,
    stations,
    starterPlanet ? starterPlanet.id : null,
    physics,
    () => `en-${nextEntityId++}`,
  );

  const state: GameState = {
    player,
    stations,
    enemies,
    projectiles: [],
    debris: [],
    dockingStatus: evaluateDocking(player, stations),
    shopOpen: false,
    alerts: [],
    nextWaveTimer: 8.0,
    waveCount: 0,
    nextAlertId: 1,
    nextEntityId,
  };

  if (starterStation) {
    pushAlert(
      state,
      `Bienvenue ! Approchez ${starterStation.name} (Shift pour freiner, E pour arrimer).`,
      'info',
      6.0,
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
): VisualEffectEvent[] {
  const effects: VisualEffectEvent[] = [];

  stepStations(state.stations, bodies, dt, physics, destroyedBodyIds, effects);
  stepPlayerShip(state.player, controls, bodies, state.stations, dt, physics, effects);
  tryFirePlayerWeapon(state, controls.firing);
  stepEnemySpawner(state, bodies, dt);
  stepEnemies(state, bodies, dt, physics, effects);
  stepProjectiles(state, bodies, dt, physics, effects);
  stepDebris(state.debris, state.player, bodies, dt, physics, effects);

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
  physics: PhysicsConfig,
): void {
  const newStations = spawnStationsForSystem(
    spawnedBodies,
    state.stations,
    physics,
    () => state.nextEntityId++,
  );
  spawnGuardiansForSystemBodies(
    spawnedBodies,
    newStations,
    null,
    physics,
    () => `en-${state.nextEntityId++}`,
    state.enemies,
  );
}

export function dockAtNearestStation(
  state: GameState,
  effects: VisualEffectEvent[],
): boolean {
  const status = state.dockingStatus;
  if (!status || !status.canDock) return false;

  const st = status.station;
  state.player.dockedStationId = st.id;
  state.player.position.x = st.position.x;
  state.player.position.y = st.position.y;
  state.player.velocity.x = st.velocity.x;
  state.player.velocity.y = st.velocity.y;
  state.player.thrustDir.x = 0;
  state.player.thrustDir.y = 0;
  state.player.isBoosting = false;
  state.player.isBraking = false;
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

  pushAlert(state, `Arrimé à ${st.name}`, 'success', 3.0);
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

export function buyOrEquipWeapon(state: GameState, weaponId: WeaponId): boolean {
  const player = state.player;
  const spec = WEAPONS[weaponId];

  if (player.ownedWeapons.includes(weaponId)) {
    player.equippedWeapon = weaponId;
    return true;
  }

  if (player.debris < spec.price) {
    return false;
  }

  player.debris -= spec.price;
  player.ownedWeapons.push(weaponId);
  player.equippedWeapon = weaponId;
  pushAlert(state, `Arme achetée : ${spec.name}`, 'success', 3.2);
  return true;
}

export function buyUpgrade(state: GameState, upgradeId: UpgradeId): boolean {
  const player = state.player;
  const spec = UPGRADES[upgradeId];
  const level = player.upgrades[upgradeId];
  if (level >= spec.maxLevel) return false;

  const cost = getUpgradeCost(upgradeId, level);
  if (player.debris < cost) return false;

  player.debris -= cost;
  player.upgrades[upgradeId] = level + 1;
  pushAlert(state, `${spec.name} niv. ${level + 1} installé !`, 'success', 3.2);
  return true;
}
