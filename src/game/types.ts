import type { TrailBuffer, Vec2 } from '../simulation/body';

export type WeaponId =
  | 'pulse_cannon'
  | 'twin_autocannon'
  | 'scatter_flak'
  | 'grav_mortar'
  | 'rail_lance';

export type UpgradeId =
  | 'thrusters'
  | 'stabilizer'
  | 'overclock'
  | 'caliber'
  | 'magnet';

export type EnemyType = 'swarmer' | 'interceptor' | 'gunship' | 'dreadnought';
export type EnemyRole = 'pursuer' | 'guardian';

export interface WeaponSpec {
  id: WeaponId;
  name: string;
  description: string;
  price: number;
  damage: number;
  fireRate: number; // shots per second
  muzzleSpeed: number;
  gravityScale: number;
  count: number;
  spread: number; // radians
  lateralOffset: number; // parallel muzzle spacing for multi-barrel weapons
  radius: number;
  maxAge: number;
  pierce: number;
  splashRadius: number;
  color: number;
}

export interface UpgradeSpec {
  id: UpgradeId;
  name: string;
  description: string;
  baseCost: number;
  maxLevel: number;
  bonusLabel: string;
}

export interface PlayerShip {
  position: Vec2;
  prevPosition: Vec2;
  velocity: Vec2;
  angle: number;
  radius: number;
  invincible: boolean;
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
  trail: TrailBuffer;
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
  hitEnemyIds: Set<string>;
  trail: TrailBuffer;
}

export interface Enemy {
  id: string;
  type: EnemyType;
  role: EnemyRole;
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
  alerted: boolean;
  alertRadius: number;
  evadeBodyId: string | null;
  evadeSide: number;
  isEvading: boolean;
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
  orbitRadius: number;
  orbitAngle: number;
  orbitSpin: number;
  position: Vec2;
  prevPosition: Vec2;
  velocity: Vec2;
  radius: number;
  rotation: number;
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
  projectiles: Projectile[];
  debris: DebrisPiece[];
  dockingStatus: DockingStatus | null;
  shopOpen: boolean;
  alerts: GameAlert[];
  nextWaveTimer: number;
  waveCount: number;
  nextAlertId: number;
  nextEntityId: number;
}
