import { getPerkStacks } from '../game/perks';
import { PERKS } from '../game/rogueliteConfig';
import type { GameState, PerkId } from '../game/types';
import { queryRequired } from './dom';

export interface PerkModalCallbacks {
  onPickPerk: (id: PerkId) => void;
}

export class PerkModalController {
  private readonly callbacks: PerkModalCallbacks;
  private readonly backdropEl: HTMLDivElement;
  private readonly titleEl: HTMLHeadingElement;
  private readonly cardsEl: HTMLDivElement;
  private lastRenderKey = '';

  constructor(callbacks: PerkModalCallbacks) {
    this.callbacks = callbacks;

    this.backdropEl = document.createElement('div');
    this.backdropEl.className = 'perk-backdrop hidden';
    this.backdropEl.innerHTML = `
      <div class="perk-modal-card" role="dialog" aria-modal="true" aria-labelledby="perk-modal-title">
        <div class="perk-modal-header">
          <span class="perk-modal-eyebrow">✦ Amélioration Orbitale</span>
          <h2 class="perk-modal-title" id="perk-modal-title">Niveau 2 Atteint</h2>
          <p class="perk-modal-subtitle">Choisissez un Module Tactique — cliquez ou appuyez sur <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd></p>
        </div>
        <div class="perk-grid" id="perk-cards"></div>
      </div>
    `;
    document.body.appendChild(this.backdropEl);

    this.titleEl = queryRequired<HTMLHeadingElement>(this.backdropEl, '#perk-modal-title');
    this.cardsEl = queryRequired<HTMLDivElement>(this.backdropEl, '#perk-cards');
  }

  public hide(): void {
    this.lastRenderKey = '';
    this.backdropEl.classList.add('hidden');
  }

  public dispose(): void {
    this.backdropEl.remove();
  }

  public sync(state: GameState): void {
    const choices = state.player.pendingPerkChoices;
    const visible = state.perkModalOpen && choices.length > 0;
    if (!visible) {
      this.hide();
      return;
    }
    this.backdropEl.classList.remove('hidden');

    const renderKey = `${state.player.level}:${choices.map((id) => `${id}:${getPerkStacks(state.player, id)}`).join(',')}`;
    if (renderKey === this.lastRenderKey) return;
    this.lastRenderKey = renderKey;

    this.titleEl.textContent = `Niveau ${state.player.level} Atteint`;
    this.cardsEl.innerHTML = '';

    choices.forEach((perkId, idx) => {
      const spec = PERKS[perkId];
      const cur = getPerkStacks(state.player, perkId);
      const stackText = cur === 0 ? 'Nouveau' : `Niv. ${cur} → ${cur + 1}`;

      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'perk-card';
      card.style.setProperty('--perk-color', spec.color);
      card.innerHTML = `
        <div class="perk-card-top">
          <span class="perk-hotkey">[${idx + 1}]</span>
          <span class="perk-stack-badge${cur === 0 ? ' is-new' : ''}">${stackText}</span>
        </div>
        <div class="perk-icon-wrap">
          <div class="perk-icon" style="color: ${spec.color}; border-color: ${spec.color}66;">${spec.icon}</div>
        </div>
        <div class="perk-name">${spec.name}</div>
        <p class="perk-desc">${spec.description}</p>
        <div class="perk-select-cta">Installer le module →</div>
      `;

      card.addEventListener('click', () => {
        card.blur();
        this.callbacks.onPickPerk(perkId);
      });

      this.cardsEl.appendChild(card);
    });
  }
}
