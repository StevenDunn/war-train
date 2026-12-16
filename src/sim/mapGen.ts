import { BUYABLE_CAR_TYPES } from '../data/cars.ts';
import { BIOMES, STATION_NAMES } from '../data/world.ts';
import { generateCrewMember } from './crew.ts';
import { SeededRng } from './rng.ts';
import type {
  BiomeType,
  CarType,
  CommodityType,
  ObstacleType,
  RailEdge,
  RailMap,
  StationNode,
  TrackGrade,
} from './types.ts';

function dist(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * Generates a procedural rail network using stratified point scatter + Prim's MST
 * + controlled extra loops so players always weigh short/risky vs long/safe routes.
 */
export function generateRailMap(seed: number, freshChartUnlock = false): RailMap {
  const rng = new SeededRng(seed);
  const count = STATION_NAMES.length; // 11 stations

  // Stratified grid slots across 1000 x 640 chart space for clean, non-overlapping cartography
  const slots: Array<{ x: number; y: number }> = [
    { x: 115, y: 325 }, // 0: Harrow Docks (western port start)
    { x: 565, y: 275 }, // 1: Fort Bastion (central-east fortress)
    { x: 325, y: 205 }, // 2: Deadman's Crossing (short risky northern pass)
    { x: 350, y: 455 }, // 3: Saltmarsh Depot (longer southern bridge line)
    { x: 765, y: 155 }, // 4: Cinderforge
    { x: 195, y: 525 }, // 5: Redwater Siding
    { x: 540, y: 110 }, // 6: Vulture's Rest
    { x: 615, y: 485 }, // 7: Whitecrust Junction
    { x: 865, y: 340 }, // 8: Garrison Nine
    { x: 815, y: 525 }, // 9: Siltbank Halt
    { x: 900, y: 165 }, // 10: Ironhead Terminal
  ];

  const stations: StationNode[] = STATION_NAMES.slice(0, count).map((info, i) => {
    const slot = slots[i];
    const jx = i === 0 ? 0 : rng.int(-26, 26);
    const jy = i === 0 ? 0 : rng.int(-24, 24);
    const x = Math.max(70, Math.min(930, slot.x + jx));
    const y = Math.max(70, Math.min(570, slot.y + jy));

    const priceMultipliers: Record<CommodityType, number> = {
      fuel: Number(rng.float(0.78, 1.32).toFixed(2)),
      food: Number(rng.float(0.78, 1.3).toFixed(2)),
      ammo: Number(rng.float(0.8, 1.38).toFixed(2)),
      materials: Number(rng.float(0.8, 1.35).toFixed(2)),
    };

    // Faction & biome economic flavors
    if (info.faction === 'iron_syndicate') {
      priceMultipliers.fuel = Number((priceMultipliers.fuel * 0.85).toFixed(2));
      priceMultipliers.materials = Number((priceMultipliers.materials * 0.88).toFixed(2));
    } else if (info.faction === 'bastion_garrison') {
      priceMultipliers.ammo = Number((priceMultipliers.ammo * 1.15).toFixed(2));
    } else if (info.faction === 'saltmarsh_guild') {
      priceMultipliers.food = Number((priceMultipliers.food * 0.88).toFixed(2));
    }

    const poolSize = info.size === 'fortress' ? 4 : info.size === 'port' ? 4 : 3;
    const hiringPool = Array.from({ length: poolSize }, () => {
      const rank = info.size === 'fortress' && rng.chance(0.45) ? 2 : 1;
      return generateCrewMember(rng, undefined, rank);
    });
    // Ensure Harrow Docks always has at least one gunner & one guard ready to hire
    if (i === 0) {
      hiringPool[0] = generateCrewMember(rng, 'gunner', 1);
      hiringPool[1] = generateCrewMember(rng, 'guard', 1);
      hiringPool[2] = generateCrewMember(rng, 'engineer', 1);
    }

    const availableCars: CarType[] =
      i === 0
        ? ['gun', 'boxcar', 'workshop', 'tanker', 'barracks', 'armory', 'passenger']
        : rng.shuffle(BUYABLE_CAR_TYPES).slice(0, info.size === 'outpost' ? 3 : 5);

    return {
      id: `st_${i}`,
      name: info.name,
      x,
      y,
      biome: info.biome,
      faction: info.faction,
      size: info.size,
      description: info.description,
      priceMultipliers,
      hiringPool,
      marketStock: {
        fuel: rng.int(45, 95),
        food: rng.int(35, 80),
        ammo: rng.int(30, 75),
        materials: rng.int(22, 55),
      },
      availableCars,
      contracts: [],
      lastVisitedDay: i === 0 ? 1 : null,
    };
  });

  // Build sparse connected graph: Prim's MST + extra tactical loops
  const edgePairs: Array<[number, number]> = [];
  const edgeSet = new Set<string>();
  const addPair = (a: number, b: number) => {
    const key = a < b ? `${a}-${b}` : `${b}-${a}`;
    if (edgeSet.has(key) || a === b) return false;
    edgeSet.add(key);
    edgePairs.push([a, b]);
    return true;
  };

  // Guarantee the iconic Saltmarsh Run routes exist near Harrow Docks (0):
  // Short line: Harrow Docks (0) -> Deadman's Crossing (2) -> Fort Bastion (1)
  // Long bridge line: Harrow Docks (0) -> Saltmarsh Depot (3) -> Fort Bastion (1)
  addPair(0, 2);
  addPair(2, 1);
  addPair(0, 3);
  addPair(3, 1);

  const visited = new Set<number>([0, 1, 2, 3]);
  while (visited.size < stations.length) {
    let bestA = -1;
    let bestB = -1;
    let bestD = Infinity;
    for (const a of visited) {
      for (let b = 0; b < stations.length; b++) {
        if (visited.has(b)) continue;
        const d = dist(stations[a], stations[b]);
        if (d < bestD) {
          bestD = d;
          bestA = a;
          bestB = b;
        }
      }
    }
    if (bestA >= 0 && bestB >= 0) {
      addPair(bestA, bestB);
      visited.add(bestB);
    } else {
      break;
    }
  }

  // Add 5 extra short-ish cross-links for strategic loops
  const candidates: Array<{ a: number; b: number; d: number }> = [];
  for (let a = 0; a < stations.length; a++) {
    for (let b = a + 1; b < stations.length; b++) {
      const key = `${a}-${b}`;
      if (edgeSet.has(key)) continue;
      const d = dist(stations[a], stations[b]);
      if (d < 340) candidates.push({ a, b, d });
    }
  }
  candidates.sort((x, y) => x.d - y.d);
  let loopsAdded = 0;
  for (const cand of candidates) {
    if (loopsAdded >= 5) break;
    if (addPair(cand.a, cand.b)) loopsAdded++;
  }

  // Construct edges with terrain routing, bridges, truth, and stale chart intel
  const edges: RailEdge[] = edgePairs.map(([aIdx, bIdx], idx) => {
    const a = stations[aIdx];
    const b = stations[bIdx];
    const d = dist(a, b);
    const distanceDays = Math.max(1, Math.min(5, Math.round(d / 95)));
    const biome: BiomeType = rng.chance(0.5) ? a.biome : b.biome;
    const hasBridge =
      biome === 'drowned_valley' ||
      (aIdx === 3 && bIdx === 1) ||
      (aIdx === 0 && bIdx === 3) ||
      rng.chance(0.22);

    const grade: TrackGrade =
      biome === 'iron_canyon'
        ? rng.pick(['uphill', 'uphill', 'downhill'])
        : biome === 'salt_flats'
          ? 'flat'
          : rng.pick(['flat', 'uphill', 'downhill']);

    const raiderBase = BIOMES[biome].raiderBaseline;
    const trueRaiderRisk = Number(
      Math.max(0.1, Math.min(0.85, raiderBase + rng.float(-0.12, 0.22))).toFixed(2),
    );

    let trueObstacle: ObstacleType = 'none';
    let trueStrength = 1;
    const roll = rng.next();
    if (aIdx === 3 && bIdx === 1) {
      // Iconic Saltmarsh bridge starts downed!
      trueObstacle = 'downed_bridge';
      trueStrength = 2;
    } else if (aIdx === 0 && bIdx === 2) {
      // Iconic Deadman's Crossing line has a blockade that isn't on the stale chart yet!
      trueObstacle = 'blockade';
      trueStrength = 2;
    } else if (hasBridge && roll < 0.28) {
      trueObstacle = 'downed_bridge';
      trueStrength = rng.int(1, 2);
    } else if (roll < 0.48) {
      trueObstacle = 'blockade';
      trueStrength = rng.int(1, 3);
    } else if (roll < 0.66) {
      trueObstacle = 'damaged_track';
      trueStrength = rng.int(1, 3);
    }

    // Stale intelligence: 7..56 days old, often out of date!
    const nearStart = aIdx === 0 || bIdx === 0;
    const isFreshFromUnlock = freshChartUnlock && (nearStart || aIdx === 2 || aIdx === 3);
    const ageDays = isFreshFromUnlock ? 0 : rng.int(10, 56);

    let intelObstacle: ObstacleType = trueObstacle;
    let intelStrength = trueStrength;
    let intelRaiderRisk = trueRaiderRisk;

    if (!isFreshFromUnlock) {
      if (aIdx === 0 && bIdx === 2) {
        // Stale chart says Deadman's Crossing is clear, hiding the new blockade!
        intelObstacle = 'none';
        intelStrength = 1;
      } else if (rng.chance(0.45)) {
        intelObstacle = rng.pick<ObstacleType>(['none', 'none', 'blockade', 'damaged_track', hasBridge ? 'downed_bridge' : 'none']);
        intelStrength = rng.int(1, 2);
      }
      intelRaiderRisk = Number(
        Math.max(0.1, Math.min(0.85, trueRaiderRisk + rng.float(-0.2, 0.15))).toFixed(2),
      );
    }

    // Smooth curved midpoint for rail spline rendering
    const midX = (a.x + b.x) / 2;
    const midY = (a.y + b.y) / 2;
    const nx = -(b.y - a.y) / Math.max(1, d);
    const ny = (b.x - a.x) / Math.max(1, d);
    const curve = rng.float(-28, 28);

    return {
      id: `edge_${idx}`,
      from: a.id,
      to: b.id,
      distanceDays,
      hasBridge,
      biome,
      grade,
      truth: {
        obstacle: trueObstacle,
        obstacleStrength: trueStrength,
        raiderRisk: trueRaiderRisk,
      },
      intel: {
        obstacle: intelObstacle,
        obstacleStrength: intelStrength,
        raiderRisk: intelRaiderRisk,
        ageDays,
        surveyed: isFreshFromUnlock,
      },
      controlPoints: [{ x: Math.round(midX + nx * curve), y: Math.round(midY + ny * curve) }],
    };
  });

  return { seed, stations, edges };
}

export function getStation(map: RailMap, id: string): StationNode {
  const st = map.stations.find((s) => s.id === id);
  if (!st) throw new Error(`Unknown station: ${id}`);
  return st;
}

export function getEdgesForStation(map: RailMap, stationId: string): RailEdge[] {
  return map.edges.filter((e) => e.from === stationId || e.to === stationId);
}

export function getOtherStationId(edge: RailEdge, stationId: string): string {
  return edge.from === stationId ? edge.to : edge.from;
}

/**
 * Shortest-day pathfinder on the rail graph (Dijkstra).
 */
export function findShortestPath(
  map: RailMap,
  fromId: string,
  toId: string,
  avoidDownedIntel = false,
): { edgeIds: string[]; totalDays: number } | null {
  if (fromId === toId) return { edgeIds: [], totalDays: 0 };

  const bestCost = new Map<string, number>([[fromId, 0]]);
  const prevEdge = new Map<string, { from: string; edgeId: string }>();
  const unvisited = new Set(map.stations.map((s) => s.id));

  while (unvisited.size > 0) {
    let curr: string | null = null;
    let currCost = Infinity;
    for (const id of unvisited) {
      const c = bestCost.get(id) ?? Infinity;
      if (c < currCost) {
        currCost = c;
        curr = id;
      }
    }
    if (!curr || currCost === Infinity) break;
    unvisited.delete(curr);
    if (curr === toId) break;

    for (const edge of getEdgesForStation(map, curr)) {
      const next = getOtherStationId(edge, curr);
      if (!unvisited.has(next)) continue;
      let weight = edge.distanceDays;
      if (avoidDownedIntel && edge.intel.obstacle === 'downed_bridge') {
        weight += 8;
      }
      const alt = currCost + weight;
      if (alt < (bestCost.get(next) ?? Infinity)) {
        bestCost.set(next, alt);
        prevEdge.set(next, { from: curr, edgeId: edge.id });
      }
    }
  }

  if (!prevEdge.has(toId)) return null;

  const edgeIds: string[] = [];
  let cursor = toId;
  while (cursor !== fromId) {
    const step = prevEdge.get(cursor);
    if (!step) return null;
    edgeIds.unshift(step.edgeId);
    cursor = step.from;
  }

  let totalDays = 0;
  for (const eid of edgeIds) {
    const e = map.edges.find((x) => x.id === eid);
    if (e) totalDays += e.distanceDays;
  }

  return { edgeIds, totalDays };
}

export function ageMapIntel(map: RailMap, days: number, rng: SeededRng, activeEdgeId?: string): void {
  for (const edge of map.edges) {
    edge.intel.ageDays += days;
    if (edge.intel.ageDays > 3) {
      edge.intel.surveyed = false;
    }

    // World shifts while you're away (skip active edge currently being traversed)
    if (edge.id === activeEdgeId) continue;
    if (rng.chance(0.05 * days)) {
      const roll = rng.next();
      if (edge.truth.obstacle === 'none') {
        if (roll < 0.45) {
          edge.truth.obstacle = 'blockade';
          edge.truth.obstacleStrength = rng.int(1, 3);
        } else if (roll < 0.8) {
          edge.truth.obstacle = 'damaged_track';
          edge.truth.obstacleStrength = rng.int(1, 2);
        } else if (edge.hasBridge) {
          edge.truth.obstacle = 'downed_bridge';
          edge.truth.obstacleStrength = rng.int(1, 2);
        }
      } else if (roll < 0.25 && edge.truth.obstacle !== 'downed_bridge') {
        // Rival hauliers occasionally clear an old blockade
        edge.truth.obstacle = 'none';
      }
      edge.truth.raiderRisk = Number(
        Math.max(0.1, Math.min(0.88, edge.truth.raiderRisk + rng.float(-0.1, 0.12))).toFixed(2),
      );
    }
  }
}

export function refreshEdgeIntel(edge: RailEdge): void {
  edge.intel = {
    obstacle: edge.truth.obstacle,
    obstacleStrength: edge.truth.obstacleStrength,
    raiderRisk: edge.truth.raiderRisk,
    ageDays: 0,
    surveyed: true,
  };
}
