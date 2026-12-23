import { COMMODITY_ORDER, getCargoCapacity, getCargoUsed } from '../../game/catalog';
import { COMMODITIES } from '../../game/trade';
import type { CommodityId, GameState, Station } from '../../game/types';
import { queryRequired } from '../dom';

export interface ShopMarketCallbacks {
  onBuyCommodity: (id: CommodityId, qty: number) => void;
  onSellCommodity: (id: CommodityId, qty: number) => void;
}

export class ShopMarketTab {
  private readonly callbacks: ShopMarketCallbacks;
  private readonly cargoBarEl: HTMLDivElement;
  private readonly marketListEl: HTMLDivElement;
  private readonly onMarketClick: (event: MouseEvent) => void;

  constructor(panelEl: HTMLDivElement, callbacks: ShopMarketCallbacks) {
    this.callbacks = callbacks;
    panelEl.innerHTML = `
      <div class="cargo-bar" id="shop-cargo-bar"></div>
      <div class="market-list" id="shop-market-list"></div>
    `;

    this.cargoBarEl = queryRequired<HTMLDivElement>(panelEl, '#shop-cargo-bar');
    this.marketListEl = queryRequired<HTMLDivElement>(panelEl, '#shop-market-list');

    this.onMarketClick = (event: MouseEvent): void => {
      const btn = (event.target as Element | null)?.closest<HTMLButtonElement>(
        'button[data-commodity-id]',
      );
      if (!btn || btn.disabled) return;
      const commodityId = btn.dataset.commodityId as CommodityId | undefined;
      const action = btn.dataset.marketAction;
      const qty = Number(btn.dataset.qty ?? 0);
      if (!commodityId || !action || qty <= 0) return;
      btn.blur();
      if (action === 'buy') {
        this.callbacks.onBuyCommodity(commodityId, qty);
      } else if (action === 'sell') {
        this.callbacks.onSellCommodity(commodityId, qty);
      }
    };

    this.marketListEl.addEventListener('click', this.onMarketClick);
  }

  public render(state: GameState, station: Station): void {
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
        <div class="market-actions">
          <button type="button" class="shop-btn is-buy" data-commodity-id="${id}" data-market-action="buy" data-qty="1"${maxBuyable < 1 ? ' disabled' : ''}>+1</button>
          <button type="button" class="shop-btn is-buy" data-commodity-id="${id}" data-market-action="buy" data-qty="${maxBuyable}"${maxBuyable < 1 ? ' disabled' : ''}>Max</button>
          <button type="button" class="shop-btn is-equip" data-commodity-id="${id}" data-market-action="sell" data-qty="1"${owned < 1 ? ' disabled' : ''}>Vendre 1</button>
          <button type="button" class="shop-btn is-equip" data-commodity-id="${id}" data-market-action="sell" data-qty="${owned}"${owned < 1 ? ' disabled' : ''}>Tout vendre</button>
        </div>
      `;

      this.marketListEl.appendChild(row);
    }
  }

  public dispose(): void {
    this.marketListEl.removeEventListener('click', this.onMarketClick);
  }
}
