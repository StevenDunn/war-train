import { CREW_CALLSIGNS, CREW_FIRST_NAMES, CREW_ROLES, CREW_TRAITS } from '../data/crew.ts';
import { SeededRng } from './rng.ts';
import type { CrewMember, CrewRole, TrainCar } from './types.ts';

let crewUidCounter = 1;

export function generateCrewMember(
  rng: SeededRng,
  role?: CrewRole,
  rank = 1,
  forcedTraitId?: string,
  forcedName?: string,
): CrewMember {
  const chosenRole: CrewRole =
    role ?? rng.pick<CrewRole>(['engineer', 'gunner', 'guard', 'laborer']);
  const roleDef = CREW_ROLES[chosenRole];
  const traitKeys = Object.keys(CREW_TRAITS);
  const traitId = forcedTraitId ?? rng.pick(traitKeys);
  const first = forcedName ?? rng.pick(CREW_FIRST_NAMES);
  const callsign = forcedName ? '' : ` "${rng.pick(CREW_CALLSIGNS)}"`;
  const maxHp = roleDef.baseHp + (rank - 1) * 12;
  const hireCost = Math.round(roleDef.baseHireCost * (1 + (rank - 1) * 0.42));

  return {
    id: `crew_${crewUidCounter++}`,
    name: `${first}${callsign}`,
    role: chosenRole,
    traitId,
    xp: (rank - 1) * 100,
    rank,
    hp: maxHp,
    maxHp,
    morale: rng.int(74, 90),
    fatigue: rng.int(5, 18),
    alive: true,
    hireCost,
    assignedCarId: null,
    manningTurret: false,
    holdingCouplingIndex: null,
  };
}

export function createStarterCrew(rng: SeededRng, includeVeteranGunner = false): CrewMember[] {
  // 5 starting crew: 1 Engineer, 2 Gunners (one named Wren for Saltmarsh flavor!), 1 Guard, 1 Laborer
  // Note: starter train has 3 turrets (Engine Fwd, Broadside, Rear), so 2 gunners immediately forces
  // real manning choices until the player hires a 3rd gunner or buys another gun car!
  const crew: CrewMember[] = [
    generateCrewMember(rng, 'engineer', 1, 'jury_rigger', 'Harrow'),
    generateCrewMember(rng, 'gunner', 1, 'deadeye', 'Wren'),
    generateCrewMember(rng, 'gunner', 1, 'powder_monkey', 'Brigg'),
    generateCrewMember(rng, 'guard', 1, 'stout_hearted', 'Tessa'),
    generateCrewMember(rng, 'laborer', 1, 'old_rail_hand', 'Marek'),
  ];

  if (includeVeteranGunner) {
    crew.push(generateCrewMember(rng, 'gunner', 2, 'deadeye', 'Kestrel'));
  }

  return crew;
}

export function autoAssignCrewToTrain(crew: CrewMember[], cars: TrainCar[]): void {
  const living = crew.filter((c) => c.alive);
  const turretCars = cars.filter((c) => c.turretArc !== undefined);
  const engine = cars[0];
  const workshop = cars.find((c) => c.type === 'workshop');
  const midCar = cars[Math.floor(cars.length / 2)] ?? engine;

  // Clear stale car references
  const validIds = new Set(cars.map((c) => c.id));
  for (const member of living) {
    if (member.assignedCarId && !validIds.has(member.assignedCarId)) {
      member.assignedCarId = null;
      member.manningTurret = false;
    }
    member.holdingCouplingIndex = null;
  }

  const occupiedTurrets = new Set(
    living.filter((c) => c.manningTurret && c.assignedCarId).map((c) => c.assignedCarId!),
  );

  // Assign gunners to broadside & rear turrets first, then forward
  const prioritizedTurrets = [...turretCars].sort((a, b) => {
    const score = (arc?: string) => (arc === 'broadside' ? 0 : arc === 'rear' ? 1 : 2);
    return score(a.turretArc) - score(b.turretArc);
  });

  for (const member of living) {
    if (member.assignedCarId) continue;

    if (member.role === 'gunner') {
      const openTurret = prioritizedTurrets.find((c) => !occupiedTurrets.has(c.id));
      if (openTurret) {
        member.assignedCarId = openTurret.id;
        member.manningTurret = true;
        occupiedTurrets.add(openTurret.id);
        continue;
      }
    }

    if (member.role === 'engineer') {
      member.assignedCarId = workshop ? workshop.id : engine.id;
      member.manningTurret = false;
      continue;
    }

    if (member.role === 'guard') {
      member.assignedCarId = midCar.id;
      member.manningTurret = false;
      continue;
    }

    member.assignedCarId = engine.id;
    member.manningTurret = false;
  }
}

export function getCrewBaseEfficiency(member: CrewMember, starving = false): number {
  if (!member.alive) return 0;
  const trait = CREW_TRAITS[member.traitId];
  const rankFactor = 1 + (member.rank - 1) * 0.14;
  const hpRatio = member.hp / Math.max(1, member.maxHp);
  const injuryFactor = 0.55 + 0.45 * hpRatio;
  const effMorale = Math.min(100, Math.max(10, member.morale + (trait?.moraleMod ?? 0)));
  const moraleFactor = 0.6 + (effMorale / 100) * 0.45;
  const fatiguePenalty = (member.fatigue / 100) * (1 - (trait?.fatigueResist ?? 0));
  const fatigueFactor = Math.max(0.55, 1.0 - fatiguePenalty * 0.4);
  const hungerFactor = starving ? 0.68 : 1.0;

  return Math.max(0.2, rankFactor * injuryFactor * moraleFactor * fatigueFactor * hungerFactor);
}

export function getCrewGunEfficiency(member: CrewMember, starving = false): number {
  const base = getCrewBaseEfficiency(member, starving);
  const roleDef = CREW_ROLES[member.role];
  const trait = CREW_TRAITS[member.traitId];
  return base * roleDef.gunEfficiency * (1 + (trait?.gunMod ?? 0));
}

export function getCrewRepairPower(member: CrewMember, starving = false): number {
  const base = getCrewBaseEfficiency(member, starving);
  const roleDef = CREW_ROLES[member.role];
  const trait = CREW_TRAITS[member.traitId];
  return base * roleDef.repairPower * (1 + (trait?.repairMod ?? 0));
}

export function getCrewMeleePower(member: CrewMember, armoryBonus = 0, starving = false): number {
  const base = getCrewBaseEfficiency(member, starving);
  const roleDef = CREW_ROLES[member.role];
  const trait = CREW_TRAITS[member.traitId];
  return base * roleDef.meleePower * (1 + (trait?.meleeMod ?? 0) + armoryBonus);
}

export function awardCrewXp(crew: CrewMember[], amount: number): string[] {
  const promotions: string[] = [];
  for (const member of crew) {
    if (!member.alive) continue;
    member.xp += amount;
    const targetRank = Math.min(4, Math.floor(member.xp / 100) + 1);
    if (targetRank > member.rank) {
      member.rank = targetRank;
      member.maxHp += 12;
      member.hp = Math.min(member.maxHp, member.hp + 12);
      member.morale = Math.min(100, member.morale + 8);
      promotions.push(`${member.name} promoted to Rank ${member.rank}!`);
    }
  }
  return promotions;
}

export function getDailyFoodNeed(crew: CrewMember[]): number {
  let total = 0;
  for (const member of crew) {
    if (!member.alive) continue;
    const trait = CREW_TRAITS[member.traitId];
    total += 1 + (trait?.foodMod ?? 0);
  }
  return Math.max(1, Math.ceil(total));
}

export function restCrewInPort(crew: CrewMember[], hasBarracks: boolean): void {
  const healAmt = hasBarracks ? 32 : 20;
  const fatigueDrop = hasBarracks ? 42 : 26;
  const moraleGain = hasBarracks ? 14 : 8;

  for (const member of crew) {
    if (!member.alive) continue;
    member.hp = Math.min(member.maxHp, member.hp + healAmt);
    member.fatigue = Math.max(0, member.fatigue - fatigueDrop);
    member.morale = Math.min(100, member.morale + moraleGain);
  }
}
