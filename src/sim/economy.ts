import { COMMODITIES, SURVEY_BASE_COST } from '../data/world.ts';
import { findShortestPath, getEdgesForStation, getStation, refreshEdgeIntel } from './mapGen.ts';
import { SeededRng } from './rng.ts';
import type { CommodityType, Contract, FactionId, GameState, StationNode } from './types.ts';

let contractUidCounter = 1;

export function getReputationDiscount(rep: number): number {
  // rep -20..100 => -6% penalty to +18% discount
  return Math.max(-0.08, Math.min(0.18, rep * 0.002));
}

export function getBuyPrice(state: GameState, station: StationNode, item: CommodityType): number {
  const base = COMMODITIES[item].basePrice * station.priceMultipliers[item];
  const rep = state.reputation[station.faction] ?? 0;
  const discount = getReputationDiscount(rep);
  return Math.max(4, Math.round(base * (1 - discount)));
}

export function getSellPrice(state: GameState, station: StationNode, item: CommodityType): number {
  const buy = getBuyPrice(state, station, item);
  return Math.max(3, Math.round(buy * 0.68));
}

export function getSurveyCost(state: GameState, station: StationNode): number {
  const rep = state.reputation[station.faction] ?? 0;
  return Math.max(40, Math.round(SURVEY_BASE_COST * (1 - getReputationDiscount(rep))));
}

export function populateStationContracts(state: GameState, station: StationNode, rng: SeededRng): void {
  const others = state.map.stations.filter((s) => s.id !== station.id);
  const rep = state.reputation[station.faction] ?? 0;
  const repBonus = 1 + Math.max(0, rep) * 0.006;

  const contracts: Contract[] = [];

  // Special iconic Saltmarsh Run starter contract on Day 1 at Harrow Docks -> Fort Bastion!
  if (state.day === 1 && station.id === 'st_0') {
    const bastion = state.map.stations.find((s) => s.id === 'st_1');
    if (bastion) {
      contracts.push({
        id: `ctr_${contractUidCounter++}`,
        title: 'Munitions for Besieged Fort Bastion',
        kind: 'munitions',
        originId: station.id,
        destinationId: bastion.id,
        faction: bastion.faction,
        description:
          '20 crates of artillery munitions bound for Fort Bastion. High pay, but munitions draw raiders and can cook off if the boxcar takes heavy fire.',
        cargoUnits: 20,
        deliveredUnits: 20,
        volatileMunitions: true,
        rewardScrip: 1550,
        reputationReward: 16,
        deadlineDay: state.day + 9,
        acceptedDay: null,
        completed: false,
        failed: false,
      });
    }
  }

  // Also check if any connected or nearby bridge is currently downed -> offer a Bridge Repair / Escort contract!
  const downedBridgeEdge = state.map.edges.find((e) => e.truth.obstacle === 'downed_bridge');
  if (downedBridgeEdge && (station.id === downedBridgeEdge.from || station.id === downedBridgeEdge.to || rng.chance(0.4))) {
    const targetId =
      station.id === downedBridgeEdge.from
        ? downedBridgeEdge.to
        : downedBridgeEdge.from;
    const targetSt = getStation(state.map, targetId);
    contracts.push({
      id: `ctr_${contractUidCounter++}`,
      title: `Refugee Escort & Bridge Rebuild to ${targetSt.name}`,
      kind: 'bridge_repair',
      originId: station.id,
      destinationId: targetSt.id,
      faction: station.faction,
      description: `Escort 8 refugees across the downed trestle to ${targetSt.name}. Bring a Workshop Car, an Engineer, and 12 Iron & Timber to rebuild the span.`,
      cargoUnits: 8,
      deliveredUnits: 8,
      volatileMunitions: false,
      rewardScrip: Math.round(1350 * repBonus),
      reputationReward: 20,
      deadlineDay: state.day + 12,
      acceptedDay: null,
      requiresBridgeEdgeId: downedBridgeEdge.id,
      completed: false,
      failed: false,
    });
  }

  // Fill remaining slots up to 3-4 contracts
  const targetCount = 3 + (rep >= 25 ? 1 : 0);
  const shuffledTargets = rng.shuffle(others);

  for (const dest of shuffledTargets) {
    if (contracts.length >= targetCount) break;
    if (contracts.some((c) => c.destinationId === dest.id)) continue;
    const path = findShortestPath(state.map, station.id, dest.id);
    if (!path) continue;

    const kindRoll = rng.next();
    let kind: Contract['kind'] = 'freight';
    let title = `Iron Freight to ${dest.name}`;
    let cargoUnits = rng.int(10, 20);
    let volatileMunitions = false;
    let basePay = 460 + path.totalDays * 145 + cargoUnits * 14;
    let desc = `Haul ${cargoUnits} crates of machined rail-parts to ${dest.name}.`;

    if (kindRoll < 0.3) {
      kind = 'munitions';
      cargoUnits = rng.int(12, 20);
      volatileMunitions = true;
      title = `Shell Shipment to ${dest.name}`;
      basePay = 680 + path.totalDays * 185 + cargoUnits * 20;
      desc = `Haul ${cargoUnits} volatile munitions crates to ${dest.name}. Attracts raiders; boxcar hits can cook off crates.`;
    } else if (kindRoll < 0.6) {
      kind = 'passengers';
      cargoUnits = rng.int(6, 12);
      title = `Courier & Passengers to ${dest.name}`;
      basePay = 520 + path.totalDays * 155 + cargoUnits * 18;
      desc = `Transport ${cargoUnits} guild passengers safely to ${dest.name}. Requires Passenger Coach berths.`;
    } else if (kindRoll < 0.78) {
      kind = 'raider_hunt';
      cargoUnits = 0;
      title = `Patrol & Bounty Sweep toward ${dest.name}`;
      basePay = 620 + path.totalDays * 160;
      desc = `Run the contested rails to ${dest.name} and clear any corsair rail-ships blocking the corridor.`;
    }

    const deadlineBuffer = Math.max(4, Math.ceil(path.totalDays * 1.9) + 2);
    contracts.push({
      id: `ctr_${contractUidCounter++}`,
      title,
      kind,
      originId: station.id,
      destinationId: dest.id,
      faction: dest.faction,
      description: desc,
      cargoUnits,
      deliveredUnits: cargoUnits,
      volatileMunitions,
      rewardScrip: Math.round(basePay * repBonus),
      reputationReward: rng.int(8, 15),
      deadlineDay: state.day + deadlineBuffer,
      acceptedDay: null,
      completed: false,
      failed: false,
    });
  }

  station.contracts = contracts;
}

export function purchaseAreaSurvey(state: GameState, stationId: string): { ok: boolean; updatedCount: number; cost: number; reason?: string } {
  const station = getStation(state.map, stationId);
  const cost = getSurveyCost(state, station);
  if (state.scrip < cost) {
    return { ok: false, updatedCount: 0, cost, reason: `Need ${cost} scrip for a fresh survey.` };
  }

  // Refresh all edges within 2 hops of the current station
  const directEdges = getEdgesForStation(state.map, stationId);
  const neighborStations = new Set<string>([stationId]);
  for (const e of directEdges) {
    neighborStations.add(e.from);
    neighborStations.add(e.to);
  }

  let updated = 0;
  for (const edge of state.map.edges) {
    if (neighborStations.has(edge.from) || neighborStations.has(edge.to)) {
      refreshEdgeIntel(edge);
      updated++;
    }
  }

  state.scrip -= cost;
  state.log.unshift(
    `Day ${state.day}: Paid ${cost} scrip for a fresh rail survey around ${station.name} (${updated} lines updated).`,
  );
  return { ok: true, updatedCount: updated, cost };
}

export function adjustReputation(state: GameState, faction: FactionId, delta: number): void {
  const cur = state.reputation[faction] ?? 0;
  state.reputation[faction] = Math.max(-20, Math.min(100, cur + delta));
}
