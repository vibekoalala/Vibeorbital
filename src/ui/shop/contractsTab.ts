import { getHyperdriveJumpCost, getHyperdriveTargets } from '../../game/hyperdrive';
import { STATION_SPECIALTIES } from '../../game/trade';
import type { Contract, ContractDistanceTier, GameState, Station } from '../../game/types';
import type { CelestialBody } from '../../simulation/body';
import {
  drawGalaxyMapBackdrop,
  queryRequired,
  resolveContractTargetPosition,
  toHexColor,
} from '../dom';
import { formatInt } from '../format';

export interface ShopContractsCallbacks {
  onAcceptContract: (contract: Contract) => void;
  onAbandonContract: () => void;
  onHyperdriveJump: (targetStation: Station) => void;
}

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

export class ShopContractsTab {
  private readonly callbacks: ShopContractsCallbacks;
  private readonly dpr: number;
  private readonly contractsColEl: HTMLDivElement;
  private readonly hyperdriveColEl: HTMLDivElement;
  private readonly galaxyCanvas: HTMLCanvasElement;
  private readonly galaxyCtx: CanvasRenderingContext2D;
  private readonly galaxyCaptionEl: HTMLDivElement;
  private readonly onContractsClick: (event: MouseEvent) => void;
  private readonly onHyperdriveClick: (event: MouseEvent) => void;

  private hoveredTarget: HoveredMapTarget | null = null;
  private renderedContracts: Contract[] = [];
  private renderedHyperTargets: Station[] = [];
  private lastState: GameState | null = null;
  private lastStation: Station | null = null;
  private lastBodies: CelestialBody[] = [];

  constructor(panelEl: HTMLDivElement, callbacks: ShopContractsCallbacks, dpr: number) {
    this.callbacks = callbacks;
    this.dpr = dpr;

    panelEl.innerHTML = `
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
    `;

    this.contractsColEl = queryRequired<HTMLDivElement>(panelEl, '#shop-contracts-col');
    this.hyperdriveColEl = queryRequired<HTMLDivElement>(panelEl, '#shop-hyperdrive-col');
    this.galaxyCanvas = queryRequired<HTMLCanvasElement>(panelEl, '#shop-galaxy-canvas');
    this.galaxyCaptionEl = queryRequired<HTMLDivElement>(panelEl, '#shop-galaxy-caption');

    this.galaxyCanvas.width = GALAXY_MAP_SIZE * this.dpr;
    this.galaxyCanvas.height = GALAXY_MAP_SIZE * this.dpr;
    this.galaxyCanvas.style.width = `${GALAXY_MAP_SIZE}px`;
    this.galaxyCanvas.style.height = `${GALAXY_MAP_SIZE}px`;
    const ctx = this.galaxyCanvas.getContext('2d');
    if (!ctx) {
      throw new Error('Impossible d’initialiser la carte galactique de la station');
    }
    this.galaxyCtx = ctx;

    this.onContractsClick = (event: MouseEvent): void => {
      const btn = (event.target as Element | null)?.closest<HTMLButtonElement>(
        'button[data-contract-action]',
      );
      if (!btn || btn.disabled) return;
      const action = btn.dataset.contractAction;
      btn.blur();
      if (action === 'abandon') {
        this.callbacks.onAbandonContract();
      } else if (action === 'accept') {
        const idx = Number(btn.dataset.contractIndex ?? -1);
        const contract = this.renderedContracts[idx];
        if (contract) {
          this.callbacks.onAcceptContract(contract);
        }
      }
    };

    this.onHyperdriveClick = (event: MouseEvent): void => {
      const btn = (event.target as Element | null)?.closest<HTMLButtonElement>(
        'button[data-hyperdrive-index]',
      );
      if (!btn || btn.disabled) return;
      const idx = Number(btn.dataset.hyperdriveIndex ?? -1);
      const target = this.renderedHyperTargets[idx];
      if (!target) return;
      btn.blur();
      this.callbacks.onHyperdriveJump(target);
    };

    this.contractsColEl.addEventListener('click', this.onContractsClick);
    this.hyperdriveColEl.addEventListener('click', this.onHyperdriveClick);
  }

  public clearHover(): void {
    this.hoveredTarget = null;
  }

  public render(state: GameState, station: Station, bodies: CelestialBody[]): void {
    this.lastState = state;
    this.lastStation = station;
    this.lastBodies = bodies;
    this.hoveredTarget = null;
    this.renderContractsAndHyperdrive(state, station, bodies);
    this.renderGalaxyMap();
  }

  public dispose(): void {
    this.contractsColEl.removeEventListener('click', this.onContractsClick);
    this.hyperdriveColEl.removeEventListener('click', this.onHyperdriveClick);
  }

  private resolveContractMapTarget(
    contract: Contract,
    state: GameState,
    currentStation: Station,
    bodies: CelestialBody[],
  ): HoveredMapTarget | null {
    const pos = resolveContractTargetPosition(contract, state, bodies);
    if (!pos) return null;

    let relayPos: { x: number; y: number; name: string } | undefined;
    if (contract.recommendedRelayStationId) {
      const relay = state.stations.find((s) => s.id === contract.recommendedRelayStationId);
      if (relay) {
        relayPos = { x: relay.position.x, y: relay.position.y, name: relay.name };
      }
    }

    const distance = Math.hypot(pos.x - currentStation.position.x, pos.y - currentStation.position.y);
    return {
      kind: 'contract',
      x: pos.x,
      y: pos.y,
      label: contract.title,
      systemName:
        contract.targetSystemName ?? contract.targetBodyName ?? contract.targetStationName ?? '—',
      distance,
      relayPos,
    };
  }

  private bindHoverTarget(el: HTMLElement, target: HoveredMapTarget | null): void {
    if (!target) return;
    const enter = (): void => {
      this.hoveredTarget = target;
      this.renderGalaxyMap();
    };
    const leave = (): void => {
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

  private formatContractTravelMeta(contract: Contract): string {
    const tierBadge = contract.distanceTier
      ? `<span class="tier-badge is-${contract.distanceTier}">${TIER_LABELS[contract.distanceTier]}</span>`
      : '';
    const sysLabel = contract.targetSystemName
      ? `<span>Système : ${contract.targetSystemName}</span>`
      : '';
    const legLabel =
      contract.effectiveTravelDist && contract.effectiveTravelDist > 0
        ? contract.distanceTier === 'relay'
          ? `<span>Vol depuis relais : ~${formatInt(contract.effectiveTravelDist)} u</span>`
          : `<span>Trajet : ~${formatInt(contract.effectiveTravelDist)} u</span>`
        : '';
    return `${tierBadge}${sysLabel}${legLabel}`;
  }

  private renderContractsAndHyperdrive(
    state: GameState,
    currentStation: Station,
    bodies: CelestialBody[],
  ): void {
    this.contractsColEl.innerHTML = '';
    this.hyperdriveColEl.innerHTML = '';
    this.renderedContracts = [];
    this.renderedHyperTargets = [];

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
          <span class="shop-item-tag">Actif</span>
        </div>
        <div class="shop-item-desc">${active.description}</div>
        <div class="shop-item-stats">
          ${this.formatContractTravelMeta(active)}
          <span>Prime : ${active.reward} ◆</span>
          ${scanInfo}
        </div>
        <div class="shop-item-actions">
          <button type="button" class="shop-btn is-danger" data-contract-action="abandon">Abandonner</button>
        </div>
      `;

      this.bindHoverTarget(
        activeCard,
        this.resolveContractMapTarget(active, state, currentStation, bodies),
      );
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
        const idx = this.renderedContracts.length;
        this.renderedContracts.push(contract);

        const card = document.createElement('div');
        card.className = 'shop-item';
        card.innerHTML = `
          <div class="shop-item-head">
            <span class="shop-item-name">${contract.title}</span>
            <span class="shop-item-tag">${contract.reward} ◆</span>
          </div>
          <div class="shop-item-desc">${contract.description}</div>
          <div class="shop-item-stats">
            ${this.formatContractTravelMeta(contract)}
          </div>
          <div class="shop-item-actions">
            <button type="button" class="shop-btn is-buy ${active ? 'is-disabled' : ''}" data-contract-action="accept" data-contract-index="${idx}"${active ? ' disabled' : ''}>Accepter</button>
          </div>
        `;

        this.bindHoverTarget(
          card,
          this.resolveContractMapTarget(contract, state, currentStation, bodies),
        );
        contractsItems.appendChild(card);
      }
    }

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
      const idx = this.renderedHyperTargets.length;
      this.renderedHyperTargets.push(target);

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

      const disabled = !canAffordJump || Boolean(entry.blockedReason);
      const jumpLabel = entry.blockedReason
        ? 'Saut interdit'
        : `Saut Hyperdrive · ${costLabel}`;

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
          <span>${formatInt(entry.distance)} u</span>
        </div>
        ${blockedHtml}
        <div class="shop-item-actions">
          <button type="button" class="shop-btn is-equip ${disabled ? 'is-disabled' : ''}" data-hyperdrive-index="${idx}"${disabled ? ' disabled' : ''}>${jumpLabel}</button>
        </div>
      `;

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
    const bodies = this.lastBodies;
    const ctx = this.galaxyCtx;
    const half = GALAXY_MAP_SIZE * 0.5;
    const scale = (half - 10) / GALAXY_RANGE;

    const toX = (wx: number): number => half + wx * scale;
    const toY = (wy: number): number => half + wy * scale;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, GALAXY_MAP_SIZE, GALAXY_MAP_SIZE);
    drawGalaxyMapBackdrop(ctx, GALAXY_MAP_SIZE, undefined, 10, 6);

    if (!state || !currentStation) return;

    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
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

    const activeTarget = state.activeContract
      ? this.resolveContractMapTarget(state.activeContract, state, currentStation, bodies)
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

    const hover = this.hoveredTarget;
    if (hover) {
      const hx = toX(hover.x);
      const hy = toY(hover.y);
      const color = hover.kind === 'contract' ? '#ffd166' : '#c77dff';

      ctx.save();
      if (hover.kind === 'contract' && hover.relayPos) {
        const rx = toX(hover.relayPos.x);
        const ry = toY(hover.relayPos.y);

        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = '#56cfe1';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(rx, ry);
        ctx.stroke();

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

      ctx.fillStyle =
        hover.kind === 'contract' ? 'rgba(255, 209, 102, 0.22)' : 'rgba(199, 125, 255, 0.24)';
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
        this.galaxyCaptionEl.textContent = `${hover.systemName} · Relais ${hover.relayPos.name} (+${formatInt(legDist)} u)`;
      } else {
        this.galaxyCaptionEl.textContent = `${hover.systemName} · ${formatInt(hover.distance)} u`;
      }
      this.galaxyCaptionEl.style.color = color;
    } else {
      const originLabel = currentStation.systemName || 'Bordure';
      this.galaxyCaptionEl.textContent = `Position : ${originLabel} (survoler pour cibler)`;
      this.galaxyCaptionEl.style.color = '#9cb2d6';
    }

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
