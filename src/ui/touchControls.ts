import { queryRequired, setTextIfChanged } from './dom';

export type TouchMode = 'auto' | 'on' | 'off';

export interface TouchControlsStateSnapshot {
  active: boolean;
  moveWorldX: number;
  moveWorldY: number;
  aimDirX: number;
  aimDirY: number;
  firing: boolean;
  boost: boolean;
  brake: boolean;
}

export interface TouchControlsCallbacks {
  onWarpDash: () => void;
  onEmpNova: () => void;
  onDockClick: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onToggleGalaxyView: () => void;
}

export interface TouchHudUpdate {
  visible: boolean;
  warpReady: boolean;
  warpLocked: boolean;
  warpCooldownText: string;
  warpLowEnergy: boolean;
  empReady: boolean;
  empLocked: boolean;
  empCooldownText: string;
  empLowEnergy: boolean;
  canDock: boolean;
  docked: boolean;
  isGalaxyView: boolean;
}

const MOVE_DEADZONE = 0.12;
const AIM_DEADZONE = 0.22;

/** Detects whether the current environment is likely a touch-first device. */
export function isTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const coarse =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const maxTouch = typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0;
  return Boolean(coarse || maxTouch);
}

interface JoystickState {
  pointerId: number | null;
  centerX: number;
  centerY: number;
  maxRadius: number;
  x: number;
  y: number;
  deflection: number;
}

function createJoystickState(): JoystickState {
  return {
    pointerId: null,
    centerX: 0,
    centerY: 0,
    maxRadius: 40,
    x: 0,
    y: 0,
    deflection: 0,
  };
}

function applyDeadzone(
  dx: number,
  dy: number,
  maxRadius: number,
  deadzone: number,
): { x: number; y: number; deflection: number } {
  const dist = Math.hypot(dx, dy);
  if (dist <= 0 || maxRadius <= 0) {
    return { x: 0, y: 0, deflection: 0 };
  }
  const clamped = Math.min(dist, maxRadius);
  const norm = clamped / maxRadius;
  if (norm <= deadzone) {
    return { x: 0, y: 0, deflection: norm };
  }
  const rescaled = (norm - deadzone) / (1 - deadzone);
  const invDist = 1 / dist;
  return {
    x: dx * invDist * rescaled,
    y: dy * invDist * rescaled,
    deflection: norm,
  };
}

function updateAbilityButton(
  btn: HTMLButtonElement,
  subEl: HTMLElement,
  ready: boolean,
  locked: boolean,
  cooldownText: string,
  lowEnergy: boolean,
): void {
  btn.classList.toggle('is-ready', ready && !locked);
  btn.classList.toggle('is-locked', locked);
  btn.classList.toggle('is-low-energy', !locked && !ready && lowEnergy);
  btn.classList.toggle('is-cooldown', !locked && !ready && !lowEnergy && cooldownText.length > 0);
  btn.disabled = locked;

  if (locked) {
    setTextIfChanged(subEl, 'VERR.');
  } else if (ready) {
    setTextIfChanged(subEl, 'PRÊT');
  } else if (lowEnergy) {
    setTextIfChanged(subEl, 'NRJ');
  } else if (cooldownText.length > 0) {
    setTextIfChanged(subEl, cooldownText);
  } else {
    setTextIfChanged(subEl, '—');
  }
}

export class TouchControlsController {
  private readonly callbacks: TouchControlsCallbacks;
  private readonly root: HTMLDivElement;

  private readonly leftBase: HTMLDivElement;
  private readonly leftThumb: HTMLDivElement;
  private readonly rightBase: HTMLDivElement;
  private readonly rightThumb: HTMLDivElement;

  private readonly boostBtn: HTMLButtonElement;
  private readonly brakeBtn: HTMLButtonElement;
  private readonly warpBtn: HTMLButtonElement;
  private readonly warpSubEl: HTMLElement;
  private readonly empBtn: HTMLButtonElement;
  private readonly empSubEl: HTMLElement;
  private readonly dockBtn: HTMLButtonElement;

  private readonly zoomInBtn: HTMLButtonElement;
  private readonly zoomOutBtn: HTMLButtonElement;
  private readonly galaxyBtn: HTMLButtonElement;

  private mode: TouchMode;
  private hudVisible = false;
  private active = false;

  private readonly leftJoy = createJoystickState();
  private readonly rightJoy = createJoystickState();
  private boostPointerId: number | null = null;
  private brakePointerId: number | null = null;

  private coarseMedia: MediaQueryList | null = null;
  private readonly cleanups: Array<() => void> = [];

  constructor(callbacks: TouchControlsCallbacks, initialMode: TouchMode = 'auto') {
    this.callbacks = callbacks;
    this.mode = initialMode;

    const root = document.createElement('div');
    root.className = 'touch-controls-layer is-hidden';
    root.setAttribute('aria-hidden', 'true');
    root.innerHTML = `
      <div class="touch-zoom-cluster" role="group" aria-label="Zoom">
        <button type="button" class="touch-zoom-btn touch-zoom-in" aria-label="Zoom avant">+</button>
        <button type="button" class="touch-zoom-btn touch-zoom-out" aria-label="Zoom arrière">−</button>
        <button type="button" class="touch-zoom-btn touch-zoom-galaxy" aria-label="Vue galaxie">GAL</button>
      </div>

      <button type="button" class="touch-btn touch-btn-dock is-hidden" aria-label="Arrimer ou décoller">ARRIMER</button>

      <div class="touch-joystick touch-joystick-left" role="application" aria-label="Déplacement">
        <div class="touch-joystick-ring"></div>
        <div class="touch-joystick-thumb"></div>
      </div>

      <div class="touch-right-cluster">
        <div class="touch-actions-arc" role="group" aria-label="Actions">
          <button type="button" class="touch-btn touch-btn-warp" aria-label="Warp">
            <span class="touch-btn-label">WARP</span>
            <span class="touch-btn-sub">PRÊT</span>
          </button>
          <button type="button" class="touch-btn touch-btn-emp" aria-label="EMP">
            <span class="touch-btn-label">EMP</span>
            <span class="touch-btn-sub">PRÊT</span>
          </button>
          <button type="button" class="touch-btn touch-btn-boost" aria-label="Boost">
            <span class="touch-btn-label">BOOST</span>
          </button>
          <button type="button" class="touch-btn touch-btn-brake" aria-label="Frein">
            <span class="touch-btn-label">FREIN</span>
          </button>
        </div>
        <div class="touch-joystick touch-joystick-right" role="application" aria-label="Visée et tir">
          <div class="touch-joystick-ring"></div>
          <div class="touch-joystick-thumb"></div>
        </div>
      </div>
    `;

    document.body.appendChild(root);
    this.root = root;

    this.leftBase = queryRequired<HTMLDivElement>(root, '.touch-joystick-left');
    this.leftThumb = queryRequired<HTMLDivElement>(this.leftBase, '.touch-joystick-thumb');
    this.rightBase = queryRequired<HTMLDivElement>(root, '.touch-joystick-right');
    this.rightThumb = queryRequired<HTMLDivElement>(this.rightBase, '.touch-joystick-thumb');

    this.boostBtn = queryRequired<HTMLButtonElement>(root, '.touch-btn-boost');
    this.brakeBtn = queryRequired<HTMLButtonElement>(root, '.touch-btn-brake');
    this.warpBtn = queryRequired<HTMLButtonElement>(root, '.touch-btn-warp');
    this.warpSubEl = queryRequired<HTMLElement>(this.warpBtn, '.touch-btn-sub');
    this.empBtn = queryRequired<HTMLButtonElement>(root, '.touch-btn-emp');
    this.empSubEl = queryRequired<HTMLElement>(this.empBtn, '.touch-btn-sub');
    this.dockBtn = queryRequired<HTMLButtonElement>(root, '.touch-btn-dock');

    this.zoomInBtn = queryRequired<HTMLButtonElement>(root, '.touch-zoom-in');
    this.zoomOutBtn = queryRequired<HTMLButtonElement>(root, '.touch-zoom-out');
    this.galaxyBtn = queryRequired<HTMLButtonElement>(root, '.touch-zoom-galaxy');

    this.bindJoystick(this.leftBase, this.leftThumb, this.leftJoy, MOVE_DEADZONE);
    this.bindJoystick(this.rightBase, this.rightThumb, this.rightJoy, AIM_DEADZONE);
    this.bindHoldButton(this.boostBtn, 'boost');
    this.bindHoldButton(this.brakeBtn, 'brake');
    this.bindTapButton(this.warpBtn, () => this.callbacks.onWarpDash());
    this.bindTapButton(this.empBtn, () => this.callbacks.onEmpNova());
    this.bindTapButton(this.dockBtn, () => this.callbacks.onDockClick());
    this.bindTapButton(this.zoomInBtn, () => this.callbacks.onZoomIn());
    this.bindTapButton(this.zoomOutBtn, () => this.callbacks.onZoomOut());
    this.bindTapButton(this.galaxyBtn, () => this.callbacks.onToggleGalaxyView());

    this.bindGlobalSafetyListeners();
    this.syncVisibility();
  }

  public setMode(mode: TouchMode): void {
    if (this.mode === mode) return;
    this.mode = mode;
    this.syncVisibility();
  }

  public isActive(): boolean {
    return this.active;
  }

  public getSnapshot(): TouchControlsStateSnapshot {
    const firing = this.active && this.rightJoy.pointerId !== null && this.rightJoy.deflection > AIM_DEADZONE;
    return {
      active: this.active,
      moveWorldX: this.active ? this.leftJoy.x : 0,
      moveWorldY: this.active ? this.leftJoy.y : 0,
      aimDirX: this.active ? this.rightJoy.x : 0,
      aimDirY: this.active ? this.rightJoy.y : 0,
      firing,
      boost: this.active && this.boostPointerId !== null,
      brake: this.active && this.brakePointerId !== null,
    };
  }

  public update(state: TouchHudUpdate): void {
    this.hudVisible = state.visible;
    this.syncVisibility();

    updateAbilityButton(
      this.warpBtn,
      this.warpSubEl,
      state.warpReady,
      state.warpLocked,
      state.warpCooldownText,
      state.warpLowEnergy,
    );
    updateAbilityButton(
      this.empBtn,
      this.empSubEl,
      state.empReady,
      state.empLocked,
      state.empCooldownText,
      state.empLowEnergy,
    );

    const showDock = state.canDock || state.docked;
    this.dockBtn.classList.toggle('is-hidden', !showDock);
    this.dockBtn.classList.toggle('is-docked', state.docked);
    setTextIfChanged(this.dockBtn, state.docked ? 'DÉCOLLER' : 'ARRIMER');

    this.galaxyBtn.classList.toggle('is-active', state.isGalaxyView);
    setTextIfChanged(this.galaxyBtn, state.isGalaxyView ? '⌖' : 'GAL');
  }

  public clear(): void {
    this.resetJoystick(this.leftBase, this.leftThumb, this.leftJoy);
    this.resetJoystick(this.rightBase, this.rightThumb, this.rightJoy);
    this.boostPointerId = null;
    this.brakePointerId = null;
    this.boostBtn.classList.remove('is-pressed');
    this.brakeBtn.classList.remove('is-pressed');
  }

  public dispose(): void {
    this.clear();
    for (let i = 0; i < this.cleanups.length; i++) {
      this.cleanups[i]();
    }
    this.cleanups.length = 0;
    this.root.remove();
  }

  private computeShouldEnable(): boolean {
    if (this.mode === 'on') return true;
    if (this.mode === 'off') return false;
    return isTouchDevice();
  }

  private syncVisibility(): void {
    const enabled = this.computeShouldEnable();
    const shouldBeActive = enabled && this.hudVisible;
    if (this.active && !shouldBeActive) {
      this.clear();
    }
    this.active = shouldBeActive;
    this.root.classList.toggle('is-hidden', !shouldBeActive);
    this.root.setAttribute('aria-hidden', shouldBeActive ? 'false' : 'true');
  }

  private listen<K extends keyof HTMLElementEventMap>(
    target: HTMLElement,
    type: K,
    handler: (ev: HTMLElementEventMap[K]) => void,
    options?: AddEventListenerOptions,
  ): void {
    const wrapped = handler as EventListener;
    target.addEventListener(type, wrapped, options);
    this.cleanups.push(() => target.removeEventListener(type, wrapped, options));
  }

  private bindJoystick(
    base: HTMLDivElement,
    thumb: HTMLDivElement,
    joy: JoystickState,
    deadzone: number,
  ): void {
    const updateFromEvent = (ev: PointerEvent): void => {
      const dx = ev.clientX - joy.centerX;
      const dy = ev.clientY - joy.centerY;
      const dist = Math.hypot(dx, dy);
      const clampedDist = Math.min(dist, joy.maxRadius);
      const ratio = dist > 0 ? clampedDist / dist : 0;
      const offsetX = dx * ratio;
      const offsetY = dy * ratio;

      thumb.style.transform = `translate3d(${offsetX.toFixed(1)}px, ${offsetY.toFixed(1)}px, 0)`;

      const result = applyDeadzone(dx, dy, joy.maxRadius, deadzone);
      joy.x = result.x;
      joy.y = result.y;
      joy.deflection = result.deflection;
      base.classList.toggle('is-firing', base === this.rightBase && joy.deflection > deadzone);
    };

    const onDown = (ev: PointerEvent): void => {
      if (!this.active || joy.pointerId !== null) return;
      ev.preventDefault();
      ev.stopPropagation();

      const rect = base.getBoundingClientRect();
      joy.pointerId = ev.pointerId;
      joy.centerX = rect.left + rect.width * 0.5;
      joy.centerY = rect.top + rect.height * 0.5;
      joy.maxRadius = Math.max(24, rect.width * 0.36);

      base.classList.add('is-active');
      try {
        base.setPointerCapture(ev.pointerId);
      } catch {
        // Ignore capture errors on synthetic events.
      }
      updateFromEvent(ev);
    };

    const onMove = (ev: PointerEvent): void => {
      if (joy.pointerId !== ev.pointerId) return;
      ev.preventDefault();
      updateFromEvent(ev);
    };

    const onEnd = (ev: PointerEvent): void => {
      if (joy.pointerId !== ev.pointerId) return;
      ev.preventDefault();
      this.resetJoystick(base, thumb, joy);
    };

    this.listen(base, 'pointerdown', onDown, { passive: false });
    this.listen(base, 'pointermove', onMove, { passive: false });
    this.listen(base, 'pointerup', onEnd, { passive: false });
    this.listen(base, 'pointercancel', onEnd, { passive: false });
    this.listen(base, 'lostpointercapture', onEnd);
  }

  private resetJoystick(base: HTMLDivElement, thumb: HTMLDivElement, joy: JoystickState): void {
    joy.pointerId = null;
    joy.x = 0;
    joy.y = 0;
    joy.deflection = 0;
    thumb.style.transform = 'translate3d(0px, 0px, 0px)';
    base.classList.remove('is-active', 'is-firing');
  }

  private bindHoldButton(btn: HTMLButtonElement, kind: 'boost' | 'brake'): void {
    const getPointerId = (): number | null =>
      kind === 'boost' ? this.boostPointerId : this.brakePointerId;
    const setPointerId = (id: number | null): void => {
      if (kind === 'boost') {
        this.boostPointerId = id;
      } else {
        this.brakePointerId = id;
      }
    };

    const onDown = (ev: PointerEvent): void => {
      if (!this.active || getPointerId() !== null) return;
      ev.preventDefault();
      ev.stopPropagation();
      setPointerId(ev.pointerId);
      btn.classList.add('is-pressed');
      try {
        btn.setPointerCapture(ev.pointerId);
      } catch {
        // Ignore capture errors on synthetic events.
      }
    };

    const onEnd = (ev: PointerEvent): void => {
      if (getPointerId() !== ev.pointerId) return;
      ev.preventDefault();
      setPointerId(null);
      btn.classList.remove('is-pressed');
    };

    this.listen(btn, 'pointerdown', onDown, { passive: false });
    this.listen(btn, 'pointerup', onEnd, { passive: false });
    this.listen(btn, 'pointercancel', onEnd, { passive: false });
    this.listen(btn, 'lostpointercapture', onEnd);
  }

  private bindTapButton(btn: HTMLButtonElement, action: () => void): void {
    const onDown = (ev: PointerEvent): void => {
      if (!this.active || btn.disabled) return;
      ev.preventDefault();
      ev.stopPropagation();
      btn.classList.add('is-pressed');
      action();
    };

    const onEnd = (): void => {
      btn.classList.remove('is-pressed');
    };

    this.listen(btn, 'pointerdown', onDown, { passive: false });
    this.listen(btn, 'pointerup', onEnd);
    this.listen(btn, 'pointercancel', onEnd);
    this.listen(btn, 'pointerleave', onEnd);
  }

  private bindGlobalSafetyListeners(): void {
    const onClear = (): void => {
      this.clear();
    };
    const onVisibility = (): void => {
      if (document.hidden) {
        this.clear();
      }
    };
    const onPointerCancel = (): void => {
      this.clear();
    };

    window.addEventListener('blur', onClear);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pointercancel', onPointerCancel);
    this.cleanups.push(() => {
      window.removeEventListener('blur', onClear);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pointercancel', onPointerCancel);
    });

    if (typeof window.matchMedia === 'function') {
      this.coarseMedia = window.matchMedia('(pointer: coarse)');
      const onMediaChange = (): void => {
        if (this.mode === 'auto') {
          this.syncVisibility();
        }
      };
      if (typeof this.coarseMedia.addEventListener === 'function') {
        this.coarseMedia.addEventListener('change', onMediaChange);
        this.cleanups.push(() => this.coarseMedia?.removeEventListener('change', onMediaChange));
      }
    }
  }
}
