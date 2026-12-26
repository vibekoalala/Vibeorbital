import assert from 'node:assert/strict';
import test from 'node:test';

import {
  debugAddDebris,
  debugSpawnAsteroidAt,
  debugSpawnEnemyAt,
} from '../src/game/debugTools';
import { getUpgradeCost } from '../src/game/catalog';
import { stepGameWorld } from '../src/game/gameWorld';
import { COMMODITY_ORDER, isUpgradeAvailableAtStation } from '../src/game/trade';
import type { UpgradeId } from '../src/game/types';
import {
  aimAt,
  assertWorldInvariants,
  controlsToward,
  createHeadlessRun,
  createNeutralControls,
  type HeadlessRun,
} from './helpers/headlessRunner';
import {
  createNoopSound,
  createSeededRng,
  createTestBody,
  createTestState,
  createTestStation,
} from './helpers/fixtures';

const FROZEN_SPAWNERS = {
  disableWaveSpawning: true,
  disableGuardianSpawning: true,
  disableRandomEvents: true,
} as const;

// ---------------------------------------------------------------------------
// Scénario 1 — Déterminisme long (30 s)
// ---------------------------------------------------------------------------

test('Scénario 1 — Déterminisme long : 2 runs identiques de 30s produisent des états et résumés strictement égaux', () => {
  const SEED = 'regression-determinism-30s';

  const scriptedPilot = (run: HeadlessRun, tick: number) => {
    const sec = Math.floor(tick / 120);
    const p = run.state.player.position;
    const angle = tick * 0.015;
    return {
      up: sec % 5 !== 4,
      down: false,
      left: sec % 4 === 1,
      right: sec % 4 === 2,
      boost: sec % 6 === 0,
      brake: sec % 5 === 4,
      firing: tick % 20 < 8,
      aimWorldX: p.x + Math.cos(angle) * 350,
      aimWorldY: p.y + Math.sin(angle) * 350,
    };
  };

  const runA = createHeadlessRun({ seed: SEED, shipClass: 'vanguard', difficulty: 'standard' });
  const runB = createHeadlessRun({ seed: SEED, shipClass: 'vanguard', difficulty: 'standard' });

  runA.stepSeconds(30, scriptedPilot);
  runB.stepSeconds(30, scriptedPilot);

  assert.equal(runA.stepCounter, 30 * 120);
  assert.equal(runA.worldRng.getState(), runB.worldRng.getState());
  assert.equal(runA.simRng.getState(), runB.simRng.getState());
  assert.deepEqual(runA.summarize(), runB.summarize());
  assert.deepEqual(runA.audio.events, runB.audio.events);
  assert.deepEqual(runA.snapshot(), runB.snapshot());
});

// ---------------------------------------------------------------------------
// Scénario 2 — Minage & collecte
// ---------------------------------------------------------------------------

test('Scénario 2 — Minage & collecte : détruire un astéroïde, récolter les débris et vérifier playPickup', () => {
  const run = createHeadlessRun({
    seed: 'regression-mining',
    stepOptions: FROZEN_SPAWNERS,
  });

  const p = run.state.player;
  const asteroid = debugSpawnAsteroidAt(run.state, {
    x: p.position.x + 150,
    y: p.position.y,
    vx: p.velocity.x,
    vy: p.velocity.y,
    rich: true,
    radius: 11,
    hp: 6,
    debrisValue: 30,
    rng: run.simRng.next,
  });
  const asteroidId = asteroid.id;
  const debrisBefore = p.debris;
  const scoreBefore = p.score;

  // Aim and shoot the asteroid without colliding into it until it breaks
  run.stepUntil(
    (r) => !r.state.asteroids.some((a) => a.id === asteroidId),
    8,
    (r) => {
      const target = r.state.asteroids.find((a) => a.id === asteroidId);
      if (!target) return createNeutralControls();
      return controlsToward(r.state.player, target.position, {
        fire: true,
        thrust: false,
      });
    },
  );

  assert.ok(run.audio.has('playShoot'), 'Expected playShoot to be triggered while mining');
  assert.ok(run.state.debris.length > 0, 'Expected destroyed asteroid to spawn collectible debris');

  // Fly toward spawned debris pieces until collected
  run.stepUntil(
    (r) => r.state.player.debris > debrisBefore && r.state.debris.length === 0,
    10,
    (r) => {
      const nearest = r.state.debris[0];
      if (!nearest) return createNeutralControls();
      return controlsToward(r.state.player, nearest.position, {
        fire: false,
        boost: false,
      });
    },
  );

  assert.ok(
    run.state.player.debris > debrisBefore,
    `Expected debris to increase (before=${debrisBefore}, after=${run.state.player.debris})`,
  );
  assert.ok(
    run.state.player.score > scoreBefore,
    `Expected score to increase (before=${scoreBefore}, after=${run.state.player.score})`,
  );
  assert.ok(run.audio.has('playPickup'), 'Expected playPickup audio cue on debris collection');
});

// ---------------------------------------------------------------------------
// Scénario 3 — Combat, kill, XP & perk
// ---------------------------------------------------------------------------

test('Scénario 3 — Combat, kill, XP & perk : engager un ennemi, le détruire, monter de niveau et appliquer un perk', () => {
  const run = createHeadlessRun({
    seed: 'regression-combat-perk',
    stepOptions: FROZEN_SPAWNERS,
  });

  const p = run.state.player;
  // Position XP just below level-up threshold so this kill triggers a real perk draft
  p.xp = Math.max(0, p.xpToNextLevel - 15);
  const xpBefore = p.xp;
  const killsBefore = p.totalKills;

  const enemy = debugSpawnEnemyAt(run.state, {
    type: 'gunship',
    x: p.position.x + 150,
    y: p.position.y,
    vx: p.velocity.x,
    vy: p.velocity.y,
    role: 'pursuer',
    elite: false,
    alerted: true,
    rng: run.simRng.next,
  });
  const enemyId = enemy.id;
  const enemyInitialHp = enemy.hp;

  // Step 1: engage with lead aiming and verify the enemy actually takes damage before dying
  let observedDamage = false;
  run.stepUntil(
    (r) => {
      const target = r.state.enemies.find((e) => e.id === enemyId);
      if (!target) {
        observedDamage = true;
        return true;
      }
      if (target.hp < enemyInitialHp) {
        observedDamage = true;
        return true;
      }
      return false;
    },
    6,
    (r) => {
      const target = r.state.enemies.find((e) => e.id === enemyId);
      if (!target) return createNeutralControls();
      return controlsToward(r.state.player, target.position, {
        fire: true,
        stopDistance: 120,
        targetVelocity: target.velocity,
        projectileSpeed: 520,
      });
    },
  );
  assert.equal(observedDamage, true, 'Expected enemy to take damage during engagement');

  // Step 2: finish destroying the enemy
  run.stepUntil(
    (r) => !r.state.enemies.some((e) => e.id === enemyId),
    12,
    (r) => {
      const target = r.state.enemies.find((e) => e.id === enemyId);
      if (!target) return createNeutralControls();
      return controlsToward(r.state.player, target.position, {
        fire: true,
        stopDistance: 120,
        targetVelocity: target.velocity,
        projectileSpeed: 520,
      });
    },
  );

  assert.equal(run.state.player.totalKills, killsBefore + 1);
  assert.ok(run.audio.has('playHit'), 'Expected playHit during combat');
  assert.ok(run.audio.has('playExplosion'), 'Expected playExplosion on enemy kill');
  assert.ok(run.audio.has('playLevelUp'), 'Expected playLevelUp after XP gain');
  assert.equal(run.state.player.level, 2);
  assert.ok(
    run.state.player.xp !== xpBefore || run.state.player.level > 1,
    'Expected XP progression after kill',
  );
  assert.equal(run.state.perkModalOpen, true);
  assert.equal(run.state.player.pendingPerkChoices.length, 3);

  // Step 3: pick the first offered perk and verify application
  const chosenPerk = run.state.player.pendingPerkChoices[0];
  assert.equal(run.pickPerk(chosenPerk), true);
  assert.equal(run.state.player.perks[chosenPerk], 1);
  assert.equal(run.state.perkModalOpen, false);
  assert.equal(run.state.player.pendingPerkChoices.length, 0);

  // Step briefly after perk application to verify post-perk invariants
  run.stepSeconds(0.5);
  run.assertInvariants();
});

// ---------------------------------------------------------------------------
// Scénario 4 — Docking, boutique, commerce & contrat
// ---------------------------------------------------------------------------

test('Scénario 4 — Docking, boutique, commerce & contrat : arrimage réel, achat upgrade/marchandise, revente et contrat', () => {
  const run = createHeadlessRun({
    seed: 'regression-station-economy',
    stepOptions: FROZEN_SPAWNERS,
  });

  // Give enough debris to buy an upgrade and commodities
  debugAddDebris(run.state, 600);

  // Fly gently toward the starter station and brake into docking tolerance
  const starterStation = run.state.dockingStatus?.station ?? run.state.stations[run.state.stations.length - 1];
  assert.ok(starterStation, 'Expected a nearby starter station');

  run.stepUntil(
    (r) => Boolean(r.state.dockingStatus?.canDock),
    10,
    (r) => {
      const st = r.state.stations.find((s) => s.id === starterStation.id);
      if (!st) return createNeutralControls();
      const dist = Math.hypot(
        st.position.x - r.state.player.position.x,
        st.position.y - r.state.player.position.y,
      );
      const relSpeed = Math.hypot(
        r.state.player.velocity.x - st.velocity.x,
        r.state.player.velocity.y - st.velocity.y,
      );
      if (dist <= 32 || relSpeed > 45) {
        return controlsToward(r.state.player, st.position, { brake: true, thrust: false });
      }
      return controlsToward(r.state.player, st.position, { thrust: true, stopDistance: 24 });
    },
  );

  assert.equal(run.dock(), true, 'Expected docking to succeed once inside tolerance');
  assert.equal(run.state.player.dockedStationId, starterStation.id);
  assert.equal(run.state.shopOpen, true);
  assert.ok(run.audio.has('playDock'), 'Expected playDock audio cue');

  // 1. Buy an upgrade available at this station specialty
  const availableUpgrade: UpgradeId | undefined = (
    ['reactor', 'magnet', 'thrusters', 'shields', 'overclock'] as UpgradeId[]
  ).find((id) => isUpgradeAvailableAtStation(starterStation.specialty, id));
  assert.ok(availableUpgrade, 'Expected at least one upgrade available at docked station');

  const debrisBeforeUpgrade = run.state.player.debris;
  const prevUpgradeLevel = run.state.player.upgrades[availableUpgrade];
  const discount = starterStation.specialty === 'tech' ? 0.85 : 1.0;
  const expectedCost = getUpgradeCost(availableUpgrade, prevUpgradeLevel, discount);

  assert.equal(run.buyUpgrade(availableUpgrade), true);
  assert.equal(run.state.player.upgrades[availableUpgrade], prevUpgradeLevel + 1);
  assert.equal(run.state.player.debris, debrisBeforeUpgrade - expectedCost);
  assert.ok(run.audio.has('playBuy'), 'Expected playBuy after upgrade purchase');

  // 2. Trade commodity: buy 2 units, verify stock & debris, then sell 1 unit back
  const commodityId = COMMODITY_ORDER.find((cid) => starterStation.market[cid].stock >= 2);
  assert.ok(commodityId, 'Expected a commodity with at least 2 units in station stock');

  const marketEntry = starterStation.market[commodityId];
  const stockBefore = marketEntry.stock;
  const debrisBeforeBuy = run.state.player.debris;
  const buyPrice = marketEntry.buyPrice;
  const sellPrice = marketEntry.sellPrice;

  assert.equal(run.buyCommodity(commodityId, 2), 2);
  assert.equal(marketEntry.stock, stockBefore - 2);
  assert.equal(run.state.player.cargo[commodityId], 2);
  assert.equal(run.state.player.debris, debrisBeforeBuy - buyPrice * 2);

  const debrisBeforeSell = run.state.player.debris;
  assert.equal(run.sellCommodity(commodityId, 1), 1);
  assert.equal(marketEntry.stock, stockBefore - 1);
  assert.equal(run.state.player.cargo[commodityId], 1);
  assert.equal(run.state.player.debris, debrisBeforeSell + sellPrice);

  // 3. Accept a contract from the docked station
  assert.ok(starterStation.contracts.length > 0, 'Expected contracts available at docked station');
  const contract = starterStation.contracts[0];
  const contractsCountBefore = starterStation.contracts.length;

  assert.equal(run.acceptContract(contract), true);
  assert.ok(run.state.activeContract !== null);
  assert.equal(run.state.activeContract.id, contract.id);
  assert.equal(starterStation.contracts.length, contractsCountBefore - 1);
  if (run.state.activeContract.type === 'bounty') {
    assert.ok(
      run.state.enemies.some((e) => e.id === run.state.activeContract?.targetEnemyId),
      'Expected bounty target boss to be spawned on contract acceptance',
    );
  }

  // 4. Undock and step briefly to confirm everything remains consistent
  run.undock();
  assert.equal(run.state.player.dockedStationId, null);
  assert.equal(run.state.shopOpen, false);
  run.stepSeconds(1.0);
  run.assertInvariants();
});

// ---------------------------------------------------------------------------
// Scénario 5 — Embranchement via snapshot (EMP vs fuite/tir)
// ---------------------------------------------------------------------------

test('Scénario 5 — Embranchement via snapshot : EMP Nova vs fuite/tir divergent proprement depuis le même snapshot', () => {
  const setup = createHeadlessRun({
    seed: 'regression-branching-emp',
    shipClass: 'archon', // Archon starts with EMP Nova level 1 unlocked
    stepOptions: FROZEN_SPAWNERS,
  });

  const p = setup.state.player;
  const e1 = debugSpawnEnemyAt(setup.state, {
    type: 'interceptor',
    x: p.position.x + 100,
    y: p.position.y + 15,
    vx: p.velocity.x,
    vy: p.velocity.y,
    role: 'pursuer',
    elite: false,
    alerted: true,
    rng: setup.simRng.next,
  });
  const e2 = debugSpawnEnemyAt(setup.state, {
    type: 'interceptor',
    x: p.position.x + 115,
    y: p.position.y - 25,
    vx: p.velocity.x,
    vy: p.velocity.y,
    role: 'pursuer',
    elite: false,
    alerted: true,
    rng: setup.simRng.next,
  });

  const preCombatJson = JSON.stringify(setup.snapshot());
  const enemyIds = [e1.id, e2.id];
  const initialHpSum = e1.hp + e2.hp;
  const initialEnergy = p.energy;

  // Branch A: trigger EMP Nova immediately, then coast for 1.5s
  const branchA = createHeadlessRun({
    snapshot: preCombatJson,
    stepOptions: FROZEN_SPAWNERS,
  });
  assert.equal(branchA.triggerEmp(), true, 'Expected EMP Nova to trigger on Archon');
  assert.ok(branchA.audio.has('playEmp'), 'Expected playEmp audio cue in Branch A');
  assert.ok(branchA.state.player.empCooldown > 0);
  assert.ok(branchA.state.player.energy < initialEnergy);

  const stunnedRightAfterEmp = branchA.state.enemies.filter(
    (e) => enemyIds.includes(e.id) && e.stunTimer > 0,
  );
  assert.equal(stunnedRightAfterEmp.length, 2, 'Expected both close enemies to be stunned by EMP');
  const hpAfterEmp = branchA.state.enemies
    .filter((e) => enemyIds.includes(e.id))
    .reduce((sum, e) => sum + e.hp, 0);
  assert.ok(hpAfterEmp < initialHpSum, 'Expected EMP Nova to damage nearby enemies');

  branchA.stepSeconds(1.5);

  // Branch B: restore exact same pre-combat snapshot, flee away with boost while firing backward
  const branchB = createHeadlessRun({
    snapshot: preCombatJson,
    stepOptions: FROZEN_SPAWNERS,
  });
  assert.equal(branchB.state.player.empCooldown, 0);

  branchB.stepSeconds(1.5, (r) => {
    const target = r.state.enemies.find((e) => enemyIds.includes(e.id));
    const aim = target
      ? aimAt(r.state.player, target.position)
      : { aimWorldX: r.state.player.position.x + 100, aimWorldY: r.state.player.position.y };
    // Thrust backward away from the enemies while firing at them
    return {
      down: true,
      boost: true,
      firing: true,
      aimWorldX: aim.aimWorldX,
      aimWorldY: aim.aimWorldY,
    };
  });

  assert.equal(branchB.audio.has('playEmp'), false, 'Branch B must not trigger EMP');
  assert.ok(branchB.audio.has('playShoot'), 'Branch B must fire player weapon');

  const summaryA = branchA.summarize();
  const summaryB = branchB.summarize();
  const separation = Math.hypot(
    summaryA.player.position.x - summaryB.player.position.x,
    summaryA.player.position.y - summaryB.player.position.y,
  );
  assert.ok(
    separation > 30,
    `Expected significant player position divergence between branches, got ${separation.toFixed(2)}`,
  );
  assert.ok(
    summaryA.player.empCooldown > summaryB.player.empCooldown,
    'Expected Branch A EMP cooldown to remain higher than Branch B',
  );
});

// ---------------------------------------------------------------------------
// Harnais : diagnostics de timeout, détecteur d'invariants & nettoyage d'orphelins
// ---------------------------------------------------------------------------

test('stepUntil échoue proprement avec un résumé JSON lisible en cas de timeout', () => {
  const run = createHeadlessRun({
    seed: 'timeout-check',
    stepOptions: FROZEN_SPAWNERS,
  });

  assert.throws(
    () => run.stepUntil(() => false, 0.25),
    (err: unknown) => {
      assert.ok(err instanceof Error);
      assert.match(err.message, /timed out after 0\.25s/);
      assert.match(err.message, /"seed": "timeout-check"/);
      assert.match(err.message, /"hull":/);
      return true;
    },
  );
});

test('assertWorldInvariants détecte NaN, bornes invalides, IDs dupliqués et références orphelines', () => {
  const body = createTestBody({ id: 'body-1' });
  const station = createTestStation({ id: 'st-1', hostPlanetId: 'body-1' });
  const validState = createTestState({ stations: [station] });

  assert.doesNotThrow(() => assertWorldInvariants([body], validState));

  // NaN coordinate
  const nanState = createTestState({
    stations: [createTestStation({ id: 'st-1', hostPlanetId: 'body-1' })],
    player: { position: { x: Number.NaN, y: 0 } },
  });
  assert.throws(() => assertWorldInvariants([body], nanState), /must be finite/);

  // Hull out of bounds
  const hullState = createTestState({
    player: { hull: 150, maxHull: 100 },
  });
  assert.throws(() => assertWorldInvariants([body], hullState), /player\.hull/);

  // Negative debris
  const negDebrisState = createTestState({
    player: { debris: -5 },
  });
  assert.throws(() => assertWorldInvariants([body], negDebrisState), /player\.debris/);

  // Duplicate body IDs
  assert.throws(
    () => assertWorldInvariants([createTestBody({ id: 'dup' }), createTestBody({ id: 'dup' })], createTestState()),
    /duplicate id "dup"/,
  );

  // Orphan station.hostPlanetId
  const orphanStationState = createTestState({
    stations: [createTestStation({ id: 'st-orphan', hostPlanetId: 'destroyed-planet' })],
  });
  assert.throws(
    () => assertWorldInvariants([body], orphanStationState),
    /hostPlanetId "destroyed-planet"/,
  );

  // Orphan player.dockedStationId
  const orphanDockState = createTestState({
    player: { dockedStationId: 'missing-station' },
  });
  assert.throws(
    () => assertWorldInvariants([body], orphanDockState),
    /dockedStationId "missing-station"/,
  );
});

test('stepGameWorld nettoie hostPlanetId, anchorBodyId, evadeBodyId et slingshotCooldownByBody lors de la destruction d’un astre', () => {
  const physics = { G: 100, softening: 4 };
  const survivingSun = createTestBody({
    id: 'sun-alive',
    type: 'sun',
    mass: 10_000,
    radius: 30,
    position: { x: 0, y: 0 },
  });
  const doomedPlanet = createTestBody({
    id: 'planet-doomed',
    type: 'planet',
    mass: 50,
    radius: 12,
    position: { x: 800, y: 0 },
  });

  const station = createTestStation({
    id: 'st-orbiting',
    hostPlanetId: doomedPlanet.id,
    position: { x: 830, y: 0 },
  });
  const state = createTestState({
    stations: [station],
    player: { position: { x: 1500, y: 0 } },
  });
  state.slingshotCooldownByBody.set(doomedPlanet.id, 8.0);
  state.slingshotCooldownByBody.set(survivingSun.id, 5.0);

  const guardian = debugSpawnEnemyAt(state, {
    type: 'gunship',
    x: 860,
    y: 0,
    role: 'guardian',
    anchorBody: doomedPlanet,
    rng: createSeededRng(77),
  });
  guardian.evadeBodyId = doomedPlanet.id;
  guardian.evadeSide = 1;
  guardian.stunTimer = 1.0; // Also verify cleanup even while EMP-stunned

  // Simulate a tick where planet-doomed was just destroyed and removed from bodies
  stepGameWorld(
    state,
    createNeutralControls(),
    [survivingSun],
    new Set([doomedPlanet.id]),
    1 / 120,
    (1 / 120) * 0.35,
    physics,
    createNoopSound(),
    createSeededRng(78),
    FROZEN_SPAWNERS,
  );

  assert.equal(station.hostPlanetId, '');
  assert.equal(guardian.anchorBodyId, null);
  assert.equal(guardian.role, 'pursuer');
  assert.equal(guardian.evadeBodyId, null);
  assert.equal(state.slingshotCooldownByBody.has(doomedPlanet.id), false);
  assert.equal(state.slingshotCooldownByBody.has(survivingSun.id), true);
  assert.doesNotThrow(() => assertWorldInvariants([survivingSun], state));
});
