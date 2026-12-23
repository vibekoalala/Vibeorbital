import type { GameState } from '../../game/types';
import { queryRequired, setTextIfChanged, setWidthIfChanged } from '../dom';

export interface HudOverlaysCallbacks {
  onDockClick: () => void;
}

export class HudOverlays {
  private readonly bossBannerEl: HTMLDivElement;
  private readonly bossNameEl: HTMLSpanElement;
  private readonly bossHpTextEl: HTMLSpanElement;
  private readonly bossHpFillEl: HTMLDivElement;

  private readonly alertStackEl: HTMLDivElement;
  private readonly alertEls = new Map<number, HTMLDivElement>();

  private readonly dockPanelEl: HTMLDivElement;
  private readonly dockNameEl: HTMLDivElement;
  private readonly dockDistEl: HTMLSpanElement;
  private readonly dockSpeedEl: HTMLSpanElement;
  private readonly dockTipEl: HTMLDivElement;
  private readonly dockBtnEl: HTMLButtonElement;

  constructor(callbacks: HudOverlaysCallbacks) {
    this.bossBannerEl = document.createElement('div');
    this.bossBannerEl.className = 'boss-banner hidden';
    this.bossBannerEl.innerHTML = `
      <div class="boss-banner-head">
        <span class="boss-banner-tag">BOSS</span>
        <span class="boss-banner-name" id="boss-name">Léviathan Pirate</span>
        <span class="boss-banner-hp-text" id="boss-hp-text">0 / 0</span>
      </div>
      <div class="boss-hp-track">
        <div class="boss-hp-fill" id="boss-hp-fill"></div>
      </div>
    `;
    document.body.appendChild(this.bossBannerEl);

    this.bossNameEl = queryRequired<HTMLSpanElement>(this.bossBannerEl, '#boss-name');
    this.bossHpTextEl = queryRequired<HTMLSpanElement>(this.bossBannerEl, '#boss-hp-text');
    this.bossHpFillEl = queryRequired<HTMLDivElement>(this.bossBannerEl, '#boss-hp-fill');

    this.alertStackEl = document.createElement('div');
    this.alertStackEl.className = 'alert-stack';
    document.body.appendChild(this.alertStackEl);

    this.dockPanelEl = document.createElement('div');
    this.dockPanelEl.className = 'dock-panel hidden';
    this.dockPanelEl.innerHTML = `
      <div class="dock-header">
        <span class="dock-icon">⬡</span>
        <div class="dock-name" id="dock-name">—</div>
      </div>
      <div class="dock-metrics">
        <span id="dock-dist" class="dock-metric">Dist. —</span>
        <span id="dock-speed" class="dock-metric">V. rel. —</span>
      </div>
      <div class="dock-tip" id="dock-tip">Maintenez Shift pour égaliser la vitesse</div>
      <button id="btn-dock-action" class="dock-action-btn" type="button">[E] S’arrimer</button>
    `;
    document.body.appendChild(this.dockPanelEl);

    this.dockNameEl = queryRequired<HTMLDivElement>(this.dockPanelEl, '#dock-name');
    this.dockDistEl = queryRequired<HTMLSpanElement>(this.dockPanelEl, '#dock-dist');
    this.dockSpeedEl = queryRequired<HTMLSpanElement>(this.dockPanelEl, '#dock-speed');
    this.dockTipEl = queryRequired<HTMLDivElement>(this.dockPanelEl, '#dock-tip');
    this.dockBtnEl = queryRequired<HTMLButtonElement>(this.dockPanelEl, '#btn-dock-action');
    this.dockBtnEl.addEventListener('click', () => {
      callbacks.onDockClick();
      this.dockBtnEl.blur();
    });
  }

  public sync(game: GameState): void {
    this.syncBossBanner(game);
    this.syncAlerts(game);
    this.syncDockPanel(game);
  }

  public dispose(): void {
    this.bossBannerEl.remove();
    this.alertStackEl.remove();
    this.dockPanelEl.remove();
    this.alertEls.clear();
  }

  private syncBossBanner(game: GameState): void {
    const px = game.player.position.x;
    const py = game.player.position.y;
    const targetId = game.activeContract?.targetEnemyId;

    let closestBoss: GameState['enemies'][number] | null = null;
    let closestDist = Infinity;

    for (let i = 0; i < game.enemies.length; i++) {
      const enemy = game.enemies[i];
      if (enemy.type !== 'boss' || enemy.hp <= 0) continue;
      const dist = Math.hypot(enemy.position.x - px, enemy.position.y - py);
      if (dist <= 1800 || (targetId && enemy.id === targetId)) {
        if (dist < closestDist) {
          closestDist = dist;
          closestBoss = enemy;
        }
      }
    }

    if (!closestBoss) {
      this.bossBannerEl.classList.add('hidden');
      return;
    }

    this.bossBannerEl.classList.remove('hidden');
    setTextIfChanged(this.bossNameEl, closestBoss.name ?? 'Léviathan Pirate');
    const maxHp = Math.max(1, closestBoss.maxHp);
    const pct = Math.max(0, Math.min(100, (closestBoss.hp / maxHp) * 100));
    setTextIfChanged(
      this.bossHpTextEl,
      `${Math.ceil(closestBoss.hp)} / ${Math.round(closestBoss.maxHp)}`,
    );
    setWidthIfChanged(this.bossHpFillEl, `${pct}%`);
  }

  private syncAlerts(game: GameState): void {
    const activeAlertIds = new Set<number>();
    for (let i = 0; i < game.alerts.length; i++) {
      const a = game.alerts[i];
      activeAlertIds.add(a.id);
      let el = this.alertEls.get(a.id);
      if (!el) {
        el = document.createElement('div');
        el.className = `alert-toast tone-${a.tone}`;
        el.textContent = a.message;
        this.alertEls.set(a.id, el);
        this.alertStackEl.appendChild(el);
      }
      const fade = a.age > a.duration - 0.8 ? Math.max(0, (a.duration - a.age) / 0.8) : 1;
      const opacityStr = fade.toFixed(3);
      if (el.style.opacity !== opacityStr) {
        el.style.opacity = opacityStr;
      }
    }
    for (const [id, el] of this.alertEls.entries()) {
      if (!activeAlertIds.has(id)) {
        el.remove();
        this.alertEls.delete(id);
      }
    }
  }

  private syncDockPanel(game: GameState): void {
    const dock = game.dockingStatus;
    if (!dock || game.shopOpen) {
      this.dockPanelEl.classList.add('hidden');
      return;
    }

    this.dockPanelEl.classList.remove('hidden');
    setTextIfChanged(this.dockNameEl, dock.station.name);
    setTextIfChanged(
      this.dockDistEl,
      `Dist. ${Math.round(dock.distance)} / ${Math.round(dock.maxDistance)} u`,
    );
    const distClass = `dock-metric ${dock.distanceOk ? 'ok' : 'warn'}`;
    if (this.dockDistEl.className !== distClass) {
      this.dockDistEl.className = distClass;
    }

    setTextIfChanged(
      this.dockSpeedEl,
      `V. rel. ${Math.round(dock.relSpeed)} / ${Math.round(dock.maxRelSpeed)} u/s`,
    );
    const speedClass = `dock-metric ${dock.speedOk ? 'ok' : 'warn'}`;
    if (this.dockSpeedEl.className !== speedClass) {
      this.dockSpeedEl.className = speedClass;
    }

    this.dockPanelEl.classList.toggle('ready', dock.canDock);
    if (dock.canDock) {
      setTextIfChanged(
        this.dockTipEl,
        'Conditions remplies — appuyez sur E pour ouvrir le magasin',
      );
      this.dockBtnEl.classList.remove('hidden');
    } else {
      this.dockBtnEl.classList.add('hidden');
      if (!dock.distanceOk && !dock.speedOk) {
        setTextIfChanged(this.dockTipEl, 'Approchez-vous et maintenez Shift pour freiner');
      } else if (!dock.distanceOk) {
        setTextIfChanged(this.dockTipEl, 'Approchez-vous encore du port d’arrimage');
      } else {
        setTextIfChanged(this.dockTipEl, 'Vitesse relative trop élevée — maintenez Shift');
      }
    }
  }
}
