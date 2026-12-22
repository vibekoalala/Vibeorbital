import { WEAPON_ORDER, WEAPONS } from '../game/catalog';
import type { GameState, WeaponId } from '../game/types';
import type { PredictedCollision } from '../simulation/prediction';

export interface HudStats {
  simTime: number;
  bodyCount: number;
  targetCount: number;
  suns: number;
  planets: number;
  moons: number;
  mergers: number;
  supernovas: number;
  respawnStatus: string;
  shipSpeed: number;
  collision: PredictedCollision | null;
}

export interface HudCallbacks {
  onTogglePause: () => boolean;
  onFrameGalaxy: () => void;
  onRecenterShip: () => void;
  onReset: () => void;
  onSpeedChange: (speed: number) => void;
  onTargetCountChange: (count: number) => void;
  onGravityChange: (G: number) => void;
  onBlackHoleMassScaleChange: (scale: number) => void;
  onPredictionDurationChange: (seconds: number) => void;
  onTrailOpacityChange: (opacity: number) => void;
  onSelectWeapon: (id: WeaponId) => void;
  onDockClick: () => void;
}

export interface HudInitialValues {
  speed: number;
  targetCount: number;
  G: number;
  blackHoleMassScale: number;
  predictionDuration: number;
  trailOpacity: number;
}

export class HudController {
  private readonly toggleBtn: HTMLButtonElement;
  private readonly debrisValEl: HTMLSpanElement;
  private readonly killsValEl: HTMLSpanElement;
  private readonly enemiesValEl: HTMLSpanElement;
  private readonly shipSpeedEl: HTMLSpanElement;
  private readonly collisionAlertEl: HTMLDivElement;

  private readonly timeEl: HTMLSpanElement;
  private readonly objectsEl: HTMLSpanElement;
  private readonly sunsEl: HTMLSpanElement;
  private readonly planetsEl: HTMLSpanElement;
  private readonly moonsEl: HTMLSpanElement;
  private readonly collisionsEl: HTMLSpanElement;
  private readonly respawnEl: HTMLSpanElement;

  private readonly hotbarBtns = new Map<WeaponId, HTMLButtonElement>();
  private readonly alertStackEl: HTMLDivElement;
  private readonly dockPanelEl: HTMLDivElement;
  private readonly dockNameEl: HTMLDivElement;
  private readonly dockDistEl: HTMLSpanElement;
  private readonly dockSpeedEl: HTMLSpanElement;
  private readonly dockTipEl: HTMLDivElement;
  private readonly dockBtnEl: HTMLButtonElement;

  constructor(initial: HudInitialValues, callbacks: HudCallbacks) {
    // Top-left Player + collapsible Simulation panel
    const panel = document.createElement('aside');
    panel.className = 'hud control-panel';
    panel.innerHTML = `
      <div class="hud-header">
        <div>
          <div class="hud-title">Vibeorbital</div>
          <div class="hud-subtitle">Exploration &amp; Combat Orbital</div>
        </div>
        <span class="invincible-badge">INVINCIBLE · TEST</span>
      </div>

      <div class="currency-banner">
        <span class="debris-diamond">◆</span>
        <span id="hud-debris" class="currency-value">0</span>
        <span class="currency-label">Débris</span>
      </div>

      <div class="hud-stats">
        <span class="label">Éliminations</span><span id="hud-kills">0</span>
        <span class="label">Ennemis actifs</span><span id="hud-enemies">0</span>
        <span class="label">Vitesse vaisseau</span><span id="hud-ship-speed">0 u/s</span>
      </div>

      <div class="collision-alert hidden" id="hud-collision-alert"></div>

      <div class="hud-controls">
        <button id="btn-toggle" type="button">Pause</button>
        <button id="btn-ship" type="button">Vaisseau</button>
        <button id="btn-frame" type="button">Galaxie</button>
        <button id="btn-reset" type="button">Reset</button>
      </div>

      <button id="btn-sim-drawer" class="drawer-toggle" type="button">
        <span>Simulation N-corps</span><span id="sim-drawer-icon">+</span>
      </button>

      <div class="hud-body collapsed" id="hud-sim-body">
        <div class="hud-stats">
          <span class="label">Temps sim.</span><span id="stat-time">0.0 s</span>
          <span class="label">Objets</span><span id="stat-objects">0 / 0</span>
          <span class="label">Soleils</span><span id="stat-suns">0</span>
          <span class="label">Planètes</span><span id="stat-planets">0</span>
          <span class="label">Lunes</span><span id="stat-moons">0</span>
          <span class="label">Collisions</span><span id="stat-collisions">0 • 0</span>
          <span class="label">Régénération</span><span id="stat-respawn">Stable</span>
        </div>

        <div class="hud-divider"></div>

        <label class="hud-slider">
          <span class="hud-slider-row"><span>Vitesse du temps</span><span id="val-speed">${initial.speed.toFixed(2)}×</span></span>
          <input id="slider-speed" type="range" min="0.05" max="6" step="0.05" value="${initial.speed}" />
        </label>

        <label class="hud-slider">
          <span class="hud-slider-row"><span>Objets cible</span><span id="val-target">${initial.targetCount}</span></span>
          <input id="slider-target" type="range" min="40" max="500" step="5" value="${initial.targetCount}" />
        </label>

        <label class="hud-slider">
          <span class="hud-slider-row"><span>Constante G</span><span id="val-g">${Math.round(initial.G)}</span></span>
          <input id="slider-g" type="range" min="300" max="2500" step="25" value="${initial.G}" />
        </label>

        <label class="hud-slider">
          <span class="hud-slider-row"><span>Masse Trou Noir</span><span id="val-bh">${initial.blackHoleMassScale.toFixed(1)}×</span></span>
          <input id="slider-bh" type="range" min="0.3" max="3.0" step="0.1" value="${initial.blackHoleMassScale}" />
        </label>

        <label class="hud-slider">
          <span class="hud-slider-row"><span>Prédiction traj.</span><span id="val-pred">${initial.predictionDuration.toFixed(1)} s</span></span>
          <input id="slider-pred" type="range" min="1" max="12" step="0.5" value="${initial.predictionDuration}" />
        </label>

        <label class="hud-slider">
          <span class="hud-slider-row"><span>Traînées</span><span id="val-trails">${Math.round(initial.trailOpacity * 100)}%</span></span>
          <input id="slider-trails" type="range" min="0" max="100" step="5" value="${Math.round(initial.trailOpacity * 100)}" />
        </label>
      </div>
    `;
    document.body.appendChild(panel);

    // Bottom-left Weapon hotbar
    const hotbar = document.createElement('div');
    hotbar.className = 'weapon-hotbar';
    for (let i = 0; i < WEAPON_ORDER.length; i++) {
      const id = WEAPON_ORDER[i];
      const spec = WEAPONS[id];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'hotbar-slot';
      const hex = `#${spec.color.toString(16).padStart(6, '0')}`;
      btn.innerHTML = `
        <span class="slot-key">${i + 1}</span>
        <span class="slot-dot" style="background:${hex}"></span>
        <span class="slot-name">${spec.name.split(' ')[0]}</span>
      `;
      btn.title = spec.name;
      btn.addEventListener('click', () => {
        btn.blur();
        callbacks.onSelectWeapon(id);
      });
      this.hotbarBtns.set(id, btn);
      hotbar.appendChild(btn);
    }
    document.body.appendChild(hotbar);

    // Top-center tactical alerts stack
    this.alertStackEl = document.createElement('div');
    this.alertStackEl.className = 'alert-stack';
    document.body.appendChild(this.alertStackEl);

    // Bottom-center live docking prompt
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

    // Controls hint bar
    const hint = document.createElement('div');
    hint.className = 'controls-hint';
    hint.textContent =
      'Z/S : Avancer/Reculer · Q/D : Latéral · Espace : Boost · Shift : Frein relatif · Souris + Clic : Orienter & Tirer · E : S’arrimer · 1–5 : Armes · Molette / G : Zoom / Galaxie · F : Recentrer · P : Pause';
    document.body.appendChild(hint);

    // Wire panel refs
    this.debrisValEl = panel.querySelector<HTMLSpanElement>('#hud-debris')!;
    this.killsValEl = panel.querySelector<HTMLSpanElement>('#hud-kills')!;
    this.enemiesValEl = panel.querySelector<HTMLSpanElement>('#hud-enemies')!;
    this.shipSpeedEl = panel.querySelector<HTMLSpanElement>('#hud-ship-speed')!;
    this.collisionAlertEl = panel.querySelector<HTMLDivElement>('#hud-collision-alert')!;

    this.toggleBtn = panel.querySelector<HTMLButtonElement>('#btn-toggle')!;
    const shipBtn = panel.querySelector<HTMLButtonElement>('#btn-ship')!;
    const frameBtn = panel.querySelector<HTMLButtonElement>('#btn-frame')!;
    const resetBtn = panel.querySelector<HTMLButtonElement>('#btn-reset')!;

    const drawerBtn = panel.querySelector<HTMLButtonElement>('#btn-sim-drawer')!;
    const drawerIcon = panel.querySelector<HTMLSpanElement>('#sim-drawer-icon')!;
    const simBody = panel.querySelector<HTMLDivElement>('#hud-sim-body')!;
    drawerBtn.addEventListener('click', () => {
      const collapsed = simBody.classList.toggle('collapsed');
      drawerIcon.textContent = collapsed ? '+' : '−';
      drawerBtn.blur();
    });

    this.timeEl = panel.querySelector<HTMLSpanElement>('#stat-time')!;
    this.objectsEl = panel.querySelector<HTMLSpanElement>('#stat-objects')!;
    this.sunsEl = panel.querySelector<HTMLSpanElement>('#stat-suns')!;
    this.planetsEl = panel.querySelector<HTMLSpanElement>('#stat-planets')!;
    this.moonsEl = panel.querySelector<HTMLSpanElement>('#stat-moons')!;
    this.collisionsEl = panel.querySelector<HTMLSpanElement>('#stat-collisions')!;
    this.respawnEl = panel.querySelector<HTMLSpanElement>('#stat-respawn')!;

    const bindSlider = (
      sliderId: string,
      valueId: string,
      formatter: (v: number) => string,
      handler: (v: number) => void,
    ) => {
      const slider = panel.querySelector<HTMLInputElement>(sliderId)!;
      const valEl = panel.querySelector<HTMLSpanElement>(valueId)!;
      slider.addEventListener('input', () => {
        const v = Number.parseFloat(slider.value);
        valEl.textContent = formatter(v);
        handler(v);
      });
      slider.addEventListener('change', () => slider.blur());
    };

    bindSlider('#slider-speed', '#val-speed', (v) => `${v.toFixed(2)}×`, callbacks.onSpeedChange);
    bindSlider('#slider-target', '#val-target', (v) => `${Math.round(v)}`, (v) => callbacks.onTargetCountChange(Math.round(v)));
    bindSlider('#slider-g', '#val-g', (v) => `${Math.round(v)}`, callbacks.onGravityChange);
    bindSlider('#slider-bh', '#val-bh', (v) => `${v.toFixed(1)}×`, callbacks.onBlackHoleMassScaleChange);
    bindSlider('#slider-pred', '#val-pred', (v) => `${v.toFixed(1)} s`, callbacks.onPredictionDurationChange);
    bindSlider('#slider-trails', '#val-trails', (v) => `${Math.round(v)}%`, (v) => callbacks.onTrailOpacityChange(v / 100));

    this.toggleBtn.addEventListener('click', () => {
      const paused = callbacks.onTogglePause();
      this.setPaused(paused);
      this.toggleBtn.blur();
    });
    shipBtn.addEventListener('click', () => {
      callbacks.onRecenterShip();
      shipBtn.blur();
    });
    frameBtn.addEventListener('click', () => {
      callbacks.onFrameGalaxy();
      frameBtn.blur();
    });
    resetBtn.addEventListener('click', () => {
      callbacks.onReset();
      resetBtn.blur();
    });

    this.dockNameEl = this.dockPanelEl.querySelector<HTMLDivElement>('#dock-name')!;
    this.dockDistEl = this.dockPanelEl.querySelector<HTMLSpanElement>('#dock-dist')!;
    this.dockSpeedEl = this.dockPanelEl.querySelector<HTMLSpanElement>('#dock-speed')!;
    this.dockTipEl = this.dockPanelEl.querySelector<HTMLDivElement>('#dock-tip')!;
    this.dockBtnEl = this.dockPanelEl.querySelector<HTMLButtonElement>('#btn-dock-action')!;
    this.dockBtnEl.addEventListener('click', () => {
      callbacks.onDockClick();
      this.dockBtnEl.blur();
    });
  }

  public setPaused(paused: boolean): void {
    this.toggleBtn.textContent = paused ? 'Reprendre' : 'Pause';
    this.toggleBtn.classList.toggle('btn-active', paused);
  }

  public updateStats(stats: HudStats, game: GameState): void {
    this.debrisValEl.textContent = `${Math.floor(game.player.debris)}`;
    this.killsValEl.textContent = `${game.player.totalKills}`;
    this.enemiesValEl.textContent = `${game.enemies.length}`;
    this.shipSpeedEl.textContent = `${Math.round(stats.shipSpeed)} u/s`;

    if (stats.collision) {
      this.collisionAlertEl.classList.remove('hidden');
      this.collisionAlertEl.textContent = `Impact prévu : ${stats.collision.colliderName} dans ${stats.collision.timeToImpact.toFixed(1)} s`;
    } else {
      this.collisionAlertEl.classList.add('hidden');
    }

    this.timeEl.textContent = `${stats.simTime.toFixed(1)} s`;
    this.objectsEl.textContent = `${stats.bodyCount} / ${stats.targetCount}`;
    this.sunsEl.textContent = `${stats.suns}`;
    this.planetsEl.textContent = `${stats.planets}`;
    this.moonsEl.textContent = `${stats.moons}`;
    this.collisionsEl.textContent = `${stats.mergers} fus. • ${stats.supernovas} sn.`;
    this.respawnEl.textContent = stats.respawnStatus;
  }

  public updateGameHud(game: GameState): void {
    this.debrisValEl.textContent = `${Math.floor(game.player.debris)}`;
    this.killsValEl.textContent = `${game.player.totalKills}`;
    this.enemiesValEl.textContent = `${game.enemies.length}`;

    // Weapon hotbar
    for (let i = 0; i < WEAPON_ORDER.length; i++) {
      const id = WEAPON_ORDER[i];
      const btn = this.hotbarBtns.get(id);
      if (!btn) continue;
      const owned = game.player.ownedWeapons.includes(id);
      const equipped = game.player.equippedWeapon === id;
      btn.classList.toggle('is-owned', owned);
      btn.classList.toggle('is-equipped', equipped);
      btn.disabled = !owned;
    }

    // Alerts stack
    this.alertStackEl.innerHTML = '';
    for (let i = 0; i < game.alerts.length; i++) {
      const a = game.alerts[i];
      const el = document.createElement('div');
      el.className = `alert-toast tone-${a.tone}`;
      const fade = a.age > a.duration - 0.8 ? Math.max(0, (a.duration - a.age) / 0.8) : 1;
      el.style.opacity = `${fade}`;
      el.textContent = a.message;
      this.alertStackEl.appendChild(el);
    }

    // Docking prompt
    const dock = game.dockingStatus;
    if (!dock || game.shopOpen) {
      this.dockPanelEl.classList.add('hidden');
      return;
    }

    this.dockPanelEl.classList.remove('hidden');
    this.dockNameEl.textContent = dock.station.name;
    this.dockDistEl.textContent = `Dist. ${Math.round(dock.distance)} / ${Math.round(dock.maxDistance)} u`;
    this.dockDistEl.className = `dock-metric ${dock.distanceOk ? 'ok' : 'warn'}`;
    this.dockSpeedEl.textContent = `V. rel. ${Math.round(dock.relSpeed)} / ${Math.round(dock.maxRelSpeed)} u/s`;
    this.dockSpeedEl.className = `dock-metric ${dock.speedOk ? 'ok' : 'warn'}`;

    this.dockPanelEl.classList.toggle('ready', dock.canDock);
    if (dock.canDock) {
      this.dockTipEl.textContent = 'Conditions remplies — appuyez sur E pour ouvrir le magasin';
      this.dockBtnEl.classList.remove('hidden');
    } else {
      this.dockBtnEl.classList.add('hidden');
      if (!dock.distanceOk && !dock.speedOk) {
        this.dockTipEl.textContent = 'Approchez-vous et maintenez Shift pour freiner';
      } else if (!dock.distanceOk) {
        this.dockTipEl.textContent = 'Approchez-vous encore du port d’arrimage';
      } else {
        this.dockTipEl.textContent = 'Vitesse relative trop élevée — maintenez Shift';
      }
    }
  }
}
