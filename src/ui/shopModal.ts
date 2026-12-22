import {
  getUpgradeCost,
  UPGRADE_ORDER,
  UPGRADES,
  WEAPON_ORDER,
  WEAPONS,
} from '../game/catalog';
import type { GameState, UpgradeId, WeaponId } from '../game/types';

export interface ShopModalCallbacks {
  onSelectWeapon: (id: WeaponId) => void;
  onBuyUpgrade: (id: UpgradeId) => void;
  onUndock: () => void;
}

export class ShopModalController {
  private readonly root: HTMLDivElement;
  private readonly stationNameEl: HTMLDivElement;
  private readonly debrisEl: HTMLSpanElement;
  private readonly weaponsListEl: HTMLDivElement;
  private readonly upgradesListEl: HTMLDivElement;
  private readonly callbacks: ShopModalCallbacks;

  constructor(callbacks: ShopModalCallbacks) {
    this.callbacks = callbacks;

    this.root = document.createElement('div');
    this.root.id = 'station-shop-modal';
    this.root.className = 'shop-backdrop hidden';
    this.root.innerHTML = `
      <div class="shop-card" role="dialog" aria-modal="true" aria-label="Magasin de station">
        <div class="shop-header">
          <div>
            <div class="shop-eyebrow">Station orbitale arrimée</div>
            <div class="shop-title" id="shop-station-name">—</div>
          </div>
          <div class="shop-header-right">
            <div class="shop-debris-pill">
              <span class="debris-diamond">◆</span>
              <span id="shop-debris-val">0</span>
              <span class="shop-debris-lbl">Débris</span>
            </div>
            <button id="btn-shop-undock" class="shop-undock-btn" type="button">
              Désarrimer (E / Échap)
            </button>
          </div>
        </div>
        <div class="shop-grid">
          <section class="shop-col">
            <h3 class="shop-section-title">Armes</h3>
            <div class="shop-items" id="shop-weapons-list"></div>
          </section>
          <section class="shop-col">
            <h3 class="shop-section-title">Améliorations du vaisseau</h3>
            <div class="shop-items" id="shop-upgrades-list"></div>
          </section>
        </div>
      </div>
    `;
    document.body.appendChild(this.root);

    this.stationNameEl = this.root.querySelector<HTMLDivElement>('#shop-station-name')!;
    this.debrisEl = this.root.querySelector<HTMLSpanElement>('#shop-debris-val')!;
    this.weaponsListEl = this.root.querySelector<HTMLDivElement>('#shop-weapons-list')!;
    this.upgradesListEl = this.root.querySelector<HTMLDivElement>('#shop-upgrades-list')!;
    const undockBtn = this.root.querySelector<HTMLButtonElement>('#btn-shop-undock')!;

    undockBtn.addEventListener('click', () => {
      undockBtn.blur();
      this.callbacks.onUndock();
    });
  }

  public sync(state: GameState): void {
    if (!state.shopOpen || !state.player.dockedStationId) {
      this.root.classList.add('hidden');
      return;
    }

    const station = state.stations.find((s) => s.id === state.player.dockedStationId);
    this.stationNameEl.textContent = station ? station.name : 'Station Orbitale';
    this.debrisEl.textContent = `${Math.floor(state.player.debris)}`;
    this.root.classList.remove('hidden');

    this.renderWeapons(state);
    this.renderUpgrades(state);
  }

  private renderWeapons(state: GameState): void {
    const { player } = state;
    this.weaponsListEl.innerHTML = '';

    for (let i = 0; i < WEAPON_ORDER.length; i++) {
      const id = WEAPON_ORDER[i];
      const spec = WEAPONS[id];
      const owned = player.ownedWeapons.includes(id);
      const equipped = player.equippedWeapon === id;
      const canAfford = player.debris >= spec.price;

      const card = document.createElement('div');
      card.className = `shop-item ${equipped ? 'is-equipped' : ''}`;

      const hexColor = `#${spec.color.toString(16).padStart(6, '0')}`;
      const extraTag =
        spec.splashRadius > 0
          ? 'Zone'
          : spec.pierce > 1
            ? `Perce ×${spec.pierce}`
            : spec.count > 1
              ? `${spec.count} projectiles`
              : '';

      card.innerHTML = `
        <div class="shop-item-head">
          <span class="shop-item-dot" style="background:${hexColor}"></span>
          <span class="shop-item-name">${spec.name}</span>
          ${extraTag ? `<span class="shop-item-tag">${extraTag}</span>` : ''}
        </div>
        <div class="shop-item-desc">${spec.description}</div>
        <div class="shop-item-stats">
          <span>Dégâts ${spec.damage}</span>
          <span>Cad. ${spec.fireRate.toFixed(1)}/s</span>
          <span>Vél. ${spec.muzzleSpeed}</span>
          <span>Grav. ${spec.gravityScale.toFixed(2)}×</span>
        </div>
        <div class="shop-item-actions"></div>
      `;

      const btn = document.createElement('button');
      btn.type = 'button';
      if (equipped) {
        btn.className = 'shop-btn is-equipped';
        btn.textContent = 'Équipée';
        btn.disabled = true;
      } else if (owned) {
        btn.className = 'shop-btn is-equip';
        btn.textContent = 'Équiper';
        btn.addEventListener('click', () => {
          btn.blur();
          this.callbacks.onSelectWeapon(id);
        });
      } else {
        btn.className = `shop-btn is-buy ${canAfford ? '' : 'is-disabled'}`;
        btn.textContent = `Acheter · ${spec.price} ◆`;
        btn.disabled = !canAfford;
        btn.addEventListener('click', () => {
          btn.blur();
          this.callbacks.onSelectWeapon(id);
        });
      }

      card.querySelector('.shop-item-actions')!.appendChild(btn);
      this.weaponsListEl.appendChild(card);
    }
  }

  private renderUpgrades(state: GameState): void {
    const { player } = state;
    this.upgradesListEl.innerHTML = '';

    for (let i = 0; i < UPGRADE_ORDER.length; i++) {
      const id = UPGRADE_ORDER[i];
      const spec = UPGRADES[id];
      const level = player.upgrades[id];
      const isMax = level >= spec.maxLevel;
      const cost = isMax ? 0 : getUpgradeCost(id, level);
      const canAfford = !isMax && player.debris >= cost;

      let pipsHtml = '';
      for (let p = 0; p < spec.maxLevel; p++) {
        pipsHtml += `<span class="level-pip ${p < level ? 'filled' : ''}"></span>`;
      }

      const card = document.createElement('div');
      card.className = 'shop-item';
      card.innerHTML = `
        <div class="shop-item-head">
          <span class="shop-item-name">${spec.name}</span>
          <span class="shop-item-level">Niv. ${level}/${spec.maxLevel}</span>
        </div>
        <div class="shop-item-desc">${spec.description}</div>
        <div class="shop-item-stats">
          <span>${spec.bonusLabel}</span>
          <span class="level-pips">${pipsHtml}</span>
        </div>
        <div class="shop-item-actions"></div>
      `;

      const btn = document.createElement('button');
      btn.type = 'button';
      if (isMax) {
        btn.className = 'shop-btn is-equipped';
        btn.textContent = 'Niveau max';
        btn.disabled = true;
      } else {
        btn.className = `shop-btn is-buy ${canAfford ? '' : 'is-disabled'}`;
        btn.textContent = `Améliorer · ${cost} ◆`;
        btn.disabled = !canAfford;
        btn.addEventListener('click', () => {
          btn.blur();
          this.callbacks.onBuyUpgrade(id);
        });
      }

      card.querySelector('.shop-item-actions')!.appendChild(btn);
      this.upgradesListEl.appendChild(card);
    }
  }
}
