import type { BodyType, CelestialBody } from '../simulation/body';
import type { PredictedCollision } from '../simulation/prediction';

export interface HudStats {
  simTime: number;
  bodyCount: number;
  targetCount: number;
  suns: number;
  planets: number;
  orphanPlanets: number;
  moons: number;
  mergers: number;
  supernovas: number;
  respawnStatus: string;
}

export interface InspectorData {
  body: CelestialBody;
  isOrphan: boolean;
  parentName: string | null;
  distanceFromCenter: number;
  speed: number;
  isFollowing: boolean;
  collision: PredictedCollision | null;
}

export interface HudCallbacks {
  onTogglePause: () => boolean;
  onFrameGalaxy: () => void;
  onReset: () => void;
  onSpeedChange: (speed: number) => void;
  onTargetCountChange: (count: number) => void;
  onGravityChange: (G: number) => void;
  onBlackHoleMassScaleChange: (scale: number) => void;
  onPredictionDurationChange: (seconds: number) => void;
  onTrailOpacityChange: (opacity: number) => void;
  onFollowSelected: () => void;
  onDeselect: () => void;
}

export interface HudInitialValues {
  speed: number;
  targetCount: number;
  G: number;
  blackHoleMassScale: number;
  predictionDuration: number;
  trailOpacity: number;
}

function getTypeLabel(type: BodyType, isOrphan: boolean): { text: string; cls: string } {
  if (type === 'black_hole') return { text: 'Trou Noir Central', cls: 'badge-bh' };
  if (type === 'sun') return { text: 'Soleil', cls: 'badge-sun' };
  if (type === 'planet') {
    return isOrphan
      ? { text: 'Planète orpheline', cls: 'badge-orphan' }
      : { text: 'Planète', cls: 'badge-planet' };
  }
  return { text: 'Lune', cls: 'badge-moon' };
}

function formatMass(mass: number): string {
  if (mass >= 1_000_000) return `${(mass / 1_000_000).toFixed(2)} M`;
  if (mass >= 1_000) return `${(mass / 1_000).toFixed(1)} k`;
  if (mass >= 10) return mass.toFixed(1);
  return mass.toFixed(2);
}

export class HudController {
  private readonly toggleBtn: HTMLButtonElement;
  private readonly timeEl: HTMLSpanElement;
  private readonly objectsEl: HTMLSpanElement;
  private readonly sunsEl: HTMLSpanElement;
  private readonly planetsEl: HTMLSpanElement;
  private readonly moonsEl: HTMLSpanElement;
  private readonly collisionsEl: HTMLSpanElement;
  private readonly respawnEl: HTMLSpanElement;

  private readonly inspectorEl: HTMLElement;
  private readonly inspNameEl: HTMLDivElement;
  private readonly inspBadgeEl: HTMLSpanElement;
  private readonly inspCamBadgeEl: HTMLDivElement;
  private readonly inspMassEl: HTMLSpanElement;
  private readonly inspRadiusEl: HTMLSpanElement;
  private readonly inspSpeedEl: HTMLSpanElement;
  private readonly inspDistEl: HTMLSpanElement;
  private readonly inspOrbitEl: HTMLSpanElement;
  private readonly inspMergesEl: HTMLSpanElement;
  private readonly inspCollisionAlertEl: HTMLDivElement;
  private readonly inspFollowBtn: HTMLButtonElement;

  constructor(initial: HudInitialValues, callbacks: HudCallbacks) {
    const panel = document.createElement('aside');
    panel.className = 'hud control-panel';
    panel.innerHTML = `
      <div class="hud-header">
        <div>
          <div class="hud-title">Vibeorbital</div>
          <div class="hud-subtitle">Galaxie N-corps émergente</div>
        </div>
        <button id="btn-collapse" class="icon-btn" type="button" title="Replier / Déplier">−</button>
      </div>
      <div class="hud-body" id="hud-body">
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
          <span class="hud-slider-row"><span>Vitesse du temps</span><span id="val-speed">${initial.speed.toFixed(1)}×</span></span>
          <input id="slider-speed" type="range" min="0.1" max="12" step="0.1" value="${initial.speed}" />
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

        <div class="hud-controls">
          <button id="btn-toggle" type="button">Pause</button>
          <button id="btn-frame" type="button">Galaxie</button>
          <button id="btn-reset" type="button">Reset</button>
        </div>
      </div>
    `;
    document.body.appendChild(panel);

    const inspector = document.createElement('aside');
    inspector.className = 'hud inspector-panel hidden';
    inspector.innerHTML = `
      <div class="insp-header">
        <div class="insp-name" id="insp-name">—</div>
        <span class="badge" id="insp-badge">—</span>
      </div>
      <div class="cam-status" id="insp-cam-status">Suivi caméra actif</div>
      <div class="hud-stats">
        <span class="label">Masse</span><span id="insp-mass">0</span>
        <span class="label">Rayon</span><span id="insp-radius">0</span>
        <span class="label">Vitesse</span><span id="insp-speed">0</span>
        <span class="label">Dist. centre</span><span id="insp-dist">0</span>
        <span class="label">Liaison</span><span id="insp-orbit">—</span>
        <span class="label">Fusions</span><span id="insp-merges">0</span>
      </div>
      <div class="collision-alert hidden" id="insp-collision-alert"></div>
      <div class="hud-controls">
        <button id="btn-insp-follow" type="button">Suivre (F)</button>
        <button id="btn-insp-clear" type="button">Désélectionner</button>
      </div>
    `;
    document.body.appendChild(inspector);

    const hint = document.createElement('div');
    hint.className = 'controls-hint';
    hint.textContent =
      'Clic : sélectionner & suivre · Glisser / ZQSD : caméra libre (garde la sélection) · Molette : zoom · F : recentrer · Espace : pause · Échap : désélectionner';
    document.body.appendChild(hint);

    // Query control panel elements
    const collapseBtn = panel.querySelector<HTMLButtonElement>('#btn-collapse')!;
    const hudBody = panel.querySelector<HTMLDivElement>('#hud-body')!;
    collapseBtn.addEventListener('click', () => {
      const collapsed = hudBody.classList.toggle('collapsed');
      collapseBtn.textContent = collapsed ? '+' : '−';
    });

    this.toggleBtn = panel.querySelector<HTMLButtonElement>('#btn-toggle')!;
    const frameBtn = panel.querySelector<HTMLButtonElement>('#btn-frame')!;
    const resetBtn = panel.querySelector<HTMLButtonElement>('#btn-reset')!;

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
    };

    bindSlider('#slider-speed', '#val-speed', (v) => `${v.toFixed(1)}×`, callbacks.onSpeedChange);
    bindSlider('#slider-target', '#val-target', (v) => `${Math.round(v)}`, (v) => callbacks.onTargetCountChange(Math.round(v)));
    bindSlider('#slider-g', '#val-g', (v) => `${Math.round(v)}`, callbacks.onGravityChange);
    bindSlider('#slider-bh', '#val-bh', (v) => `${v.toFixed(1)}×`, callbacks.onBlackHoleMassScaleChange);
    bindSlider('#slider-pred', '#val-pred', (v) => `${v.toFixed(1)} s`, callbacks.onPredictionDurationChange);
    bindSlider('#slider-trails', '#val-trails', (v) => `${Math.round(v)}%`, (v) => callbacks.onTrailOpacityChange(v / 100));

    this.toggleBtn.addEventListener('click', () => {
      const paused = callbacks.onTogglePause();
      this.setPaused(paused);
    });
    frameBtn.addEventListener('click', () => callbacks.onFrameGalaxy());
    resetBtn.addEventListener('click', () => callbacks.onReset());

    // Query inspector elements
    this.inspectorEl = inspector;
    this.inspNameEl = inspector.querySelector<HTMLDivElement>('#insp-name')!;
    this.inspBadgeEl = inspector.querySelector<HTMLSpanElement>('#insp-badge')!;
    this.inspCamBadgeEl = inspector.querySelector<HTMLDivElement>('#insp-cam-status')!;
    this.inspMassEl = inspector.querySelector<HTMLSpanElement>('#insp-mass')!;
    this.inspRadiusEl = inspector.querySelector<HTMLSpanElement>('#insp-radius')!;
    this.inspSpeedEl = inspector.querySelector<HTMLSpanElement>('#insp-speed')!;
    this.inspDistEl = inspector.querySelector<HTMLSpanElement>('#insp-dist')!;
    this.inspOrbitEl = inspector.querySelector<HTMLSpanElement>('#insp-orbit')!;
    this.inspMergesEl = inspector.querySelector<HTMLSpanElement>('#insp-merges')!;
    this.inspCollisionAlertEl = inspector.querySelector<HTMLDivElement>('#insp-collision-alert')!;
    this.inspFollowBtn = inspector.querySelector<HTMLButtonElement>('#btn-insp-follow')!;
    const clearBtn = inspector.querySelector<HTMLButtonElement>('#btn-insp-clear')!;

    this.inspFollowBtn.addEventListener('click', () => callbacks.onFollowSelected());
    clearBtn.addEventListener('click', () => callbacks.onDeselect());
  }

  public setPaused(paused: boolean): void {
    this.toggleBtn.textContent = paused ? 'Reprendre' : 'Pause';
    this.toggleBtn.classList.toggle('btn-active', paused);
  }

  public updateStats(stats: HudStats): void {
    this.timeEl.textContent = `${stats.simTime.toFixed(1)} s`;
    this.objectsEl.textContent = `${stats.bodyCount} / ${stats.targetCount}`;
    this.sunsEl.textContent = `${stats.suns}`;
    this.planetsEl.textContent =
      stats.orphanPlanets > 0
        ? `${stats.planets} (dont ${stats.orphanPlanets} orph.)`
        : `${stats.planets}`;
    this.moonsEl.textContent = `${stats.moons}`;
    this.collisionsEl.textContent = `${stats.mergers} fus. • ${stats.supernovas} sn.`;
    this.respawnEl.textContent = stats.respawnStatus;
  }

  public updateInspector(data: InspectorData | null): void {
    if (!data) {
      this.inspectorEl.classList.add('hidden');
      return;
    }

    this.inspectorEl.classList.remove('hidden');
    const { body, isOrphan, parentName, distanceFromCenter, speed, isFollowing, collision } = data;
    const typeInfo = getTypeLabel(body.type, isOrphan);

    this.inspNameEl.textContent = body.name;
    this.inspBadgeEl.textContent = typeInfo.text;
    this.inspBadgeEl.className = `badge ${typeInfo.cls}`;

    this.inspCamBadgeEl.textContent = isFollowing
      ? 'Suivi caméra actif'
      : 'Caméra libre (sélection conservée)';
    this.inspCamBadgeEl.className = isFollowing ? 'cam-status following' : 'cam-status free';

    this.inspMassEl.textContent = formatMass(body.mass);
    this.inspRadiusEl.textContent = `${body.radius.toFixed(1)} u`;
    this.inspSpeedEl.textContent = `${speed.toFixed(1)} u/s`;
    this.inspDistEl.textContent =
      body.type === 'black_hole' ? '0 u' : `${Math.round(distanceFromCenter).toLocaleString('fr-FR')} u`;

    if (body.type === 'black_hole') {
      this.inspOrbitEl.textContent = 'Centre galactique';
    } else if (parentName) {
      this.inspOrbitEl.textContent = parentName;
    } else if (body.type === 'planet') {
      this.inspOrbitEl.textContent = 'Aucune (orpheline)';
    } else {
      this.inspOrbitEl.textContent = 'Libre';
    }

    this.inspMergesEl.textContent = `${body.mergeCount}`;

    if (collision) {
      this.inspCollisionAlertEl.classList.remove('hidden');
      this.inspCollisionAlertEl.textContent = `Impact prévu avec ${collision.colliderName} dans ${collision.timeToImpact.toFixed(1)} s`;
    } else {
      this.inspCollisionAlertEl.classList.add('hidden');
    }

    this.inspFollowBtn.classList.toggle('btn-highlight', !isFollowing);
    this.inspFollowBtn.textContent = isFollowing ? 'Suivi actif' : 'Suivre (F)';
  }
}
