import './styles.css';
import { Application, Container } from 'pixi.js';
import { InputController } from './input/controller';
import { OrbitalCamera } from './render/camera';
import { OverlayRenderer } from './render/overlay';
import { SceneRenderer } from './render/scene';
import { DEFAULT_CONFIG } from './sim/config';
import type { AssistOrientation, SimConfig } from './sim/types';
import { applyConfigLive, createWorld, refreshPrediction, stepWorld } from './sim/world';
import { HudView } from './ui/hud';
import { TuningPanel } from './ui/tuning';

const FIXED_DT = 1 / 60;

async function bootstrap(): Promise<void> {
  const mount = document.getElementById('canvas-mount')!;
  const hudRoot = document.getElementById('hud-root')!;

  const app = new Application();
  await app.init({
    resizeTo: mount,
    background: 0x070b11,
    antialias: true,
    resolution: Math.min(window.devicePixelRatio || 1, 2),
    autoDensity: true,
  });
  mount.appendChild(app.canvas);

  const worldLayer = new Container();
  app.stage.addChild(worldLayer);

  const scene = new SceneRenderer();
  const overlay = new OverlayRenderer();
  worldLayer.addChild(scene.root, overlay.root);

  let config: SimConfig = { ...DEFAULT_CONFIG };
  let world = createWorld(config);
  let mapPaused = false;
  let showRendezvousAid = false;

  const camera = new OrbitalCamera();
  camera.snapTo(world.ship.x, world.ship.y);

  const syncToggles = () => {
    hud.updateToggles(controller.brakeMode, showRendezvousAid, mapPaused, controller.assistOrientation);
  };

  const cycleTarget = () => {
    const stations = world.stations;
    if (stations.length === 0) return;
    const idx = stations.findIndex((s) => s.def.id === world.selectedTargetId);
    const next = stations[(idx + 1) % stations.length];
    world.selectedTargetId = next.def.id;
    refreshPrediction(world);
  };

  const resetWorld = (newSeed?: number) => {
    if (typeof newSeed === 'number') {
      config = { ...config, seed: newSeed };
    }
    world = createWorld(config);
    mapPaused = false;
    camera.setMapPaused(false, app.screen.width, app.screen.height);
    camera.snapTo(world.ship.x, world.ship.y);
    syncToggles();
  };

  const togglePauseMap = () => {
    mapPaused = !mapPaused;
    camera.setMapPaused(mapPaused, app.screen.width, app.screen.height);
    syncToggles();
  };

  const toggleBrakeMode = () => {
    controller.brakeMode = controller.brakeMode === 'rear-axis' ? 'retrograde-assist' : 'rear-axis';
    syncToggles();
  };

  const toggleRendezvousAid = () => {
    showRendezvousAid = !showRendezvousAid;
    syncToggles();
  };

  const setAssist = (mode: AssistOrientation) => {
    controller.assistOrientation = controller.assistOrientation === mode ? 'none' : mode;
    syncToggles();
  };

  const tuning = new TuningPanel(hudRoot, config, {
    onConfigChange: (next) => {
      config = { ...next };
      applyConfigLive(world, config);
    },
    onRegenerateSeed: (seed) => {
      resetWorld(seed);
    },
  });

  const controller = new InputController({
    onTogglePauseMap: togglePauseMap,
    onToggleBrakeMode: toggleBrakeMode,
    onToggleRendezvousAid: toggleRendezvousAid,
    onCycleTarget: cycleTarget,
    onReset: () => resetWorld(),
    onToggleTuning: () => tuning.toggle(),
    onSetAssist: () => syncToggles(),
  });

  const hud = new HudView(hudRoot, {
    onToggleBrakeMode: toggleBrakeMode,
    onToggleRendezvousAid: toggleRendezvousAid,
    onTogglePauseMap: togglePauseMap,
    onCycleTarget: cycleTarget,
    onReset: () => resetWorld(),
    onSetAssist: setAssist,
  });
  syncToggles();

  // Mouse wheel tactical real-time zoom
  app.canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      camera.adjustZoom(e.deltaY);
    },
    { passive: false }
  );

  // Left-click to select a station target in world space
  app.canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    const rect = app.canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;
    const wp = camera.screenToWorld(sx, sy, app.screen.width, app.screen.height);

    let bestId: string | null = null;
    let bestDist = Infinity;
    const pickPadding = Math.max(26, 28 / Math.max(camera.zoom, 0.1));

    for (const st of world.stations) {
      const d = Math.hypot(wp.x - st.x, wp.y - st.y);
      const hitRadius = Math.max(st.def.dockRadius, pickPadding);
      if (d <= hitRadius && d < bestDist) {
        bestDist = d;
        bestId = st.def.id;
      }
    }

    if (bestId) {
      world.selectedTargetId = bestId;
      refreshPrediction(world);
    }
  });

  // Main fixed-timestep loop
  let accumulator = 0;
  app.ticker.add((ticker) => {
    const frameDt = Math.min(ticker.deltaMS / 1000, 0.05);

    if (!mapPaused) {
      accumulator += frameDt;
      const input = controller.getInput();
      let subSteps = 0;
      while (accumulator >= FIXED_DT && subSteps < 4) {
        stepWorld(world, input, FIXED_DT);
        accumulator -= FIXED_DT;
        subSteps++;
      }
    } else {
      accumulator = 0;
    }

    camera.update(world.ship.x, world.ship.y, frameDt);

    worldLayer.scale.set(camera.zoom);
    worldLayer.position.set(
      app.screen.width / 2 - camera.x * camera.zoom,
      app.screen.height / 2 - camera.y * camera.zoom
    );

    scene.render(world, camera.zoom);
    overlay.render(world, camera.zoom, showRendezvousAid);
    hud.update(world, mapPaused);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start orbital-proto:', err);
});
