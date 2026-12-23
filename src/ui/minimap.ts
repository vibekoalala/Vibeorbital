import { ENEMY_BALANCE } from '../game/enemyConfig';
import type { CustomWaypoint, GameState } from '../game/types';
import type { CelestialBody } from '../simulation/body';

export interface MinimapCallbacks {
  onSetWaypoint: (wp: CustomWaypoint | null) => void;
}

type MinimapMode = 'local' | 'galaxy';

const MINIMAP_SIZE = 196;
/** Portée du radar local (u) : strictement inférieure à la distance de netteté capteur (`sharpDistance`). */
export const MINIMAP_LOCAL_RANGE = 1100;
const LOCAL_RANGE = MINIMAP_LOCAL_RANGE;
const GALAXY_RANGE = 30000;
const WAYPOINT_CLEAR_RADIUS_PX = 12;

function toHexColor(color: number): string {
  return `#${(color & 0xffffff).toString(16).padStart(6, '0')}`;
}

function formatUnits(value: number): string {
  return Math.round(value)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

export class MinimapController {
  private readonly titleEl: HTMLSpanElement;
  private readonly toggleBtn: HTMLButtonElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly footerTextEl: HTMLSpanElement;
  private readonly clearBtn: HTMLButtonElement;
  private readonly callbacks: MinimapCallbacks;
  private readonly dpr: number;

  private mode: MinimapMode = 'local';
  private lastCenterX = 0;
  private lastCenterY = 0;
  private lastScale = (MINIMAP_SIZE * 0.5) / LOCAL_RANGE;
  private lastWaypointMinimap: { x: number; y: number } | null = null;

  constructor(callbacks: MinimapCallbacks) {
    this.callbacks = callbacks;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    const card = document.createElement('aside');
    card.className = 'minimap-card';
    card.innerHTML = `
      <div class="minimap-header">
        <span class="minimap-title" id="minimap-title">Radar Local</span>
        <button class="minimap-toggle-btn" id="minimap-toggle" type="button">[Tab]</button>
      </div>
      <canvas class="minimap-canvas" id="minimap-canvas"></canvas>
      <div class="minimap-footer">
        <span class="minimap-footer-text" id="minimap-footer-text">Clic carte : Balise</span>
        <button class="minimap-clear-btn hidden" id="minimap-clear" type="button">Effacer</button>
      </div>
    `;
    document.body.appendChild(card);

    this.titleEl = card.querySelector<HTMLSpanElement>('#minimap-title')!;
    this.toggleBtn = card.querySelector<HTMLButtonElement>('#minimap-toggle')!;
    this.canvas = card.querySelector<HTMLCanvasElement>('#minimap-canvas')!;
    this.footerTextEl = card.querySelector<HTMLSpanElement>('#minimap-footer-text')!;
    this.clearBtn = card.querySelector<HTMLButtonElement>('#minimap-clear')!;

    this.canvas.width = MINIMAP_SIZE * this.dpr;
    this.canvas.height = MINIMAP_SIZE * this.dpr;
    this.canvas.style.width = `${MINIMAP_SIZE}px`;
    this.canvas.style.height = `${MINIMAP_SIZE}px`;

    const context = this.canvas.getContext('2d');
    if (!context) {
      throw new Error('Impossible d’initialiser le contexte 2D de la minicarte');
    }
    this.ctx = context;

    this.toggleBtn.addEventListener('click', () => {
      this.toggleMode();
      this.toggleBtn.blur();
    });

    this.clearBtn.addEventListener('click', () => {
      this.callbacks.onSetWaypoint(null);
      this.clearBtn.blur();
    });

    this.canvas.addEventListener('click', (event: MouseEvent) => {
      const rect = this.canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const localX = ((event.clientX - rect.left) / rect.width) * MINIMAP_SIZE;
      const localY = ((event.clientY - rect.top) / rect.height) * MINIMAP_SIZE;

      if (this.lastWaypointMinimap) {
        const distPx = Math.hypot(
          localX - this.lastWaypointMinimap.x,
          localY - this.lastWaypointMinimap.y,
        );
        if (distPx <= WAYPOINT_CLEAR_RADIUS_PX) {
          this.callbacks.onSetWaypoint(null);
          return;
        }
      }

      const half = MINIMAP_SIZE * 0.5;
      const wx = this.lastCenterX + (localX - half) / this.lastScale;
      const wy = this.lastCenterY + (localY - half) / this.lastScale;
      this.callbacks.onSetWaypoint({ x: wx, y: wy, label: 'Balise tactique' });
    });
  }

  public toggleMode(): 'local' | 'galaxy' {
    const next: MinimapMode = this.mode === 'local' ? 'galaxy' : 'local';
    this.setMode(next);
    return next;
  }

  public setMode(mode: 'local' | 'galaxy'): void {
    this.mode = mode;
    this.titleEl.textContent = mode === 'local' ? 'Radar Local' : 'Carte Galaxie';
  }

  public render(bodies: CelestialBody[], game: GameState): void {
    const ctx = this.ctx;
    const half = MINIMAP_SIZE * 0.5;
    const range = this.mode === 'local' ? LOCAL_RANGE : GALAXY_RANGE;
    const centerX = this.mode === 'local' ? game.player.position.x : 0;
    const centerY = this.mode === 'local' ? game.player.position.y : 0;
    const scale = (half - 5) / range;

    this.lastCenterX = centerX;
    this.lastCenterY = centerY;
    this.lastScale = scale;

    const toMinimapX = (wx: number): number => half + (wx - centerX) * scale;
    const toMinimapY = (wy: number): number => half + (wy - centerY) * scale;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, MINIMAP_SIZE, MINIMAP_SIZE);

    // Background
    ctx.fillStyle = 'rgba(5, 9, 20, 0.94)';
    ctx.fillRect(0, 0, MINIMAP_SIZE, MINIMAP_SIZE);

    // Subtle crosshairs
    ctx.strokeStyle = 'rgba(130, 175, 255, 0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(half, 4);
    ctx.lineTo(half, MINIMAP_SIZE - 4);
    ctx.moveTo(4, half);
    ctx.lineTo(MINIMAP_SIZE - 4, half);
    ctx.stroke();

    // Concentric range rings
    ctx.strokeStyle = 'rgba(130, 175, 255, 0.14)';
    const ringRatios = [0.33, 0.66, 0.98];
    for (let i = 0; i < ringRatios.length; i++) {
      ctx.beginPath();
      ctx.arc(half, half, (half - 5) * ringRatios[i], 0, Math.PI * 2);
      ctx.stroke();
    }

    const now = performance.now();
    const pulse = 0.5 + 0.5 * Math.sin(now * 0.008);

    // Paired wormhole dashed links in galaxy mode
    if (this.mode === 'galaxy' && game.wormholes.length > 1) {
      const seenPairs = new Map<string, { x: number; y: number }>();
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.lineWidth = 1;
      for (let i = 0; i < game.wormholes.length; i++) {
        const wh = game.wormholes[i];
        const first = seenPairs.get(wh.pairId);
        if (!first) {
          seenPairs.set(wh.pairId, { x: wh.position.x, y: wh.position.y });
        } else {
          ctx.strokeStyle = 'rgba(190, 150, 255, 0.28)';
          ctx.beginPath();
          ctx.moveTo(toMinimapX(first.x), toMinimapY(first.y));
          ctx.lineTo(toMinimapX(wh.position.x), toMinimapY(wh.position.y));
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // Asteroids (local mode only)
    if (this.mode === 'local') {
      for (let i = 0; i < game.asteroids.length; i++) {
        const ast = game.asteroids[i];
        const mx = toMinimapX(ast.position.x);
        const my = toMinimapY(ast.position.y);
        if (mx < -4 || mx > MINIMAP_SIZE + 4 || my < -4 || my > MINIMAP_SIZE + 4) continue;
        ctx.fillStyle = ast.rich ? '#56cfe1' : 'rgba(150, 165, 190, 0.45)';
        ctx.beginPath();
        ctx.arc(mx, my, ast.rich ? 2.0 : 1.3, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Planets (local mode only)
    if (this.mode === 'local') {
      for (let i = 0; i < bodies.length; i++) {
        const b = bodies[i];
        if (b.type !== 'planet') continue;
        const mx = toMinimapX(b.position.x);
        const my = toMinimapY(b.position.y);
        if (mx < -8 || mx > MINIMAP_SIZE + 8 || my < -8 || my > MINIMAP_SIZE + 8) continue;
        ctx.fillStyle = toHexColor(b.color);
        ctx.beginPath();
        ctx.arc(mx, my, Math.max(2.2, Math.min(5.5, b.radius * scale)), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Wormholes (hollow colored rings)
    for (let i = 0; i < game.wormholes.length; i++) {
      const wh = game.wormholes[i];
      const mx = toMinimapX(wh.position.x);
      const my = toMinimapY(wh.position.y);
      if (mx < -8 || mx > MINIMAP_SIZE + 8 || my < -8 || my > MINIMAP_SIZE + 8) continue;
      ctx.strokeStyle = toHexColor(wh.color);
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(mx, my, this.mode === 'local' ? 4.4 : 3.4, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Stations
    for (let i = 0; i < game.stations.length; i++) {
      const st = game.stations[i];
      const mx = toMinimapX(st.position.x);
      const my = toMinimapY(st.position.y);
      if (mx < -6 || mx > MINIMAP_SIZE + 6 || my < -6 || my > MINIMAP_SIZE + 6) continue;
      const size = this.mode === 'local' ? 3.2 : 2.6;
      ctx.fillStyle = st.discovered ? '#80ed99' : '#4ea8de';
      ctx.fillRect(mx - size * 0.5, my - size * 0.5, size, size);
    }

    // Suns & Black Hole
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      if (b.type !== 'sun' && b.type !== 'black_hole') continue;
      const mx = toMinimapX(b.position.x);
      const my = toMinimapY(b.position.y);
      if (mx < -12 || mx > MINIMAP_SIZE + 12 || my < -12 || my > MINIMAP_SIZE + 12) continue;

      if (b.type === 'sun') {
        const coreColor = toHexColor(b.color);
        const r = this.mode === 'local' ? Math.max(4, Math.min(8.5, b.radius * scale)) : 3.6;
        ctx.fillStyle = 'rgba(255, 224, 115, 0.25)';
        ctx.beginPath();
        ctx.arc(mx, my, r * 1.9, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = coreColor;
        ctx.beginPath();
        ctx.arc(mx, my, r, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const r = this.mode === 'local' ? Math.max(5, Math.min(10, b.radius * scale)) : 4.8;
        ctx.fillStyle = '#04050a';
        ctx.strokeStyle = '#ff8c42';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(mx, my, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    // Enemies
    const detailThreshold = ENEMY_BALANCE.detection.detailRevealThreshold;
    for (let i = 0; i < game.enemies.length; i++) {
      const enemy = game.enemies[i];
      const mx = toMinimapX(enemy.position.x);
      const my = toMinimapY(enemy.position.y);
      if (mx < -6 || mx > MINIMAP_SIZE + 6 || my < -6 || my > MINIMAP_SIZE + 6) continue;

      if (enemy.sensorClarity < detailThreshold) {
        const echoR = Math.max(2.2, Math.min(5.5, enemy.radius * 0.22 + 1.6));
        ctx.fillStyle = 'rgba(255, 140, 66, 0.24)';
        ctx.beginPath();
        ctx.arc(mx, my, echoR * 1.7, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = 'rgba(255, 140, 66, 0.55)';
        ctx.beginPath();
        ctx.arc(mx, my, echoR * 0.85, 0, Math.PI * 2);
        ctx.fill();
      } else if (enemy.type === 'boss') {
        const r = (this.mode === 'local' ? 4.0 : 3.4) + pulse * 1.3;
        ctx.fillStyle = 'rgba(199, 125, 255, 0.28)';
        ctx.beginPath();
        ctx.arc(mx, my, r + 2.5, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#c77dff';
        ctx.beginPath();
        ctx.arc(mx, my, r, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = '#ff595e';
        ctx.beginPath();
        ctx.arc(mx, my, this.mode === 'local' ? 2.1 : 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Active contract target pulsing gold ring
    const contractPos = this.resolveContractTargetPosition(game, bodies);
    if (contractPos) {
      const clamped = this.clampToRadar(toMinimapX(contractPos.x), toMinimapY(contractPos.y), half - 6);
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(clamped.x, clamped.y, 5.2 + pulse * 1.8, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Custom waypoint (white diamond)
    if (game.customWaypoint) {
      const clamped = this.clampToRadar(
        toMinimapX(game.customWaypoint.x),
        toMinimapY(game.customWaypoint.y),
        half - 6,
      );
      this.lastWaypointMinimap = clamped;
      const d = 4.6;
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = 'rgba(86, 207, 225, 0.85)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(clamped.x, clamped.y - d);
      ctx.lineTo(clamped.x + d, clamped.y);
      ctx.lineTo(clamped.x, clamped.y + d);
      ctx.lineTo(clamped.x - d, clamped.y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      const wpDist = Math.hypot(
        game.customWaypoint.x - game.player.position.x,
        game.customWaypoint.y - game.player.position.y,
      );
      this.footerTextEl.textContent = `Balise : ${formatUnits(wpDist)} u`;
      this.clearBtn.classList.remove('hidden');
    } else {
      this.lastWaypointMinimap = null;
      this.footerTextEl.textContent = 'Clic carte : Balise';
      this.clearBtn.classList.add('hidden');
    }

    // Player directional triangle
    const px = toMinimapX(game.player.position.x);
    const py = toMinimapY(game.player.position.y);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(game.player.angle);
    ctx.fillStyle = '#56cfe1';
    ctx.strokeStyle = '#040710';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(5.6, 0);
    ctx.lineTo(-4.0, -3.4);
    ctx.lineTo(-2.4, 0);
    ctx.lineTo(-4.0, 3.4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private clampToRadar(mx: number, my: number, maxRadius: number): { x: number; y: number } {
    const half = MINIMAP_SIZE * 0.5;
    const dx = mx - half;
    const dy = my - half;
    const dist = Math.hypot(dx, dy);
    if (dist <= maxRadius || dist <= 0.0001) {
      return { x: mx, y: my };
    }
    const factor = maxRadius / dist;
    return {
      x: half + dx * factor,
      y: half + dy * factor,
    };
  }

  private resolveContractTargetPosition(
    game: GameState,
    bodies: CelestialBody[],
  ): { x: number; y: number } | null {
    const contract = game.activeContract;
    if (!contract) return null;

    if (contract.type === 'bounty' && contract.targetEnemyId) {
      const target = game.enemies.find((e) => e.id === contract.targetEnemyId);
      return target ? target.position : null;
    }
    if (contract.type === 'delivery' && contract.targetStationId) {
      const station = game.stations.find((s) => s.id === contract.targetStationId);
      return station ? station.position : null;
    }
    if (contract.type === 'stellar_scan' && contract.targetBodyId) {
      const body = bodies.find((b) => b.id === contract.targetBodyId);
      return body ? body.position : null;
    }
    return null;
  }
}
