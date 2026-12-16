import { ENCOUNTER_WAVES } from '../data/enemies.ts';
import { getDailyFoodNeed, getCrewBaseEfficiency } from './crew.ts';
import { ageMapIntel, getOtherStationId, getStation, refreshEdgeIntel } from './mapGen.ts';
import { SeededRng } from './rng.ts';
import { getTrainStats } from './train.ts';
import type { ActiveEncounter, EncounterChoice, GameState, RailEdge } from './types.ts';

export function buildObstacleEncounter(state: GameState, edge: RailEdge): ActiveEncounter {
  const stats = getTrainStats(state.train);
  const livingCrew = state.crew.filter((c) => c.alive);
  const hasEngineer = livingCrew.some((c) => c.role === 'engineer');
  const laborers = livingCrew.filter((c) => c.role === 'laborer').length;
  const strength = edge.truth.obstacleStrength;

  if (edge.truth.obstacle === 'blockade') {
    const canRam = stats.cowcatcherRating >= strength;
    const ramDmg = Math.max(4, (strength * 10) - (stats.cowcatcherRating - 1) * 5);
    const clearMaterials = 2 + strength * 2;
    const clearDays = laborers > 0 ? 1 : 2;
    const choices: EncounterChoice[] = [
      {
        id: 'ram_blockade',
        label: `Ram at Full Steam (Cowcatcher ${stats.cowcatcherRating} vs Str ${strength})`,
        description: canRam
          ? `Smash straight through the sandbags & rails. Lose ~${ramDmg} hull across front cars, no delay.`
          : `Cowcatcher too weak! Heavy prow impact (~${ramDmg + 18} hull damage) and high derailment strain.`,
        riskTag: canRam ? 'moderate' : 'high',
      },
      {
        id: 'clear_blockade',
        label: `Dismantle with Crew (${clearDays}d, ${clearMaterials} materials)`,
        description:
          laborers > 0
            ? `Your ${laborers} laborer(s) clear the barricade safely in ${clearDays} day.`
            : `Crew clears the barricade by hand in ${clearDays} days (+fatigue).`,
        disabled: state.supplies.materials < clearMaterials,
        disabledReason: `Needs ${clearMaterials} materials`,
        riskTag: 'safe',
      },
      {
        id: 'turn_back',
        label: 'Reverse to Previous Station',
        description: 'Back down the line to pick another route on the chart. Costs 1 day and fuel.',
        riskTag: 'safe',
      },
    ];

    return {
      id: `enc_blk_${state.day}`,
      kind: 'blockade',
      title: 'Rail Blockade Ahead!',
      subtitle: `Barricade Strength ${strength} · ${edge.biome.replace('_', ' ')}`,
      description:
        'Timber sleepers, sandbagged railcars, and iron spikes choke the line ahead. Your scout whistle echoes off the barricade.',
      edgeId: edge.id,
      strength,
      choices,
    };
  }

  if (edge.truth.obstacle === 'damaged_track') {
    const patchMaterials = Math.max(2, strength * 3 - (laborers > 0 ? 1 : 0));
    const choices: EncounterChoice[] = [
      {
        id: 'repair_track',
        label: `Spike & Patch Track (${patchMaterials} materials, 1 day)`,
        description: 'Lay replacement iron sleepers and clear the fault permanently for future voyages.',
        disabled: state.supplies.materials < patchMaterials,
        disabledReason: `Needs ${patchMaterials} materials`,
        riskTag: 'safe',
      },
      {
        id: 'crawl_track',
        label: 'Crawl Across Slowly (0 materials)',
        description: `Inch over the buckled rails at slow steam. Takes 1 extra day and inflicts ~${strength * 8} undercarriage hull damage.`,
        riskTag: 'moderate',
      },
      {
        id: 'turn_back',
        label: 'Reverse to Previous Station',
        description: 'Back off the buckled line and chart a detour.',
        riskTag: 'safe',
      },
    ];

    return {
      id: `enc_dmg_${state.day}`,
      kind: 'damaged_track',
      title: 'Buckled & Sabotaged Track',
      subtitle: `Track Fault Severity ${strength}`,
      description:
        'Heat-warped rails and pulled spikes twist ahead over loose ballast. Pushing fast would derail the consist.',
      edgeId: edge.id,
      strength,
      choices,
    };
  }

  // Downed Bridge
  const bridgeMaterials = 10 + strength * 3;
  const canRebuild = stats.hasWorkshop && hasEngineer && state.supplies.materials >= bridgeMaterials;
  const rebuildReason = !stats.hasWorkshop
    ? 'Requires a coupled Workshop Car'
    : !hasEngineer
      ? 'Requires a living Engineer'
      : state.supplies.materials < bridgeMaterials
        ? `Requires ${bridgeMaterials} Iron & Timber`
        : undefined;

  const choices: EncounterChoice[] = [
    {
      id: 'rebuild_bridge',
      label: `Rebuild Trestle Bridge (${bridgeMaterials} materials, 2 days)`,
      description:
        'Deploy the Workshop Car crane and your Engineer to rebuild the span permanently. Earns +12 Saltmarsh Guild reputation.',
      disabled: !canRebuild,
      disabledReason: rebuildReason,
      riskTag: 'safe',
    },
    {
      id: 'turn_back',
      label: 'Reverse to Previous Station (Detour)',
      description: 'The chasm is impassable without a bridge crew. Reverse back to port and choose another line.',
      riskTag: 'safe',
    },
  ];

  return {
    id: `enc_brg_${state.day}`,
    kind: 'downed_bridge',
    title: 'Collapsed Iron Trestle Bridge',
    subtitle: `Span Damage ${strength} · Impassable Reef`,
    description:
      'Girders dangle into the flooded ravine below. Without a Workshop Car, an Engineer, and heavy timber & iron, no train crosses here.',
    edgeId: edge.id,
    strength,
    choices,
  };
}

export function buildRaiderAmbushEncounter(state: GameState, edge: RailEdge, rng: SeededRng): ActiveEncounter {
  const hasMunitions = state.activeContracts.some((c) => c.volatileMunitions && !c.completed);
  const desiredTier: 1 | 2 | 3 =
    state.stats.contractsCompleted >= 3 ? 3 : state.stats.contractsCompleted >= 1 || hasMunitions ? 2 : 1;

  const pool = ENCOUNTER_WAVES.filter((w) => w.tier <= desiredTier);
  // Guarantee first combat in a run is the iconic Saltmarsh Pincer (rail-ship alongside + chaser behind)!
  const wave =
    state.stats.battlesWon === 0
      ? ENCOUNTER_WAVES[0]
      : rng.pick(pool.length > 0 ? pool : ENCOUNTER_WAVES);

  const tollCost = Math.round(180 + desiredTier * 110);
  const stats = getTrainStats(state.train);
  const canOutrun = stats.gradePower >= 1.05 && state.supplies.fuel >= 8;

  const choices: EncounterChoice[] = [
    {
      id: 'battle_stations',
      label: 'Sound Battle Stations! (Real-Time Rail Combat)',
      description: 'Drop into real-time tactical combat. Man turrets, manage steam & track switches, repel boarders, and capture prizes.',
      riskTag: 'combat',
    },
    {
      id: 'burn_steam_evade',
      label: `Burn Fuel to Outrun (8 fuel)`,
      description: canOutrun
        ? 'Push the boiler hard before they close parallel range. High chance to slip away; small chance they still catch you.'
        : 'Train is too heavy or fuel too low to reliably outrun them — risky sprint.',
      disabled: state.supplies.fuel < 8,
      disabledReason: 'Requires 8 fuel',
      riskTag: canOutrun ? 'moderate' : 'high',
    },
    {
      id: 'pay_toll',
      label: `Pay Raider Toll (${tollCost} scrip)`,
      description: 'Toss a lockbox of scrip onto the siding and steam past without firing a shot.',
      disabled: state.scrip < tollCost,
      disabledReason: `Need ${tollCost} scrip`,
      riskTag: 'safe',
    },
  ];

  return {
    id: `enc_raid_${state.day}`,
    kind: 'raider_ambush',
    title: wave.title,
    subtitle: `${edge.biome.replace('_', ' ')} · Raider Interception`,
    description: `${wave.description}${hasMunitions ? ' They smell your munitions crates!' : ''}`,
    edgeId: edge.id,
    strength: desiredTier,
    enemyIds: wave.enemyIds,
    choices,
  };
}

/**
 * Advances active journey by 1 travel day. Returns true if arrived at next station,
 * or triggers an obstacle / raider encounter on the edge.
 */
export function advanceJourneyOneDay(state: GameState, rng: SeededRng): {
  arrivedAtStation: boolean;
  encounterTriggered: boolean;
  logLine: string;
} {
  const journey = state.activeJourney;
  if (!journey) {
    return { arrivedAtStation: false, encounterTriggered: false, logLine: 'No active journey.' };
  }

  const edgeId = journey.edgeIds[journey.currentEdgeIndex];
  const edge = state.map.edges.find((e) => e.id === edgeId)!;
  const stats = getTrainStats(state.train);

  // Consume 1 day
  state.day += 1;
  state.stats.distanceDays += 1;
  journey.daysElapsedOnEdge += 1;

  // Age distant map intel
  ageMapIntel(state.map, 1, rng, edge.id);

  // Fuel consumption
  const fuelBurn = stats.fuelPerDay;
  let fuelWarning = '';
  if (state.supplies.fuel >= fuelBurn) {
    state.supplies.fuel -= fuelBurn;
  } else {
    state.supplies.fuel = 0;
    fuelWarning = ' Out of coal! Crew burning scrap wood — heavy fatigue & hull strain.';
    for (const c of state.crew.filter((m) => m.alive)) {
      c.fatigue = Math.min(100, c.fatigue + 16);
      c.morale = Math.max(5, c.morale - 10);
    }
    state.train.cars[0].hp = Math.max(1, state.train.cars[0].hp - 8);
  }

  // Food consumption
  const foodNeed = getDailyFoodNeed(state.crew);
  let starving = false;
  if (state.supplies.food >= foodNeed) {
    state.supplies.food -= foodNeed;
  } else {
    state.supplies.food = 0;
    starving = true;
  }

  const hasBarracks = state.train.cars.some((c) => c.type === 'barracks');
  for (const member of state.crew) {
    if (!member.alive) continue;
    const fatigueDelta = hasBarracks ? 3 : 6;
    member.fatigue = Math.min(100, member.fatigue + fatigueDelta + (starving ? 10 : 0));
    if (starving) {
      member.morale = Math.max(5, member.morale - 14);
    } else if (hasBarracks) {
      member.morale = Math.min(100, member.morale + 1);
    }
  }

  // Passive workshop repairs on the line if materials available
  if (stats.hasWorkshop && state.supplies.materials > 0) {
    const damagedCar = state.train.cars.find((c) => c.hp < c.maxHp);
    if (damagedCar) {
      const engEff = state.crew
        .filter((c) => c.alive && c.role === 'engineer')
        .reduce((sum, c) => sum + getCrewBaseEfficiency(c, starving), 0.5);
      damagedCar.hp = Math.min(damagedCar.maxHp, damagedCar.hp + Math.round(8 * engEff));
      state.supplies.materials = Math.max(0, state.supplies.materials - 1);
    }
  }

  // Reveal ground truth on the current edge now that we're rolling over it!
  refreshEdgeIntel(edge);

  // Check obstacle encounter halfway along edge
  const triggerDay = Math.max(1, Math.ceil(journey.totalDaysOnEdge / 2));
  if (!journey.completedEventsOnEdge && journey.daysElapsedOnEdge === triggerDay && edge.truth.obstacle !== 'none') {
    state.activeEncounter = buildObstacleEncounter(state, edge);
    state.screen = 'encounter';
    const line = `Day ${state.day}: Encountered ${edge.truth.obstacle.replace('_', ' ')} on the line to ${getStation(state.map, journey.targetStationId).name}.${fuelWarning}`;
    state.log.unshift(line);
    return { arrivedAtStation: false, encounterTriggered: true, logLine: line };
  }

  // Check raider interception
  const hasMunitions = state.activeContracts.some((c) => c.volatileMunitions && !c.completed);
  const raiderChance = Math.min(0.88, edge.truth.raiderRisk + (hasMunitions ? 0.22 : 0));
  if (!journey.completedEventsOnEdge && journey.daysElapsedOnEdge >= journey.totalDaysOnEdge && rng.chance(raiderChance)) {
    journey.completedEventsOnEdge = true;
    state.activeEncounter = buildRaiderAmbushEncounter(state, edge, rng);
    state.screen = 'encounter';
    const line = `Day ${state.day}: Smoke on the parallel line! Raiders intercepting outside ${getStation(state.map, journey.targetStationId).name}!${fuelWarning}`;
    state.log.unshift(line);
    return { arrivedAtStation: false, encounterTriggered: true, logLine: line };
  }

  // Check station arrival
  if (journey.daysElapsedOnEdge >= journey.totalDaysOnEdge) {
    const destId = getOtherStationId(edge, journey.originStationId);
    state.currentStationId = destId;
    const destStation = getStation(state.map, destId);
    destStation.lastVisitedDay = state.day;

    const line = `Day ${state.day}: Rolled into ${destStation.name}.${fuelWarning}${starving ? ' Crew hungry!' : ''}`;
    state.log.unshift(line);

    // Move to next leg or conclude journey
    if (journey.currentEdgeIndex + 1 < journey.edgeIds.length) {
      journey.currentEdgeIndex += 1;
      const nextEdge = state.map.edges.find((e) => e.id === journey.edgeIds[journey.currentEdgeIndex])!;
      journey.originStationId = destId;
      journey.targetStationId = getOtherStationId(nextEdge, destId);
      journey.daysElapsedOnEdge = 0;
      journey.totalDaysOnEdge = nextEdge.distanceDays;
      journey.completedEventsOnEdge = false;
    }

    return { arrivedAtStation: true, encounterTriggered: false, logLine: line };
  }

  const line = `Day ${state.day}: Steaming toward ${getStation(state.map, journey.targetStationId).name} (Day ${journey.daysElapsedOnEdge}/${journey.totalDaysOnEdge}).${fuelWarning}${starving ? ' Rations exhausted!' : ''}`;
  state.log.unshift(line);
  return { arrivedAtStation: false, encounterTriggered: false, logLine: line };
}
