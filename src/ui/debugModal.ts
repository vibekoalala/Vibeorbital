import { ENEMY_SPECS } from '../game/enemyConfig';
import type { EnemyType } from '../game/types';
import { queryRequired } from './dom';

export interface DebugTeleportTarget {
  label: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export interface DebugModalCallbacks {
  onDockNearest: () => void;
  onAddDebris: (amount: number) => void;
  onAddShards: (amount: number) => void;
  onSpawnEnemies: (type: EnemyType, count: number, elite: boolean) => void;
  onClearEnemies: () => void;
  onTeleport: (target: DebugTeleportTarget) => void;
  onTeleportXY: (x: number, y: number) => void;
  onHeal: () => void;
  onUnlockWeapons: () => void;
  onMaxUpgrades: () => void;
  onAddXp: (amount: number) => void;
  onToggleInvincible: () => void;
  onOpenBalance?: () => void;
  /** Returns the current run seed string for read-only display in the panel. */
  getRunSeed?: () => string;
  /** Called when the panel opens so the caller can supply fresh teleport targets. */
  getTeleportTargets: () => DebugTeleportTarget[];
}

const ENEMY_TYPES = Object.keys(ENEMY_SPECS) as EnemyType[];

/** Panneau de debug/triche (double-clic sur le bouton Performances). */
export class DebugModalController {
  private readonly root: HTMLElement;
  private readonly callbacks: DebugModalCallbacks;
  private readonly seedInput: HTMLInputElement;
  private readonly enemySelect: HTMLSelectElement;
  private readonly countInput: HTMLInputElement;
  private readonly eliteInput: HTMLInputElement;
  private readonly teleportSelect: HTMLSelectElement;
  private readonly xInput: HTMLInputElement;
  private readonly yInput: HTMLInputElement;
  private targets: DebugTeleportTarget[] = [];

  constructor(callbacks: DebugModalCallbacks, mountParent: HTMLElement = document.body) {
    this.callbacks = callbacks;
    this.root = document.createElement('aside');
    this.root.className = 'debug-panel';
    this.root.hidden = true;
    const enemyOptions = ENEMY_TYPES.map(
      (t) => `<option value="${t}">${ENEMY_SPECS[t].label}</option>`,
    ).join('');
    this.root.innerHTML = `
      <div class="debug-header"><strong>🛠 DEBUG / TRICHE</strong><button type="button" data-act="close">✕</button></div>
      <section>
        <h4>Seed de run</h4>
        <div class="debug-row">
          <input data-role="seed" type="text" readonly class="debug-seed-input" aria-label="Seed de la run courante" />
        </div>
      </section>
      <section>
        <h4>Équilibrage</h4>
        <button type="button" data-act="balance">⚖ Laboratoire DPS / TTK (#balance)</button>
      </section>
      <section>
        <h4>Station</h4>
        <button type="button" data-act="dock">⚓ Accoster à la station la plus proche</button>
      </section>
      <section>
        <h4>Ressources</h4>
        <div class="debug-row">
          <button type="button" data-act="debris" data-n="1000">+1 000 ◆</button>
          <button type="button" data-act="debris" data-n="10000">+10 000 ◆</button>
          <button type="button" data-act="shards" data-n="100">+100 ✦</button>
          <button type="button" data-act="shards" data-n="1000">+1 000 ✦</button>
        </div>
      </section>
      <section>
        <h4>Ennemis</h4>
        <div class="debug-row">
          <select data-role="enemy">${enemyOptions}</select>
          <input data-role="count" type="number" min="1" max="50" value="1" />
          <label><input data-role="elite" type="checkbox" /> Élite</label>
        </div>
        <div class="debug-row">
          <button type="button" data-act="spawn">Faire apparaître</button>
          <button type="button" data-act="clear">Tout supprimer</button>
        </div>
      </section>
      <section>
        <h4>Téléportation</h4>
        <div class="debug-row">
          <select data-role="teleport"></select>
          <button type="button" data-act="tp">Aller</button>
        </div>
        <div class="debug-row">
          <input data-role="x" type="number" placeholder="x" />
          <input data-role="y" type="number" placeholder="y" />
          <button type="button" data-act="tpxy">Aller (x,y)</button>
        </div>
      </section>
      <section>
        <h4>Vaisseau</h4>
        <div class="debug-row">
          <button type="button" data-act="heal">❤ Soin complet</button>
          <button type="button" data-act="invincible">🛡 Invincible</button>
          <button type="button" data-act="weapons">🔫 Toutes les armes</button>
          <button type="button" data-act="upgrades">⬆ Améliorations max</button>
          <button type="button" data-act="xp">+500 XP (perk)</button>
        </div>
      </section>
    `;
    this.seedInput = queryRequired(this.root, '[data-role="seed"]');
    this.enemySelect = queryRequired(this.root, '[data-role="enemy"]');
    this.countInput = queryRequired(this.root, '[data-role="count"]');
    this.eliteInput = queryRequired(this.root, '[data-role="elite"]');
    this.teleportSelect = queryRequired(this.root, '[data-role="teleport"]');
    this.xInput = queryRequired(this.root, '[data-role="x"]');
    this.yInput = queryRequired(this.root, '[data-role="y"]');

    this.root.addEventListener('click', (ev) => this.onClick(ev));
    // Ne pas laisser les touches de jeu (ZQSD…) agir pendant la saisie.
    this.root.addEventListener('keydown', (ev) => {
      if ((ev.target as HTMLElement).tagName === 'INPUT') ev.stopPropagation();
    });
    mountParent.appendChild(this.root);
  }

  public isOpen(): boolean {
    return !this.root.hidden;
  }

  public toggle(): void {
    if (this.isOpen()) this.hide();
    else this.show();
  }

  public show(): void {
    this.seedInput.value = this.callbacks.getRunSeed?.() ?? '';
    this.targets = this.callbacks.getTeleportTargets();
    this.teleportSelect.innerHTML = this.targets
      .map((t, i) => `<option value="${i}">${t.label}</option>`)
      .join('');
    this.root.hidden = false;
  }

  public hide(): void {
    this.root.hidden = true;
  }

  private onClick(ev: MouseEvent): void {
    const btn = (ev.target as HTMLElement).closest<HTMLButtonElement>('button[data-act]');
    if (!btn) return;
    const n = Number(btn.dataset.n ?? 0);
    const cb = this.callbacks;
    switch (btn.dataset.act) {
      case 'close':
        this.hide();
        break;
      case 'balance':
        cb.onOpenBalance?.();
        break;
      case 'dock':
        cb.onDockNearest();
        break;
      case 'debris':
        cb.onAddDebris(n);
        break;
      case 'shards':
        cb.onAddShards(n);
        break;
      case 'spawn': {
        const count = Math.max(1, Math.min(50, Math.floor(Number(this.countInput.value) || 1)));
        cb.onSpawnEnemies(this.enemySelect.value as EnemyType, count, this.eliteInput.checked);
        break;
      }
      case 'clear':
        cb.onClearEnemies();
        break;
      case 'tp': {
        const target = this.targets[Number(this.teleportSelect.value)];
        if (target) cb.onTeleport(target);
        break;
      }
      case 'tpxy': {
        const x = Number(this.xInput.value);
        const y = Number(this.yInput.value);
        if (Number.isFinite(x) && Number.isFinite(y) && this.xInput.value && this.yInput.value) {
          cb.onTeleportXY(x, y);
        }
        break;
      }
      case 'heal':
        cb.onHeal();
        break;
      case 'invincible':
        cb.onToggleInvincible();
        break;
      case 'weapons':
        cb.onUnlockWeapons();
        break;
      case 'upgrades':
        cb.onMaxUpgrades();
        break;
      case 'xp':
        cb.onAddXp(500);
        break;
    }
    btn.blur();
  }
}
