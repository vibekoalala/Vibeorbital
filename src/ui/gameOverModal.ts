import { getComboMultiplier } from '../game/progression';
import type { MetaProfile, ShardRewardBreakdown } from '../game/metaProfile';
import type { GameState } from '../game/types';
import { queryRequired } from './dom';
import { formatDuration, formatInt, formatMultiplier } from './format';

export interface GameOverCallbacks {
  onReturnToHangar: () => void;
  onRestartSurvival: () => void;
  onContinueInvincible: () => void;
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

    this.cardEl = queryRequired<HTMLDivElement>(this.backdropEl, '.gameover-card');
    this.eyebrowEl = queryRequired<HTMLDivElement>(this.backdropEl, '#go-eyebrow');
    this.titleEl = queryRequired<HTMLHeadingElement>(this.backdropEl, '#gameover-title');
    this.recordBadgeEl = queryRequired<HTMLSpanElement>(this.backdropEl, '#go-new-record');
    this.scoreEl = queryRequired<HTMLSpanElement>(this.backdropEl, '#go-score');
    this.bestScoreEl = queryRequired<HTMLSpanElement>(this.backdropEl, '#go-best-score');
    this.survivalEl = queryRequired<HTMLSpanElement>(this.backdropEl, '#go-survival');
    this.killsEl = queryRequired<HTMLSpanElement>(this.backdropEl, '#go-kills');
    this.maxComboEl = queryRequired<HTMLSpanElement>(this.backdropEl, '#go-max-combo');
    this.systemsEl = queryRequired<HTMLSpanElement>(this.backdropEl, '#go-systems');
    this.contractsEl = queryRequired<HTMLSpanElement>(this.backdropEl, '#go-contracts');
    this.slingshotsEl = queryRequired<HTMLSpanElement>(this.backdropEl, '#go-slingshots');
    this.shardsBreakdownEl = queryRequired<HTMLDivElement>(
      this.backdropEl,
      '#go-shards-breakdown',
    );

    const hangarBtn = queryRequired<HTMLButtonElement>(this.backdropEl, '#go-hangar');
    const restartBtn = queryRequired<HTMLButtonElement>(this.backdropEl, '#go-restart');
    this.invincibleBtn = queryRequired<HTMLButtonElement>(this.backdropEl, '#go-invincible');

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

  public hide(): void {
    this.backdropEl.classList.add('hidden');
  }

  public dispose(): void {
    this.backdropEl.remove();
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
    this.maxComboEl.textContent =
      state.player.maxCombo >= 2
        ? `×${formatMultiplier(getComboMultiplier(state.player.maxCombo))} (${state.player.maxCombo})`
        : '×1';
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
