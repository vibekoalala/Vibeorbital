export function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function randRange(min: number, max: number, rng: () => number = Math.random): number {
  return min + rng() * (max - min);
}

export function hillRadius(dist: number, mass: number, parentMass: number): number {
  return dist * Math.cbrt(mass / (3 * Math.max(parentMass, 1)));
}

export interface ViewportBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export function isInBounds(
  x: number,
  y: number,
  margin: number,
  bounds: ViewportBounds,
): boolean {
  return (
    x >= bounds.minX - margin &&
    x <= bounds.maxX + margin &&
    y >= bounds.minY - margin &&
    y <= bounds.maxY + margin
  );
}

export function computeCircularOrbitState(
  centerX: number,
  centerY: number,
  centerVx: number,
  centerVy: number,
  orbitRadius: number,
  angle: number,
  speed: number,
  spin: number,
): { x: number; y: number; vx: number; vy: number } {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return {
    x: centerX + cos * orbitRadius,
    y: centerY + sin * orbitRadius,
    vx: centerVx - sin * speed * spin,
    vy: centerVy + cos * speed * spin,
  };
}
