import assert from 'node:assert/strict';
import test from 'node:test';

import {
  computeBalanceReport,
  formatBalanceMarkdown,
  isBalanceHash,
} from '../src/game/balanceStats';
import { ENEMY_BALANCE, ENEMY_ORDER, ENEMY_SPECS } from '../src/game/enemyConfig';
import { WEAPON_ORDER, WEAPONS } from '../src/game/weaponConfig';
import { PHYSICS_TIME_SCALE } from '../src/simulation/constants';

test('isBalanceHash recognizes supported hidden routes', () => {
  assert.equal(isBalanceHash('#balance'), true);
  assert.equal(isBalanceHash('#BALANCE'), true);
  assert.equal(isBalanceHash('#equilibrage'), true);
  assert.equal(isBalanceHash('#/balance'), true);
  assert.equal(isBalanceHash('#shop'), false);
  assert.equal(isBalanceHash(''), false);
});

test('computeBalanceReport matches base weapon DPS and enemy ordering', () => {
  const report = computeBalanceReport();
  assert.equal(report.weapons.length, WEAPON_ORDER.length);
  assert.equal(report.enemies.length, ENEMY_ORDER.length);

  const pulse = report.weapons.find((w) => w.id === 'pulse_cannon')!;
  const pulseSpec = WEAPONS.pulse_cannon;
  assert.equal(pulse.directDps, pulseSpec.damage * pulseSpec.count * pulseSpec.fireRate);
  assert.equal(pulse.dpsPer100Debris, null);

  const flak = report.weapons.find((w) => w.id === 'scatter_flak')!;
  const flakSpec = WEAPONS.scatter_flak;
  assert.ok(Math.abs(flak.burstDamage - flakSpec.damage * flakSpec.count) < 1e-9);
  assert.ok(Math.abs(flak.directDps - flakSpec.damage * flakSpec.count * flakSpec.fireRate) < 1e-9);
  assert.ok(flak.dpsPer100Debris !== null && flak.dpsPer100Debris > 0);

  const rail = report.weapons.find((w) => w.id === 'rail_lance')!;
  assert.equal(rail.pierceMaxDps, rail.directDps * WEAPONS.rail_lance.pierce);
});

test('singularity vortex metrics respect PHYSICS_TIME_SCALE', () => {
  const report = computeBalanceReport({ physicsTimeScale: PHYSICS_TIME_SCALE });
  const sing = report.weapons.find((w) => w.id === 'singularity_cannon')!;
  assert.ok(sing.singularity);
  const expectedLifetime = WEAPONS.singularity_cannon.maxAge / PHYSICS_TIME_SCALE;
  assert.ok(Math.abs(sing.singularity.realLifetimeSec - expectedLifetime) < 1e-9);
  assert.ok(sing.singularity.vortexCenterDps > sing.singularity.vortexMidDps);
  assert.ok(sing.singularity.vortexMidDps > sing.singularity.vortexEdgeDps);
  assert.ok(sing.singularity.totalDmgPerOrbCenter > sing.burstDamage);
});

test('modifiers scale weapon DPS as expected', () => {
  const base = computeBalanceReport();
  const buffed = computeBalanceReport({
    caliberLevel: 2,
    overclockLevel: 2,
    metaWeaponLevel: 1,
    multishotStacks: 1,
    critLensStacks: 2,
    overdrive: true,
    solarMasteryStacks: 1,
    ricochetBounces: 1,
  });

  const basePulse = base.weapons.find((w) => w.id === 'pulse_cannon')!;
  const buffedPulse = buffed.weapons.find((w) => w.id === 'pulse_cannon')!;
  assert.equal(buffedPulse.shotCount, basePulse.shotCount + 1);
  assert.equal(buffed.critChance, 0.4);
  assert.ok(buffedPulse.directDps > basePulse.directDps * 4);
});

test('enemy HP scaling matches guardian vs pursuer and never marks boss as elite', () => {
  const pursuer = computeBalanceReport({
    difficulty: 'unstable',
    enemyRole: 'pursuer',
    threatLevel: 2.0,
    elite: true,
    shieldedAffix: true,
  });
  const guardian = computeBalanceReport({
    difficulty: 'unstable',
    enemyRole: 'guardian',
    threatLevel: 2.0,
    elite: true,
    shieldedAffix: true,
  });

  const pBoss = pursuer.enemies.find((e) => e.type === 'boss')!;
  const gBoss = guardian.enemies.find((e) => e.type === 'boss')!;
  assert.equal(pBoss.isElite, false);
  assert.equal(pBoss.hpRegenPerSec, 0);
  assert.ok(pBoss.effectiveHp > gBoss.effectiveHp);

  const pGunship = pursuer.enemies.find((e) => e.type === 'gunship')!;
  assert.equal(pGunship.isElite, true);
  assert.equal(pGunship.hpRegenPerSec, ENEMY_BALANCE.elites.shieldedHpRegenRate);
  assert.ok(pGunship.effectiveHp > ENEMY_SPECS.gunship.hp * ENEMY_BALANCE.elites.hpMul);
});

test('TTK matrix computes OS, discrete bursts, shielded regen impossibility, and singularity vortex', () => {
  const base = computeBalanceReport();
  const railVsSniper = base.matrix.rail_lance.sniper;
  assert.equal(railVsSniper.isOneShot, true);
  assert.equal(railVsSniper.shotsToKill, 1);
  assert.equal(railVsSniper.ttkSec, 0);

  const pulseVsInterceptor = base.matrix.pulse_cannon.interceptor;
  assert.equal(pulseVsInterceptor.shotsToKill, 4);
  assert.ok(Math.abs(pulseVsInterceptor.ttkSec - 3 / WEAPONS.pulse_cannon.fireRate) < 1e-9);

  // Shielded elite dreadnought regens 2 PV/s; seeker_swarm base DPS = 1.9*3*0.25 = 1.425 PV/s
  const shielded = computeBalanceReport({ elite: true, shieldedAffix: true });
  assert.equal(shielded.matrix.seeker_swarm.dreadnought.impossible, true);
  assert.equal(shielded.matrix.seeker_swarm.dreadnought.ttkSec, Infinity);

  const singDirect = computeBalanceReport({ singularityMode: 'direct' });
  const singCenter = computeBalanceReport({ singularityMode: 'vortex_center' });
  assert.ok(
    singCenter.matrix.singularity_cannon.boss.ttkSec <
      singDirect.matrix.singularity_cannon.boss.ttkSec,
  );
});

test('formatBalanceMarkdown exports weapon and enemy tables', () => {
  const md = formatBalanceMarkdown(computeBalanceReport());
  assert.ok(md.includes('## DPS des armes'));
  assert.ok(md.includes('## Vitesse de destruction (TTK)'));
  assert.ok(md.includes('Canon à Impulsions'));
  assert.ok(md.includes('Léviathan Pirate'));
});
