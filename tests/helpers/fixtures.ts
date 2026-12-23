import { NOOP_AUDIO, type AudioSink } from '../../src/core/audio';
import { createStationMarket } from '../../src/game/trade';
import { createDefaultShipRunBonuses, type MetaProfile } from '../../src/game/metaProfile';
import type { GameState, PlayerShip, Station } from '../../src/game/types';
import { createTrailBuffer, type CelestialBody } from '../../src/simulation/body';

export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

export function createNoopSound(): AudioSink {
  return NOOP_AUDIO;
}

export function createTestBody(overrides: Partial<CelestialBody> = {}): CelestialBody {
  const pos = overrides.position ? { ...overrides.position } : { x: 0, y: 0 };
  const prevPos = overrides.prevPosition ? { ...overrides.prevPosition } : { ...pos };
  const vel = overrides.velocity ? { ...overrides.velocity } : { x: 0, y: 0 };
  const acc = overrides.acceleration ? { ...overrides.acceleration } : { x: 0, y: 0 };
  return {
    id: overrides.id ?? 'body-1',
    name: overrides.name ?? overrides.id ?? 'Body 1',
    type: overrides.type ?? 'planet',
    mass: overrides.mass ?? 20,
    radius: overrides.radius ?? 6,
    color: overrides.color ?? 0xffffff,
    trail: overrides.trail ?? createTrailBuffer(8),
    mergeCount: overrides.mergeCount ?? 0,
    createdAt: overrides.createdAt ?? 0,
    ...overrides,
    position: pos,
    prevPosition: prevPos,
    velocity: vel,
    acceleration: acc,
  };
}

export function createTestStation(overrides: Partial<Station> = {}): Station {
  const id = overrides.id ?? 'st-1';
  const specialty = overrides.specialty ?? 'tech';
  const pos = overrides.position ? { ...overrides.position } : { x: 0, y: 0 };
  const prevPos = overrides.prevPosition ? { ...overrides.prevPosition } : { ...pos };
  const vel = overrides.velocity ? { ...overrides.velocity } : { x: 0, y: 0 };
  return {
    id,
    name: overrides.name ?? `Station ${id}`,
    hostPlanetId: overrides.hostPlanetId ?? 'p-1',
    systemName: overrides.systemName ?? 'Vega-12',
    specialty,
    discovered: overrides.discovered ?? false,
    market: overrides.market ?? createStationMarket(specialty),
    contracts: overrides.contracts ?? [],
    orbitRadius: overrides.orbitRadius ?? 40,
    orbitAngle: overrides.orbitAngle ?? 0,
    orbitSpin: overrides.orbitSpin ?? 1,
    position: pos,
    prevPosition: prevPos,
    velocity: vel,
    radius: overrides.radius ?? 11,
    rotation: overrides.rotation ?? 0,
  };
}

export type TestStateOverrides = Partial<Omit<GameState, 'player'>> & {
  player?: Partial<PlayerShip>;
};

export function createTestState(overrides: TestStateOverrides = {}): GameState {
  const { player: playerOverrides, ...stateOverrides } = overrides;
  const shipClass = playerOverrides?.shipClass ?? 'vanguard';

  const basePlayer: PlayerShip = {
    position: { x: 0, y: 0 },
    prevPosition: { x: 0, y: 0 },
    velocity: { x: 0, y: 0 },
    angle: 0,
    radius: 5,
    invincible: false,
    usedInvincible: false,
    runEndReason: 'none',
    shipClass,
    shipSkin: 'classic',
    bonuses: createDefaultShipRunBonuses(shipClass),
    gameOver: false,
    survivalTimeSec: 0,
    eliteKills: 0,
    bossKills: 0,
    xp: 0,
    xpToNextLevel: 500,
    level: 1,
    pendingPerkChoices: [],
    pendingPerkDrafts: 0,
    perks: {},
    reactiveEmpCooldown: 0,
    hull: 100,
    maxHull: 100,
    shield: 80,
    maxShield: 80,
    shieldRegenDelayTimer: 0,
    energy: 100,
    maxEnergy: 100,
    damageCooldown: 0,
    warpCooldown: 0,
    warpMaxCooldown: 2.2,
    empCooldown: 0,
    empMaxCooldown: 5.5,
    overdriveTimer: 0,
    wormholeCooldown: 0,
    solarScoopActive: false,
    cargo: { iridium: 0, he3: 0, quantum: 0, relic: 0 },
    drones: [],
    score: 0,
    comboCount: 0,
    comboTimer: 0,
    maxCombo: 0,
    slingshotCount: 0,
    contractsCompleted: 0,
    debris: 100,
    totalDebrisCollected: 0,
    totalKills: 0,
    ownedWeapons: ['pulse_cannon'],
    equippedWeapon: 'pulse_cannon',
    upgrades: {
      thrusters: 0,
      stabilizer: 0,
      overclock: 0,
      caliber: 0,
      magnet: 0,
      shields: 0,
      reactor: 0,
      drones: 0,
      warp_drive: 0,
      emp_nova: 0,
      trajectory_computer: 0,
    },
    fireCooldown: 0,
    shieldFlashTimer: 0,
    thrustDir: { x: 0, y: 0 },
    localThrust: { x: 0, y: 0 },
    isBoosting: false,
    isBraking: false,
    dockedStationId: null,
    trail: createTrailBuffer(8),
  };

  const player: PlayerShip = {
    ...basePlayer,
    ...playerOverrides,
    position: playerOverrides?.position ? { ...playerOverrides.position } : basePlayer.position,
    prevPosition: playerOverrides?.prevPosition
      ? { ...playerOverrides.prevPosition }
      : basePlayer.prevPosition,
    velocity: playerOverrides?.velocity ? { ...playerOverrides.velocity } : basePlayer.velocity,
    cargo: playerOverrides?.cargo ? { ...playerOverrides.cargo } : basePlayer.cargo,
    upgrades: playerOverrides?.upgrades ? { ...playerOverrides.upgrades } : basePlayer.upgrades,
    perks: playerOverrides?.perks ? { ...playerOverrides.perks } : basePlayer.perks,
  };

  return {
    player,
    stations: [],
    enemies: [],
    asteroids: [],
    wormholes: [],
    powerups: [],
    projectiles: [],
    debris: [],
    dockingStatus: null,
    shopOpen: false,
    difficulty: 'standard',
    threatLevel: 1,
    perkModalOpen: false,
    nextEventTimer: 60,
    solarStormTimer: 0,
    activeContract: null,
    discoveredSystems: new Set(),
    populatedGuardianSystems: new Set(),
    totalSystemsCount: 2,
    slingshotCooldownByBody: new Map(),
    floatingTexts: [],
    nextFloatingTextId: 1,
    customWaypoint: null,
    pendingShake: 0,
    orbitalStatusLabel: 'Test',
    orbitalLabelElapsed: 0,
    alerts: [],
    nextWaveTimer: 60,
    waveCount: 1,
    nextAlertId: 1,
    nextEntityId: 1,
    ...stateOverrides,
  };
}

export function createTestProfile(overrides: Partial<MetaProfile> = {}): MetaProfile {
  return {
    quantumShards: 0,
    totalShardsEarned: 0,
    unlockedShips: ['vanguard'],
    selectedShip: 'vanguard',
    unlockedSkins: ['classic'],
    selectedSkin: 'classic',
    selectedDifficulty: 'standard',
    metaUpgrades: {
      meta_hull: 0,
      meta_energy: 0,
      meta_thrust: 0,
      meta_weapon: 0,
      meta_starting_debris: 0,
      meta_loot: 0,
      meta_cooldowns: 0,
      meta_shards: 0,
    },
    runsPlayed: 0,
    extractionsCount: 0,
    bestScore: 0,
    bestKills: 0,
    bestSurvivalSec: 0,
    bestSystems: 0,
    totalLifetimeKills: 0,
    totalBossKills: 0,
    muted: false,
    musicMode: 'ambient',
    ...overrides,
  };
}
