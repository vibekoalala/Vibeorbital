import type { Graphics } from 'pixi.js';

export interface ArcStrokeStyle {
  width: number;
  color: number;
  alpha: number;
}

/**
 * Strokes an open circular arc using strictly distinct polyline segments (`moveTo` + `lineTo`).
 *
 * Workaround for PixiJS v8 `moveTo(start).arc(...)`: `buildArc` re-emits the arc start point,
 * creating a zero-length initial segment whose normal divides by 0 in `buildLine` (producing
 * `NaN` vertices that collapse to `(0, 0)` on mobile GPUs).
 */
export function strokeArc(
  g: Graphics,
  cx: number,
  cy: number,
  radius: number,
  startAngle: number,
  endAngle: number,
  style: ArcStrokeStyle,
): void {
  const span = endAngle - startAngle;
  if (radius <= 0 || Math.abs(span) < 1e-4) {
    return;
  }

  const segments = Math.max(6, Math.min(64, Math.ceil(Math.abs(span) * 8)));
  for (let i = 0; i <= segments; i++) {
    const a = startAngle + (span * i) / segments;
    const x = cx + Math.cos(a) * radius;
    const y = cy + Math.sin(a) * radius;
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.stroke(style);
}
