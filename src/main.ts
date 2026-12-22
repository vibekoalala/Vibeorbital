import './style.css';
import { Application } from 'pixi.js';
import { WEAPON_ORDER } from './game/catalog';
import {
  buyOrEquipWeapon,
  buyUpgrade,
  createGameState,
  dockAtNearestStation,
  onNewStarSystemSpawned,
  stepGameWorld,
  tickAlerts,
  undockFromStation,
} from './game/gameWorld';
import type { GameState, PlayerControlsState, UpgradeId, WeaponId } from './game/types';
import { pushTrailPoint, type CelestialBody } from './simulation/body';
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
import { predictShipTrajectory, type TrajectoryPrediction } from './simulation/prediction';
import { CameraController } from './render/camera';
import { SceneRenderer } from './render/sceneRenderer';
import { HudController } from './ui/hud';
import { ShopModalController } from './ui/shopModal';

const FIXED_DT = 1 / 120;
const MAX_SUBSTEPS_PER_FRAME = 32;
const TRAIL_SAMPLE_INTERVAL = 3;
const RESPAWN_DELAY_SECONDS = 4.0;
const HUD_STATS_INTERVAL_SEC = 0.2;

function rollNextSystemMargin(): number {
  return 8 + Math.floor(Math.random() * 4);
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
  const camera = new CameraController(app.canvas, {
    getScreenSize: () => ({ width: app.screen.width, height: app.screen.height }),
  });

  // Live mutable simulation parameters
  const physicsConfig: PhysicsConfig = {
    G: DEFAULT_PHYSICS_CONFIG.G,
    softening: DEFAULT_PHYSICS_CONFIG.softening,
  };
  let timeScale = 0.35;
  let targetObjectCount = DEFAULT_TARGET_OBJECT_COUNT;
  let blackHoleMassScale = 1.0;
  let predictionDuration = 5.0;
  let trailOpacity = 0.75;
  let paused = false;

  // Simulation & Game state
  let bodies: CelestialBody[] = [];
  let gameState: GameState;
  let simTime = 0;
  let accumulator = 0;
  let stepCounter = 0;
  let totalMergers = 0;
  let totalSupernovas = 0;
  let respawnTimer = 0;
  let plannedNextSystemSize = rollNextSystemMargin();
  let hudStatsElapsed = 0;
  let cachedPrediction: TrajectoryPrediction | null = null;

  const pressedKeys = new Set<string>();
  const controls: PlayerControlsState = {
    up: false,
    down: false,
    left: false,
    right: false,
    boost: false,
    brake: false,
    firing: false,
    aimWorldX: 0,
    aimWorldY: 0,
  };

  function clearAllInputs(): void {
    pressedKeys.clear();
    camera.clearInputs();
    controls.up = false;
    controls.down = false;
    controls.left = false;
    controls.right = false;
    controls.boost = false;
    controls.brake = false;
    controls.firing = false;
  }

  function syncControls(): void {
    if (gameState.shopOpen || paused) {
      controls.up = false;
      controls.down = false;
      controls.left = false;
      controls.right = false;
      controls.boost = false;
      controls.brake = false;
      controls.firing = false;
      return;
    }

    controls.up = pressedKeys.has('KeyW') || pressedKeys.has('ArrowUp');
    controls.down = pressedKeys.has('KeyS') || pressedKeys.has('ArrowDown');
    controls.left = pressedKeys.has('KeyA') || pressedKeys.has('ArrowLeft');
    controls.right = pressedKeys.has('KeyD') || pressedKeys.has('ArrowRight');
    controls.boost = pressedKeys.has('Space');
    controls.brake = pressedKeys.has('ShiftLeft') || pressedKeys.has('ShiftRight');
    controls.firing = camera.isFiring;

    const aim = camera.getAimWorldPos(app.screen.width, app.screen.height);
    controls.aimWorldX = aim.x;
    controls.aimWorldY = aim.y;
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

  let hud: HudController;
  let shopModal: ShopModalController;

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

    const shipSpeed = Math.hypot(gameState.player.velocity.x, gameState.player.velocity.y);
    hud.updateStats(
      {
        simTime,
        bodyCount: bodies.length,
        targetCount: targetObjectCount,
        suns,
        planets,
        moons,
        mergers: totalMergers,
        supernovas: totalSupernovas,
        respawnStatus: getRespawnStatus(),
        shipSpeed,
        collision: cachedPrediction ? cachedPrediction.collision : null,
      },
      gameState,
    );
  }

  function tryDockOrUndock(): void {
    if (gameState.shopOpen) {
      undockFromStation(gameState);
      shopModal.sync(gameState);
      hud.updateGameHud(gameState);
      return;
    }

    const fx: ReturnType<typeof stepGameWorld> = [];
    if (dockAtNearestStation(gameState, fx)) {
      renderer.addEffects(fx);
      clearAllInputs();
      shopModal.sync(gameState);
      hud.updateGameHud(gameState);
    }
  }

  function handleSelectWeapon(id: WeaponId): void {
    if (gameState.shopOpen) {
      buyOrEquipWeapon(gameState, id);
      shopModal.sync(gameState);
    } else if (gameState.player.ownedWeapons.includes(id)) {
      gameState.player.equippedWeapon = id;
    }
    hud.updateGameHud(gameState);
  }

  function handleBuyUpgrade(id: UpgradeId): void {
    buyUpgrade(gameState, id);
    shopModal.sync(gameState);
    hud.updateGameHud(gameState);
  }

  function resetSimulation(): void {
    clearAllInputs();
    renderer.clearAll();

    bodies = createGalaxy({
      targetObjectCount,
      physics: physicsConfig,
      blackHoleMassScale,
    });

    for (let i = 0; i < bodies.length; i++) {
      pushTrailPoint(bodies[i].trail, bodies[i].position.x, bodies[i].position.y);
    }

    gameState = createGameState(bodies, physicsConfig);

    simTime = 0;
    accumulator = 0;
    stepCounter = 0;
    totalMergers = 0;
    totalSupernovas = 0;
    respawnTimer = 0;
    plannedNextSystemSize = rollNextSystemMargin();
    cachedPrediction = null;
    hudStatsElapsed = 0;

    renderer.syncBodies(bodies);
    camera.snapToShip(gameState.player.position, true);
    shopModal.sync(gameState);
    hud.updateGameHud(gameState);
    refreshStats();
  }

  shopModal = new ShopModalController({
    onSelectWeapon: handleSelectWeapon,
    onBuyUpgrade: handleBuyUpgrade,
    onUndock: () => {
      undockFromStation(gameState);
      shopModal.sync(gameState);
      hud.updateGameHud(gameState);
    },
  });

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
        camera.toggleGalaxyView(app.screen.width, app.screen.height, gameState.player.position);
      },
      onRecenterShip: () => {
        camera.recenterOnShip(gameState.player.position);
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
        }
      },
      onPredictionDurationChange: (seconds) => {
        predictionDuration = seconds;
      },
      onTrailOpacityChange: (opacity) => {
        trailOpacity = opacity;
        renderer.setTrailOpacity(opacity);
      },
      onSelectWeapon: handleSelectWeapon,
      onDockClick: tryDockOrUndock,
    },
  );

  // Keyboard flight & action controls (physical e.code supports both AZERTY ZQSD and QWERTY WASD).
  window.addEventListener('keydown', (e) => {
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
      return;
    }

    if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'ArrowDown' || e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
      e.preventDefault();
    }

    if (e.repeat) return;

    if (e.code === 'KeyE') {
      tryDockOrUndock();
      return;
    }

    if (e.code === 'Escape' && gameState.shopOpen) {
      undockFromStation(gameState);
      shopModal.sync(gameState);
      hud.updateGameHud(gameState);
      return;
    }

    if (e.code === 'KeyP') {
      paused = !paused;
      hud.setPaused(paused);
      return;
    }

    if (e.code === 'KeyF') {
      camera.recenterOnShip(gameState.player.position);
      return;
    }

    if (e.code === 'KeyG') {
      camera.toggleGalaxyView(app.screen.width, app.screen.height, gameState.player.position);
      return;
    }

    if (e.code.startsWith('Digit')) {
      const idx = Number.parseInt(e.code.slice(5), 10) - 1;
      if (idx >= 0 && idx < WEAPON_ORDER.length) {
        const wId = WEAPON_ORDER[idx];
        if (gameState.player.ownedWeapons.includes(wId)) {
          gameState.player.equippedWeapon = wId;
          hud.updateGameHud(gameState);
        }
      }
      return;
    }

    pressedKeys.add(e.code);
  });

  window.addEventListener('keyup', (e) => {
    pressedKeys.delete(e.code);
  });

  window.addEventListener('blur', () => {
    clearAllInputs();
  });

  resetSimulation();

  window.addEventListener('resize', () => {
    renderer.render(0, bodies, gameState, camera, cachedPrediction);
  });

  app.ticker.add((ticker) => {
    const realDt = Math.min(ticker.deltaMS / 1000, 0.05);

    syncControls();
    tickAlerts(gameState, realDt);

    if (!paused && !gameState.shopOpen) {
      accumulator += realDt * timeScale;
      let substeps = 0;

      while (accumulator >= FIXED_DT && substeps < MAX_SUBSTEPS_PER_FRAME) {
        stepVelocityVerlet(bodies, FIXED_DT, physicsConfig);

        const colResult = resolveCollisionsAndEscapes(bodies, physicsConfig, null);

        if (colResult.mergersCount > 0 || colResult.supernovasCount > 0) {
          totalMergers += colResult.mergersCount;
          totalSupernovas += colResult.supernovasCount;
        }

        if (colResult.effects.length > 0) {
          renderer.addEffects(colResult.effects);
        }

        if (colResult.destroyedIds.size > 0 || colResult.radiusChangedIds.size > 0) {
          renderer.syncBodies(bodies, colResult.destroyedIds, colResult.radiusChangedIds);
        }

        const gameFx = stepGameWorld(
          gameState,
          controls,
          bodies,
          colResult.destroyedIds,
          FIXED_DT,
          physicsConfig,
        );
        if (gameFx.length > 0) {
          renderer.addEffects(gameFx);
        }

        // Emergent auto-respawn when body deficit allows a new star system.
        const deficit = targetObjectCount - bodies.length;
        if (deficit >= plannedNextSystemSize) {
          respawnTimer += FIXED_DT;
          if (respawnTimer >= RESPAWN_DELAY_SECONDS) {
            const spawned = spawnNewStarSystem(bodies, physicsConfig, simTime);
            for (let i = 0; i < spawned.spawnedBodies.length; i++) {
              const sb = spawned.spawnedBodies[i];
              pushTrailPoint(sb.trail, sb.position.x, sb.position.y);
            }
            onNewStarSystemSpawned(gameState, spawned.spawnedBodies, physicsConfig);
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
          pushTrailPoint(
            gameState.player.trail,
            gameState.player.position.x,
            gameState.player.position.y,
          );
        }
      }

      if (substeps >= MAX_SUBSTEPS_PER_FRAME && accumulator > FIXED_DT * 4) {
        accumulator = FIXED_DT;
      }
    }

    camera.update(realDt, gameState.player.position);

    // Always compute forward trajectory prediction for the player ship.
    if (!gameState.player.dockedStationId) {
      cachedPrediction = predictShipTrajectory(
        gameState.player,
        bodies,
        predictionDuration,
        physicsConfig,
      );
    } else {
      cachedPrediction = null;
    }

    renderer.render(realDt, bodies, gameState, camera, cachedPrediction);
    hud.updateGameHud(gameState);

    hudStatsElapsed += realDt;
    if (hudStatsElapsed >= HUD_STATS_INTERVAL_SEC) {
      hudStatsElapsed = 0;
      refreshStats();
    }
  });
}

void main();
