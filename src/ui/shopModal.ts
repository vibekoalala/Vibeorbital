import {
  COMMODITY_ORDER,
  getCargoCapacity,
  getCargoUsed,
  getUpgradeCost,
  getWeaponPrice,
  UPGRADE_ORDER,
  UPGRADES,
  WEAPON_ORDER,
  WEAPONS,
} from '../game/catalog';
import {
  COMMODITIES,
  getHyperdriveJumpCost,
  STATION_SPECIALTIES,
} from '../game/economy';
import { canExtractAtStation } from '../game/gameWorld';
import type {
  CommodityId,
  Contract,
  GameState,
  Station,
  UpgradeId,
  WeaponId,
} from '../game/types';

export interface ShopModalCallbacks {
  onSelectWeapon: (id: WeaponId) => void;
  onBuyUpgrade: (id: UpgradeId) => void;
  onBuyCommodity: (id: CommodityId, qty: number) => void;
  onSellCommodity: (id: CommodityId, qty: number) => void;
  onAcceptContract: (contract: Contract) => void;
  onAbandonContract: () => void;
  onHyperdriveJump: (targetStation: Station) => void;
  onExtract: () => void;
  onUndock: () => void;
}

type ShopTabId = 'arsenal' | 'market' | 'contracts';

export class ShopModalController {
  private readonly root: HTMLDivElement;
  private readonly stationNameEl: HTMLDivElement;
  private readonly specialtyEl: HTMLSpanElement;
  private readonly debrisEl: HTMLSpanElement;
  private readonly tabButtons: HTMLButtonElement[];
  private readonly tabPanels: Record<ShopTabId, HTMLDivElement>;
  private readonly weaponsListEl: HTMLDivElement;
  private readonly upgradesListEl: HTMLDivElement;
  private readonly cargoBarEl: HTMLDivElement;
  private readonly marketListEl: HTMLDivElement;
  private readonly contractsColEl: HTMLDivElement;
  private readonly hyperdriveColEl: HTMLDivElement;
  private readonly extractBtn: HTMLButtonElement;
  private readonly callbacks: ShopModalCallbacks;
  private activeTab: ShopTabId = 'arsenal';
  private wasOpen = false;
  private lastState: GameState | null = null;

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
            <div class="shop-title-row">
              <div class="shop-title" id="shop-station-name">—</div>
              <span class="specialty-pill" id="shop-station-specialty">—</span>
            </div>
          </div>
          <div class="shop-header-right">
            <div class="shop-debris-pill">
              <span class="debris-diamond">◆</span>
              <span id="shop-debris-val">0</span>
              <span class="shop-debris-lbl">Débris</span>
            </div>
            <button id="btn-shop-extract" class="shop-extract-btn" type="button">
              ✦ S'extraire (+25% ✦)
            </button>
            <button id="btn-shop-undock" class="shop-undock-btn" type="button">
              Désarrimer (E / Échap)
            </button>
          </div>
        </div>
        <div class="shop-tabs" role="tablist">
          <button type="button" class="shop-tab-btn is-active" data-tab="arsenal">Arsenal &amp; Vaisseau</button>
          <button type="button" class="shop-tab-btn" data-tab="market">Marché Galactique</button>
          <button type="button" class="shop-tab-btn" data-tab="contracts">Contrats &amp; Hyperdrive</button>
        </div>
        <div class="shop-tab-panel" data-panel="arsenal">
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
        <div class="shop-tab-panel hidden" data-panel="market">
          <div class="cargo-bar" id="shop-cargo-bar"></div>
          <div class="market-list" id="shop-market-list"></div>
        </div>
        <div class="shop-tab-panel hidden" data-panel="contracts">
          <div class="shop-grid">
            <section class="shop-col" id="shop-contracts-col"></section>
            <section class="shop-col" id="shop-hyperdrive-col"></section>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(this.root);

    this.stationNameEl = this.root.querySelector<HTMLDivElement>('#shop-station-name')!;
    this.specialtyEl = this.root.querySelector<HTMLSpanElement>('#shop-station-specialty')!;
    this.debrisEl = this.root.querySelector<HTMLSpanElement>('#shop-debris-val')!;
    this.weaponsListEl = this.root.querySelector<HTMLDivElement>('#shop-weapons-list')!;
    this.upgradesListEl = this.root.querySelector<HTMLDivElement>('#shop-upgrades-list')!;
    this.cargoBarEl = this.root.querySelector<HTMLDivElement>('#shop-cargo-bar')!;
    this.marketListEl = this.root.querySelector<HTMLDivElement>('#shop-market-list')!;
    this.contractsColEl = this.root.querySelector<HTMLDivElement>('#shop-contracts-col')!;
    this.hyperdriveColEl = this.root.querySelector<HTMLDivElement>('#shop-hyperdrive-col')!;

    this.tabButtons = Array.from(this.root.querySelectorAll<HTMLButtonElement>('.shop-tab-btn'));
    this.tabPanels = {
      arsenal: this.root.querySelector<HTMLDivElement>('[data-panel="arsenal"]')!,
      market: this.root.querySelector<HTMLDivElement>('[data-panel="market"]')!,
      contracts: this.root.querySelector<HTMLDivElement>('[data-panel="contracts"]')!,
    };

    for (let i = 0; i < this.tabButtons.length; i++) {
      const btn = this.tabButtons[i];
      btn.addEventListener('click', () => {
        btn.blur();
        const tab = btn.dataset.tab as ShopTabId | undefined;
        if (!tab || tab === this.activeTab) return;
        this.activeTab = tab;
        this.updateTabVisibility();
        if (this.lastState) {
          this.sync(this.lastState);
        }
      });
    }

    this.extractBtn = this.root.querySelector<HTMLButtonElement>('#btn-shop-extract')!;
    this.extractBtn.addEventListener('click', () => {
      this.extractBtn.blur();
      this.callbacks.onExtract();
    });

    const undockBtn = this.root.querySelector<HTMLButtonElement>('#btn-shop-undock')!;
    undockBtn.addEventListener('click', () => {
      undockBtn.blur();
      this.callbacks.onUndock();
    });
  }

  public sync(state: GameState): void {
    this.lastState = state;
    if (!state.shopOpen || !state.player.dockedStationId) {
      this.wasOpen = false;
      this.root.classList.add('hidden');
      return;
    }

    const station = state.stations.find((s) => s.id === state.player.dockedStationId);
    if (!station) {
      this.wasOpen = false;
      this.root.classList.add('hidden');
      return;
    }

    if (!this.wasOpen) {
      this.activeTab = 'arsenal';
      this.wasOpen = true;
    }

    this.updateTabVisibility();

    const meta = STATION_SPECIALTIES[station.specialty];
    this.stationNameEl.textContent = station.name;
    this.specialtyEl.textContent = `${meta.label} · ${meta.perkLabel}`;
    this.specialtyEl.style.color = meta.badgeColor;
    this.specialtyEl.style.borderColor = `${meta.badgeColor}66`;
    this.specialtyEl.style.backgroundColor = `${meta.badgeColor}1f`;

    this.debrisEl.textContent = `${Math.floor(state.player.debris)}`;
    this.syncExtractButton(state);
    this.root.classList.remove('hidden');

    if (this.activeTab === 'arsenal') {
      this.renderWeapons(state, meta.weaponDiscount);
      this.renderUpgrades(state, meta.upgradeDiscount);
    } else if (this.activeTab === 'market') {
      this.renderMarket(state, station);
    } else {
      this.renderContractsAndHyperdrive(state, station);
    }
  }

  private syncExtractButton(state: GameState): void {
    const player = state.player;
    if (player.invincible || player.usedInvincible) {
      this.extractBtn.classList.add('hidden');
      this.extractBtn.disabled = true;
      return;
    }

    this.extractBtn.classList.remove('hidden');
    if (canExtractAtStation(state)) {
      this.extractBtn.classList.remove('is-locked');
      this.extractBtn.disabled = false;
      this.extractBtn.textContent = "✦ S'extraire (+25% ✦)";
      this.extractBtn.title = "Terminer l'expédition et sécuriser +25% d'Éclats Quantiques";
    } else {
      this.extractBtn.classList.add('is-locked');
      this.extractBtn.disabled = true;
      this.extractBtn.textContent = 'Extraction dès Vague 5 / 1 Boss';
      this.extractBtn.title = 'Atteignez la Vague 5 ou éliminez 1 Boss pour débloquer l’extraction';
    }
  }

  private updateTabVisibility(): void {
    for (let i = 0; i < this.tabButtons.length; i++) {
      const btn = this.tabButtons[i];
      const isCurrent = btn.dataset.tab === this.activeTab;
      btn.classList.toggle('is-active', isCurrent);
    }

    const tabs: ShopTabId[] = ['arsenal', 'market', 'contracts'];
    for (let i = 0; i < tabs.length; i++) {
      const tab = tabs[i];
      this.tabPanels[tab].classList.toggle('hidden', tab !== this.activeTab);
    }
  }

  private renderWeapons(state: GameState, weaponDiscount: number): void {
    const { player } = state;
    this.weaponsListEl.innerHTML = '';
    const hasDiscount = weaponDiscount < 1;
    const discountPct = Math.round((1 - weaponDiscount) * 100);

    for (let i = 0; i < WEAPON_ORDER.length; i++) {
      const id = WEAPON_ORDER[i];
      const spec = WEAPONS[id];
      const owned = player.ownedWeapons.includes(id);
      const equipped = player.equippedWeapon === id;
      const finalPrice = getWeaponPrice(id, weaponDiscount);
      const canAfford = player.debris >= finalPrice;

      const card = document.createElement('div');
      card.className = `shop-item ${equipped ? 'is-equipped' : ''}`;

      const hexColor = `#${spec.color.toString(16).padStart(6, '0')}`;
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
        <div class="shop-item-actions">${discountHtml}</div>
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
        btn.textContent = `Acheter · ${finalPrice} ◆`;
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

  private renderUpgrades(state: GameState, upgradeDiscount: number): void {
    const { player } = state;
    this.upgradesListEl.innerHTML = '';
    const hasDiscount = upgradeDiscount < 1;
    const discountPct = Math.round((1 - upgradeDiscount) * 100);

    for (let i = 0; i < UPGRADE_ORDER.length; i++) {
      const id = UPGRADE_ORDER[i];
      const spec = UPGRADES[id];
      const level = player.upgrades[id];
      const isMax = level >= spec.maxLevel;
      const cost = isMax ? 0 : getUpgradeCost(id, level, upgradeDiscount);
      const canAfford = !isMax && player.debris >= cost;

      let pipsHtml = '';
      for (let p = 0; p < spec.maxLevel; p++) {
        pipsHtml += `<span class="level-pip ${p < level ? 'filled' : ''}"></span>`;
      }

      const discountHtml = !isMax && hasDiscount ? `<span class="discount-badge">-${discountPct}%</span>` : '';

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
        <div class="shop-item-actions">${discountHtml}</div>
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

  private renderMarket(state: GameState, station: Station): void {
    const { player } = state;
    const used = getCargoUsed(player);
    const capacity = getCargoCapacity(player);
    const freeSpace = Math.max(0, capacity - used);
    const fillPct = capacity > 0 ? Math.min(100, (used / capacity) * 100) : 0;

    this.cargoBarEl.innerHTML = `
      <div class="cargo-bar-head">
        <span>Soute : <strong>${used} / ${capacity}</strong></span>
        <span class="cargo-bar-sub">Espace libre : ${freeSpace}</span>
      </div>
      <div class="cargo-track">
        <div class="cargo-fill" style="width:${fillPct.toFixed(1)}%"></div>
      </div>
    `;

    this.marketListEl.innerHTML = '';

    for (let i = 0; i < COMMODITY_ORDER.length; i++) {
      const id = COMMODITY_ORDER[i];
      const meta = COMMODITIES[id];
      const entry = station.market[id];
      const owned = player.cargo[id] ?? 0;

      let priceClass = 'neutral';
      let priceLabel = 'Standard';
      if (entry.priceRatio <= 0.78) {
        priceClass = 'cheap';
        priceLabel = 'Bon marché';
      } else if (entry.priceRatio >= 1.25) {
        priceClass = 'expensive';
        priceLabel = 'Forte demande';
      }

      const maxBuyable = Math.max(
        0,
        Math.min(entry.stock, freeSpace, Math.floor(player.debris / Math.max(1, entry.buyPrice))),
      );

      const row = document.createElement('div');
      row.className = 'market-row';
      row.innerHTML = `
        <div class="market-row-head">
          <span class="shop-item-dot" style="background:${meta.color}"></span>
          <span class="shop-item-name">${meta.name}</span>
          <span class="price-tag ${priceClass}">${priceLabel}</span>
        </div>
        <div class="market-meta">
          <span>Stock : <strong>${entry.stock}</strong></span>
          <span>En soute : <strong>${owned}</strong></span>
          <span>Achat : <strong>${entry.buyPrice} ◆</strong></span>
          <span>Vente : <strong>${entry.sellPrice} ◆</strong></span>
        </div>
        <div class="market-actions"></div>
      `;

      const actionsEl = row.querySelector<HTMLDivElement>('.market-actions')!;

      const buyOneBtn = document.createElement('button');
      buyOneBtn.type = 'button';
      buyOneBtn.className = 'shop-btn is-buy';
      buyOneBtn.textContent = '+1';
      buyOneBtn.disabled = maxBuyable < 1;
      buyOneBtn.addEventListener('click', () => {
        buyOneBtn.blur();
        this.callbacks.onBuyCommodity(id, 1);
      });

      const buyMaxBtn = document.createElement('button');
      buyMaxBtn.type = 'button';
      buyMaxBtn.className = 'shop-btn is-buy';
      buyMaxBtn.textContent = 'Max';
      buyMaxBtn.disabled = maxBuyable < 1;
      buyMaxBtn.addEventListener('click', () => {
        buyMaxBtn.blur();
        this.callbacks.onBuyCommodity(id, maxBuyable);
      });

      const sellOneBtn = document.createElement('button');
      sellOneBtn.type = 'button';
      sellOneBtn.className = 'shop-btn is-equip';
      sellOneBtn.textContent = 'Vendre 1';
      sellOneBtn.disabled = owned < 1;
      sellOneBtn.addEventListener('click', () => {
        sellOneBtn.blur();
        this.callbacks.onSellCommodity(id, 1);
      });

      const sellAllBtn = document.createElement('button');
      sellAllBtn.type = 'button';
      sellAllBtn.className = 'shop-btn is-equip';
      sellAllBtn.textContent = 'Tout vendre';
      sellAllBtn.disabled = owned < 1;
      sellAllBtn.addEventListener('click', () => {
        sellAllBtn.blur();
        this.callbacks.onSellCommodity(id, owned);
      });

      actionsEl.append(buyOneBtn, buyMaxBtn, sellOneBtn, sellAllBtn);
      this.marketListEl.appendChild(row);
    }
  }

  private renderContractsAndHyperdrive(state: GameState, currentStation: Station): void {
    this.contractsColEl.innerHTML = '';
    this.hyperdriveColEl.innerHTML = '';

    // Left column: Active contract + station contracts
    const contractsHeading = document.createElement('h3');
    contractsHeading.className = 'shop-section-title';
    contractsHeading.textContent = 'Contrats galactiques';
    this.contractsColEl.appendChild(contractsHeading);

    const contractsItems = document.createElement('div');
    contractsItems.className = 'shop-items';
    this.contractsColEl.appendChild(contractsItems);

    const active = state.activeContract;
    if (active) {
      const activeCard = document.createElement('div');
      activeCard.className = 'shop-item is-equipped';
      const scanInfo =
        active.type === 'stellar_scan' && active.scanRequired > 0
          ? `<span>Analyse : ${active.scanProgress.toFixed(1)} / ${active.scanRequired.toFixed(1)} s</span>`
          : '';
      activeCard.innerHTML = `
        <div class="shop-item-head">
          <span class="shop-item-name">${active.title}</span>
          <span class="shop-item-tag">Contrat actif</span>
        </div>
        <div class="shop-item-desc">${active.description}</div>
        <div class="shop-item-stats">
          <span>Récompense : ${active.reward} ◆</span>
          ${scanInfo}
        </div>
        <div class="shop-item-actions"></div>
      `;

      const abandonBtn = document.createElement('button');
      abandonBtn.type = 'button';
      abandonBtn.className = 'shop-btn is-danger';
      abandonBtn.textContent = 'Abandonner';
      abandonBtn.addEventListener('click', () => {
        abandonBtn.blur();
        this.callbacks.onAbandonContract();
      });
      activeCard.querySelector('.shop-item-actions')!.appendChild(abandonBtn);
      contractsItems.appendChild(activeCard);
    }

    if (currentStation.contracts.length === 0) {
      const emptyEl = document.createElement('div');
      emptyEl.className = 'shop-item';
      emptyEl.innerHTML =
        '<div class="shop-item-desc">Aucun nouveau contrat disponible dans cette station.</div>';
      contractsItems.appendChild(emptyEl);
    } else {
      for (let i = 0; i < currentStation.contracts.length; i++) {
        const contract = currentStation.contracts[i];
        const card = document.createElement('div');
        card.className = 'shop-item';
        card.innerHTML = `
          <div class="shop-item-head">
            <span class="shop-item-name">${contract.title}</span>
            <span class="shop-item-tag">${contract.reward} ◆</span>
          </div>
          <div class="shop-item-desc">${contract.description}</div>
          <div class="shop-item-actions"></div>
        `;

        const acceptBtn = document.createElement('button');
        acceptBtn.type = 'button';
        acceptBtn.className = `shop-btn is-buy ${active ? 'is-disabled' : ''}`;
        acceptBtn.textContent = 'Accepter';
        acceptBtn.disabled = Boolean(active);
        acceptBtn.addEventListener('click', () => {
          acceptBtn.blur();
          this.callbacks.onAcceptContract(contract);
        });
        card.querySelector('.shop-item-actions')!.appendChild(acceptBtn);
        contractsItems.appendChild(card);
      }
    }

    // Right column: Hyperdrive fast-travel
    const cost = getHyperdriveJumpCost(state);
    const costLabel = cost === 0 ? 'Gratuit' : `${cost} ◆`;

    const hyperHeader = document.createElement('div');
    hyperHeader.className = 'hyperdrive-header-row';
    hyperHeader.innerHTML = `
      <h3 class="shop-section-title">Saut Hyperdrive</h3>
      <span class="shop-item-tag">Coût du saut : ${costLabel}</span>
    `;
    this.hyperdriveColEl.appendChild(hyperHeader);

    const otherStations = state.stations.filter((s) => s.id !== currentStation.id);
    const discovered = otherStations.filter((s) => s.discovered);
    const undiscovered = otherStations.filter((s) => !s.discovered);

    const distOf = (s: Station): number =>
      Math.hypot(s.position.x - currentStation.position.x, s.position.y - currentStation.position.y);

    undiscovered.sort((a, b) => distOf(a) - distOf(b));
    const targets: Station[] = [...discovered];
    if (undiscovered.length > 0) {
      targets.push(undiscovered[0]);
    }
    targets.sort((a, b) => distOf(a) - distOf(b));

    const hyperList = document.createElement('div');
    hyperList.className = 'hyperdrive-list';
    this.hyperdriveColEl.appendChild(hyperList);

    if (targets.length === 0) {
      const emptyEl = document.createElement('div');
      emptyEl.className = 'shop-item';
      emptyEl.innerHTML = '<div class="shop-item-desc">Aucune autre station détectée.</div>';
      hyperList.appendChild(emptyEl);
      return;
    }

    const canAffordJump = state.player.debris >= cost;

    for (let i = 0; i < targets.length; i++) {
      const target = targets[i];
      const specMeta = STATION_SPECIALTIES[target.specialty];
      const dist = Math.round(distOf(target));
      const relayBadge = !target.discovered
        ? '<span class="shop-item-tag">Relais longue portée</span>'
        : '';

      const item = document.createElement('div');
      item.className = 'hyperdrive-item';
      item.innerHTML = `
        <div class="shop-item-head">
          <span class="shop-item-dot" style="background:${specMeta.badgeColor}"></span>
          <span class="shop-item-name">${target.name}</span>
          ${relayBadge}
        </div>
        <div class="shop-item-stats">
          <span>${specMeta.label}</span>
          <span>Distance : ${dist.toLocaleString('fr-FR')} u</span>
        </div>
        <div class="shop-item-actions"></div>
      `;

      const jumpBtn = document.createElement('button');
      jumpBtn.type = 'button';
      jumpBtn.className = `shop-btn is-equip ${canAffordJump ? '' : 'is-disabled'}`;
      jumpBtn.textContent = `Saut Hyperdrive · ${costLabel}`;
      jumpBtn.disabled = !canAffordJump;
      jumpBtn.addEventListener('click', () => {
        jumpBtn.blur();
        this.callbacks.onHyperdriveJump(target);
      });

      item.querySelector('.shop-item-actions')!.appendChild(jumpBtn);
      hyperList.appendChild(item);
    }
  }
}
