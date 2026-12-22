import type { SoundEngine } from '../audio/soundEngine';
import type { CelestialBody } from '../simulation/body';
import type { VisualEffectEvent } from '../simulation/collisions';
import type { PhysicsConfig } from '../simulation/physics';
import { getMaxEnergy } from './catalog';
import { getPerkStacks, grantPlayerXp } from './roguelite';
import type { GameState } from './types';

export interface PersistentRecords {
  bestScore: number;
  bestKills: number;
  bestSystems: number;
  muted: boolean;
  preferInvincible: boolean;
}

const RECORDS_STORAGE_KEY = 'vibeorbital_records_v1';
const MAX_FLOATING_TEXTS = 24;

let orbitalLabelElapsed = 0;

export function loadRecords(): PersistentRecords {
  const defaults: PersistentRecords = {
    bestScore: 0,
    bestKills: 0,
    bestSystems: 0,
    muted: false,
    preferInvincible: false,
  };
  try {
    const raw = localStorage.getItem(RECORDS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<PersistentRecords>;
    return {
      bestScore: typeof parsed.bestScore === 'number' && Number.isFinite(parsed.bestScore) ? parsed.bestScore : 0,
      bestKills: typeof parsed.bestKills === 'number' && Number.isFinite(parsed.bestKills) ? parsed.bestKills : 0,
      bestSystems:
        typeof parsed.bestSystems === 'number' && Number.isFinite(parsed.bestSystems) ? parsed.bestSystems : 0,
      muted: typeof parsed.muted === 'boolean' ? parsed.muted : false,
      preferInvincible: typeof parsed.preferInvincible === 'boolean' ? parsed.preferInvincible : false,
    };
  } catch {
    return defaults;
  }
}

export function saveRecords(records: PersistentRecords): void {
  try {
    localStorage.setItem(RECORDS_STORAGE_KEY, JSON.stringify(records));
  } catch {
    // Ignore storage quota or security errors.
  }
}

export function pushAlert(
  state: GameState,
  message: string,
  tone: 'info' | 'warning' | 'danger' | 'success',
  duration = 4.2,
): void {
  state.alerts.push({
    id: state.nextAlertId++,
    message,
    tone,
    age: 0,
    duration,
  });
  if (state.alerts.length > 5) {
    state.alerts.shift();
  }
}

export function pushFloatingText(
  state: GameState,
  x: number,
  y: number,
  text: string,
  color: string,
  duration = 1.25,
): void {
  state.floatingTexts.push({
    id: state.nextFloatingTextId++,
    x,
    y,
    vy: -28,
    text,
    color,
    age: 0,
    duration,
  });
  if (state.floatingTexts.length > MAX_FLOATING_TEXTS) {
    state.floatingTexts.splice(0, state.floatingTexts.length - MAX_FLOATING_TEXTS);
  }
}

export function registerEnemyKillScore(
  state: GameState,
  basePoints: number,
  x: number,
  y: number,
): number {
  const player = state.player;
  player.comboCount++;
  player.comboTimer = 5.5;
  if (player.comboCount > player.maxCombo) {
    player.maxCombo = player.comboCount;
  }
  const comboMul = 1 + Math.min(2.0, Math.floor((player.comboCount - 1) / 2) * 0.25);
  const gained = Math.round(basePoints * comboMul);
  player.score += gained;

  const label =
    comboMul > 1.0 ? `+${gained} (×${comboMul.toFixed(2).replace(/\.?0+$/, '')})` : `+${gained}`;
  pushFloatingText(state, x, y - 10, label, comboMul >= 1.5 ? '#ffe66d' : '#a8e6ff', 1.1);
  return gained;
}

export function updateOrbitalStatusLabel(
  state: GameState,
  bodies: CelestialBody[],
  physics: PhysicsConfig,
): void {
  const player = state.player;
  if (player.dockedStationId) {
    const st = state.stations.find((s) => s.id === player.dockedStationId);
    state.orbitalStatusLabel = st ? `Arrimé : ${st.name}` : 'Arrimé';
    return;
  }

  const softSq = physics.softening * physics.softening;
  let bestPlanet: CelestialBody | null = null;
  let bestPlanetDist = 360;
  let bestSun: CelestialBody | null = null;
  let bestSunDist = 1_350;
  let bh: CelestialBody | null = null;

  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    if (b.type === 'black_hole') {
      bh = b;
      continue;
    }
    const d = Math.hypot(player.position.x - b.position.x, player.position.y - b.position.y);
    if (b.type === 'planet' && d < bestPlanetDist) {
      bestPlanetDist = d;
      bestPlanet = b;
    } else if (b.type === 'sun' && d < bestSunDist) {
      bestSunDist = d;
      bestSun = b;
    }
  }

  if (bestPlanet) {
    const dvx = player.velocity.x - bestPlanet.velocity.x;
    const dvy = player.velocity.y - bestPlanet.velocity.y;
    const softDist = Math.sqrt(bestPlanetDist * bestPlanetDist + softSq);
    const eSpec = 0.5 * (dvx * dvx + dvy * dvy) - (physics.G * bestPlanet.mass) / softDist;
    state.orbitalStatusLabel =
      eSpec < 0 ? `Orbite : ${bestPlanet.name}` : `Survol : ${bestPlanet.name}`;
    return;
  }

  if (bestSun) {
    state.orbitalStatusLabel = `Puits solaire : ${bestSun.name}`;
    return;
  }

  if (bh) {
    const dBh = Math.hypot(player.position.x - bh.position.x, player.position.y - bh.position.y);
    if (dBh < 2_200) {
      state.orbitalStatusLabel = `Approche ${bh.name}`;
      return;
    }
  }

  state.orbitalStatusLabel = 'Transit galactique';
}

export function stepProgression(
  state: GameState,
  bodies: CelestialBody[],
  dt: number,
  physics: PhysicsConfig,
  effects: VisualEffectEvent[],
  sound: SoundEngine,
): void {
  const player = state.player;

  // Combo decay
  if (player.comboTimer > 0) {
    player.comboTimer = Math.max(0, player.comboTimer - dt);
    if (player.comboTimer <= 0) {
      player.comboCount = 0;
    }
  }

  // Tick floating texts
  let ftWrite = 0;
  for (let i = 0; i < state.floatingTexts.length; i++) {
    const ft = state.floatingTexts[i];
    ft.age += dt;
    ft.y += ft.vy * dt;
    if (ft.age < ft.duration) {
      state.floatingTexts[ftWrite++] = ft;
    }
  }
  state.floatingTexts.length = ftWrite;

  // Tick slingshot cooldowns per body
  for (const [bodyId, cd] of state.slingshotCooldownByBody.entries()) {
    const next = cd - dt;
    if (next <= 0) {
      state.slingshotCooldownByBody.delete(bodyId);
    } else {
      state.slingshotCooldownByBody.set(bodyId, next);
    }
  }

  // Count distinct star systems & check discovery / slingshots
  const systemSet = new Set<string>();
  const px = player.position.x;
  const py = player.position.y;
  const maxEnergy = getMaxEnergy(player);

  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    if (b.type === 'sun' && b.systemName) {
      systemSet.add(b.systemName);
    }

    if (player.gameOver || player.dockedStationId) continue;

    if (b.type === 'sun' && b.systemName && !state.discoveredSystems.has(b.systemName)) {
      const dist = Math.hypot(px - b.position.x, py - b.position.y);
      if (dist < 560) {
        state.discoveredSystems.add(b.systemName);
        for (let s = 0; s < state.stations.length; s++) {
          if (state.stations[s].systemName === b.systemName) {
            state.stations[s].discovered = true;
          }
        }
        player.debris += 20;
        player.totalDebrisCollected += 20;
        player.score += 200;
        grantPlayerXp(state, 45, sound);
        pushAlert(state, `Système découvert : ${b.systemName} (+20 ◆)`, 'success', 4.5);
        pushFloatingText(state, px, py - 22, `★ ${b.systemName} +20 ◆`, '#80ed99', 1.8);
        sound.playDiscovery();
      }
    }

    // Gravitational slingshot bonus around suns and the black hole
    if ((b.type === 'sun' || b.type === 'black_hole') && !state.slingshotCooldownByBody.has(b.id)) {
      const dx = px - b.position.x;
      const dy = py - b.position.y;
      const dist = Math.hypot(dx, dy);
      const triggerR = b.type === 'sun' ? b.radius * 3.9 : b.radius * 3.6;
      const minClearR = b.radius + player.radius + 4;
      if (dist < triggerR && dist > minClearR) {
        const relSpeed = Math.hypot(player.velocity.x - b.velocity.x, player.velocity.y - b.velocity.y);
        const speedThreshold = b.type === 'sun' ? 310 : 500;
        if (relSpeed > speedThreshold) {
          state.slingshotCooldownByBody.set(b.id, 12.0);
          const slStacks = getPerkStacks(player, 'slingshot_drive');
          const slMul = player.bonuses.slingshotMul * (1 + slStacks * 0.5);
          const debrisGain = Math.round(15 * slMul);
          const scoreGain = Math.round(250 * slMul);
          player.energy = Math.min(maxEnergy, player.energy + 45);
          player.debris += debrisGain;
          player.totalDebrisCollected += debrisGain;
          player.score += scoreGain;
          player.slingshotCount++;
          if (slStacks > 0) {
            player.overdriveTimer = Math.max(player.overdriveTimer, 6.0 * slStacks);
          }
          grantPlayerXp(state, 35, sound);
          effects.push({
            kind: 'slingshot',
            x: px,
            y: py,
            radius: player.radius * 2,
            maxRadius: 95,
            color: 0xffd166,
            secondaryColor: 0x56cfe1,
            duration: 0.65,
          });
          pushFloatingText(state, px, py - 18, `⚡ FRONDE +45 ÉN · +${debrisGain} ◆`, '#ffd166', 1.6);
          pushAlert(state, `Fronde gravitationnelle sur ${b.name} ! (+45 Én, +${debrisGain} ◆)`, 'info', 3.4);
          sound.playSlingshot();
        }
      }
    }
  }

  state.totalSystemsCount = Math.max(state.discoveredSystems.size, systemSet.size);

  orbitalLabelElapsed += dt;
  if (orbitalLabelElapsed >= 0.25) {
    orbitalLabelElapsed = 0;
    updateOrbitalStatusLabel(state, bodies, physics);
  }
}
