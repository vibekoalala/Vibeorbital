import type { Contract, GameState } from '../game/types';
import type { CelestialBody } from '../simulation/body';

const DEFAULT_MAP_RINGS: readonly number[] = [0.33, 0.66, 0.98];

/** Converts a 24-bit RGB integer into a CSS hex color string (`#rrggbb`). */
export function toHexColor(color: number): string {
  return `#${(color & 0xffffff).toString(16).padStart(6, '0')}`;
}

/** Renders level indicator pips HTML matching `.level-pips` / `.level-pip` styles. */
export function renderLevelPips(
  level: number,
  maxLevel: number,
  baseClass = 'level-pips',
  pipClass = 'level-pip',
  tag: 'div' | 'span' = 'span',
): string {
  let pipsHtml = '';
  for (let i = 0; i < maxLevel; i++) {
    pipsHtml += `<span class="${pipClass}${i < level ? ' filled' : ''}"></span>`;
  }
  return `<${tag} class="${baseClass}">${pipsHtml}</${tag}>`;
}

/**
 * Resolves the world-space target coordinates of a contract:
 * - `bounty`: live target enemy position if present, otherwise fallback `targetBodyId`
 * - `delivery`: target station position
 * - `stellar_scan` (or fallback): target celestial body position
 */
export function resolveContractTargetPosition(
  contract: Contract,
  state: GameState,
  bodies: CelestialBody[],
): { x: number; y: number } | null {
  if (contract.type === 'bounty' && contract.targetEnemyId) {
    const enemy = state.enemies.find((e) => e.id === contract.targetEnemyId);
    if (enemy) {
      return { x: enemy.position.x, y: enemy.position.y };
    }
  }
  if (contract.type === 'delivery' && contract.targetStationId) {
    const station = state.stations.find((s) => s.id === contract.targetStationId);
    if (station) {
      return { x: station.position.x, y: station.position.y };
    }
  }
  if (contract.targetBodyId) {
    const body = bodies.find((b) => b.id === contract.targetBodyId);
    if (body) {
      return { x: body.position.x, y: body.position.y };
    }
  }
  return null;
}

/** Queries a required DOM element and throws a descriptive error if missing. */
export function queryRequired<T extends Element>(root: ParentNode, selector: string): T {
  const el = root.querySelector<T>(selector);
  if (!el) {
    throw new Error(`Missing required UI element: ${selector}`);
  }
  return el;
}

/** Updates `textContent` only when the string value actually changed. */
export function setTextIfChanged(el: HTMLElement, text: string): void {
  if (el.textContent !== text) {
    el.textContent = text;
  }
}

/** Updates `style.width` only when the width string actually changed. */
export function setWidthIfChanged(el: HTMLElement, width: string): void {
  if (el.style.width !== width) {
    el.style.width = width;
  }
}

/** Draws the dark backdrop, subtle crosshairs, and concentric range rings for radar/galaxy canvases. */
export function drawGalaxyMapBackdrop(
  ctx: CanvasRenderingContext2D,
  size: number,
  rings: readonly number[] = DEFAULT_MAP_RINGS,
  ringInset = 6,
  crosshairInset = 4,
): void {
  const half = size * 0.5;
  ctx.fillStyle = 'rgba(5, 9, 20, 0.95)';
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(130, 175, 255, 0.08)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(half, crosshairInset);
  ctx.lineTo(half, size - crosshairInset);
  ctx.moveTo(crosshairInset, half);
  ctx.lineTo(size - crosshairInset, half);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(130, 175, 255, 0.14)';
  const maxRadius = half - ringInset;
  for (let i = 0; i < rings.length; i++) {
    ctx.beginPath();
    ctx.arc(half, half, maxRadius * rings[i], 0, Math.PI * 2);
    ctx.stroke();
  }
}
