import type { Graphics } from 'pixi.js';
import { ENEMY_BALANCE } from '../game/enemyConfig';
import type { Enemy, GameState, Station } from '../game/types';
import type { CelestialBody, Vec2 } from '../simulation/body';
import type { CameraController } from './camera';

export interface EdgeChevronPose {
  x: number;
  y: number;
  angle: number;
}

function writeEdgeChevronPose(
  screenX: number,
  screenY: number,
  screenW: number,
  screenH: number,
  margin: number,
  out: EdgeChevronPose,
): boolean {
  if (
    screenX >= margin &&
    screenX <= screenW - margin &&
    screenY >= margin &&
    screenY <= screenH - margin
  ) {
    return false;
  }

  const cx = screenW * 0.5;
  const cy = screenH * 0.5;
  const dx = screenX - cx;
  const dy = screenY - cy;
  const angle = Math.atan2(dy, dx);

  const maxX = Math.max(0, cx - margin);
  const maxY = Math.max(0, cy - margin);
  const scaleX = Math.abs(dx) > 1e-4 ? maxX / Math.abs(dx) : Infinity;
  const scaleY = Math.abs(dy) > 1e-4 ? maxY / Math.abs(dy) : Infinity;
  const s = Math.min(scaleX, scaleY);

  out.x = cx + dx * s;
  out.y = cy + dy * s;
  out.angle = angle;
  return true;
}

/**
 * Computes the clamped screen-edge chevron position and pointing angle for an off-screen target.
 * Returns `null` when the target lies inside the padded viewport bounds.
 */
export function computeEdgeChevronPose(
  screenX: number,
  screenY: number,
  screenW: number,
  screenH: number,
  margin: number,
): EdgeChevronPose | null {
  const out: EdgeChevronPose = { x: 0, y: 0, angle: 0 };
  return writeEdgeChevronPose(screenX, screenY, screenW, screenH, margin, out) ? out : null;
}

const CHEVRON_EDGE_MARGIN = 26;
const NEAREST_ENEMY_LIMIT = 6;

/**
 * Renders screen-space tactical overlays: off-screen edge chevrons (player, contract target,
 * custom waypoint, nearest 2 stations, nearest 6 nearby enemies), reticles, and aiming crosshair.
 */
export class TacticalOverlayRenderer {
  private readonly nearestEnemySlots: Array<{ e: Enemy | null; dSq: number }> = Array.from(
    { length: NEAREST_ENEMY_LIMIT },
    () => ({ e: null, dSq: Infinity }),
  );
  private readonly chevronPoseScratch: EdgeChevronPose = { x: 0, y: 0, angle: 0 };
  private readonly screenPosScratch: Vec2 = { x: 0, y: 0 };

  public render(
    g: Graphics,
    bodies: readonly CelestialBody[],
    gameState: GameState,
    camera: CameraController,
    screenW: number,
    screenH: number,
    animTime: number,
  ): void {
    g.clear();

    const p = gameState.player;

    // Edge chevron for player ship if manually panned away.
    this.drawEdgeChevron(g, p.position.x, p.position.y, camera, screenW, screenH, 0x56cfe1, 10);

    // Contract target reticle & edge chevron.
    const contract = gameState.activeContract;
    if (contract && !contract.completed) {
      let targetPos: { x: number; y: number } | null = null;
      if (contract.targetEnemyId) {
        for (let i = 0; i < gameState.enemies.length; i++) {
          if (gameState.enemies[i].id === contract.targetEnemyId) {
            targetPos = gameState.enemies[i].position;
            break;
          }
        }
      } else if (contract.targetStationId) {
        for (let i = 0; i < gameState.stations.length; i++) {
          if (gameState.stations[i].id === contract.targetStationId) {
            targetPos = gameState.stations[i].position;
            break;
          }
        }
      } else if (contract.targetBodyId) {
        for (let i = 0; i < bodies.length; i++) {
          if (bodies[i].id === contract.targetBodyId) {
            targetPos = bodies[i].position;
            break;
          }
        }
      }

      if (targetPos) {
        this.drawEdgeChevron(g, targetPos.x, targetPos.y, camera, screenW, screenH, 0xffd166, 11);
        const sp = camera.worldToScreenInto(
          targetPos.x,
          targetPos.y,
          screenW,
          screenH,
          this.screenPosScratch,
        );
        if (sp.x >= -24 && sp.x <= screenW + 24 && sp.y >= -24 && sp.y <= screenH + 24) {
          const reticleR = 18 + Math.sin(animTime * 6) * 2.5;
          g.circle(sp.x, sp.y, reticleR).stroke({ width: 1.8, color: 0xffd166, alpha: 0.88 });
          const tick = 5;
          g.moveTo(sp.x - reticleR - tick, sp.y)
            .lineTo(sp.x - reticleR + 2, sp.y)
            .moveTo(sp.x + reticleR - 2, sp.y)
            .lineTo(sp.x + reticleR + tick, sp.y)
            .moveTo(sp.x, sp.y - reticleR - tick)
            .lineTo(sp.x, sp.y - reticleR + 2)
            .moveTo(sp.x, sp.y + reticleR - 2)
            .lineTo(sp.x, sp.y + reticleR + tick)
            .stroke({ width: 1.6, color: 0xffe066, alpha: 0.92 });
        }
      }
    }

    // Custom waypoint diamond reticle & edge chevron.
    if (gameState.customWaypoint) {
      const wp = gameState.customWaypoint;
      this.drawEdgeChevron(g, wp.x, wp.y, camera, screenW, screenH, 0xffffff, 10);
      const sp = camera.worldToScreenInto(wp.x, wp.y, screenW, screenH, this.screenPosScratch);
      if (sp.x >= -20 && sp.x <= screenW + 20 && sp.y >= -20 && sp.y <= screenH + 20) {
        const dr = 11 + Math.sin(animTime * 5) * 1.6;
        g.moveTo(sp.x, sp.y - dr)
          .lineTo(sp.x + dr, sp.y)
          .lineTo(sp.x, sp.y + dr)
          .lineTo(sp.x - dr, sp.y)
          .closePath()
          .stroke({ width: 1.6, color: 0xffffff, alpha: 0.9 });
        g.circle(sp.x, sp.y, 2).fill({ color: 0x56cfe1, alpha: 0.95 });
      }
    }

    // Nearest 2 stations edge chevrons (allocation-free O(N) scan).
    let st1: Station | null = null;
    let st1DistSq = Infinity;
    let st2: Station | null = null;
    let st2DistSq = Infinity;
    for (let i = 0; i < gameState.stations.length; i++) {
      const st = gameState.stations[i];
      const dx = st.position.x - p.position.x;
      const dy = st.position.y - p.position.y;
      const dSq = dx * dx + dy * dy;
      if (dSq < st1DistSq) {
        st2 = st1;
        st2DistSq = st1DistSq;
        st1 = st;
        st1DistSq = dSq;
      } else if (dSq < st2DistSq) {
        st2 = st;
        st2DistSq = dSq;
      }
    }
    if (st1) {
      this.drawEdgeChevron(g, st1.position.x, st1.position.y, camera, screenW, screenH, 0x52b788, 9);
    }
    if (st2) {
      this.drawEdgeChevron(g, st2.position.x, st2.position.y, camera, screenW, screenH, 0x52b788, 9);
    }

    // Nearest 6 nearby enemies edge chevrons (allocation-free insertion into pre-allocated slots).
    const maxEnemyDistSq = 1_800 * 1_800;
    const slots = this.nearestEnemySlots;
    let slotCount = 0;
    for (let i = 0; i < gameState.enemies.length; i++) {
      const e = gameState.enemies[i];
      if (e.sensorClarity < ENEMY_BALANCE.detection.detailRevealThreshold) continue;
      const dx = e.position.x - p.position.x;
      const dy = e.position.y - p.position.y;
      const dSq = dx * dx + dy * dy;
      if (dSq >= maxEnemyDistSq) continue;
      if (slotCount === NEAREST_ENEMY_LIMIT && dSq >= slots[NEAREST_ENEMY_LIMIT - 1].dSq) continue;
      let insertAt = slotCount;
      while (insertAt > 0 && dSq < slots[insertAt - 1].dSq) {
        insertAt--;
      }
      if (slotCount < NEAREST_ENEMY_LIMIT) {
        slotCount++;
      }
      for (let k = slotCount - 1; k > insertAt; k--) {
        slots[k].e = slots[k - 1].e;
        slots[k].dSq = slots[k - 1].dSq;
      }
      slots[insertAt].e = e;
      slots[insertAt].dSq = dSq;
    }
    for (let i = 0; i < slotCount; i++) {
      const e = slots[i].e!;
      this.drawEdgeChevron(
        g,
        e.position.x,
        e.position.y,
        camera,
        screenW,
        screenH,
        e.role === 'pursuer' || e.alerted ? 0xff595e : 0xffbe55,
        8,
      );
    }

    // Aiming crosshair when flying and pointer is over the canvas.
    if (!gameState.shopOpen && camera.pointerOverCanvas) {
      const mx = camera.pointerX;
      const my = camera.pointerY;
      const cr = 9;
      g.circle(mx, my, cr).stroke({ width: 1.4, color: 0x56cfe1, alpha: 0.72 });
      g.moveTo(mx - cr - 4, my)
        .lineTo(mx - 4, my)
        .moveTo(mx + 4, my)
        .lineTo(mx + cr + 4, my)
        .moveTo(mx, my - cr - 4)
        .lineTo(mx, my - 4)
        .moveTo(mx, my + 4)
        .lineTo(mx, my + cr + 4)
        .stroke({ width: 1.3, color: 0xe6f7ff, alpha: 0.85 });
      g.circle(mx, my, 1.5).fill({ color: 0xffffff, alpha: 0.9 });
    }
  }

  private drawEdgeChevron(
    g: Graphics,
    wx: number,
    wy: number,
    camera: CameraController,
    screenW: number,
    screenH: number,
    color: number,
    size: number,
  ): void {
    const sp = camera.worldToScreenInto(wx, wy, screenW, screenH, this.screenPosScratch);
    const pose = this.chevronPoseScratch;
    if (!writeEdgeChevronPose(sp.x, sp.y, screenW, screenH, CHEVRON_EDGE_MARGIN, pose)) {
      return;
    }

    const ex = pose.x;
    const ey = pose.y;
    const ca = Math.cos(pose.angle);
    const sa = Math.sin(pose.angle);

    g.moveTo(ex + ca * size, ey + sa * size)
      .lineTo(ex - ca * size * 0.7 - sa * size * 0.7, ey - sa * size * 0.7 + ca * size * 0.7)
      .lineTo(ex - ca * size * 0.3, ey - sa * size * 0.3)
      .lineTo(ex - ca * size * 0.7 + sa * size * 0.7, ey - sa * size * 0.7 - ca * size * 0.7)
      .closePath()
      .fill({ color, alpha: 0.85 })
      .stroke({ width: 1.2, color: 0xffffff, alpha: 0.6 });
  }
}
