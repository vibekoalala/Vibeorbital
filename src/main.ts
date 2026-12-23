import './style.css';
import { Application } from 'pixi.js';
import { SoundEngine } from './audio/soundEngine';
import type { VisualEffectEvent } from './core/effects';
import { tryTriggerEmpNova, tryTriggerWarpDash } from './game/abilities';
import {
  getTrajectoryPredictionDuration,
  hasSolarTrajectoryPrediction,
  WEAPON_ORDER,
} from './game/catalog';
import { abandonActiveContract, acceptContract } from './game/contracts';
import {
  buyOrEquipWeapon,
  buyUpgrade,
  createGameState,
  dockAtNearestStation,
  extractAtDockedStation,
  onNewStarSystemSpawned,
  stepGameWorld,
  tickAlerts,
  undockFromStation,
} from './game/gameWorld';
import { pushAlert } from './game/feedback';
import { executeHyperdriveJump } from './game/hyperdrive';
import {
  buyMetaUpgrade,
  computeRunShardBreakdown,
  computeShipRunBonuses,
  loadMetaProfile,
  refundMetaUpgrades,
  saveMetaProfile,
  unlockOrSelectShip,
  type MetaProfile,
  type ShardRewardBreakdown,
} from './game/metaProfile';
import { selectPerkChoice } from './game/perks';
import { buyCommodity, sellCommodity } from './game/trade';
import type {
  CommodityId,
  Contract,
  DifficultyId,
  GameState,
  MetaUpgradeId,
  PerkId,
  PlayerControlsState,
  ShipClassId,
  Station,
  UpgradeId,
  WeaponId,
} from './game/types';
import { pushTrailPoint, type CelestialBody } from './simulation/body';
import { resolveCollisionsAndEscapes } from './simulation/collisions';
import {
  createGalaxy,
  DEFAULT_PHYSICS_CONFIG,
  DEFAULT_TARGET_OBJECT_COUNT,
  spawnNewStarSystem,
} from './simulation/initialState';
import { stepVelocityVerlet, type PhysicsConfig } from './simulation/physics';
import { predictShipTrajectory, type TrajectoryPrediction } from './simulation/prediction';
import { CameraController } from './render/camera';
import { SceneRenderer } from './render/sceneRenderer';
import { GameOverModalController } from './ui/gameOverModal';
import { HomeModalController } from './ui/homeModal';
import { HudController } from './ui/hud';
import { MinimapController } from './ui/minimap';
import { PerfMonitor } from './perf/perfMonitor';
import { PerfOverlayController } from './ui/perfOverlay';
import { PerkModalController } from './ui/perkModal';
import { ShopModalController } from './ui/shopModal';

const FIXED_DT = 1 / 120;
const PHYSICS_TIME_SCALE = 0.35;
const MAX_SUBSTEPS_PER_FRAME = 32;
const TRAIL_SAMPLE_INTERVAL = 8;
const RESPAWN_DELAY_SECONDS = 4.0;
const HUD_STATS_INTERVAL_SEC = 0.2;
const PERF_OVERLAY_INTERVAL_SEC = 0.2;

function readMemoryUsedMb(): number | null {
  const perfWithMemory = performance as Performance & {
    memory?: { usedJSHeapSize: number };
  };
  const usedBytes = perfWithMemory.memory?.usedJSHeapSize;
  return typeof usedBytes === 'number' && Number.isFinite(usedBytes)
    ? usedBytes / (1024 * 1024)
    : null;
}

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

  const metaProfile: MetaProfile = loadMetaProfile();
  const sound = new SoundEngine(metaProfile.muted);

  const renderer = new SceneRenderer(app);
  const camera = new CameraController(app.canvas, {
    getScreenSize: () => ({ width: app.screen.width, height: app.screen.height }),
  });

  // Simulation parameters
  const physicsConfig: PhysicsConfig = {
    G: DEFAULT_PHYSICS_CONFIG.G,
    softening: DEFAULT_PHYSICS_CONFIG.softening,
  };
  let paused = false;
  let inHomeScreen = true;

  // Simulation & Game state
  let bodies: CelestialBody[] = [];
  let gameState: GameState;
  let simTime = 0;
  let accumulator = 0;
  let stepCounter = 0;
  let respawnTimer = 0;
  let plannedNextSystemSize = rollNextSystemMargin();
  let hudStatsElapsed = 0;
  let perfOverlayElapsed = 0;
  let cachedPrediction: TrajectoryPrediction | null = null;
  let isNewRecordThisRun = false;
  let wasGameOver = false;
  let lastShardBreakdown: ShardRewardBreakdown | null = null;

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
    if (inHomeScreen || gameState.shopOpen || gameState.perkModalOpen || paused || gameState.player.gameOver) {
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

  function finalizeRunRewardsAndRecords(): void {
    const extracted = gameState.player.runEndReason === 'extracted';
    const breakdown = computeRunShardBreakdown(gameState, metaProfile, extracted);
    lastShardBreakdown = breakdown;

    if (breakdown.totalShards > 0) {
      metaProfile.quantumShards += breakdown.totalShards;
      metaProfile.totalShardsEarned += breakdown.totalShards;
    }
    if (!gameState.player.usedInvincible && !gameState.player.invincible) {
      if (extracted) {
        metaProfile.extractionsCount += 1;
      }
      if (gameState.player.score > metaProfile.bestScore) {
        metaProfile.bestScore = gameState.player.score;
        isNewRecordThisRun = true;
      }
      if (gameState.player.totalKills > metaProfile.bestKills) {
        metaProfile.bestKills = gameState.player.totalKills;
      }
      if (gameState.player.survivalTimeSec > metaProfile.bestSurvivalSec) {
        metaProfile.bestSurvivalSec = gameState.player.survivalTimeSec;
      }
      if (gameState.discoveredSystems.size > metaProfile.bestSystems) {
        metaProfile.bestSystems = gameState.discoveredSystems.size;
      }
      metaProfile.totalLifetimeKills += gameState.player.totalKills;
      metaProfile.totalBossKills += gameState.player.bossKills;
    }
    saveMetaProfile(metaProfile);
  }

  function checkMidRunRecords(): void {
    if (gameState.player.usedInvincible || gameState.player.invincible) return;
    let dirty = false;
    if (gameState.player.score > metaProfile.bestScore) {
      metaProfile.bestScore = gameState.player.score;
      isNewRecordThisRun = true;
      dirty = true;
    }
    if (gameState.player.totalKills > metaProfile.bestKills) {
      metaProfile.bestKills = gameState.player.totalKills;
      dirty = true;
    }
    if (gameState.player.survivalTimeSec > metaProfile.bestSurvivalSec) {
      metaProfile.bestSurvivalSec = gameState.player.survivalTimeSec;
      dirty = true;
    }
    if (gameState.discoveredSystems.size > metaProfile.bestSystems) {
      metaProfile.bestSystems = gameState.discoveredSystems.size;
      dirty = true;
    }
    if (dirty) {
      saveMetaProfile(metaProfile);
    }
  }

  let hud: HudController;
  let shopModal: ShopModalController;
  let minimap: MinimapController;
  let gameOverModal: GameOverModalController;
  let homeModal: HomeModalController;
  let perkModal: PerkModalController;
  const perfMonitor = new PerfMonitor();
  const perfOverlay = new PerfOverlayController();

  function setHomeScreenVisible(visible: boolean): void {
    inHomeScreen = visible;
    document.body.classList.toggle('in-home-screen', visible);
    if (visible) {
      clearAllInputs();
      paused = false;
      hud.setPaused(false);
      camera.frameGalaxy(app.screen.width, app.screen.height);
      shopModal.sync({ ...gameState, shopOpen: false }, bodies);
      perkModal.sync({ ...gameState, perkModalOpen: false });
      gameOverModal.sync(
        { ...gameState, player: { ...gameState.player, gameOver: false } },
        metaProfile,
        null,
        false,
      );
      homeModal.show(metaProfile);
    } else {
      homeModal.hide();
    }
  }

  function refreshStats(): void {
    const shipSpeed = Math.hypot(gameState.player.velocity.x, gameState.player.velocity.y);
    hud.updateStats(
      {
        shipSpeed,
        collision: cachedPrediction ? cachedPrediction.collision : null,
      },
      gameState,
    );
  }

  function tryDockOrUndock(): void {
    if (inHomeScreen || gameState.perkModalOpen || gameState.player.gameOver) return;
    if (gameState.shopOpen) {
      undockFromStation(gameState);
      shopModal.sync(gameState, bodies);
      hud.updateGameHud(gameState, bodies);
      return;
    }

    const fx: ReturnType<typeof stepGameWorld> = [];
    if (dockAtNearestStation(gameState, bodies, fx, sound)) {
      renderer.addEffects(fx);
      clearAllInputs();
      shopModal.sync(gameState, bodies);
      hud.updateGameHud(gameState, bodies);
    }
  }

  function handleSelectWeapon(id: WeaponId): void {
    if (inHomeScreen || gameState.perkModalOpen) return;
    if (gameState.shopOpen) {
      buyOrEquipWeapon(gameState, id, sound);
      shopModal.sync(gameState, bodies);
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
      shopModal.sync(gameState, bodies);
      hud.updateGameHud(gameState, bodies);
    }
  }

  function handleExtract(): void {
    if (extractAtDockedStation(gameState, sound)) {
      shopModal.sync(gameState, bodies);
      hud.updateGameHud(gameState, bodies);
    }
  }

  function handlePickPerk(id: PerkId): void {
    if (selectPerkChoice(gameState, id, sound)) {
      perkModal.sync(gameState);
      hud.updateGameHud(gameState, bodies);
    }
  }

  function handleToggleInvincible(): void {
    if (inHomeScreen || gameState.player.gameOver) return;
    const next = !gameState.player.invincible;
    gameState.player.invincible = next;
    if (next) {
      gameState.player.usedInvincible = true;
    }
    pushAlert(
      gameState,
      next
        ? 'Mode Invincible activé — cette expédition ne rapportera pas d’Éclats Quantiques ✦.'
        : 'Mode Survie activé — boucliers et coque actifs !',
      next ? 'warning' : 'info',
      3.8,
    );
    hud.updateGameHud(gameState, bodies);
  }

  function handleToggleMute(): boolean {
    const muted = sound.toggleMute();
    metaProfile.muted = muted;
    saveMetaProfile(metaProfile);
    hud.setMuted(muted);
    homeModal.sync(metaProfile);
    return muted;
  }

  function handleWarpDash(): void {
    if (inHomeScreen || gameState.shopOpen || gameState.perkModalOpen || paused || gameState.player.gameOver) {
      return;
    }
    const aim = camera.getAimWorldPos(app.screen.width, app.screen.height);
    const fx: VisualEffectEvent[] = [];
    if (tryTriggerWarpDash(gameState, aim.x, aim.y, bodies, { effects: fx, audio: sound })) {
      renderer.addEffects(fx);
    }
  }

  function handleEmpNova(): void {
    if (inHomeScreen || gameState.shopOpen || gameState.perkModalOpen || paused || gameState.player.gameOver) {
      return;
    }
    const fx: VisualEffectEvent[] = [];
    if (tryTriggerEmpNova(gameState, { effects: fx, audio: sound })) {
      renderer.addEffects(fx);
    }
  }

  function resetSimulation(sandboxInvincible = false, stayInHome = false): void {
    clearAllInputs();
    renderer.clearAll();
    paused = false;
    hud.setPaused(false);

    bodies = createGalaxy({
      targetObjectCount: DEFAULT_TARGET_OBJECT_COUNT,
      physics: physicsConfig,
    });

    for (let i = 0; i < bodies.length; i++) {
      pushTrailPoint(bodies[i].trail, bodies[i].position.x, bodies[i].position.y);
    }

    const bonuses = computeShipRunBonuses(metaProfile, metaProfile.selectedShip);
    gameState = createGameState(bodies, physicsConfig, {
      preferInvincible: sandboxInvincible,
      shipClass: metaProfile.selectedShip,
      difficulty: metaProfile.selectedDifficulty,
      bonuses,
    });

    simTime = 0;
    accumulator = 0;
    stepCounter = 0;
    respawnTimer = 0;
    plannedNextSystemSize = rollNextSystemMargin();
    cachedPrediction = null;
    hudStatsElapsed = 0;
    isNewRecordThisRun = false;
    wasGameOver = false;
    lastShardBreakdown = null;

    renderer.syncBodies(bodies);
    if (stayInHome) {
      setHomeScreenVisible(true);
    } else {
      setHomeScreenVisible(false);
      if (!sandboxInvincible) {
        metaProfile.runsPlayed += 1;
        saveMetaProfile(metaProfile);
      }
      camera.snapToShip(gameState.player.position, true);
    }
    shopModal.sync(gameState);
    perkModal.sync(gameState);
    gameOverModal.sync(gameState, metaProfile, null, false);
    hud.updateGameHud(gameState, bodies);
    refreshStats();
  }

  homeModal = new HomeModalController({
    onLaunchRun: (sandboxInvincible) => {
      sound.unlock();
      resetSimulation(sandboxInvincible, false);
    },
    onSelectShip: (shipId: ShipClassId) => {
      sound.unlock();
      if (unlockOrSelectShip(metaProfile, shipId)) {
        sound.playBuy();
      }
      homeModal.sync(metaProfile);
    },
    onSelectDifficulty: (diffId: DifficultyId) => {
      sound.unlock();
      metaProfile.selectedDifficulty = diffId;
      saveMetaProfile(metaProfile);
      homeModal.sync(metaProfile);
    },
    onBuyMetaUpgrade: (id: MetaUpgradeId) => {
      sound.unlock();
      if (buyMetaUpgrade(metaProfile, id)) {
        sound.playBuy();
      }
      homeModal.sync(metaProfile);
    },
    onRefundMetaUpgrades: () => {
      sound.unlock();
      const refunded = refundMetaUpgrades(metaProfile);
      if (refunded > 0) {
        sound.playPickup(5);
      }
      homeModal.sync(metaProfile);
    },
    onToggleMute: handleToggleMute,
  });

  perkModal = new PerkModalController({
    onPickPerk: handlePickPerk,
  });

  minimap = new MinimapController({
    onSetWaypoint: (wp) => {
      gameState.customWaypoint = wp;
    },
  });

  gameOverModal = new GameOverModalController({
    onReturnToHangar: () => {
      setHomeScreenVisible(true);
    },
    onRestartSurvival: () => {
      resetSimulation(false, false);
    },
    onContinueInvincible: () => {
      gameState.player.invincible = true;
      gameState.player.usedInvincible = true;
      gameState.player.gameOver = false;
      gameState.player.runEndReason = 'none';
      gameState.player.hull = gameState.player.maxHull;
      gameState.player.shield = gameState.player.maxShield;
      gameState.player.energy = gameState.player.maxEnergy;
      wasGameOver = false;
      pushAlert(gameState, 'Reprise en mode Invincible (0 ✦ supplémentaires) — bon vol !', 'info', 3.6);
      gameOverModal.sync(gameState, metaProfile, null, isNewRecordThisRun);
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
    onExtract: handleExtract,
    onUndock: () => {
      undockFromStation(gameState);
      shopModal.sync(gameState, bodies);
      hud.updateGameHud(gameState, bodies);
    },
  });

  hud = new HudController(
    {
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
        resetSimulation(gameState.player.invincible, false);
      },
      onOpenHome: () => {
        setHomeScreenVisible(true);
      },
      onToggleInvincible: handleToggleInvincible,
      onToggleMute: handleToggleMute,
      onTogglePerf: handleTogglePerf,
      onTriggerWarp: handleWarpDash,
      onTriggerEmp: handleEmpNova,
      onAbandonContract: handleAbandonContract,
      onSelectWeapon: handleSelectWeapon,
      onDockClick: tryDockOrUndock,
    },
  );

  function handleTogglePerf(): boolean {
    const visible = perfOverlay.toggle();
    perfMonitor.reset();
    perfOverlayElapsed = 0;
    hud.setPerfVisible(visible);
    if (visible) {
      perfOverlay.update(perfMonitor.getSnapshot(readMemoryUsedMb()));
    }
    return visible;
  }

  // Unlock Web Audio on first user interaction
  window.addEventListener('pointerdown', () => sound.unlock(), { passive: true });

  // Keyboard flight & action controls (physical e.code supports both AZERTY ZQSD and QWERTY WASD).
  window.addEventListener('keydown', (e) => {
    if (e.code === 'F3') {
      e.preventDefault();
      if (e.repeat) return;
      handleTogglePerf();
      return;
    }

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

    if (e.key.toLowerCase() === 'm') {
      handleToggleMute();
      return;
    }

    if (inHomeScreen) return;

    // Perk draft quick selection via 1 / 2 / 3
    if (gameState.perkModalOpen && gameState.player.pendingPerkChoices.length > 0) {
      if (e.code.startsWith('Digit')) {
        const idx = Number.parseInt(e.code.slice(5), 10) - 1;
        const choice = gameState.player.pendingPerkChoices[idx];
        if (choice) {
          handlePickPerk(choice);
        }
      }
      return;
    }

    if (e.code === 'Tab') {
      minimap.toggleMode();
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
      shopModal.sync(gameState, bodies);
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

  resetSimulation(false, true);

  window.addEventListener('resize', () => {
    if (inHomeScreen) {
      camera.frameGalaxy(app.screen.width, app.screen.height);
    }
    renderer.render(0, bodies, gameState, camera, cachedPrediction);
  });

  app.ticker.add((ticker) => {
    const perfEnabled = perfOverlay.isVisible();
    const frameStartMs = perfEnabled ? performance.now() : 0;
    let simMs = 0;
    let predictionMs = 0;
    let renderMs = 0;
    let hudMs = 0;
    let substeps = 0;
    let substepsClamped = false;

    const realDt = Math.min(ticker.deltaMS / 1000, 0.05);

    syncControls();
    if (!inHomeScreen) {
      tickAlerts(gameState, realDt);
    }

    const activeStepping =
      !paused && !gameState.shopOpen && !gameState.perkModalOpen && !gameState.player.gameOver;
    if (activeStepping) {
      const simStartMs = perfEnabled ? performance.now() : 0;
      accumulator += realDt;

      const physDt = FIXED_DT * PHYSICS_TIME_SCALE;

      while (accumulator >= FIXED_DT && substeps < MAX_SUBSTEPS_PER_FRAME) {
        stepVelocityVerlet(bodies, physDt, physicsConfig);

        const colResult = resolveCollisionsAndEscapes(bodies, physicsConfig, null);

        if (colResult.supernovasCount > 0 && !inHomeScreen) {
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

        if (!inHomeScreen) {
          const gameFx = stepGameWorld(
            gameState,
            controls,
            bodies,
            colResult.destroyedIds,
            FIXED_DT,
            physDt,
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
        }

        // Emergent auto-respawn when body deficit allows a new star system.
        const deficit = DEFAULT_TARGET_OBJECT_COUNT - bodies.length;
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
          if (!inHomeScreen && !gameState.player.gameOver) {
            pushTrailPoint(
              gameState.player.trail,
              gameState.player.position.x,
              gameState.player.position.y,
            );
          }
        }
      }

      if (substeps >= MAX_SUBSTEPS_PER_FRAME && accumulator > FIXED_DT * 4) {
        substepsClamped = true;
        accumulator = FIXED_DT;
      }
      if (perfEnabled) {
        simMs = performance.now() - simStartMs;
      }
    }

    const renderAlpha = Math.min(1, Math.max(0, accumulator / FIXED_DT));

    if (inHomeScreen) {
      // Gentle cinematic panoramic camera drift around the galactic core
      camera.followShip = false;
      camera.x = Math.cos(simTime * 0.08) * 1_600;
      camera.y = Math.sin(simTime * 0.06) * 1_100;
      cachedPrediction = null;
      const renderStartMs = perfEnabled ? performance.now() : 0;
      renderer.render(realDt, bodies, gameState, camera, null, renderAlpha);
      if (perfEnabled) {
        renderMs = performance.now() - renderStartMs;
      }
    } else {
      if (gameState.player.gameOver && !wasGameOver) {
        wasGameOver = true;
        finalizeRunRewardsAndRecords();
        gameOverModal.sync(gameState, metaProfile, lastShardBreakdown, isNewRecordThisRun);
      }

      perkModal.sync(gameState);

      const interpShipPos = {
        x:
          gameState.player.prevPosition.x +
          (gameState.player.position.x - gameState.player.prevPosition.x) * renderAlpha,
        y:
          gameState.player.prevPosition.y +
          (gameState.player.position.y - gameState.player.prevPosition.y) * renderAlpha,
      };
      camera.update(realDt, interpShipPos);

      // Always compute forward trajectory prediction for the player ship.
      if (!gameState.player.dockedStationId && !gameState.player.gameOver) {
        const predStartMs = perfEnabled ? performance.now() : 0;
        cachedPrediction = predictShipTrajectory(
          gameState.player,
          bodies,
          getTrajectoryPredictionDuration(gameState.player),
          physicsConfig,
          PHYSICS_TIME_SCALE,
          hasSolarTrajectoryPrediction(gameState.player),
        );
        if (perfEnabled) {
          predictionMs = performance.now() - predStartMs;
        }
      } else {
        cachedPrediction = null;
      }

      const renderStartMs = perfEnabled ? performance.now() : 0;
      renderer.render(realDt, bodies, gameState, camera, cachedPrediction, renderAlpha);
      minimap.render(bodies, gameState);
      if (perfEnabled) {
        renderMs = performance.now() - renderStartMs;
      }

      const hudStartMs = perfEnabled ? performance.now() : 0;
      hud.updateGameHud(gameState, bodies);

      hudStatsElapsed += realDt;
      if (hudStatsElapsed >= HUD_STATS_INTERVAL_SEC) {
        hudStatsElapsed = 0;
        checkMidRunRecords();
        refreshStats();
      }
      if (perfEnabled) {
        hudMs = performance.now() - hudStartMs;
      }
    }

    if (perfEnabled) {
      const workMs = performance.now() - frameStartMs;
      perfMonitor.recordFrame({
        deltaMs: ticker.deltaMS,
        workMs,
        simMs,
        predictionMs,
        renderMs,
        hudMs,
        substeps,
        substepsClamped,
        entities: {
          bodies: bodies.length,
          enemies: gameState.enemies.length,
          projectiles: gameState.projectiles.length,
          debris: gameState.debris.length,
          asteroids: gameState.asteroids.length,
        },
      });

      perfOverlayElapsed += realDt;
      if (perfOverlayElapsed >= PERF_OVERLAY_INTERVAL_SEC) {
        perfOverlayElapsed = 0;
        perfOverlay.update(perfMonitor.getSnapshot(readMemoryUsedMb()));
      }
    }
  });
}

void main();
