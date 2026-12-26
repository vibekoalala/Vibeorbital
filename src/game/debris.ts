import type { Rng, StepContext } from '../core/context';
import { randRange } from '../core/math';
import type { CelestialBody, Vec2 } from '../simulation/body';
import { computeGravitationalAccelerationInto } from '../simulation/physics';
import { getMagnetPullSpeed, getMagnetRadius } from './catalog';
import { pushFloatingText } from './feedback';
import { getPerkStacks } from './perks';
import { PERK_BALANCE } from './rogueliteConfig';
import type { DebrisPiece, Enemy, GameState } from './types';

export const MAX_ACTIVE_DEBRIS = 180;
const DEBRIS_COLORS = [0xffd166, 0xffbe55, 0xf4a261, 0xffe69a];

const gravityScratch: Vec2 = { x: 0, y: 0 };

export interface DebrisBurstOptions {
  x: number;
  y: number;
  vx: number;
  vy: number;
  count: number;
  totalValue: number;
  debrisList: DebrisPiece[];
  nextId: () => string;
  spawnRadius?: number;
  minSpeed?: number;
  maxSpeed?: number;
  angleJitter?: number;
  maxRotSpeed?: number;
  colors?: readonly number[];
  minPieceRadius?: number;
  rng?: Rng;
}

export function spawnDebrisBurst(options: DebrisBurstOptions): void {
  const {
    x,
    y,
    vx,
    vy,
    debrisList,
    nextId,
    spawnRadius = 0,
    minSpeed = 22,
    maxSpeed = 75,
    angleJitter = 0.55,
    maxRotSpeed = 4.5,
    colors = DEBRIS_COLORS,
    minPieceRadius = 2.5,
    rng = Math.random,
  } = options;

  const count = Math.max(1, options.count);
  const totalValue = Math.max(1, options.totalValue);
  const baseValue = Math.floor(totalValue / count);
  let remainder = totalValue - baseValue * count;

  for (let i = 0; i < count; i++) {
    const pieceValue = baseValue + (remainder > 0 ? 1 : 0);
    if (remainder > 0) remainder--;

    const angle = (Math.PI * 2 * i) / count + randRange(-angleJitter * 0.5, angleJitter * 0.5, rng);
    const scatterSpeed = randRange(minSpeed, maxSpeed, rng);
    const color = colors[i % colors.length];
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);

    debrisList.push({
      id: nextId(),
      position: {
        x: x + cos * spawnRadius,
        y: y + sin * spawnRadius,
      },
      prevPosition: { x, y },
      velocity: {
        x: vx + cos * scatterSpeed,
        y: vy + sin * scatterSpeed,
      },
      value: pieceValue,
      radius: pieceValue >= 8 ? 3.8 : pieceValue >= 4 ? Math.max(3.1, minPieceRadius) : minPieceRadius,
      age: 0,
      maxAge: 45,
      rotation: randRange(0, Math.PI * 2, rng),
      rotSpeed: randRange(-maxRotSpeed * 0.5, maxRotSpeed * 0.5, rng),
      magnetized: false,
      color,
    });
  }

  // Enforce global cap by dropping oldest pieces first.
  if (debrisList.length > MAX_ACTIVE_DEBRIS) {
    debrisList.splice(0, debrisList.length - MAX_ACTIVE_DEBRIS);
  }
}

export function spawnDebrisFromEnemy(
  enemy: Enemy,
  debrisList: DebrisPiece[],
  nextId: () => string,
  valueMultiplier = 1,
  rng: Rng = Math.random,
): void {
  spawnDebrisBurst({
    x: enemy.position.x,
    y: enemy.position.y,
    vx: enemy.velocity.x,
    vy: enemy.velocity.y,
    count: Math.max(1, enemy.debrisCount),
    totalValue: Math.max(1, Math.round(enemy.debrisValue * valueMultiplier)),
    debrisList,
    nextId,
    spawnRadius: enemy.radius * 0.45,
    minSpeed: 25,
    maxSpeed: 80,
    angleJitter: 0.55,
    maxRotSpeed: 4.5,
    rng,
  });
}

export function stepDebris(
  state: GameState,
  bodies: CelestialBody[],
  dt: number,
  physDt: number,
  ctx: StepContext,
): number {
  const debrisList = state.debris;
  const player = state.player;
  const magnetRadius = getMagnetRadius(player);
  const magnetRadiusSq = magnetRadius * magnetRadius;
  const magnetSpeed = getMagnetPullSpeed(player);
  const pickupRadius = player.radius + 10;
  const hullScavengerStacks = getPerkStacks(player, 'hull_scavenger');

  let collectedTotal = 0;
  let writeIdx = 0;

  for (let i = 0; i < debrisList.length; i++) {
    const d = debrisList[i];
    d.age += dt;
    if (d.age >= d.maxAge) continue;

    d.prevPosition.x = d.position.x;
    d.prevPosition.y = d.position.y;
    d.rotation += d.rotSpeed * physDt;

    const toPlayerX = player.position.x - d.position.x;
    const toPlayerY = player.position.y - d.position.y;
    const distSq = toPlayerX * toPlayerX + toPlayerY * toPlayerY;
    const pickR = pickupRadius + d.radius;

    if (!player.dockedStationId && distSq <= pickR * pickR) {
      player.debris += d.value;
      player.totalDebrisCollected += d.value;
      collectedTotal += d.value;

      let repaired = false;
      if (
        hullScavengerStacks > 0 &&
        ctx.rng() < PERK_BALANCE.hullScavengerChancePerStack * hullScavengerStacks
      ) {
        const prevHull = player.hull;
        player.hull = Math.min(player.maxHull, player.hull + PERK_BALANCE.hullScavengerHeal);
        if (player.hull > prevHull) {
          repaired = true;
          pushFloatingText(
            state,
            d.position.x,
            d.position.y - 10,
            `+${PERK_BALANCE.hullScavengerHeal} Coque`,
            '#80ed99',
            1.1,
          );
        }
      }

      ctx.effects.push({
        kind: 'pickup',
        x: d.position.x,
        y: d.position.y,
        radius: d.radius,
        maxRadius: d.radius * 4.5 + 8,
        color: repaired ? 0x80ed99 : 0xffd166,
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
      const blend = Math.min(1, physDt * 8.5);
      d.velocity.x += (targetVx - d.velocity.x) * blend;
      d.velocity.y += (targetVy - d.velocity.y) * blend;
    } else {
      d.magnetized = false;
      computeGravitationalAccelerationInto(
        d.position.x,
        d.position.y,
        bodies,
        ctx.physics,
        gravityScratch,
      );
      d.velocity.x += gravityScratch.x * 0.75 * physDt;
      d.velocity.y += gravityScratch.y * 0.75 * physDt;

      // Gentle damping relative to player only when close, or subtle drag in orbit.
      const damp = Math.exp(-physDt * 0.12);
      if (distSq < 1_200 * 1_200) {
        d.velocity.x = player.velocity.x + (d.velocity.x - player.velocity.x) * damp;
        d.velocity.y = player.velocity.y + (d.velocity.y - player.velocity.y) * damp;
      }
    }

    d.position.x += d.velocity.x * physDt;
    d.position.y += d.velocity.y * physDt;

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
