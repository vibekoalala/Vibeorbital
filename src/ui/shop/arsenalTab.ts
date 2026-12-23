import {
  getUpgradeCost,
  getWeaponPrice,
  UPGRADE_ORDER,
  UPGRADES,
  WEAPON_ORDER,
  WEAPONS,
} from '../../game/catalog';
import {
  getAvailableUpgradesForStation,
  getAvailableWeaponsForStation,
  STATION_SPECIALTIES,
} from '../../game/trade';
import type { GameState, Station, UpgradeId, WeaponId } from '../../game/types';
import { queryRequired, renderLevelPips, toHexColor } from '../dom';

export interface ShopArsenalCallbacks {
  onSelectWeapon: (id: WeaponId) => void;
  onBuyUpgrade: (id: UpgradeId) => void;
}

export class ShopArsenalTab {
  private readonly callbacks: ShopArsenalCallbacks;
  private readonly weaponsHeadingEl: HTMLHeadingElement;
  private readonly upgradesHeadingEl: HTMLHeadingElement;
  private readonly weaponsListEl: HTMLDivElement;
  private readonly upgradesListEl: HTMLDivElement;
  private readonly onWeaponsClick: (event: MouseEvent) => void;
  private readonly onUpgradesClick: (event: MouseEvent) => void;

  constructor(panelEl: HTMLDivElement, callbacks: ShopArsenalCallbacks) {
    this.callbacks = callbacks;
    panelEl.innerHTML = `
      <div class="shop-grid">
        <section class="shop-col">
          <h3 class="shop-section-title" id="shop-weapons-heading">Armes en stock</h3>
          <div class="shop-items" id="shop-weapons-list"></div>
        </section>
        <section class="shop-col">
          <h3 class="shop-section-title" id="shop-upgrades-heading">Améliorations en stock</h3>
          <div class="shop-items" id="shop-upgrades-list"></div>
        </section>
      </div>
    `;

    this.weaponsHeadingEl = queryRequired<HTMLHeadingElement>(panelEl, '#shop-weapons-heading');
    this.upgradesHeadingEl = queryRequired<HTMLHeadingElement>(panelEl, '#shop-upgrades-heading');
    this.weaponsListEl = queryRequired<HTMLDivElement>(panelEl, '#shop-weapons-list');
    this.upgradesListEl = queryRequired<HTMLDivElement>(panelEl, '#shop-upgrades-list');

    this.onWeaponsClick = (event: MouseEvent): void => {
      const btn = (event.target as Element | null)?.closest<HTMLButtonElement>('button[data-weapon-id]');
      if (!btn || btn.disabled) return;
      const weaponId = btn.dataset.weaponId as WeaponId | undefined;
      if (!weaponId) return;
      btn.blur();
      this.callbacks.onSelectWeapon(weaponId);
    };

    this.onUpgradesClick = (event: MouseEvent): void => {
      const btn = (event.target as Element | null)?.closest<HTMLButtonElement>('button[data-upgrade-id]');
      if (!btn || btn.disabled) return;
      const upgradeId = btn.dataset.upgradeId as UpgradeId | undefined;
      if (!upgradeId) return;
      btn.blur();
      this.callbacks.onBuyUpgrade(upgradeId);
    };

    this.weaponsListEl.addEventListener('click', this.onWeaponsClick);
    this.upgradesListEl.addEventListener('click', this.onUpgradesClick);
  }

  public render(state: GameState, station: Station): void {
    const meta = STATION_SPECIALTIES[station.specialty];
    this.renderWeapons(state, station, meta.weaponDiscount);
    this.renderUpgrades(state, station, meta.upgradeDiscount);
  }

  public dispose(): void {
    this.weaponsListEl.removeEventListener('click', this.onWeaponsClick);
    this.upgradesListEl.removeEventListener('click', this.onUpgradesClick);
  }

  private renderWeapons(state: GameState, station: Station, weaponDiscount: number): void {
    const { player } = state;
    const availableWeapons = getAvailableWeaponsForStation(station.specialty);
    this.weaponsHeadingEl.textContent = `Armes en stock (${availableWeapons.length}/${WEAPON_ORDER.length})`;
    this.weaponsListEl.innerHTML = '';
    const hasDiscount = weaponDiscount < 1;
    const discountPct = Math.round((1 - weaponDiscount) * 100);

    for (let i = 0; i < availableWeapons.length; i++) {
      const id = availableWeapons[i];
      const spec = WEAPONS[id];
      const owned = player.ownedWeapons.includes(id);
      const equipped = player.equippedWeapon === id;
      const finalPrice = getWeaponPrice(id, weaponDiscount);
      const canAfford = player.debris >= finalPrice;

      const card = document.createElement('div');
      card.className = `shop-item ${equipped ? 'is-equipped' : ''}`;

      const hexColor = toHexColor(spec.color);
      const tags: string[] = [];
      if (spec.homingTurnRate && spec.homingTurnRate > 0) {
        tags.push('Guidé');
      }
      if (spec.vortexPullRadius && spec.vortexPullRadius > 0) {
        tags.push('Vortex');
      }
      if (spec.splashRadius > 0) {
        tags.push('Zone');
      }
      if (spec.pierce > 1 && !(spec.vortexPullRadius && spec.vortexPullRadius > 0)) {
        tags.push(`Perce ×${spec.pierce}`);
      } else if (spec.count > 1) {
        tags.push(`${spec.count} projectiles`);
      }

      const tagsHtml = tags.map((tag) => `<span class="shop-item-tag">${tag}</span>`).join('');
      const discountHtml =
        !owned && spec.price > 0 && hasDiscount
          ? `<span class="discount-badge">-${discountPct}%</span>`
          : '';

      let btnClass = 'shop-btn is-equipped';
      let btnText = 'Équipée';
      let btnDisabled = true;
      if (!equipped && owned) {
        btnClass = 'shop-btn is-equip';
        btnText = 'Équiper';
        btnDisabled = false;
      } else if (!equipped) {
        btnClass = `shop-btn is-buy ${canAfford ? '' : 'is-disabled'}`;
        btnText = `Acheter · ${finalPrice} ◆`;
        btnDisabled = !canAfford;
      }

      card.innerHTML = `
        <div class="shop-item-head">
          <span class="shop-item-dot" style="background:${hexColor}"></span>
          <span class="shop-item-name">${spec.name}</span>
          <div class="shop-item-tags">${tagsHtml}</div>
        </div>
        <div class="shop-item-desc">${spec.description}</div>
        <div class="shop-item-stats">
          <span>Dégâts ${spec.damage}</span>
          <span>Cad. ${spec.fireRate.toFixed(1)}/s</span>
          <span>Vél. ${spec.muzzleSpeed}</span>
          <span>Grav. ${spec.gravityScale.toFixed(2)}×</span>
        </div>
        <div class="shop-item-actions">${discountHtml}<button type="button" class="${btnClass}" data-weapon-id="${id}"${btnDisabled ? ' disabled' : ''}>${btnText}</button></div>
      `;

      this.weaponsListEl.appendChild(card);
    }
  }

  private renderUpgrades(state: GameState, station: Station, upgradeDiscount: number): void {
    const { player } = state;
    const availableUpgrades = getAvailableUpgradesForStation(station.specialty);
    this.upgradesHeadingEl.textContent = `Améliorations en stock (${availableUpgrades.length}/${UPGRADE_ORDER.length})`;
    this.upgradesListEl.innerHTML = '';
    const hasDiscount = upgradeDiscount < 1;
    const discountPct = Math.round((1 - upgradeDiscount) * 100);

    for (let i = 0; i < availableUpgrades.length; i++) {
      const id = availableUpgrades[i];
      const spec = UPGRADES[id];
      const level = player.upgrades[id];
      const isMax = level >= spec.maxLevel;
      const cost = isMax ? 0 : getUpgradeCost(id, level, upgradeDiscount);
      const canAfford = !isMax && player.debris >= cost;
      const isUnlockableAbility = id === 'warp_drive' || id === 'emp_nova';

      const pipsHtml = renderLevelPips(level, spec.maxLevel);
      const levelLabel =
        isUnlockableAbility && level === 0 ? 'Non installé' : `Niv. ${level}/${spec.maxLevel}`;
      const discountHtml =
        !isMax && hasDiscount ? `<span class="discount-badge">-${discountPct}%</span>` : '';

      let btnClass = 'shop-btn is-equipped';
      let btnText = 'Niveau max';
      let btnDisabled = true;
      if (!isMax) {
        btnClass = `shop-btn is-buy ${canAfford ? '' : 'is-disabled'}`;
        btnText =
          isUnlockableAbility && level === 0
            ? `Débloquer · ${cost} ◆`
            : `Améliorer · ${cost} ◆`;
        btnDisabled = !canAfford;
      }

      const card = document.createElement('div');
      card.className = 'shop-item';
      card.innerHTML = `
        <div class="shop-item-head">
          <span class="shop-item-name">${spec.name}</span>
          <span class="shop-item-level">${levelLabel}</span>
        </div>
        <div class="shop-item-desc">${spec.description}</div>
        <div class="shop-item-stats">
          <span>${spec.bonusLabel}</span>
          ${pipsHtml}
        </div>
        <div class="shop-item-actions">${discountHtml}<button type="button" class="${btnClass}" data-upgrade-id="${id}"${btnDisabled ? ' disabled' : ''}>${btnText}</button></div>
      `;

      this.upgradesListEl.appendChild(card);
    }
  }
}
