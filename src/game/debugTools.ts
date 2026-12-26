import type { AudioSink } from '../core/audio';
import type { Rng } from '../core/context';
import type { VisualEffectEvent } from '../core/effects';
import { clearTrail, type CelestialBody } from '../simulation/body';
import { UPGRADES, UPGRADE_ORDER, WEAPON_ORDER } from './catalog';
import { ENEMY_BALANCE } from './enemyConfig';
import { createEnemy, configureSpawnedEnemy } from './enemyFactory';
import { grantPlayerXp } from './perks';
import { pickClearSpawnPointNearPlayer } from './enemySpawning';
import { dockAtNearestStation } from './gameWorld';
import { evaluateDocking } from './stations';
import type { EnemyType, GameState, Station } from './types';

/** Outils de debug/triche (écran caché : double-clic sur le bouton Performances). */

export function findNearestStation(state: GameState): Station | null {
  const p = state.player.position;
  let best: Station | null = null;
  let bestD = Infinity;
  for (const st of state.stations) {
    const d = Math.hypot(st.position.x - p.x, st.position.y - p.y);
    if (d < bestD) {
      bestD = d;
      best = st;
    }
  }
  return best;
}

/** Téléporte le vaisseau (vitesse = vitesse de la cible, trajectoire effacée). */
export function debugTeleport(
  state: GameState,
  x: number,
  y: number,
  vx = 0,
  vy = 0,
): void {
  const pl = state.player;
  if (pl.dockedStationId) return;
  pl.position.x = x;
  pl.position.y = y;
  pl.prevPosition.x = x;
  pl.prevPosition.y = y;
  pl.velocity.x = vx;
  pl.velocity.y = vy;
  clearTrail(pl.trail);
  state.dockingStatus = evaluateDocking(pl, state.stations);
}

/** Arrime immédiatement à la station la plus proche, sans condition de distance/vitesse. */
export function debugDockNearest(
  state: GameState,
  bodies: CelestialBody[],
  effects: VisualEffectEvent[],
  sound: AudioSink,
  rng: Rng = Math.random,
): boolean {
  const st = findNearestStation(state);
  if (!st || state.player.gameOver || state.player.dockedStationId) return false;
  debugTeleport(state, st.position.x + st.radius + 10, st.position.y, st.velocity.x, st.velocity.y);
  const status = evaluateDocking(state.player, state.stations);
  state.dockingStatus = {
    station: st,
    distance: status?.station === st ? status.distance : st.radius + 10,
    relSpeed: 0,
    maxDistance: status?.maxDistance ?? 0,
    maxRelSpeed: status?.maxRelSpeed ?? 0,
    distanceOk: true,
    speedOk: true,
    canDock: true,
  };
  return dockAtNearestStation(state, bodies, effects, sound, rng);
}

export function debugAddDebris(state: GameState, amount: number): void {
  state.player.debris = Math.max(0, state.player.debris + amount);
  if (amount > 0) state.player.totalDebrisCollected += amount;
}

/** Fait apparaître `count` ennemis du type donné autour du joueur (ignore les plafonds). */
export function debugSpawnEnemies(
  state: GameState,
  bodies: CelestialBody[],
  type: EnemyType,
  count: number,
  elite = false,
  rng: Rng = Math.random,
): number {
  const pl = state.player;
  let spawned = 0;
  for (let i = 0; i < count; i++) {
    const pt = pickClearSpawnPointNearPlayer(pl.position.x, pl.position.y, bodies, rng);
    const enemy = configureSpawnedEnemy(
      createEnemy(
        `en-${state.nextEntityId++}`,
        type,
        'pursuer',
        pt.x + (rng() - 0.5) * 60,
        pt.y + (rng() - 0.5) * 60,
        pl.velocity.x,
        pl.velocity.y,
        null,
        0,
        0,
        1,
        ENEMY_BALANCE.aggro.defaultAlertRadius,
        rng,
      ),
      state.difficulty,
      state.threatLevel,
      elite ? true : false,
      rng,
    );
    enemy.alerted = true;
    state.enemies.push(enemy);
    spawned++;
  }
  return spawned;
}

export function debugClearEnemies(state: GameState): number {
  const n = state.enemies.length;
  state.enemies.length = 0;
  state.projectiles = state.projectiles.filter((p) => p.owner !== 'enemy');
  return n;
}

export function debugHealAll(state: GameState): void {
  const p = state.player;
  p.hull = p.maxHull;
  p.shield = p.maxShield;
  p.energy = p.maxEnergy;
  p.warpCooldown = 0;
  p.empCooldown = 0;
}

export function debugUnlockAllWeapons(state: GameState): void {
  for (const w of WEAPON_ORDER) {
    if (!state.player.ownedWeapons.includes(w)) state.player.ownedWeapons.push(w);
  }
}

export function debugMaxUpgrades(state: GameState): void {
  for (const id of UPGRADE_ORDER) {
    state.player.upgrades[id] = UPGRADES[id].maxLevel;
  }
}

export function debugAddXp(
  state: GameState,
  amount: number,
  sound: AudioSink,
  rng: Rng = Math.random,
): void {
  grantPlayerXp(state, amount, sound, rng);
}
