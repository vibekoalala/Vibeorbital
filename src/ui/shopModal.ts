import { canExtractAtStation } from '../game/gameWorld';
import { STATION_SPECIALTIES } from '../game/trade';
import type {
  CommodityId,
  Contract,
  GameState,
  Station,
  UpgradeId,
  WeaponId,
} from '../game/types';
import type { CelestialBody } from '../simulation/body';
import { queryRequired } from './dom';
import { ShopArsenalTab } from './shop/arsenalTab';
import { ShopContractsTab } from './shop/contractsTab';
import { ShopMarketTab } from './shop/marketTab';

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
  private readonly extractBtn: HTMLButtonElement;
  private readonly callbacks: ShopModalCallbacks;
  private readonly arsenalTab: ShopArsenalTab;
  private readonly marketTab: ShopMarketTab;
  private readonly contractsTab: ShopContractsTab;
  private activeTab: ShopTabId = 'arsenal';
  private wasOpen = false;
  private lastState: GameState | null = null;
  private lastBodies: CelestialBody[] = [];

  constructor(callbacks: ShopModalCallbacks) {
    this.callbacks = callbacks;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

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
        <div class="shop-tab-panel" data-panel="arsenal"></div>
        <div class="shop-tab-panel hidden" data-panel="market"></div>
        <div class="shop-tab-panel hidden" data-panel="contracts"></div>
      </div>
    `;
    document.body.appendChild(this.root);

    this.stationNameEl = queryRequired<HTMLDivElement>(this.root, '#shop-station-name');
    this.specialtyEl = queryRequired<HTMLSpanElement>(this.root, '#shop-station-specialty');
    this.debrisEl = queryRequired<HTMLSpanElement>(this.root, '#shop-debris-val');

    this.tabButtons = Array.from(this.root.querySelectorAll<HTMLButtonElement>('.shop-tab-btn'));
    this.tabPanels = {
      arsenal: queryRequired<HTMLDivElement>(this.root, '[data-panel="arsenal"]'),
      market: queryRequired<HTMLDivElement>(this.root, '[data-panel="market"]'),
      contracts: queryRequired<HTMLDivElement>(this.root, '[data-panel="contracts"]'),
    };

    this.arsenalTab = new ShopArsenalTab(this.tabPanels.arsenal, {
      onSelectWeapon: callbacks.onSelectWeapon,
      onBuyUpgrade: callbacks.onBuyUpgrade,
    });
    this.marketTab = new ShopMarketTab(this.tabPanels.market, {
      onBuyCommodity: callbacks.onBuyCommodity,
      onSellCommodity: callbacks.onSellCommodity,
    });
    this.contractsTab = new ShopContractsTab(
      this.tabPanels.contracts,
      {
        onAcceptContract: callbacks.onAcceptContract,
        onAbandonContract: callbacks.onAbandonContract,
        onHyperdriveJump: callbacks.onHyperdriveJump,
      },
      dpr,
    );

    for (let i = 0; i < this.tabButtons.length; i++) {
      const btn = this.tabButtons[i];
      btn.addEventListener('click', () => {
        btn.blur();
        const tab = btn.dataset.tab as ShopTabId | undefined;
        if (!tab || tab === this.activeTab) return;
        this.activeTab = tab;
        this.contractsTab.clearHover();
        this.updateTabVisibility();
        if (this.lastState) {
          this.sync(this.lastState, this.lastBodies);
        }
      });
    }

    this.extractBtn = queryRequired<HTMLButtonElement>(this.root, '#btn-shop-extract');
    this.extractBtn.addEventListener('click', () => {
      this.extractBtn.blur();
      this.callbacks.onExtract();
    });

    const undockBtn = queryRequired<HTMLButtonElement>(this.root, '#btn-shop-undock');
    undockBtn.addEventListener('click', () => {
      undockBtn.blur();
      this.callbacks.onUndock();
    });
  }

  public hide(): void {
    this.wasOpen = false;
    this.contractsTab.clearHover();
    this.root.classList.add('hidden');
  }

  public dispose(): void {
    this.arsenalTab.dispose();
    this.marketTab.dispose();
    this.contractsTab.dispose();
    this.root.remove();
  }

  public sync(state: GameState, bodies?: CelestialBody[]): void {
    this.lastState = state;
    if (bodies !== undefined) {
      this.lastBodies = bodies;
    }

    if (!state.shopOpen || !state.player.dockedStationId) {
      this.hide();
      return;
    }

    const station = state.stations.find((s) => s.id === state.player.dockedStationId);
    if (!station) {
      this.hide();
      return;
    }

    if (!this.wasOpen) {
      this.activeTab = 'arsenal';
      this.contractsTab.clearHover();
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
      this.arsenalTab.render(state, station);
    } else if (this.activeTab === 'market') {
      this.marketTab.render(state, station);
    } else {
      this.contractsTab.render(state, station, this.lastBodies);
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
}
