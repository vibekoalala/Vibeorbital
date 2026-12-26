import type { Rng, StepContext } from '../core/context';
import { randRange } from '../core/math';
import { clearTrail, type CelestialBody } from '../simulation/body';
import { circularSpeed, type PhysicsConfig } from '../simulation/physics';
import { pushAlert, pushFloatingText } from './feedback';
import type { GameState, Wormhole } from './types';

const WORMHOLE_RADIUS = 22;
const WORMHOLE_PAIRS: Array<{ pairId: string; label: string; color: number }> = [
  { pairId: 'alpha', label: 'Vortex Alpha', color: 0x56cfe1 },
  { pairId: 'beta', label: 'Vortex Bêta', color: 0xc77dff },
  { pairId: 'gamma', label: 'Vortex Gamma', color: 0x80ff72 },
];

export function spawnWormholesForGalaxy(
  bodies: CelestialBody[],
  physics: PhysicsConfig,
  rng: Rng = Math.random,
): Wormhole[] {
  const bh = bodies.find((b) => b.type === 'black_hole');
  const bhX = bh ? bh.position.x : 0;
  const bhY = bh ? bh.position.y : 0;
  const bhVx = bh ? bh.velocity.x : 0;
  const bhVy = bh ? bh.velocity.y : 0;
  const bhMass = bh ? bh.mass : 4_500_000;

  const wormholes: Wormhole[] = [];
  for (let i = 0; i < WORMHOLE_PAIRS.length; i++) {
    const def = WORMHOLE_PAIRS[i];
    const baseAngle = (i * Math.PI) / WORMHOLE_PAIRS.length + randRange(-0.22, 0.22, rng);
    const rA = randRange(7_000, 14_500, rng);
    const rB = randRange(15_500, 23_000, rng);
    const angleA = baseAngle;
    const angleB = baseAngle + Math.PI + randRange(-0.25, 0.25, rng);

    const makeEnd = (suffix: string, angle: number, r: number): Wormhole => {
      const x = bhX + Math.cos(angle) * r;
      const y = bhY + Math.sin(angle) * r;
      const vCirc = circularSpeed(r, bhMass, physics);
      return {
        id: `wh-${def.pairId}-${suffix}`,
        pairId: def.pairId,
        label: def.label,
        position: { x, y },
        prevPosition: { x, y },
        velocity: {
          x: bhVx - Math.sin(angle) * vCirc,
          y: bhVy + Math.cos(angle) * vCirc,
        },
        radius: WORMHOLE_RADIUS,
        color: def.color,
        phase: randRange(0, Math.PI * 2, rng),
      };
    };

    wormholes.push(makeEnd('a', angleA, rA), makeEnd('b', angleB, rB));
  }

  return wormholes;
}

export function stepWormholes(
  state: GameState,
  bodies: CelestialBody[],
  physDt: number,
  ctx: StepContext,
): void {
  const player = state.player;
  const bh = bodies.find((b) => b.type === 'black_hole');
  const physics = ctx.physics;

  for (let i = 0; i < state.wormholes.length; i++) {
    const wh = state.wormholes[i];
    wh.prevPosition.x = wh.position.x;
    wh.prevPosition.y = wh.position.y;
    wh.phase += physDt * 2.2;

    if (bh) {
      const dx = bh.position.x - wh.position.x;
      const dy = bh.position.y - wh.position.y;
      const distSq = dx * dx + dy * dy + physics.softening * physics.softening;
      const invDist3 = 1 / (distSq * Math.sqrt(distSq));
      const f = physics.G * bh.mass * invDist3;
      wh.velocity.x += dx * f * physDt;
      wh.velocity.y += dy * f * physDt;
      wh.position.x += wh.velocity.x * physDt;
      wh.position.y += wh.velocity.y * physDt;
    }

    if (player.dockedStationId || player.gameOver || player.wormholeCooldown > 0) continue;

    const dxp = player.position.x - wh.position.x;
    const dyp = player.position.y - wh.position.y;
    const trigR = wh.radius + player.radius + 4;
    if (dxp * dxp + dyp * dyp <= trigR * trigR) {
      const partner = state.wormholes.find((w) => w.pairId === wh.pairId && w.id !== wh.id);
      if (!partner) continue;

      const relVx = player.velocity.x - wh.velocity.x;
      const relVy = player.velocity.y - wh.velocity.y;
      const relLen = Math.hypot(relVx, relVy);
      const outDirX = relLen > 1e-3 ? relVx / relLen : Math.cos(player.angle);
      const outDirY = relLen > 1e-3 ? relVy / relLen : Math.sin(player.angle);

      ctx.effects.push({
        kind: 'warp_flash',
        x: wh.position.x,
        y: wh.position.y,
        radius: 10,
        maxRadius: 90,
        color: wh.color,
        secondaryColor: 0xffffff,
        duration: 0.5,
      });

      const destX = partner.position.x + outDirX * (partner.radius + 18);
      const destY = partner.position.y + outDirY * (partner.radius + 18);
      player.prevPosition.x = destX;
      player.prevPosition.y = destY;
      player.position.x = destX;
      player.position.y = destY;
      player.velocity.x = partner.velocity.x + relVx;
      player.velocity.y = partner.velocity.y + relVy;
      player.wormholeCooldown = 3.0;
      clearTrail(player.trail);

      ctx.effects.push({
        kind: 'warp_flash',
        x: destX,
        y: destY,
        radius: 12,
        maxRadius: 110,
        color: partner.color,
        secondaryColor: 0xffffff,
        duration: 0.65,
      });

      state.pendingShake = Math.max(state.pendingShake, 11);
      pushAlert(state, `Transit réussi via ${wh.label} !`, 'info', 3.4);
      pushFloatingText(state, destX, destY - 20, `✦ ${wh.label}`, '#c77dff', 1.5);
      ctx.audio.playWarp();
      break;
    }
  }
}
