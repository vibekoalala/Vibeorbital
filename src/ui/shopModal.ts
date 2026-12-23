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
import { canExtractAtStation } from '../game/gameWorld';
import { getHyperdriveJumpCost, getHyperdriveTargets } from '../game/hyperdrive';
import {
  COMMODITIES,
  getAvailableUpgradesForStation,
  getAvailableWeaponsForStation,
  STATION_SPECIALTIES,
} from '../game/trade';
import type {
  CommodityId,
  Contract,
  ContractDistanceTier,
  GameState,
  Station,
  UpgradeId,
  WeaponId,
} from '../game/types';
import type { CelestialBody } from '../simulation/body';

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

interface HoveredMapTarget {
  kind: 'contract' | 'hyperdrive';
  x: number;
  y: number;
  label: string;
  systemName: string;
  distance: number;
  relayPos?: { x: number; y: number; name: string };
}

const GALAXY_MAP_SIZE = 224;
const GALAXY_RANGE = 30_000;

const TIER_LABELS: Record<ContractDistanceTier, string> = {
  near: 'Proche',
  relay: 'Relais voisin',
  deep: 'Espace profond',
};

function formatUnits(value: number): string {
  return Math.round(value)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

function toHexColor(color: number): string {
  return `#${(color & 0xffffff).toString(16).padStart(6, '0')}`;
}

export class ShopModalController {
  private readonly root: HTMLDivElement;
  private readonly stationNameEl: HTMLDivElement;
  private readonly specialtyEl: HTMLSpanElement;
  private readonly debrisEl: HTMLSpanElement;
  private readonly tabButtons: HTMLButtonElement[];
  private readonly tabPanels: Record<ShopTabId, HTMLDivElement>;
  private readonly weaponsHeadingEl: HTMLHeadingElement;
  private readonly upgradesHeadingEl: HTMLHeadingElement;
  private readonly weaponsListEl: HTMLDivElement;
  private readonly upgradesListEl: HTMLDivElement;
  private readonly cargoBarEl: HTMLDivElement;
  private readonly marketListEl: HTMLDivElement;
  private readonly contractsColEl: HTMLDivElement;
  private readonly hyperdriveColEl: HTMLDivElement;
  private readonly galaxyCanvas: HTMLCanvasElement;
  private readonly galaxyCtx: CanvasRenderingContext2D;
  private readonly galaxyCaptionEl: HTMLDivElement;
  private readonly extractBtn: HTMLButtonElement;
  private readonly callbacks: ShopModalCallbacks;
  private readonly dpr: number;
  private activeTab: ShopTabId = 'arsenal';
  private wasOpen = false;
  private lastState: GameState | null = null;
  private lastBodies: CelestialBody[] = [];
  private lastStation: Station | null = null;
  private hoveredTarget: HoveredMapTarget | null = null;

  constructor(callbacks: ShopModalCallbacks) {
    this.callbacks = callbacks;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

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
              <h3 class="shop-section-title" id="shop-weapons-heading">Armes en stock</h3>
              <div class="shop-items" id="shop-weapons-list"></div>
            </section>
            <section class="shop-col">
              <h3 class="shop-section-title" id="shop-upgrades-heading">Améliorations en stock</h3>
              <div class="shop-items" id="shop-upgrades-list"></div>
            </section>
          </div>
        </div>
        <div class="shop-tab-panel hidden" data-panel="market">
          <div class="cargo-bar" id="shop-cargo-bar"></div>
          <div class="market-list" id="shop-market-list"></div>
        </div>
        <div class="shop-tab-panel hidden" data-panel="contracts">
          <div class="contracts-layout">
            <section class="shop-col contracts-scroll-col" id="shop-contracts-col"></section>
            <aside class="shop-galaxy-col">
              <h3 class="shop-section-title">Carte Galactique</h3>
              <canvas id="shop-galaxy-canvas" class="shop-galaxy-canvas"></canvas>
              <div class="shop-galaxy-caption" id="shop-galaxy-caption">Survolez une mission ou un saut</div>
              <div class="shop-galaxy-legend">
                <span><i style="background:#56cfe1"></i>Vous</span>
                <span><i style="background:#80ed99"></i>Systèmes</span>
                <span><i style="background:#ffd166"></i>Mission</span>
                <span><i style="background:#c77dff"></i>Survol</span>
              </div>
            </aside>
            <section class="shop-col contracts-scroll-col" id="shop-hyperdrive-col"></section>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(this.root);

    this.stationNameEl = this.root.querySelector<HTMLDivElement>('#shop-station-name')!;
    this.specialtyEl = this.root.querySelector<HTMLSpanElement>('#shop-station-specialty')!;
    this.debrisEl = this.root.querySelector<HTMLSpanElement>('#shop-debris-val')!;
    this.weaponsHeadingEl = this.root.querySelector<HTMLHeadingElement>('#shop-weapons-heading')!;
    this.upgradesHeadingEl = this.root.querySelector<HTMLHeadingElement>('#shop-upgrades-heading')!;
    this.weaponsListEl = this.root.querySelector<HTMLDivElement>('#shop-weapons-list')!;
    this.upgradesListEl = this.root.querySelector<HTMLDivElement>('#shop-upgrades-list')!;
    this.cargoBarEl = this.root.querySelector<HTMLDivElement>('#shop-cargo-bar')!;
    this.marketListEl = this.root.querySelector<HTMLDivElement>('#shop-market-list')!;
    this.contractsColEl = this.root.querySelector<HTMLDivElement>('#shop-contracts-col')!;
    this.hyperdriveColEl = this.root.querySelector<HTMLDivElement>('#shop-hyperdrive-col')!;
    this.galaxyCanvas = this.root.querySelector<HTMLCanvasElement>('#shop-galaxy-canvas')!;
    this.galaxyCaptionEl = this.root.querySelector<HTMLDivElement>('#shop-galaxy-caption')!;

    this.galaxyCanvas.width = GALAXY_MAP_SIZE * this.dpr;
    this.galaxyCanvas.height = GALAXY_MAP_SIZE * this.dpr;
    this.galaxyCanvas.style.width = `${GALAXY_MAP_SIZE}px`;
    this.galaxyCanvas.style.height = `${GALAXY_MAP_SIZE}px`;
    const ctx = this.galaxyCanvas.getContext('2d');
    if (!ctx) {
      throw new Error('Impossible d’initialiser la carte galactique de la station');
    }
    this.galaxyCtx = ctx;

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
        this.hoveredTarget = null;
        this.updateTabVisibility();
        if (this.lastState) {
          this.sync(this.lastState, this.lastBodies);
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

  public sync(state: GameState, bodies?: CelestialBody[]): void {
    this.lastState = state;
    if (bodies !== undefined) {
      this.lastBodies = bodies;
    }

    if (!state.shopOpen || !state.player.dockedStationId) {
      this.wasOpen = false;
      this.hoveredTarget = null;
      this.lastStation = null;
      this.root.classList.add('hidden');
      return;
    }

    const station = state.stations.find((s) => s.id === state.player.dockedStationId);
    if (!station) {
      this.wasOpen = false;
      this.hoveredTarget = null;
      this.lastStation = null;
      this.root.classList.add('hidden');
      return;
    }

    if (!this.wasOpen) {
      this.activeTab = 'arsenal';
      this.hoveredTarget = null;
      this.wasOpen = true;
    }
    this.lastStation = station;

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
      this.renderWeapons(state, station, meta.weaponDiscount);
      this.renderUpgrades(state, station, meta.upgradeDiscount);
    } else if (this.activeTab === 'market') {
      this.renderMarket(state, station);
    } else {
      this.hoveredTarget = null;
      this.renderContractsAndHyperdrive(state, station);
      this.renderGalaxyMap();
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

      let pipsHtml = '';
      for (let p = 0; p < spec.maxLevel; p++) {
        pipsHtml += `<span class="level-pip ${p < level ? 'filled' : ''}"></span>`;
      }

      const levelLabel =
        isUnlockableAbility && level === 0 ? 'Non installé' : `Niv. ${level}/${spec.maxLevel}`;
      const discountHtml =
        !isMax && hasDiscount ? `<span class="discount-badge">-${discountPct}%</span>` : '';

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
        btn.textContent =
          isUnlockableAbility && level === 0
            ? `Débloquer · ${cost} ◆`
            : `Améliorer · ${cost} ◆`;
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

  private resolveContractMapTarget(
    contract: Contract,
    state: GameState,
    currentStation: Station,
  ): HoveredMapTarget | null {
    let x: number | null = null;
    let y: number | null = null;

    if (contract.type === 'bounty' && contract.targetEnemyId) {
      const en = state.enemies.find((e) => e.id === contract.targetEnemyId);
      if (en) {
        x = en.position.x;
        y = en.position.y;
      }
    }
    if ((x === null || y === null) && contract.type === 'delivery' && contract.targetStationId) {
      const st = state.stations.find((s) => s.id === contract.targetStationId);
      if (st) {
        x = st.position.x;
        y = st.position.y;
      }
    }
    if ((x === null || y === null) && contract.targetBodyId) {
      const body = this.lastBodies.find((b) => b.id === contract.targetBodyId);
      if (body) {
        x = body.position.x;
        y = body.position.y;
      }
    }
    if (x === null || y === null) return null;

    let relayPos: { x: number; y: number; name: string } | undefined;
    if (contract.recommendedRelayStationId) {
      const relay = state.stations.find((s) => s.id === contract.recommendedRelayStationId);
      if (relay) {
        relayPos = { x: relay.position.x, y: relay.position.y, name: relay.name };
      }
    }

    const distance = Math.hypot(x - currentStation.position.x, y - currentStation.position.y);
    return {
      kind: 'contract',
      x,
      y,
      label: contract.title,
      systemName:
        contract.targetSystemName ?? contract.targetBodyName ?? contract.targetStationName ?? '—',
      distance,
      relayPos,
    };
  }

  private bindHoverTarget(el: HTMLElement, target: HoveredMapTarget | null): void {
    if (!target) return;
    const enter = () => {
      this.hoveredTarget = target;
      this.renderGalaxyMap();
    };
    const leave = () => {
      if (this.hoveredTarget === target) {
        this.hoveredTarget = null;
        this.renderGalaxyMap();
      }
    };
    el.addEventListener('mouseenter', enter);
    el.addEventListener('mouseleave', leave);
    el.addEventListener('focusin', enter);
    el.addEventListener('focusout', leave);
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
      const tierBadge = active.distanceTier
        ? `<span class="tier-badge is-${active.distanceTier}">${TIER_LABELS[active.distanceTier]}</span>`
        : '';
      const sysLabel = active.targetSystemName
        ? `<span>Système : ${active.targetSystemName}</span>`
        : '';
      const legLabel =
        active.effectiveTravelDist && active.effectiveTravelDist > 0
          ? active.distanceTier === 'relay'
            ? `<span>Vol depuis relais : ~${formatUnits(active.effectiveTravelDist)} u</span>`
            : `<span>Trajet : ~${formatUnits(active.effectiveTravelDist)} u</span>`
          : '';
      activeCard.innerHTML = `
        <div class="shop-item-head">
          <span class="shop-item-name">${active.title}</span>
          <span class="shop-item-tag">Actif</span>
        </div>
        <div class="shop-item-desc">${active.description}</div>
        <div class="shop-item-stats">
          ${tierBadge}
          ${sysLabel}
          ${legLabel}
          <span>Prime : ${active.reward} ◆</span>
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
      this.bindHoverTarget(activeCard, this.resolveContractMapTarget(active, state, currentStation));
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
        const tierBadge = contract.distanceTier
          ? `<span class="tier-badge is-${contract.distanceTier}">${TIER_LABELS[contract.distanceTier]}</span>`
          : '';
        const sysLabel = contract.targetSystemName
          ? `<span>Système : ${contract.targetSystemName}</span>`
          : '';
        const legLabel =
          contract.effectiveTravelDist && contract.effectiveTravelDist > 0
            ? contract.distanceTier === 'relay'
              ? `<span>Vol depuis relais : ~${formatUnits(contract.effectiveTravelDist)} u</span>`
              : `<span>Trajet : ~${formatUnits(contract.effectiveTravelDist)} u</span>`
            : '';

        const card = document.createElement('div');
        card.className = 'shop-item';
        card.innerHTML = `
          <div class="shop-item-head">
            <span class="shop-item-name">${contract.title}</span>
            <span class="shop-item-tag">${contract.reward} ◆</span>
          </div>
          <div class="shop-item-desc">${contract.description}</div>
          <div class="shop-item-stats">
            ${tierBadge}
            ${sysLabel}
            ${legLabel}
          </div>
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
        this.bindHoverTarget(card, this.resolveContractMapTarget(contract, state, currentStation));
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
      <span class="shop-item-tag">Coût : ${costLabel}</span>
    `;
    this.hyperdriveColEl.appendChild(hyperHeader);

    const targets = getHyperdriveTargets(state, currentStation);
    const hyperList = document.createElement('div');
    hyperList.className = 'hyperdrive-list';
    this.hyperdriveColEl.appendChild(hyperList);

    if (targets.length === 0) {
      const emptyEl = document.createElement('div');
      emptyEl.className = 'shop-item';
      emptyEl.innerHTML =
        '<div class="shop-item-desc">Aucun autre système détecté pour un saut Hyperdrive.</div>';
      hyperList.appendChild(emptyEl);
      return;
    }

    const canAffordJump = state.player.debris >= cost;

    for (let i = 0; i < targets.length; i++) {
      const entry = targets[i];
      const target = entry.station;
      const specMeta = STATION_SPECIALTIES[target.specialty];
      const relayBadge =
        entry.kind === 'relay'
          ? '<span class="shop-item-tag">Relais longue portée</span>'
          : entry.kind === 'mission_relay'
            ? `<span class="tier-badge is-relay">${entry.relayForSystem ? `Relais · ${entry.relayForSystem}` : 'Relais proche mission'}</span>`
            : '';
      const blockedHtml = entry.blockedReason
        ? `<div class="hyperdrive-blocked-reason">${entry.blockedReason}</div>`
        : '';

      const item = document.createElement('div');
      item.className = `hyperdrive-item ${entry.blockedReason ? 'is-blocked' : ''}`;
      item.innerHTML = `
        <div class="shop-item-head">
          <span class="shop-item-dot" style="background:${specMeta.badgeColor}"></span>
          <span class="shop-item-name">${target.name}</span>
          ${relayBadge}
        </div>
        <div class="shop-item-stats">
          <span>${target.systemName || 'Bordure'}</span>
          <span>${specMeta.label}</span>
          <span>${formatUnits(entry.distance)} u</span>
        </div>
        ${blockedHtml}
        <div class="shop-item-actions"></div>
      `;

      const disabled = !canAffordJump || Boolean(entry.blockedReason);
      const jumpBtn = document.createElement('button');
      jumpBtn.type = 'button';
      jumpBtn.className = `shop-btn is-equip ${disabled ? 'is-disabled' : ''}`;
      jumpBtn.textContent = entry.blockedReason
        ? 'Saut interdit'
        : `Saut Hyperdrive · ${costLabel}`;
      jumpBtn.disabled = disabled;
      jumpBtn.addEventListener('click', () => {
        jumpBtn.blur();
        this.callbacks.onHyperdriveJump(target);
      });

      item.querySelector('.shop-item-actions')!.appendChild(jumpBtn);
      this.bindHoverTarget(item, {
        kind: 'hyperdrive',
        x: target.position.x,
        y: target.position.y,
        label: target.name,
        systemName: target.systemName || target.name,
        distance: entry.distance,
      });
      hyperList.appendChild(item);
    }
  }

  private renderGalaxyMap(): void {
    const state = this.lastState;
    const currentStation = this.lastStation;
    const ctx = this.galaxyCtx;
    const half = GALAXY_MAP_SIZE * 0.5;
    const scale = (half - 10) / GALAXY_RANGE;

    const toX = (wx: number): number => half + wx * scale;
    const toY = (wy: number): number => half + wy * scale;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, GALAXY_MAP_SIZE, GALAXY_MAP_SIZE);

    ctx.fillStyle = 'rgba(5, 9, 20, 0.96)';
    ctx.fillRect(0, 0, GALAXY_MAP_SIZE, GALAXY_MAP_SIZE);

    // Subtle crosshairs & concentric rings
    ctx.strokeStyle = 'rgba(130, 175, 255, 0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(half, 6);
    ctx.lineTo(half, GALAXY_MAP_SIZE - 6);
    ctx.moveTo(6, half);
    ctx.lineTo(GALAXY_MAP_SIZE - 6, half);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(130, 175, 255, 0.14)';
    const rings = [0.33, 0.66, 0.98];
    for (let i = 0; i < rings.length; i++) {
      ctx.beginPath();
      ctx.arc(half, half, (half - 10) * rings[i], 0, Math.PI * 2);
      ctx.stroke();
    }

    if (!state || !currentStation) return;

    // Suns and black hole
    for (let i = 0; i < this.lastBodies.length; i++) {
      const b = this.lastBodies[i];
      if (b.type !== 'sun' && b.type !== 'black_hole') continue;
      const mx = toX(b.position.x);
      const my = toY(b.position.y);
      if (b.type === 'black_hole') {
        ctx.fillStyle = '#04050a';
        ctx.strokeStyle = '#ff8c42';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(mx, my, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        const discovered = b.systemName ? state.discoveredSystems.has(b.systemName) : false;
        ctx.fillStyle = discovered ? 'rgba(255, 224, 115, 0.28)' : 'rgba(150, 170, 210, 0.12)';
        ctx.beginPath();
        ctx.arc(mx, my, discovered ? 6.2 : 4.5, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = discovered ? toHexColor(b.color) : 'rgba(170, 185, 215, 0.55)';
        ctx.beginPath();
        ctx.arc(mx, my, discovered ? 3.2 : 2.3, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Stations
    for (let i = 0; i < state.stations.length; i++) {
      const st = state.stations[i];
      const mx = toX(st.position.x);
      const my = toY(st.position.y);
      const s = st.discovered ? 3.2 : 2.2;
      ctx.fillStyle = st.discovered ? '#80ed99' : 'rgba(78, 168, 222, 0.55)';
      ctx.fillRect(mx - s * 0.5, my - s * 0.5, s, s);
    }

    const px = toX(currentStation.position.x);
    const py = toY(currentStation.position.y);

    // Active contract target (always visible in gold)
    const activeTarget = state.activeContract
      ? this.resolveContractMapTarget(state.activeContract, state, currentStation)
      : null;
    if (activeTarget) {
      const tx = toX(activeTarget.x);
      const ty = toY(activeTarget.y);
      ctx.save();
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = 'rgba(255, 209, 102, 0.42)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(tx, ty);
      ctx.stroke();
      ctx.restore();

      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(tx, ty, 6.2, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Hovered contract or hyperdrive target
    const hover = this.hoveredTarget;
    if (hover) {
      const hx = toX(hover.x);
      const hy = toY(hover.y);
      const color = hover.kind === 'contract' ? '#ffd166' : '#c77dff';

      ctx.save();
      if (hover.kind === 'contract' && hover.relayPos) {
        const rx = toX(hover.relayPos.x);
        const ry = toY(hover.relayPos.y);

        // Hyperdrive jump leg: player -> neighboring relay (cyan dashed)
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = '#56cfe1';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(rx, ry);
        ctx.stroke();

        // Manual flight leg: relay -> target (gold dotted)
        ctx.setLineDash([2, 3]);
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        ctx.lineTo(hx, hy);
        ctx.stroke();

        ctx.setLineDash([]);
        ctx.strokeStyle = '#56cfe1';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.arc(rx, ry, 5.2, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#56cfe1';
        ctx.beginPath();
        ctx.arc(rx, ry, 2.5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(hx, hy);
        ctx.stroke();

        if (hover.kind === 'hyperdrive' && activeTarget) {
          const ax = toX(activeTarget.x);
          const ay = toY(activeTarget.y);
          ctx.setLineDash([2, 3]);
          ctx.strokeStyle = 'rgba(255, 209, 102, 0.72)';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(hx, hy);
          ctx.lineTo(ax, ay);
          ctx.stroke();
        }
      }
      ctx.restore();

      ctx.fillStyle = hover.kind === 'contract' ? 'rgba(255, 209, 102, 0.22)' : 'rgba(199, 125, 255, 0.24)';
      ctx.beginPath();
      ctx.arc(hx, hy, 10.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = color;
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.arc(hx, hy, 7.2, 0, Math.PI * 2);
      ctx.stroke();

      ctx.font = 'bold 9.5px system-ui, sans-serif';
      ctx.textAlign = hx > half ? 'right' : 'left';
      ctx.fillStyle = color;
      const labelX = hx > half ? hx - 10 : hx + 10;
      const labelY = Math.max(12, Math.min(GALAXY_MAP_SIZE - 8, hy + 3));
      ctx.fillText(hover.systemName, labelX, labelY);

      if (hover.kind === 'contract' && hover.relayPos) {
        const legDist = Math.hypot(hover.x - hover.relayPos.x, hover.y - hover.relayPos.y);
        this.galaxyCaptionEl.textContent = `${hover.systemName} · Relais ${hover.relayPos.name} (+${formatUnits(legDist)} u)`;
      } else {
        this.galaxyCaptionEl.textContent = `${hover.systemName} · ${formatUnits(hover.distance)} u`;
      }
      this.galaxyCaptionEl.style.color = color;
    } else {
      const originLabel = currentStation.systemName || 'Bordure';
      this.galaxyCaptionEl.textContent = `Position : ${originLabel} (survoler pour cibler)`;
      this.galaxyCaptionEl.style.color = '#9cb2d6';
    }

    // Player current location marker ("VOUS")
    ctx.strokeStyle = '#56cfe1';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(px, py, 6.0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#e8fcff';
    ctx.beginPath();
    ctx.arc(px, py, 2.7, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = 'bold 9px system-ui, sans-serif';
    ctx.textAlign = px > half ? 'right' : 'left';
    ctx.fillStyle = '#56cfe1';
    const youX = px > half ? px - 9 : px + 9;
    const youY = Math.max(11, Math.min(GALAXY_MAP_SIZE - 8, py - 5));
    ctx.fillText('VOUS', youX, youY);
  }
}
