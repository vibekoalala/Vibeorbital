import type { PlayerControlsState } from '../game/types';

export interface InputControllerCallbacks {
  onAnyKey?: () => void;
  onTogglePerf: () => void;
  onToggleMute: () => void;
  onCycleMusic?: () => void;
  onToggleInvincible: () => void;
  onWarpDash: () => void;
  onEmpNova: () => void;
  onDockOrUndock: () => void;
  onEscape: () => void;
  onTogglePause: () => void;
  onRecenterCamera: () => void;
  onToggleGalaxyView: () => void;
  onPickPerkIndex: (index: number) => void;
  onSelectWeaponIndex: (index: number) => void;
  onClearInputs?: () => void;
  isHomeScreen: () => boolean;
  isPerkDraftOpen: () => boolean;
}

export interface TouchInputSnapshot {
  active: boolean;
  moveWorldX: number;
  moveWorldY: number;
  aimDirX: number;
  aimDirY: number;
  firing: boolean;
  boost: boolean;
  brake: boolean;
}

export interface SyncControlsOptions {
  disabled: boolean;
  firing: boolean;
  aimWorldX: number;
  aimWorldY: number;
  touch?: TouchInputSnapshot | null;
}

const PREVENT_DEFAULT_CODES = new Set([
  'Space',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
]);

/**
 * Manages keyboard flight inputs (`pressedKeys` + {@link PlayerControlsState}) and
 * delegates high-level hotkeys via typed callbacks. Supports both AZERTY and QWERTY
 * via physical `KeyboardEvent.code`.
 */
export class InputController {
  public readonly pressedKeys = new Set<string>();
  public readonly controls: PlayerControlsState = {
    up: false,
    down: false,
    left: false,
    right: false,
    boost: false,
    brake: false,
    firing: false,
    aimWorldX: 0,
    aimWorldY: 0,
    moveWorldX: 0,
    moveWorldY: 0,
    aimAngle: null,
  };

  private touchInput: TouchInputSnapshot | null = null;
  private readonly callbacks: InputControllerCallbacks;
  private readonly target: Window;
  private readonly onKeyDownBound: (e: KeyboardEvent) => void;
  private readonly onKeyUpBound: (e: KeyboardEvent) => void;
  private readonly onBlurBound: () => void;

  constructor(callbacks: InputControllerCallbacks, target: Window = window) {
    this.callbacks = callbacks;
    this.target = target;

    this.onKeyDownBound = (e) => this.handleKeyDown(e);
    this.onKeyUpBound = (e) => {
      this.pressedKeys.delete(e.code);
    };
    this.onBlurBound = () => {
      this.clearAllInputs();
    };

    this.target.addEventListener('keydown', this.onKeyDownBound);
    this.target.addEventListener('keyup', this.onKeyUpBound);
    this.target.addEventListener('blur', this.onBlurBound);
  }

  public dispose(): void {
    this.target.removeEventListener('keydown', this.onKeyDownBound);
    this.target.removeEventListener('keyup', this.onKeyUpBound);
    this.target.removeEventListener('blur', this.onBlurBound);
  }

  public setTouchInput(snapshot: TouchInputSnapshot | null): void {
    this.touchInput = snapshot;
  }

  public clearTouchInput(): void {
    this.touchInput = null;
    this.controls.moveWorldX = 0;
    this.controls.moveWorldY = 0;
    this.controls.aimAngle = null;
  }

  public clearAllInputs(): void {
    this.pressedKeys.clear();
    this.touchInput = null;
    this.controls.up = false;
    this.controls.down = false;
    this.controls.left = false;
    this.controls.right = false;
    this.controls.boost = false;
    this.controls.brake = false;
    this.controls.firing = false;
    this.controls.moveWorldX = 0;
    this.controls.moveWorldY = 0;
    this.controls.aimAngle = null;
    this.callbacks.onClearInputs?.();
  }

  public syncControls(opts: SyncControlsOptions): void {
    if (opts.disabled) {
      this.controls.up = false;
      this.controls.down = false;
      this.controls.left = false;
      this.controls.right = false;
      this.controls.boost = false;
      this.controls.brake = false;
      this.controls.firing = false;
      this.controls.moveWorldX = 0;
      this.controls.moveWorldY = 0;
      this.controls.aimAngle = null;
      return;
    }

    const touch = opts.touch !== undefined ? opts.touch : this.touchInput;
    const touchActive = Boolean(touch && touch.active);

    const mwX =
      touchActive && touch && Number.isFinite(touch.moveWorldX) ? touch.moveWorldX : 0;
    const mwY =
      touchActive && touch && Number.isFinite(touch.moveWorldY) ? touch.moveWorldY : 0;
    const hasTouchMove = Math.hypot(mwX, mwY) > 0;

    let aimAngle: number | null = null;
    if (
      touchActive &&
      touch &&
      Number.isFinite(touch.aimDirX) &&
      Number.isFinite(touch.aimDirY) &&
      Math.hypot(touch.aimDirX, touch.aimDirY) > 0.01
    ) {
      aimAngle = Math.atan2(touch.aimDirY, touch.aimDirX);
    }

    this.controls.up = this.pressedKeys.has('KeyW') || this.pressedKeys.has('ArrowUp');
    this.controls.down = this.pressedKeys.has('KeyS') || this.pressedKeys.has('ArrowDown');
    this.controls.left = this.pressedKeys.has('KeyA') || this.pressedKeys.has('ArrowLeft');
    this.controls.right = this.pressedKeys.has('KeyD') || this.pressedKeys.has('ArrowRight');
    this.controls.boost =
      this.pressedKeys.has('Space') || (touchActive && Boolean(touch?.boost));
    this.controls.brake =
      this.pressedKeys.has('ShiftLeft') ||
      this.pressedKeys.has('ShiftRight') ||
      (touchActive && Boolean(touch?.brake));
    this.controls.firing = opts.firing || (touchActive && Boolean(touch?.firing));
    this.controls.aimWorldX = opts.aimWorldX;
    this.controls.aimWorldY = opts.aimWorldY;
    this.controls.moveWorldX = hasTouchMove ? mwX : 0;
    this.controls.moveWorldY = hasTouchMove ? mwY : 0;
    this.controls.aimAngle = aimAngle;
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (e.code === 'F3') {
      e.preventDefault();
      if (e.repeat) return;
      this.callbacks.onTogglePerf();
      return;
    }

    this.callbacks.onAnyKey?.();

    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
      return;
    }

    if (PREVENT_DEFAULT_CODES.has(e.code)) {
      e.preventDefault();
    }

    if (e.repeat) return;

    if (e.key.toLowerCase() === 'm') {
      this.callbacks.onToggleMute();
      return;
    }

    if (e.key.toLowerCase() === 'n') {
      this.callbacks.onCycleMusic?.();
      return;
    }

    if (this.callbacks.isHomeScreen()) return;

    if (this.callbacks.isPerkDraftOpen()) {
      if (e.code.startsWith('Digit')) {
        const idx = Number.parseInt(e.code.slice(5), 10) - 1;
        if (Number.isFinite(idx) && idx >= 0) {
          this.callbacks.onPickPerkIndex(idx);
        }
      }
      return;
    }

    switch (e.code) {
      case 'KeyI':
        this.callbacks.onToggleInvincible();
        return;
      case 'KeyX':
        this.callbacks.onWarpDash();
        return;
      case 'KeyC':
        this.callbacks.onEmpNova();
        return;
      case 'KeyE':
        this.callbacks.onDockOrUndock();
        return;
      case 'Escape':
        this.callbacks.onEscape();
        return;
      case 'KeyP':
        this.callbacks.onTogglePause();
        return;
      case 'KeyF':
        this.callbacks.onRecenterCamera();
        return;
      case 'KeyG':
        this.callbacks.onToggleGalaxyView();
        return;
    }

    if (e.code.startsWith('Digit')) {
      const idx = Number.parseInt(e.code.slice(5), 10) - 1;
      if (Number.isFinite(idx) && idx >= 0) {
        this.callbacks.onSelectWeaponIndex(idx);
      }
      return;
    }

    this.pressedKeys.add(e.code);
  }
}
