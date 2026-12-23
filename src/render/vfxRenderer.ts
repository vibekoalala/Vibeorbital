import type { Graphics } from 'pixi.js';
import type { VisualEffectEvent } from '../core/effects';
import { isInBounds, type ViewportBounds } from '../core/math';

const MAX_ACTIVE_EFFECTS = 160;

interface EffectSpark {
  angle: number;
  speed: number;
  size: number;
}

interface ActiveEffect {
  event: VisualEffectEvent;
  age: number;
  sparks: EffectSpark[];
}

function getSparkCount(kind: VisualEffectEvent['kind']): number {
  switch (kind) {
    case 'supernova':
      return 28;
    case 'enemy_explode':
      return 14;
    case 'singularity':
      return 12;
    case 'merge':
    case 'emp_nova':
      return 10;
    case 'solar_impact':
    case 'asteroid_break':
      return 8;
    case 'warp_flash':
    case 'slingshot':
      return 6;
    case 'hit':
    case 'bullet_impact':
      return 4;
    default:
      return 0;
  }
}

/**
 * Manages transient shockwaves, flashes, and spark particle bursts in world space.
 * Caps simultaneous active effects at MAX_ACTIVE_EFFECTS, dropping the oldest on overflow.
 */
export class VfxRenderer {
  private readonly activeEffects: ActiveEffect[] = [];

  public addEffects(events: readonly VisualEffectEvent[]): void {
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      const sparkCount = getSparkCount(ev.kind);
      const sparks: EffectSpark[] = [];

      for (let s = 0; s < sparkCount; s++) {
        sparks.push({
          angle: Math.random() * Math.PI * 2,
          speed: 0.4 + Math.random() * 0.9,
          size: ev.kind === 'supernova' ? 3 + Math.random() * 5 : 1.5 + Math.random() * 2.5,
        });
      }

      this.activeEffects.push({
        event: ev,
        age: 0,
        sparks,
      });
    }

    if (this.activeEffects.length > MAX_ACTIVE_EFFECTS) {
      this.activeEffects.splice(0, this.activeEffects.length - MAX_ACTIVE_EFFECTS);
    }
  }

  public render(g: Graphics, dt: number, zoom: number, bounds?: ViewportBounds): void {
    g.clear();

    const minStroke = 1.6 / zoom;
    let writeIdx = 0;

    for (let i = 0; i < this.activeEffects.length; i++) {
      const fx = this.activeEffects[i];
      fx.age += dt;
      const t = fx.age / fx.event.duration;
      if (t >= 1) continue;

      this.activeEffects[writeIdx++] = fx;
      const ev = fx.event;
      if (bounds && !isInBounds(ev.x, ev.y, ev.maxRadius * 1.5 + 50, bounds)) {
        continue;
      }

      const easeOut = 1 - Math.pow(1 - t, 3);
      const alpha = 1 - t;
      const currR = ev.radius + (ev.maxRadius - ev.radius) * easeOut;

      if (ev.kind === 'supernova') {
        if (t < 0.45) {
          const coreAlpha = (1 - t / 0.45) * 0.92;
          g.circle(ev.x, ev.y, currR * 0.42).fill({ color: ev.color, alpha: coreAlpha });
        }
        g.circle(ev.x, ev.y, currR).stroke({
          width: Math.max(minStroke * 2.5, (1 - t) * 28),
          color: ev.secondaryColor ?? ev.color,
          alpha: alpha * 0.85,
        });
        g.circle(ev.x, ev.y, currR * 0.72).stroke({
          width: Math.max(minStroke * 1.5, (1 - t) * 14),
          color: ev.color,
          alpha: alpha * 0.65,
        });
      } else if (ev.kind === 'spawn' || ev.kind === 'dock') {
        g.circle(ev.x, ev.y, currR).stroke({
          width: Math.max(minStroke * 1.6, 3 / zoom),
          color: ev.secondaryColor ?? ev.color,
          alpha: alpha * 0.75,
        });
        g.circle(ev.x, ev.y, currR * 0.35).fill({
          color: ev.color,
          alpha: alpha * 0.18,
        });
      } else if (ev.kind === 'accretion') {
        const shrinkR = ev.maxRadius * (1 - easeOut * 0.7);
        g.circle(ev.x, ev.y, Math.max(shrinkR, 4)).stroke({
          width: Math.max(minStroke * 1.8, 3 / zoom),
          color: ev.secondaryColor ?? ev.color,
          alpha: alpha * 0.8,
        });
      } else if (ev.kind === 'emp_nova') {
        g.circle(ev.x, ev.y, currR).stroke({
          width: Math.max(minStroke * 2.1, 3.2 / zoom),
          color: ev.color || 0x00f5d4,
          alpha: alpha * 0.92,
        });
        g.circle(ev.x, ev.y, currR * 0.68).stroke({
          width: Math.max(minStroke * 1.4, 2 / zoom),
          color: ev.secondaryColor ?? 0x56cfe1,
          alpha: alpha * 0.78,
        });
        if (t < 0.28) {
          g.circle(ev.x, ev.y, currR * 0.25).fill({
            color: 0xe0fbfc,
            alpha: (1 - t / 0.28) * 0.4,
          });
        }
      } else if (ev.kind === 'warp_flash') {
        g.circle(ev.x, ev.y, currR).stroke({
          width: Math.max(minStroke * 1.8, 2.6 / zoom),
          color: ev.color,
          alpha: alpha * 0.92,
        });
        const streakLen = currR * 1.35;
        g.moveTo(ev.x - streakLen, ev.y)
          .lineTo(ev.x + streakLen, ev.y)
          .moveTo(ev.x, ev.y - streakLen * 0.65)
          .lineTo(ev.x, ev.y + streakLen * 0.65)
          .stroke({
            width: Math.max(minStroke * 1.4, 2.2 / zoom),
            color: ev.secondaryColor ?? 0xffffff,
            alpha: alpha * 0.85,
          });
      } else if (ev.kind === 'singularity') {
        if (t < 0.52) {
          const ct = t / 0.52;
          const collapseR = ev.maxRadius * (1 - ct * 0.85);
          g.circle(ev.x, ev.y, Math.max(collapseR, 4))
            .fill({ color: 0x10002b, alpha: 0.45 * (1 - ct * 0.3) })
            .stroke({
              width: Math.max(minStroke * 2, 3 / zoom),
              color: ev.color,
              alpha: 0.88,
            });
        } else {
          const bt = (t - 0.52) / 0.48;
          const burstR = ev.radius + (ev.maxRadius * 1.15 - ev.radius) * (1 - Math.pow(1 - bt, 3));
          const bAlpha = 1 - bt;
          g.circle(ev.x, ev.y, burstR).stroke({
            width: Math.max(minStroke * 2.2, 3.2 / zoom),
            color: ev.secondaryColor ?? 0xe0aaff,
            alpha: bAlpha * 0.95,
          });
          g.circle(ev.x, ev.y, burstR * 0.35).fill({
            color: 0xffffff,
            alpha: bAlpha * 0.55,
          });
        }
      } else if (ev.kind === 'slingshot') {
        g.circle(ev.x, ev.y, currR).stroke({
          width: Math.max(minStroke * 1.8, 2.5 / zoom),
          color: ev.color || 0xffd166,
          alpha: alpha * 0.88,
        });
        const a0 = -Math.PI * 0.65 + t * 2.2;
        const a1 = a0 + Math.PI * 1.15;
        const arcR = currR * 0.78;
        g.moveTo(ev.x + Math.cos(a0) * arcR, ev.y + Math.sin(a0) * arcR)
          .arc(ev.x, ev.y, arcR, a0, a1)
          .stroke({
            width: Math.max(minStroke * 1.4, 2 / zoom),
            color: ev.secondaryColor ?? 0xfff3b0,
            alpha: alpha * 0.8,
          });
      } else if (ev.kind === 'asteroid_break') {
        g.circle(ev.x, ev.y, currR).stroke({
          width: Math.max(minStroke * 1.4, 2 / zoom),
          color: ev.color,
          alpha: alpha * 0.62,
        });
        g.circle(ev.x, ev.y, currR * 0.45).fill({
          color: ev.secondaryColor ?? ev.color,
          alpha: alpha * 0.16,
        });
      } else if (ev.kind === 'pickup' || ev.kind === 'shield_hit') {
        g.circle(ev.x, ev.y, currR).stroke({
          width: Math.max(minStroke * 1.2, 2 / zoom),
          color: ev.color,
          alpha: alpha * 0.85,
        });
      } else {
        g.circle(ev.x, ev.y, currR).stroke({
          width: Math.max(minStroke * 1.5, 2.2 / zoom),
          color: ev.color,
          alpha: alpha * 0.85,
        });
        if (t < 0.35) {
          g.circle(ev.x, ev.y, ev.radius * (1.8 + t * 2)).fill({
            color: ev.secondaryColor ?? ev.color,
            alpha: (1 - t / 0.35) * 0.65,
          });
        }
      }

      for (let s = 0; s < fx.sparks.length; s++) {
        const sp = fx.sparks[s];
        const dist = currR * sp.speed;
        const sx = ev.x + Math.cos(sp.angle) * dist;
        const sy = ev.y + Math.sin(sp.angle) * dist;
        const sr = Math.max(sp.size, 2 / zoom) * (1 - t * 0.6);
        g.circle(sx, sy, sr).fill({ color: ev.color, alpha: alpha * 0.9 });
      }
    }

    this.activeEffects.length = writeIdx;
  }

  public clear(): void {
    this.activeEffects.length = 0;
  }
}
