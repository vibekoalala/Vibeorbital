import type { MetaProfile, ShardRewardBreakdown } from '../game/roguelite';
import type { GameState } from '../game/types';

export interface GameOverCallbacks {
  onReturnToHangar: () => void;
  onRestartSurvival: () => void;
  onContinueInvincible: () => void;
}

function formatInt(value: number): string {
  return Math.round(value)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  if (total < 60) return `${total} s`;
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}m ${secs.toString().padStart(2, '0')}s`;
}

export class GameOverModalController {
  private readonly backdropEl: HTMLDivElement;
  private readonly cardEl: HTMLDivElement;
  private readonly eyebrowEl: HTMLDivElement;
  private readonly titleEl: HTMLHeadingElement;
  private readonly recordBadgeEl: HTMLSpanElement;
  private readonly scoreEl: HTMLSpanElement;
  private readonly bestScoreEl: HTMLSpanElement;
  private readonly survivalEl: HTMLSpanElement;
  private readonly killsEl: HTMLSpanElement;
  private readonly maxComboEl: HTMLSpanElement;
  private readonly systemsEl: HTMLSpanElement;
  private readonly contractsEl: HTMLSpanElement;
  private readonly slingshotsEl: HTMLSpanElement;
  private readonly shardsBreakdownEl: HTMLDivElement;
  private readonly invincibleBtn: HTMLButtonElement;

  constructor(callbacks: GameOverCallbacks) {
    this.backdropEl = document.createElement('div');
    this.backdropEl.className = 'gameover-backdrop hidden';
    this.backdropEl.innerHTML = `
      <div class="gameover-card" role="dialog" aria-modal="true" aria-labelledby="gameover-title">
        <div class="gameover-header">
          <div class="gameover-eyebrow" id="go-eyebrow">Télémétrie finale</div>
          <h2 class="gameover-title" id="gameover-title">Vaisseau Détruit</h2>
          <span class="gameover-record-badge new-record-badge hidden" id="go-new-record">NOUVEAU RECORD !</span>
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
            <span class="gameover-stat-label">Durée de survie</span>
            <span class="gameover-stat-value" id="go-survival">0 s</span>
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

        <div class="shards-breakdown" id="go-shards-breakdown"></div>

        <div class="gameover-actions">
          <button class="gameover-btn primary" id="go-hangar" type="button">🏠 Hangar &amp; Atelier Méta</button>
          <button class="gameover-btn secondary" id="go-restart" type="button">🚀 Relancer l'Expédition</button>
          <button class="gameover-btn secondary" id="go-invincible" type="button">🧪 Continuer en Invincible (0 ✦)</button>
        </div>
      </div>
    `;
    document.body.appendChild(this.backdropEl);

    this.cardEl = this.backdropEl.querySelector<HTMLDivElement>('.gameover-card')!;
    this.eyebrowEl = this.backdropEl.querySelector<HTMLDivElement>('#go-eyebrow')!;
    this.titleEl = this.backdropEl.querySelector<HTMLHeadingElement>('#gameover-title')!;
    this.recordBadgeEl = this.backdropEl.querySelector<HTMLSpanElement>('#go-new-record')!;
    this.scoreEl = this.backdropEl.querySelector<HTMLSpanElement>('#go-score')!;
    this.bestScoreEl = this.backdropEl.querySelector<HTMLSpanElement>('#go-best-score')!;
    this.survivalEl = this.backdropEl.querySelector<HTMLSpanElement>('#go-survival')!;
    this.killsEl = this.backdropEl.querySelector<HTMLSpanElement>('#go-kills')!;
    this.maxComboEl = this.backdropEl.querySelector<HTMLSpanElement>('#go-max-combo')!;
    this.systemsEl = this.backdropEl.querySelector<HTMLSpanElement>('#go-systems')!;
    this.contractsEl = this.backdropEl.querySelector<HTMLSpanElement>('#go-contracts')!;
    this.slingshotsEl = this.backdropEl.querySelector<HTMLSpanElement>('#go-slingshots')!;
    this.shardsBreakdownEl = this.backdropEl.querySelector<HTMLDivElement>('#go-shards-breakdown')!;

    const hangarBtn = this.backdropEl.querySelector<HTMLButtonElement>('#go-hangar')!;
    const restartBtn = this.backdropEl.querySelector<HTMLButtonElement>('#go-restart')!;
    this.invincibleBtn = this.backdropEl.querySelector<HTMLButtonElement>('#go-invincible')!;

    hangarBtn.addEventListener('click', () => {
      hangarBtn.blur();
      callbacks.onReturnToHangar();
    });

    restartBtn.addEventListener('click', () => {
      restartBtn.blur();
      callbacks.onRestartSurvival();
    });

    this.invincibleBtn.addEventListener('click', () => {
      this.invincibleBtn.blur();
      callbacks.onContinueInvincible();
    });
  }

  public sync(
    state: GameState,
    profile: MetaProfile,
    breakdown: ShardRewardBreakdown | null,
    isNewRecord: boolean,
  ): void {
    const extracted = state.player.runEndReason === 'extracted';
    const visible = state.player.gameOver && (extracted || !state.player.invincible);
    this.backdropEl.classList.toggle('hidden', !visible);
    if (!visible) return;

    this.cardEl.classList.toggle('is-extracted', extracted);
    this.eyebrowEl.textContent = extracted ? 'Extraction réussie' : 'Télémétrie finale';
    this.titleEl.textContent = extracted ? '✦ Extraction Galactique !' : 'Vaisseau Détruit';
    this.invincibleBtn.classList.toggle('hidden', extracted || state.player.invincible);

    this.recordBadgeEl.classList.toggle('hidden', !isNewRecord);
    this.scoreEl.textContent = formatInt(state.player.score);
    this.bestScoreEl.textContent = formatInt(profile.bestScore);
    this.survivalEl.textContent = formatDuration(state.player.survivalTimeSec);
    this.killsEl.textContent = formatInt(state.player.totalKills);
    this.maxComboEl.textContent = `×${state.player.maxCombo}`;
    this.systemsEl.textContent = `${state.discoveredSystems.size} / ${state.totalSystemsCount}`;
    this.contractsEl.textContent = formatInt(state.player.contractsCompleted);
    this.slingshotsEl.textContent = formatInt(state.player.slingshotCount);

    this.renderBreakdown(profile, breakdown);
  }

  private renderBreakdown(profile: MetaProfile, breakdown: ShardRewardBreakdown | null): void {
    if (!breakdown || breakdown.sandboxZero) {
      this.shardsBreakdownEl.innerHTML = `
        <div class="shards-breakdown-title">Bilan d'Éclats Quantiques (✦)</div>
        <div class="shards-sandbox-msg">Mode Invincible / Bac à sable : 0 ✦ gagnés</div>
        <div class="shards-wallet-row">Portefeuille : <strong>${formatInt(profile.quantumShards)} ✦</strong></div>
      `;
      return;
    }

    const multSummary = `×${breakdown.difficultyMul.toFixed(2)} × ×${breakdown.metaMul.toFixed(2)} × ×${breakdown.extractionMul.toFixed(2)}`;
    this.shardsBreakdownEl.innerHTML = `
      <div class="shards-breakdown-title">Bilan d'Éclats Quantiques (✦)</div>
      <div class="shards-breakdown-rows">
        <div class="shards-row">
          <span>Temps de survie (${formatDuration(breakdown.survivalSec)})</span>
          <span>+${formatInt(breakdown.timeShards)} ✦</span>
        </div>
        <div class="shards-row">
          <span>Éliminations (${formatInt(breakdown.totalKills)} · ${formatInt(breakdown.eliteKills)} él. · ${formatInt(breakdown.bossKills)} boss)</span>
          <span>+${formatInt(breakdown.killShards)} ✦</span>
        </div>
        <div class="shards-row">
          <span>Exploration &amp; Contrats</span>
          <span>+${formatInt(breakdown.objectiveShards)} ✦</span>
        </div>
        <div class="shards-row">
          <span>Multiplicateurs (Secteur × Atelier × Extraction)</span>
          <span>${multSummary}</span>
        </div>
      </div>
      <div class="shards-total-row">
        <span>Total récolté</span>
        <strong>+${formatInt(breakdown.totalShards)} ✦</strong>
      </div>
      <div class="shards-wallet-row">Portefeuille : <strong>${formatInt(profile.quantumShards)} ✦</strong></div>
    `;
  }
}
