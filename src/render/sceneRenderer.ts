import { Container, Graphics, type Application } from 'pixi.js';
import type { VisualEffectEvent } from '../core/effects';
import { clamp } from '../core/math';
import type { GameState } from '../game/types';
import type { CelestialBody, Vec2 } from '../simulation/body';
import type { TrajectoryPrediction } from '../simulation/prediction';
import { BodySpriteLayer } from './bodySpriteLayer';
import type { CameraController } from './camera';
import { EntityRenderer } from './entityRenderer';
import { FloatingTextOverlay } from './floatingTextOverlay';
import { StarfieldController } from './starfield';
import { TacticalOverlayRenderer } from './tacticalOverlayRenderer';
import { TrajectoryRenderer } from './trajectoryRenderer';
import { VfxRenderer } from './vfxRenderer';

/**
 * Facade orchestrating the PixiJS scene graph and all rendering layers
 * (starfield, trails & predictions, celestial bodies, world entities, VFX,
 * screen-space tactical overlays, and pooled floating world texts).
 */
export class SceneRenderer {
  private readonly app: Application;
  private readonly starfieldGraphics = new Graphics();
  private readonly world = new Container();
  private readonly trailGraphics = new Graphics();
  private readonly predictionGraphics = new Graphics();
  private readonly entityGraphics = new Graphics();
  private readonly fxGraphics = new Graphics();
  private readonly overlayGraphics = new Graphics();

  private readonly starfield = new StarfieldController();
  private readonly starPosScratch: Vec2 = { x: 0, y: 0 };

  private readonly bodyLayer = new BodySpriteLayer();
  private readonly trajectoryRenderer = new TrajectoryRenderer();
  private readonly entityRenderer = new EntityRenderer();
  private readonly vfxRenderer = new VfxRenderer();
  private readonly tacticalOverlay = new TacticalOverlayRenderer();
  private readonly floatingTextOverlay = new FloatingTextOverlay();

  private animTime = 0;

  constructor(app: Application) {
    this.app = app;

    this.world.addChild(
      this.trailGraphics,
      this.predictionGraphics,
      this.bodyLayer.bodyLayer,
      this.entityGraphics,
      this.fxGraphics,
    );

    this.app.stage.addChild(this.starfieldGraphics, this.world, this.overlayGraphics);
  }

  public clearAll(): void {
    this.bodyLayer.clear();
    this.vfxRenderer.clear();
    this.starfield.reset();
    this.starfieldGraphics.clear();
    this.trailGraphics.clear();
    this.predictionGraphics.clear();
    this.entityGraphics.clear();
    this.fxGraphics.clear();
    this.overlayGraphics.clear();
    this.floatingTextOverlay.clear();
  }

  public syncBodies(
    bodies: CelestialBody[],
    destroyedIds?: ReadonlySet<string>,
    radiusChangedIds?: ReadonlySet<string>,
  ): void {
    this.bodyLayer.syncBodies(bodies, destroyedIds, radiusChangedIds);
  }

  public addEffects(events: readonly VisualEffectEvent[]): void {
    this.vfxRenderer.addEffects(events);
  }

  public render(
    realDt: number,
    bodies: CelestialBody[],
    game: GameState,
    camera: CameraController,
    prediction: TrajectoryPrediction | null,
    alpha = 1,
  ): void {
    this.animTime += realDt;
    const screenW = this.app.screen.width;
    const screenH = this.app.screen.height;

    this.drawStarfield(camera, screenW, screenH, realDt);
    camera.applyToContainer(this.world, screenW, screenH);

    const bounds = camera.getViewportWorldBounds(screenW, screenH, 160);
    const zoom = camera.zoom;

    this.bodyLayer.update(bodies, alpha, zoom, this.animTime);
    this.trajectoryRenderer.drawBatchedTrails(
      this.trailGraphics,
      bodies,
      game.player,
      bounds,
      zoom,
      alpha,
    );
    this.trajectoryRenderer.drawPrediction(
      this.predictionGraphics,
      prediction,
      zoom,
      this.animTime,
    );
    this.entityRenderer.render(
      this.entityGraphics,
      bodies,
      game,
      bounds,
      zoom,
      this.animTime,
      alpha,
    );
    this.vfxRenderer.render(this.fxGraphics, realDt, zoom, bounds);
    this.tacticalOverlay.render(
      this.overlayGraphics,
      bodies,
      game,
      camera,
      screenW,
      screenH,
      this.animTime,
    );
    this.floatingTextOverlay.update(game.floatingTexts, camera, screenW, screenH);
  }

  public dispose(): void {
    this.clearAll();
    this.floatingTextOverlay.dispose();
    this.bodyLayer.dispose();
    this.starfieldGraphics.destroy();
    this.trailGraphics.destroy();
    this.predictionGraphics.destroy();
    this.entityGraphics.destroy();
    this.fxGraphics.destroy();
    this.overlayGraphics.destroy();
    this.world.destroy();
  }

  private drawStarfield(
    camera: CameraController,
    screenW: number,
    screenH: number,
    realDt: number,
  ): void {
    const state = this.starfield.update(camera.x, camera.y, camera.zoom, realDt);
    const g = this.starfieldGraphics;
    g.clear();

    const particles = this.starfield.particles;
    const speed = Math.hypot(state.screenVelX, state.screenVelY);
    const hasStreak = state.dustAlpha > 0.02 && speed > 45;
    const invSpeed = hasStreak ? 1 / speed : 0;
    const dirX = state.screenVelX * invSpeed;
    const dirY = state.screenVelY * invSpeed;
    const streakBase = hasStreak ? clamp((speed - 45) * 0.022, 0, 26) * state.dustAlpha : 0;
    const pos = this.starPosScratch;

    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      let alpha = p.alpha;
      if (p.layer === 'mid') {
        if (state.midAlpha <= 0.01) continue;
        alpha *= state.midAlpha;
      } else if (p.layer === 'dust') {
        if (state.dustAlpha <= 0.01) continue;
        alpha *= state.dustAlpha;
      }

      this.starfield.getParticleScreenPosInto(p, screenW, screenH, pos);
      if (p.layer === 'dust' && streakBase > 1.2) {
        const len = streakBase * (0.55 + p.parallax);
        g.moveTo(pos.x, pos.y)
          .lineTo(pos.x + dirX * len, pos.y + dirY * len)
          .stroke({ width: p.size * 0.9, color: p.color, alpha: alpha * 0.85 });
      } else {
        g.circle(pos.x, pos.y, p.size).fill({ color: p.color, alpha });
      }
    }
  }
}
