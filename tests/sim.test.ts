import assert from 'node:assert/strict';
import test from 'node:test';

import {
  canBoardEnemy,
  createCombatState,
  getEnemyHpSummary,
  orderCrewToPost,
  orderLaunchBoarding,
  orderSetSwitch,
  orderSetThrottle,
  orderTogglePause,
  stepCombat,
} from '../src/sim/combat.ts';
import { getCrewBaseEfficiency, getCrewGunEfficiency } from '../src/sim/crew.ts';
import {
  acceptContract,
  buyCarInPort,
  buySurveyAction,
  claimPrizeCar,
  concludeCombat,
  createNewRun,
  createQuickSkirmishRun,
  departOnRoute,
  makeRng,
  planRouteToStation,
  refitCoupleFromYard,
  refitStoreInYard,
  resolveEncounterChoice,
  settleArrivalAtStation,
  syncRng,
  upgradeEngineTrack,
} from '../src/sim/game.ts';
import { findShortestPath, generateRailMap, getStation } from '../src/sim/mapGen.ts';
import { deserializeRun, serializeRun } from '../src/sim/persistence.ts';
import { SeededRng } from '../src/sim/rng.ts';
import { computeGunOutput, getTrainStats } from '../src/sim/train.ts';
import { advanceJourneyOneDay } from '../src/sim/travel.ts';

test('procedural rail map is fully connected and preserves stale vs true intel', () => {
  const map = generateRailMap(1337, false);
  assert.equal(map.stations.length, 11);
  assert.ok(map.edges.length >= 14);

  // Every station must be reachable from st_0 (Harrow Docks)
  for (const st of map.stations) {
    const path = findShortestPath(map, 'st_0', st.id, false);
    assert.ok(path, `Station ${st.name} must be reachable from Harrow Docks`);
  }

  // Iconic Saltmarsh bridge starts downed in truth, and Deadman's Crossing blockade starts hidden on stale chart
  const deadmanEdge = map.edges.find(
    (e) => (e.from === 'st_0' && e.to === 'st_2') || (e.from === 'st_2' && e.to === 'st_0'),
  );
  assert.ok(deadmanEdge, 'Harrow Docks <-> Deadman Crossing edge should exist');
  assert.equal(deadmanEdge.truth.obstacle, 'blockade');
  assert.equal(deadmanEdge.intel.obstacle, 'none');
  assert.ok(deadmanEdge.intel.ageDays > 0);
});

test('purchasing area survey refreshes surrounding chart intel to ground truth', () => {
  const state = createNewRun(2026);
  const startScrip = state.scrip;
  const res = buySurveyAction(state);
  assert.equal(res.ok, true);
  assert.ok(res.updatedCount >= 2);
  assert.ok(state.scrip < startScrip);

  const deadmanEdge = state.map.edges.find(
    (e) => (e.from === 'st_0' && e.to === 'st_2') || (e.from === 'st_2' && e.to === 'st_0'),
  )!;
  assert.equal(deadmanEdge.intel.surveyed, true);
  assert.equal(deadmanEdge.intel.ageDays, 0);
  assert.equal(deadmanEdge.intel.obstacle, deadmanEdge.truth.obstacle);
});

test('train weight cap, yard storage, and boiler upgrade enforce physical trade-offs', () => {
  const state = createNewRun(3030);
  state.scrip = 3000;
  state.supplies.materials = 40;
  const baseStats = getTrainStats(state.train);
  assert.ok(baseStats.totalWeight <= baseStats.pullingPower);

  // Buying a heavy Gun Car (16t) when at 58/64t puts it in the depot yard instead of overloading the engine
  const buyRes = buyCarInPort(state, 'gun');
  assert.equal(buyRes.ok, true);
  assert.equal(state.train.yardCars.length, 1);

  // Attempting to couple directly fails due to pulling power cap
  const failCouple = refitCoupleFromYard(state, state.train.yardCars[0].id);
  assert.equal(failCouple.ok, false);

  // Upgrading Boiler raises pulling power so the yard car can now be coupled
  const upg = upgradeEngineTrack(state, 'boiler');
  assert.equal(upg.ok, true);
  const okCouple = refitCoupleFromYard(state, state.train.yardCars[0].id);
  assert.equal(okCouple.ok, true);
  assert.equal(state.train.yardCars.length, 0);

  // Storing a car back in the yard succeeds
  const stored = refitStoreInYard(state, state.train.cars[state.train.cars.length - 1].id);
  assert.equal(stored, true);
});

test('crew efficiency and gun output formula scale with hunger, fatigue, and calibre', () => {
  const state = createNewRun(4040);
  const gunner = state.crew.find((c) => c.role === 'gunner')!;
  const restedEff = getCrewGunEfficiency(gunner, false);
  const hungryEff = getCrewGunEfficiency(gunner, true);
  assert.ok(hungryEff < restedEff, 'Starving gunner must be less effective');

  gunner.fatigue = 85;
  const tiredEff = getCrewGunEfficiency(gunner, false);
  assert.ok(tiredEff < restedEff, 'Fatigued gunner must be less effective');

  const outNoAmmo = computeGunOutput(restedEff, 1.32, false);
  const outWithAmmo = computeGunOutput(restedEff, 1.32, true);
  assert.equal(outNoAmmo, 0);
  assert.ok(outWithAmmo > restedEff);
  assert.ok(getCrewBaseEfficiency(gunner, false) > 0);
});

test('real-time combat supports turret manning, track switches, boarding, and prize capture', () => {
  const state = createQuickSkirmishRun(5050);
  const combat = state.combat!;
  assert.equal(combat.paused, true);
  orderTogglePause(combat);
  assert.equal(combat.paused, false);

  // Test upcoming track switch order
  const startLane = combat.playerLane;
  orderSetSwitch(combat, 'right');
  orderSetThrottle(combat, 'full_steam');

  const rng = new SeededRng(5050);
  for (let i = 0; i < 240; i++) {
    stepCombat(state, 0.1, rng);
    if (combat.playerLane !== startLane) break;
  }
  assert.notEqual(combat.playerLane, startLane, 'Train should switch lanes when crossing junction');

  // Test moving crew to hold a coupling
  const guard = state.crew.find((c) => c.role === 'guard' && c.alive)!;
  orderCrewToPost(state, guard.id, 2, 'coupling', 1);
  const guardUnit = combat.crewUnits.find((u) => u.crewId === guard.id)!;
  assert.equal(guardUnit.post, 'coupling');
  assert.equal(guardUnit.targetCouplingIndex, 1);

  // Cripple the alongside rail-ship and verify boarding capture awards loot + prize car
  const railship = combat.enemies.find((e) => e.role === 'alongside')!;
  railship.destroyed = false;
  railship.fled = false;
  railship.boardedByPlayer = false;
  railship.lane = combat.playerLane === 0 ? 1 : combat.playerLane - 1;
  railship.relX = 0;
  railship.surrenderedOrCrippled = true;
  railship.crewCount = 1;
  for (const c of railship.cars) c.hp = Math.max(8, Math.min(c.hp, 12));

  assert.equal(canBoardEnemy(combat, railship.id).ok, true);
  let captured = false;
  for (let attempt = 0; attempt < 5 && !captured; attempt++) {
    captured = orderLaunchBoarding(state, railship.id, rng);
  }
  assert.equal(captured, true, 'Boarding a crippled rail-ship with guards should succeed');
  assert.equal(railship.boardedByPlayer, true);
  assert.ok(combat.lootCollected.prizeCars.length >= 1, 'Boarding should capture a prize car');
});

test('persistence round-trips full run state including stale chart intel', () => {
  const state = createNewRun(6060);
  const json = serializeRun(state);
  const restored = deserializeRun(json);
  assert.equal(restored.seed, state.seed);
  assert.equal(restored.day, state.day);
  assert.equal(restored.map.edges.length, state.map.edges.length);
  assert.deepEqual(restored.map.edges[0].intel, state.map.edges[0].intel);
  assert.deepEqual(restored.train.cars.map((c) => c.type), state.train.cars.map((c) => c.type));
});

test('headless multi-run simulation plays 8 complete voyages without errors', () => {
  for (let runIdx = 0; runIdx < 8; runIdx++) {
    const state = createNewRun(9000 + runIdx * 37);
    let safetySteps = 0;

    while (safetySteps < 140 && state.screen !== 'run_over' && state.stats.contractsCompleted < 2) {
      safetySteps++;

      if (state.screen === 'port') {
        const station = getStation(state.map, state.currentStationId);
        // Accept first compatible contract
        for (const ctr of [...station.contracts]) {
          if (state.activeContracts.length < 2) {
            acceptContract(state, ctr.id);
          }
        }
        const destId =
          state.activeContracts[0]?.destinationId ??
          state.map.stations.find((s) => s.id !== state.currentStationId)!.id;
        const route = planRouteToStation(state, destId, true);
        assert.ok(route && route.edgeIds.length > 0);
        const dep = departOnRoute(state, route.edgeIds);
        assert.equal(dep.ok, true);
      } else if (state.screen === 'travel') {
        const rng = makeRng(state);
        const res = advanceJourneyOneDay(state, rng);
        syncRng(state, rng);
        if (res.arrivedAtStation && state.activeJourney) {
          if (state.currentStationId === state.activeJourney.finalDestinationId) {
            settleArrivalAtStation(state);
          }
        }
      } else if (state.screen === 'encounter' && state.activeEncounter) {
        const usable = state.activeEncounter.choices.find((c) => !c.disabled) ?? state.activeEncounter.choices[0];
        resolveEncounterChoice(state, usable.id);
      } else if (state.screen === 'combat' && state.combat) {
        state.combat.paused = false;
        const rng = makeRng(state);
        for (let tick = 0; tick < 800 && state.combat.outcome === 'ongoing'; tick++) {
          stepCombat(state, 0.1, rng);
          // Board any crippled ship alongside!
          for (const en of state.combat.enemies) {
            if (!en.destroyed && !en.fled && getEnemyHpSummary(en).ratio <= 0.36 && canBoardEnemy(state.combat, en.id).ok) {
              orderLaunchBoarding(state, en.id, rng);
            }
          }
        }
        syncRng(state, rng);
        if (state.combat.outcome === 'ongoing') {
          state.combat.outcome = 'fled';
        }
        concludeCombat(state);
      } else if (state.screen === 'arrival') {
        while (state.pendingPrizeCars.length > 0) {
          claimPrizeCar(state, 0, true);
        }
        state.screen = 'port';
      }
    }

    assert.ok(state.day > 1, `Run ${runIdx} should advance days`);
  }
});

test('createCombatState places enemies across alongside, behind, and ahead roles', () => {
  const state = createNewRun(7777);
  const combat = createCombatState(
    state,
    ['raider_railship', 'light_chaser', 'blockade_gunboat'],
    'iron_canyon',
    'uphill',
  );
  const alongside = combat.enemies.find((e) => e.role === 'alongside')!;
  const chaser = combat.enemies.find((e) => e.role === 'chaser')!;
  const ahead = combat.enemies.find((e) => e.role === 'ahead')!;
  assert.ok(Math.abs(alongside.relX) < 40);
  assert.ok(chaser.relX < -80);
  assert.ok(ahead.relX > 80);
});
