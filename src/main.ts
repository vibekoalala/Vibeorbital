import './style.css';
import { Application } from 'pixi.js';
import { SoundEngine } from './audio/soundEngine';
import { WEAPON_ORDER } from './game/catalog';
import {
  abandonActiveContract,
  acceptContract,
  buyCommodity,
  executeHyperdriveJump,
  sellCommodity,
} from './game/economy';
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
import { loadRecords, pushAlert, saveRecords, type PersistentRecords } from './game/progression';
import { tryTriggerEmpNova, tryTriggerWarpDash } from './game/ship';
import type {
  CommodityId,
  Contract,
  GameState,
  PlayerControlsState,
  Station,
  UpgradeId,
  WeaponId,
} from './game/types';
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
import { GameOverModalController } from './ui/gameOverModal';
import { HudController } from './ui/hud';
import { MinimapController } from './ui/minimap';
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

  const records: PersistentRecords = loadRecords();
  const sound = new SoundEngine(records.muted);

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
  let isNewRecordThisRun = false;
  let wasGameOver = false;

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
    if (gameState.shopOpen || paused || gameState.player.gameOver) {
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

  function checkAndSaveRecords(): void {
    let dirty = false;
    if (gameState.player.score > records.bestScore) {
      records.bestScore = gameState.player.score;
      isNewRecordThisRun = true;
      dirty = true;
    }
    if (gameState.player.totalKills > records.bestKills) {
      records.bestKills = gameState.player.totalKills;
      dirty = true;
    }
    if (gameState.discoveredSystems.size > records.bestSystems) {
      records.bestSystems = gameState.discoveredSystems.size;
      dirty = true;
    }
    if (dirty) {
      saveRecords(records);
    }
  }

  let hud: HudController;
  let shopModal: ShopModalController;
  let minimap: MinimapController;
  let gameOverModal: GameOverModalController;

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
    if (gameState.player.gameOver) return;
    if (gameState.shopOpen) {
      undockFromStation(gameState);
      shopModal.sync(gameState);
      hud.updateGameHud(gameState, bodies);
      return;
    }

    const fx: ReturnType<typeof stepGameWorld> = [];
    if (dockAtNearestStation(gameState, bodies, fx, sound)) {
      renderer.addEffects(fx);
      clearAllInputs();
      shopModal.sync(gameState);
      hud.updateGameHud(gameState, bodies);
    }
  }

  function handleSelectWeapon(id: WeaponId): void {
    if (gameState.shopOpen) {
      buyOrEquipWeapon(gameState, id, sound);
      shopModal.sync(gameState);
    } else if (gameState.player.ownedWeapons.includes(id)) {
      gameState.player.equippedWeapon = id;
    }
    hud.updateGameHud(gameState, bodies);
  }

  function handleBuyUpgrade(id: UpgradeId): void {
    buyUpgrade(gameState, id, sound);
    shopModal.sync(gameState);
    hud.updateGameHud(gameState, bodies);
  }

  function handleBuyCommodity(id: CommodityId, qty: number): void {
    const st = gameState.player.dockedStationId
      ? gameState.stations.find((s) => s.id === gameState.player.dockedStationId)
      : undefined;
    if (!st) return;
    buyCommodity(gameState, st, id, qty, sound);
    shopModal.sync(gameState);
    hud.updateGameHud(gameState, bodies);
  }

  function handleSellCommodity(id: CommodityId, qty: number): void {
    const st = gameState.player.dockedStationId
      ? gameState.stations.find((s) => s.id === gameState.player.dockedStationId)
      : undefined;
    if (!st) return;
    sellCommodity(gameState, st, id, qty, sound);
    shopModal.sync(gameState);
    hud.updateGameHud(gameState, bodies);
  }

  function handleAcceptContract(contract: Contract): void {
    acceptContract(gameState, contract, bodies, physicsConfig, sound);
    shopModal.sync(gameState);
    hud.updateGameHud(gameState, bodies);
  }

  function handleAbandonContract(): void {
    abandonActiveContract(gameState);
    shopModal.sync(gameState);
    hud.updateGameHud(gameState, bodies);
  }

  function handleHyperdriveJump(targetStation: Station): void {
    const fx: ReturnType<typeof stepGameWorld> = [];
    if (executeHyperdriveJump(gameState, targetStation, fx, sound)) {
      renderer.addEffects(fx);
      camera.snapToShip(gameState.player.position);
      shopModal.sync(gameState);
      hud.updateGameHud(gameState, bodies);
    }
  }

  function handleToggleInvincible(): void {
    const next = !gameState.player.invincible;
    gameState.player.invincible = next;
    records.preferInvincible = next;
    saveRecords(records);
    pushAlert(
      gameState,
      next ? 'Mode Invincible (Bac à sable) activé.' : 'Mode Survie activé — boucliers et coque actifs !',
      next ? 'info' : 'warning',
      3.0,
    );
    hud.updateGameHud(gameState, bodies);
  }

  function handleToggleMute(): boolean {
    const muted = sound.toggleMute();
    records.muted = muted;
    saveRecords(records);
    hud.setMuted(muted);
    return muted;
  }

  function handleWarpDash(): void {
    if (gameState.shopOpen || paused || gameState.player.gameOver) return;
    const aim = camera.getAimWorldPos(app.screen.width, app.screen.height);
    const fx: ReturnType<typeof stepGameWorld> = [];
    if (tryTriggerWarpDash(gameState, aim.x, aim.y, bodies, fx, sound)) {
      renderer.addEffects(fx);
    }
  }

  function handleEmpNova(): void {
    if (gameState.shopOpen || paused || gameState.player.gameOver) return;
    const fx: ReturnType<typeof stepGameWorld> = [];
    if (tryTriggerEmpNova(gameState, fx, sound)) {
      renderer.addEffects(fx);
    }
  }

  function resetSimulation(forceInvincible?: boolean): void {
    clearAllInputs();
    renderer.clearAll();

    const preferInv = typeof forceInvincible === 'boolean' ? forceInvincible : records.preferInvincible;
    if (typeof forceInvincible === 'boolean') {
      records.preferInvincible = forceInvincible;
      saveRecords(records);
    }

    bodies = createGalaxy({
      targetObjectCount,
      physics: physicsConfig,
      blackHoleMassScale,
    });

    for (let i = 0; i < bodies.length; i++) {
      pushTrailPoint(bodies[i].trail, bodies[i].position.x, bodies[i].position.y);
    }

    gameState = createGameState(bodies, physicsConfig, preferInv);

    simTime = 0;
    accumulator = 0;
    stepCounter = 0;
    totalMergers = 0;
    totalSupernovas = 0;
    respawnTimer = 0;
    plannedNextSystemSize = rollNextSystemMargin();
    cachedPrediction = null;
    hudStatsElapsed = 0;
    isNewRecordThisRun = false;
    wasGameOver = false;

    renderer.syncBodies(bodies);
    camera.snapToShip(gameState.player.position, true);
    shopModal.sync(gameState);
    gameOverModal.sync(gameState, records, false);
    hud.updateGameHud(gameState, bodies);
    refreshStats();
  }

  minimap = new MinimapController({
    onSetWaypoint: (wp) => {
      gameState.customWaypoint = wp;
    },
  });

  gameOverModal = new GameOverModalController({
    onRestartSurvival: () => {
      resetSimulation(false);
    },
    onContinueInvincible: () => {
      gameState.player.invincible = true;
      gameState.player.gameOver = false;
      gameState.player.hull = gameState.player.maxHull;
      gameState.player.shield = gameState.player.maxShield;
      gameState.player.energy = gameState.player.maxEnergy;
      wasGameOver = false;
      records.preferInvincible = true;
      saveRecords(records);
      pushAlert(gameState, 'Reprise en mode Invincible — bon vol !', 'info', 3.4);
      gameOverModal.sync(gameState, records, isNewRecordThisRun);
      hud.updateGameHud(gameState, bodies);
    },
  });

  shopModal = new ShopModalController({
    onSelectWeapon: handleSelectWeapon,
    onBuyUpgrade: handleBuyUpgrade,
    onBuyCommodity: handleBuyCommodity,
    onSellCommodity: handleSellCommodity,
    onAcceptContract: handleAcceptContract,
    onAbandonContract: handleAbandonContract,
    onHyperdriveJump: handleHyperdriveJump,
    onUndock: () => {
      undockFromStation(gameState);
      shopModal.sync(gameState);
      hud.updateGameHud(gameState, bodies);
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
      muted: sound.isMuted(),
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
      onToggleInvincible: handleToggleInvincible,
      onToggleMute: handleToggleMute,
      onTriggerWarp: handleWarpDash,
      onTriggerEmp: handleEmpNova,
      onAbandonContract: handleAbandonContract,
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

  // Unlock Web Audio on first user interaction
  window.addEventListener('pointerdown', () => sound.unlock(), { passive: true });

  // Keyboard flight & action controls (physical e.code supports both AZERTY ZQSD and QWERTY WASD).
  window.addEventListener('keydown', (e) => {
    sound.unlock();

    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
      return;
    }

    if (
      e.code === 'Space' ||
      e.code === 'ArrowUp' ||
      e.code === 'ArrowDown' ||
      e.code === 'ArrowLeft' ||
      e.code === 'ArrowRight' ||
      e.code === 'Tab'
    ) {
      e.preventDefault();
    }

    if (e.repeat) return;

    if (e.code === 'Tab') {
      minimap.toggleMode();
      return;
    }

    if (e.key.toLowerCase() === 'm') {
      handleToggleMute();
      return;
    }

    if (e.code === 'KeyI') {
      handleToggleInvincible();
      return;
    }

    if (e.code === 'KeyX') {
      handleWarpDash();
      return;
    }

    if (e.code === 'KeyC') {
      handleEmpNova();
      return;
    }

    if (e.code === 'KeyE') {
      tryDockOrUndock();
      return;
    }

    if (e.code === 'Escape' && gameState.shopOpen) {
      undockFromStation(gameState);
      shopModal.sync(gameState);
      hud.updateGameHud(gameState, bodies);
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
          hud.updateGameHud(gameState, bodies);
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

        if (colResult.supernovasCount > 0) {
          for (let i = 0; i < colResult.effects.length; i++) {
            const ev = colResult.effects[i];
            if (ev.kind === 'supernova') {
              const dist = Math.hypot(ev.x - camera.x, ev.y - camera.y);
              sound.playSupernova(dist);
              if (dist < 2_500) {
                camera.addShake(Math.max(4, 16 * (1 - dist / 2_500)));
              }
            }
          }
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
          sound,
        );
        if (gameFx.length > 0) {
          renderer.addEffects(gameFx);
        }

        if (gameState.pendingShake > 0) {
          camera.addShake(gameState.pendingShake);
          gameState.pendingShake = 0;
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
            onNewStarSystemSpawned(gameState, spawned.spawnedBodies, bodies, physicsConfig);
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
          if (!gameState.player.gameOver) {
            pushTrailPoint(
              gameState.player.trail,
              gameState.player.position.x,
              gameState.player.position.y,
            );
          }
        }
      }

      if (substeps >= MAX_SUBSTEPS_PER_FRAME && accumulator > FIXED_DT * 4) {
        accumulator = FIXED_DT;
      }
    }

    if (gameState.player.gameOver && !wasGameOver) {
      wasGameOver = true;
      checkAndSaveRecords();
      gameOverModal.sync(gameState, records, isNewRecordThisRun);
    }

    camera.update(realDt, gameState.player.position);

    // Always compute forward trajectory prediction for the player ship.
    if (!gameState.player.dockedStationId && !gameState.player.gameOver) {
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
    minimap.render(bodies, gameState);
    hud.updateGameHud(gameState, bodies);

    hudStatsElapsed += realDt;
    if (hudStatsElapsed >= HUD_STATS_INTERVAL_SEC) {
      hudStatsElapsed = 0;
      checkAndSaveRecords();
      refreshStats();
    }
  });
}

void main();
