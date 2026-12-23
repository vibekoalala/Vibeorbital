import {
  getEmpStats,
  getWarpStats,
  WEAPON_ORDER,
  WEAPONS,
} from '../game/catalog';
import { getComboMultiplier } from '../game/progression';
import { PERKS } from '../game/roguelite';
import type { GameState, PerkId, WeaponId } from '../game/types';
import type { CelestialBody } from '../simulation/body';
import type { PredictedCollision } from '../simulation/prediction';
import { formatInt, formatMultiplier } from './format';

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
  onToggleInvincible: () => void;
  onToggleMute: () => boolean;
  onTriggerWarp: () => void;
  onTriggerEmp: () => void;
  onAbandonContract: () => void;
  onSpeedChange: (speed: number) => void;
  onTargetCountChange: (count: number) => void;
  onGravityChange: (G: number) => void;
  onBlackHoleMassScaleChange: (scale: number) => void;
  onTrailOpacityChange: (opacity: number) => void;
  onSelectWeapon: (id: WeaponId) => void;
  onDockClick: () => void;
  onOpenHome: () => void;
}

export interface HudInitialValues {
  speed: number;
  targetCount: number;
  G: number;
  blackHoleMassScale: number;
  trailOpacity: number;
  muted?: boolean;
}

export class HudController {
  private readonly toggleBtn: HTMLButtonElement;
  private readonly modeBadgeBtn: HTMLButtonElement;
  private readonly muteBtn: HTMLButtonElement;

  private readonly debrisValEl: HTMLSpanElement;
  private readonly scoreValEl: HTMLSpanElement;
  private readonly comboPillEl: HTMLSpanElement;
  private readonly levelEl: HTMLSpanElement;
  private readonly threatEl: HTMLSpanElement;
  private readonly xpValEl: HTMLSpanElement;
  private readonly xpFillEl: HTMLDivElement;
  private readonly perksStripEl: HTMLDivElement;
  private lastPerksKey = '';

  private readonly hullValEl: HTMLSpanElement;
  private readonly hullFillEl: HTMLDivElement;
  private readonly shieldValEl: HTMLSpanElement;
  private readonly shieldFillEl: HTMLDivElement;
  private readonly energyValEl: HTMLSpanElement;
  private readonly energyFillEl: HTMLDivElement;
  private readonly energyBadgeEl: HTMLSpanElement;

  private readonly systemsValEl: HTMLSpanElement;
  private readonly orbitalValEl: HTMLSpanElement;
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

  private readonly contractCardEl: HTMLDivElement;
  private readonly contractTitleEl: HTMLSpanElement;
  private readonly contractRewardEl: HTMLSpanElement;
  private readonly contractDescEl: HTMLDivElement;
  private readonly contractProgressWrapEl: HTMLDivElement;
  private readonly contractProgressFillEl: HTMLDivElement;
  private readonly contractProgressTextEl: HTMLSpanElement;

  private readonly bossBannerEl: HTMLDivElement;
  private readonly bossNameEl: HTMLSpanElement;
  private readonly bossHpTextEl: HTMLSpanElement;
  private readonly bossHpFillEl: HTMLDivElement;

  private readonly warpBtn: HTMLButtonElement;
  private readonly warpStatusEl: HTMLSpanElement;
  private readonly empBtn: HTMLButtonElement;
  private readonly empStatusEl: HTMLSpanElement;

  private readonly hotbarBtns = new Map<WeaponId, HTMLButtonElement>();
  private readonly alertStackEl: HTMLDivElement;
  private readonly alertEls = new Map<number, HTMLDivElement>();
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
        <div class="hud-header-actions">
          <button id="btn-mode-badge" class="mode-badge" type="button">SURVIE [I]</button>
          <button id="btn-mute" class="mute-btn" type="button" title="Audio [M]">🔊</button>
        </div>
      </div>

      <div class="currency-banner">
        <span class="debris-diamond">◆</span>
        <span id="hud-debris" class="currency-value">0</span>
        <span class="currency-label">Débris</span>
      </div>

      <div class="score-banner">
        <span class="score-label">Score</span>
        <span id="hud-score" class="score-value">0</span>
        <span id="hud-combo" class="combo-pill hidden">Combo ×1.25</span>
      </div>

      <div class="xp-banner">
        <div class="xp-banner-head">
          <span id="hud-level" class="xp-level">Niv. 1</span>
          <span id="hud-threat" class="xp-threat">Menace ×1.0</span>
          <span id="hud-xp-val" class="xp-val">0 / 100</span>
        </div>
        <div class="xp-track">
          <div id="hud-xp-fill" class="xp-fill" style="width: 0%"></div>
        </div>
      </div>

      <div class="vital-bars">
        <div class="vital-row">
          <div class="vital-label-row">
            <span class="vital-name">Coque</span>
            <span id="hud-hull-val" class="vital-value">100 / 100</span>
          </div>
          <div class="vital-track">
            <div id="hud-hull-fill" class="vital-fill vital-hull" style="width: 100%"></div>
          </div>
        </div>

        <div class="vital-row">
          <div class="vital-label-row">
            <span class="vital-name">Bouclier</span>
            <span id="hud-shield-val" class="vital-value">80 / 80</span>
          </div>
          <div class="vital-track">
            <div id="hud-shield-fill" class="vital-fill vital-shield" style="width: 100%"></div>
          </div>
        </div>

        <div class="vital-row">
          <div class="vital-label-row">
            <span class="vital-name">Énergie</span>
            <span id="hud-energy-badge" class="vital-badge hidden"></span>
            <span id="hud-energy-val" class="vital-value">100 / 100</span>
          </div>
          <div class="vital-track">
            <div id="hud-energy-fill" class="vital-fill vital-energy" style="width: 100%"></div>
          </div>
        </div>
      </div>

      <div id="hud-perks-strip" class="perks-strip hidden"></div>

      <div class="hud-stats">
        <span class="label">Systèmes</span><span id="hud-systems">0 / 0</span>
        <span class="label">Orbite</span><span id="hud-orbital">Transit galactique</span>
        <span class="label">Éliminations</span><span id="hud-kills">0</span>
        <span class="label">Ennemis actifs</span><span id="hud-enemies">0</span>
        <span class="label">Vitesse vaisseau</span><span id="hud-ship-speed">0 u/s</span>
      </div>

      <div class="collision-alert hidden" id="hud-collision-alert"></div>

      <div class="hud-controls">
        <button id="btn-home" type="button">Menu</button>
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
          <span class="hud-slider-row"><span>Traînées</span><span id="val-trails">${Math.round(initial.trailOpacity * 100)}%</span></span>
          <input id="slider-trails" type="range" min="0" max="100" step="5" value="${Math.round(initial.trailOpacity * 100)}" />
        </label>
      </div>

      <div class="contract-hud-card hidden" id="hud-contract-card">
        <div class="contract-hud-head">
          <span class="contract-hud-title" id="hud-contract-title">Contrat</span>
          <span class="contract-hud-reward" id="hud-contract-reward">+0 ◆</span>
          <button id="btn-abandon-contract" class="contract-abandon-btn" type="button" title="Abandonner le contrat">✕</button>
        </div>
        <div class="contract-hud-desc" id="hud-contract-desc"></div>
        <div class="contract-progress-wrap hidden" id="hud-contract-progress-wrap">
          <div class="contract-progress-track">
            <div class="contract-progress-fill" id="hud-contract-progress-fill"></div>
          </div>
          <span class="contract-progress-text" id="hud-contract-progress-text">0%</span>
        </div>
      </div>
    `;
    document.body.appendChild(panel);

    // Top-center Boss HP banner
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

    // Bottom-left Ability bar (above weapon hotbar)
    const abilityBar = document.createElement('div');
    abilityBar.className = 'ability-bar';
    abilityBar.innerHTML = `
      <button id="btn-ability-warp" class="ability-btn" type="button">
        <span class="ability-key">[X]</span>
        <span class="ability-name">Saut Warp</span>
        <span class="ability-status" id="ability-warp-status">Prêt</span>
      </button>
      <button id="btn-ability-emp" class="ability-btn" type="button">
        <span class="ability-key">[C]</span>
        <span class="ability-name">Nova IEM</span>
        <span class="ability-status" id="ability-emp-status">Prêt</span>
      </button>
    `;
    document.body.appendChild(abilityBar);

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
        <span class="slot-name">${spec.shortName}</span>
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
      'ZQSD : Vol · Espace : Boost · Shift : Frein · Clic : Tir · 1–6 : Armes · E : Arrimage · X: Warp · C: IEM · Tab: Radar · I: Mode · M: Son · F/G/P : Caméra/Pause';
    document.body.appendChild(hint);

    // Wire panel refs
    this.modeBadgeBtn = panel.querySelector<HTMLButtonElement>('#btn-mode-badge')!;
    this.muteBtn = panel.querySelector<HTMLButtonElement>('#btn-mute')!;
    this.debrisValEl = panel.querySelector<HTMLSpanElement>('#hud-debris')!;
    this.scoreValEl = panel.querySelector<HTMLSpanElement>('#hud-score')!;
    this.comboPillEl = panel.querySelector<HTMLSpanElement>('#hud-combo')!;
    this.levelEl = panel.querySelector<HTMLSpanElement>('#hud-level')!;
    this.threatEl = panel.querySelector<HTMLSpanElement>('#hud-threat')!;
    this.xpValEl = panel.querySelector<HTMLSpanElement>('#hud-xp-val')!;
    this.xpFillEl = panel.querySelector<HTMLDivElement>('#hud-xp-fill')!;
    this.perksStripEl = panel.querySelector<HTMLDivElement>('#hud-perks-strip')!;

    this.hullValEl = panel.querySelector<HTMLSpanElement>('#hud-hull-val')!;
    this.hullFillEl = panel.querySelector<HTMLDivElement>('#hud-hull-fill')!;
    this.shieldValEl = panel.querySelector<HTMLSpanElement>('#hud-shield-val')!;
    this.shieldFillEl = panel.querySelector<HTMLDivElement>('#hud-shield-fill')!;
    this.energyValEl = panel.querySelector<HTMLSpanElement>('#hud-energy-val')!;
    this.energyFillEl = panel.querySelector<HTMLDivElement>('#hud-energy-fill')!;
    this.energyBadgeEl = panel.querySelector<HTMLSpanElement>('#hud-energy-badge')!;

    this.systemsValEl = panel.querySelector<HTMLSpanElement>('#hud-systems')!;
    this.orbitalValEl = panel.querySelector<HTMLSpanElement>('#hud-orbital')!;
    this.killsValEl = panel.querySelector<HTMLSpanElement>('#hud-kills')!;
    this.enemiesValEl = panel.querySelector<HTMLSpanElement>('#hud-enemies')!;
    this.shipSpeedEl = panel.querySelector<HTMLSpanElement>('#hud-ship-speed')!;
    this.collisionAlertEl = panel.querySelector<HTMLDivElement>('#hud-collision-alert')!;

    const homeBtn = panel.querySelector<HTMLButtonElement>('#btn-home')!;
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

    this.contractCardEl = panel.querySelector<HTMLDivElement>('#hud-contract-card')!;
    this.contractTitleEl = panel.querySelector<HTMLSpanElement>('#hud-contract-title')!;
    this.contractRewardEl = panel.querySelector<HTMLSpanElement>('#hud-contract-reward')!;
    this.contractDescEl = panel.querySelector<HTMLDivElement>('#hud-contract-desc')!;
    this.contractProgressWrapEl = panel.querySelector<HTMLDivElement>('#hud-contract-progress-wrap')!;
    this.contractProgressFillEl = panel.querySelector<HTMLDivElement>('#hud-contract-progress-fill')!;
    this.contractProgressTextEl = panel.querySelector<HTMLSpanElement>('#hud-contract-progress-text')!;
    const abandonBtn = panel.querySelector<HTMLButtonElement>('#btn-abandon-contract')!;

    this.bossNameEl = this.bossBannerEl.querySelector<HTMLSpanElement>('#boss-name')!;
    this.bossHpTextEl = this.bossBannerEl.querySelector<HTMLSpanElement>('#boss-hp-text')!;
    this.bossHpFillEl = this.bossBannerEl.querySelector<HTMLDivElement>('#boss-hp-fill')!;

    this.warpBtn = abilityBar.querySelector<HTMLButtonElement>('#btn-ability-warp')!;
    this.warpStatusEl = abilityBar.querySelector<HTMLSpanElement>('#ability-warp-status')!;
    this.empBtn = abilityBar.querySelector<HTMLButtonElement>('#btn-ability-emp')!;
    this.empStatusEl = abilityBar.querySelector<HTMLSpanElement>('#ability-emp-status')!;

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
    bindSlider('#slider-trails', '#val-trails', (v) => `${Math.round(v)}%`, (v) => callbacks.onTrailOpacityChange(v / 100));

    this.modeBadgeBtn.addEventListener('click', () => {
      callbacks.onToggleInvincible();
      this.modeBadgeBtn.blur();
    });
    this.muteBtn.addEventListener('click', () => {
      const muted = callbacks.onToggleMute();
      this.setMuted(muted);
      this.muteBtn.blur();
    });

    homeBtn.addEventListener('click', () => {
      callbacks.onOpenHome();
      homeBtn.blur();
    });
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

    abandonBtn.addEventListener('click', () => {
      callbacks.onAbandonContract();
      abandonBtn.blur();
    });

    this.warpBtn.addEventListener('click', () => {
      callbacks.onTriggerWarp();
      this.warpBtn.blur();
    });
    this.empBtn.addEventListener('click', () => {
      callbacks.onTriggerEmp();
      this.empBtn.blur();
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

    this.setMuted(Boolean(initial.muted));
  }

  public setPaused(paused: boolean): void {
    this.toggleBtn.textContent = paused ? 'Reprendre' : 'Pause';
    this.toggleBtn.classList.toggle('btn-active', paused);
  }

  public setMuted(muted: boolean): void {
    this.muteBtn.textContent = muted ? '🔇' : '🔊';
    this.muteBtn.classList.toggle('is-muted', muted);
  }

  public updateStats(stats: HudStats, game: GameState): void {
    this.debrisValEl.textContent = `${Math.floor(game.player.debris)}`;
    this.systemsValEl.textContent = `${game.discoveredSystems.size} / ${game.totalSystemsCount}`;
    this.orbitalValEl.textContent = game.orbitalStatusLabel;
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

  public updateGameHud(game: GameState, _bodies?: CelestialBody[]): void {
    const player = game.player;

    // Mode badge
    this.modeBadgeBtn.textContent = player.invincible ? 'INVINCIBLE [I]' : 'SURVIE [I]';
    this.modeBadgeBtn.classList.toggle('is-invincible', player.invincible);
    this.modeBadgeBtn.classList.toggle('is-survival', !player.invincible);

    // Debris, score & combo
    this.debrisValEl.textContent = `${Math.floor(player.debris)}`;
    this.scoreValEl.textContent = formatInt(player.score);
    if (player.comboCount >= 2) {
      const comboMul = getComboMultiplier(player.comboCount);
      this.comboPillEl.textContent = `Combo ×${formatMultiplier(comboMul)}`;
      this.comboPillEl.classList.remove('hidden');
    } else {
      this.comboPillEl.classList.add('hidden');
    }

    // Level, threat & XP bar
    const xpReq = Math.max(1, player.xpToNextLevel);
    const xpPct = Math.max(0, Math.min(100, (player.xp / xpReq) * 100));
    this.levelEl.textContent = `Niv. ${player.level}`;
    this.threatEl.textContent = `Menace ×${game.threatLevel.toFixed(1)}`;
    this.xpValEl.textContent = `${Math.floor(player.xp)} / ${player.xpToNextLevel}`;
    this.xpFillEl.style.width = `${xpPct.toFixed(1)}%`;

    // Perks strip
    this.updatePerksStrip(game);

    // Vital bars
    const maxHull = Math.max(1, player.maxHull);
    const hullPct = Math.max(0, Math.min(100, (player.hull / maxHull) * 100));
    this.hullValEl.textContent = `${Math.max(0, Math.ceil(player.hull))} / ${Math.round(player.maxHull)}`;
    this.hullFillEl.style.width = `${hullPct}%`;
    this.hullFillEl.classList.toggle('is-low', hullPct < 35);

    const maxShield = Math.max(1, player.maxShield);
    const shieldPct = Math.max(0, Math.min(100, (player.shield / maxShield) * 100));
    const isOverShield = player.shield > player.maxShield + 0.5;
    this.shieldValEl.textContent = `${Math.max(0, Math.ceil(player.shield))} / ${Math.round(player.maxShield)}`;
    this.shieldFillEl.style.width = `${shieldPct}%`;
    this.shieldFillEl.classList.toggle('is-overshield', isOverShield);

    const maxEnergy = Math.max(1, player.maxEnergy);
    const energyPct = Math.max(0, Math.min(100, (player.energy / maxEnergy) * 100));
    this.energyValEl.textContent = `${Math.max(0, Math.floor(player.energy))} / ${Math.round(player.maxEnergy)}`;
    this.energyFillEl.style.width = `${energyPct}%`;
    if (player.overdriveTimer > 0) {
      this.energyBadgeEl.textContent = '🔥 Surcharge';
      this.energyBadgeEl.classList.remove('hidden');
    } else if (player.solarScoopActive) {
      this.energyBadgeEl.textContent = '⚡ Écope Solaire';
      this.energyBadgeEl.classList.remove('hidden');
    } else {
      this.energyBadgeEl.classList.add('hidden');
    }

    // Stats grid counters
    this.systemsValEl.textContent = `${game.discoveredSystems.size} / ${game.totalSystemsCount}`;
    this.orbitalValEl.textContent = game.orbitalStatusLabel;
    this.killsValEl.textContent = `${player.totalKills}`;
    this.enemiesValEl.textContent = `${game.enemies.length}`;

    // Active contract card
    this.updateContractCard(game);

    // Boss banner
    this.updateBossBanner(game);

    // Abilities
    const abilitiesFree = player.invincible || player.overdriveTimer > 0;
    const warpStats = getWarpStats(player);
    const empStats = getEmpStats(player);
    this.updateAbilityButton(
      this.warpBtn,
      this.warpStatusEl,
      warpStats.unlocked,
      player.warpCooldown,
      !abilitiesFree && player.energy < warpStats.energyCost,
    );
    this.updateAbilityButton(
      this.empBtn,
      this.empStatusEl,
      empStats.unlocked,
      player.empCooldown,
      !abilitiesFree && player.energy < empStats.energyCost,
    );

    // Weapon hotbar
    for (let i = 0; i < WEAPON_ORDER.length; i++) {
      const id = WEAPON_ORDER[i];
      const btn = this.hotbarBtns.get(id);
      if (!btn) continue;
      const owned = player.ownedWeapons.includes(id);
      const equipped = player.equippedWeapon === id;
      btn.classList.toggle('is-owned', owned);
      btn.classList.toggle('is-equipped', equipped);
      btn.disabled = !owned;
    }

    // Alerts stack (reconciled by id to avoid recreating DOM nodes each frame)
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

  private updatePerksStrip(game: GameState): void {
    const entries = Object.entries(game.player.perks) as Array<[PerkId, number | undefined]>;
    const active: Array<[PerkId, number]> = [];
    for (let i = 0; i < entries.length; i++) {
      const [id, stacks] = entries[i];
      if (stacks && stacks > 0) {
        active.push([id, stacks]);
      }
    }

    if (active.length === 0) {
      if (this.lastPerksKey !== '') {
        this.lastPerksKey = '';
        this.perksStripEl.innerHTML = '';
      }
      this.perksStripEl.classList.add('hidden');
      return;
    }

    const key = active.map(([id, stacks]) => `${id}:${stacks}`).join(',');
    this.perksStripEl.classList.remove('hidden');
    if (key === this.lastPerksKey) return;
    this.lastPerksKey = key;

    this.perksStripEl.innerHTML = '';
    for (let i = 0; i < active.length; i++) {
      const [id, stacks] = active[i];
      const spec = PERKS[id];
      if (!spec) continue;
      const chip = document.createElement('span');
      chip.className = 'perk-chip';
      chip.style.borderColor = spec.color;
      chip.title = `${spec.name} (Niv. ${stacks}) — ${spec.description}`;
      chip.textContent = stacks > 1 ? `${spec.icon}×${stacks}` : spec.icon;
      this.perksStripEl.appendChild(chip);
    }
  }

  private updateContractCard(game: GameState): void {
    const contract = game.activeContract;
    if (!contract) {
      this.contractCardEl.classList.add('hidden');
      return;
    }

    this.contractCardEl.classList.remove('hidden');
    this.contractTitleEl.textContent = contract.title;
    this.contractRewardEl.textContent = `+${contract.reward} ◆`;
    this.contractDescEl.textContent = contract.description;

    if (contract.type === 'stellar_scan') {
      const req = Math.max(0.01, contract.scanRequired);
      const pct = Math.max(0, Math.min(100, (contract.scanProgress / req) * 100));
      this.contractProgressWrapEl.classList.remove('hidden');
      this.contractProgressFillEl.style.width = `${pct}%`;
      this.contractProgressTextEl.textContent = `${Math.round(pct)}%`;
    } else {
      this.contractProgressWrapEl.classList.add('hidden');
    }
  }

  private updateBossBanner(game: GameState): void {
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
    this.bossNameEl.textContent = closestBoss.name ?? 'Léviathan Pirate';
    const maxHp = Math.max(1, closestBoss.maxHp);
    const pct = Math.max(0, Math.min(100, (closestBoss.hp / maxHp) * 100));
    this.bossHpTextEl.textContent = `${Math.ceil(closestBoss.hp)} / ${Math.round(closestBoss.maxHp)}`;
    this.bossHpFillEl.style.width = `${pct}%`;
  }

  private updateAbilityButton(
    btn: HTMLButtonElement,
    statusEl: HTMLSpanElement,
    unlocked: boolean,
    cooldown: number,
    lowEnergy: boolean,
  ): void {
    if (!unlocked) {
      statusEl.textContent = 'En station';
      btn.disabled = true;
      btn.title = 'Achetable en station orbitale';
      btn.classList.add('is-locked');
      btn.classList.remove('is-ready', 'is-cooldown', 'is-low-energy');
      return;
    }

    btn.disabled = false;
    btn.title = '';
    btn.classList.remove('is-locked');
    if (cooldown > 0) {
      statusEl.textContent = `${cooldown.toFixed(1)} s`;
      btn.classList.add('is-cooldown');
      btn.classList.remove('is-ready');
    } else {
      statusEl.textContent = 'Prêt';
      btn.classList.remove('is-cooldown');
      btn.classList.toggle('is-ready', !lowEnergy);
    }
    btn.classList.toggle('is-low-energy', lowEnergy);
  }
}
