import type { CelestialBodyDef, SimConfig, StationDef } from './types';

/**
 * Default calibrated configuration for a compact, playable 2D solar system.
 * Distances are in world units; orbital speeds satisfy v = sqrt(G * M_parent / r)
 * at gravityG = 1 and railSpeedScale = 1 for visually coherent circular rails.
 */
export const DEFAULT_CONFIG: SimConfig = {
  seed: 4219,
  gravityG: 1.0,
  railSpeedScale: 1.0,
  mainThrust: 85,
  retroRatio: 0.65,
  turnRate: 3.6,
  fuelCapacity: 100,
  fuelBurnRate: 14,
  solarRechargeBase: 4.5,
  solarRefDistance: 1050,
  survivalRecharge: 0.65,
  predictHorizon: 28,
  predictDt: 0.08,
  dockMaxRelSpeed: 30,
};

/**
 * Solar system layout:
 * - 1 central star (Hélios)
 * - 4 planets (Braises, Verdia, Céphée, Brume)
 * - 2 moons (Sélène around Verdia, Galia around Céphée)
 * - 5 stations/beacons (starting orbit, inner solar, lunar, Lagrange L4, outer beacon)
 *
 * All circular rails satisfy omega = sqrt(M_parent / r^3) at gravityG = 1, railSpeedScale = 1.
 */
export const BODY_DEFS: CelestialBodyDef[] = [
  {
    id: 'helios',
    name: 'Hélios',
    kind: 'star',
    parentId: null,
    orbitRadius: 0,
    angularSpeed: 0,
    phaseOffset: 0,
    radius: 105,
    mass: 4_800_000,
    color: 0xffc864,
    accentColor: 0xff9238,
  },
  {
    id: 'braises',
    name: 'Braises',
    kind: 'planet',
    parentId: 'helios',
    orbitRadius: 540,
    angularSpeed: Math.sqrt(4_800_000 / Math.pow(540, 3)),
    phaseOffset: 0.4,
    radius: 26,
    mass: 95_000,
    color: 0xd97d54,
    accentColor: 0xf4a57c,
  },
  {
    id: 'verdia',
    name: 'Verdia',
    kind: 'planet',
    parentId: 'helios',
    orbitRadius: 1050,
    angularSpeed: Math.sqrt(4_800_000 / Math.pow(1050, 3)),
    phaseOffset: 2.1,
    radius: 42,
    mass: 260_000,
    color: 0x4b94c7,
    accentColor: 0x82c4e8,
  },
  {
    id: 'selene',
    name: 'Sélène',
    kind: 'moon',
    parentId: 'verdia',
    orbitRadius: 165,
    angularSpeed: Math.sqrt(260_000 / Math.pow(165, 3)),
    phaseOffset: 0.8,
    radius: 14,
    mass: 18_000,
    color: 0xaab4c0,
    accentColor: 0xd5dde6,
  },
  {
    id: 'cephee',
    name: 'Céphée',
    kind: 'planet',
    parentId: 'helios',
    orbitRadius: 1660,
    angularSpeed: Math.sqrt(4_800_000 / Math.pow(1660, 3)),
    phaseOffset: 4.0,
    radius: 54,
    mass: 490_000,
    color: 0xc29f6d,
    accentColor: 0xe6c795,
  },
  {
    id: 'galia',
    name: 'Galia',
    kind: 'moon',
    parentId: 'cephee',
    orbitRadius: 215,
    angularSpeed: Math.sqrt(490_000 / Math.pow(215, 3)),
    phaseOffset: 2.9,
    radius: 17,
    mass: 26_000,
    color: 0x8bb5ad,
    accentColor: 0xb9dbd4,
  },
  {
    id: 'brume',
    name: 'Brume',
    kind: 'planet',
    parentId: 'helios',
    orbitRadius: 2380,
    angularSpeed: Math.sqrt(4_800_000 / Math.pow(2380, 3)),
    phaseOffset: 5.2,
    radius: 38,
    mass: 220_000,
    color: 0x5c7ca8,
    accentColor: 0x8aaad4,
  },
];

export const STATION_DEFS: StationDef[] = [
  {
    id: 'st-depart',
    name: 'Relais Verdia',
    shortLabel: 'REL-V',
    kind: 'orbit',
    parentId: 'verdia',
    orbitRadius: 105,
    angularSpeed: Math.sqrt(260_000 / Math.pow(105, 3)),
    phaseOffset: 0.0,
    dockRadius: 46,
    color: 0x58d69c,
    isStart: true,
  },
  {
    id: 'st-solaire',
    name: 'Collecteur Hélios',
    shortLabel: 'COL-H',
    kind: 'orbit',
    parentId: 'helios',
    orbitRadius: 340,
    angularSpeed: Math.sqrt(4_800_000 / Math.pow(340, 3)),
    phaseOffset: 1.5,
    dockRadius: 48,
    color: 0xf5b64c,
  },
  {
    id: 'st-lunaire',
    name: 'Avant-poste Sélène',
    shortLabel: 'AVP-S',
    kind: 'orbit',
    parentId: 'selene',
    orbitRadius: 48,
    angularSpeed: Math.sqrt(18_000 / Math.pow(48, 3)),
    phaseOffset: 1.2,
    dockRadius: 40,
    color: 0x7fd4e6,
  },
  {
    id: 'st-lagrange',
    name: 'Balise L4 Céphée',
    shortLabel: 'BL4-C',
    kind: 'lagrange',
    parentId: 'cephee',
    orbitRadius: 1660,
    angularSpeed: Math.sqrt(4_800_000 / Math.pow(1660, 3)),
    phaseOffset: Math.PI / 3,
    dockRadius: 54,
    color: 0xd8a8f0,
  },
  {
    id: 'st-exterieur',
    name: 'Station Brume',
    shortLabel: 'STA-B',
    kind: 'orbit',
    parentId: 'brume',
    orbitRadius: 112,
    angularSpeed: Math.sqrt(220_000 / Math.pow(112, 3)),
    phaseOffset: 3.1,
    dockRadius: 50,
    color: 0x85b0f7,
  },
];

export const BUILTIN_PRESETS: Record<string, SimConfig> = {
  'Équilibré (Défaut)': { ...DEFAULT_CONFIG },
  'Arcade nerveux': {
    ...DEFAULT_CONFIG,
    mainThrust: 210,
    retroRatio: 0.85,
    turnRate: 4.6,
    fuelBurnRate: 10,
    solarRechargeBase: 7.5,
    dockMaxRelSpeed: 55,
  },
  'Orbital exigeant': {
    ...DEFAULT_CONFIG,
    gravityG: 1.25,
    mainThrust: 98,
    retroRatio: 0.45,
    fuelBurnRate: 18,
    solarRechargeBase: 3.2,
    survivalRecharge: 0.35,
    dockMaxRelSpeed: 24,
    predictHorizon: 32,
  },
};

export function sanitizeConfig(raw: Partial<SimConfig>, fallback: SimConfig = DEFAULT_CONFIG): SimConfig {
  const num = (v: unknown, def: number, min: number, max: number): number => {
    if (typeof v !== 'number' || !Number.isFinite(v)) return def;
    return Math.min(max, Math.max(min, v));
  };

  return {
    seed: Math.round(num(raw.seed, fallback.seed, 0, 999_999)),
    gravityG: num(raw.gravityG, fallback.gravityG, 0.2, 3.0),
    railSpeedScale: num(raw.railSpeedScale, fallback.railSpeedScale, 0.1, 3.0),
    mainThrust: num(raw.mainThrust, fallback.mainThrust, 30, 400),
    retroRatio: num(raw.retroRatio, fallback.retroRatio, 0.1, 1.5),
    turnRate: num(raw.turnRate, fallback.turnRate, 1.0, 8.0),
    fuelCapacity: num(raw.fuelCapacity, fallback.fuelCapacity, 20, 400),
    fuelBurnRate: num(raw.fuelBurnRate, fallback.fuelBurnRate, 2, 50),
    solarRechargeBase: num(raw.solarRechargeBase, fallback.solarRechargeBase, 0.5, 25),
    solarRefDistance: num(raw.solarRefDistance, fallback.solarRefDistance, 300, 2400),
    survivalRecharge: num(raw.survivalRecharge, fallback.survivalRecharge, 0, 5),
    predictHorizon: num(raw.predictHorizon, fallback.predictHorizon, 5, 60),
    predictDt: num(raw.predictDt, fallback.predictDt, 0.03, 0.25),
    dockMaxRelSpeed: num(raw.dockMaxRelSpeed, fallback.dockMaxRelSpeed, 10, 100),
  };
}
