import type { AssistOrientation, BrakeMode, WorldState } from '../sim/types';

export interface HudCallbacks {
  onToggleBrakeMode: () => void;
  onToggleRendezvousAid: () => void;
  onTogglePauseMap: () => void;
  onCycleTarget: () => void;
  onReset: () => void;
  onSetAssist: (mode: AssistOrientation) => void;
}

export class HudView {
  private readonly statusBadge: HTMLElement;
  private readonly fuelPct: HTMLElement;
  private readonly solarRate: HTMLElement;
  private readonly fuelFill: HTMLElement;
  private readonly valDeltaV: HTMLElement;
  private readonly valTime: HTMLElement;
  private readonly valG: HTMLElement;
  private readonly valSpeed: HTMLElement;
  private readonly targetName: HTMLElement;
  private readonly targetDist: HTMLElement;
  private readonly targetRelV: HTMLElement;
  private readonly btnBrakeMode: HTMLButtonElement;
  private readonly btnRdvAid: HTMLButtonElement;
  private readonly btnPause: HTMLButtonElement;
  private readonly btnPrograde: HTMLButtonElement;
  private readonly btnRetrograde: HTMLButtonElement;
  private readonly btnTarget: HTMLButtonElement;
  private readonly banner: HTMLElement;
  private readonly bannerText: HTMLElement;

  constructor(root: HTMLElement, callbacks: HudCallbacks) {
    root.insertAdjacentHTML(
      'beforeend',
      `
      <aside class="hud-panel telemetry-panel" aria-label="Télémétrie du vaisseau">
        <div class="panel-header">
          <span class="brand-title">Orbital Proto</span>
          <span id="status-badge" class="status-badge solar">SOLAIRE</span>
        </div>

        <div class="fuel-block">
          <div class="fuel-row">
            <span>Réserve propulsive</span>
            <span><strong id="fuel-pct">100%</strong> · <span id="solar-rate">+0.0/s</span></span>
          </div>
          <div class="fuel-bar">
            <div id="fuel-fill" class="fuel-fill"></div>
          </div>
        </div>

        <div class="metrics-grid">
          <div class="metric">
            <span class="metric-label">Δv dépensé</span>
            <span id="val-dv" class="metric-value">0.0 u/s</span>
          </div>
          <div class="metric">
            <span class="metric-label">Temps trajet</span>
            <span id="val-time" class="metric-value">0.0 s</span>
          </div>
          <div class="metric">
            <span class="metric-label">Gravité (pic)</span>
            <span id="val-g" class="metric-value">0.00 (0.00)</span>
          </div>
          <div class="metric">
            <span class="metric-label">Vitesse abs.</span>
            <span id="val-speed" class="metric-value">0.0 u/s</span>
          </div>
        </div>

        <div class="target-box">
          <div class="target-header">
            <span id="target-name" class="target-name">—</span>
            <button id="btn-cycle-target" type="button" class="target-cycle-btn" title="Changer de cible (Tab)">Tab</button>
          </div>
          <div class="target-stats">
            <span id="target-dist">d: —</span>
            <span id="target-relv">v_r: —</span>
          </div>
        </div>
      </aside>

      <div id="center-banner" class="hud-panel center-banner hidden" role="status">
        <span id="banner-text"></span>
        <button id="btn-banner-reset" type="button" class="hud-btn">Reset <span class="kbd">R</span></button>
      </div>

      <div class="legend-strip">
        <span><span class="kbd">W</span> Poussée</span>
        <span><span class="kbd">S</span> Frein</span>
        <span><span class="kbd">A/D</span> Rotation</span>
        <span><span class="kbd">Molette</span> Zoom</span>
        <span><span class="kbd">Clic</span> Cible</span>
      </div>

      <div class="hud-panel controls-bar" aria-label="Commandes et comparaisons A/B">
        <button id="btn-brake-mode" type="button" class="hud-btn amber" title="Basculer le comportement de la touche S">
          S: Axe arrière <span class="kbd">B</span>
        </button>
        <button id="btn-rdv-aid" type="button" class="hud-btn" title="Afficher ou masquer le fantôme d'approche minimale et la vitesse relative">
          Aide RDV: OFF <span class="kbd">V</span>
        </button>
        <span class="divider"></span>
        <button id="btn-assist-pro" type="button" class="hud-btn" title="Aligner sur prograde">PRO <span class="kbd">Q</span></button>
        <button id="btn-assist-ret" type="button" class="hud-btn" title="Aligner sur rétrograde">RET <span class="kbd">E</span></button>
        <button id="btn-assist-tgt" type="button" class="hud-btn" title="Aligner sur la cible">CIB <span class="kbd">T</span></button>
        <span class="divider"></span>
        <button id="btn-pause-map" type="button" class="hud-btn" title="Mettre en pause et afficher tout le système">
          Carte <span class="kbd">M</span>
        </button>
        <button id="btn-reset" type="button" class="hud-btn danger" title="Recommencer la tentative">
          Reset <span class="kbd">R</span>
        </button>
      </div>
      `
    );

    this.statusBadge = root.querySelector('#status-badge')!;
    this.fuelPct = root.querySelector('#fuel-pct')!;
    this.solarRate = root.querySelector('#solar-rate')!;
    this.fuelFill = root.querySelector('#fuel-fill')!;
    this.valDeltaV = root.querySelector('#val-dv')!;
    this.valTime = root.querySelector('#val-time')!;
    this.valG = root.querySelector('#val-g')!;
    this.valSpeed = root.querySelector('#val-speed')!;
    this.targetName = root.querySelector('#target-name')!;
    this.targetDist = root.querySelector('#target-dist')!;
    this.targetRelV = root.querySelector('#target-relv')!;
    this.btnBrakeMode = root.querySelector('#btn-brake-mode')!;
    this.btnRdvAid = root.querySelector('#btn-rdv-aid')!;
    this.btnPause = root.querySelector('#btn-pause-map')!;
    this.btnPrograde = root.querySelector('#btn-assist-pro')!;
    this.btnRetrograde = root.querySelector('#btn-assist-ret')!;
    this.btnTarget = root.querySelector('#btn-assist-tgt')!;
    this.banner = root.querySelector('#center-banner')!;
    this.bannerText = root.querySelector('#banner-text')!;

    this.btnBrakeMode.addEventListener('click', callbacks.onToggleBrakeMode);
    this.btnRdvAid.addEventListener('click', callbacks.onToggleRendezvousAid);
    this.btnPause.addEventListener('click', callbacks.onTogglePauseMap);
    root.querySelector('#btn-cycle-target')!.addEventListener('click', callbacks.onCycleTarget);
    root.querySelector('#btn-reset')!.addEventListener('click', callbacks.onReset);
    root.querySelector('#btn-banner-reset')!.addEventListener('click', callbacks.onReset);

    this.btnPrograde.addEventListener('click', () => callbacks.onSetAssist('prograde'));
    this.btnRetrograde.addEventListener('click', () => callbacks.onSetAssist('retrograde'));
    this.btnTarget.addEventListener('click', () => callbacks.onSetAssist('target'));
  }

  public updateToggles(
    brakeMode: BrakeMode,
    showRdvAid: boolean,
    mapPaused: boolean,
    assist: AssistOrientation
  ): void {
    this.btnBrakeMode.innerHTML =
      brakeMode === 'rear-axis'
        ? `S: Axe arrière <span class="kbd">B</span>`
        : `S: Rétro assisté <span class="kbd">B</span>`;
    this.btnBrakeMode.classList.toggle('active', brakeMode === 'retrograde-assist');

    this.btnRdvAid.innerHTML = showRdvAid
      ? `Aide RDV: ON <span class="kbd">V</span>`
      : `Aide RDV: OFF <span class="kbd">V</span>`;
    this.btnRdvAid.classList.toggle('active', showRdvAid);

    this.btnPause.classList.toggle('active', mapPaused);
    this.btnPrograde.classList.toggle('active', assist === 'prograde');
    this.btnRetrograde.classList.toggle('active', assist === 'retrograde');
    this.btnTarget.classList.toggle('active', assist === 'target');
  }

  public update(world: WorldState, mapPaused: boolean): void {
    const { ship, telemetry, config } = world;
    const fuelFraction = config.fuelCapacity > 0 ? ship.fuel / config.fuelCapacity : 0;
    const pct = Math.round(fuelFraction * 100);

    this.fuelPct.textContent = `${pct}%`;
    this.solarRate.textContent = `+${telemetry.solar.rate.toFixed(1)}/s`;
    this.fuelFill.style.width = `${Math.max(0, Math.min(100, pct))}%`;
    this.fuelFill.classList.toggle('low', fuelFraction < 0.22);
    this.fuelFill.classList.toggle('charging', fuelFraction >= 0.22 && !telemetry.solar.inShadow && telemetry.solar.intensity > 1.2);

    this.valDeltaV.textContent = `${telemetry.deltaVSpent.toFixed(1)} u/s`;
    this.valTime.textContent = `${telemetry.transferTime.toFixed(1)} s`;
    this.valG.textContent = `${telemetry.currentG.toFixed(2)} (${telemetry.peakG.toFixed(2)})`;
    this.valSpeed.textContent = `${telemetry.speed.toFixed(1)} u/s`;

    // Status badge
    this.statusBadge.className = 'status-badge';
    if (ship.status === 'crashed') {
      this.statusBadge.textContent = 'IMPACT';
      this.statusBadge.classList.add('crashed');
    } else if (ship.status === 'docked') {
      this.statusBadge.textContent = 'AMARRÉ';
      this.statusBadge.classList.add('docked');
    } else if (mapPaused) {
      this.statusBadge.textContent = 'PAUSE CARTE';
      this.statusBadge.classList.add('paused');
    } else if (telemetry.solar.inShadow) {
      this.statusBadge.textContent = 'OMBRE';
      this.statusBadge.classList.add('shadow');
    } else {
      this.statusBadge.textContent = `SOL ×${telemetry.solar.intensity.toFixed(1)}`;
      this.statusBadge.classList.add('solar');
    }

    // Target readout
    const target = world.selectedTargetId
      ? world.stations.find((s) => s.def.id === world.selectedTargetId) ?? null
      : null;
    if (target) {
      this.targetName.textContent = target.def.name;
      this.targetDist.textContent =
        telemetry.distToTarget !== null ? `d: ${Math.round(telemetry.distToTarget)} u` : 'd: —';
      if (telemetry.relSpeedToTarget !== null) {
        const ok = telemetry.relSpeedToTarget <= config.dockMaxRelSpeed;
        this.targetRelV.textContent = `v_r: ${telemetry.relSpeedToTarget.toFixed(1)}`;
        this.targetRelV.className = ok ? 'ok' : 'fast';
      } else {
        this.targetRelV.textContent = 'v_r: —';
        this.targetRelV.className = '';
      }
    } else {
      this.targetName.textContent = 'Aucune cible';
      this.targetDist.textContent = 'd: —';
      this.targetRelV.textContent = 'v_r: —';
      this.targetRelV.className = '';
    }

    // Center banner
    this.banner.className = 'hud-panel center-banner';
    if (ship.status === 'crashed') {
      const body = world.bodies.find((b) => b.def.id === ship.crashedBodyId);
      this.bannerText.innerHTML = `<strong>Impact</strong> sur ${body?.def.name ?? 'un astre'}.`;
      this.banner.classList.add('crashed');
    } else if (ship.status === 'docked') {
      this.bannerText.innerHTML = `<strong>${telemetry.lastDockMessage ?? 'Amarré'}</strong> — Poussez avec W/S pour repartir.`;
      this.banner.classList.add('docked');
    } else if (mapPaused) {
      this.bannerText.innerHTML = `<strong>Carte orbitale en pause</strong> — M ou Espace pour reprendre.`;
      this.banner.classList.add('paused');
    } else {
      this.banner.classList.add('hidden');
    }
  }
}
