import { MUSIC_MODE_META, type MusicMode } from '../audio/musicEngine';
import { getComboMultiplier } from '../game/progression';
import { PERKS } from '../game/rogueliteConfig';
import type { GameState, PerkId, WeaponId } from '../game/types';
import type { CelestialBody } from '../simulation/body';
import type { PredictedCollision } from '../simulation/prediction';
import { queryRequired, setTextIfChanged, setWidthIfChanged } from './dom';
import { formatInt, formatMultiplier } from './format';
import { isFullscreenActive, isFullscreenSupported, toggleFullscreen } from './fullscreen';
import { HudActionBars } from './hud/actionBars';
import { HudOverlays } from './hud/overlays';

export interface HudStats {
  shipSpeed: number;
  collision: PredictedCollision | null;
}

export interface HudCallbacks {
  onTogglePause: () => boolean;
  onFrameGalaxy: () => void;
  onRecenterShip: () => void;
  onReset: () => void;
  onToggleMute: () => boolean;
  onCycleMusic: () => MusicMode;
  onTogglePerf: () => boolean;
  onOpenDebug?: () => void;
  onTriggerWarp: () => void;
  onTriggerEmp: () => void;
  onAbandonContract: () => void;
  onSelectWeapon: (id: WeaponId) => void;
  onDockClick: () => void;
  onOpenHome: () => void;
}

export interface HudInitialValues {
  muted?: boolean;
  musicMode?: MusicMode;
}

export class HudController {
  private readonly panelEl: HTMLElement;
  private readonly hintEl: HTMLDivElement;
  private readonly saveToastEl: HTMLDivElement;
  private saveToastTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly actionBars: HudActionBars;
  private readonly overlays: HudOverlays;

  private readonly toggleBtn: HTMLButtonElement;
  private readonly muteBtn: HTMLButtonElement;
  private readonly musicBtn: HTMLButtonElement;
  private readonly fullscreenBtn: HTMLButtonElement;
  private readonly perfBtn: HTMLButtonElement;
  private readonly collapseBtn: HTMLButtonElement;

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

  private readonly contractCardEl: HTMLDivElement;
  private readonly contractTitleEl: HTMLSpanElement;
  private readonly contractRewardEl: HTMLSpanElement;
  private readonly contractDescEl: HTMLDivElement;
  private readonly contractProgressWrapEl: HTMLDivElement;
  private readonly contractProgressFillEl: HTMLDivElement;
  private readonly contractProgressTextEl: HTMLSpanElement;

  constructor(initial: HudInitialValues, callbacks: HudCallbacks) {
    this.panelEl = document.createElement('aside');
    this.panelEl.className = 'hud control-panel';
    this.panelEl.innerHTML = `
      <div class="hud-header">
        <div>
          <div class="hud-title">Vibeorbital</div>
          <div class="hud-subtitle">Exploration &amp; Combat Orbital</div>
        </div>
        <div class="hud-header-actions">
          <button id="btn-perf" class="mute-btn perf-toggle-btn" type="button" title="Performances [F3]" aria-pressed="false">📊</button>
          <button id="btn-music" class="mute-btn music-btn" type="button" title="Musique [N]">🎵A</button>
          <button id="btn-mute" class="mute-btn" type="button" title="Effets sonores [M]">🔊</button>
          <button id="btn-fullscreen" class="mute-btn fullscreen-btn hidden" type="button" title="Plein écran" aria-label="Plein écran" aria-pressed="false">⛶</button>
          <button id="btn-hud-collapse" class="mute-btn hud-collapse-btn" type="button" title="Afficher / Masquer les détails" aria-expanded="true">▾</button>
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
    document.body.appendChild(this.panelEl);

    this.actionBars = new HudActionBars({
      onTriggerWarp: callbacks.onTriggerWarp,
      onTriggerEmp: callbacks.onTriggerEmp,
      onSelectWeapon: callbacks.onSelectWeapon,
    });

    this.overlays = new HudOverlays({
      onDockClick: callbacks.onDockClick,
    });

    this.hintEl = document.createElement('div');
    this.hintEl.className = 'controls-hint';
    this.hintEl.textContent =
      'ZQSD : Vol · Espace : Boost · Shift : Frein · Clic : Tir · 1–6 : Armes · E : Arrimage · X: Warp · C: IEM · Tab: Radar · M: SFX · N: Musique · F3: Perf · F/G/P : Caméra/Pause';
    document.body.appendChild(this.hintEl);

    this.saveToastEl = document.createElement('div');
    this.saveToastEl.className = 'hud-save-toast';
    this.saveToastEl.setAttribute('role', 'status');
    this.saveToastEl.setAttribute('aria-live', 'polite');
    this.saveToastEl.textContent = '💾 Sauvegardé';
    document.body.appendChild(this.saveToastEl);

    this.perfBtn = queryRequired<HTMLButtonElement>(this.panelEl, '#btn-perf');
    this.musicBtn = queryRequired<HTMLButtonElement>(this.panelEl, '#btn-music');
    this.muteBtn = queryRequired<HTMLButtonElement>(this.panelEl, '#btn-mute');
    this.fullscreenBtn = queryRequired<HTMLButtonElement>(this.panelEl, '#btn-fullscreen');
    this.collapseBtn = queryRequired<HTMLButtonElement>(this.panelEl, '#btn-hud-collapse');
    this.debrisValEl = queryRequired<HTMLSpanElement>(this.panelEl, '#hud-debris');
    this.scoreValEl = queryRequired<HTMLSpanElement>(this.panelEl, '#hud-score');
    this.comboPillEl = queryRequired<HTMLSpanElement>(this.panelEl, '#hud-combo');
    this.levelEl = queryRequired<HTMLSpanElement>(this.panelEl, '#hud-level');
    this.threatEl = queryRequired<HTMLSpanElement>(this.panelEl, '#hud-threat');
    this.xpValEl = queryRequired<HTMLSpanElement>(this.panelEl, '#hud-xp-val');
    this.xpFillEl = queryRequired<HTMLDivElement>(this.panelEl, '#hud-xp-fill');
    this.perksStripEl = queryRequired<HTMLDivElement>(this.panelEl, '#hud-perks-strip');

    this.hullValEl = queryRequired<HTMLSpanElement>(this.panelEl, '#hud-hull-val');
    this.hullFillEl = queryRequired<HTMLDivElement>(this.panelEl, '#hud-hull-fill');
    this.shieldValEl = queryRequired<HTMLSpanElement>(this.panelEl, '#hud-shield-val');
    this.shieldFillEl = queryRequired<HTMLDivElement>(this.panelEl, '#hud-shield-fill');
    this.energyValEl = queryRequired<HTMLSpanElement>(this.panelEl, '#hud-energy-val');
    this.energyFillEl = queryRequired<HTMLDivElement>(this.panelEl, '#hud-energy-fill');
    this.energyBadgeEl = queryRequired<HTMLSpanElement>(this.panelEl, '#hud-energy-badge');

    this.systemsValEl = queryRequired<HTMLSpanElement>(this.panelEl, '#hud-systems');
    this.orbitalValEl = queryRequired<HTMLSpanElement>(this.panelEl, '#hud-orbital');
    this.killsValEl = queryRequired<HTMLSpanElement>(this.panelEl, '#hud-kills');
    this.enemiesValEl = queryRequired<HTMLSpanElement>(this.panelEl, '#hud-enemies');
    this.shipSpeedEl = queryRequired<HTMLSpanElement>(this.panelEl, '#hud-ship-speed');
    this.collisionAlertEl = queryRequired<HTMLDivElement>(this.panelEl, '#hud-collision-alert');

    const homeBtn = queryRequired<HTMLButtonElement>(this.panelEl, '#btn-home');
    this.toggleBtn = queryRequired<HTMLButtonElement>(this.panelEl, '#btn-toggle');
    const shipBtn = queryRequired<HTMLButtonElement>(this.panelEl, '#btn-ship');
    const frameBtn = queryRequired<HTMLButtonElement>(this.panelEl, '#btn-frame');
    const resetBtn = queryRequired<HTMLButtonElement>(this.panelEl, '#btn-reset');

    this.contractCardEl = queryRequired<HTMLDivElement>(this.panelEl, '#hud-contract-card');
    this.contractTitleEl = queryRequired<HTMLSpanElement>(this.panelEl, '#hud-contract-title');
    this.contractRewardEl = queryRequired<HTMLSpanElement>(this.panelEl, '#hud-contract-reward');
    this.contractDescEl = queryRequired<HTMLDivElement>(this.panelEl, '#hud-contract-desc');
    this.contractProgressWrapEl = queryRequired<HTMLDivElement>(
      this.panelEl,
      '#hud-contract-progress-wrap',
    );
    this.contractProgressFillEl = queryRequired<HTMLDivElement>(
      this.panelEl,
      '#hud-contract-progress-fill',
    );
    this.contractProgressTextEl = queryRequired<HTMLSpanElement>(
      this.panelEl,
      '#hud-contract-progress-text',
    );
    const abandonBtn = queryRequired<HTMLButtonElement>(this.panelEl, '#btn-abandon-contract');

    this.perfBtn.addEventListener('click', () => {
      const visible = callbacks.onTogglePerf();
      this.setPerfVisible(visible);
      this.perfBtn.blur();
    });
    this.perfBtn.addEventListener('dblclick', () => {
      // Les 2 clics du double-clic ont déjà basculé le moniteur deux fois (état inchangé).
      callbacks.onOpenDebug?.();
      this.perfBtn.blur();
    });
    this.musicBtn.addEventListener('click', () => {
      const mode = callbacks.onCycleMusic();
      this.setMusicMode(mode);
      this.musicBtn.blur();
    });
    this.muteBtn.addEventListener('click', () => {
      const muted = callbacks.onToggleMute();
      this.setMuted(muted);
      this.muteBtn.blur();
    });
    if (isFullscreenSupported()) {
      this.fullscreenBtn.classList.remove('hidden');
      const syncFullscreenUi = () => this.setFullscreenActive(isFullscreenActive());
      syncFullscreenUi();
      this.fullscreenBtn.addEventListener('click', () => {
        void toggleFullscreen().then(() => syncFullscreenUi());
        this.fullscreenBtn.blur();
      });
      document.addEventListener('fullscreenchange', syncFullscreenUi);
      document.addEventListener('webkitfullscreenchange', syncFullscreenUi);
    }
    this.collapseBtn.addEventListener('click', () => {
      this.setCollapsed(!this.panelEl.classList.contains('is-collapsed'));
      this.collapseBtn.blur();
    });

    const isCompactViewport =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(max-width: 900px), (max-height: 520px)').matches;
    this.setCollapsed(isCompactViewport);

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

    this.setMuted(Boolean(initial.muted));
    this.setMusicMode(initial.musicMode ?? 'ambient');
  }

  public setPaused(paused: boolean): void {
    setTextIfChanged(this.toggleBtn, paused ? 'Reprendre' : 'Pause');
    this.toggleBtn.classList.toggle('btn-active', paused);
  }

  public setMuted(muted: boolean): void {
    setTextIfChanged(this.muteBtn, muted ? '🔇' : '🔊');
    this.muteBtn.classList.toggle('is-muted', muted);
  }

  public setMusicMode(mode: MusicMode): void {
    const meta = MUSIC_MODE_META[mode];
    setTextIfChanged(this.musicBtn, meta.badge);
    this.musicBtn.classList.toggle('is-muted', mode === 'off');
    this.musicBtn.classList.toggle('is-active', mode !== 'off');
    this.musicBtn.dataset.mode = mode;
    this.musicBtn.title = `Musique : ${meta.label} [N]`;
    this.musicBtn.setAttribute('aria-label', `Musique : ${meta.label}`);
  }

  public setFullscreenActive(active: boolean): void {
    setTextIfChanged(this.fullscreenBtn, active ? '🡼' : '⛶');
    this.fullscreenBtn.classList.toggle('is-active', active);
    this.fullscreenBtn.setAttribute('aria-pressed', active ? 'true' : 'false');
    this.fullscreenBtn.title = active ? 'Quitter le plein écran' : 'Plein écran';
  }

  public setPerfVisible(visible: boolean): void {
    this.perfBtn.classList.toggle('is-active', visible);
    this.perfBtn.setAttribute('aria-pressed', visible ? 'true' : 'false');
  }

  public setCollapsed(collapsed: boolean): void {
    this.panelEl.classList.toggle('is-collapsed', collapsed);
    this.collapseBtn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    setTextIfChanged(this.collapseBtn, collapsed ? '▸' : '▾');
  }

  public showSaveIndicator(): void {
    this.saveToastEl.classList.add('is-visible');
    if (this.saveToastTimer !== null) {
      clearTimeout(this.saveToastTimer);
    }
    this.saveToastTimer = setTimeout(() => {
      this.saveToastEl.classList.remove('is-visible');
      this.saveToastTimer = null;
    }, 1800);
  }

  public updateStats(stats: HudStats, _game?: GameState): void {
    setTextIfChanged(this.shipSpeedEl, `${Math.round(stats.shipSpeed)} u/s`);

    if (stats.collision) {
      this.collisionAlertEl.classList.remove('hidden');
      setTextIfChanged(
        this.collisionAlertEl,
        `Impact prévu : ${stats.collision.colliderName} dans ${stats.collision.timeToImpact.toFixed(1)} s`,
      );
    } else {
      this.collisionAlertEl.classList.add('hidden');
    }
  }

  public updateGameHud(game: GameState, _bodies?: CelestialBody[]): void {
    const player = game.player;

    setTextIfChanged(this.debrisValEl, `${Math.floor(player.debris)}`);
    setTextIfChanged(this.scoreValEl, formatInt(player.score));
    if (player.comboCount >= 2) {
      const comboMul = getComboMultiplier(player.comboCount);
      setTextIfChanged(this.comboPillEl, `Combo ×${formatMultiplier(comboMul)}`);
      this.comboPillEl.classList.remove('hidden');
    } else {
      this.comboPillEl.classList.add('hidden');
    }

    const xpReq = Math.max(1, player.xpToNextLevel);
    const xpPct = Math.max(0, Math.min(100, (player.xp / xpReq) * 100));
    setTextIfChanged(this.levelEl, `Niv. ${player.level}`);
    setTextIfChanged(this.threatEl, `Menace ×${game.threatLevel.toFixed(1)}`);
    setTextIfChanged(this.xpValEl, `${Math.floor(player.xp)} / ${player.xpToNextLevel}`);
    setWidthIfChanged(this.xpFillEl, `${xpPct.toFixed(1)}%`);

    this.updatePerksStrip(game);

    const maxHull = Math.max(1, player.maxHull);
    const hullPct = Math.max(0, Math.min(100, (player.hull / maxHull) * 100));
    setTextIfChanged(
      this.hullValEl,
      `${Math.max(0, Math.ceil(player.hull))} / ${Math.round(player.maxHull)}`,
    );
    setWidthIfChanged(this.hullFillEl, `${hullPct}%`);
    this.hullFillEl.classList.toggle('is-low', hullPct < 35);

    const maxShield = Math.max(1, player.maxShield);
    const shieldPct = Math.max(0, Math.min(100, (player.shield / maxShield) * 100));
    const isOverShield = player.shield > player.maxShield + 0.5;
    setTextIfChanged(
      this.shieldValEl,
      `${Math.max(0, Math.ceil(player.shield))} / ${Math.round(player.maxShield)}`,
    );
    setWidthIfChanged(this.shieldFillEl, `${shieldPct}%`);
    this.shieldFillEl.classList.toggle('is-overshield', isOverShield);

    const maxEnergy = Math.max(1, player.maxEnergy);
    const energyPct = Math.max(0, Math.min(100, (player.energy / maxEnergy) * 100));
    setTextIfChanged(
      this.energyValEl,
      `${Math.max(0, Math.floor(player.energy))} / ${Math.round(player.maxEnergy)}`,
    );
    setWidthIfChanged(this.energyFillEl, `${energyPct}%`);
    if (player.overdriveTimer > 0) {
      setTextIfChanged(this.energyBadgeEl, '🔥 Surcharge');
      this.energyBadgeEl.classList.remove('hidden');
    } else if (player.solarScoopActive) {
      setTextIfChanged(this.energyBadgeEl, '⚡ Écope Solaire');
      this.energyBadgeEl.classList.remove('hidden');
    } else {
      this.energyBadgeEl.classList.add('hidden');
    }

    setTextIfChanged(this.systemsValEl, `${game.discoveredSystems.size} / ${game.totalSystemsCount}`);
    setTextIfChanged(this.orbitalValEl, game.orbitalStatusLabel);
    setTextIfChanged(this.killsValEl, `${player.totalKills}`);
    setTextIfChanged(this.enemiesValEl, `${game.enemies.length}`);

    this.updateContractCard(game);
    this.actionBars.sync(player);
    this.overlays.sync(game);
  }

  public dispose(): void {
    if (this.saveToastTimer !== null) {
      clearTimeout(this.saveToastTimer);
      this.saveToastTimer = null;
    }
    this.actionBars.dispose();
    this.overlays.dispose();
    this.panelEl.remove();
    this.hintEl.remove();
    this.saveToastEl.remove();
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
    setTextIfChanged(this.contractTitleEl, contract.title);
    setTextIfChanged(this.contractRewardEl, `+${contract.reward} ◆`);
    setTextIfChanged(this.contractDescEl, contract.description);

    if (contract.type === 'stellar_scan') {
      const req = Math.max(0.01, contract.scanRequired);
      const pct = Math.max(0, Math.min(100, (contract.scanProgress / req) * 100));
      this.contractProgressWrapEl.classList.remove('hidden');
      setWidthIfChanged(this.contractProgressFillEl, `${pct}%`);
      setTextIfChanged(this.contractProgressTextEl, `${Math.round(pct)}%`);
    } else {
      this.contractProgressWrapEl.classList.add('hidden');
    }
  }
}
