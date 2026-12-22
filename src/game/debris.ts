import type { CelestialBody, Vec2 } from '../simulation/body';
import type { VisualEffectEvent } from '../simulation/collisions';
import { computeGravitationalAccelerationInto, type PhysicsConfig } from '../simulation/physics';
import { getMagnetPullSpeed, getMagnetRadius } from './catalog';
import type { DebrisPiece, Enemy, PlayerShip } from './types';

const MAX_ACTIVE_DEBRIS = 180;
const DEBRIS_COLORS = [0xffd166, 0xffbe55, 0xf4a261, 0xffe69a];

const gravityScratch: Vec2 = { x: 0, y: 0 };

export function spawnDebrisFromEnemy(
  enemy: Enemy,
  debrisList: DebrisPiece[],
  nextId: () => string,
): void {
  const count = Math.max(1, enemy.debrisCount);
  const baseValue = Math.floor(enemy.debrisValue / count);
  let remainder = enemy.debrisValue - baseValue * count;

  for (let i = 0; i < count; i++) {
    const pieceValue = baseValue + (remainder > 0 ? 1 : 0);
    if (remainder > 0) remainder--;

    const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.55;
    const scatterSpeed = 25 + Math.random() * 55;
    const color = DEBRIS_COLORS[i % DEBRIS_COLORS.length];

    debrisList.push({
      id: nextId(),
      position: {
        x: enemy.position.x + Math.cos(angle) * (enemy.radius * 0.45),
        y: enemy.position.y + Math.sin(angle) * (enemy.radius * 0.45),
      },
      prevPosition: { x: enemy.position.x, y: enemy.position.y },
      velocity: {
        x: enemy.velocity.x + Math.cos(angle) * scatterSpeed,
        y: enemy.velocity.y + Math.sin(angle) * scatterSpeed,
      },
      value: pieceValue,
      radius: pieceValue >= 8 ? 3.8 : pieceValue >= 4 ? 3.1 : 2.5,
      age: 0,
      maxAge: 45,
      rotation: Math.random() * Math.PI * 2,
      rotSpeed: (Math.random() - 0.5) * 4.5,
      magnetized: false,
      color,
    });
  }

  // Enforce global cap by dropping oldest pieces first.
  if (debrisList.length > MAX_ACTIVE_DEBRIS) {
    debrisList.splice(0, debrisList.length - MAX_ACTIVE_DEBRIS);
  }
}

export function stepDebris(
  debrisList: DebrisPiece[],
  player: PlayerShip,
  bodies: CelestialBody[],
  dt: number,
  physics: PhysicsConfig,
  effects: VisualEffectEvent[],
): number {
  const magnetRadius = getMagnetRadius(player);
  const magnetRadiusSq = magnetRadius * magnetRadius;
  const magnetSpeed = getMagnetPullSpeed(player);
  const pickupRadius = player.radius + 10;

  let collectedTotal = 0;
  let writeIdx = 0;

  for (let i = 0; i < debrisList.length; i++) {
    const d = debrisList[i];
    d.age += dt;
    if (d.age >= d.maxAge) continue;

    d.prevPosition.x = d.position.x;
    d.prevPosition.y = d.position.y;
    d.rotation += d.rotSpeed * dt;

    const toPlayerX = player.position.x - d.position.x;
    const toPlayerY = player.position.y - d.position.y;
    const distSq = toPlayerX * toPlayerX + toPlayerY * toPlayerY;
    const pickR = pickupRadius + d.radius;

    if (!player.dockedStationId && distSq <= pickR * pickR) {
      player.debris += d.value;
      player.totalDebrisCollected += d.value;
      collectedTotal += d.value;
      effects.push({
        kind: 'pickup',
        x: d.position.x,
        y: d.position.y,
        radius: d.radius,
        maxRadius: d.radius * 4.5 + 8,
        color: 0xffd166,
        secondaryColor: 0xffffff,
        duration: 0.28,
      });
      continue;
    }

    if (!player.dockedStationId && distSq <= magnetRadiusSq) {
      d.magnetized = true;
      const dist = Math.sqrt(distSq) || 1;
      const pullFactor = 1.1 - 0.5 * (dist / magnetRadius);
      const targetVx = player.velocity.x + (toPlayerX / dist) * magnetSpeed * pullFactor;
      const targetVy = player.velocity.y + (toPlayerY / dist) * magnetSpeed * pullFactor;
      const blend = Math.min(1, dt * 8.5);
      d.velocity.x += (targetVx - d.velocity.x) * blend;
      d.velocity.y += (targetVy - d.velocity.y) * blend;
    } else {
      d.magnetized = false;
      computeGravitationalAccelerationInto(
        d.position.x,
        d.position.y,
        bodies,
        physics,
        gravityScratch,
      );
      d.velocity.x += gravityScratch.x * 0.75 * dt;
      d.velocity.y += gravityScratch.y * 0.75 * dt;

      // Gentle damping relative to player only when close, or subtle drag in orbit.
      const damp = Math.exp(-dt * 0.12);
      if (distSq < 1_200 * 1_200) {
        d.velocity.x = player.velocity.x + (d.velocity.x - player.velocity.x) * damp;
        d.velocity.y = player.velocity.y + (d.velocity.y - player.velocity.y) * damp;
      }
    }

    d.position.x += d.velocity.x * dt;
    d.position.y += d.velocity.y * dt;

    // Destroy if swallowed by a sun or black hole.
    let consumed = false;
    for (let bIdx = 0; bIdx < bodies.length; bIdx++) {
      const b = bodies[bIdx];
      if (b.type !== 'black_hole' && b.type !== 'sun') continue;
      const dx = d.position.x - b.position.x;
      const dy = d.position.y - b.position.y;
      if (dx * dx + dy * dy <= b.radius * b.radius) {
        consumed = true;
        break;
      }
    }

    if (!consumed) {
      debrisList[writeIdx++] = d;
    }
  }

  debrisList.length = writeIdx;
  return collectedTotal;
}
