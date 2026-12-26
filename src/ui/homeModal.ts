import type { SavedRunSummary } from '../app/runSave';
import { MUSIC_MODE_META, type MusicMode } from '../audio/musicEngine';
import { WEAPONS } from '../game/catalog';
import { getMetaUpgradeCost, type MetaProfile } from '../game/metaProfile';
import {
  DIFFICULTIES,
  DIFFICULTY_ORDER,
  META_UPGRADES,
  META_UPGRADE_ORDER,
  SHIP_CLASSES,
  SHIP_CLASS_ORDER,
  SHIP_SKINS,
  SHIP_SKIN_ORDER,
} from '../game/rogueliteConfig';
import type {
  DifficultyId,
  MetaUpgradeId,
  ShipClassId,
  ShipSkinId,
} from '../game/types';
import { queryRequired, renderLevelPips, setTextIfChanged, toHexColor } from './dom';
import { formatDuration, formatInt } from './format';
import { renderShipSkinPreview } from './shipSkinPreview';

export interface HomeModalCallbacks {
  onLaunchRun: () => void;
  onResumeRun: () => void;
  onSelectShip: (shipId: ShipClassId) => void;
  onSelectSkin: (skinId: ShipSkinId) => void;
  onSelectDifficulty: (diffId: DifficultyId) => void;
  onBuyMetaUpgrade: (id: MetaUpgradeId) => void;
  onRefundMetaUpgrades: () => void;
  onToggleMute: () => boolean;
  onCycleMusic: () => MusicMode;
}

type HomeTabId = 'deploy' | 'hangar' | 'meta' | 'archives';

export class HomeModalController {
  private readonly callbacks: HomeModalCallbacks;
  private readonly backdropEl: HTMLDivElement;
  private readonly walletEl: HTMLSpanElement;
  private readonly musicBtn: HTMLButtonElement;
  private readonly muteBtn: HTMLButtonElement;
  private readonly tabButtons: Map<HomeTabId, HTMLButtonElement> = new Map();
  private readonly tabPanels: Map<HomeTabId, HTMLDivElement> = new Map();
  private readonly shipGridEl: HTMLDivElement;
  private readonly hangarClassBarEl: HTMLDivElement;
  private readonly hangarBoostBtn: HTMLButtonElement;
  private readonly skinGridEl: HTMLDivElement;
  private readonly difficultyGridEl: HTMLDivElement;
  private readonly metaGridEl: HTMLDivElement;
  private readonly refundBtn: HTMLButtonElement;
  private readonly archivesStatsEl: HTMLDivElement;
  private readonly resumeBannerEl: HTMLDivElement;
  private readonly resumeBadgesEl: HTMLSpanElement;
  private readonly resumeMetaEl: HTMLDivElement;
  private readonly resumeBtn: HTMLButtonElement;
  private readonly launchSurvivalBtn: HTMLButtonElement;
  private readonly overwriteConfirmEl: HTMLDivElement;
  private readonly overwriteTextEl: HTMLSpanElement;

  private activeTab: HomeTabId = 'deploy';
  private lastProfile: MetaProfile | null = null;
  private savedRun: SavedRunSummary | null = null;
  private confirmingOverwrite = false;
  private hangarPreviewClass: ShipClassId = 'vanguard';
  private hangarPreviewBoost = false;
  private hangarCanvases: Array<{ canvas: HTMLCanvasElement; skinId: ShipSkinId }> = [];
  private hangarRafId: number | null = null;

  constructor(callbacks: HomeModalCallbacks) {
    this.callbacks = callbacks;

    this.backdropEl = document.createElement('div');
    this.backdropEl.className = 'home-backdrop hidden';
    this.backdropEl.innerHTML = `
      <div class="home-card" role="dialog" aria-modal="true" aria-labelledby="home-title">
        <div class="home-header">
          <div class="home-brand">
            <div class="home-title-row">
              <h1 class="home-title" id="home-title">VIBEORBITAL</h1>
              <span class="home-edition-badge">ÉDITION ROGUELITE GALACTIQUE</span>
            </div>
            <p class="home-subtitle">Hangar Orbital · Navigation Gravitationnelle &amp; Expéditions</p>
          </div>
          <div class="home-header-actions">
            <span class="home-wallet-pill" id="home-wallet">✦ 0 Éclats Quantiques</span>
            <button class="mute-btn music-btn home-music-btn" id="home-music-btn" type="button" title="Musique [N]">🎵A</button>
            <button class="mute-btn home-mute-btn" id="home-mute-btn" type="button" title="Couper / Activer les effets sonores (M)">🔊</button>
          </div>
        </div>

        <div class="home-portrait-hint" role="status">📱 Conseil : passez en mode paysage pour une meilleure expérience de vol.</div>

        <div class="home-tabs" role="tablist" aria-label="Sections du Hangar">
          <button class="home-tab-btn is-active" data-tab="deploy" type="button" role="tab" aria-selected="true">Déploiement</button>
          <button class="home-tab-btn" data-tab="hangar" type="button" role="tab" aria-selected="false">Hangar</button>
          <button class="home-tab-btn" data-tab="meta" type="button" role="tab" aria-selected="false">Atelier Méta</button>
          <button class="home-tab-btn" data-tab="archives" type="button" role="tab" aria-selected="false">Archives &amp; Commandes</button>
        </div>

        <div class="home-body">
          <div class="home-tab-panel" data-panel="deploy">
            <div class="home-resume-banner hidden" id="home-resume-banner">
              <div class="home-resume-info">
                <div class="home-resume-head">
                  <span class="home-resume-eyebrow">Expédition en cours</span>
                  <span class="home-resume-badges" id="home-resume-badges"></span>
                </div>
                <div class="home-resume-meta" id="home-resume-meta"></div>
              </div>
              <div class="home-resume-actions">
                <button class="home-resume-btn" id="home-resume-btn" type="button">▶ Reprendre l'Expédition</button>
              </div>
            </div>

            <div class="home-section">
              <div class="home-section-head">
                <h2 class="home-section-title">Châssis de Vaisseau</h2>
                <span class="home-section-hint">Sélectionnez ou débloquez un appareil avec vos Éclats Quantiques</span>
              </div>
              <div class="ship-grid" id="home-ship-grid"></div>
            </div>

            <div class="home-section">
              <div class="home-section-head">
                <h2 class="home-section-title">Secteur de Déploiement</h2>
                <span class="home-section-hint">Plus le secteur est hostile, plus le rendement en ✦ augmente</span>
              </div>
              <div class="difficulty-grid" id="home-difficulty-grid"></div>
            </div>

            <div class="home-launch-row">
              <button class="home-launch-btn primary" id="home-launch-survival" type="button">🚀 Lancer l'Expédition</button>
              <div class="home-overwrite-confirm hidden" id="home-overwrite-confirm" role="alert">
                <span class="home-overwrite-text" id="home-overwrite-text"></span>
                <div class="home-overwrite-actions">
                  <button class="home-launch-btn danger" id="home-overwrite-yes" type="button">Confirmer (Écraser)</button>
                  <button class="home-launch-btn secondary" id="home-overwrite-no" type="button">Annuler</button>
                </div>
              </div>
            </div>
          </div>

          <div class="home-tab-panel hidden" data-panel="hangar">
            <div class="home-section">
              <div class="home-section-head">
                <h2 class="home-section-title">Atelier de Livrées &amp; Skins</h2>
                <span class="home-section-hint">Personnalisez le design de vos vaisseaux avec vos Éclats Quantiques ✦</span>
              </div>
              <div class="hangar-toolbar">
                <div class="hangar-class-bar" id="hangar-class-bar" role="group" aria-label="Aperçu par classe"></div>
                <button class="hangar-boost-btn" id="hangar-boost-btn" type="button">⚡ Aperçu Boost</button>
              </div>
              <div class="skin-grid" id="home-skin-grid"></div>
            </div>
          </div>

          <div class="home-tab-panel hidden" data-panel="meta">
            <div class="home-section">
              <div class="home-section-head">
                <h2 class="home-section-title">Améliorations Permanentes</h2>
                <span class="home-section-hint">Bonus persistants appliqués à chaque nouvelle expédition</span>
              </div>
              <div class="meta-grid" id="home-meta-grid"></div>
            </div>
            <div class="home-refund-row">
              <button class="home-refund-btn" id="home-refund-btn" type="button">↺ Réinitialiser &amp; Rembourser (100%)</button>
            </div>
          </div>

          <div class="home-tab-panel hidden" data-panel="archives">
            <div class="home-section">
              <div class="home-section-head">
                <h2 class="home-section-title">États de Service</h2>
                <span class="home-section-hint">Historique cumulé de vos expéditions orbitales</span>
              </div>
              <div class="archives-stats-grid" id="home-archives-stats"></div>
            </div>

            <div class="home-section">
              <div class="home-section-head">
                <h2 class="home-section-title">Commandes de Vol</h2>
                <span class="home-section-hint">Raccourcis clavier &amp; visée tactique</span>
              </div>
              <div class="controls-cheatsheet">
                <div class="control-item"><kbd>ZQSD / Flèches</kbd><span>Poussée directionnelle</span></div>
                <div class="control-item"><kbd>Espace</kbd><span>Boost des propulseurs</span></div>
                <div class="control-item"><kbd>Shift</kbd><span>Frein orbital relatif</span></div>
                <div class="control-item"><kbd>Souris + Clic</kbd><span>Visée &amp; Tir</span></div>
                <div class="control-item"><kbd>1–6</kbd><span>Changer d'arme</span></div>
                <div class="control-item"><kbd>E</kbd><span>S'arrimer / Quitter station</span></div>
                <div class="control-item"><kbd>X</kbd><span>Saut Warp vers le curseur</span></div>
                <div class="control-item"><kbd>C</kbd><span>Onde Nova IEM</span></div>
                <div class="control-item"><kbd>Tab</kbd><span>Radar Local / Carte Galaxie</span></div>
                <div class="control-item"><kbd>M</kbd><span>Couper / Activer les effets sonores</span></div>
                <div class="control-item"><kbd>N</kbd><span>Changer la musique (A / B / C / Muet)</span></div>
                <div class="control-item"><kbd>F / G / P</kbd><span>Recentrer / Vue Galaxie / Pause</span></div>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(this.backdropEl);

    this.walletEl = queryRequired<HTMLSpanElement>(this.backdropEl, '#home-wallet');
    this.musicBtn = queryRequired<HTMLButtonElement>(this.backdropEl, '#home-music-btn');
    this.muteBtn = queryRequired<HTMLButtonElement>(this.backdropEl, '#home-mute-btn');
    this.shipGridEl = queryRequired<HTMLDivElement>(this.backdropEl, '#home-ship-grid');
    this.hangarClassBarEl = queryRequired<HTMLDivElement>(this.backdropEl, '#hangar-class-bar');
    this.hangarBoostBtn = queryRequired<HTMLButtonElement>(this.backdropEl, '#hangar-boost-btn');
    this.skinGridEl = queryRequired<HTMLDivElement>(this.backdropEl, '#home-skin-grid');
    this.difficultyGridEl = queryRequired<HTMLDivElement>(
      this.backdropEl,
      '#home-difficulty-grid',
    );
    this.metaGridEl = queryRequired<HTMLDivElement>(this.backdropEl, '#home-meta-grid');
    this.refundBtn = queryRequired<HTMLButtonElement>(this.backdropEl, '#home-refund-btn');
    this.archivesStatsEl = queryRequired<HTMLDivElement>(
      this.backdropEl,
      '#home-archives-stats',
    );
    this.resumeBannerEl = queryRequired<HTMLDivElement>(this.backdropEl, '#home-resume-banner');
    this.resumeBadgesEl = queryRequired<HTMLSpanElement>(this.backdropEl, '#home-resume-badges');
    this.resumeMetaEl = queryRequired<HTMLDivElement>(this.backdropEl, '#home-resume-meta');
    this.resumeBtn = queryRequired<HTMLButtonElement>(this.backdropEl, '#home-resume-btn');
    this.launchSurvivalBtn = queryRequired<HTMLButtonElement>(
      this.backdropEl,
      '#home-launch-survival',
    );
    this.overwriteConfirmEl = queryRequired<HTMLDivElement>(
      this.backdropEl,
      '#home-overwrite-confirm',
    );
    this.overwriteTextEl = queryRequired<HTMLSpanElement>(
      this.backdropEl,
      '#home-overwrite-text',
    );
    const overwriteYesBtn = queryRequired<HTMLButtonElement>(
      this.backdropEl,
      '#home-overwrite-yes',
    );
    const overwriteNoBtn = queryRequired<HTMLButtonElement>(
      this.backdropEl,
      '#home-overwrite-no',
    );

    this.backdropEl.querySelectorAll<HTMLButtonElement>('.home-tab-btn').forEach((btn) => {
      const tab = btn.dataset.tab as HomeTabId | undefined;
      if (!tab) return;
      this.tabButtons.set(tab, btn);
      btn.addEventListener('click', () => {
        btn.blur();
        this.setActiveTab(tab);
      });
    });

    this.backdropEl.querySelectorAll<HTMLDivElement>('.home-tab-panel').forEach((panel) => {
      const tab = panel.dataset.panel as HomeTabId | undefined;
      if (tab) this.tabPanels.set(tab, panel);
    });

    this.musicBtn.addEventListener('click', () => {
      this.musicBtn.blur();
      const mode = this.callbacks.onCycleMusic();
      this.updateMusicButton(mode);
    });

    this.muteBtn.addEventListener('click', () => {
      this.muteBtn.blur();
      const muted = this.callbacks.onToggleMute();
      this.updateMuteButton(muted);
    });

    this.resumeBtn.addEventListener('click', () => {
      this.resumeBtn.blur();
      this.confirmingOverwrite = false;
      this.callbacks.onResumeRun();
    });

    this.launchSurvivalBtn.addEventListener('click', () => {
      this.launchSurvivalBtn.blur();
      if (this.savedRun && !this.confirmingOverwrite) {
        this.confirmingOverwrite = true;
        this.renderResumeState();
        return;
      }
      this.confirmingOverwrite = false;
      this.callbacks.onLaunchRun();
    });

    overwriteYesBtn.addEventListener('click', () => {
      overwriteYesBtn.blur();
      this.confirmingOverwrite = false;
      this.callbacks.onLaunchRun();
    });

    overwriteNoBtn.addEventListener('click', () => {
      overwriteNoBtn.blur();
      this.confirmingOverwrite = false;
      this.renderResumeState();
    });

    this.refundBtn.addEventListener('click', () => {
      this.refundBtn.blur();
      this.callbacks.onRefundMetaUpgrades();
    });

    this.hangarBoostBtn.addEventListener('click', () => {
      this.hangarBoostBtn.blur();
      this.hangarPreviewBoost = !this.hangarPreviewBoost;
      this.hangarBoostBtn.classList.toggle('is-active', this.hangarPreviewBoost);
    });
  }

  public show(profile: MetaProfile, savedRun?: SavedRunSummary | null): void {
    this.hangarPreviewClass = profile.selectedShip;
    this.confirmingOverwrite = false;
    if (savedRun !== undefined) {
      this.savedRun = savedRun;
    }
    this.backdropEl.classList.remove('hidden');
    this.sync(profile, this.savedRun);
    this.updateHangarAnimationLoop();
  }

  public hide(): void {
    this.confirmingOverwrite = false;
    this.backdropEl.classList.add('hidden');
    this.stopHangarAnimation();
  }

  public isVisible(): boolean {
    return !this.backdropEl.classList.contains('hidden');
  }

  public dispose(): void {
    this.stopHangarAnimation();
    this.backdropEl.remove();
  }

  public sync(profile: MetaProfile, savedRun?: SavedRunSummary | null): void {
    this.lastProfile = profile;
    if (savedRun !== undefined) {
      this.savedRun = savedRun;
      if (!savedRun) {
        this.confirmingOverwrite = false;
      }
    }
    setTextIfChanged(this.walletEl, `✦ ${formatInt(profile.quantumShards)} Éclats Quantiques`);
    this.updateMuteButton(profile.muted);
    this.updateMusicButton(profile.musicMode);
    this.renderResumeState();
    this.renderActiveTab(profile);
  }

  private renderResumeState(): void {
    const save = this.savedRun;
    if (!save) {
      this.resumeBannerEl.classList.add('hidden');
      this.overwriteConfirmEl.classList.add('hidden');
      this.launchSurvivalBtn.classList.remove('hidden');
      setTextIfChanged(this.launchSurvivalBtn, "🚀 Lancer l'Expédition");
      return;
    }

    const ship = SHIP_CLASSES[save.shipClass] ?? SHIP_CLASSES.vanguard;
    const diff = DIFFICULTIES[save.difficulty] ?? DIFFICULTIES.standard;
    const shipAccent = toHexColor(ship.accentColor);

    this.resumeBadgesEl.innerHTML = '';
    const appendPill = (text: string, opts?: { className?: string; accent?: string }): void => {
      const pill = document.createElement('span');
      pill.className = opts?.className
        ? `home-resume-pill ${opts.className}`
        : 'home-resume-pill';
      if (opts?.accent) {
        pill.style.borderColor = opts.accent;
        pill.style.color = opts.accent;
      }
      pill.textContent = text;
      this.resumeBadgesEl.appendChild(pill);
    };

    appendPill(ship.name, { accent: shipAccent });
    appendPill(diff.name, { accent: diff.color });
    if (save.dockedStationName) {
      appendPill(`Arrimé : ${save.dockedStationName}`, { className: 'is-docked' });
    }
    if (save.invincible) {
      appendPill('Invincible', { className: 'is-invincible' });
    }
    setTextIfChanged(
      this.resumeMetaEl,
      `Niv. ${save.level} · Score ${formatInt(save.score)} · ${formatDuration(save.survivalTimeSec)} · Vague ${save.waveCount} · ${formatInt(save.debris)} ◆`,
    );
    this.resumeBannerEl.classList.remove('hidden');

    if (this.confirmingOverwrite) {
      setTextIfChanged(
        this.overwriteTextEl,
        `Une expédition est en cours (Niv. ${save.level} · Score ${formatInt(save.score)}). Lancer une nouvelle partie écrasera cette sauvegarde.`,
      );
      this.launchSurvivalBtn.classList.add('hidden');
      this.overwriteConfirmEl.classList.remove('hidden');
    } else {
      setTextIfChanged(this.launchSurvivalBtn, '🚀 Nouvelle Expédition');
      this.launchSurvivalBtn.classList.remove('hidden');
      this.overwriteConfirmEl.classList.add('hidden');
    }
  }

  private renderActiveTab(profile: MetaProfile): void {
    if (this.activeTab === 'deploy') {
      this.renderShips(profile);
      this.renderDifficulties(profile);
    } else if (this.activeTab === 'hangar') {
      this.renderHangar(profile);
    } else if (this.activeTab === 'meta') {
      this.renderMetaUpgrades(profile);
    } else {
      this.renderArchives(profile);
    }
    this.updateHangarAnimationLoop();
  }

  private stopHangarAnimation(): void {
    if (this.hangarRafId !== null) {
      cancelAnimationFrame(this.hangarRafId);
      this.hangarRafId = null;
    }
  }

  private updateHangarAnimationLoop(): void {
    const shouldAnimate =
      this.isVisible() && this.activeTab === 'hangar' && this.hangarCanvases.length > 0;
    if (!shouldAnimate) {
      this.stopHangarAnimation();
      return;
    }
    if (this.hangarRafId !== null) return;
    const tick = (now: number): void => {
      if (!this.isVisible() || this.activeTab !== 'hangar') {
        this.hangarRafId = null;
        return;
      }
      const animTime = now * 0.001;
      for (let i = 0; i < this.hangarCanvases.length; i++) {
        const entry = this.hangarCanvases[i];
        renderShipSkinPreview(entry.canvas, entry.skinId, this.hangarPreviewClass, {
          animTime,
          boosting: this.hangarPreviewBoost,
          showRealScale: true,
        });
      }
      this.hangarRafId = requestAnimationFrame(tick);
    };
    this.hangarRafId = requestAnimationFrame(tick);
  }

  private setActiveTab(tab: HomeTabId): void {
    this.activeTab = tab;
    this.tabButtons.forEach((btn, id) => {
      const active = id === this.activeTab;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    this.tabPanels.forEach((panel, id) => {
      panel.classList.toggle('hidden', id !== this.activeTab);
    });
    if (this.lastProfile) {
      this.renderActiveTab(this.lastProfile);
    }
  }

  private updateMuteButton(muted: boolean): void {
    this.muteBtn.textContent = muted ? '🔇' : '🔊';
    this.muteBtn.setAttribute('aria-label', muted ? 'Activer les effets sonores' : 'Couper les effets sonores');
  }

  private updateMusicButton(mode: MusicMode): void {
    const meta = MUSIC_MODE_META[mode];
    this.musicBtn.textContent = meta.badge;
    this.musicBtn.classList.toggle('is-muted', mode === 'off');
    this.musicBtn.classList.toggle('is-active', mode !== 'off');
    this.musicBtn.dataset.mode = mode;
    this.musicBtn.title = `Musique : ${meta.label} [N]`;
    this.musicBtn.setAttribute('aria-label', `Musique : ${meta.label}`);
  }

  private renderShips(profile: MetaProfile): void {
    this.shipGridEl.innerHTML = '';

    for (const shipId of SHIP_CLASS_ORDER) {
      const spec = SHIP_CLASSES[shipId];
      const unlocked = profile.unlockedShips.includes(shipId);
      const selected = profile.selectedShip === shipId;
      const canAfford = profile.quantumShards >= spec.unlockCost;
      const accent = toHexColor(spec.accentColor);

      const card = document.createElement('div');
      card.className = 'ship-card';
      if (selected) card.classList.add('is-selected');
      if (!unlocked) card.classList.add('is-locked');
      card.style.setProperty('--ship-accent', accent);

      const badgesHtml = spec.statBadges
        .map((badge) => `<span class="ship-stat-badge">${badge}</span>`)
        .join('');

      let btnLabel = 'Sélectionner';
      let btnClass = 'is-select';
      let btnDisabled = false;
      if (selected) {
        btnLabel = 'Sélectionné';
        btnClass = 'is-selected';
      } else if (!unlocked) {
        btnLabel = `Débloquer · ${formatInt(spec.unlockCost)} ✦`;
        btnClass = 'is-unlock';
        btnDisabled = !canAfford;
      }

      const weaponName = WEAPONS[spec.startingWeapon].name;
      card.innerHTML = `
        <div class="ship-card-head">
          <canvas class="ship-preview-mini" width="44" height="44" aria-hidden="true"></canvas>
          <div class="ship-name-wrap">
            <div class="ship-name">${spec.name}</div>
            <div class="ship-weapon">Arme : ${weaponName}</div>
          </div>
        </div>
        <p class="ship-tagline">${spec.tagline}</p>
        <div class="ship-badges">${badgesHtml}</div>
        <div class="ship-card-footer">
          <button class="ship-action-btn ${btnClass}" type="button" ${btnDisabled ? 'disabled' : ''}>${btnLabel}</button>
        </div>
      `;

      const miniCanvas = card.querySelector<HTMLCanvasElement>('.ship-preview-mini');
      if (miniCanvas) {
        renderShipSkinPreview(miniCanvas, profile.selectedSkin, shipId, {
          compact: true,
          showRealScale: false,
        });
      }

      const actionBtn = card.querySelector<HTMLButtonElement>('.ship-action-btn')!;
      actionBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        actionBtn.blur();
        if (!selected && (unlocked || canAfford)) {
          this.callbacks.onSelectShip(shipId);
        }
      });

      if (unlocked && !selected) {
        card.addEventListener('click', () => {
          this.callbacks.onSelectShip(shipId);
        });
      }

      this.shipGridEl.appendChild(card);
    }
  }

  private renderHangar(profile: MetaProfile): void {
    // Class preview selector bar
    this.hangarClassBarEl.innerHTML = '';
    for (const shipId of SHIP_CLASS_ORDER) {
      const spec = SHIP_CLASSES[shipId];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'hangar-class-btn';
      if (this.hangarPreviewClass === shipId) btn.classList.add('is-active');
      const accent = toHexColor(spec.accentColor);
      btn.style.setProperty('--ship-accent', accent);
      btn.innerHTML = `<span class="hangar-class-dot" style="background:${accent}"></span>${spec.name}`;
      btn.addEventListener('click', () => {
        btn.blur();
        this.hangarPreviewClass = shipId;
        this.renderHangar(profile);
      });
      this.hangarClassBarEl.appendChild(btn);
    }
    this.hangarBoostBtn.classList.toggle('is-active', this.hangarPreviewBoost);

    // Skin shop cards
    this.skinGridEl.innerHTML = '';
    this.hangarCanvases = [];

    for (const skinId of SHIP_SKIN_ORDER) {
      const spec = SHIP_SKINS[skinId];
      const unlocked = profile.unlockedSkins.includes(skinId);
      const selected = profile.selectedSkin === skinId;
      const canAfford = profile.quantumShards >= spec.unlockCost;

      const card = document.createElement('div');
      card.className = 'skin-card';
      if (selected) card.classList.add('is-selected');
      if (!unlocked) card.classList.add('is-locked');
      card.style.setProperty('--skin-accent', spec.accentColor);

      let statusLabel = `${formatInt(spec.unlockCost)} ✦`;
      let statusClass = 'is-price';
      let btnLabel = `Débloquer · ${formatInt(spec.unlockCost)} ✦`;
      let btnClass = 'is-unlock';
      let btnDisabled = !canAfford;

      if (selected) {
        statusLabel = 'Équipé';
        statusClass = 'is-equipped';
        btnLabel = 'Équipé';
        btnClass = 'is-selected';
        btnDisabled = false;
      } else if (unlocked) {
        statusLabel = spec.unlockCost === 0 ? 'Par défaut' : 'Débloqué';
        statusClass = 'is-owned';
        btnLabel = 'Équiper';
        btnClass = 'is-select';
        btnDisabled = false;
      }

      card.innerHTML = `
        <canvas class="skin-preview-canvas" width="280" height="128" aria-label="Aperçu du skin ${spec.name}"></canvas>
        <div class="skin-card-head">
          <div class="skin-name-wrap">
            <div class="skin-name">${spec.name}</div>
            <div class="skin-subtitle">${spec.subtitle}</div>
          </div>
          <span class="skin-status-pill ${statusClass}">${statusLabel}</span>
        </div>
        <p class="skin-desc">${spec.description}</p>
        <div class="skin-card-footer">
          <button class="ship-action-btn ${btnClass}" type="button" ${btnDisabled ? 'disabled' : ''}>${btnLabel}</button>
        </div>
      `;

      const canvas = card.querySelector<HTMLCanvasElement>('.skin-preview-canvas')!;
      this.hangarCanvases.push({ canvas, skinId });

      const actionBtn = card.querySelector<HTMLButtonElement>('.ship-action-btn')!;
      actionBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        actionBtn.blur();
        if (!selected && (unlocked || canAfford)) {
          this.callbacks.onSelectSkin(skinId);
        }
      });

      if (unlocked && !selected) {
        card.addEventListener('click', () => {
          this.callbacks.onSelectSkin(skinId);
        });
      }

      this.skinGridEl.appendChild(card);

      // Paint initial frame immediately so there's zero blank flash before RAF.
      renderShipSkinPreview(canvas, skinId, this.hangarPreviewClass, {
        animTime: 0,
        boosting: this.hangarPreviewBoost,
        showRealScale: true,
      });
    }
  }

  private renderDifficulties(profile: MetaProfile): void {
    this.difficultyGridEl.innerHTML = '';

    for (const diffId of DIFFICULTY_ORDER) {
      const spec = DIFFICULTIES[diffId];
      const selected = profile.selectedDifficulty === diffId;
      const multText = spec.shardMul === 1 ? '×1.0 ✦' : `×${spec.shardMul.toFixed(2)} ✦`;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'difficulty-card';
      if (selected) btn.classList.add('is-selected');
      btn.style.setProperty('--diff-accent', spec.color);
      btn.innerHTML = `
        <div class="difficulty-head">
          <span class="difficulty-name" style="color: ${spec.color};">${spec.name}</span>
          <span class="difficulty-mult" style="border-color: ${spec.color}; color: ${spec.color};">${multText}</span>
        </div>
        <p class="difficulty-desc">${spec.description}</p>
      `;

      btn.addEventListener('click', () => {
        btn.blur();
        if (!selected) {
          this.callbacks.onSelectDifficulty(diffId);
        }
      });

      this.difficultyGridEl.appendChild(btn);
    }
  }

  private renderMetaUpgrades(profile: MetaProfile): void {
    this.metaGridEl.innerHTML = '';
    let hasAnyUpgrade = false;

    for (const id of META_UPGRADE_ORDER) {
      const spec = META_UPGRADES[id];
      const level = profile.metaUpgrades[id] ?? 0;
      if (level > 0) hasAnyUpgrade = true;
      const isMax = level >= spec.maxLevel;
      const cost = isMax ? 0 : getMetaUpgradeCost(id, level);
      const canAfford = !isMax && profile.quantumShards >= cost;

      const pipsHtml = renderLevelPips(level, spec.maxLevel, 'level-pips', 'level-pip', 'div');

      const card = document.createElement('div');
      card.className = 'meta-card';
      if (isMax) card.classList.add('is-maxed');

      const btnText = isMax ? 'Max' : `Améliorer · ${formatInt(cost)} ✦`;
      card.innerHTML = `
        <div class="meta-card-head">
          <span class="meta-name">${spec.name}</span>
          <span class="meta-level">Niv. ${level}/${spec.maxLevel}</span>
        </div>
        ${pipsHtml}
        <p class="meta-desc">${spec.description}</p>
        <div class="meta-bonus">${spec.bonusLabel}</div>
        <button class="meta-buy-btn" type="button" ${isMax || !canAfford ? 'disabled' : ''}>${btnText}</button>
      `;

      const buyBtn = card.querySelector<HTMLButtonElement>('.meta-buy-btn')!;
      buyBtn.addEventListener('click', () => {
        buyBtn.blur();
        if (!isMax && canAfford) {
          this.callbacks.onBuyMetaUpgrade(id);
        }
      });

      this.metaGridEl.appendChild(card);
    }

    this.refundBtn.disabled = !hasAnyUpgrade;
  }

  private renderArchives(profile: MetaProfile): void {
    const stats: Array<{ label: string; value: string }> = [
      { label: 'Expéditions', value: formatInt(profile.runsPlayed) },
      { label: 'Extractions réussies', value: formatInt(profile.extractionsCount) },
      { label: 'Meilleur score', value: formatInt(profile.bestScore) },
      { label: 'Plus longue survie', value: formatDuration(profile.bestSurvivalSec) },
      { label: 'Total éliminations', value: formatInt(profile.totalLifetimeKills) },
      { label: 'Boss vaincus', value: formatInt(profile.totalBossKills) },
      { label: 'Systèmes record', value: formatInt(profile.bestSystems) },
      { label: 'Total ✦ récoltés', value: formatInt(profile.totalShardsEarned) },
    ];

    this.archivesStatsEl.innerHTML = stats
      .map(
        (stat) => `
          <div class="archive-stat-card">
            <span class="archive-stat-label">${stat.label}</span>
            <span class="archive-stat-value">${stat.value}</span>
          </div>
        `,
      )
      .join('');
  }
}
