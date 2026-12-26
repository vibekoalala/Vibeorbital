import type { Rng, StepContext } from '../core/context';
import { randRange } from '../core/math';
import {
  getCargoCapacity,
  getCargoUsed,
  getMagnetPullSpeed,
  getMagnetRadius,
  getMaxHull,
  getMaxShield,
} from './catalog';
import { pushFloatingText } from './feedback';
import type { Enemy, GameState, PowerUpKind } from './types';

export function spawnPowerup(
  state: GameState,
  x: number,
  y: number,
  vx: number,
  vy: number,
  kind?: PowerUpKind,
  rng: Rng = Math.random,
): void {
  const chosen: PowerUpKind =
    kind ??
    (() => {
      const r = rng();
      if (r < 0.34) return 'repair';
      if (r < 0.62) return 'overdrive';
      if (r < 0.86) return 'shield_boost';
      return 'relic';
    })();

  state.powerups.push({
    id: `pu-${state.nextEntityId++}`,
    kind: chosen,
    position: { x, y },
    prevPosition: { x, y },
    velocity: { x: vx + randRange(-24, 24, rng), y: vy + randRange(-24, 24, rng) },
    radius: 7.5,
    age: 0,
    maxAge: 36,
    phase: randRange(0, Math.PI * 2, rng),
  });

  if (state.powerups.length > 28) {
    state.powerups.splice(0, state.powerups.length - 28);
  }
}

export function maybeSpawnEnemyPowerup(
  state: GameState,
  enemy: Enemy,
  rng: Rng = Math.random,
): void {
  if (enemy.type === 'boss') {
    spawnPowerup(state, enemy.position.x - 10, enemy.position.y, enemy.velocity.x, enemy.velocity.y, 'repair', rng);
    spawnPowerup(state, enemy.position.x + 10, enemy.position.y, enemy.velocity.x, enemy.velocity.y, 'relic', rng);
    return;
  }
  if (enemy.type === 'dreadnought' && rng() < 0.55) {
    spawnPowerup(state, enemy.position.x, enemy.position.y, enemy.velocity.x, enemy.velocity.y, undefined, rng);
    return;
  }
  if (enemy.type === 'gunship' && rng() < 0.22) {
    spawnPowerup(state, enemy.position.x, enemy.position.y, enemy.velocity.x, enemy.velocity.y, undefined, rng);
  }
}

export function stepPowerups(
  state: GameState,
  dt: number,
  physDt: number,
  ctx: StepContext,
): void {
  const player = state.player;
  const magnetR = getMagnetRadius(player) * 1.15;
  const magnetRSq = magnetR * magnetR;
  const magnetSpeed = getMagnetPullSpeed(player);
  const pickupR = player.radius + 12;

  let writeIdx = 0;
  for (let i = 0; i < state.powerups.length; i++) {
    const pu = state.powerups[i];
    pu.age += dt;
    pu.phase += dt * 4.0;
    if (pu.age >= pu.maxAge) continue;

    const toPx = player.position.x - pu.position.x;
    const toPy = player.position.y - pu.position.y;
    const distSq = toPx * toPx + toPy * toPy;
    const pickDist = pickupR + pu.radius;

    if (!player.dockedStationId && !player.gameOver && distSq <= pickDist * pickDist) {
      let label = '';
      let color = '#80ff72';
      let fxColor = 0x80ff72;

      if (pu.kind === 'repair') {
        const maxH = getMaxHull(player);
        const maxS = getMaxShield(player);
        player.hull = Math.min(maxH, player.hull + 45);
        player.shield = Math.min(maxS, player.shield + 35);
        label = '+45 Coque · +35 Boucl.';
        color = '#80ed99';
        fxColor = 0x80ed99;
      } else if (pu.kind === 'overdrive') {
        player.overdriveTimer = Math.max(player.overdriveTimer, 10.0);
        label = '⚡ Surcharge 10s !';
        color = '#ffd166';
        fxColor = 0xffd166;
      } else if (pu.kind === 'shield_boost') {
        const maxS = getMaxShield(player);
        player.shield = Math.max(player.shield, maxS * 1.5);
        label = '⛨ Surbouclier 150%';
        color = '#64dfdf';
        fxColor = 0x64dfdf;
      } else {
        if (getCargoUsed(player) < getCargoCapacity(player)) {
          player.cargo.relic += 1;
          label = '+1 Relique (soute)';
        } else {
          player.debris += 55;
          player.totalDebrisCollected += 55;
          label = '+55 ◆ (Relique vendue)';
        }
        color = '#c77dff';
        fxColor = 0xc77dff;
      }

      ctx.effects.push({
        kind: 'pickup',
        x: pu.position.x,
        y: pu.position.y,
        radius: pu.radius,
        maxRadius: 42,
        color: fxColor,
        secondaryColor: 0xffffff,
        duration: 0.42,
      });
      pushFloatingText(state, pu.position.x, pu.position.y - 12, label, color, 1.6);
      ctx.audio.playPowerup();
      continue;
    }

    pu.prevPosition.x = pu.position.x;
    pu.prevPosition.y = pu.position.y;

    if (!player.dockedStationId && !player.gameOver && distSq <= magnetRSq) {
      const dist = Math.sqrt(distSq) || 1;
      const targetVx = player.velocity.x + (toPx / dist) * magnetSpeed;
      const targetVy = player.velocity.y + (toPy / dist) * magnetSpeed;
      const blend = Math.min(1, physDt * 8.0);
      pu.velocity.x += (targetVx - pu.velocity.x) * blend;
      pu.velocity.y += (targetVy - pu.velocity.y) * blend;
    } else {
      const damp = Math.exp(-physDt * 0.45);
      pu.velocity.x *= damp;
      pu.velocity.y *= damp;
    }

    pu.position.x += pu.velocity.x * physDt;
    pu.position.y += pu.velocity.y * physDt;
    state.powerups[writeIdx++] = pu;
  }

  state.powerups.length = writeIdx;
}
