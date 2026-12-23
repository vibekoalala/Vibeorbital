export type BodyType = 'black_hole' | 'sun' | 'planet' | 'moon';

export interface Vec2 {
  x: number;
  y: number;
}

export interface TrailBuffer {
  xs: Float64Array;
  ys: Float64Array;
  head: number;
  count: number;
  capacity: number;
}

export interface CelestialBody {
  id: string;
  name: string;
  type: BodyType;
  mass: number;
  radius: number;
  color: number;
  glowColor?: number;
  hasRing?: boolean;
  position: Vec2;
  prevPosition: Vec2;
  velocity: Vec2;
  acceleration: Vec2;
  trail: TrailBuffer;
  systemName?: string;
  mergeCount: number;
  createdAt: number;
}

export function createTrailBuffer(capacity: number): TrailBuffer {
  const safeCapacity = Math.max(2, Math.floor(capacity));
  return {
    xs: new Float64Array(safeCapacity),
    ys: new Float64Array(safeCapacity),
    head: 0,
    count: 0,
    capacity: safeCapacity,
  };
}

export function pushTrailPoint(trail: TrailBuffer, x: number, y: number): void {
  trail.xs[trail.head] = x;
  trail.ys[trail.head] = y;
  trail.head = (trail.head + 1) % trail.capacity;
  if (trail.count < trail.capacity) {
    trail.count++;
  }
}

export function clearTrail(trail: TrailBuffer): void {
  trail.head = 0;
  trail.count = 0;
}

export function forEachTrailPoint(
  trail: TrailBuffer,
  fn: (x: number, y: number, index: number, count: number) => void,
): void {
  const count = trail.count;
  if (count === 0) return;
  const startIdx = (trail.head - count + trail.capacity) % trail.capacity;
  for (let i = 0; i < count; i++) {
    const idx = (startIdx + i) % trail.capacity;
    fn(trail.xs[idx], trail.ys[idx], i, count);
  }
}
