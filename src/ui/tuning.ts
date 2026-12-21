import { BUILTIN_PRESETS, DEFAULT_CONFIG, sanitizeConfig } from '../sim/config';
import type { SimConfig } from '../sim/types';

const STORAGE_KEY = 'orbital-proto-presets-v1';

interface SliderDef {
  key: keyof SimConfig;
  label: string;
  min: number;
  max: number;
  step: number;
  format: (v: number) => string;
}

const SLIDERS: SliderDef[] = [
  { key: 'gravityG', label: 'Gravité G', min: 0.2, max: 2.5, step: 0.05, format: (v) => v.toFixed(2) },
  { key: 'railSpeedScale', label: 'Vitesse rails', min: 0.2, max: 2.5, step: 0.05, format: (v) => `×${v.toFixed(2)}` },
  { key: 'mainThrust', label: 'Poussée W', min: 40, max: 350, step: 5, format: (v) => `${Math.round(v)}` },
  { key: 'retroRatio', label: 'Ratio frein S', min: 0.2, max: 1.4, step: 0.05, format: (v) => `${Math.round(v * 100)}%` },
  { key: 'turnRate', label: 'Rotation', min: 1.2, max: 7.0, step: 0.1, format: (v) => `${v.toFixed(1)}` },
  { key: 'fuelCapacity', label: 'Capacité réserve', min: 40, max: 300, step: 10, format: (v) => `${Math.round(v)}` },
  { key: 'fuelBurnRate', label: 'Conso / s', min: 3, max: 40, step: 1, format: (v) => `${Math.round(v)}` },
  { key: 'solarRechargeBase', label: 'Recharge solaire', min: 0.5, max: 18, step: 0.5, format: (v) => `${v.toFixed(1)}` },
  { key: 'survivalRecharge', label: 'Recharge survie', min: 0, max: 4, step: 0.05, format: (v) => `${v.toFixed(2)}` },
  { key: 'predictHorizon', label: 'Horizon prédiction', min: 6, max: 55, step: 1, format: (v) => `${Math.round(v)}s` },
  { key: 'dockMaxRelSpeed', label: 'Seuil docking v_r', min: 10, max: 90, step: 2, format: (v) => `${Math.round(v)}` },
];

export interface TuningCallbacks {
  onConfigChange: (config: SimConfig) => void;
  onRegenerateSeed: (seed: number) => void;
}

export class TuningPanel {
  private readonly panel: HTMLElement;
  private readonly toggleBtn: HTMLButtonElement;
  private readonly presetSelect: HTMLSelectElement;
  private readonly seedInput: HTMLInputElement;
  private readonly jsonArea: HTMLTextAreaElement;
  private readonly feedback: HTMLElement;
  private readonly sliderInputs = new Map<keyof SimConfig, { input: HTMLInputElement; out: HTMLOutputElement }>();

  private config: SimConfig;
  private isOpen = false;
  private savedPresets: Record<string, SimConfig> = {};

  constructor(root: HTMLElement, initialConfig: SimConfig, callbacks: TuningCallbacks) {
    this.config = { ...initialConfig };
    this.savedPresets = this.loadSavedPresets();

    root.insertAdjacentHTML(
      'beforeend',
      `
      <div class="tuning-wrapper">
        <button id="btn-tuning-toggle" type="button" class="hud-panel hud-btn tuning-toggle" title="Ouvrir le panneau de calibrage (P)">
          Calibrage <span class="kbd">P</span>
        </button>
        <section id="tuning-panel" class="hud-panel tuning-panel collapsed" aria-label="Panneau de calibrage">
          <div class="tuning-section">
            <span class="section-title">Presets</span>
            <select id="preset-select" class="preset-select" aria-label="Choisir un preset"></select>
            <div class="btn-row">
              <button id="btn-save-preset" type="button" class="hud-btn">Sauver local</button>
              <button id="btn-default-preset" type="button" class="hud-btn">Défaut</button>
            </div>
          </div>

          <div class="tuning-section">
            <span class="section-title">Seed des phases initiales</span>
            <div class="seed-row">
              <input id="seed-input" type="number" class="text-input" min="0" max="999999" />
              <button id="btn-rand-seed" type="button" class="hud-btn" title="Nouvelle seed aléatoire">Aléa</button>
            </div>
          </div>

          <div id="tuning-sliders" class="tuning-section">
            <span class="section-title">Paramètres physiques</span>
          </div>

          <div class="tuning-section">
            <span class="section-title">Import / Export JSON</span>
            <textarea id="json-area" class="json-area" spellcheck="false" aria-label="Configuration JSON"></textarea>
            <div class="btn-row">
              <button id="btn-copy-json" type="button" class="hud-btn">Copier JSON</button>
              <button id="btn-import-json" type="button" class="hud-btn">Importer</button>
            </div>
            <div id="tuning-feedback" class="tuning-feedback" aria-live="polite"></div>
          </div>
        </section>
      </div>
      `
    );

    this.toggleBtn = root.querySelector('#btn-tuning-toggle')!;
    this.panel = root.querySelector('#tuning-panel')!;
    this.presetSelect = root.querySelector('#preset-select')!;
    this.seedInput = root.querySelector('#seed-input')!;
    this.jsonArea = root.querySelector('#json-area')!;
    this.feedback = root.querySelector('#tuning-feedback')!;

    const sliderContainer = root.querySelector('#tuning-sliders')!;
    for (const def of SLIDERS) {
      const row = document.createElement('div');
      row.className = 'slider-row';
      row.innerHTML = `
        <div class="slider-label">
          <label for="sl-${def.key}">${def.label}</label>
          <output id="out-${def.key}">${def.format(this.config[def.key])}</output>
        </div>
        <input id="sl-${def.key}" type="range" min="${def.min}" max="${def.max}" step="${def.step}" value="${this.config[def.key]}" />
      `;
      sliderContainer.appendChild(row);
      const input = row.querySelector('input')!;
      const out = row.querySelector('output')!;
      this.sliderInputs.set(def.key, { input, out });

      input.addEventListener('input', () => {
        const val = parseFloat(input.value);
        this.config = { ...this.config, [def.key]: val };
        out.textContent = def.format(val);
        this.syncJsonArea();
        callbacks.onConfigChange(this.config);
      });
    }

    this.toggleBtn.addEventListener('click', () => this.toggle());

    this.populatePresetOptions();
    this.presetSelect.addEventListener('change', () => {
      const name = this.presetSelect.value;
      const preset = BUILTIN_PRESETS[name] ?? this.savedPresets[name];
      if (preset) {
        this.setConfig(preset);
        callbacks.onConfigChange(this.config);
        this.showFeedback(`Preset « ${name} » chargé.`);
      }
    });

    root.querySelector('#btn-save-preset')!.addEventListener('click', () => {
      const name = window.prompt('Nom du preset local :', `Custom ${Object.keys(this.savedPresets).length + 1}`);
      if (!name || !name.trim()) return;
      const clean = name.trim();
      this.savedPresets[clean] = { ...this.config };
      this.persistPresets();
      this.populatePresetOptions();
      this.presetSelect.value = clean;
      this.showFeedback(`Preset « ${clean} » sauvegardé.`);
    });

    root.querySelector('#btn-default-preset')!.addEventListener('click', () => {
      this.setConfig(DEFAULT_CONFIG);
      callbacks.onConfigChange(this.config);
      this.showFeedback('Valeurs par défaut restaurées.');
    });

    this.seedInput.value = String(this.config.seed);
    this.seedInput.addEventListener('change', () => {
      const parsed = Math.max(0, Math.min(999_999, Math.round(Number(this.seedInput.value) || 0)));
      this.config = { ...this.config, seed: parsed };
      this.seedInput.value = String(parsed);
      this.syncJsonArea();
      callbacks.onRegenerateSeed(parsed);
      this.showFeedback(`Seed ${parsed} appliquée.`);
    });

    root.querySelector('#btn-rand-seed')!.addEventListener('click', () => {
      const seed = Math.floor(Math.random() * 999_999);
      this.config = { ...this.config, seed };
      this.seedInput.value = String(seed);
      this.syncJsonArea();
      callbacks.onRegenerateSeed(seed);
      this.showFeedback(`Nouvelle seed : ${seed}.`);
    });

    root.querySelector('#btn-copy-json')!.addEventListener('click', async () => {
      this.syncJsonArea();
      try {
        await navigator.clipboard.writeText(this.jsonArea.value);
        this.showFeedback('JSON copié dans le presse-papiers.');
      } catch {
        this.jsonArea.select();
        this.showFeedback('Sélectionné — faites Ctrl+C pour copier.');
      }
    });

    root.querySelector('#btn-import-json')!.addEventListener('click', () => {
      try {
        const parsed = JSON.parse(this.jsonArea.value) as Partial<SimConfig>;
        const clean = sanitizeConfig(parsed, this.config);
        const seedChanged = clean.seed !== this.config.seed;
        this.setConfig(clean);
        callbacks.onConfigChange(this.config);
        if (seedChanged) {
          callbacks.onRegenerateSeed(clean.seed);
        }
        this.showFeedback('JSON importé avec succès.');
      } catch {
        this.showFeedback('JSON invalide.', true);
      }
    });

    this.syncJsonArea();
  }

  public toggle(): void {
    this.isOpen = !this.isOpen;
    this.panel.classList.toggle('collapsed', !this.isOpen);
    this.toggleBtn.classList.toggle('active', this.isOpen);
  }

  public setConfig(next: SimConfig): void {
    this.config = { ...next };
    this.seedInput.value = String(this.config.seed);
    for (const def of SLIDERS) {
      const entry = this.sliderInputs.get(def.key);
      if (entry) {
        entry.input.value = String(this.config[def.key]);
        entry.out.textContent = def.format(this.config[def.key]);
      }
    }
    this.syncJsonArea();
  }

  private syncJsonArea(): void {
    this.jsonArea.value = JSON.stringify(this.config, null, 2);
  }

  private populatePresetOptions(): void {
    this.presetSelect.innerHTML = '';
    const addGroup = (label: string, entries: string[]) => {
      if (entries.length === 0) return;
      const og = document.createElement('optgroup');
      og.label = label;
      for (const name of entries) {
        const opt = document.createElement('option');
        opt.value = name;
        opt.textContent = name;
        og.appendChild(opt);
      }
      this.presetSelect.appendChild(og);
    };
    addGroup('Intégrés', Object.keys(BUILTIN_PRESETS));
    addGroup('Locaux', Object.keys(this.savedPresets));
  }

  private loadSavedPresets(): Record<string, SimConfig> {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw) as Record<string, Partial<SimConfig>>;
      const result: Record<string, SimConfig> = {};
      for (const [k, v] of Object.entries(parsed)) {
        result[k] = sanitizeConfig(v, DEFAULT_CONFIG);
      }
      return result;
    } catch {
      return {};
    }
  }

  private persistPresets(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.savedPresets));
    } catch {
      // ignore quota/storage errors
    }
  }

  private showFeedback(msg: string, isError = false): void {
    this.feedback.textContent = msg;
    this.feedback.classList.toggle('error', isError);
    window.setTimeout(() => {
      if (this.feedback.textContent === msg) {
        this.feedback.textContent = '';
      }
    }, 3200);
  }
}
