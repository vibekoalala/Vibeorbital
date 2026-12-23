import type { Graphics } from 'pixi.js';
import type { PlayerShip, ShipClassId, ShipSkinId } from '../game/types';
import type { Vec2 } from '../simulation/body';
import {
  applySpaghettificationOffset,
  type SpaghettificationState,
} from './blackHoleVisual';

export interface PlayerSkinPalette {
  hull: number;
  mid: number;
  dark: number;
  deep: number;
  accent: number;
  glow: number;
  cockpit: number;
}

const CLASS_PALETTES: Record<ShipClassId, PlayerSkinPalette> = {
  vanguard: {
    hull: 0xe6f7ff,
    mid: 0x8bc6dc,
    dark: 0x162942,
    deep: 0x0a1324,
    accent: 0x56cfe1,
    glow: 0x72efdd,
    cockpit: 0x00f5d4,
  },
  bastion: {
    hull: 0xe8f8f5,
    mid: 0x7ac7a1,
    dark: 0x142d26,
    deep: 0x0a1816,
    accent: 0x80ed99,
    glow: 0xb7efc5,
    cockpit: 0x52b788,
  },
  phantom: {
    hull: 0xffe5ec,
    mid: 0xe08ca8,
    dark: 0x321229,
    deep: 0x190817,
    accent: 0xf72585,
    glow: 0xff70a6,
    cockpit: 0xff4d9e,
  },
  archon: {
    hull: 0xf3e8ff,
    mid: 0xb388eb,
    dark: 0x22133d,
    deep: 0x100821,
    accent: 0xc77dff,
    glow: 0xe0aaff,
    cockpit: 0xd8b4fe,
  },
};

export function getPlayerSkinPalette(
  shipClass: ShipClassId,
  hullColorOverride?: number,
  accentColorOverride?: number,
): PlayerSkinPalette {
  const base = CLASS_PALETTES[shipClass] ?? CLASS_PALETTES.vanguard;
  if (hullColorOverride === undefined && accentColorOverride === undefined) {
    return base;
  }
  return {
    hull: hullColorOverride ?? base.hull,
    mid: base.mid,
    dark: base.dark,
    deep: base.deep,
    accent: accentColorOverride ?? base.accent,
    glow: base.glow,
    cockpit: base.cockpit,
  };
}

export const CLASSIC_PLAYER_HULL = [
  1.5, 0, -1.0, 1.05, -0.45, 0.32, -0.9, 0, -0.45, -0.32, -1.0, -1.05,
] as const;

// Aero-Tactique static polygons
const AERO_VANGUARD_BASE = [
  0.65, 0, -0.12, 0.62, -0.96, 1.12, -1.08, 0.78, -0.68, 0.42, -0.84, 0.34, -0.84, -0.34, -0.68,
  -0.42, -1.08, -0.78, -0.96, -1.12, -0.12, -0.62,
] as const;
const AERO_VANGUARD_SPINE = [
  1.46, 0, 0.55, 0.28, -0.55, 0.34, -0.86, 0.16, -0.72, 0, -0.86, -0.16, -0.55, -0.34, 0.55, -0.28,
] as const;
const AERO_VANGUARD_CANOPY = [
  0.84, 0, 0.34, 0.17, -0.12, 0.13, -0.22, 0, -0.12, -0.13, 0.34, -0.17,
] as const;

const AERO_BASTION_BASE = [
  1.2, 0.48, 0.96, 0.86, -0.24, 1.06, -0.94, 0.88, -0.96, 0.36, -1.02, 0, -0.96, -0.36, -0.94,
  -0.88, -0.24, -1.06, 0.96, -0.86, 1.2, -0.48, 0.76, -0.24, 0.76, 0.24,
] as const;
const AERO_BASTION_BRIDGE = [0.76, 0.28, -0.84, 0.32, -0.84, -0.32, 0.76, -0.28] as const;
const AERO_BASTION_SLIT = [0.56, 0.16, 0.34, 0.22, 0.34, -0.22, 0.56, -0.16] as const;

const AERO_PHANTOM_HULL = [
  1.62, 0, 0.52, 0.2, -0.58, 0.28, -0.94, 0.14, -0.94, -0.14, -0.58, -0.28, 0.52, -0.2,
] as const;
const AERO_PHANTOM_VISOR = [0.98, 0, 0.32, 0.12, -0.22, 0.08, 0.32, -0.12] as const;
const AERO_PHANTOM_GLINT = [0.76, 0, 0.38, -0.05, 0.14, -0.02] as const;

const AERO_ARCHON_BRIDGE = [-0.26, 0.28, -0.88, 0.3, -0.98, 0, -0.88, -0.3, -0.26, -0.28] as const;

// Neo-Vectoriel static polygons
const NEON_VANGUARD_CORE = [
  1.48, 0, 0.22, 0.34, -0.86, 0.28, -0.64, 0, -0.86, -0.28, 0.22, -0.34,
] as const;
const NEON_VANGUARD_DIAMOND = [0.46, 0, 0.14, 0.14, -0.14, 0, 0.14, -0.14] as const;

const NEON_BASTION_HULL = [
  1.18, 0.42, 0.66, 0.94, -0.56, 0.98, -0.96, 0.52, -0.96, -0.52, -0.56, -0.98, 0.66, -0.94, 1.18,
  -0.42, 0.62, -0.28, 0.62, 0.28,
] as const;
const NEON_BASTION_BULKHEAD = [
  0.44, 0.56, -0.52, 0.62, -0.68, 0, -0.52, -0.62, 0.44, -0.56,
] as const;
const NEON_BASTION_CORE_OUTER = [0.24, 0, 0, 0.24, -0.24, 0, 0, -0.24] as const;
const NEON_BASTION_CORE_INNER = [0.115, 0, 0, 0.115, -0.115, 0, 0, -0.115] as const;

const NEON_PHANTOM_DART = [1.64, 0, -0.88, 0.44, -0.58, 0, -0.88, -0.44] as const;

const NEON_ARCHON_OUTER = [1.46, 0, 0.04, 0.66, -0.96, 0, 0.04, -0.66] as const;
const NEON_ARCHON_INNER = [0.74, 0, 0.04, 0.34, -0.46, 0, 0.04, -0.34] as const;

// Hard Sci-Fi static polygons
const SCIFI_STEEL = 0x9fb0c2;
const SCIFI_STEEL_DARK = 0x3a4a5e;
const SCIFI_HULL_LIGHT = 0xdce4ec;
const SCIFI_OUTLINE = 0x182230;

const SCIFI_VANGUARD_FUSELAGE = [
  1.36, 0.12, 1.36, -0.12, 0.86, -0.32, -0.72, -0.34, -0.82, -0.18, -0.82, 0.18, -0.72, 0.34, 0.86,
  0.32,
] as const;
const SCIFI_VANGUARD_VISOR = [0.84, 0.16, 0.54, 0.2, 0.54, -0.2, 0.84, -0.16] as const;

const SCIFI_BASTION_BASE = [
  1.12, 0.56, 0.88, 0.94, -0.96, 0.94, -1.02, 0.44, -1.02, -0.44, -0.96, -0.94, 0.88, -0.94, 1.12,
  -0.56,
] as const;

const SCIFI_PHANTOM_POD = [
  0.76, 0, 0.34, 0.24, -0.56, 0.24, -0.56, -0.24, 0.34, -0.24,
] as const;
const SCIFI_PHANTOM_VISOR = [
  0.58, 0, 0.24, 0.11, 0.04, 0.11, 0.04, -0.11, 0.24, -0.11,
] as const;

const SCIFI_ARCHON_DISH = [
  1.42, 0, 0.96, 0.32, 0.84, 0.22, 0.84, -0.22, 0.96, -0.32,
] as const;

// Relic static polygons
const RELIC_PHANTOM_SPINE = [1.18, 0, 0.28, 0.1, -0.22, 0, 0.28, -0.1] as const;

interface TransformCtx {
  cx: number;
  cy: number;
  rc: number;
  rs: number;
  scale: number;
  hasSpag: boolean;
  spag?: Readonly<SpaghettificationState>;
}

const transformCtxScratch: TransformCtx = {
  cx: 0,
  cy: 0,
  rc: 1,
  rs: 0,
  scale: 1,
  hasSpag: false,
  spag: undefined,
};
const spagScratchPt: Vec2 = { x: 0, y: 0 };
const worldScratchA: Vec2 = { x: 0, y: 0 };
const worldScratchB: Vec2 = { x: 0, y: 0 };

function initTransformCtx(
  cx: number,
  cy: number,
  cos: number,
  sin: number,
  scale: number,
  spag?: Readonly<SpaghettificationState>,
): TransformCtx {
  transformCtxScratch.cx = cx;
  transformCtxScratch.cy = cy;
  transformCtxScratch.rc = cos * scale;
  transformCtxScratch.rs = sin * scale;
  transformCtxScratch.scale = scale;
  transformCtxScratch.hasSpag = spag !== undefined && spag.strength > 1e-4;
  transformCtxScratch.spag = spag;
  return transformCtxScratch;
}

function localToWorld(t: TransformCtx, lx: number, ly: number, out: Vec2): Vec2 {
  let ox = lx * t.rc - ly * t.rs;
  let oy = lx * t.rs + ly * t.rc;
  if (t.hasSpag && t.spag) {
    applySpaghettificationOffset(ox, oy, t.spag, spagScratchPt);
    ox = spagScratchPt.x;
    oy = spagScratchPt.y;
  }
  out.x = t.cx + ox;
  out.y = t.cy + oy;
  return out;
}

function tracePoly(g: Graphics, t: TransformCtx, coords: readonly number[], yMirror = 1): void {
  for (let i = 0; i < coords.length; i += 2) {
    localToWorld(t, coords[i], coords[i + 1] * yMirror, worldScratchA);
    if (i === 0) g.moveTo(worldScratchA.x, worldScratchA.y);
    else g.lineTo(worldScratchA.x, worldScratchA.y);
  }
  g.closePath();
}

function traceRect(
  g: Graphics,
  t: TransformCtx,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
): void {
  localToWorld(t, rx, ry, worldScratchA);
  g.moveTo(worldScratchA.x, worldScratchA.y);
  localToWorld(t, rx + rw, ry, worldScratchA);
  g.lineTo(worldScratchA.x, worldScratchA.y);
  localToWorld(t, rx + rw, ry + rh, worldScratchA);
  g.lineTo(worldScratchA.x, worldScratchA.y);
  localToWorld(t, rx, ry + rh, worldScratchA);
  g.lineTo(worldScratchA.x, worldScratchA.y);
  g.closePath();
}

function traceLine(
  g: Graphics,
  t: TransformCtx,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): void {
  localToWorld(t, x0, y0, worldScratchA);
  localToWorld(t, x1, y1, worldScratchB);
  g.moveTo(worldScratchA.x, worldScratchA.y).lineTo(worldScratchB.x, worldScratchB.y);
}

function drawLocalCircle(
  g: Graphics,
  t: TransformCtx,
  lx: number,
  ly: number,
  localRadius: number,
): Graphics {
  localToWorld(t, lx, ly, worldScratchA);
  const squeeze = t.hasSpag && t.spag ? t.spag.squeeze : 1;
  return g.circle(worldScratchA.x, worldScratchA.y, localRadius * t.scale * squeeze);
}

function traceLocalArc(
  g: Graphics,
  t: TransformCtx,
  lx: number,
  ly: number,
  localRadius: number,
  startA: number,
  endA: number,
  segments = 16,
  moveFirst = true,
): void {
  for (let i = 0; i <= segments; i++) {
    const a = startA + ((endA - startA) * i) / segments;
    localToWorld(t, lx + Math.cos(a) * localRadius, ly + Math.sin(a) * localRadius, worldScratchA);
    if (i === 0 && moveFirst) g.moveTo(worldScratchA.x, worldScratchA.y);
    else g.lineTo(worldScratchA.x, worldScratchA.y);
  }
}

function traceLocalEllipse(
  g: Graphics,
  t: TransformCtx,
  lx: number,
  ly: number,
  rx: number,
  ry: number,
  rot = 0,
  segments = 24,
): void {
  const cr = Math.cos(rot);
  const sr = Math.sin(rot);
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const ex = Math.cos(a) * rx;
    const ey = Math.sin(a) * ry;
    localToWorld(t, lx + ex * cr - ey * sr, ly + ex * sr + ey * cr, worldScratchA);
    if (i === 0) g.moveTo(worldScratchA.x, worldScratchA.y);
    else g.lineTo(worldScratchA.x, worldScratchA.y);
  }
  g.closePath();
}

function traceQuadSegment(
  g: Graphics,
  t: TransformCtx,
  x0: number,
  y0: number,
  cx: number,
  cy: number,
  x1: number,
  y1: number,
  segments = 8,
): void {
  for (let i = 1; i <= segments; i++) {
    const u = i / segments;
    const inv = 1 - u;
    const px = inv * inv * x0 + 2 * inv * u * cx + u * u * x1;
    const py = inv * inv * y0 + 2 * inv * u * cy + u * u * y1;
    localToWorld(t, px, py, worldScratchA);
    g.lineTo(worldScratchA.x, worldScratchA.y);
  }
}

// =============================================================================
// THRUSTER PLUMES
// =============================================================================

function drawLayeredPlume(
  g: Graphics,
  t: TransformCtx,
  x: number,
  y: number,
  len: number,
  halfW: number,
  color: number,
  isBoost: boolean,
  animTime: number,
  phase: number,
): void {
  const flick = 0.92 + 0.1 * Math.sin(animTime * 44 + phase) + 0.06 * Math.sin(animTime * 79 + phase * 1.7);
  const l = len * flick;
  const w = halfW * (isBoost ? 1.2 : 1.0);
  const outerColor = isBoost ? 0xffd166 : color;

  // Soft plasma halo
  localToWorld(t, x, y - w * 1.5, worldScratchA);
  g.moveTo(worldScratchA.x, worldScratchA.y);
  localToWorld(t, x - l * 1.2, y, worldScratchA);
  g.lineTo(worldScratchA.x, worldScratchA.y);
  localToWorld(t, x, y + w * 1.5, worldScratchA);
  g.lineTo(worldScratchA.x, worldScratchA.y)
    .closePath()
    .fill({ color: outerColor, alpha: 0.28 });

  // Main jet cone
  localToWorld(t, x, y - w, worldScratchA);
  g.moveTo(worldScratchA.x, worldScratchA.y);
  localToWorld(t, x - l, y, worldScratchA);
  g.lineTo(worldScratchA.x, worldScratchA.y);
  localToWorld(t, x, y + w, worldScratchA);
  g.lineTo(worldScratchA.x, worldScratchA.y)
    .closePath()
    .fill({ color: outerColor, alpha: 0.88 });

  // White-hot core
  localToWorld(t, x + 0.02, y - w * 0.45, worldScratchA);
  g.moveTo(worldScratchA.x, worldScratchA.y);
  localToWorld(t, x - l * 0.56, y, worldScratchA);
  g.lineTo(worldScratchA.x, worldScratchA.y);
  localToWorld(t, x + 0.02, y + w * 0.45, worldScratchA);
  g.lineTo(worldScratchA.x, worldScratchA.y)
    .closePath()
    .fill({ color: 0xffffff, alpha: 0.95 });
}

export function drawPlayerThrusters(
  g: Graphics,
  x: number,
  y: number,
  cos: number,
  sin: number,
  r: number,
  p: PlayerShip,
  animTime: number,
): void {
  if (p.dockedStationId) return;

  const rc = cos * r;
  const rs = sin * r;
  const flicker = 0.96 + 0.1 * Math.sin(animTime * 47) + 0.06 * Math.sin(animTime * 83);
  const jetColor = p.isBoosting ? 0xffd166 : p.bonuses.accentColor;

  // Classic skin keeps the exact original single-plume thruster rendering.
  if (p.shipSkin === 'classic') {
    const classicJetColor = p.isBoosting ? 0xffd166 : 0x56cfe1;
    if (p.localThrust.x > 0.1) {
      const len = (p.isBoosting ? 1.85 : 1.05) * p.localThrust.x * flicker;
      const tipX = -0.85 - len;
      g.moveTo(x + -0.85 * rc - -0.34 * rs, y + -0.85 * rs + -0.34 * rc)
        .lineTo(x + tipX * rc, y + tipX * rs)
        .lineTo(x + -0.85 * rc - 0.34 * rs, y + -0.85 * rs + 0.34 * rc)
        .closePath()
        .fill({ color: classicJetColor, alpha: 0.92 });
    }
    if (p.localThrust.x < -0.1) {
      const len = (p.isBoosting ? 1.15 : 0.72) * -p.localThrust.x * flicker;
      const tipX = 0.55 + len;
      for (let side = -1; side <= 1; side += 2) {
        const ay = side * 0.34;
        const by = side * 0.52;
        const ty = side * 0.43;
        g.moveTo(x + 0.55 * rc - ay * rs, y + 0.55 * rs + ay * rc)
          .lineTo(x + tipX * rc - ty * rs, y + tipX * rs + ty * rc)
          .lineTo(x + 0.55 * rc - by * rs, y + 0.55 * rs + by * rc)
          .closePath()
          .fill({ color: classicJetColor, alpha: 0.88 });
      }
    }
    if (Math.abs(p.localThrust.y) > 0.1) {
      const exhaustSide = p.localThrust.y > 0 ? -1 : 1;
      const len = (p.isBoosting ? 1.15 : 0.72) * Math.abs(p.localThrust.y) * flicker;
      const baseY = exhaustSide * 0.68;
      const tipY = exhaustSide * (0.68 + len);
      g.moveTo(x + -0.4 * rc - baseY * rs, y + -0.4 * rs + baseY * rc)
        .lineTo(x + -0.25 * rc - tipY * rs, y + -0.25 * rs + tipY * rc)
        .lineTo(x + -0.1 * rc - baseY * rs, y + -0.1 * rs + baseY * rc)
        .closePath()
        .fill({ color: classicJetColor, alpha: 0.88 });
    }
    return;
  }

  const t = initTransformCtx(x, y, cos, sin, r);
  const pal = getPlayerSkinPalette(p.shipClass, p.bonuses.hullColor, p.bonuses.accentColor);

  if (p.localThrust.x > 0.1) {
    const thrustScale = (p.isBoosting ? 1.75 : 1.0) * p.localThrust.x;
    const sc = p.shipClass;
    const sk = p.shipSkin;

    if (sk === 'aero') {
      if (sc === 'vanguard') {
        drawLayeredPlume(g, t, -0.82, -0.26, 0.95 * thrustScale, 0.14, pal.accent, p.isBoosting, animTime, 0);
        drawLayeredPlume(g, t, -0.82, 0.26, 0.95 * thrustScale, 0.14, pal.accent, p.isBoosting, animTime, 1.4);
      } else if (sc === 'bastion') {
        drawLayeredPlume(g, t, -0.92, -0.44, 0.78 * thrustScale, 0.14, pal.accent, p.isBoosting, animTime, 0.2);
        drawLayeredPlume(g, t, -0.98, 0, 0.96 * thrustScale, 0.19, pal.accent, p.isBoosting, animTime, 1.1);
        drawLayeredPlume(g, t, -0.92, 0.44, 0.78 * thrustScale, 0.14, pal.accent, p.isBoosting, animTime, 2.3);
      } else if (sc === 'phantom') {
        drawLayeredPlume(g, t, -0.92, 0, 1.28 * thrustScale, 0.18, pal.accent, p.isBoosting, animTime, 0.4);
        drawLayeredPlume(g, t, -0.76, -0.46, 0.62 * thrustScale, 0.08, pal.glow, p.isBoosting, animTime, 1.9);
        drawLayeredPlume(g, t, -0.76, 0.46, 0.62 * thrustScale, 0.08, pal.glow, p.isBoosting, animTime, 2.8);
      } else {
        drawLayeredPlume(g, t, -0.88, -0.22, 0.88 * thrustScale, 0.13, pal.accent, p.isBoosting, animTime, 0.5);
        drawLayeredPlume(g, t, -0.88, 0.22, 0.88 * thrustScale, 0.13, pal.accent, p.isBoosting, animTime, 1.7);
      }
    } else if (sk === 'neon') {
      if (sc === 'bastion') {
        drawLayeredPlume(g, t, -0.88, -0.34, 0.82 * thrustScale, 0.12, pal.accent, p.isBoosting, animTime, 0);
        drawLayeredPlume(g, t, -0.88, 0.34, 0.82 * thrustScale, 0.12, pal.accent, p.isBoosting, animTime, 1.3);
      } else {
        drawLayeredPlume(g, t, -0.84, 0, 1.15 * thrustScale, 0.16, pal.accent, p.isBoosting, animTime, 0.6);
      }
    } else if (sk === 'scifi') {
      if (sc === 'vanguard') {
        drawLayeredPlume(g, t, -0.9, -0.66, 0.88 * thrustScale, 0.13, pal.accent, p.isBoosting, animTime, 0);
        drawLayeredPlume(g, t, -0.9, 0.66, 0.88 * thrustScale, 0.13, pal.accent, p.isBoosting, animTime, 1.5);
      } else if (sc === 'bastion') {
        drawLayeredPlume(g, t, -1.0, -0.5, 0.72 * thrustScale, 0.14, pal.accent, p.isBoosting, animTime, 0.2);
        drawLayeredPlume(g, t, -1.04, 0, 0.86 * thrustScale, 0.17, pal.accent, p.isBoosting, animTime, 1.1);
        drawLayeredPlume(g, t, -1.0, 0.5, 0.72 * thrustScale, 0.14, pal.accent, p.isBoosting, animTime, 2.0);
      } else if (sc === 'phantom') {
        drawLayeredPlume(g, t, -1.02, -0.36, 1.25 * thrustScale, 0.15, pal.accent, p.isBoosting, animTime, 0.3);
        drawLayeredPlume(g, t, -1.02, 0.36, 1.25 * thrustScale, 0.15, pal.accent, p.isBoosting, animTime, 1.7);
      } else {
        drawLayeredPlume(g, t, -1.02, 0, 0.96 * thrustScale, 0.18, pal.accent, p.isBoosting, animTime, 0.8);
      }
    } else {
      // relic
      drawLayeredPlume(g, t, -0.78, 0, 1.25 * thrustScale, 0.17, pal.glow, p.isBoosting, animTime, 0.4);
    }
  }

  // Forward retro-thruster jets when thrusting backward.
  if (p.localThrust.x < -0.1) {
    const len = (p.isBoosting ? 1.15 : 0.72) * -p.localThrust.x * flicker;
    const tipX = 0.55 + len;
    for (let side = -1; side <= 1; side += 2) {
      const ay = side * 0.34;
      const by = side * 0.52;
      const ty = side * 0.43;
      g.moveTo(x + 0.55 * rc - ay * rs, y + 0.55 * rs + ay * rc)
        .lineTo(x + tipX * rc - ty * rs, y + tipX * rs + ty * rc)
        .lineTo(x + 0.55 * rc - by * rs, y + 0.55 * rs + by * rc)
        .closePath()
        .fill({ color: jetColor, alpha: 0.88 });
    }
  }

  // Lateral RCS thruster jet when strafing.
  if (Math.abs(p.localThrust.y) > 0.1) {
    const exhaustSide = p.localThrust.y > 0 ? -1 : 1;
    const len = (p.isBoosting ? 1.15 : 0.72) * Math.abs(p.localThrust.y) * flicker;
    const baseY = exhaustSide * 0.68;
    const tipY = exhaustSide * (0.68 + len);
    g.moveTo(x + -0.4 * rc - baseY * rs, y + -0.4 * rs + baseY * rc)
      .lineTo(x + -0.25 * rc - tipY * rs, y + -0.25 * rs + tipY * rc)
      .lineTo(x + -0.1 * rc - baseY * rs, y + -0.1 * rs + baseY * rc)
      .closePath()
      .fill({ color: jetColor, alpha: 0.88 });
  }
}

// =============================================================================
// HULL RENDERING (5 SKINS x 4 CLASSES)
// =============================================================================

function drawClassicHull(
  g: Graphics,
  t: TransformCtx,
  strokeW: number,
  hullColor: number,
  accentColor: number,
): void {
  tracePoly(g, t, CLASSIC_PLAYER_HULL);
  g.fill({ color: hullColor }).stroke({ width: strokeW, color: accentColor, alpha: 0.95 });
  drawLocalCircle(g, t, 0.35, 0, 0.32).fill({ color: accentColor, alpha: 0.95 });
}

function drawAeroHull(
  g: Graphics,
  t: TransformCtx,
  strokeW: number,
  shipClass: ShipClassId,
  pal: PlayerSkinPalette,
  animTime: number,
): void {
  if (shipClass === 'vanguard') {
    tracePoly(g, t, AERO_VANGUARD_BASE);
    g.fill({ color: pal.dark }).stroke({ width: strokeW, color: pal.accent, alpha: 0.95 });

    for (let side = -1; side <= 1; side += 2) {
      tracePoly(
        g,
        t,
        [0.35, 0.24, -0.25, 0.58, -0.86, 0.92, -0.78, 0.52, -0.38, 0.26],
        side,
      );
      g.fill({ color: pal.mid });

      traceLine(g, t, -0.18, side * 0.5, -0.78, side * 0.84);
      g.stroke({ width: strokeW * 1.15, color: pal.accent, alpha: 0.95 });

      drawLocalCircle(g, t, -0.96, side * 1.04, 0.065).fill({
        color: side < 0 ? 0xff6b6b : 0x72efdd,
        alpha: 0.95,
      });
    }

    tracePoly(g, t, AERO_VANGUARD_SPINE);
    g.fill({ color: pal.hull }).stroke({ width: strokeW * 0.9, color: pal.accent, alpha: 0.95 });

    tracePoly(g, t, AERO_VANGUARD_CANOPY);
    g.fill({ color: pal.deep }).stroke({ width: strokeW * 0.85, color: pal.cockpit, alpha: 0.95 });

    traceLine(g, t, 0.62, -0.04, 0.24, -0.09);
    g.stroke({ width: strokeW * 0.75, color: 0xffffff, alpha: 0.9 });
  } else if (shipClass === 'bastion') {
    tracePoly(g, t, AERO_BASTION_BASE);
    g.fill({ color: pal.dark }).stroke({ width: strokeW * 1.1, color: pal.accent, alpha: 0.95 });

    for (let side = -1; side <= 1; side += 2) {
      tracePoly(
        g,
        t,
        [1.14, 0.44, 0.88, 0.78, -0.24, 0.92, -0.78, 0.74, -0.78, 0.38, 0.62, 0.3],
        side,
      );
      g.fill({ color: pal.hull }).stroke({ width: strokeW * 0.8, color: pal.mid, alpha: 0.9 });

      traceLine(g, t, 1.06, side * 0.46, 0.82, side * 0.74);
      g.stroke({ width: strokeW * 1.5, color: pal.accent, alpha: 0.95 });
    }

    tracePoly(g, t, AERO_BASTION_BRIDGE);
    g.fill({ color: pal.mid }).stroke({ width: strokeW * 0.8, color: pal.hull, alpha: 0.9 });

    // Hexagonal shield core reactor
    const hexR = 0.28;
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI) / 3;
      localToWorld(t, -0.18 + Math.cos(a) * hexR, Math.sin(a) * hexR, worldScratchA);
      if (k === 0) g.moveTo(worldScratchA.x, worldScratchA.y);
      else g.lineTo(worldScratchA.x, worldScratchA.y);
    }
    g.closePath()
      .fill({ color: pal.deep })
      .stroke({ width: strokeW, color: pal.accent, alpha: 0.95 });

    drawLocalCircle(g, t, -0.18, 0, hexR * 0.45).fill({
      color: pal.accent,
      alpha: 0.72 + 0.25 * Math.sin(animTime * 4),
    });

    tracePoly(g, t, AERO_BASTION_SLIT);
    g.fill({ color: pal.deep }).stroke({ width: strokeW * 0.8, color: pal.glow, alpha: 0.95 });
  } else if (shipClass === 'phantom') {
    for (let side = -1; side <= 1; side += 2) {
      tracePoly(
        g,
        t,
        [0.22, 0.18, 0.96, 0.86, 0.44, 0.98, -0.56, 0.56, -0.96, 0.66, -0.76, 0.24],
        side,
      );
      g.fill({ color: pal.dark }).stroke({ width: strokeW, color: pal.accent, alpha: 0.95 });

      tracePoly(g, t, [0.18, 0.22, 0.84, 0.82, 0.52, 0.86, -0.25, 0.36], side);
      g.fill({ color: pal.mid });
    }

    tracePoly(g, t, AERO_PHANTOM_HULL);
    g.fill({ color: pal.hull }).stroke({ width: strokeW * 0.9, color: pal.accent, alpha: 0.95 });

    tracePoly(g, t, AERO_PHANTOM_VISOR);
    g.fill({ color: pal.accent });

    tracePoly(g, t, AERO_PHANTOM_GLINT);
    g.fill({ color: 0xffffff, alpha: 0.82 });
  } else {
    // archon
    const pulse = 1 + 0.1 * Math.sin(animTime * 5);
    for (let side = -1; side <= 1; side += 2) {
      tracePoly(g, t, [-0.36, 0.42, -0.92, 0.92, -1.08, 0.64, -0.78, 0.22], side);
      g.fill({ color: pal.dark }).stroke({ width: strokeW * 0.9, color: pal.accent, alpha: 0.95 });

      tracePoly(
        g,
        t,
        [1.44, 0.2, 0.82, 0.66, -0.18, 0.86, -0.66, 0.44, -0.44, 0.18, 0.12, 0.44, 0.78, 0.36],
        side,
      );
      g.fill({ color: pal.hull }).stroke({ width: strokeW, color: pal.accent, alpha: 0.95 });
    }

    tracePoly(g, t, AERO_ARCHON_BRIDGE);
    g.fill({ color: pal.mid }).stroke({ width: strokeW * 0.85, color: pal.accent, alpha: 0.95 });

    drawLocalCircle(g, t, 0.26, 0, 0.34 * pulse).fill({ color: pal.accent, alpha: 0.28 });
    traceLocalArc(g, t, 0.26, 0, 0.24, animTime * 2.2, animTime * 2.2 + Math.PI * 1.25, 14);
    g.stroke({ width: strokeW * 0.9, color: pal.glow, alpha: 0.92 });
    drawLocalCircle(g, t, 0.26, 0, 0.16)
      .fill({ color: 0x090314 })
      .stroke({ width: strokeW * 0.7, color: 0xffffff, alpha: 0.95 });
  }
}

function strokeNeonPoly(
  g: Graphics,
  t: TransformCtx,
  coords: readonly number[],
  strokeW: number,
  color: number,
  widthMul = 1,
  yMirror = 1,
): void {
  tracePoly(g, t, coords, yMirror);
  g.stroke({ width: strokeW * 2.5 * widthMul, color, alpha: 0.26 });
  tracePoly(g, t, coords, yMirror);
  g.stroke({ width: strokeW * 1.05 * widthMul, color, alpha: 0.96 });
}

function drawNeonHull(
  g: Graphics,
  t: TransformCtx,
  strokeW: number,
  shipClass: ShipClassId,
  pal: PlayerSkinPalette,
  animTime: number,
): void {
  if (shipClass === 'vanguard') {
    for (let side = -1; side <= 1; side += 2) {
      const wing = [0.48, 0.36, -0.96, 1.08, -0.74, 0.54, -0.2, 0.36] as const;
      tracePoly(g, t, wing, side);
      g.fill({ color: pal.deep });
      strokeNeonPoly(g, t, wing, strokeW, pal.accent, 0.95, side);
    }

    tracePoly(g, t, NEON_VANGUARD_CORE);
    g.fill({ color: 0x091326 });
    strokeNeonPoly(g, t, NEON_VANGUARD_CORE, strokeW, 0xffffff, 1.05);

    traceLine(g, t, 0.86, 0, -0.35, 0);
    traceLine(g, t, 0.45, 0, -0.42, 0.2);
    traceLine(g, t, 0.45, 0, -0.42, -0.2);
    g.stroke({ width: strokeW * 0.8, color: pal.accent, alpha: 0.85 });

    tracePoly(g, t, NEON_VANGUARD_DIAMOND);
    g.fill({ color: pal.glow });
  } else if (shipClass === 'bastion') {
    tracePoly(g, t, NEON_BASTION_HULL);
    g.fill({ color: pal.deep });
    strokeNeonPoly(g, t, NEON_BASTION_HULL, strokeW, pal.accent, 1.1);

    strokeNeonPoly(g, t, NEON_BASTION_BULKHEAD, strokeW, 0xffffff, 0.78);

    tracePoly(g, t, NEON_BASTION_CORE_OUTER);
    g.fill({ color: pal.accent });
    tracePoly(g, t, NEON_BASTION_CORE_INNER);
    g.fill({ color: 0xffffff });
  } else if (shipClass === 'phantom') {
    tracePoly(g, t, NEON_PHANTOM_DART);
    g.fill({ color: pal.deep });
    strokeNeonPoly(g, t, NEON_PHANTOM_DART, strokeW, 0xffffff, 1.0);

    for (let side = -1; side <= 1; side += 2) {
      const blade = [0.96, 0.64, -0.56, 1.04, -0.98, 0.72, 0.16, 0.56] as const;
      tracePoly(g, t, blade, side);
      g.fill({ color: 0x180717 });
      strokeNeonPoly(g, t, blade, strokeW, pal.accent, 0.95, side);
    }

    traceLine(g, t, 1.18, 0, -0.46, 0);
    g.stroke({ width: strokeW * 2.2, color: pal.glow, alpha: 0.28 });
    traceLine(g, t, 1.18, 0, -0.46, 0);
    g.stroke({ width: strokeW * 0.95, color: pal.glow, alpha: 0.96 });
  } else {
    // archon
    const rot = animTime * 1.1;
    for (let k = 0; k < 3; k++) {
      const a0 = rot + (k * Math.PI * 2) / 3;
      traceLocalArc(g, t, 0, 0, 0.96, a0, a0 + 1.32, 12);
      g.stroke({ width: strokeW * 2.3, color: pal.accent, alpha: 0.25 });
      traceLocalArc(g, t, 0, 0, 0.96, a0, a0 + 1.32, 12);
      g.stroke({ width: strokeW * 0.95, color: pal.accent, alpha: 0.95 });
    }

    tracePoly(g, t, NEON_ARCHON_OUTER);
    g.fill({ color: pal.deep });
    strokeNeonPoly(g, t, NEON_ARCHON_OUTER, strokeW, 0xffffff, 1.0);
    strokeNeonPoly(g, t, NEON_ARCHON_INNER, strokeW, pal.glow, 0.85);

    drawLocalCircle(g, t, 0.1, 0, 0.14).fill({ color: pal.glow, alpha: 0.96 });
  }
}

function drawSciFiHull(
  g: Graphics,
  t: TransformCtx,
  strokeW: number,
  shipClass: ShipClassId,
  pal: PlayerSkinPalette,
  animTime: number,
): void {
  if (shipClass === 'vanguard') {
    traceRect(g, t, -0.56, -0.68, 0.44, 1.36);
    g.fill({ color: SCIFI_STEEL_DARK }).stroke({ width: strokeW, color: SCIFI_OUTLINE, alpha: 0.95 });

    for (let side = -1; side <= 1; side += 2) {
      tracePoly(g, t, [0.16, 0.52, 0.02, 0.84, -0.86, 0.84, -0.94, 0.66, -0.86, 0.48], side);
      g.fill({ color: SCIFI_STEEL }).stroke({ width: strokeW, color: SCIFI_OUTLINE, alpha: 0.95 });

      traceRect(g, t, -0.54, side > 0 ? 0.52 : -0.8, 0.24, 0.28);
      g.fill({ color: pal.accent });
    }

    tracePoly(g, t, SCIFI_VANGUARD_FUSELAGE);
    g.fill({ color: SCIFI_HULL_LIGHT }).stroke({ width: strokeW, color: SCIFI_STEEL_DARK, alpha: 0.95 });

    traceLine(g, t, 0.24, -0.31, 0.24, 0.31);
    traceLine(g, t, -0.34, -0.32, -0.34, 0.32);
    g.stroke({ width: strokeW * 0.7, color: SCIFI_STEEL_DARK, alpha: 0.85 });

    tracePoly(g, t, SCIFI_VANGUARD_VISOR);
    g.fill({ color: 0x0e1928 }).stroke({ width: strokeW * 0.85, color: pal.accent, alpha: 0.95 });

    traceRect(g, t, 1.24, -0.05, 0.14, 0.1);
    g.fill({ color: pal.accent });
  } else if (shipClass === 'bastion') {
    tracePoly(g, t, SCIFI_BASTION_BASE);
    g.fill({ color: SCIFI_STEEL_DARK }).stroke({ width: strokeW * 1.1, color: SCIFI_OUTLINE, alpha: 0.95 });

    traceRect(g, t, -0.74, -0.82, 1.56, 0.48);
    g.fill({ color: SCIFI_HULL_LIGHT }).stroke({ width: strokeW * 0.75, color: 0x1e2c3b, alpha: 0.9 });
    traceRect(g, t, -0.74, 0.34, 1.56, 0.48);
    g.fill({ color: SCIFI_HULL_LIGHT }).stroke({ width: strokeW * 0.75, color: 0x1e2c3b, alpha: 0.9 });
    traceRect(g, t, -0.84, -0.34, 1.88, 0.68);
    g.fill({ color: SCIFI_STEEL }).stroke({ width: strokeW * 0.75, color: 0x1e2c3b, alpha: 0.9 });

    traceRect(g, t, 0.86, -0.78, 0.16, 0.44);
    g.fill({ color: pal.accent });
    traceRect(g, t, 0.86, 0.34, 0.16, 0.44);
    g.fill({ color: pal.accent });

    drawLocalCircle(g, t, -0.18, -0.56, 0.17)
      .fill({ color: 0x0e1b18 })
      .stroke({ width: strokeW * 0.9, color: pal.accent, alpha: 0.95 });

    traceRect(g, t, 0.18, -0.18, 0.36, 0.36);
    g.fill({ color: 0x0e1928 }).stroke({ width: strokeW * 0.9, color: pal.glow, alpha: 0.95 });
  } else if (shipClass === 'phantom') {
    traceRect(g, t, 0.35, -0.22, 1.24, 0.1);
    g.fill({ color: SCIFI_STEEL });
    traceRect(g, t, 0.35, 0.12, 1.24, 0.1);
    g.fill({ color: SCIFI_STEEL });
    traceRect(g, t, 1.18, -0.22, 0.4, 0.1);
    g.fill({ color: pal.accent });
    traceRect(g, t, 1.18, 0.12, 0.4, 0.1);
    g.fill({ color: pal.accent });

    for (let side = -1; side <= 1; side += 2) {
      tracePoly(g, t, [0.05, 0.44, -0.44, 0.98, -0.88, 0.92, -0.78, 0.44], side);
      g.fill({ color: SCIFI_STEEL_DARK }).stroke({ width: strokeW * 0.8, color: pal.accent, alpha: 0.9 });

      tracePoly(g, t, [0.22, 0.24, 0.1, 0.52, -0.98, 0.52, -1.02, 0.2], side);
      g.fill({ color: SCIFI_HULL_LIGHT }).stroke({ width: strokeW, color: SCIFI_STEEL_DARK, alpha: 0.95 });
    }

    tracePoly(g, t, SCIFI_PHANTOM_POD);
    g.fill({ color: 0x1d1020 }).stroke({ width: strokeW, color: pal.accent, alpha: 0.95 });

    tracePoly(g, t, SCIFI_PHANTOM_VISOR);
    g.fill({ color: pal.accent });
  } else {
    // archon
    traceRect(g, t, -0.96, -0.14, 2.28, 0.28);
    g.fill({ color: SCIFI_STEEL_DARK }).stroke({ width: strokeW, color: SCIFI_OUTLINE, alpha: 0.95 });

    const coilPositions = [-0.3, 0.42] as const;
    for (let i = 0; i < coilPositions.length; i++) {
      const cx = coilPositions[i];
      traceRect(g, t, cx - 0.12, -0.82, 0.24, 1.64);
      g.fill({ color: SCIFI_HULL_LIGHT }).stroke({ width: strokeW, color: SCIFI_STEEL_DARK, alpha: 0.95 });

      traceRect(g, t, cx - 0.05, -0.74, 0.1, 0.36);
      g.fill({ color: pal.accent });
      traceRect(g, t, cx - 0.05, 0.38, 0.1, 0.36);
      g.fill({ color: pal.accent });
    }

    drawLocalCircle(g, t, 0.06, 0, 0.34).fill({
      color: pal.accent,
      alpha: 0.35 + 0.18 * Math.sin(animTime * 6),
    });
    drawLocalCircle(g, t, 0.06, 0, 0.18).fill({ color: pal.glow, alpha: 0.96 });

    tracePoly(g, t, SCIFI_ARCHON_DISH);
    g.fill({ color: SCIFI_HULL_LIGHT }).stroke({ width: strokeW * 0.9, color: pal.accent, alpha: 0.95 });

    traceRect(g, t, -1.02, -0.3, 0.36, 0.6);
    g.fill({ color: SCIFI_STEEL }).stroke({ width: strokeW, color: SCIFI_STEEL_DARK, alpha: 0.95 });
  }
}

function drawRelicHull(
  g: Graphics,
  t: TransformCtx,
  strokeW: number,
  shipClass: ShipClassId,
  pal: PlayerSkinPalette,
  animTime: number,
  isBoosting: boolean,
): void {
  const drift = (isBoosting ? 0.12 : 0.03) + 0.025 * Math.sin(animTime * 4);

  if (shipClass === 'vanguard') {
    localToWorld(t, 1.44, 0, worldScratchA);
    g.moveTo(worldScratchA.x, worldScratchA.y);
    traceQuadSegment(g, t, 1.44, 0, 0.45, 0.32, -0.84, 1.06, 8);
    traceQuadSegment(g, t, -0.84, 1.06, -0.34, 0.42, -0.72, 0, 6);
    traceQuadSegment(g, t, -0.72, 0, -0.34, -0.42, -0.84, -1.06, 6);
    traceQuadSegment(g, t, -0.84, -1.06, 0.45, -0.32, 1.44, 0, 8);
    g.closePath()
      .fill({ color: pal.hull })
      .stroke({ width: strokeW, color: pal.accent, alpha: 0.95 });

    for (let side = -1; side <= 1; side += 2) {
      const y0 = side * (0.58 + drift);
      const yc1 = side * (0.98 + drift);
      const y1 = side * (1.22 + drift);
      const yc2 = side * (0.86 + drift);
      const y2 = side * (0.56 + drift);
      localToWorld(t, 0.42, y0, worldScratchA);
      g.moveTo(worldScratchA.x, worldScratchA.y);
      traceQuadSegment(g, t, 0.42, y0, -0.18, yc1, -0.96, y1, 6);
      traceQuadSegment(g, t, -0.96, y1, -0.38, yc2, 0.16, y2, 6);
      g.closePath().fill({ color: pal.accent, alpha: 0.85 });
    }

    localToWorld(t, 0.86, 0, worldScratchA);
    g.moveTo(worldScratchA.x, worldScratchA.y);
    traceQuadSegment(g, t, 0.86, 0, 0.26, 0.22, -0.26, 0, 6);
    traceQuadSegment(g, t, -0.26, 0, 0.26, -0.22, 0.86, 0, 6);
    g.closePath()
      .fill({ color: pal.deep })
      .stroke({ width: strokeW * 0.9, color: pal.glow, alpha: 0.95 });

    drawLocalCircle(g, t, 0.26, 0, 0.11).fill({ color: pal.glow, alpha: 0.95 });
  } else if (shipClass === 'bastion') {
    // Levitating curved shield-arc prow
    const prowX1 = 0.18 + drift * 0.7;
    const prowX2 = 0.02 + drift * 0.7;
    traceLocalArc(g, t, prowX1, 0, 1.04, -1.08, 1.08, 14, true);
    traceLocalArc(g, t, prowX2, 0, 0.86, 1.02, -1.02, 14, false);
    g.closePath()
      .fill({ color: pal.accent })
      .stroke({ width: strokeW * 0.85, color: 0xffffff, alpha: 0.9 });

    traceLocalEllipse(g, t, -0.14, 0, 0.86, 0.72, 0, 22);
    g.fill({ color: pal.hull }).stroke({ width: strokeW, color: pal.mid, alpha: 0.95 });

    traceLocalEllipse(g, t, -0.2, 0, 0.56, 0.44, 0, 18);
    g.fill({ color: pal.dark }).stroke({ width: strokeW * 0.9, color: pal.accent, alpha: 0.95 });

    drawLocalCircle(g, t, -0.14, 0, 0.2 * (1 + 0.08 * Math.sin(animTime * 4))).fill({
      color: pal.glow,
      alpha: 0.95,
    });
  } else if (shipClass === 'phantom') {
    localToWorld(t, 1.62, 0, worldScratchA);
    g.moveTo(worldScratchA.x, worldScratchA.y);
    traceQuadSegment(g, t, 1.62, 0, 0.42, 0.24, -0.82, 0.16, 8);
    localToWorld(t, -0.62, 0, worldScratchA);
    g.lineTo(worldScratchA.x, worldScratchA.y);
    localToWorld(t, -0.82, -0.16, worldScratchA);
    g.lineTo(worldScratchA.x, worldScratchA.y);
    traceQuadSegment(g, t, -0.82, -0.16, 0.42, -0.24, 1.62, 0, 8);
    g.closePath()
      .fill({ color: pal.hull })
      .stroke({ width: strokeW, color: pal.accent, alpha: 0.95 });

    for (let side = -1; side <= 1; side += 2) {
      const y0 = side * (0.28 + drift);
      const yc1 = side * (0.98 + drift);
      const y1 = side * (0.92 + drift);
      const yc2 = side * (0.64 + drift);
      const y2 = side * (0.26 + drift);
      localToWorld(t, 0.76, y0, worldScratchA);
      g.moveTo(worldScratchA.x, worldScratchA.y);
      traceQuadSegment(g, t, 0.76, y0, 0.28, yc1, -0.98, y1, 7);
      traceQuadSegment(g, t, -0.98, y1, -0.08, yc2, 0.34, y2, 7);
      g.closePath()
        .fill({ color: pal.dark })
        .stroke({ width: strokeW, color: pal.accent, alpha: 0.95 });
    }

    tracePoly(g, t, RELIC_PHANTOM_SPINE);
    g.fill({ color: pal.accent });
  } else {
    // archon: mandorla + twin tilted gyroscopic rings + 3 orbiting crystals
    const rot = animTime * 0.9;
    traceLocalEllipse(g, t, 0, 0, 1.02, 0.44, rot + 0.55, 22);
    g.stroke({ width: strokeW * 0.95, color: pal.accent, alpha: 0.85 });
    traceLocalEllipse(g, t, 0, 0, 1.02, 0.44, rot - 0.55, 22);
    g.stroke({ width: strokeW * 0.95, color: pal.glow, alpha: 0.85 });

    localToWorld(t, 1.42, 0, worldScratchA);
    g.moveTo(worldScratchA.x, worldScratchA.y);
    traceQuadSegment(g, t, 1.42, 0, 0.24, 0.52, -0.92, 0, 8);
    traceQuadSegment(g, t, -0.92, 0, 0.24, -0.52, 1.42, 0, 8);
    g.closePath()
      .fill({ color: pal.hull })
      .stroke({ width: strokeW, color: pal.accent, alpha: 0.95 });

    localToWorld(t, 0.76, 0, worldScratchA);
    g.moveTo(worldScratchA.x, worldScratchA.y);
    traceQuadSegment(g, t, 0.76, 0, 0.14, 0.24, -0.44, 0, 6);
    traceQuadSegment(g, t, -0.44, 0, 0.14, -0.24, 0.76, 0, 6);
    g.closePath().fill({ color: pal.deep });

    drawLocalCircle(g, t, 0.16, 0, 0.14).fill({ color: pal.glow, alpha: 0.96 });

    for (let k = 0; k < 3; k++) {
      const a = animTime * 1.6 + (k * Math.PI * 2) / 3;
      drawLocalCircle(g, t, Math.cos(a) * 0.95, Math.sin(a) * 0.82, 0.085).fill({
        color: 0xffffff,
        alpha: 0.95,
      });
    }
  }
}

export function drawPlayerHull(
  g: Graphics,
  x: number,
  y: number,
  cos: number,
  sin: number,
  r: number,
  strokeW: number,
  shipClass: ShipClassId,
  shipSkin: ShipSkinId,
  hullColor: number,
  accentColor: number,
  animTime: number,
  isBoosting: boolean,
  spag?: Readonly<SpaghettificationState>,
): void {
  const t = initTransformCtx(x, y, cos, sin, r, spag);

  if (shipSkin === 'classic') {
    drawClassicHull(g, t, strokeW, hullColor, accentColor);
    return;
  }

  // Subtle Mach shock arc when boosting on custom skins.
  if (isBoosting) {
    traceLocalArc(g, t, 0.35, 0, 1.38, -0.75, 0.75, 12);
    g.stroke({
      width: strokeW * 1.05,
      color: 0xffd166,
      alpha: 0.34 + 0.12 * Math.sin(animTime * 14),
    });
  }

  const pal = getPlayerSkinPalette(shipClass, hullColor, accentColor);
  if (shipSkin === 'aero') {
    drawAeroHull(g, t, strokeW, shipClass, pal, animTime);
  } else if (shipSkin === 'neon') {
    drawNeonHull(g, t, strokeW, shipClass, pal, animTime);
  } else if (shipSkin === 'scifi') {
    drawSciFiHull(g, t, strokeW, shipClass, pal, animTime);
  } else {
    drawRelicHull(g, t, strokeW, shipClass, pal, animTime, isBoosting);
  }
}
