import { getEmpStats, getWarpStats, WEAPON_ORDER, WEAPONS } from '../../game/catalog';
import type { PlayerShip, WeaponId } from '../../game/types';
import { queryRequired, setTextIfChanged, toHexColor } from '../dom';

export interface HudActionBarsCallbacks {
  onTriggerWarp: () => void;
  onTriggerEmp: () => void;
  onSelectWeapon: (id: WeaponId) => void;
}

export class HudActionBars {
  private readonly abilityBarEl: HTMLDivElement;
  private readonly hotbarEl: HTMLDivElement;
  private readonly warpBtn: HTMLButtonElement;
  private readonly warpStatusEl: HTMLSpanElement;
  private readonly empBtn: HTMLButtonElement;
  private readonly empStatusEl: HTMLSpanElement;
  private readonly hotbarBtns = new Map<WeaponId, HTMLButtonElement>();
  private readonly onHotbarClick: (event: MouseEvent) => void;

  constructor(callbacks: HudActionBarsCallbacks) {
    this.abilityBarEl = document.createElement('div');
    this.abilityBarEl.className = 'ability-bar';
    this.abilityBarEl.innerHTML = `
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
    document.body.appendChild(this.abilityBarEl);

    this.hotbarEl = document.createElement('div');
    this.hotbarEl.className = 'weapon-hotbar';
    for (let i = 0; i < WEAPON_ORDER.length; i++) {
      const id = WEAPON_ORDER[i];
      const spec = WEAPONS[id];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'hotbar-slot';
      btn.dataset.weaponId = id;
      const hex = toHexColor(spec.color);
      btn.innerHTML = `
        <span class="slot-key">${i + 1}</span>
        <span class="slot-dot" style="background:${hex}"></span>
        <span class="slot-name">${spec.shortName}</span>
      `;
      btn.title = spec.name;
      this.hotbarBtns.set(id, btn);
      this.hotbarEl.appendChild(btn);
    }
    document.body.appendChild(this.hotbarEl);

    this.warpBtn = queryRequired<HTMLButtonElement>(this.abilityBarEl, '#btn-ability-warp');
    this.warpStatusEl = queryRequired<HTMLSpanElement>(this.abilityBarEl, '#ability-warp-status');
    this.empBtn = queryRequired<HTMLButtonElement>(this.abilityBarEl, '#btn-ability-emp');
    this.empStatusEl = queryRequired<HTMLSpanElement>(this.abilityBarEl, '#ability-emp-status');

    this.warpBtn.addEventListener('click', () => {
      callbacks.onTriggerWarp();
      this.warpBtn.blur();
    });
    this.empBtn.addEventListener('click', () => {
      callbacks.onTriggerEmp();
      this.empBtn.blur();
    });

    this.onHotbarClick = (event: MouseEvent): void => {
      const btn = (event.target as Element | null)?.closest<HTMLButtonElement>('button[data-weapon-id]');
      if (!btn || btn.disabled) return;
      const id = btn.dataset.weaponId as WeaponId | undefined;
      if (!id) return;
      btn.blur();
      callbacks.onSelectWeapon(id);
    };
    this.hotbarEl.addEventListener('click', this.onHotbarClick);
  }

  public sync(player: PlayerShip): void {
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
  }

  public dispose(): void {
    this.hotbarEl.removeEventListener('click', this.onHotbarClick);
    this.abilityBarEl.remove();
    this.hotbarEl.remove();
    this.hotbarBtns.clear();
  }

  private updateAbilityButton(
    btn: HTMLButtonElement,
    statusEl: HTMLSpanElement,
    unlocked: boolean,
    cooldown: number,
    lowEnergy: boolean,
  ): void {
    if (!unlocked) {
      setTextIfChanged(statusEl, 'En station');
      btn.disabled = true;
      if (btn.title !== 'Achetable en station orbitale') {
        btn.title = 'Achetable en station orbitale';
      }
      btn.classList.add('is-locked');
      btn.classList.remove('is-ready', 'is-cooldown', 'is-low-energy');
      return;
    }

    btn.disabled = false;
    if (btn.title !== '') btn.title = '';
    btn.classList.remove('is-locked');
    if (cooldown > 0) {
      setTextIfChanged(statusEl, `${cooldown.toFixed(1)} s`);
      btn.classList.add('is-cooldown');
      btn.classList.remove('is-ready');
    } else {
      setTextIfChanged(statusEl, 'Prêt');
      btn.classList.remove('is-cooldown');
      btn.classList.toggle('is-ready', !lowEnergy);
    }
    btn.classList.toggle('is-low-energy', lowEnergy);
  }
}
