import type { TrailBuffer, Vec2 } from '../simulation/body';

export type WeaponId =
  | 'pulse_cannon'
  | 'scatter_flak'
  | 'grav_mortar'
  | 'rail_lance'
  | 'seeker_swarm'
  | 'singularity_cannon';

export type UpgradeId =
  | 'thrusters'
  | 'stabilizer'
  | 'overclock'
  | 'caliber'
  | 'magnet'
  | 'shields'
  | 'reactor'
  | 'drones'
  | 'warp_drive'
  | 'emp_nova'
  | 'trajectory_computer';

export type EnemyType =
  | 'swarmer'
  | 'interceptor'
  | 'gunship'
  | 'dreadnought'
  | 'sniper'
  | 'boss';

export type EnemyRole = 'pursuer' | 'guardian';

export type CommodityId = 'iridium' | 'he3' | 'quantum' | 'relic';

export type StationSpecialty =
  | 'mining'
  | 'refinery'
  | 'tech'
  | 'military'
  | 'observatory';

export type ContractType = 'bounty' | 'delivery' | 'stellar_scan';

export type ContractDistanceTier = 'near' | 'relay' | 'deep';

export type PowerUpKind = 'repair' | 'overdrive' | 'shield_boost' | 'relic';

export type ShipClassId = 'vanguard' | 'phantom' | 'bastion' | 'archon';

export type ShipSkinId = 'classic' | 'aero' | 'neon' | 'scifi' | 'relic';

export type DifficultyId = 'standard' | 'unstable' | 'singularity';

export type MetaUpgradeId =
  | 'meta_hull'
  | 'meta_energy'
  | 'meta_thrust'
  | 'meta_weapon'
  | 'meta_starting_debris'
  | 'meta_loot'
  | 'meta_cooldowns'
  | 'meta_shards';

export type PerkId =
  | 'ricochet'
  | 'targeted_ricochet'
  | 'crit_lens'
  | 'shield_leech'
  | 'hull_scavenger'
  | 'slingshot_drive'
  | 'multishot'
  | 'cryo_rounds'
  | 'reactive_emp'
  | 'warp_shock'
  | 'free_drone'
  | 'hyper_magnet'
  | 'solar_mastery'
  | 'chain_blast'
  | 'armor_plating'
  | 'orbital_computer';

export type EliteAffix = 'berserk' | 'shielded' | 'splitter';

export type RunEndReason = 'none' | 'destroyed' | 'extracted';

export interface ShipRunBonuses {
  hullMul: number;
  shieldMul: number;
  energyMul: number;
  thrustMul: number;
  fireRateMul: number;
  damageMul: number;
  lootMul: number;
  magnetMul: number;
  warpCdMul: number;
  empCdMul: number;
  slingshotMul: number;
  startingDebris: number;
  startingDrones: number;
  startingWarpLevel: number;
  startingEmpLevel: number;
  startingWeapon: WeaponId;
  hullColor: number;
  accentColor: number;
}

export interface WeaponSpec {
  id: WeaponId;
  name: string;
  shortName: string;
  description: string;
  /** Coût d'achat en station (débris ◆ ; 0 = gratuit). */
  price: number;
  /** Dégâts de base par impact (PV). */
  damage: number;
  /** Cadence de tir (tirs / s). */
  fireRate: number;
  /** Vitesse initiale du projectile relative au vaisseau (u / s). */
  muzzleSpeed: number;
  /** Multiplicateur de gravité locale (sans unité ; 1.0 = gravité nominale). */
  gravityScale: number;
  /** Nombre de projectiles tirés par salve (entier). */
  count: number;
  /** Dispersion angulaire de la salve ou du tir (rad). */
  spread: number;
  /** Rayon de collision du projectile (u). */
  radius: number;
  /** Durée de vie maximale avant disparition ou implosion (s). */
  maxAge: number;
  /** Nombre de cibles traversables avant destruction (entier). */
  pierce: number;
  /** Rayon d'explosion de zone (u ; 0 = pas de dégâts de zone). */
  splashRadius: number;
  /** Couleur du projectile (hex RGB 0xRRGGBB). */
  color: number;
  /** Taux de guidage des missiles (rad / s ; utilisé pour l'accélération latérale en u / s²). */
  homingTurnRate?: number;
  /** Rayon d'attraction du vortex gravitationnel (u). */
  vortexPullRadius?: number;
}

export interface UpgradeSpec {
  id: UpgradeId;
  name: string;
  description: string;
  baseCost: number;
  maxLevel: number;
  bonusLabel: string;
}

export interface OrbitalDrone {
  angle: number;
  fireCooldown: number;
  lastShotTarget: Vec2 | null;
  beamTimer: number;
}

export interface StationMarketEntry {
  buyPrice: number;
  sellPrice: number;
  stock: number;
  maxStock: number;
  priceRatio: number;
}

export interface Contract {
  id: string;
  type: ContractType;
  title: string;
  description: string;
  reward: number;
  originStationId: string;
  targetStationId?: string;
  targetStationName?: string;
  targetBodyId?: string;
  targetBodyName?: string;
  targetSystemName?: string;
  distanceTier?: ContractDistanceTier;
  effectiveTravelDist?: number;
  recommendedRelayStationId?: string;
  targetEnemyId?: string;
  targetDefeated?: boolean;
  bossName?: string;
  scanProgress: number;
  scanRequired: number;
  completed: boolean;
}

export interface Asteroid {
  id: string;
  position: Vec2;
  prevPosition: Vec2;
  velocity: Vec2;
  radius: number;
  hp: number;
  maxHp: number;
  rotation: number;
  rotSpeed: number;
  vertices: number[];
  rich: boolean;
  debrisValue: number;
  color: number;
}

export interface Wormhole {
  id: string;
  pairId: string;
  label: string;
  position: Vec2;
  prevPosition: Vec2;
  velocity: Vec2;
  radius: number;
  color: number;
  phase: number;
}

export interface PowerUpPickup {
  id: string;
  kind: PowerUpKind;
  position: Vec2;
  prevPosition: Vec2;
  velocity: Vec2;
  radius: number;
  age: number;
  maxAge: number;
  phase: number;
}

export interface FloatingText {
  id: number;
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  age: number;
  duration: number;
}

export interface CustomWaypoint {
  x: number;
  y: number;
  label: string;
}

export interface PlayerShip {
  position: Vec2;
  prevPosition: Vec2;
  velocity: Vec2;
  angle: number;
  radius: number;
  invincible: boolean;
  usedInvincible: boolean;
  runEndReason: RunEndReason;
  shipClass: ShipClassId;
  shipSkin: ShipSkinId;
  bonuses: ShipRunBonuses;
  gameOver: boolean;
  survivalTimeSec: number;
  eliteKills: number;
  bossKills: number;
  xp: number;
  xpToNextLevel: number;
  level: number;
  pendingPerkChoices: PerkId[];
  pendingPerkDrafts: number;
  perks: Partial<Record<PerkId, number>>;
  reactiveEmpCooldown: number;
  hull: number;
  maxHull: number;
  shield: number;
  maxShield: number;
  shieldRegenDelayTimer: number;
  energy: number;
  maxEnergy: number;
  damageCooldown: number;
  warpCooldown: number;
  warpMaxCooldown: number;
  empCooldown: number;
  empMaxCooldown: number;
  overdriveTimer: number;
  wormholeCooldown: number;
  solarScoopActive: boolean;
  cargo: Record<CommodityId, number>;
  drones: OrbitalDrone[];
  score: number;
  comboCount: number;
  comboTimer: number;
  maxCombo: number;
  slingshotCount: number;
  contractsCompleted: number;
  debris: number;
  totalDebrisCollected: number;
  totalKills: number;
  ownedWeapons: WeaponId[];
  equippedWeapon: WeaponId;
  upgrades: Record<UpgradeId, number>;
  fireCooldown: number;
  shieldFlashTimer: number;
  thrustDir: Vec2;
  localThrust: Vec2;
  isBoosting: boolean;
  isBraking: boolean;
  dockedStationId: string | null;
  dockedState?: DockedShipState | null;
  trail: TrailBuffer;
}

export interface DockedShipState {
  stationX: number;
  stationY: number;
  stationVx: number;
  stationVy: number;
  position: Vec2;
  prevPosition: Vec2;
  velocity: Vec2;
  angle: number;
}

export interface PlayerControlsState {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  boost: boolean;
  brake: boolean;
  firing: boolean;
  aimWorldX: number;
  aimWorldY: number;
  /** Optional analog world/screen X thrust (-1..1). */
  moveWorldX?: number;
  /** Optional analog world/screen Y thrust (-1..1). */
  moveWorldY?: number;
  /** Optional direct aim angle in radians. */
  aimAngle?: number | null;
}

export interface Projectile {
  id: string;
  owner: 'player' | 'enemy';
  weaponId?: WeaponId;
  position: Vec2;
  prevPosition: Vec2;
  velocity: Vec2;
  radius: number;
  damage: number;
  gravityScale: number;
  age: number;
  maxAge: number;
  color: number;
  pierceLeft: number;
  splashRadius: number;
  homingTurnRate: number;
  homingSpeed?: number;
  homingTargetId?: string | null;
  vortexPullRadius: number;
  bouncesLeft: number;
  isCrit?: boolean;
  hitEnemyIds: Set<string>;
  trail: TrailBuffer;
}

export interface Enemy {
  id: string;
  type: EnemyType;
  role: EnemyRole;
  name?: string;
  anchorBodyId: string | null;
  orbitRadius: number;
  orbitAngle: number;
  orbitSpin: number;
  position: Vec2;
  prevPosition: Vec2;
  velocity: Vec2;
  angle: number;
  radius: number;
  hp: number;
  maxHp: number;
  thrust: number;
  maxRelSpeed: number;
  debrisValue: number;
  debrisCount: number;
  color: number;
  fireCooldown: number;
  hitFlashTimer: number;
  stunTimer: number;
  sniperChargeTimer: number;
  sniperAimAngle: number;
  minionSpawnCooldown: number;
  isContractTarget?: boolean;
  eliteAffix?: EliteAffix;
  slowTimer: number;
  /** Progression de résolution capteur [0..1] (0 = tache radar floue neutre, 1 = vaisseau net). */
  sensorClarity: number;
  alerted: boolean;
  alertRadius: number;
  evadeBodyId: string | null;
  evadeSide: number;
  aiSteerX?: number;
  aiSteerY?: number;
  aiTick?: number;
  isEvading: boolean;
  dodgeCooldown?: number;
  dodgeTimer?: number;
  dodgeDirX?: number;
  dodgeDirY?: number;
  fleeTimer?: number;
  strafePhase?: number;
}

export interface DebrisPiece {
  id: string;
  position: Vec2;
  prevPosition: Vec2;
  velocity: Vec2;
  value: number;
  radius: number;
  age: number;
  maxAge: number;
  rotation: number;
  rotSpeed: number;
  magnetized: boolean;
  color: number;
}

export interface Station {
  id: string;
  name: string;
  hostPlanetId: string;
  systemName: string;
  specialty: StationSpecialty;
  discovered: boolean;
  market: Record<CommodityId, StationMarketEntry>;
  contracts: Contract[];
  orbitRadius: number;
  orbitAngle: number;
  orbitSpin: number;
  position: Vec2;
  prevPosition: Vec2;
  velocity: Vec2;
  radius: number;
  rotation: number;
}

export interface HyperdriveTarget {
  station: Station;
  distance: number;
  kind: 'discovered' | 'relay' | 'mission_relay';
  blockedReason: string | null;
  relayForSystem?: string;
}

export interface DockingStatus {
  station: Station;
  distance: number;
  relSpeed: number;
  maxDistance: number;
  maxRelSpeed: number;
  distanceOk: boolean;
  speedOk: boolean;
  canDock: boolean;
}

export interface GameAlert {
  id: number;
  message: string;
  tone: 'info' | 'warning' | 'danger' | 'success';
  age: number;
  duration: number;
}

export interface GameState {
  player: PlayerShip;
  stations: Station[];
  enemies: Enemy[];
  asteroids: Asteroid[];
  wormholes: Wormhole[];
  powerups: PowerUpPickup[];
  projectiles: Projectile[];
  debris: DebrisPiece[];
  dockingStatus: DockingStatus | null;
  shopOpen: boolean;
  difficulty: DifficultyId;
  threatLevel: number;
  perkModalOpen: boolean;
  nextEventTimer: number;
  solarStormTimer: number;
  activeContract: Contract | null;
  discoveredSystems: Set<string>;
  populatedGuardianSystems: Set<string>;
  totalSystemsCount: number;
  slingshotCooldownByBody: Map<string, number>;
  floatingTexts: FloatingText[];
  nextFloatingTextId: number;
  customWaypoint: CustomWaypoint | null;
  pendingShake: number;
  orbitalStatusLabel: string;
  orbitalLabelElapsed: number;
  alerts: GameAlert[];
  nextWaveTimer: number;
  waveCount: number;
  nextAlertId: number;
  nextEntityId: number;
}
