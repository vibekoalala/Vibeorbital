import { PHYSICS_TIME_SCALE } from '../simulation/constants';
import {
  getDamageMultiplier,
  getFireRateMultiplier,
  getMuzzleSpeedMultiplier,
} from './catalog';
import { ENEMY_BALANCE, ENEMY_ORDER, ENEMY_SPECS } from './enemyConfig';
import { DIFFICULTIES, SHIP_CLASSES } from './rogueliteConfig';
import type {
  DifficultyId,
  EnemyRole,
  EnemyType,
  ShipClassId,
  UpgradeId,
  WeaponId,
} from './types';
import { WEAPON_BALANCE, WEAPON_ORDER, WEAPONS } from './weaponConfig';
import { computeSingularityVortexDps } from './weapons';

export type SingularityTtkMode = 'direct' | 'vortex_mid' | 'vortex_center';

export interface BalanceScenario {
  shipClass: ShipClassId;
  caliberLevel: number;
  overclockLevel: number;
  metaWeaponLevel: number;
  multishotStacks: number;
  critLensStacks: number;
  ricochetBounces: number;
  overdrive: boolean;
  solarMasteryStacks: number;
  difficulty: DifficultyId;
  enemyRole: EnemyRole;
  threatLevel: number;
  elite: boolean;
  shieldedAffix: boolean;
  singularityMode: SingularityTtkMode;
  physicsTimeScale: number;
}

export const DEFAULT_BALANCE_SCENARIO: BalanceScenario = {
  shipClass: 'vanguard',
  caliberLevel: 0,
  overclockLevel: 0,
  metaWeaponLevel: 0,
  multishotStacks: 0,
  critLensStacks: 0,
  ricochetBounces: 0,
  overdrive: false,
  solarMasteryStacks: 0,
  difficulty: 'standard',
  enemyRole: 'pursuer',
  threatLevel: 1.0,
  elite: false,
  shieldedAffix: false,
  singularityMode: 'vortex_mid',
  physicsTimeScale: PHYSICS_TIME_SCALE,
};

export interface SingularityMetrics {
  /** Durée de vie réelle d'un orbe (s réelles). */
  realLifetimeSec: number;
  /** Nombre moyen d'orbes simultanés à cadence max. */
  avgConcurrentOrbs: number;
  /** DPS continu en bordure externe (PV/s réels, 1 orbe). */
  vortexEdgeDps: number;
  /** DPS continu à mi-rayon (PV/s réels, 1 orbe). */
  vortexMidDps: number;
  /** DPS continu au cœur (PV/s réels, 1 orbe). */
  vortexCenterDps: number;
  /** Dégâts d'implosion au cœur (PV, 1 orbe). */
  implosionCenterDamage: number;
  /** Dégâts totaux infligés par 1 orbe à mi-rayon sur toute sa vie (impact + vortex + implosion). */
  totalDmgPerOrbMid: number;
  /** Dégâts totaux infligés par 1 orbe au cœur sur toute sa vie (impact + vortex + implosion). */
  totalDmgPerOrbCenter: number;
  /** DPS soutenu monocible au cœur avec chevauchement continu des orbes (PV/s réels). */
  sustainedCenterDps: number;
}

export interface WeaponBalanceRow {
  id: WeaponId;
  name: string;
  shortName: string;
  price: number;
  color: string;
  muzzleSpeed: number;
  gravityScale: number;
  pierce: number;
  splashRadius: number;
  vortexPullRadius: number;
  homingTurnRate: number;
  shotCount: number;
  fireRate: number;
  shotIntervalSec: number;
  /** Dégâts moyens d'un projectile (avec espérance critique). */
  projectileDamage: number;
  /** Dégâts d'un projectile sans coup critique. */
  projectileDamageNoCrit: number;
  /** Dégâts totaux d'une salve si tous les projectiles touchent. */
  burstDamage: number;
  /** Dégâts totaux d'une salve sans coup critique. */
  burstDamageNoCrit: number;
  /** DPS d'impact direct monocible (PV/s). */
  directDps: number;
  /** DPS max théorique multi-cibles en perforation (null si pierce <= 1 ou vortex). */
  pierceMaxDps: number | null;
  /** Dégâts en bordure de zone splash (0 si pas de splash non-vortex). */
  splashEdgeDamage: number;
  /** Détails continus/implosion pour l'Orbe de Singularité. */
  singularity: SingularityMetrics | null;
  /** Efficacité DPS direct pour 100 ◆ investis (null si gratuit). */
  dpsPer100Debris: number | null;
}

export interface EnemyBalanceRow {
  type: EnemyType;
  label: string;
  color: string;
  baseHp: number;
  effectiveHp: number;
  isElite: boolean;
  hpRegenPerSec: number;
  radius: number;
  maxRelSpeed: number;
  standOffDistance: number;
  ramDamage: number;
  boltDamage: number;
  burstCount: number;
  fireCooldown: number;
  fireRange: number;
  /** DPS offensif ennemi théorique à portée (PV/s). */
  enemyDps: number;
  debrisValue: number;
  xpValue: number;
  scoreValue: number;
}

export interface MatchupCell {
  weaponId: WeaponId;
  enemyType: EnemyType;
  /** Nombre de salves/orbes tirés jusqu'à la destruction (Infinity si impossible). */
  shotsToKill: number;
  /** Temps réel jusqu'à destruction depuis le 1er tir à t=0 (s ; Infinity si impossible). */
  ttkSec: number;
  /** Vitesse de destruction effective en PV/s (effectiveHp / ttkSec ; Infinity si OS instantané). */
  killSpeedHpPerSec: number;
  /** Vrai si la 1re salve détruit immédiatement la cible (t = 0). */
  isOneShot: boolean;
  /** Vrai si la régénération empêche de tuer la cible. */
  impossible: boolean;
  /** Dégâts effectifs dépassant les PV sur le coup fatal (0 si impossible). */
  overkill: number;
  /** Précision sur le mode utilisé pour le calcul. */
  note: string;
}

export interface BalanceReport {
  scenario: BalanceScenario;
  damageMul: number;
  fireRateMul: number;
  muzzleSpeedMul: number;
  critChance: number;
  weapons: WeaponBalanceRow[];
  enemies: EnemyBalanceRow[];
  matrix: Record<WeaponId, Record<EnemyType, MatchupCell>>;
  maxDirectDps: number;
}

function toCssHex(color: number): string {
  return `#${color.toString(16).padStart(6, '0')}`;
}

export function isBalanceHash(hash: string): boolean {
  const normalized = hash.trim().toLowerCase();
  return normalized === '#balance' || normalized === '#equilibrage' || normalized === '#/balance';
}

function buildScenarioBonuses(scenario: BalanceScenario) {
  const ship = SHIP_CLASSES[scenario.shipClass];
  const metaMul = 1 + scenario.metaWeaponLevel * 0.1;
  return {
    hullMul: ship.hullMul,
    shieldMul: ship.shieldMul,
    energyMul: ship.energyMul,
    thrustMul: ship.thrustMul,
    fireRateMul: ship.fireRateMul * metaMul,
    damageMul: ship.damageMul * metaMul,
    lootMul: 1,
    magnetMul: 1,
    warpCdMul: ship.warpCdMul,
    empCdMul: ship.empCdMul,
    slingshotMul: ship.slingshotMul,
    startingDebris: 0,
    startingDrones: ship.startingDrones,
    startingWarpLevel: ship.startingWarpLevel,
    startingEmpLevel: ship.startingEmpLevel,
    startingWeapon: ship.startingWeapon,
    hullColor: ship.hullColor,
    accentColor: ship.accentColor,
  };
}

function makeEmptyUpgrades(caliber: number, overclock: number): Record<UpgradeId, number> {
  return {
    thrusters: 0,
    stabilizer: 0,
    overclock,
    caliber,
    magnet: 0,
    shields: 0,
    reactor: 0,
    drones: 0,
    warp_drive: 0,
    emp_nova: 0,
    trajectory_computer: 0,
  };
}

function simulateBurstTtk(
  burstDamage: number,
  shotIntervalSec: number,
  maxHp: number,
  regenPerSec: number,
): Pick<MatchupCell, 'shotsToKill' | 'ttkSec' | 'killSpeedHpPerSec' | 'isOneShot' | 'impossible' | 'overkill'> {
  if (burstDamage >= maxHp) {
    return {
      shotsToKill: 1,
      ttkSec: 0,
      killSpeedHpPerSec: Infinity,
      isOneShot: true,
      impossible: false,
      overkill: Math.max(0, burstDamage - maxHp),
    };
  }

  const regenPerInterval = regenPerSec * shotIntervalSec;
  if (burstDamage <= regenPerInterval) {
    return {
      shotsToKill: Infinity,
      ttkSec: Infinity,
      killSpeedHpPerSec: 0,
      isOneShot: false,
      impossible: true,
      overkill: 0,
    };
  }

  const maxShots = 1000;
  let hp = maxHp;
  let shots = 0;

  while (shots < maxShots) {
    shots += 1;
    hp -= burstDamage;
    if (hp <= 0) {
      const ttkSec = (shots - 1) * shotIntervalSec;
      return {
        shotsToKill: shots,
        ttkSec,
        killSpeedHpPerSec: ttkSec > 0 ? maxHp / ttkSec : Infinity,
        isOneShot: shots === 1,
        impossible: false,
        overkill: Math.abs(hp),
      };
    }
    hp = Math.min(maxHp, hp + regenPerInterval);
  }

  return {
    shotsToKill: Infinity,
    ttkSec: Infinity,
    killSpeedHpPerSec: 0,
    isOneShot: false,
    impossible: true,
    overkill: 0,
  };
}

function simulateSingularityTtk(
  weapon: WeaponBalanceRow,
  maxHp: number,
  regenPerSec: number,
  mode: Exclude<SingularityTtkMode, 'direct'>,
): Pick<MatchupCell, 'shotsToKill' | 'ttkSec' | 'killSpeedHpPerSec' | 'isOneShot' | 'impossible' | 'overkill'> {
  const s = weapon.singularity;
  if (!s) {
    return simulateBurstTtk(weapon.burstDamage, weapon.shotIntervalSec, maxHp, regenPerSec);
  }

  // First burst at t = 0 deals direct impact damage
  if (weapon.burstDamage >= maxHp) {
    return {
      shotsToKill: 1,
      ttkSec: 0,
      killSpeedHpPerSec: Infinity,
      isOneShot: true,
      impossible: false,
      overkill: weapon.burstDamage - maxHp,
    };
  }

  const vortexDpsPerOrb = mode === 'vortex_center' ? s.vortexCenterDps : s.vortexMidDps;
  const distRatio =
    mode === 'vortex_center'
      ? 0
      : Math.min(1, (weapon.vortexPullRadius * 0.5) / Math.max(1, weapon.splashRadius));
  const implosionDmgPerOrb =
    s.implosionCenterDamage * (1 - WEAPON_BALANCE.splash.singularityEdgeFalloff * distRatio);

  const simDt = 0.01;
  const maxTime = 120;
  let t = 0;
  let nextShotAt = 0;
  let shots = 0;
  let hp = maxHp;
  const orbExpirations: number[] = [];

  while (t <= maxTime) {
    // Fire new shot(s)
    if (t + 1e-9 >= nextShotAt) {
      shots += 1;
      hp -= weapon.burstDamage;
      if (hp <= 0) {
        return {
          shotsToKill: shots,
          ttkSec: t,
          killSpeedHpPerSec: t > 0 ? maxHp / t : Infinity,
          isOneShot: shots === 1 && t === 0,
          impossible: false,
          overkill: Math.abs(hp),
        };
      }
      for (let i = 0; i < weapon.shotCount; i++) {
        orbExpirations.push(t + s.realLifetimeSec);
      }
      nextShotAt += weapon.shotIntervalSec;
    }

    // Apply vortex + implosions over [t, t + simDt]
    const nextT = t + simDt;
    let activeOrbs = 0;
    for (let i = orbExpirations.length - 1; i >= 0; i--) {
      if (orbExpirations[i] <= nextT + 1e-9) {
        hp -= implosionDmgPerOrb;
        orbExpirations.splice(i, 1);
      } else {
        activeOrbs += 1;
      }
    }

    if (activeOrbs > 0) {
      hp -= vortexDpsPerOrb * activeOrbs * simDt;
    }
    if (hp <= 0) {
      return {
        shotsToKill: shots,
        ttkSec: nextT,
        killSpeedHpPerSec: maxHp / nextT,
        isOneShot: false,
        impossible: false,
        overkill: Math.abs(hp),
      };
    }

    if (regenPerSec > 0) {
      hp = Math.min(maxHp, hp + regenPerSec * simDt);
    }

    t = nextT;
  }

  return {
    shotsToKill: Infinity,
    ttkSec: Infinity,
    killSpeedHpPerSec: 0,
    isOneShot: false,
    impossible: true,
    overkill: 0,
  };
}

export function computeBalanceReport(
  partialScenario: Partial<BalanceScenario> = {},
): BalanceReport {
  const scenario: BalanceScenario = {
    ...DEFAULT_BALANCE_SCENARIO,
    ...partialScenario,
  };

  const modCfg = WEAPON_BALANCE.modifiers;
  const bonuses = buildScenarioBonuses(scenario);
  const upgrades = makeEmptyUpgrades(scenario.caliberLevel, scenario.overclockLevel);

  const damageMul = getDamageMultiplier({ upgrades, bonuses });
  const muzzleSpeedMul = getMuzzleSpeedMultiplier({ upgrades });
  const overdriveMul = scenario.overdrive ? modCfg.overdriveFireRateMul : 1.0;
  const solarRateMul =
    scenario.solarMasteryStacks > 0
      ? 1 + scenario.solarMasteryStacks * modCfg.solarMasteryFireRatePerStack
      : 1.0;
  const fireRateMul = getFireRateMultiplier({ upgrades, bonuses }) * overdriveMul * solarRateMul;

  const multishotDmgMul =
    scenario.multishotStacks > 0
      ? Math.pow(modCfg.multishotDamagePerStack, scenario.multishotStacks)
      : 1.0;
  const critChance = Math.min(1, Math.max(0, modCfg.critChancePerStack * scenario.critLensStacks));
  const critExpectedMul = 1 + critChance * (modCfg.critDamageMul - 1);
  const ricochetMul =
    scenario.ricochetBounces > 0
      ? Math.pow(modCfg.ricochetDamageMul, scenario.ricochetBounces)
      : 1.0;

  let maxDirectDps = 0;

  const weapons: WeaponBalanceRow[] = WEAPON_ORDER.map((id) => {
    const spec = WEAPONS[id];
    const shotCount = spec.count + scenario.multishotStacks;
    const fireRate = spec.fireRate * fireRateMul;
    const shotIntervalSec = 1 / fireRate;
    const projectileDamageNoCrit = spec.damage * damageMul * multishotDmgMul * ricochetMul;
    const projectileDamage = projectileDamageNoCrit * critExpectedMul;
    const burstDamageNoCrit = projectileDamageNoCrit * shotCount;
    const burstDamage = projectileDamage * shotCount;
    const directDps = burstDamage * fireRate;

    if (directDps > maxDirectDps) maxDirectDps = directDps;

    const vortexPullRadius = spec.vortexPullRadius ?? 0;
    let singularity: SingularityMetrics | null = null;
    if (vortexPullRadius > 0) {
      const realLifetimeSec = spec.maxAge / scenario.physicsTimeScale;
      const vortexEdgeDps =
        computeSingularityVortexDps(projectileDamage, vortexPullRadius * 0.999, vortexPullRadius) *
        scenario.physicsTimeScale;
      const vortexMidDps =
        computeSingularityVortexDps(projectileDamage, vortexPullRadius * 0.5, vortexPullRadius) *
        scenario.physicsTimeScale;
      const vortexCenterDps =
        computeSingularityVortexDps(projectileDamage, 0, vortexPullRadius) *
        scenario.physicsTimeScale;
      const implosionCenterDamage =
        projectileDamage * WEAPON_BALANCE.splash.singularityImplosionDamageMul;
      const midDistRatio = Math.min(1, (vortexPullRadius * 0.5) / Math.max(1, spec.splashRadius));
      const implosionMidDamage =
        implosionCenterDamage * (1 - WEAPON_BALANCE.splash.singularityEdgeFalloff * midDistRatio);
      const totalDmgPerOrbMid =
        projectileDamage + vortexMidDps * realLifetimeSec + implosionMidDamage;
      const totalDmgPerOrbCenter =
        projectileDamage + vortexCenterDps * realLifetimeSec + implosionCenterDamage;

      singularity = {
        realLifetimeSec,
        avgConcurrentOrbs: fireRate * realLifetimeSec * shotCount,
        vortexEdgeDps,
        vortexMidDps,
        vortexCenterDps,
        implosionCenterDamage,
        totalDmgPerOrbMid,
        totalDmgPerOrbCenter,
        sustainedCenterDps: totalDmgPerOrbCenter * fireRate * shotCount,
      };
    }

    const isNonVortexSplash = spec.splashRadius > 0 && vortexPullRadius <= 0;
    const splashEdgeDamage = isNonVortexSplash
      ? projectileDamage * (1 - WEAPON_BALANCE.splash.edgeFalloff)
      : 0;

    return {
      id: spec.id,
      name: spec.name,
      shortName: spec.shortName,
      price: spec.price,
      color: toCssHex(spec.color),
      muzzleSpeed: spec.muzzleSpeed * muzzleSpeedMul,
      gravityScale: spec.gravityScale,
      pierce: spec.pierce,
      splashRadius: spec.splashRadius,
      vortexPullRadius,
      homingTurnRate: spec.homingTurnRate ?? 0,
      shotCount,
      fireRate,
      shotIntervalSec,
      projectileDamage,
      projectileDamageNoCrit,
      burstDamage,
      burstDamageNoCrit,
      directDps,
      pierceMaxDps: spec.pierce > 1 && vortexPullRadius <= 0 ? directDps * spec.pierce : null,
      splashEdgeDamage,
      singularity,
      dpsPer100Debris: spec.price > 0 ? (directDps / spec.price) * 100 : null,
    };
  });

  const diff = DIFFICULTIES[scenario.difficulty];
  const enemies: EnemyBalanceRow[] = ENEMY_ORDER.map((type) => {
    const spec = ENEMY_SPECS[type];
    const isElite = scenario.elite && type !== 'boss';
    const eliteHp = isElite ? spec.hp * ENEMY_BALANCE.elites.hpMul : spec.hp;
    const hpMul =
      scenario.enemyRole === 'guardian'
        ? diff.enemyHpMul * (1 + (scenario.threatLevel - 1) * ENEMY_BALANCE.scaling.guardianThreatHpWeight)
        : diff.enemyHpMul * scenario.threatLevel;
    const effectiveHp = Math.max(1, Math.round(eliteHp * hpMul * 10) / 10);
    const hpRegenPerSec =
      isElite && scenario.shieldedAffix ? ENEMY_BALANCE.elites.shieldedHpRegenRate : 0;
    const enemyDps =
      spec.fireCooldown > 0 ? (spec.boltDamage * spec.burstCount) / spec.fireCooldown : 0;

    return {
      type,
      label: spec.label,
      color: toCssHex(spec.color),
      baseHp: spec.hp,
      effectiveHp,
      isElite,
      hpRegenPerSec,
      radius: spec.radius * (isElite ? ENEMY_BALANCE.elites.radiusMul : 1),
      maxRelSpeed: spec.maxRelSpeed * diff.enemySpeedMul,
      standOffDistance: spec.standOffDistance,
      ramDamage: spec.ramDamage,
      boltDamage: spec.boltDamage,
      burstCount: spec.burstCount,
      fireCooldown: spec.fireCooldown,
      fireRange: spec.fireRange,
      enemyDps,
      debrisValue: Math.round(spec.debrisValue * (isElite ? ENEMY_BALANCE.elites.debrisMul : 1)),
      xpValue: Math.round(spec.xpValue * (isElite ? ENEMY_BALANCE.elites.xpMul : 1)),
      scoreValue: Math.round(spec.scoreValue * (isElite ? ENEMY_BALANCE.elites.scoreMul : 1)),
    };
  });

  const matrix = {} as Record<WeaponId, Record<EnemyType, MatchupCell>>;
  for (const w of weapons) {
    const row = {} as Record<EnemyType, MatchupCell>;
    for (const e of enemies) {
      const useVortex = w.singularity !== null && scenario.singularityMode !== 'direct';
      const result = useVortex
        ? simulateSingularityTtk(
            w,
            e.effectiveHp,
            e.hpRegenPerSec,
            scenario.singularityMode as Exclude<SingularityTtkMode, 'direct'>,
          )
        : simulateBurstTtk(w.burstDamage, w.shotIntervalSec, e.effectiveHp, e.hpRegenPerSec);

      const note = useVortex
        ? scenario.singularityMode === 'vortex_center'
          ? 'Impact + vortex au cœur + implosion'
          : 'Impact + vortex à mi-rayon + implosion'
        : w.shotCount > 1
          ? `Salve complète (${w.shotCount} proj.)`
          : 'Impact direct';

      row[e.type] = {
        weaponId: w.id,
        enemyType: e.type,
        ...result,
        note,
      };
    }
    matrix[w.id] = row;
  }

  return {
    scenario,
    damageMul,
    fireRateMul,
    muzzleSpeedMul,
    critChance,
    weapons,
    enemies,
    matrix,
    maxDirectDps,
  };
}

export function formatBalanceMarkdown(report: BalanceReport): string {
  const s = report.scenario;
  const lines: string[] = [];
  lines.push('# Rapport d’équilibrage Vibeorbital');
  lines.push('');
  lines.push(
    `Scénario : vaisseau \`${s.shipClass}\`, caliber niv. ${s.caliberLevel}, overclock niv. ${s.overclockLevel}, meta_weapon niv. ${s.metaWeaponLevel}, multishot ${s.multishotStacks}, crit ${s.critLensStacks}, difficulte \`${s.difficulty}\`, rôle \`${s.enemyRole}\`, menace ×${s.threatLevel.toFixed(1)}, élite=${s.elite}, bouclier=${s.shieldedAffix}, singularité=\`${s.singularityMode}\`.`,
  );
  lines.push('');
  lines.push('## DPS des armes');
  lines.push('');
  lines.push('| Arme | Prix | Proj. | Dégâts/salve | Cadence | DPS direct | Spécial | DPS/100◆ |');
  lines.push('| --- | ---: | ---: | ---: | ---: | ---: | --- | ---: |');
  for (const w of report.weapons) {
    let special = '—';
    if (w.singularity) {
      special = `Vortex ${w.singularity.vortexEdgeDps.toFixed(1)}–${w.singularity.vortexCenterDps.toFixed(1)}/s + implosion ${w.singularity.implosionCenterDamage.toFixed(1)}`;
    } else if (w.pierceMaxDps !== null) {
      special = `Perce ×${w.pierce} (max ${w.pierceMaxDps.toFixed(1)}/s)`;
    } else if (w.splashRadius > 0) {
      special = `Zone ${w.splashRadius} u (bord ${w.splashEdgeDamage.toFixed(1)})`;
    } else if (w.homingTurnRate > 0) {
      special = 'Guidage auto';
    }
    lines.push(
      `| ${w.name} | ${w.price} ◆ | ${w.shotCount} | ${w.burstDamage.toFixed(2)} | ${w.fireRate.toFixed(2)}/s | ${w.directDps.toFixed(2)}/s | ${special} | ${w.dpsPer100Debris !== null ? w.dpsPer100Debris.toFixed(2) : '—'} |`,
    );
  }
  lines.push('');
  lines.push('## Vitesse de destruction (TTK)');
  lines.push('');
  const header = ['Arme', ...report.enemies.map((e) => `${e.label} (${e.effectiveHp} PV)`)];
  lines.push(`| ${header.join(' | ')} |`);
  lines.push(`| --- | ${report.enemies.map(() => '---:').join(' | ')} |`);
  for (const w of report.weapons) {
    const cells = report.enemies.map((e) => {
      const m = report.matrix[w.id][e.type];
      if (m.impossible) return 'Impossible';
      if (m.isOneShot) return 'OS (1 tir)';
      return `${m.ttkSec.toFixed(2)} s (${m.shotsToKill}×)`;
    });
    lines.push(`| ${w.shortName} | ${cells.join(' | ')} |`);
  }
  return lines.join('\n');
}
