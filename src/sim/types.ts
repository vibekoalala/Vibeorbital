export interface Vec2 {
  x: number;
  y: number;
}

export type BodyKind = 'star' | 'planet' | 'moon';

export interface CelestialBodyDef {
  id: string;
  name: string;
  kind: BodyKind;
  parentId: string | null;
  orbitRadius: number;
  /** Base angular speed in rad/s before time-scale multiplier */
  angularSpeed: number;
  /** Deterministic phase offset in radians (added to seeded phase) */
  phaseOffset: number;
  /** Collision radius (kept compact relative to gravity well for low orbits) */
  radius: number;
  /** Effective mass in arbitrary simulation units (multiplied by G) */
  mass: number;
  /** Primary display color (hex number) */
  color: number;
  /** Subtle secondary rim / accent color */
  accentColor: number;
}

export type StationRailKind = 'orbit' | 'lagrange';

export interface StationDef {
  id: string;
  name: string;
  shortLabel: string;
  kind: StationRailKind;
  parentId: string;
  orbitRadius: number;
  /** Used for orbit stations */
  angularSpeed: number;
  /** Phase offset relative to parent (for lagrange: L4 = +pi/3, L5 = -pi/3) */
  phaseOffset: number;
  /** Radius of the docking zone */
  dockRadius: number;
  color: number;
  isStart?: boolean;
}

export interface BodyState {
  def: CelestialBodyDef;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
}

export interface StationState {
  def: StationDef;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
}

export type BrakeMode = 'rear-axis' | 'retrograde-assist';
export type AssistOrientation = 'none' | 'prograde' | 'retrograde' | 'target';

export interface SimConfig {
  seed: number;
  /** Global gravitational constant multiplier */
  gravityG: number;
  /** Global multiplier on rail angular speeds */
  railSpeedScale: number;
  /** Main forward thrust acceleration (units/s^2) */
  mainThrust: number;
  /** Ratio of reverse thrust compared to main thrust */
  retroRatio: number;
  /** Ship turn rate (rad/s) */
  turnRate: number;
  /** Maximum propellant reserve */
  fuelCapacity: number;
  /** Propellant consumption rate per second at full main thrust */
  fuelBurnRate: number;
  /** Baseline solar recharge at reference distance */
  solarRechargeBase: number;
  /** Reference distance where solar recharge equals solarRechargeBase */
  solarRefDistance: number;
  /** Minimum survival recharge guaranteed even in shadow or far away */
  survivalRecharge: number;
  /** Horizon of trajectory prediction in seconds */
  predictHorizon: number;
  /** Time step for prediction integration in seconds */
  predictDt: number;
  /** Maximum relative speed to validate docking */
  dockMaxRelSpeed: number;
}

export type ShipStatus = 'flying' | 'docked' | 'crashed';

export interface ShipState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  fuel: number;
  thrusting: number; // -1..1 (negative = braking)
  brakingModeUsed: BrakeMode;
  status: ShipStatus;
  dockedStationId: string | null;
  crashedBodyId: string | null;
}

export interface ControlInput {
  thrustForward: boolean;
  brake: boolean;
  turnLeft: boolean;
  turnRight: boolean;
  brakeMode: BrakeMode;
  assistOrientation: AssistOrientation;
}

export interface SolarSample {
  /** Total recharge rate currently applied (units/s) */
  rate: number;
  /** True if occluded by at least one planet or moon */
  inShadow: boolean;
  /** Normalized intensity relative to base solar recharge (0..~4) */
  intensity: number;
}

export interface TelemetryState {
  deltaVSpent: number;
  transferTime: number;
  currentG: number;
  peakG: number;
  speed: number;
  relSpeedToTarget: number | null;
  distToTarget: number | null;
  solar: SolarSample;
  dockCount: number;
  lastDockMessage: string | null;
}

export interface PredictionResult {
  points: Vec2[];
  hitBodyId: string | null;
  hitTime: number | null;
  /** Closest approach to selected target station along the predicted curve */
  closestApproach: {
    time: number;
    distance: number;
    shipX: number;
    shipY: number;
    targetX: number;
    targetY: number;
    relSpeed: number;
  } | null;
}

export interface WorldState {
  simTime: number;
  config: SimConfig;
  bodyDefs: CelestialBodyDef[];
  stationDefs: StationDef[];
  bodyPhases: Record<string, number>;
  stationPhases: Record<string, number>;
  bodies: BodyState[];
  stations: StationState[];
  ship: ShipState;
  selectedTargetId: string | null;
  telemetry: TelemetryState;
  prediction: PredictionResult;
  trail: Vec2[];
}
