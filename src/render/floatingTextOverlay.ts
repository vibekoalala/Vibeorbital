import { clamp } from '../core/math';
import type { FloatingText } from '../game/types';
import type { Vec2 } from '../simulation/body';
import type { CameraState } from './cameraState';

const FLOATING_TEXT_POOL_SIZE = 24;

interface FloatingTextSlot {
  el: HTMLDivElement;
  text: string;
  color: string;
  opacity: string;
  transform: string;
  visible: boolean;
}

/**
 * Manages the pooled DOM overlay for world-space floating combat/loot numbers,
 * dirty-checking each slot property before writing to the DOM.
 */
export class FloatingTextOverlay {
  private readonly floatingTextLayer: HTMLDivElement;
  private readonly pool: FloatingTextSlot[] = [];
  private readonly screenPosScratch: Vec2 = { x: 0, y: 0 };

  constructor() {
    this.floatingTextLayer = document.createElement('div');
    this.floatingTextLayer.className = 'floating-text-layer';
    this.floatingTextLayer.style.position = 'fixed';
    this.floatingTextLayer.style.inset = '0';
    this.floatingTextLayer.style.pointerEvents = 'none';
    this.floatingTextLayer.style.overflow = 'hidden';

    for (let i = 0; i < FLOATING_TEXT_POOL_SIZE; i++) {
      const el = document.createElement('div');
      el.className = 'floating-world-text';
      el.style.position = 'absolute';
      el.style.left = '0';
      el.style.top = '0';
      el.style.pointerEvents = 'none';
      el.style.whiteSpace = 'nowrap';
      el.style.display = 'none';
      this.floatingTextLayer.appendChild(el);
      this.pool.push({
        el,
        text: '',
        color: '',
        opacity: '',
        transform: '',
        visible: false,
      });
    }

    document.body.appendChild(this.floatingTextLayer);
  }

  public update(
    floatingTexts: readonly FloatingText[],
    camera: CameraState,
    screenW: number,
    screenH: number,
  ): void {
    const pool = this.pool;

    for (let i = 0; i < pool.length; i++) {
      const slot = pool[i];
      if (i >= floatingTexts.length) {
        if (slot.visible) {
          slot.el.style.display = 'none';
          slot.visible = false;
        }
        continue;
      }

      const ft = floatingTexts[i];
      const sp = camera.worldToScreenInto(ft.x, ft.y, screenW, screenH, this.screenPosScratch);
      if (sp.x < -120 || sp.x > screenW + 120 || sp.y < -80 || sp.y > screenH + 80) {
        if (slot.visible) {
          slot.el.style.display = 'none';
          slot.visible = false;
        }
        continue;
      }

      const progress = ft.duration > 0 ? clamp(ft.age / ft.duration, 0, 1) : 1;
      const opacity = progress > 0.6 ? clamp((1 - progress) / 0.4, 0, 1) : 1;
      const opacityStr = opacity.toFixed(3);
      const transformStr = `translate3d(${sp.x.toFixed(1)}px, ${sp.y.toFixed(1)}px, 0) translate(-50%, -50%)`;

      if (slot.text !== ft.text) {
        slot.el.textContent = ft.text;
        slot.text = ft.text;
      }
      if (slot.color !== ft.color) {
        slot.el.style.color = ft.color;
        slot.color = ft.color;
      }
      if (slot.opacity !== opacityStr) {
        slot.el.style.opacity = opacityStr;
        slot.opacity = opacityStr;
      }
      if (slot.transform !== transformStr) {
        slot.el.style.transform = transformStr;
        slot.transform = transformStr;
      }
      if (!slot.visible) {
        slot.el.style.display = 'block';
        slot.visible = true;
      }
    }
  }

  public clear(): void {
    for (let i = 0; i < this.pool.length; i++) {
      const slot = this.pool[i];
      if (slot.visible) {
        slot.el.style.display = 'none';
        slot.visible = false;
      }
    }
  }

  public dispose(): void {
    this.clear();
    this.floatingTextLayer.remove();
  }
}
