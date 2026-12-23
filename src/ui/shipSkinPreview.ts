import type { Graphics } from 'pixi.js';
import { SHIP_CLASSES } from '../game/rogueliteConfig';
import type { PlayerShip, ShipClassId, ShipSkinId } from '../game/types';
import {
  drawPlayerHull,
  drawPlayerThrusters,
  getPlayerSkinPalette,
} from '../render/playerShipRenderer';
import { toHexColor } from './dom';

interface FillOpts {
  color: number;
  alpha?: number;
}

interface StrokeOpts {
  width: number;
  color: number;
  alpha?: number;
}

/**
 * Lightweight Canvas 2D adapter matching the subset of PixiJS v8 Graphics
 * used by `playerShipRenderer.ts`, guaranteeing 1:1 visual parity between
 * the Hangar previews and the live PixiJS world without duplicating geometry.
 */
class Canvas2DGraphicsAdapter {
  private readonly ctx: CanvasRenderingContext2D;
  private hasPainted = true;

  constructor(ctx: CanvasRenderingContext2D) {
    this.ctx = ctx;
  }

  private ensureOpenPath(): void {
    if (this.hasPainted) {
      this.ctx.beginPath();
      this.hasPainted = false;
    }
  }

  public moveTo(x: number, y: number): this {
    this.ensureOpenPath();
    this.ctx.moveTo(x, y);
    return this;
  }

  public lineTo(x: number, y: number): this {
    this.ensureOpenPath();
    this.ctx.lineTo(x, y);
    return this;
  }

  public closePath(): this {
    this.ctx.closePath();
    return this;
  }

  public circle(x: number, y: number, r: number): this {
    this.ensureOpenPath();
    this.ctx.moveTo(x + r, y);
    this.ctx.arc(x, y, Math.max(0.1, r), 0, Math.PI * 2);
    return this;
  }

  public fill(opts: FillOpts): this {
    this.ctx.fillStyle = toHexColor(opts.color);
    this.ctx.globalAlpha = opts.alpha ?? 1;
    this.ctx.fill();
    this.ctx.globalAlpha = 1;
    this.hasPainted = true;
    return this;
  }

  public stroke(opts: StrokeOpts): this {
    this.ctx.lineWidth = opts.width;
    this.ctx.strokeStyle = toHexColor(opts.color);
    this.ctx.globalAlpha = opts.alpha ?? 1;
    this.ctx.stroke();
    this.ctx.globalAlpha = 1;
    this.hasPainted = true;
    return this;
  }
}

const PREVIEW_STARS = Array.from({ length: 24 }, (_, i) => ({
  x: ((i * 73.13) % 100) / 100,
  y: ((i * 39.71 + 17) % 100) / 100,
  r: i % 5 === 0 ? 1.4 : i % 2 === 0 ? 0.95 : 0.65,
  speed: 0.045 + (i % 4) * 0.024,
  alpha: 0.24 + (i % 5) * 0.14,
}));

export interface SkinPreviewOptions {
  animTime?: number;
  boosting?: boolean;
  compact?: boolean;
  showRealScale?: boolean;
}

function buildPreviewShipStub(
  shipClass: ShipClassId,
  skinId: ShipSkinId,
  boosting: boolean,
): PlayerShip {
  const spec = SHIP_CLASSES[shipClass];
  return {
    shipClass,
    shipSkin: skinId,
    isBoosting: boosting,
    dockedStationId: null,
    localThrust: { x: 1, y: 0 },
    bonuses: {
      hullColor: spec.hullColor,
      accentColor: spec.accentColor,
    },
  } as PlayerShip;
}

/**
 * Renders a crisp DPR-aware preview of a player ship class & skin onto a Canvas 2D element
 * using the exact same PixiJS vector geometry as the live game.
 */
export function renderShipSkinPreview(
  canvas: HTMLCanvasElement,
  skinId: ShipSkinId,
  shipClass: ShipClassId,
  options: SkinPreviewOptions = {},
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const animTime = options.animTime ?? 0;
  const boosting = options.boosting ?? false;
  const compact = options.compact ?? false;
  const showRealScale = options.showRealScale ?? !compact;

  const cssW = canvas.clientWidth || canvas.width || (compact ? 42 : 240);
  const cssH = canvas.clientHeight || canvas.height || (compact ? 42 : 124);
  if (cssW < 4 || cssH < 4) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const targetW = Math.round(cssW * dpr);
  const targetH = Math.round(cssH * dpr);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }

  const spec = SHIP_CLASSES[shipClass];
  const pal = getPlayerSkinPalette(shipClass, spec.hullColor, spec.accentColor);
  const g = new Canvas2DGraphicsAdapter(ctx) as unknown as Graphics;
  const shipStub = buildPreviewShipStub(shipClass, skinId, boosting);

  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // Background
  ctx.fillStyle = compact ? '#080f20' : '#050814';
  ctx.fillRect(0, 0, cssW, cssH);

  const grad = ctx.createRadialGradient(
    cssW * (compact ? 0.5 : 0.45),
    cssH * 0.5,
    2,
    cssW * (compact ? 0.5 : 0.45),
    cssH * 0.5,
    Math.max(cssW, cssH) * 0.65,
  );
  grad.addColorStop(0, toHexColor(pal.deep));
  grad.addColorStop(1, 'rgba(5, 8, 20, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, cssW, cssH);

  if (!compact) {
    const speedMul = boosting ? 2.5 : 1.0;
    for (let i = 0; i < PREVIEW_STARS.length; i++) {
      const st = PREVIEW_STARS[i];
      const sx = ((((st.x - animTime * st.speed * speedMul) % 1) + 1) % 1) * cssW;
      const sy = st.y * cssH;
      ctx.fillStyle = `rgba(215, 232, 255, ${st.alpha})`;
      if (boosting) {
        ctx.fillRect(sx, sy, st.r * 4.5, st.r * 0.9);
      } else {
        ctx.beginPath();
        ctx.arc(sx, sy, st.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Primary ship render
  const scale = compact
    ? Math.min(cssW, cssH) * 0.25
    : Math.min(cssW * 0.14, cssH * 0.27);
  const cx = compact ? cssW * 0.5 : cssW * 0.44;
  const cy = compact ? cssH * 0.52 : cssH * 0.52 + Math.sin(animTime * 2.4) * 2.5;
  const angle = compact ? -Math.PI * 0.25 : Math.sin(animTime * 1.5) * 0.05;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const strokeW = Math.max(0.95, scale * 0.052);

  if (!compact) {
    drawPlayerThrusters(g, cx, cy, cos, sin, scale, shipStub, animTime);
  }
  drawPlayerHull(
    g,
    cx,
    cy,
    cos,
    sin,
    scale,
    strokeW,
    shipClass,
    skinId,
    spec.hullColor,
    spec.accentColor,
    animTime,
    boosting,
  );

  // Real 1x combat scale inset badge
  if (showRealScale && cssW >= 160 && cssH >= 90) {
    const boxW = 42;
    const boxH = 34;
    const bx = cssW - boxW - 8;
    const by = 8;
    ctx.fillStyle = 'rgba(10, 17, 34, 0.78)';
    ctx.strokeStyle = 'rgba(130, 175, 220, 0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(bx, by, boxW, boxH, 6);
    ctx.fill();
    ctx.stroke();

    const miniAngle = -0.35;
    const mc = Math.cos(miniAngle);
    const ms = Math.sin(miniAngle);
    const mx = bx + boxW * 0.52;
    const my = by + boxH * 0.5;
    drawPlayerThrusters(g, mx, my, mc, ms, 7.2, shipStub, animTime);
    drawPlayerHull(
      g,
      mx,
      my,
      mc,
      ms,
      7.2,
      1.0,
      shipClass,
      skinId,
      spec.hullColor,
      spec.accentColor,
      animTime,
      boosting,
    );

    ctx.fillStyle = 'rgba(176, 200, 232, 0.72)';
    ctx.font = '10px ui-monospace, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('1× jeu', bx + boxW * 0.5, by + boxH + 11);
  }

  ctx.restore();
}
