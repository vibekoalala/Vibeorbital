import type { PersistentRecords } from '../game/progression';
import type { GameState } from '../game/types';

export interface GameOverCallbacks {
  onRestartSurvival: () => void;
  onContinueInvincible: () => void;
}

function formatInt(value: number): string {
  return Math.round(value)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

export class GameOverModalController {
  private readonly backdropEl: HTMLDivElement;
  private readonly recordBadgeEl: HTMLSpanElement;
  private readonly scoreEl: HTMLSpanElement;
  private readonly bestScoreEl: HTMLSpanElement;
  private readonly killsEl: HTMLSpanElement;
  private readonly maxComboEl: HTMLSpanElement;
  private readonly systemsEl: HTMLSpanElement;
  private readonly contractsEl: HTMLSpanElement;
  private readonly slingshotsEl: HTMLSpanElement;

  constructor(callbacks: GameOverCallbacks) {
    this.backdropEl = document.createElement('div');
    this.backdropEl.className = 'gameover-backdrop hidden';
    this.backdropEl.innerHTML = `
      <div class="gameover-card" role="dialog" aria-modal="true" aria-labelledby="gameover-title">
        <div class="gameover-header">
          <div class="gameover-eyebrow">Télémétrie finale</div>
          <h2 class="gameover-title" id="gameover-title">Vaisseau Détruit</h2>
          <span class="gameover-record-badge hidden" id="go-new-record">NOUVEAU RECORD !</span>
        </div>

        <div class="gameover-stats">
          <div class="gameover-stat-row">
            <span class="gameover-stat-label">Score final</span>
            <span class="gameover-stat-value" id="go-score">0</span>
          </div>
          <div class="gameover-stat-row">
            <span class="gameover-stat-label">Meilleur score</span>
            <span class="gameover-stat-value" id="go-best-score">0</span>
          </div>
          <div class="gameover-stat-row">
            <span class="gameover-stat-label">Éliminations</span>
            <span class="gameover-stat-value" id="go-kills">0</span>
          </div>
          <div class="gameover-stat-row">
            <span class="gameover-stat-label">Combo max</span>
            <span class="gameover-stat-value" id="go-max-combo">×0</span>
          </div>
          <div class="gameover-stat-row">
            <span class="gameover-stat-label">Systèmes découverts</span>
            <span class="gameover-stat-value" id="go-systems">0 / 0</span>
          </div>
          <div class="gameover-stat-row">
            <span class="gameover-stat-label">Contrats remplis</span>
            <span class="gameover-stat-value" id="go-contracts">0</span>
          </div>
          <div class="gameover-stat-row">
            <span class="gameover-stat-label">Frondes gravitationnelles</span>
            <span class="gameover-stat-value" id="go-slingshots">0</span>
          </div>
        </div>

        <div class="gameover-actions">
          <button class="gameover-btn primary" id="go-restart" type="button">Nouvelle Galaxie (Survie)</button>
          <button class="gameover-btn secondary" id="go-invincible" type="button">Continuer en Mode Invincible</button>
        </div>
      </div>
    `;
    document.body.appendChild(this.backdropEl);

    this.recordBadgeEl = this.backdropEl.querySelector<HTMLSpanElement>('#go-new-record')!;
    this.scoreEl = this.backdropEl.querySelector<HTMLSpanElement>('#go-score')!;
    this.bestScoreEl = this.backdropEl.querySelector<HTMLSpanElement>('#go-best-score')!;
    this.killsEl = this.backdropEl.querySelector<HTMLSpanElement>('#go-kills')!;
    this.maxComboEl = this.backdropEl.querySelector<HTMLSpanElement>('#go-max-combo')!;
    this.systemsEl = this.backdropEl.querySelector<HTMLSpanElement>('#go-systems')!;
    this.contractsEl = this.backdropEl.querySelector<HTMLSpanElement>('#go-contracts')!;
    this.slingshotsEl = this.backdropEl.querySelector<HTMLSpanElement>('#go-slingshots')!;

    const restartBtn = this.backdropEl.querySelector<HTMLButtonElement>('#go-restart')!;
    const invincibleBtn = this.backdropEl.querySelector<HTMLButtonElement>('#go-invincible')!;

    restartBtn.addEventListener('click', () => {
      restartBtn.blur();
      callbacks.onRestartSurvival();
    });

    invincibleBtn.addEventListener('click', () => {
      invincibleBtn.blur();
      callbacks.onContinueInvincible();
    });
  }

  public sync(state: GameState, records: PersistentRecords, isNewRecord: boolean): void {
    const visible = state.player.gameOver && !state.player.invincible;
    this.backdropEl.classList.toggle('hidden', !visible);
    if (!visible) return;

    this.recordBadgeEl.classList.toggle('hidden', !isNewRecord);
    this.scoreEl.textContent = formatInt(state.player.score);
    this.bestScoreEl.textContent = formatInt(records.bestScore);
    this.killsEl.textContent = formatInt(state.player.totalKills);
    this.maxComboEl.textContent = `×${state.player.maxCombo}`;
    this.systemsEl.textContent = `${state.discoveredSystems.size} / ${state.totalSystemsCount}`;
    this.contractsEl.textContent = formatInt(state.player.contractsCompleted);
    this.slingshotsEl.textContent = formatInt(state.player.slingshotCount);
  }
}
