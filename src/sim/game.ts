import { CAR_TEMPLATES } from '../data/cars.ts';
import { ENCOUNTER_WAVES } from '../data/enemies.ts';
import { createCombatState } from './combat.ts';
import { autoAssignCrewToTrain, awardCrewXp, createStarterCrew, restCrewInPort } from './crew.ts';
import {
  adjustReputation,
  getBuyPrice,
  getSellPrice,
  populateStationContracts,
  purchaseAreaSurvey,
} from './economy.ts';
import { findShortestPath, getOtherStationId, getStation, generateRailMap } from './mapGen.ts';
import { clearSavedRun, recordRunProgressToMeta, saveRunToStorage } from './persistence.ts';
import { SeededRng } from './rng.ts';
import {
  applyArmorUpgradeToCars,
  coupleCarFromYard,
  createStarterTrain,
  getTrainStats,
  getUpgradeNextLevel,
  makeCar,
  moveCarOrder,
  storeCarInYard,
  toggleGunCarArc,
} from './train.ts';
import type {
  ArrivalReport,
  CarType,
  CommodityType,
  GameState,
  UpgradeTrack,
} from './types.ts';

export function createNewRun(seed = Date.now() & 0xffffff, unlockIds: string[] = []): GameState {
  const rng = new SeededRng(seed);
  const hasWorkshopUnlock = unlockIds.includes('starter_workshop');
  const hasVetGunnerUnlock = unlockIds.includes('veteran_gunner');
  const hasFreshCharts = unlockIds.includes('fresh_charts');
  const hasSpikedRam = unlockIds.includes('spiked_cowcatcher');

  const train = createStarterTrain(hasSpikedRam, hasWorkshopUnlock);
  const crew = createStarterCrew(rng, hasVetGunnerUnlock);
  autoAssignCrewToTrain(crew, train.cars);

  const map = generateRailMap(seed, hasFreshCharts);

  const state: GameState = {
    version: 1,
    seed,
    rngState: rng.getState(),
    day: 1,
    screen: 'port',
    scrip: 820,
    supplies: {
      fuel: 42,
      food: 28,
      ammo: 34,
      materials: 14,
    },
    train,
    crew,
    map,
    currentStationId: 'st_0',
    reputation: {
      bastion_garrison: 5,
      saltmarsh_guild: 10,
      iron_syndicate: 0,
      free_railers: 5,
    },
    activeContracts: [],
    activeJourney: null,
    activeEncounter: null,
    combat: null,
    arrivalReport: null,
    pendingPrizeCars: [],
    log: [
      'Day 1: Anchored at Harrow Docks. Review contracts, inspect the stale rail chart, refit your consist, and steam out.',
    ],
    stats: {
      contractsCompleted: 0,
      battlesWon: 0,
      enemiesBoarded: 0,
      crewLost: 0,
      distanceDays: 0,
      scripEarned: 0,
    },
    runOverReason: null,
    selectedUnlockIds: [...unlockIds],
  };

  for (const st of state.map.stations) {
    populateStationContracts(state, st, rng);
  }
  state.rngState = rng.getState();
  return state;
}

export function createQuickSkirmishRun(seed = 4242): GameState {
  const state = createNewRun(seed, []);
  const wave = ENCOUNTER_WAVES[0]; // Saltmarsh Pincer: Raider rail-ship alongside + Light chaser behind
  state.train.cars = [
    makeCar('engine', 2, 'forward', 'sk_eng'),
    makeCar('gun', 2, 'broadside', 'sk_gun1'),
    makeCar('boxcar', 2, undefined, 'sk_box'),
    makeCar('gun', 2, 'broadside', 'sk_gun2'),
    makeCar('gun', 2, 'rear', 'sk_gun3'),
  ];
  state.train.cars[2].volatileCrates = 20;
  state.train.upgrades.boiler = 2;
  state.train.upgrades.armor = 2;
  state.train.upgrades.turretCalibre = 2;
  // 3 gunners for 4 turrets (exact Saltmarsh Run dilemma!)
  const rng = new SeededRng(seed + 7);
  state.crew = createStarterCrew(rng, true);
  autoAssignCrewToTrain(state.crew, state.train.cars);
  state.supplies.ammo = 60;
  state.combat = createCombatState(state, wave.enemyIds, 'badlands', 'flat', true);
  state.screen = 'combat';
  return state;
}

export function makeRng(state: GameState): SeededRng {
  const rng = new SeededRng(state.seed);
  rng.setState(state.rngState);
  return rng;
}

export function syncRng(state: GameState, rng: SeededRng): void {
  state.rngState = rng.getState();
}

// --- Port Actions ---

export function buySupply(state: GameState, item: CommodityType, amount: number): { ok: boolean; reason?: string } {
  const station = getStation(state.map, state.currentStationId);
  const stats = getTrainStats(state.train);
  const price = getBuyPrice(state, station, item);
  const qty = Math.min(amount, station.marketStock[item]);
  if (qty <= 0) return { ok: false, reason: 'Out of stock at this port.' };

  let cap = 999;
  if (item === 'fuel') cap = stats.fuelCapacity;
  if (item === 'ammo') cap = stats.ammoCapacity;
  const headroom = Math.max(0, cap - state.supplies[item]);
  const actualQty = Math.min(qty, headroom);
  if (actualQty <= 0) return { ok: false, reason: `${item.toUpperCase()} storage is full.` };

  const totalCost = actualQty * price;
  if (state.scrip < totalCost) return { ok: false, reason: `Need ${totalCost} scrip.` };

  state.scrip -= totalCost;
  state.supplies[item] += actualQty;
  station.marketStock[item] -= actualQty;
  saveRunToStorage(state);
  return { ok: true };
}

export function sellSupply(state: GameState, item: CommodityType, amount: number): { ok: boolean; reason?: string } {
  const station = getStation(state.map, state.currentStationId);
  const qty = Math.min(amount, state.supplies[item]);
  if (qty <= 0) return { ok: false, reason: 'None to sell.' };

  const price = getSellPrice(state, station, item);
  state.supplies[item] -= qty;
  station.marketStock[item] += qty;
  state.scrip += qty * price;
  saveRunToStorage(state);
  return { ok: true };
}

export function buyCarInPort(state: GameState, carType: CarType): { ok: boolean; reason?: string } {
  const tpl = CAR_TEMPLATES[carType];
  if (state.scrip < tpl.cost) {
    return { ok: false, reason: `Need ${tpl.cost} scrip to buy ${tpl.name}.` };
  }
  const stats = getTrainStats(state.train);
  const car = makeCar(carType, state.train.upgrades.armor);
  state.scrip -= tpl.cost;

  if (stats.totalWeight + car.weight <= stats.pullingPower) {
    state.train.cars.push(car);
    autoAssignCrewToTrain(state.crew, state.train.cars);
    state.log.unshift(`Day ${state.day}: Bought & coupled ${tpl.name} (${tpl.weight}t) for ${tpl.cost} scrip.`);
  } else {
    state.train.yardCars.push(car);
    state.log.unshift(
      `Day ${state.day}: Bought ${tpl.name} for ${tpl.cost} scrip (stored in Yard — overweight by ${stats.totalWeight + car.weight - stats.pullingPower}t).`,
    );
  }
  saveRunToStorage(state);
  return { ok: true };
}

export function sellCarInPort(state: GameState, carId: string, fromYard: boolean): { ok: boolean; reason?: string } {
  const list = fromYard ? state.train.yardCars : state.train.cars;
  const idx = list.findIndex((c) => c.id === carId);
  if (idx < 0 || (!fromYard && idx === 0)) {
    return { ok: false, reason: 'Cannot sell the locomotive.' };
  }
  const [car] = list.splice(idx, 1);
  const value = CAR_TEMPLATES[car.type].sellValue;
  state.scrip += value;
  autoAssignCrewToTrain(state.crew, state.train.cars);
  state.log.unshift(`Day ${state.day}: Sold ${car.name} for ${value} scrip.`);
  saveRunToStorage(state);
  return { ok: true };
}

export function refitStoreInYard(state: GameState, carId: string): boolean {
  const res = storeCarInYard(state.train, carId);
  if (res) {
    autoAssignCrewToTrain(state.crew, state.train.cars);
    saveRunToStorage(state);
    return true;
  }
  return false;
}

export function refitCoupleFromYard(state: GameState, carId: string): { ok: boolean; reason?: string } {
  const res = coupleCarFromYard(state.train, carId);
  if (res.ok) {
    autoAssignCrewToTrain(state.crew, state.train.cars);
    saveRunToStorage(state);
  }
  return res;
}

export function refitReorderCar(state: GameState, carId: string, dir: -1 | 1): boolean {
  const ok = moveCarOrder(state.train, carId, dir);
  if (ok) saveRunToStorage(state);
  return ok;
}

export function refitToggleGunArc(state: GameState, carId: string): boolean {
  const ok = toggleGunCarArc(state.train, carId);
  if (ok) saveRunToStorage(state);
  return ok;
}

export function upgradeEngineTrack(state: GameState, track: UpgradeTrack): { ok: boolean; reason?: string } {
  const next = getUpgradeNextLevel(state.train, track);
  if (!next) return { ok: false, reason: 'Already at maximum level.' };
  if (state.scrip < next.cost) return { ok: false, reason: `Need ${next.cost} scrip.` };
  if (state.supplies.materials < next.materialsCost) {
    return { ok: false, reason: `Need ${next.materialsCost} Iron & Timber.` };
  }

  state.scrip -= next.cost;
  state.supplies.materials -= next.materialsCost;
  state.train.upgrades[track] = next.level;
  if (track === 'armor') {
    applyArmorUpgradeToCars(state.train);
  }
  state.log.unshift(`Day ${state.day}: Upgraded ${track} to ${next.name}!`);
  saveRunToStorage(state);
  return { ok: true };
}

export function repairTrainInPort(state: GameState): { ok: boolean; repairedHp: number; cost: number; reason?: string } {
  let missing = 0;
  for (const c of state.train.cars) {
    missing += Math.max(0, c.maxHp - c.hp);
  }
  if (missing <= 0) return { ok: false, repairedHp: 0, cost: 0, reason: 'Train hull is already at 100%.' };
  const cost = Math.max(15, Math.round(missing * 1.4));
  if (state.scrip < cost) {
    return { ok: false, repairedHp: 0, cost, reason: `Need ${cost} scrip for full hull repair.` };
  }
  state.scrip -= cost;
  for (const c of state.train.cars) {
    c.hp = c.maxHp;
    c.fireIntensity = 0;
  }
  state.log.unshift(`Day ${state.day}: Dockyard repaired ${missing} hull integrity for ${cost} scrip.`);
  saveRunToStorage(state);
  return { ok: true, repairedHp: missing, cost };
}

export function hireCrewInPort(state: GameState, crewId: string): { ok: boolean; reason?: string } {
  const station = getStation(state.map, state.currentStationId);
  const stats = getTrainStats(state.train);
  const livingCount = state.crew.filter((c) => c.alive).length;
  if (livingCount >= stats.crewCapacity) {
    return {
      ok: false,
      reason: `Crew berths full (${livingCount}/${stats.crewCapacity}). Couple a Barracks Car to expand.`,
    };
  }
  const idx = station.hiringPool.findIndex((c) => c.id === crewId);
  if (idx < 0) return { ok: false, reason: 'Recruit no longer available.' };
  const recruit = station.hiringPool[idx];
  if (state.scrip < recruit.hireCost) {
    return { ok: false, reason: `Need ${recruit.hireCost} scrip to sign ${recruit.name}.` };
  }
  state.scrip -= recruit.hireCost;
  station.hiringPool.splice(idx, 1);
  state.crew.push(recruit);
  autoAssignCrewToTrain(state.crew, state.train.cars);
  state.log.unshift(`Day ${state.day}: Hired ${recruit.name} (${recruit.role}) for ${recruit.hireCost} scrip.`);
  saveRunToStorage(state);
  return { ok: true };
}

export function restInPortAction(state: GameState): void {
  state.day += 1;
  const hasBarracks = state.train.cars.some((c) => c.type === 'barracks');
  restCrewInPort(state.crew, hasBarracks);
  state.log.unshift(`Day ${state.day}: Crew rested in port (morale & health restored).`);
  saveRunToStorage(state);
}

export function acceptContract(state: GameState, contractId: string): { ok: boolean; reason?: string } {
  const station = getStation(state.map, state.currentStationId);
  const idx = station.contracts.findIndex((c) => c.id === contractId);
  if (idx < 0) return { ok: false, reason: 'Contract not found.' };
  if (state.activeContracts.length >= 3) {
    return { ok: false, reason: 'Maximum 3 active contracts at once.' };
  }

  const ctr = station.contracts[idx];
  const stats = getTrainStats(state.train);

  const usedCargo = state.activeContracts
    .filter((c) => c.kind === 'freight' || c.kind === 'munitions')
    .reduce((s, c) => s + c.cargoUnits, 0);
  const usedPax = state.activeContracts
    .filter((c) => c.kind === 'passengers' || c.kind === 'bridge_repair')
    .reduce((s, c) => s + c.cargoUnits, 0);

  if ((ctr.kind === 'freight' || ctr.kind === 'munitions') && usedCargo + ctr.cargoUnits > stats.cargoCapacity) {
    return {
      ok: false,
      reason: `Need ${ctr.cargoUnits} cargo space (${stats.cargoCapacity - usedCargo} free). Couple a Boxcar.`,
    };
  }
  if ((ctr.kind === 'passengers' || ctr.kind === 'bridge_repair') && usedPax + ctr.cargoUnits > stats.passengerCapacity) {
    return {
      ok: false,
      reason: `Need ${ctr.cargoUnits} passenger berths (${stats.passengerCapacity - usedPax} free). Couple a Passenger Coach.`,
    };
  }

  station.contracts.splice(idx, 1);
  ctr.acceptedDay = state.day;
  state.activeContracts.push(ctr);
  state.log.unshift(
    `Day ${state.day}: Accepted "${ctr.title}" (${ctr.rewardScrip} scrip, due Day ${ctr.deadlineDay}).`,
  );
  saveRunToStorage(state);
  return { ok: true };
}

export function buySurveyAction(state: GameState) {
  const res = purchaseAreaSurvey(state, state.currentStationId);
  if (res.ok) saveRunToStorage(state);
  return res;
}

// --- Journey & Encounter Resolution ---

export function departOnRoute(state: GameState, edgeIds: string[]): { ok: boolean; reason?: string } {
  if (edgeIds.length === 0) return { ok: false, reason: 'Select a destination station first.' };
  const stats = getTrainStats(state.train);
  if (stats.overweightBy > 0) {
    return {
      ok: false,
      reason: `Train is ${stats.overweightBy}t over pulling power! Store a car in the yard or upgrade the Boiler.`,
    };
  }
  if (state.crew.every((c) => !c.alive)) {
    return { ok: false, reason: 'No living crew aboard.' };
  }

  const firstEdge = state.map.edges.find((e) => e.id === edgeIds[0]);
  if (!firstEdge) return { ok: false, reason: 'Invalid route edge.' };
  const firstTarget = getOtherStationId(firstEdge, state.currentStationId);

  // Compute final destination along edge chain
  let cursor = state.currentStationId;
  for (const eid of edgeIds) {
    const e = state.map.edges.find((x) => x.id === eid);
    if (!e) return { ok: false, reason: 'Broken route.' };
    cursor = getOtherStationId(e, cursor);
  }

  state.activeJourney = {
    edgeIds: [...edgeIds],
    currentEdgeIndex: 0,
    daysElapsedOnEdge: 0,
    totalDaysOnEdge: firstEdge.distanceDays,
    originStationId: state.currentStationId,
    targetStationId: firstTarget,
    finalDestinationId: cursor,
    completedEventsOnEdge: false,
  };
  state.screen = 'travel';
  state.log.unshift(
    `Day ${state.day}: Departed ${getStation(state.map, state.currentStationId).name} bound for ${getStation(state.map, cursor).name}.`,
  );
  saveRunToStorage(state);
  return { ok: true };
}

export function resolveEncounterChoice(state: GameState, choiceId: string): { message: string } {
  const enc = state.activeEncounter;
  const journey = state.activeJourney;
  if (!enc || !journey) return { message: 'No active encounter.' };

  const edge = state.map.edges.find((e) => e.id === enc.edgeId)!;
  const stats = getTrainStats(state.train);
  const rng = makeRng(state);
  let message = '';

  if (choiceId === 'turn_back') {
    state.day += 1;
    state.supplies.fuel = Math.max(0, state.supplies.fuel - Math.max(2, Math.floor(stats.fuelPerDay * 0.7)));
    state.activeEncounter = null;
    state.activeJourney = null;
    state.screen = 'map';
    message = `Reversed back to ${getStation(state.map, state.currentStationId).name} to chart a detour.`;
    state.log.unshift(`Day ${state.day}: ${message}`);
    syncRng(state, rng);
    saveRunToStorage(state);
    return { message };
  }

  if (choiceId === 'ram_blockade') {
    const canRam = stats.cowcatcherRating >= enc.strength;
    const dmg = canRam
      ? Math.max(4, enc.strength * 9 - (stats.cowcatcherRating - 1) * 4)
      : enc.strength * 14 + 14;
    state.train.cars[0].hp = Math.max(1, state.train.cars[0].hp - dmg);
    edge.truth.obstacle = 'none';
    edge.intel.obstacle = 'none';
    state.activeEncounter = null;
    state.screen = 'travel';
    message = canRam
      ? `Cowcatcher smashed the strength-${enc.strength} blockade at speed! Lost ${dmg} engine hull.`
      : `Brutal impact! Forced past the barricade but lost ${dmg} engine hull.`;
  } else if (choiceId === 'clear_blockade') {
    const laborers = state.crew.filter((c) => c.alive && c.role === 'laborer').length;
    const matCost = 2 + enc.strength * 2;
    const days = laborers > 0 ? 1 : 2;
    state.supplies.materials = Math.max(0, state.supplies.materials - matCost);
    state.day += days;
    for (const c of state.crew.filter((m) => m.alive)) {
      c.fatigue = Math.min(100, c.fatigue + 10);
    }
    edge.truth.obstacle = 'none';
    edge.intel.obstacle = 'none';
    state.activeEncounter = null;
    state.screen = 'travel';
    message = `Crew dismantled the blockade safely in ${days}d using ${matCost} materials.`;
  } else if (choiceId === 'repair_track') {
    const laborers = state.crew.filter((c) => c.alive && c.role === 'laborer').length;
    const matCost = Math.max(2, enc.strength * 3 - (laborers > 0 ? 1 : 0));
    state.supplies.materials = Math.max(0, state.supplies.materials - matCost);
    state.day += 1;
    edge.truth.obstacle = 'none';
    edge.intel.obstacle = 'none';
    state.activeEncounter = null;
    state.screen = 'travel';
    message = `Spiked & patched the buckled rails (${matCost} materials). Line is now clear.`;
  } else if (choiceId === 'crawl_track') {
    state.day += 1;
    const dmg = enc.strength * 8;
    for (const c of state.train.cars.slice(0, 2)) {
      c.hp = Math.max(1, c.hp - Math.round(dmg * 0.6));
    }
    state.activeEncounter = null;
    state.screen = 'travel';
    message = `Crawled across the buckled line (+1 day, ~${dmg} undercarriage hull damage).`;
  } else if (choiceId === 'rebuild_bridge') {
    const matCost = 10 + enc.strength * 3;
    state.supplies.materials = Math.max(0, state.supplies.materials - matCost);
    state.day += 2;
    edge.truth.obstacle = 'none';
    edge.intel.obstacle = 'none';
    adjustReputation(state, 'saltmarsh_guild', 12);
    state.activeEncounter = null;
    state.screen = 'travel';
    message = `Workshop crane & Engineer rebuilt the collapsed trestle (${matCost} materials, +12 Saltmarsh Guild rep)!`;
  } else if (choiceId === 'pay_toll') {
    const tollCost = Math.round(180 + enc.strength * 110);
    state.scrip = Math.max(0, state.scrip - tollCost);
    state.activeEncounter = null;
    state.screen = 'travel';
    message = `Paid ${tollCost} scrip toll to the raiders and steamed past unharmed.`;
  } else if (choiceId === 'burn_steam_evade') {
    state.supplies.fuel = Math.max(0, state.supplies.fuel - 8);
    const evadeChance = stats.gradePower >= 1.05 ? 0.72 : 0.42;
    if (rng.chance(evadeChance)) {
      state.activeEncounter = null;
      state.screen = 'travel';
      message = 'Pushed the boiler red-hot and outran the raiders before they closed parallel range!';
    } else {
      const enemies = enc.enemyIds ?? ['raider_railship'];
      state.combat = createCombatState(state, enemies, edge.biome, edge.grade, false);
      state.activeEncounter = null;
      state.screen = 'combat';
      message = 'Failed to shake them! Raiders pulled alongside — BATTLE STATIONS!';
    }
  } else if (choiceId === 'battle_stations') {
    const enemies = enc.enemyIds ?? ['raider_railship', 'light_chaser'];
    state.combat = createCombatState(state, enemies, edge.biome, edge.grade, false);
    state.activeEncounter = null;
    state.screen = 'combat';
    message = 'Battle stations sounded! Dropping into real-time rail combat.';
  }

  if (message) state.log.unshift(`Day ${state.day}: ${message}`);
  syncRng(state, rng);
  saveRunToStorage(state);
  return { message };
}

export function concludeCombat(state: GameState): void {
  const combat = state.combat;
  if (!combat) return;

  if (combat.outcome === 'defeat') {
    if (!combat.skirmishOnly) {
      recordRunProgressToMeta({ runs: 1 });
      clearSavedRun();
    }
    state.screen = 'run_over';
    return;
  }

  // Apply combat loot & awards
  const stats = getTrainStats(state.train);
  state.scrip += combat.lootCollected.scrip;
  state.stats.scripEarned += combat.lootCollected.scrip;
  state.supplies.ammo = Math.min(stats.ammoCapacity, state.supplies.ammo + combat.lootCollected.ammo);
  state.supplies.fuel = Math.min(stats.fuelCapacity, state.supplies.fuel + combat.lootCollected.fuel);
  state.supplies.materials += combat.lootCollected.materials;

  // Remove wrecked non-engine cars permanently (losing a car hurts!)
  const wrecked = state.train.cars.filter((c, i) => i > 0 && c.hp <= 0);
  if (wrecked.length > 0) {
    state.train.cars = state.train.cars.filter((c, i) => i === 0 || c.hp > 0);
    state.log.unshift(
      `Day ${state.day}: Uncoupled wrecked car(s): ${wrecked.map((c) => c.name).join(', ')}.`,
    );
  }
  for (const c of state.train.cars) c.fireIntensity = 0;

  if (combat.lootCollected.prizeCars.length > 0) {
    state.pendingPrizeCars.push(...combat.lootCollected.prizeCars);
  }

  if (combat.outcome === 'victory') {
    state.stats.battlesWon += 1;
    if (!combat.skirmishOnly) {
      recordRunProgressToMeta({ battles: 1 });
    }
    const promos = awardCrewXp(state.crew, 55);
    for (const p of promos) state.log.unshift(`Day ${state.day}: ${p}`);
    for (const c of state.crew.filter((m) => m.alive)) {
      c.morale = Math.min(100, c.morale + 6);
    }
  }

  autoAssignCrewToTrain(state.crew, state.train.cars);

  if (combat.skirmishOnly) {
    state.combat = null;
    state.screen = 'title';
    return;
  }

  state.combat = null;
  // Continue journey to destination station
  state.screen = 'travel';
  saveRunToStorage(state);
}

export function settleArrivalAtStation(state: GameState): ArrivalReport {
  const station = getStation(state.map, state.currentStationId);
  const rng = makeRng(state);
  const settlements: ArrivalReport['contractSettlements'] = [];
  const remainingContracts = [];

  for (const ctr of state.activeContracts) {
    if (ctr.destinationId !== station.id) {
      if (state.day > ctr.deadlineDay) {
        ctr.failed = true;
        adjustReputation(state, ctr.faction, -8);
        settlements.push({
          title: ctr.title,
          status: 'failed',
          deliveredUnits: 0,
          expectedUnits: ctr.cargoUnits,
          scripEarned: 0,
          repDelta: -8,
        });
      } else {
        remainingContracts.push(ctr);
      }
      continue;
    }

    // Arrived at contract destination!
    const onTime = state.day <= ctr.deadlineDay;
    const deliveryRatio =
      ctr.cargoUnits > 0 ? ctr.deliveredUnits / ctr.cargoUnits : 1;
    const latePenalty = onTime ? 1.0 : 0.55;
    const payout = Math.round(ctr.rewardScrip * deliveryRatio * latePenalty);
    const repGain = onTime
      ? Math.max(2, Math.round(ctr.reputationReward * deliveryRatio))
      : Math.max(-4, Math.round(ctr.reputationReward * 0.25));

    state.scrip += payout;
    state.stats.scripEarned += payout;
    state.stats.contractsCompleted += 1;
    adjustReputation(state, ctr.faction, repGain);
    recordRunProgressToMeta({ contracts: 1 });

    const promos = awardCrewXp(state.crew, 45);
    for (const p of promos) state.log.unshift(`Day ${state.day}: ${p}`);

    const status = !onTime
      ? 'late'
      : deliveryRatio < 1
        ? 'partial'
        : 'delivered';
    settlements.push({
      title: ctr.title,
      status,
      deliveredUnits: ctr.deliveredUnits,
      expectedUnits: ctr.cargoUnits,
      scripEarned: payout,
      repDelta: repGain,
    });

    state.log.unshift(
      `Day ${state.day}: Delivered "${ctr.title}" at ${station.name} (${status}) for +${payout} scrip & +${repGain} rep.`,
    );
  }

  state.activeContracts = remainingContracts;

  // Refresh contracts & restock market at arrived station
  populateStationContracts(state, station, rng);
  station.marketStock.fuel = Math.min(95, station.marketStock.fuel + 18);
  station.marketStock.food = Math.min(80, station.marketStock.food + 16);
  station.marketStock.ammo = Math.min(75, station.marketStock.ammo + 15);
  station.marketStock.materials = Math.min(55, station.marketStock.materials + 10);

  const report: ArrivalReport = {
    stationId: station.id,
    stationName: station.name,
    contractSettlements: settlements,
    prizeCarsAvailable: [...state.pendingPrizeCars],
    travelLog: state.log.slice(0, 8),
  };

  // Auto-move claimed prize cars into yard (or couple if weight allows) when player claims them
  state.arrivalReport = report;
  state.activeJourney = null;
  state.screen = settlements.length > 0 || state.pendingPrizeCars.length > 0 ? 'arrival' : 'port';
  syncRng(state, rng);
  saveRunToStorage(state);
  return report;
}

export function claimPrizeCar(state: GameState, index: number, sellImmediately: boolean): void {
  if (index < 0 || index >= state.pendingPrizeCars.length) return;
  const [carType] = state.pendingPrizeCars.splice(index, 1);
  if (state.arrivalReport) {
    state.arrivalReport.prizeCarsAvailable = [...state.pendingPrizeCars];
  }
  const tpl = CAR_TEMPLATES[carType];
  if (sellImmediately) {
    state.scrip += tpl.sellValue;
    state.log.unshift(`Day ${state.day}: Auctioned captured ${tpl.name} for ${tpl.sellValue} scrip.`);
  } else {
    const car = makeCar(carType, state.train.upgrades.armor);
    const stats = getTrainStats(state.train);
    if (stats.totalWeight + car.weight <= stats.pullingPower) {
      state.train.cars.push(car);
      state.log.unshift(`Day ${state.day}: Coupled captured ${tpl.name} directly onto your consist!`);
    } else {
      state.train.yardCars.push(car);
      state.log.unshift(`Day ${state.day}: Stored captured ${tpl.name} in the depot yard (over pulling cap).`);
    }
    autoAssignCrewToTrain(state.crew, state.train.cars);
  }
  saveRunToStorage(state);
}

export function planRouteToStation(state: GameState, targetStationId: string, avoidDowned = true) {
  return findShortestPath(state.map, state.currentStationId, targetStationId, avoidDowned);
}
