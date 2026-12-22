import './style.css';
import { Application } from 'pixi.js';
import {
  findBoundParent,
  findBoundSun,
  pushTrailPoint,
  type CelestialBody,
} from './simulation/body';
import { resolveCollisionsAndEscapes } from './simulation/collisions';
import {
  BASE_BLACK_HOLE_MASS,
  BASE_BLACK_HOLE_RADIUS,
  createGalaxy,
  DEFAULT_PHYSICS_CONFIG,
  DEFAULT_TARGET_OBJECT_COUNT,
  spawnNewStarSystem,
} from './simulation/initialState';
import { computeAccelerations, stepVelocityVerlet, type PhysicsConfig } from './simulation/physics';
import { predictTrajectory, type TrajectoryPrediction } from './simulation/prediction';
import { CameraController } from './render/camera';
import { SceneRenderer } from './render/sceneRenderer';
import { HudController } from './ui/hud';

const FIXED_DT = 1 / 120;
const MAX_SUBSTEPS_PER_FRAME = 32;
const TRAIL_SAMPLE_INTERVAL = 3;
const RESPAWN_DELAY_SECONDS = 4.0;
const HUD_STATS_INTERVAL_SEC = 0.25;

function rollNextSystemMargin(): number {
  return 8 + Math.floor(Math.random() * 4); // 8..11 objects
}

async function main(): Promise<void> {
  const container = document.getElementById('app');
  if (!container) return;

  const app = new Application();
  await app.init({
    background: '#04060d',
    resizeTo: window,
    antialias: true,
    resolution: Math.min(window.devicePixelRatio || 1, 2),
    autoDensity: true,
  });
  container.appendChild(app.canvas);

  const renderer = new SceneRenderer(app);

  // Mutable live simulation parameters
  const physicsConfig: PhysicsConfig = {
    G: DEFAULT_PHYSICS_CONFIG.G,
    softening: DEFAULT_PHYSICS_CONFIG.softening,
  };
  let timeScale = 1.0;
  let targetObjectCount = DEFAULT_TARGET_OBJECT_COUNT;
  let blackHoleMassScale = 1.0;
  let predictionDuration = 5.0;
  let trailOpacity = 0.75;
  let paused = false;

  // Simulation state
  let bodies: CelestialBody[] = [];
  let simTime = 0;
  let accumulator = 0;
  let stepCounter = 0;
  let totalMergers = 0;
  let totalSupernovas = 0;
  let respawnTimer = 0;
  let plannedNextSystemSize = rollNextSystemMargin();
  let hudStatsElapsed = 0;
  let lastOrphanCount = 0;
  let cachedPrediction: TrajectoryPrediction | null = null;
  let lastPredFrame = 0;

  let hud: HudController;

  const camera = new CameraController(app.canvas, {
    getBodies: () => bodies,
    getScreenSize: () => ({ width: app.screen.width, height: app.screen.height }),
    onTogglePause: () => {
      paused = !paused;
      hud.setPaused(paused);
    },
    onSelectionChange: () => {
      lastPredFrame = 0;
      refreshInspector();
    },
  });

  function countOrphanPlanets(): number {
    const blackHole = bodies.find((b) => b.type === 'black_hole');
    const suns = bodies.filter((b) => b.type === 'sun');
    let orphans = 0;
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      if (b.type === 'planet' && !findBoundSun(b, suns, blackHole, physicsConfig.G, physicsConfig.softening)) {
        orphans++;
      }
    }
    return orphans;
  }

  function getRespawnStatus(): string {
    const deficit = targetObjectCount - bodies.length;
    if (deficit <= 0) return 'Stable';
    if (deficit < plannedNextSystemSize) {
      return `Marge ${deficit}/${plannedNextSystemSize}`;
    }
    const remaining = Math.max(0, RESPAWN_DELAY_SECONDS - respawnTimer);
    return `Création ${remaining.toFixed(1)} s`;
  }

  function refreshStats(): void {
    let suns = 0;
    let planets = 0;
    let moons = 0;
    for (let i = 0; i < bodies.length; i++) {
      const t = bodies[i].type;
      if (t === 'sun') suns++;
      else if (t === 'planet') planets++;
      else if (t === 'moon') moons++;
    }
    lastOrphanCount = countOrphanPlanets();

    hud.updateStats({
      simTime,
      bodyCount: bodies.length,
      targetCount: targetObjectCount,
      suns,
      planets,
      orphanPlanets: lastOrphanCount,
      moons,
      mergers: totalMergers,
      supernovas: totalSupernovas,
      respawnStatus: getRespawnStatus(),
    });
  }

  function refreshInspector(): void {
    const selectedId = camera.selectedBodyId;
    if (!selectedId) {
      hud.updateInspector(null);
      return;
    }

    const body = bodies.find((b) => b.id === selectedId);
    if (!body) {
      hud.updateInspector(null);
      return;
    }

    const blackHole = bodies.find((b) => b.type === 'black_hole');
    const bhX = blackHole ? blackHole.position.x : 0;
    const bhY = blackHole ? blackHole.position.y : 0;

    const parent = findBoundParent(body, bodies, physicsConfig.G, physicsConfig.softening);
    const isOrphan = body.type === 'planet' && parent === null;
    const distanceFromCenter = Math.hypot(body.position.x - bhX, body.position.y - bhY);
    const speed = Math.hypot(body.velocity.x, body.velocity.y);

    hud.updateInspector({
      body,
      isOrphan,
      parentName: parent ? parent.name : null,
      distanceFromCenter,
      speed,
      isFollowing: camera.isFollowing,
      collision: cachedPrediction ? cachedPrediction.collision : null,
    });
  }

  function resetSimulation(): void {
    renderer.clearAll();
    camera.clearSelection();

    bodies = createGalaxy({
      targetObjectCount,
      physics: physicsConfig,
      blackHoleMassScale,
    });

    for (let i = 0; i < bodies.length; i++) {
      pushTrailPoint(bodies[i].trail, bodies[i].position.x, bodies[i].position.y);
    }

    simTime = 0;
    accumulator = 0;
    stepCounter = 0;
    totalMergers = 0;
    totalSupernovas = 0;
    respawnTimer = 0;
    plannedNextSystemSize = rollNextSystemMargin();
    cachedPrediction = null;
    lastPredFrame = 0;
    hudStatsElapsed = 0;

    renderer.syncBodies(bodies);
    camera.frameGalaxy(app.screen.width, app.screen.height);
    refreshStats();
    refreshInspector();
  }

  hud = new HudController(
    {
      speed: timeScale,
      targetCount: targetObjectCount,
      G: physicsConfig.G,
      blackHoleMassScale,
      predictionDuration,
      trailOpacity,
    },
    {
      onTogglePause: () => {
        paused = !paused;
        return paused;
      },
      onFrameGalaxy: () => {
        camera.frameGalaxy(app.screen.width, app.screen.height);
      },
      onReset: () => {
        resetSimulation();
      },
      onSpeedChange: (speed) => {
        timeScale = speed;
      },
      onTargetCountChange: (count) => {
        targetObjectCount = count;
        refreshStats();
      },
      onGravityChange: (G) => {
        physicsConfig.G = G;
        computeAccelerations(bodies, physicsConfig);
        lastPredFrame = 0;
      },
      onBlackHoleMassScaleChange: (scale) => {
        blackHoleMassScale = scale;
        const bh = bodies.find((b) => b.type === 'black_hole');
        if (bh) {
          bh.mass = BASE_BLACK_HOLE_MASS * scale;
          bh.radius = Math.min(115, BASE_BLACK_HOLE_RADIUS * Math.cbrt(scale));
          const changed = new Set<string>([bh.id]);
          computeAccelerations(bodies, physicsConfig);
          renderer.syncBodies(bodies, undefined, changed);
          lastPredFrame = 0;
        }
      },
      onPredictionDurationChange: (seconds) => {
        predictionDuration = seconds;
        lastPredFrame = 0;
      },
      onTrailOpacityChange: (opacity) => {
        trailOpacity = opacity;
        renderer.setTrailOpacity(opacity);
      },
      onFollowSelected: () => {
        camera.followSelectedOrCenter();
      },
      onDeselect: () => {
        camera.clearSelection();
      },
    },
  );

  resetSimulation();

  window.addEventListener('resize', () => {
    // Keep camera centered cleanly; no forced re-framing on minor resizes.
    renderer.render(0, bodies, camera, cachedPrediction);
  });

  app.ticker.add((ticker) => {
    const realDt = Math.min(ticker.deltaMS / 1000, 0.05);

    if (!paused) {
      accumulator += realDt * timeScale;
      let substeps = 0;

      while (accumulator >= FIXED_DT && substeps < MAX_SUBSTEPS_PER_FRAME) {
        stepVelocityVerlet(bodies, FIXED_DT, physicsConfig);

        const colResult = resolveCollisionsAndEscapes(
          bodies,
          physicsConfig,
          camera.selectedBodyId,
        );

        if (colResult.mergersCount > 0 || colResult.supernovasCount > 0) {
          totalMergers += colResult.mergersCount;
          totalSupernovas += colResult.supernovasCount;
        }

        if (colResult.effects.length > 0) {
          renderer.addEffects(colResult.effects);
        }

        if (colResult.idRemap.size > 0 || colResult.destroyedIds.size > 0) {
          camera.handleSelectionRemap(colResult.idRemap, colResult.destroyedIds);
          lastPredFrame = 0;
        }

        if (colResult.destroyedIds.size > 0 || colResult.radiusChangedIds.size > 0) {
          renderer.syncBodies(bodies, colResult.destroyedIds, colResult.radiusChangedIds);
        }

        // Emergent auto-respawn when body deficit provides enough margin for a full star system.
        const deficit = targetObjectCount - bodies.length;
        if (deficit >= plannedNextSystemSize) {
          respawnTimer += FIXED_DT;
          if (respawnTimer >= RESPAWN_DELAY_SECONDS) {
            const spawned = spawnNewStarSystem(bodies, physicsConfig, simTime);
            for (let i = 0; i < spawned.spawnedBodies.length; i++) {
              const sb = spawned.spawnedBodies[i];
              pushTrailPoint(sb.trail, sb.position.x, sb.position.y);
            }
            renderer.syncBodies(bodies);
            renderer.addEffects([spawned.event]);
            respawnTimer = 0;
            plannedNextSystemSize = rollNextSystemMargin();
          }
        } else {
          respawnTimer = 0;
        }

        accumulator -= FIXED_DT;
        simTime += FIXED_DT;
        stepCounter++;
        substeps++;

        if (stepCounter % TRAIL_SAMPLE_INTERVAL === 0) {
          for (let i = 0; i < bodies.length; i++) {
            const b = bodies[i];
            pushTrailPoint(b.trail, b.position.x, b.position.y);
          }
        }
      }

      // Drop excess backlog if clamped so UI stays responsive at high time scales.
      if (substeps >= MAX_SUBSTEPS_PER_FRAME && accumulator > FIXED_DT * 4) {
        accumulator = FIXED_DT;
      }
    }

    camera.update(realDt, bodies);

    // Recompute predicted trajectory for selected body (~every 2 frames or immediately after changes).
    if (camera.selectedBodyId) {
      if (lastPredFrame === 0 || !paused) {
        cachedPrediction = predictTrajectory(
          bodies,
          camera.selectedBodyId,
          predictionDuration,
          physicsConfig,
        );
        lastPredFrame = 1;
      }
    } else {
      cachedPrediction = null;
      lastPredFrame = 0;
    }

    renderer.render(realDt, bodies, camera, cachedPrediction);

    hudStatsElapsed += realDt;
    if (hudStatsElapsed >= HUD_STATS_INTERVAL_SEC) {
      hudStatsElapsed = 0;
      refreshStats();
      if (camera.selectedBodyId) {
        refreshInspector();
      }
    }
  });
}

void main();
