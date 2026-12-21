import type { AssistOrientation, BrakeMode, ControlInput } from '../sim/types';

export interface ControllerCallbacks {
  onTogglePauseMap: () => void;
  onToggleBrakeMode: () => void;
  onToggleRendezvousAid: () => void;
  onCycleTarget: () => void;
  onReset: () => void;
  onToggleTuning: () => void;
  onSetAssist: (mode: AssistOrientation) => void;
}

export class InputController {
  private keys = new Set<string>();
  public brakeMode: BrakeMode = 'rear-axis';
  public assistOrientation: AssistOrientation = 'none';
  private callbacks: ControllerCallbacks;

  private onKeyDownBound: (e: KeyboardEvent) => void;
  private onKeyUpBound: (e: KeyboardEvent) => void;
  private onBlurBound: () => void;

  constructor(callbacks: ControllerCallbacks) {
    this.callbacks = callbacks;
    this.onKeyDownBound = (e) => this.handleKeyDown(e);
    this.onKeyUpBound = (e) => this.handleKeyUp(e);
    this.onBlurBound = () => this.keys.clear();

    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    window.addEventListener('blur', this.onBlurBound);
  }

  private isEditableTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    const tag = target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (this.isEditableTarget(e.target)) return;

    const code = e.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(code)) {
      e.preventDefault();
    }

    if (e.repeat) return;

    this.keys.add(code);

    // Manual turn cancels assist orientation for immediate responsiveness
    if (code === 'KeyA' || code === 'KeyD' || code === 'ArrowLeft' || code === 'ArrowRight') {
      if (this.assistOrientation !== 'none') {
        this.assistOrientation = 'none';
        this.callbacks.onSetAssist('none');
      }
    }

    switch (code) {
      case 'KeyM':
      case 'Space':
        this.callbacks.onTogglePauseMap();
        break;
      case 'KeyB':
        this.callbacks.onToggleBrakeMode();
        break;
      case 'KeyV':
        this.callbacks.onToggleRendezvousAid();
        break;
      case 'Tab':
        this.callbacks.onCycleTarget();
        break;
      case 'KeyR':
        this.callbacks.onReset();
        break;
      case 'KeyP':
        this.callbacks.onToggleTuning();
        break;
      case 'KeyQ':
        this.toggleAssist('prograde');
        break;
      case 'KeyE':
        this.toggleAssist('retrograde');
        break;
      case 'KeyT':
        this.toggleAssist('target');
        break;
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.code);
  }

  private toggleAssist(mode: AssistOrientation): void {
    this.assistOrientation = this.assistOrientation === mode ? 'none' : mode;
    this.callbacks.onSetAssist(this.assistOrientation);
  }

  public getInput(): ControlInput {
    const k = this.keys;
    return {
      thrustForward: k.has('KeyW') || k.has('ArrowUp'),
      brake: k.has('KeyS') || k.has('ArrowDown'),
      turnLeft: k.has('KeyA') || k.has('ArrowLeft'),
      turnRight: k.has('KeyD') || k.has('ArrowRight'),
      brakeMode: this.brakeMode,
      assistOrientation: this.assistOrientation,
    };
  }

  public destroy(): void {
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    window.removeEventListener('blur', this.onBlurBound);
  }
}
