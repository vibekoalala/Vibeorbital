import {
  computeBalanceReport,
  DEFAULT_BALANCE_SCENARIO,
  formatBalanceMarkdown,
  type BalanceReport,
  type BalanceScenario,
  type SingularityTtkMode,
} from '../game/balanceStats';
import { DIFFICULTIES, DIFFICULTY_ORDER, SHIP_CLASSES, SHIP_CLASS_ORDER } from '../game/rogueliteConfig';
import type { DifficultyId, EnemyRole, ShipClassId } from '../game/types';
import { queryRequired } from './dom';

type WeaponSortMode = 'order' | 'dps' | 'efficiency' | 'burst';

export interface BalanceModalCallbacks {
  onClose?: () => void;
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function ttkTierClass(ttkSec: number, isOneShot: boolean, impossible: boolean): string {
  if (impossible) return 'is-impossible';
  if (isOneShot) return 'is-oneshot';
  if (ttkSec <= 1.5) return 'is-fast';
  if (ttkSec <= 4.0) return 'is-good';
  if (ttkSec <= 10.0) return 'is-medium';
  if (ttkSec <= 25.0) return 'is-slow';
  return 'is-very-slow';
}

function formatNum(value: number, decimals = 2): string {
  if (!Number.isFinite(value)) return '∞';
  return value.toFixed(decimals);
}

/**
 * Page cachée d'équilibrage (accessible via `#balance` / `#equilibrage` ou depuis le panneau Debug).
 * Affiche les DPS de chaque arme, la matrice de vitesse de destruction (TTK) et la fiche ennemis.
 */
export class BalanceModalController {
  private readonly root: HTMLElement;
  private readonly contentEl: HTMLElement;
  private readonly summaryEl: HTMLElement;
  private readonly copyMdBtn: HTMLButtonElement;
  private readonly copyJsonBtn: HTMLButtonElement;
  private readonly callbacks: BalanceModalCallbacks;

  private scenario: BalanceScenario = { ...DEFAULT_BALANCE_SCENARIO };
  private sortMode: WeaponSortMode = 'order';
  private lastReport: BalanceReport = computeBalanceReport(this.scenario);
  private copyTimer: number | null = null;

  constructor(callbacks: BalanceModalCallbacks = {}, mountParent: HTMLElement = document.body) {
    this.callbacks = callbacks;
    this.root = document.createElement('section');
    this.root.className = 'balance-page';
    this.root.hidden = true;
    this.root.setAttribute('aria-label', 'Laboratoire d’équilibrage');

    const shipOptions = SHIP_CLASS_ORDER.map(
      (id) => `<option value="${id}">${escapeHtml(SHIP_CLASSES[id].name)}</option>`,
    ).join('');
    const diffOptions = DIFFICULTY_ORDER.map(
      (id) => `<option value="${id}">${escapeHtml(DIFFICULTIES[id].name)}</option>`,
    ).join('');

    this.root.innerHTML = `
      <div class="balance-shell">
        <header class="balance-header">
          <div>
            <div class="balance-eyebrow">OUTIL INTERNE · ACCÈS CACHÉ (#balance)</div>
            <h1 class="balance-title">⚖ Laboratoire d’Équilibrage</h1>
            <p class="balance-subtitle">
              DPS réels des armes et vitesse de destruction (TTK) par classe d’ennemi.
              Les calculs réutilisent directement <code>weaponConfig.ts</code>, <code>enemyConfig.ts</code> et <code>catalog.ts</code>.
            </p>
          </div>
          <div class="balance-header-actions">
            <button type="button" class="balance-btn" data-act="copy-md">Copier Markdown</button>
            <button type="button" class="balance-btn" data-act="copy-json">Copier JSON</button>
            <button type="button" class="balance-btn is-primary" data-act="close">Retour au jeu ✕</button>
          </div>
        </header>

        <div class="balance-controls">
          <div class="balance-ctrl-group">
            <div class="balance-ctrl-title">Arsenal joueur</div>
            <div class="balance-ctrl-grid">
              <label>Vaisseau
                <select data-field="shipClass">${shipOptions}</select>
              </label>
              <label>Caliber (dégâts)
                <input data-field="caliberLevel" type="number" min="0" max="5" step="1" value="0" />
              </label>
              <label>Overclock (cadence)
                <input data-field="overclockLevel" type="number" min="0" max="5" step="1" value="0" />
              </label>
              <label>Méta Armes
                <input data-field="metaWeaponLevel" type="number" min="0" max="5" step="1" value="0" />
              </label>
              <label>Salve Parallèle
                <input data-field="multishotStacks" type="number" min="0" max="2" step="1" value="0" />
              </label>
              <label>Optique Critique
                <input data-field="critLensStacks" type="number" min="0" max="3" step="1" value="0" />
              </label>
              <label>Rebonds Ricochet (×0.75ⁿ)
                <input data-field="ricochetBounces" type="number" min="0" max="2" step="1" value="0" />
              </label>
              <label>Maîtrise Solaire
                <input data-field="solarMasteryStacks" type="number" min="0" max="2" step="1" value="0" />
              </label>
              <label class="balance-check">
                <input data-field="overdrive" type="checkbox" />
                Overdrive (×1.45)
              </label>
            </div>
          </div>

          <div class="balance-ctrl-group">
            <div class="balance-ctrl-title">Scénario ennemi &amp; mode</div>
            <div class="balance-ctrl-grid">
              <label>Difficulté
                <select data-field="difficulty">${diffOptions}</select>
              </label>
              <label>Rôle ennemi
                <select data-field="enemyRole">
                  <option value="pursuer">Poursuivant</option>
                  <option value="guardian">Gardien</option>
                </select>
              </label>
              <label>Menace <span data-role="threat-label">×1.0</span>
                <input data-field="threatLevel" type="range" min="1" max="3" step="0.1" value="1" />
              </label>
              <label>Singularité (TTK)
                <select data-field="singularityMode">
                  <option value="vortex_mid">Vortex mi-rayon</option>
                  <option value="vortex_center">Vortex cœur</option>
                  <option value="direct">Impact direct seul</option>
                </select>
              </label>
              <label class="balance-check">
                <input data-field="elite" type="checkbox" />
                Élite (×1.75 PV)
              </label>
              <label class="balance-check">
                <input data-field="shieldedAffix" type="checkbox" />
                Affixe Bouclier (+2 PV/s)
              </label>
              <label>Tri armes
                <select data-field="sortMode">
                  <option value="order">Ordre arsenal</option>
                  <option value="dps">DPS direct ↓</option>
                  <option value="burst">Dégâts/salve ↓</option>
                  <option value="efficiency">DPS / 100 ◆ ↓</option>
                </select>
              </label>
              <div class="balance-reset-wrap">
                <button type="button" class="balance-btn" data-act="reset">Réinitialiser</button>
              </div>
            </div>
          </div>
        </div>

        <div class="balance-summary" data-role="summary"></div>
        <div class="balance-content" data-role="content"></div>

        <footer class="balance-note">
          <strong>Hypothèses de calcul :</strong>
          <code>fireCooldown</code> et la régénération <code>shielded</code> avancent en temps réel (<code>dt</code>),
          tandis que l’âge et les dégâts continus du vortex de l’Orbe de Singularité avancent en temps physique
          (<code>PHYSICS_TIME_SCALE = ${DEFAULT_BALANCE_SCENARIO.physicsTimeScale}</code>).
          Le 1<sup>er</sup> tir part à <code>t = 0</code> (un ennemi détruit par la 1<sup>re</sup> salve affiche <strong>OS / 0.00 s</strong>).
          Le TTK suppose que tous les projectiles de la salve touchent la cible.
        </footer>
      </div>
    `;

    this.summaryEl = queryRequired(this.root, '[data-role="summary"]');
    this.contentEl = queryRequired(this.root, '[data-role="content"]');
    this.copyMdBtn = queryRequired(this.root, '[data-act="copy-md"]');
    this.copyJsonBtn = queryRequired(this.root, '[data-act="copy-json"]');

    this.root.addEventListener('click', this.handleClick);
    this.root.addEventListener('input', this.handleFieldChange);
    this.root.addEventListener('change', this.handleFieldChange);
    this.root.addEventListener('keydown', this.handleKeyDown);

    mountParent.appendChild(this.root);
    this.syncControlsFromScenario();
    this.render();
  }

  public isOpen(): boolean {
    return !this.root.hidden;
  }

  public show(): void {
    this.root.hidden = false;
    this.render();
  }

  public hide(): void {
    this.root.hidden = true;
  }

  public toggle(): void {
    if (this.isOpen()) this.hide();
    else this.show();
  }

  public dispose(): void {
    if (this.copyTimer !== null) {
      window.clearTimeout(this.copyTimer);
      this.copyTimer = null;
    }
    this.root.removeEventListener('click', this.handleClick);
    this.root.removeEventListener('input', this.handleFieldChange);
    this.root.removeEventListener('change', this.handleFieldChange);
    this.root.removeEventListener('keydown', this.handleKeyDown);
    this.root.remove();
  }

  private readonly handleKeyDown = (ev: KeyboardEvent): void => {
    const tag = (ev.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'SELECT') {
      ev.stopPropagation();
    }
    if (ev.key === 'Escape') {
      ev.stopPropagation();
      this.hide();
      this.callbacks.onClose?.();
    }
  };

  private readonly handleClick = (ev: MouseEvent): void => {
    const btn = (ev.target as HTMLElement | null)?.closest<HTMLButtonElement>('button[data-act]');
    if (!btn) return;
    switch (btn.dataset.act) {
      case 'close':
        this.hide();
        this.callbacks.onClose?.();
        break;
      case 'reset':
        this.scenario = { ...DEFAULT_BALANCE_SCENARIO };
        this.sortMode = 'order';
        this.syncControlsFromScenario();
        this.render();
        break;
      case 'copy-md':
        void this.copyText(formatBalanceMarkdown(this.lastReport), this.copyMdBtn, 'Copier Markdown');
        break;
      case 'copy-json':
        void this.copyText(JSON.stringify(this.lastReport, null, 2), this.copyJsonBtn, 'Copier JSON');
        break;
    }
    btn.blur();
  };

  private readonly handleFieldChange = (ev: Event): void => {
    const el = ev.target as HTMLInputElement | HTMLSelectElement | null;
    if (!el || !el.dataset.field) return;

    const field = el.dataset.field;
    if (field === 'sortMode') {
      this.sortMode = el.value as WeaponSortMode;
      this.render();
      return;
    }

    const intClamp = (raw: string, min: number, max: number): number => {
      const n = Math.floor(Number(raw));
      if (!Number.isFinite(n)) return min;
      return Math.max(min, Math.min(max, n));
    };

    switch (field) {
      case 'shipClass':
        this.scenario.shipClass = el.value as ShipClassId;
        break;
      case 'caliberLevel':
        this.scenario.caliberLevel = intClamp(el.value, 0, 5);
        break;
      case 'overclockLevel':
        this.scenario.overclockLevel = intClamp(el.value, 0, 5);
        break;
      case 'metaWeaponLevel':
        this.scenario.metaWeaponLevel = intClamp(el.value, 0, 5);
        break;
      case 'multishotStacks':
        this.scenario.multishotStacks = intClamp(el.value, 0, 2);
        break;
      case 'critLensStacks':
        this.scenario.critLensStacks = intClamp(el.value, 0, 3);
        break;
      case 'ricochetBounces':
        this.scenario.ricochetBounces = intClamp(el.value, 0, 2);
        break;
      case 'solarMasteryStacks':
        this.scenario.solarMasteryStacks = intClamp(el.value, 0, 2);
        break;
      case 'overdrive':
        this.scenario.overdrive = (el as HTMLInputElement).checked;
        break;
      case 'difficulty':
        this.scenario.difficulty = el.value as DifficultyId;
        break;
      case 'enemyRole':
        this.scenario.enemyRole = el.value as EnemyRole;
        break;
      case 'threatLevel': {
        const val = Number(el.value);
        this.scenario.threatLevel = Number.isFinite(val) ? Math.max(1, Math.min(3, val)) : 1;
        break;
      }
      case 'singularityMode':
        this.scenario.singularityMode = el.value as SingularityTtkMode;
        break;
      case 'elite':
        this.scenario.elite = (el as HTMLInputElement).checked;
        break;
      case 'shieldedAffix':
        this.scenario.shieldedAffix = (el as HTMLInputElement).checked;
        break;
    }

    const threatLabel = this.root.querySelector<HTMLElement>('[data-role="threat-label"]');
    if (threatLabel) {
      threatLabel.textContent = `×${this.scenario.threatLevel.toFixed(1)}`;
    }
    this.render();
  };

  private syncControlsFromScenario(): void {
    const setVal = (field: string, value: string): void => {
      const el = this.root.querySelector<HTMLInputElement | HTMLSelectElement>(
        `[data-field="${field}"]`,
      );
      if (el) el.value = value;
    };
    const setChecked = (field: string, checked: boolean): void => {
      const el = this.root.querySelector<HTMLInputElement>(`[data-field="${field}"]`);
      if (el) el.checked = checked;
    };

    setVal('shipClass', this.scenario.shipClass);
    setVal('caliberLevel', String(this.scenario.caliberLevel));
    setVal('overclockLevel', String(this.scenario.overclockLevel));
    setVal('metaWeaponLevel', String(this.scenario.metaWeaponLevel));
    setVal('multishotStacks', String(this.scenario.multishotStacks));
    setVal('critLensStacks', String(this.scenario.critLensStacks));
    setVal('ricochetBounces', String(this.scenario.ricochetBounces));
    setVal('solarMasteryStacks', String(this.scenario.solarMasteryStacks));
    setChecked('overdrive', this.scenario.overdrive);
    setVal('difficulty', this.scenario.difficulty);
    setVal('enemyRole', this.scenario.enemyRole);
    setVal('threatLevel', String(this.scenario.threatLevel));
    setVal('singularityMode', this.scenario.singularityMode);
    setChecked('elite', this.scenario.elite);
    setChecked('shieldedAffix', this.scenario.shieldedAffix);
    setVal('sortMode', this.sortMode);

    const threatLabel = this.root.querySelector<HTMLElement>('[data-role="threat-label"]');
    if (threatLabel) threatLabel.textContent = `×${this.scenario.threatLevel.toFixed(1)}`;
  }

  private async copyText(text: string, btn: HTMLButtonElement, defaultLabel: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      btn.textContent = '✓ Copié !';
      if (this.copyTimer !== null) window.clearTimeout(this.copyTimer);
      this.copyTimer = window.setTimeout(() => {
        this.copyMdBtn.textContent = 'Copier Markdown';
        this.copyJsonBtn.textContent = 'Copier JSON';
        this.copyTimer = null;
      }, 1600);
    } catch {
      btn.textContent = 'Copie impossible';
      window.setTimeout(() => {
        btn.textContent = defaultLabel;
      }, 1600);
    }
  }

  private render(): void {
    const report = computeBalanceReport(this.scenario);
    this.lastReport = report;

    const sortedWeapons = [...report.weapons].sort((a, b) => {
      switch (this.sortMode) {
        case 'dps':
          return b.directDps - a.directDps;
        case 'burst':
          return b.burstDamage - a.burstDamage;
        case 'efficiency':
          return (b.dpsPer100Debris ?? -1) - (a.dpsPer100Debris ?? -1);
        case 'order':
        default:
          return 0;
      }
    });

    const shieldWarning =
      this.scenario.elite && this.scenario.shieldedAffix
        ? `<span class="balance-pill is-warning">Régén. Bouclier +2.0 PV/s</span>`
        : '';

    this.summaryEl.innerHTML = `
      <span class="balance-pill">Dégâts <strong>×${report.damageMul.toFixed(2)}</strong></span>
      <span class="balance-pill">Cadence <strong>×${report.fireRateMul.toFixed(2)}</strong></span>
      <span class="balance-pill">Vélocité <strong>×${report.muzzleSpeedMul.toFixed(2)}</strong></span>
      <span class="balance-pill">Critique <strong>${Math.round(report.critChance * 100)}%</strong></span>
      <span class="balance-pill">Échelle physique <strong>×${report.scenario.physicsTimeScale.toFixed(2)}</strong></span>
      ${shieldWarning}
    `;

    const weaponRowsHtml = sortedWeapons
      .map((w) => {
        const barPct = report.maxDirectDps > 0 ? Math.min(100, (w.directDps / report.maxDirectDps) * 100) : 0;
        let specialHtml = '<span class="balance-muted">—</span>';
        if (w.singularity) {
          const s = w.singularity;
          specialHtml = `
            <div class="balance-special">
              <span>Vortex : <strong>${s.vortexEdgeDps.toFixed(2)} → ${s.vortexCenterDps.toFixed(2)}</strong> PV/s</span>
              <span class="balance-sub">Vie ${s.realLifetimeSec.toFixed(1)} s · Implosion ${s.implosionCenterDamage.toFixed(1)} PV · 1 orbe cœur ${s.totalDmgPerOrbCenter.toFixed(1)} PV</span>
              <span class="balance-sub">Chevauchement (~${s.avgConcurrentOrbs.toFixed(1)} orbes) : ${s.sustainedCenterDps.toFixed(1)} PV/s cœur</span>
            </div>
          `;
        } else if (w.pierceMaxDps !== null) {
          specialHtml = `
            <div class="balance-special">
              <span>Perce <strong>×${w.pierce}</strong></span>
              <span class="balance-sub">Max multi-cibles : ${w.pierceMaxDps.toFixed(2)} PV/s</span>
            </div>
          `;
        } else if (w.splashRadius > 0) {
          specialHtml = `
            <div class="balance-special">
              <span>Zone <strong>${w.splashRadius} u</strong></span>
              <span class="balance-sub">Bord : ${w.splashEdgeDamage.toFixed(2)} PV (45%)</span>
            </div>
          `;
        } else if (w.homingTurnRate > 0) {
          specialHtml = `
            <div class="balance-special">
              <span>Guidage auto</span>
              <span class="balance-sub">${w.homingTurnRate.toFixed(1)} rad/s</span>
            </div>
          `;
        }

        const priceLabel = w.price > 0 ? `${w.price} ◆` : 'Gratuit';
        const effLabel = w.dpsPer100Debris !== null ? w.dpsPer100Debris.toFixed(2) : '—';

        return `
          <tr>
            <td>
              <div class="balance-weapon-name">
                <span class="balance-swatch" style="background:${w.color}"></span>
                <div>
                  <strong>${escapeHtml(w.name)}</strong>
                  <div class="balance-sub">${priceLabel} · Vél. ${Math.round(w.muzzleSpeed)} u/s · Grav. ${w.gravityScale.toFixed(2)}×</div>
                </div>
              </div>
            </td>
            <td class="num">
              ${w.projectileDamage.toFixed(2)}
              ${report.critChance > 0 ? `<div class="balance-sub">brut ${w.projectileDamageNoCrit.toFixed(2)}</div>` : ''}
            </td>
            <td class="num">${w.shotCount}</td>
            <td class="num">
              ${w.fireRate.toFixed(2)} /s
              <div class="balance-sub">${w.shotIntervalSec.toFixed(2)} s</div>
            </td>
            <td class="num"><strong>${w.burstDamage.toFixed(2)}</strong></td>
            <td class="dps-cell">
              <div class="balance-dps-val">${w.directDps.toFixed(2)} <span>PV/s</span></div>
              <div class="balance-bar-track">
                <div class="balance-bar-fill" style="width:${barPct.toFixed(1)}%;background:${w.color}"></div>
              </div>
            </td>
            <td>${specialHtml}</td>
            <td class="num">${effLabel}</td>
          </tr>
        `;
      })
      .join('');

    const matrixHeaderCols = report.enemies
      .map(
        (e) => `
          <th class="num">
            <div class="balance-enemy-head">
              <span class="balance-swatch" style="background:${e.color}"></span>
              <span>${escapeHtml(e.label)}</span>
            </div>
            <div class="balance-sub">${e.effectiveHp} PV${e.hpRegenPerSec > 0 ? ` · +${e.hpRegenPerSec}/s` : ''}</div>
          </th>
        `,
      )
      .join('');

    const matrixRowsHtml = sortedWeapons
      .map((w) => {
        const cells = report.enemies
          .map((e) => {
            const m = report.matrix[w.id][e.type];
            const tier = ttkTierClass(m.ttkSec, m.isOneShot, m.impossible);
            const primary = m.impossible
              ? '∞'
              : m.isOneShot
                ? 'OS'
                : `${formatNum(m.ttkSec, 2)} s`;
            const sub = m.impossible
              ? 'Régén. ≥ DPS'
              : `${m.shotsToKill} ${w.shotCount > 1 ? 'salve' : 'tir'}${m.shotsToKill > 1 ? 's' : ''}`;
            const speed = m.impossible
              ? ''
              : m.isOneShot
                ? '0.00 s · instantané'
                : `${m.killSpeedHpPerSec.toFixed(1)} PV/s`;
            const tooltip = [
              `${w.name} → ${e.label} (${e.effectiveHp} PV)`,
              m.note,
              m.impossible
                ? 'Impossible : la régénération compense les dégâts.'
                : `TTK : ${m.ttkSec.toFixed(2)} s · ${m.shotsToKill} salve(s) · Overkill : ${m.overkill.toFixed(2)} PV`,
            ].join('\n');

            return `
              <td class="ttk-cell ${tier}" title="${escapeHtml(tooltip)}">
                <div class="ttk-main">${primary}</div>
                <div class="ttk-sub">${sub}</div>
                ${speed ? `<div class="ttk-speed">${speed}</div>` : ''}
              </td>
            `;
          })
          .join('');
        return `
          <tr>
            <th>
              <div class="balance-weapon-name compact">
                <span class="balance-swatch" style="background:${w.color}"></span>
                <span>${escapeHtml(w.shortName)}</span>
              </div>
            </th>
            ${cells}
          </tr>
        `;
      })
      .join('');

    const enemyRowsHtml = report.enemies
      .map(
        (e) => `
          <tr>
            <td>
              <div class="balance-weapon-name compact">
                <span class="balance-swatch" style="background:${e.color}"></span>
                <strong>${escapeHtml(e.label)}</strong>
                ${e.isElite ? '<span class="balance-tag">Élite</span>' : ''}
              </div>
            </td>
            <td class="num">${e.baseHp}</td>
            <td class="num"><strong>${e.effectiveHp}</strong>${e.hpRegenPerSec > 0 ? `<div class="balance-sub">+${e.hpRegenPerSec}/s</div>` : ''}</td>
            <td class="num">${Math.round(e.maxRelSpeed)} u/s</td>
            <td class="num">${e.standOffDistance} u</td>
            <td class="num">${e.ramDamage} PV</td>
            <td class="num">${e.boltDamage} × ${e.burstCount}<div class="balance-sub">/${e.fireCooldown.toFixed(1)} s · ${e.fireRange} u</div></td>
            <td class="num"><strong>${e.enemyDps.toFixed(2)}</strong> PV/s</td>
            <td class="num">${e.debrisValue} ◆ · ${e.xpValue} XP<div class="balance-sub">${e.scoreValue} pts</div></td>
          </tr>
        `,
      )
      .join('');

    const singModeLabel =
      this.scenario.singularityMode === 'direct'
        ? 'impact direct seul'
        : this.scenario.singularityMode === 'vortex_center'
          ? 'impact + vortex cœur + implosion'
          : 'impact + vortex mi-rayon + implosion';

    this.contentEl.innerHTML = `
      <section class="balance-section">
        <div class="balance-section-head">
          <h2>DPS des armes</h2>
          <span class="balance-sub">Comparaison monocible (barre = % du max direct)</span>
        </div>
        <div class="balance-table-wrap">
          <table class="balance-table">
            <thead>
              <tr>
                <th>Arme</th>
                <th class="num">Dégâts / proj.</th>
                <th class="num">Proj.</th>
                <th class="num">Cadence</th>
                <th class="num">Dégâts / salve</th>
                <th>DPS direct</th>
                <th>Mécanique spéciale</th>
                <th class="num">DPS / 100 ◆</th>
              </tr>
            </thead>
            <tbody>${weaponRowsHtml}</tbody>
          </table>
        </div>
      </section>

      <section class="balance-section">
        <div class="balance-section-head">
          <h2>Vitesse de destruction (TTK — Time To Kill)</h2>
          <span class="balance-sub">Singularité : <strong>${singModeLabel}</strong> · Survolez une cellule pour le détail</span>
        </div>
        <div class="balance-table-wrap">
          <table class="balance-table ttk-matrix">
            <thead>
              <tr>
                <th>Arme \\ Ennemi</th>
                ${matrixHeaderCols}
              </tr>
            </thead>
            <tbody>${matrixRowsHtml}</tbody>
          </table>
        </div>
      </section>

      <section class="balance-section">
        <div class="balance-section-head">
          <h2>Référence des ennemis</h2>
          <span class="balance-sub">PV effectifs et menace offensive selon le scénario actif</span>
        </div>
        <div class="balance-table-wrap">
          <table class="balance-table">
            <thead>
              <tr>
                <th>Classe</th>
                <th class="num">PV base</th>
                <th class="num">PV effectifs</th>
                <th class="num">Vitesse</th>
                <th class="num">Stand-off</th>
                <th class="num">Collision</th>
                <th class="num">Salve</th>
                <th class="num">DPS ennemi</th>
                <th class="num">Récompenses</th>
              </tr>
            </thead>
            <tbody>${enemyRowsHtml}</tbody>
          </table>
        </div>
      </section>
    `;
  }
}
