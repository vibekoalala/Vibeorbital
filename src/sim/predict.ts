import { checkBodyCollision, computeGravityAt } from './gravity';
import { evaluateBodiesAt, evaluateStationsAt } from './rails';
import type {
  BodyState,
  CelestialBodyDef,
  PredictionResult,
  SimConfig,
  StationDef,
  StationState,
  Vec2,
} from './types';

/**
 * Compute deterministic unpowered trajectory prediction using the exact same
 * 1/r^2 gravity model and moving rails as the live simulation.
 * Uses Velocity Verlet integration for clean orbital energy stability.
 */
export function computePrediction(
  shipX: number,
  shipY: number,
  shipVx: number,
  shipVy: number,
  startTime: number,
  bodyDefs: CelestialBodyDef[],
  stationDefs: StationDef[],
  bodyPhases: Record<string, number>,
  stationPhases: Record<string, number>,
  config: SimConfig,
  selectedTargetId: string | null
): PredictionResult {
  const dt = config.predictDt;
  const steps = Math.max(20, Math.ceil(config.predictHorizon / dt));
  const points: Vec2[] = [{ x: shipX, y: shipY }];

  // Reusable buffers to avoid GC pressure per frame
  const scratchBodies: BodyState[] = bodyDefs.map((def) => ({
    def,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    angle: 0,
  }));
  const scratchStations: StationState[] = stationDefs.map((def) => ({
    def,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    angle: 0,
  }));
  const acc: Vec2 = { x: 0, y: 0 };

  let x = shipX;
  let y = shipY;
  let vx = shipVx;
  let vy = shipVy;
  let t = startTime;

  let hitBodyId: string | null = null;
  let hitTime: number | null = null;
  let closestApproach: PredictionResult['closestApproach'] = null;

  evaluateBodiesAt(bodyDefs, bodyPhases, t, config.railSpeedScale, scratchBodies);
  computeGravityAt(x, y, scratchBodies, config.gravityG, acc);

  for (let i = 1; i <= steps; i++) {
    // Drift (half-kick + position update)
    const vxHalf = vx + acc.x * (dt * 0.5);
    const vyHalf = vy + acc.y * (dt * 0.5);
    x += vxHalf * dt;
    y += vyHalf * dt;
    t += dt;

    evaluateBodiesAt(bodyDefs, bodyPhases, t, config.railSpeedScale, scratchBodies);
    computeGravityAt(x, y, scratchBodies, config.gravityG, acc);

    // Complete kick
    vx = vxHalf + acc.x * (dt * 0.5);
    vy = vyHalf + acc.y * (dt * 0.5);

    points.push({ x, y });

    if (selectedTargetId) {
      evaluateStationsAt(stationDefs, stationPhases, scratchBodies, t, config.railSpeedScale, scratchStations);
      const target = scratchStations.find((s) => s.def.id === selectedTargetId);
      if (target) {
        const dx = x - target.x;
        const dy = y - target.y;
        const d = Math.hypot(dx, dy);
        if (!closestApproach || d < closestApproach.distance) {
          closestApproach = {
            time: t - startTime,
            distance: d,
            shipX: x,
            shipY: y,
            targetX: target.x,
            targetY: target.y,
            relSpeed: Math.hypot(vx - target.vx, vy - target.vy),
          };
        }
      }
    }

    const hit = checkBodyCollision(x, y, scratchBodies, 6);
    if (hit) {
      hitBodyId = hit;
      hitTime = t - startTime;
      break;
    }
  }

  return { points, hitBodyId, hitTime, closestApproach };
}
