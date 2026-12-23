import type { PerfSnapshot } from '../perf/perfMonitor';
import { queryRequired } from './dom';

type LoadLevel = 'ok' | 'warn' | 'crit';

const SPARKLINE_WIDTH = 220;
const SPARKLINE_HEIGHT = 36;

function getLoadLevel(loadPct: number): LoadLevel {
  if (loadPct > 80) return 'crit';
  if (loadPct >= 55) return 'warn';
  return 'ok';
}

function getHealthLabel(level: LoadLevel): string {
  if (level === 'crit') return 'SATURÉ';
  if (level === 'warn') return 'CHARGÉ';
  return 'FLUIDE';
}

function getLevelColor(level: LoadLevel): string {
  if (level === 'crit') return '#ff5c77';
  if (level === 'warn') return '#ffb703';
  return '#4ade80';
}

function formatMs(value: number, digits = 1): string {
  if (!Number.isFinite(value)) return '—';
  return `${value.toFixed(digits)} ms`;
}

function formatPct(value: number): string {
  if (!Number.isFinite(value)) return '—';
  return `${Math.round(value)}%`;
}

export class PerfOverlayController {
  private readonly root: HTMLElement;
  private readonly badgeEl: HTMLSpanElement;
  private readonly fpsEl: HTMLSpanElement;
  private readonly fpsLowEl: HTMLSpanElement;
  private readonly budgetEl: HTMLSpanElement;
  private readonly frameEl: HTMLSpanElement;
  private readonly loadPctEl: HTMLSpanElement;
  private readonly barFillEl: HTMLDivElement;
  private readonly marginEl: HTMLSpanElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly simMsEl: HTMLSpanElement;
  private readonly predMsEl: HTMLSpanElement;
  private readonly renderMsEl: HTMLSpanElement;
  private readonly hudMsEl: HTMLSpanElement;
  private readonly substepsEl: HTMLSpanElement;
  private readonly clampAlertEl: HTMLSpanElement;
  private readonly entitiesBodiesEl: HTMLSpanElement;
  private readonly entitiesEnemiesEl: HTMLSpanElement;
  private readonly entitiesProjEl: HTMLSpanElement;
  private readonly entitiesDebrisEl: HTMLSpanElement;
  private readonly ramRowEl: HTMLDivElement;
  private readonly ramValEl: HTMLSpanElement;
  private readonly dpr: number;

  private visible = false;

  constructor(mountParent: HTMLElement = document.body) {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.root = document.createElement('aside');
    this.root.className = 'perf-overlay';
    this.root.setAttribute('aria-label', 'Moniteur de performances');
    this.root.setAttribute('aria-hidden', 'true');

    this.root.innerHTML = `
      <div class="perf-header">
        <span class="perf-title">PERF <kbd class="perf-kbd">F3</kbd></span>
        <span class="perf-badge is-ok" data-role="badge">FLUIDE</span>
      </div>

      <div class="perf-fps-row">
        <div class="perf-fps-main">
          <span class="perf-fps-value" data-role="fps">0</span>
          <span class="perf-fps-unit">FPS</span>
        </div>
        <div class="perf-fps-meta">
          <span>1% low <strong data-role="fps-low">0</strong></span>
          <span>Budget <strong data-role="budget">16.7 ms</strong></span>
        </div>
      </div>

      <div class="perf-load-block">
        <div class="perf-row">
          <span class="perf-label">Frame</span>
          <span class="perf-value" data-role="frame">0.0 / 0.0 ms</span>
        </div>
        <div class="perf-row">
          <span class="perf-label">Charge</span>
          <span class="perf-value" data-role="load-pct">0%</span>
        </div>
        <div class="perf-bar">
          <div class="perf-bar-fill is-ok" data-role="bar-fill"></div>
        </div>
        <div class="perf-row">
          <span class="perf-label">Marge</span>
          <span class="perf-value" data-role="margin">100% (+16.7 ms)</span>
        </div>
      </div>

      <canvas class="perf-sparkline" data-role="sparkline"></canvas>

      <div class="perf-breakdown">
        <div class="perf-phase">
          <span class="perf-phase-label">Sim</span>
          <span class="perf-phase-value" data-role="sim-ms">0.0 ms</span>
        </div>
        <div class="perf-phase">
          <span class="perf-phase-label">Préd</span>
          <span class="perf-phase-value" data-role="pred-ms">0.0 ms</span>
        </div>
        <div class="perf-phase">
          <span class="perf-phase-label">Rendu</span>
          <span class="perf-phase-value" data-role="render-ms">0.0 ms</span>
        </div>
        <div class="perf-phase">
          <span class="perf-phase-label">UI</span>
          <span class="perf-phase-value" data-role="hud-ms">0.0 ms</span>
        </div>
      </div>

      <div class="perf-footer">
        <div class="perf-row">
          <span class="perf-label">Substeps</span>
          <span class="perf-value">
            <span data-role="substeps">0.0 / 0</span>
            <span class="perf-clamp-alert" data-role="clamp-alert" hidden></span>
          </span>
        </div>
        <div class="perf-entities">
          <span>Astres <strong data-role="ent-bodies">0</strong></span>
          <span>Ennemis <strong data-role="ent-enemies">0</strong></span>
          <span>Tirs <strong data-role="ent-proj">0</strong></span>
          <span>Débris/Ast. <strong data-role="ent-debris">0</strong></span>
        </div>
        <div class="perf-row perf-ram-row" data-role="ram-row">
          <span class="perf-label">RAM</span>
          <span class="perf-value" data-role="ram-val">N/A (non supporté)</span>
        </div>
      </div>
    `;

    this.badgeEl = queryRequired(this.root, '[data-role="badge"]');
    this.fpsEl = queryRequired(this.root, '[data-role="fps"]');
    this.fpsLowEl = queryRequired(this.root, '[data-role="fps-low"]');
    this.budgetEl = queryRequired(this.root, '[data-role="budget"]');
    this.frameEl = queryRequired(this.root, '[data-role="frame"]');
    this.loadPctEl = queryRequired(this.root, '[data-role="load-pct"]');
    this.barFillEl = queryRequired(this.root, '[data-role="bar-fill"]');
    this.marginEl = queryRequired(this.root, '[data-role="margin"]');
    this.canvas = queryRequired(this.root, '[data-role="sparkline"]');
    this.simMsEl = queryRequired(this.root, '[data-role="sim-ms"]');
    this.predMsEl = queryRequired(this.root, '[data-role="pred-ms"]');
    this.renderMsEl = queryRequired(this.root, '[data-role="render-ms"]');
    this.hudMsEl = queryRequired(this.root, '[data-role="hud-ms"]');
    this.substepsEl = queryRequired(this.root, '[data-role="substeps"]');
    this.clampAlertEl = queryRequired(this.root, '[data-role="clamp-alert"]');
    this.entitiesBodiesEl = queryRequired(this.root, '[data-role="ent-bodies"]');
    this.entitiesEnemiesEl = queryRequired(this.root, '[data-role="ent-enemies"]');
    this.entitiesProjEl = queryRequired(this.root, '[data-role="ent-proj"]');
    this.entitiesDebrisEl = queryRequired(this.root, '[data-role="ent-debris"]');
    this.ramRowEl = queryRequired(this.root, '[data-role="ram-row"]');
    this.ramValEl = queryRequired(this.root, '[data-role="ram-val"]');

    this.canvas.width = Math.round(SPARKLINE_WIDTH * this.dpr);
    this.canvas.height = Math.round(SPARKLINE_HEIGHT * this.dpr);
    this.canvas.style.width = `${SPARKLINE_WIDTH}px`;
    this.canvas.style.height = `${SPARKLINE_HEIGHT}px`;
    this.ctx = this.canvas.getContext('2d');
    if (this.ctx) {
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    }

    mountParent.appendChild(this.root);
  }

  public isVisible(): boolean {
    return this.visible;
  }

  public setVisible(visible: boolean): void {
    this.visible = visible;
    this.root.classList.toggle('is-visible', visible);
    this.root.setAttribute('aria-hidden', visible ? 'false' : 'true');
  }

  public toggle(): boolean {
    this.setVisible(!this.visible);
    return this.visible;
  }

  public dispose(): void {
    this.root.remove();
  }

  public update(snapshot: PerfSnapshot): void {
    if (!this.visible) return;

    const level = getLoadLevel(snapshot.loadPct);
    const levelClass = `is-${level}`;

    this.badgeEl.textContent = getHealthLabel(level);
    this.badgeEl.className = `perf-badge ${levelClass}`;

    this.fpsEl.textContent = `${Math.round(snapshot.fps)}`;
    this.fpsLowEl.textContent = `${Math.round(snapshot.fps1PctLow)}`;
    this.budgetEl.textContent = formatMs(snapshot.frameBudgetMs, 1);

    this.frameEl.textContent = `${snapshot.avgWorkMs.toFixed(1)} / ${snapshot.peakWorkMs.toFixed(1)} ms`;
    this.loadPctEl.textContent = formatPct(snapshot.loadPct);

    const clampedBarPct = Math.max(0, Math.min(100, snapshot.loadPct));
    this.barFillEl.style.width = `${clampedBarPct.toFixed(1)}%`;
    this.barFillEl.className = `perf-bar-fill ${levelClass}`;

    const marginSign = snapshot.marginMs >= 0 ? '+' : '';
    this.marginEl.textContent = `${formatPct(snapshot.marginPct)} (${marginSign}${snapshot.marginMs.toFixed(1)} ms)`;
    this.marginEl.classList.toggle('is-neg', snapshot.marginMs < 0);

    this.simMsEl.textContent = formatMs(snapshot.breakdown.simMs, 2);
    this.predMsEl.textContent = formatMs(snapshot.breakdown.predictionMs, 2);
    this.renderMsEl.textContent = formatMs(snapshot.breakdown.renderMs, 2);
    this.hudMsEl.textContent = formatMs(snapshot.breakdown.hudMs, 2);

    this.substepsEl.textContent = `${snapshot.avgSubsteps.toFixed(1)} / ${snapshot.maxSubsteps}`;
    if (snapshot.clampedFrames > 0) {
      this.clampAlertEl.hidden = false;
      this.clampAlertEl.textContent = `⚠ ${snapshot.clampedFrames}`;
    } else {
      this.clampAlertEl.hidden = true;
      this.clampAlertEl.textContent = '';
    }

    this.entitiesBodiesEl.textContent = `${snapshot.entities.bodies}`;
    this.entitiesEnemiesEl.textContent = `${snapshot.entities.enemies}`;
    this.entitiesProjEl.textContent = `${snapshot.entities.projectiles}`;
    this.entitiesDebrisEl.textContent = `${snapshot.entities.debris}/${snapshot.entities.asteroids}`;

    this.ramRowEl.hidden = false;
    if (snapshot.memoryUsedMb !== null) {
      this.ramValEl.textContent = `${snapshot.memoryUsedMb.toFixed(0)} Mo`;
      this.ramValEl.style.opacity = '';
    } else {
      this.ramValEl.textContent = 'N/A (non supporté)';
      this.ramValEl.style.opacity = '0.6';
    }

    this.drawSparkline(
      snapshot.historyWorkMs,
      snapshot.historyBudgetMs,
      snapshot.frameBudgetMs,
      snapshot.historyMaxPoints,
      snapshot.historyDurationSec,
      level,
    );
  }

  private drawSparkline(
    historyWorkMs: number[],
    historyBudgetMs: number[],
    fallbackBudgetMs: number,
    historyMaxPoints: number,
    historyDurationSec: number,
    level: LoadLevel,
  ): void {
    const ctx = this.ctx;
    if (!ctx) return;

    const w = SPARKLINE_WIDTH;
    const h = SPARKLINE_HEIGHT;
    const padY = 3;
    const usableH = h - padY * 2;

    ctx.clearRect(0, 0, w, h);

    const len = historyWorkMs.length;
    if (len === 0) return;

    let maxVal = fallbackBudgetMs > 0 ? fallbackBudgetMs * 1.25 : 20;
    for (let i = 0; i < len; i++) {
      const work = historyWorkMs[i];
      if (work > maxVal) maxVal = work * 1.1;
      const budget = historyBudgetMs[i];
      if (budget !== undefined && budget > maxVal) maxVal = budget * 1.1;
    }
    if (maxVal <= 0) maxVal = 16.7;

    const slots = Math.max(2, historyMaxPoints, len);
    const stepX = w / (slots - 1);
    const startX = w - (len - 1) * stepX;
    const toX = (i: number) => startX + i * stepX;
    const toY = (ms: number) => h - padY - Math.max(0, Math.min(1, ms / maxVal)) * usableH;

    // Area fill under work curve
    const lineColor = getLevelColor(level);
    ctx.beginPath();
    ctx.moveTo(toX(0), h);
    for (let i = 0; i < len; i++) {
      ctx.lineTo(toX(i), toY(historyWorkMs[i]));
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fillStyle =
      level === 'crit'
        ? 'rgba(255, 92, 119, 0.22)'
        : level === 'warn'
          ? 'rgba(255, 183, 3, 0.20)'
          : 'rgba(74, 222, 128, 0.18)';
    ctx.fill();

    // Dashed budget line
    ctx.save();
    ctx.beginPath();
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = 'rgba(180, 210, 255, 0.55)';
    ctx.lineWidth = 1;
    if (historyBudgetMs.length === len) {
      for (let i = 0; i < len; i++) {
        const x = toX(i);
        const y = toY(historyBudgetMs[i]);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
    } else {
      const y = toY(fallbackBudgetMs);
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
    }
    ctx.stroke();
    ctx.restore();

    // Work ms stroke
    ctx.beginPath();
    ctx.strokeStyle = lineColor;
    ctx.lineWidth = 1.4;
    ctx.lineJoin = 'round';
    for (let i = 0; i < len; i++) {
      const x = toX(i);
      const y = toY(historyWorkMs[i]);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Subtle window duration label (e.g. "30s")
    ctx.save();
    ctx.font = '600 8px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    ctx.fillStyle = 'rgba(160, 185, 220, 0.6)';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(`${historyDurationSec}s`, 3, 2);
    ctx.restore();
  }
}
