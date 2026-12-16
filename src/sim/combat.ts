import { ENEMY_TEMPLATES } from '../data/enemies.ts';
import {
  getCrewGunEfficiency,
  getCrewMeleePower,
  getCrewRepairPower,
} from './crew.ts';
import { SeededRng } from './rng.ts';
import { computeGunOutput, getTrainStats } from './train.ts';
import type {
  BiomeType,
  CarType,
  CombatCrewUnit,
  CombatState,
  EnemyBoarder,
  EnemyTrainCombat,
  GameState,
  PlayerTurretState,
  SwitchChoice,
  ThrottleLevel,
  TrackGrade,
  TurretArc,
} from './types.ts';

let projectileUid = 1;
let boarderUid = 1;

const THROTTLE_SPEEDS: Record<ThrottleLevel, number> = {
  reverse: 10,
  slow: 18,
  cruise: 26,
  full_steam: 35,
};

export function addCombatLog(
  combat: CombatState,
  text: string,
  severity: 'info' | 'warn' | 'danger' | 'success' = 'info',
): void {
  combat.log.unshift({ time: Number(combat.elapsed.toFixed(1)), text, severity });
  if (combat.log.length > 40) combat.log.pop();
}

export function createCombatState(
  state: GameState,
  enemyTemplateIds: string[],
  biome: BiomeType,
  initialGrade: TrackGrade,
  skirmishOnly = false,
): CombatState {
  // Ensure munitions from active contracts are loaded onto boxcars (or engine if none)
  const totalMunitions = state.activeContracts
    .filter((c) => c.volatileMunitions && !c.completed && !c.failed)
    .reduce((sum, c) => sum + c.deliveredUnits, 0);

  for (const car of state.train.cars) {
    car.volatileCrates = 0;
    car.fireIntensity = 0;
  }
  if (totalMunitions > 0) {
    const boxcar = state.train.cars.find((c) => c.type === 'boxcar') ?? state.train.cars[0];
    boxcar.volatileCrates = totalMunitions;
  }

  const turrets: PlayerTurretState[] = [];
  state.train.cars.forEach((car, index) => {
    if (car.turretArc) {
      turrets.push({
        carId: car.id,
        carIndex: index,
        arc: car.turretArc,
        cooldown: 0.6 + index * 0.15,
        maxCooldown: car.turretArc === 'broadside' ? 1.85 : 2.05,
        targetEnemyId: null,
        lastFiredAt: -10,
        aimAngle: car.turretArc === 'forward' ? 0 : car.turretArc === 'rear' ? Math.PI : -Math.PI / 2,
      });
    }
  });

  const crewUnits: CombatCrewUnit[] = state.crew
    .filter((c) => c.alive)
    .map((member) => {
      let carIndex = state.train.cars.findIndex((c) => c.id === member.assignedCarId);
      if (carIndex < 0) carIndex = 0;
      const car = state.train.cars[carIndex];
      const post: CombatCrewUnit['post'] =
        member.manningTurret && car.turretArc ? 'turret' : 'car';
      return {
        crewId: member.id,
        carIndex,
        targetCarIndex: carIndex,
        moveProgress: 0,
        post,
        targetCouplingIndex: null,
        boardingEnemyId: null,
        actionCooldown: 0.4,
      };
    });

  const enemies: EnemyTrainCombat[] = enemyTemplateIds.map((tplId, idx) => {
    const tpl = ENEMY_TEMPLATES[tplId] ?? ENEMY_TEMPLATES.raider_railship;
    let lane = 1;
    let relX = 0;
    if (tpl.role === 'alongside') {
      lane = idx % 2 === 0 ? 0 : 2;
      relX = idx === 0 ? 8 : -22;
    } else if (tpl.role === 'chaser') {
      lane = 1;
      relX = -118 - idx * 24;
    } else {
      // ahead
      lane = 1;
      relX = 115 + idx * 20;
    }

    return {
      id: `enemy_${idx}_${tpl.id}`,
      templateId: tpl.id,
      name: tpl.name,
      role: tpl.role,
      lane,
      targetLane: lane,
      laneVisualY: lane,
      relX,
      speed: 25,
      maxSpeed: tpl.maxSpeed,
      gradePower: tpl.gradePower,
      cars: tpl.cars.map((c, ci) => ({
        id: `ecar_${idx}_${ci}`,
        type: c.type,
        name: c.name,
        hp: c.hp,
        maxHp: c.hp,
        hasTurret: c.hasTurret,
        turretArc: c.turretArc,
        turretCooldown: 1.5 + ci * 0.5,
        fireIntensity: 0,
        prizable: c.prizable,
      })),
      crewCount: tpl.crewCount,
      maxCrewCount: tpl.crewCount,
      grappleProgress: 0,
      grappledCarId: null,
      boardedByPlayer: false,
      surrenderedOrCrippled: false,
      destroyed: false,
      fled: false,
      lootScrip: tpl.lootScrip,
      lootAmmo: tpl.lootAmmo,
      lootFuel: tpl.lootFuel,
      lootMaterials: tpl.lootMaterials,
      aiDecisionTimer: 2.5,
      morale: 85,
    };
  });

  // Auto-assign initial smart targets for player turrets matching their arcs
  for (const turret of turrets) {
    const match = findBestTargetForArc(turret.arc, enemies, 1);
    turret.targetEnemyId = match ? match.id : null;
  }

  const combat: CombatState = {
    elapsed: 0,
    paused: true, // Start paused FTL-style so the captain can review enemy positions & assign gunners!
    timeScale: 1,
    biome,
    distanceTraveled: 0,
    nextSwitchDistance: 280,
    upcomingSwitch: 'straight',
    grade: initialGrade,
    nextGradeDistance: 460,
    playerLane: 1,
    playerLaneVisualY: 1,
    playerThrottle: 'cruise',
    playerSpeed: THROTTLE_SPEEDS.cruise,
    boilerHeat: 22,
    turrets,
    crewUnits,
    enemies,
    boarders: [],
    projectiles: [],
    log: [],
    munitionsLost: 0,
    crewCasualties: [],
    outcome: 'ongoing',
    lootCollected: {
      scrip: 0,
      ammo: 0,
      fuel: 0,
      materials: 0,
      prizeCars: [],
    },
    fleeProgress: 0,
    isFleeing: false,
    skirmishOnly,
  };

  addCombatLog(
    combat,
    'Battle stations! TACTICAL PAUSE active — inspect enemy tracks, assign gunners & targets, then press SPACE to engage.',
    'warn',
  );
  return combat;
}

export function isEnemyInTurretArc(arc: TurretArc, enemy: EnemyTrainCombat, playerLane: number): boolean {
  if (enemy.destroyed || enemy.fled) return false;
  if (arc === 'forward') {
    return enemy.relX > 12 && enemy.relX < 210 && Math.abs(enemy.lane - playerLane) <= 1;
  }
  if (arc === 'rear') {
    return enemy.relX < -12 && enemy.relX > -210 && Math.abs(enemy.lane - playerLane) <= 1;
  }
  // broadside covers parallel tracks alongside
  return Math.abs(enemy.relX) <= 105 && enemy.lane !== playerLane;
}

export function findBestTargetForArc(
  arc: TurretArc,
  enemies: EnemyTrainCombat[],
  playerLane: number,
): EnemyTrainCombat | null {
  const valid = enemies.filter((e) => isEnemyInTurretArc(arc, e, playerLane));
  if (valid.length === 0) return null;
  valid.sort((a, b) => Math.abs(a.relX) - Math.abs(b.relX));
  return valid[0];
}

export function getEnemyHpSummary(enemy: EnemyTrainCombat): { hp: number; maxHp: number; ratio: number } {
  let hp = 0;
  let maxHp = 0;
  for (const c of enemy.cars) {
    hp += Math.max(0, c.hp);
    maxHp += c.maxHp;
  }
  return { hp, maxHp, ratio: maxHp > 0 ? hp / maxHp : 0 };
}

export function canBoardEnemy(combat: CombatState, enemyId: string): { ok: boolean; reason?: string } {
  const enemy = combat.enemies.find((e) => e.id === enemyId);
  if (!enemy || enemy.destroyed || enemy.fled) {
    return { ok: false, reason: 'Target is no longer active.' };
  }
  if (enemy.boardedByPlayer) {
    return { ok: false, reason: 'Already boarded.' };
  }
  const { ratio } = getEnemyHpSummary(enemy);
  if (!enemy.surrenderedOrCrippled && ratio > 0.52) {
    return { ok: false, reason: 'Cripple enemy below 52% hull before boarding.' };
  }
  if (Math.abs(enemy.relX) > 78 || Math.abs(enemy.lane - combat.playerLane) > 1) {
    return { ok: false, reason: 'Must be alongside within grappling distance (<=78m, adjacent track).' };
  }
  const hasLivingCrew = combat.crewUnits.some((u) => u.post !== 'boarding_enemy');
  if (!hasLivingCrew) {
    return { ok: false, reason: 'No available crew to send.' };
  }
  return { ok: true };
}

// --- Captain Order APIs (Pillar 1: Orders only, never direct control) ---

export function orderSetThrottle(combat: CombatState, throttle: ThrottleLevel): void {
  combat.playerThrottle = throttle;
  addCombatLog(combat, `Captain ordered throttle: ${throttle.replace('_', ' ').toUpperCase()}.`, 'info');
}

export function orderSetSwitch(combat: CombatState, choice: SwitchChoice): void {
  combat.upcomingSwitch = choice;
  addCombatLog(combat, `Upcoming rail switch set to ${choice.toUpperCase()}.`, 'info');
}

export function orderTogglePause(combat: CombatState): void {
  combat.paused = !combat.paused;
}

export function orderSetTimeScale(combat: CombatState, scale: 0.5 | 1 | 2): void {
  combat.timeScale = scale;
}

export function orderToggleFlee(combat: CombatState): void {
  combat.isFleeing = !combat.isFleeing;
  if (combat.isFleeing) {
    combat.playerThrottle = 'full_steam';
    addCombatLog(combat, 'Disengage order issued! Full steam to break contact!', 'warn');
  } else {
    addCombatLog(combat, 'Disengage cancelled. Holding engagement.', 'info');
  }
}

export function orderSetTurretTarget(combat: CombatState, carId: string, enemyId: string | null): void {
  const turret = combat.turrets.find((t) => t.carId === carId);
  if (!turret) return;
  turret.targetEnemyId = enemyId;
  const enemy = combat.enemies.find((e) => e.id === enemyId);
  addCombatLog(
    combat,
    enemy
      ? `Turret (${turret.arc}) ordered to target ${enemy.name}.`
      : `Turret (${turret.arc}) set to auto-engage in arc.`,
    'info',
  );
}

export function orderCrewToPost(
  state: GameState,
  crewId: string,
  carIndex: number,
  post: 'turret' | 'car' | 'coupling',
  couplingIndex: number | null = null,
): void {
  const combat = state.combat;
  if (!combat) return;
  const unit = combat.crewUnits.find((u) => u.crewId === crewId);
  const member = state.crew.find((c) => c.id === crewId && c.alive);
  if (!unit || !member) return;
  if (carIndex < 0 || carIndex >= state.train.cars.length) return;
  const targetCar = state.train.cars[carIndex];
  if (targetCar.hp <= 0 && carIndex !== 0) return;

  // If assigning to turret, bump any other crew already manning that exact turret to 'car' post
  if (post === 'turret') {
    if (!targetCar.turretArc) return;
    for (const other of combat.crewUnits) {
      if (other.crewId !== crewId && other.targetCarIndex === carIndex && other.post === 'turret') {
        other.post = 'car';
        const otherMember = state.crew.find((c) => c.id === other.crewId);
        if (otherMember) otherMember.manningTurret = false;
      }
    }
  }

  unit.targetCarIndex = carIndex;
  unit.post = post;
  unit.targetCouplingIndex = post === 'coupling' ? couplingIndex : null;
  unit.boardingEnemyId = null;

  member.assignedCarId = targetCar.id;
  member.manningTurret = post === 'turret';
  member.holdingCouplingIndex = unit.targetCouplingIndex;

  const postDesc =
    post === 'turret'
      ? `${targetCar.name} (${targetCar.turretArc} turret)`
      : post === 'coupling' && couplingIndex !== null
        ? `coupling ${couplingIndex + 1}-${couplingIndex + 2}`
        : `${targetCar.name} deck`;
  addCombatLog(combat, `${member.name} ordered to ${postDesc}.`, 'info');
}

export function orderLaunchBoarding(state: GameState, enemyId: string, rng: SeededRng): boolean {
  const combat = state.combat;
  if (!combat) return false;
  const check = canBoardEnemy(combat, enemyId);
  if (!check.ok) {
    addCombatLog(combat, `Cannot board: ${check.reason}`, 'warn');
    return false;
  }

  const enemy = combat.enemies.find((e) => e.id === enemyId)!;
  const stats = getTrainStats(state.train);
  const starving = state.supplies.food <= 0;

  // Pick up to 2 best boarding crew (prefer guards, then laborers, then gunners, never leave engine totally empty if avoidable)
  const candidates = state.crew
    .filter((c) => c.alive)
    .sort((a, b) => {
      const rolePrio = (r: string) => (r === 'guard' ? 0 : r === 'laborer' ? 1 : r === 'gunner' ? 2 : 3);
      return rolePrio(a.role) - rolePrio(b.role);
    });
  const party = candidates.slice(0, Math.min(2, candidates.length));

  const partyPower = party.reduce(
    (sum, m) => sum + getCrewMeleePower(m, stats.boardingDefenseBonus, starving) * 28,
    0,
  );
  const defenderPower = Math.max(12, enemy.crewCount * 16 + (enemy.surrenderedOrCrippled ? -14 : 10));

  const successProb = Math.max(0.25, Math.min(0.95, partyPower / (partyPower + defenderPower * 0.72)));
  const succeeded = rng.chance(successProb);

  // Boarding combat always carries real risk of wounds or death!
  for (const member of party) {
    const dmg = Math.round(rng.float(14, 38) * (succeeded ? 0.85 : 1.35) * (member.role === 'guard' ? 0.72 : 1.15));
    member.hp = Math.max(0, member.hp - dmg);
    member.fatigue = Math.min(100, member.fatigue + 16);
    if (member.hp <= 0) {
      member.alive = false;
      combat.crewCasualties.push(member.name);
      state.stats.crewLost += 1;
      combat.crewUnits = combat.crewUnits.filter((u) => u.crewId !== member.id);
      addCombatLog(combat, `${member.name} was killed boarding ${enemy.name}!`, 'danger');
    } else if (dmg >= 22) {
      addCombatLog(combat, `${member.name} took heavy wounds (${dmg} dmg) in the boarding fight.`, 'warn');
    }
  }

  if (succeeded) {
    enemy.boardedByPlayer = true;
    enemy.destroyed = true;
    enemy.crewCount = 0;
    // Remove any boarders belonging to this ship
    combat.boarders = combat.boarders.filter((b) => b.sourceEnemyId !== enemy.id);

    const bonusScrip = Math.round(enemy.lootScrip * 1.35);
    const bonusAmmo = enemy.lootAmmo + 8;
    const bonusFuel = enemy.lootFuel + 6;
    const bonusMat = enemy.lootMaterials + 4;
    combat.lootCollected.scrip += bonusScrip;
    combat.lootCollected.ammo += bonusAmmo;
    combat.lootCollected.fuel += bonusFuel;
    combat.lootCollected.materials += bonusMat;

    // Claim an intact prizable car!
    const prizePool = enemy.cars.filter((c) => c.prizable && c.hp > 0);
    const fallbackPrize = enemy.cars.find((c) => c.prizable);
    const claimed: CarType | undefined = (prizePool[0] ?? fallbackPrize)?.type;
    if (claimed) {
      combat.lootCollected.prizeCars.push(claimed);
    }

    state.stats.enemiesBoarded += 1;
    addCombatLog(
      combat,
      `BOARDING SUCCESS! Captured ${enemy.name}: +${bonusScrip} scrip, +${bonusAmmo} ammo${claimed ? `, and seized a ${claimed.toUpperCase()} car as a prize!` : '!'}`,
      'success',
    );
  } else {
    enemy.crewCount = Math.max(1, enemy.crewCount - 1);
    addCombatLog(
      combat,
      `Boarding party repelled by ${enemy.name}'s defenders! Enemy crew weakened to ${enemy.crewCount}.`,
      'danger',
    );
  }

  checkCombatEnd(state);
  return succeeded;
}

// --- Core Real-Time Simulation Tick ---

export function stepCombat(state: GameState, rawDt: number, rng: SeededRng): void {
  const combat = state.combat;
  if (!combat || combat.paused || combat.outcome !== 'ongoing') return;

  const dt = Math.min(0.1, rawDt) * combat.timeScale;
  combat.elapsed += dt;

  const stats = getTrainStats(state.train);
  const starving = state.supplies.food <= 0;

  // 1. Player locomotive speed, boiler heat & grade interaction
  const engineerOnEngine = combat.crewUnits.some((u) => {
    const m = state.crew.find((c) => c.id === u.crewId && c.alive);
    return m?.role === 'engineer' && u.carIndex === 0 && u.moveProgress === 0;
  });

  let targetSpeed = THROTTLE_SPEEDS[combat.playerThrottle];
  if (combat.grade === 'uphill') {
    targetSpeed *= Math.min(1.05, 0.72 * stats.gradePower + (engineerOnEngine ? 0.12 : 0));
  } else if (combat.grade === 'downhill') {
    targetSpeed *= 1.12;
  }

  if (combat.playerThrottle === 'full_steam') {
    combat.boilerHeat = Math.min(100, combat.boilerHeat + dt * (engineerOnEngine ? 5.5 : 8.5));
    // Slight fuel burn during full steam
    if (rng.chance(dt * 0.25) && state.supplies.fuel > 0) {
      state.supplies.fuel = Math.max(0, state.supplies.fuel - 1);
    }
    if (combat.boilerHeat >= 98) {
      state.train.cars[0].hp = Math.max(1, state.train.cars[0].hp - dt * 3.5);
    }
  } else {
    combat.boilerHeat = Math.max(15, combat.boilerHeat - dt * (engineerOnEngine ? 9 : 5.5));
  }

  combat.playerSpeed += (targetSpeed - combat.playerSpeed) * Math.min(1, dt * 2.2);
  combat.distanceTraveled += combat.playerSpeed * dt;

  // 2. Track switches & lane changes
  if (combat.distanceTraveled >= combat.nextSwitchDistance) {
    const oldLane = combat.playerLane;
    if (combat.upcomingSwitch === 'left' && combat.playerLane > 0) {
      combat.playerLane -= 1;
    } else if (combat.upcomingSwitch === 'right' && combat.playerLane < 2) {
      combat.playerLane += 1;
    }
    combat.upcomingSwitch = 'straight';
    combat.nextSwitchDistance = combat.distanceTraveled + 340;

    if (combat.playerLane !== oldLane) {
      addCombatLog(
        combat,
        `Switched onto Track ${combat.playerLane + 1}!`,
        'info',
      );
      // Switching away snaps enemy grapples if separation > 1 lane
      for (const enemy of combat.enemies) {
        if (Math.abs(enemy.lane - combat.playerLane) > 1 && enemy.grappleProgress > 0) {
          enemy.grappleProgress = 0;
          enemy.grappledCarId = null;
          addCombatLog(combat, `Track switch snapped ${enemy.name}'s grappling lines!`, 'success');
        }
      }
    }
  }

  combat.playerLaneVisualY += (combat.playerLane - combat.playerLaneVisualY) * Math.min(1, dt * 4.5);

  // 3. Elevation grade transitions
  if (combat.distanceTraveled >= combat.nextGradeDistance) {
    const grades: TrackGrade[] = ['flat', 'uphill', 'downhill'];
    const nextG = rng.pick(grades);
    if (nextG !== combat.grade) {
      combat.grade = nextG;
      addCombatLog(
        combat,
        nextG === 'uphill'
          ? 'Climbing a steep rail grade — heavy chasers will lose steam!'
          : nextG === 'downhill'
            ? 'Descending grade — speeds increasing across all lines!'
            : 'Rails leveling onto flat ground.',
        'info',
      );
    }
    combat.nextGradeDistance = combat.distanceTraveled + 420;
  }

  // 4. Move crew units between cars & perform repairs / firefighting
  for (const unit of combat.crewUnits) {
    const member = state.crew.find((c) => c.id === unit.crewId && c.alive);
    if (!member) continue;

    if (unit.carIndex !== unit.targetCarIndex) {
      const moveSpeed = member.traitId === 'powder_monkey' ? 1.45 : 1.05;
      unit.moveProgress += dt * moveSpeed;
      if (unit.moveProgress >= 1) {
        unit.moveProgress = 0;
        unit.carIndex += Math.sign(unit.targetCarIndex - unit.carIndex);
      }
      continue;
    }

    // Crew is stationed at carIndex: extinguish fires & repair if not fighting boarders in same car
    const boardersHere = combat.boarders.filter((b) => b.carIndex === unit.carIndex);
    const car = state.train.cars[unit.carIndex];
    if (boardersHere.length === 0 && car && car.hp > 0) {
      const repairRate = getCrewRepairPower(member, starving) * (1 + stats.repairBonus);
      if (car.fireIntensity > 0) {
        car.fireIntensity = Math.max(0, car.fireIntensity - dt * repairRate * 14);
      } else if (unit.post === 'car' && car.hp < car.maxHp && state.supplies.materials > 0) {
        car.hp = Math.min(car.maxHp, car.hp + dt * repairRate * 2.6);
      }
    }
  }

  // 5. Fire damage on player & enemy cars
  for (const car of state.train.cars) {
    if (car.fireIntensity > 0 && car.hp > 0) {
      car.hp = Math.max(0, car.hp - dt * (car.fireIntensity * 0.04));
      car.fireIntensity = Math.min(100, car.fireIntensity + dt * 1.4);
      if (car.hp <= 0) handlePlayerCarDestroyed(state, car.id);
    }
  }

  // 6. Player Turrets firing (auto-fire once manned + target in arc!)
  for (const turret of combat.turrets) {
    const car = state.train.cars[turret.carIndex];
    if (!car || car.hp <= 0) continue;

    turret.cooldown = Math.max(0, turret.cooldown - dt);

    // Find crew manning this turret
    const gunnerUnit = combat.crewUnits.find(
      (u) => u.carIndex === turret.carIndex && u.moveProgress === 0 && u.post === 'turret',
    );
    if (!gunnerUnit) continue;

    const gunner = state.crew.find((c) => c.id === gunnerUnit.crewId && c.alive);
    if (!gunner) continue;

    // Validate or auto-acquire target in turret arc
    let target = combat.enemies.find(
      (e) => e.id === turret.targetEnemyId && isEnemyInTurretArc(turret.arc, e, combat.playerLane),
    );
    if (!target) {
      target = findBestTargetForArc(turret.arc, combat.enemies, combat.playerLane) ?? undefined;
      if (target) turret.targetEnemyId = target.id;
    }
    if (!target) continue;

    // Compute aim angle for visual turret rotation
    const turretX = -turret.carIndex * 22;
    const dx = target.relX - turretX;
    const dy = (target.laneVisualY - combat.playerLaneVisualY) * 44;
    turret.aimAngle = Math.atan2(dy, dx);

    if (turret.cooldown > 0) continue;

    const hasAmmo = state.supplies.ammo > 0;
    const gunEff = getCrewGunEfficiency(gunner, starving);
    const output = computeGunOutput(gunEff, stats.calibreMultiplier, hasAmmo);

    if (output <= 0) {
      turret.cooldown = 2.0;
      addCombatLog(combat, `${gunner.name} reports ${car.name} is OUT OF AMMO!`, 'danger');
      continue;
    }

    // Fire shell!
    state.supplies.ammo = Math.max(0, state.supplies.ammo - 1);
    turret.cooldown = turret.maxCooldown / Math.max(0.65, Math.min(1.5, gunEff));
    turret.lastFiredAt = combat.elapsed;

    const hitDamage = Math.round(11 * output * rng.float(0.88, 1.15));
    const livingEnemyCars = target.cars.filter((c) => c.hp > 0);
    const targetCar = livingEnemyCars.length > 0 ? rng.pick(livingEnemyCars) : target.cars[0];

    combat.projectiles.push({
      id: `proj_${projectileUid++}`,
      fromPlayer: true,
      x: turretX,
      laneY: combat.playerLaneVisualY,
      targetX: target.relX - target.cars.indexOf(targetCar) * 18,
      targetLaneY: target.laneVisualY,
      progress: 0,
      speed: 2.8,
      damage: hitDamage,
      targetEnemyId: target.id,
      targetCarId: targetCar.id,
      calibre: state.train.upgrades.turretCalibre,
    });
  }

  // 7. Enemy AI movement, speed matching, firing, and grappling
  for (const enemy of combat.enemies) {
    if (enemy.destroyed || enemy.fled) continue;

    const { ratio } = getEnemyHpSummary(enemy);
    if (ratio <= 0.36 && !enemy.surrenderedOrCrippled) {
      enemy.surrenderedOrCrippled = true;
      addCombatLog(
        combat,
        `${enemy.name} is burning and crippled! Pull alongside to BOARD and claim a prize car, or finish it off!`,
        'success',
      );
    }

    // Fire ticks on enemy cars
    for (const ecar of enemy.cars) {
      if (ecar.fireIntensity > 0 && ecar.hp > 0) {
        ecar.hp = Math.max(0, ecar.hp - dt * ecar.fireIntensity * 0.035);
      }
    }

    // Enemy movement by tactical role
    let desiredRelX = 0;
    if (enemy.role === 'alongside') {
      desiredRelX = -10;
      if (enemy.lane === combat.playerLane) {
        enemy.targetLane = combat.playerLane === 0 ? 1 : combat.playerLane - 1;
      } else if (Math.abs(enemy.lane - combat.playerLane) > 1) {
        enemy.targetLane = combat.playerLane === 0 ? 1 : combat.playerLane === 2 ? 1 : 0;
      }
    } else if (enemy.role === 'chaser') {
      desiredRelX = -75;
      enemy.targetLane = combat.playerLane;
    } else {
      // ahead
      desiredRelX = 88;
      enemy.targetLane = combat.playerLane;
    }

    let enemyMaxEffSpeed = enemy.maxSpeed;
    if (combat.grade === 'uphill') {
      enemyMaxEffSpeed *= 0.72 * enemy.gradePower;
    } else if (combat.grade === 'downhill') {
      enemyMaxEffSpeed *= 1.1;
    }
    if (enemy.surrenderedOrCrippled) {
      enemyMaxEffSpeed *= 0.72;
    }

    const posError = desiredRelX - enemy.relX;
    const desiredSpeed = combat.playerSpeed + Math.max(-9, Math.min(9, posError * 0.25));
    const clampedSpeed = Math.max(8, Math.min(enemyMaxEffSpeed, desiredSpeed));
    enemy.speed += (clampedSpeed - enemy.speed) * Math.min(1, dt * 1.8);
    enemy.relX += (enemy.speed - combat.playerSpeed) * dt * 2.1;

    // Periodic lane switch for enemy AI
    enemy.aiDecisionTimer -= dt;
    if (enemy.aiDecisionTimer <= 0) {
      enemy.aiDecisionTimer = 4.5;
      enemy.lane = enemy.targetLane;
    }
    enemy.laneVisualY += (enemy.lane - enemy.laneVisualY) * Math.min(1, dt * 2.4);

    // Chaser dropped far behind up a grade -> drops out of fight!
    if (enemy.role === 'chaser' && enemy.relX < -235) {
      enemy.fled = true;
      addCombatLog(combat, `${enemy.name} couldn't keep pace up the grade and dropped back!`, 'success');
      continue;
    }
    if (enemy.role === 'ahead' && enemy.relX < -220) {
      enemy.fled = true;
      addCombatLog(combat, `Left ${enemy.name} behind on the line!`, 'success');
      continue;
    }

    // Enemy grappling & boarding (alongside rail-ships when close & not crippled)
    if (
      enemy.role === 'alongside' &&
      !enemy.surrenderedOrCrippled &&
      enemy.crewCount >= 2 &&
      Math.abs(enemy.relX) < 52 &&
      Math.abs(enemy.lane - combat.playerLane) === 1
    ) {
      enemy.grappleProgress = Math.min(100, enemy.grappleProgress + dt * 9.5);
      if (enemy.grappleProgress >= 100) {
        enemy.grappleProgress = 0;
        const intactCars = state.train.cars
          .map((c, idx) => ({ c, idx }))
          .filter((x) => x.c.hp > 0);
        const entry = intactCars[Math.min(intactCars.length - 1, Math.max(1, Math.floor(intactCars.length / 2)))];
        if (entry) {
          enemy.grappledCarId = entry.c.id;
          const boarderCount = Math.min(2, enemy.crewCount - 1);
          enemy.crewCount -= boarderCount;
          for (let b = 0; b < boarderCount; b++) {
            combat.boarders.push({
              id: `brd_${boarderUid++}`,
              sourceEnemyId: enemy.id,
              name: `${enemy.name.split(' ')[0]} Raider`,
              carIndex: entry.idx,
              hp: 46,
              maxHp: 46,
              damage: 9,
              attackCooldown: 0.9,
              pushProgress: 0,
            });
          }
          addCombatLog(
            combat,
            `GRAPPLING LINES! ${boarderCount} raiders from ${enemy.name} boarded ${entry.c.name}! Order Guards to the car or coupling!`,
            'danger',
          );
        }
      }
    } else {
      enemy.grappleProgress = Math.max(0, enemy.grappleProgress - dt * 12);
    }

    // Enemy turrets firing
    for (let ci = 0; ci < enemy.cars.length; ci++) {
      const ecar = enemy.cars[ci];
      if (!ecar.hasTurret || ecar.hp <= 0) continue;
      ecar.turretCooldown -= dt;
      if (ecar.turretCooldown > 0) continue;

      // Range check
      const inRange =
        (enemy.role === 'alongside' && Math.abs(enemy.relX) < 115) ||
        (enemy.role === 'chaser' && enemy.relX > -190 && enemy.relX < -10) ||
        (enemy.role === 'ahead' && enemy.relX < 190 && enemy.relX > 10);
      if (!inRange) continue;

      ecar.turretCooldown = rng.float(2.4, 3.6) * (enemy.surrenderedOrCrippled ? 1.5 : 1.0);
      const intactPlayerCars = state.train.cars.filter((c) => c.hp > 0);
      if (intactPlayerCars.length === 0) break;

      // Positional target selection
      let targetCar = intactPlayerCars[0];
      if (enemy.role === 'chaser') {
        targetCar = intactPlayerCars[intactPlayerCars.length - 1];
      } else if (enemy.role === 'ahead') {
        targetCar = intactPlayerCars[0];
      } else {
        targetCar = rng.pick(intactPlayerCars);
      }

      const rawDamage = Math.round(rng.float(7, 13) * (1 - stats.armorMitigation));
      const targetIdx = state.train.cars.indexOf(targetCar);

      combat.projectiles.push({
        id: `proj_${projectileUid++}`,
        fromPlayer: false,
        x: enemy.relX - ci * 18,
        laneY: enemy.laneVisualY,
        targetX: -targetIdx * 22,
        targetLaneY: combat.playerLaneVisualY,
        progress: 0,
        speed: 2.3,
        damage: Math.max(3, rawDamage),
        targetCarId: targetCar.id,
        calibre: 1,
      });
    }

    // Check enemy destruction
    const afterHp = getEnemyHpSummary(enemy);
    if (afterHp.hp <= 0) {
      enemy.destroyed = true;
      combat.boarders = combat.boarders.filter((b) => b.sourceEnemyId !== enemy.id);
      combat.lootCollected.scrip += enemy.lootScrip;
      combat.lootCollected.ammo += Math.round(enemy.lootAmmo * 0.5);
      combat.lootCollected.fuel += Math.round(enemy.lootFuel * 0.5);
      combat.lootCollected.materials += Math.round(enemy.lootMaterials * 0.7);
      addCombatLog(
        combat,
        `${enemy.name} shattered off the rails! Salvaged ${enemy.lootScrip} scrip & supplies.`,
        'success',
      );
    }
  }

  // 8. Advance projectiles & apply hits
  const remainingProjectiles = [];
  for (const proj of combat.projectiles) {
    proj.progress += dt * proj.speed;
    if (proj.progress < 1) {
      remainingProjectiles.push(proj);
      continue;
    }

    if (proj.fromPlayer && proj.targetEnemyId) {
      const enemy = combat.enemies.find((e) => e.id === proj.targetEnemyId);
      if (enemy && !enemy.destroyed) {
        const ecar = enemy.cars.find((c) => c.id === proj.targetCarId && c.hp > 0) ?? enemy.cars.find((c) => c.hp > 0);
        if (ecar) {
          ecar.hp = Math.max(0, ecar.hp - proj.damage);
          if (rng.chance(0.24)) ecar.fireIntensity = Math.min(100, ecar.fireIntensity + 28);
          if (ecar.hp <= 0 && enemy.crewCount > 1) {
            enemy.crewCount -= 1;
          }
        }
      }
    } else if (!proj.fromPlayer && proj.targetCarId) {
      const car = state.train.cars.find((c) => c.id === proj.targetCarId);
      if (car && car.hp > 0) {
        car.hp = Math.max(0, car.hp - proj.damage);
        if (rng.chance(0.18)) {
          car.fireIntensity = Math.min(100, car.fireIntensity + 26);
          addCombatLog(combat, `Fire broke out in ${car.name}!`, 'warn');
        }
        // Volatile munitions cook-off (Saltmarsh Run!)
        if (car.volatileCrates > 0 && rng.chance(0.32)) {
          const lost = Math.min(car.volatileCrates, rng.int(1, 3));
          car.volatileCrates -= lost;
          combat.munitionsLost += lost;
          car.hp = Math.max(0, car.hp - lost * 4);
          car.fireIntensity = Math.min(100, car.fireIntensity + 30);
          // Deduct from active munitions contract
          const munCtr = state.activeContracts.find((c) => c.volatileMunitions && c.deliveredUnits > 0);
          if (munCtr) {
            munCtr.deliveredUnits = Math.max(0, munCtr.deliveredUnits - lost);
          }
          addCombatLog(
            combat,
            `MUNITIONS COOK-OFF! ${lost} crate(s) detonated in ${car.name}!`,
            'danger',
          );
        }
        if (car.hp <= 0) {
          handlePlayerCarDestroyed(state, car.id);
        }
      }
    }
  }
  combat.projectiles = remainingProjectiles;

  // 9. Simulated In-Car Boarding & Coupling Defense
  stepBoardingMelee(state, dt, rng);

  // 10. Fleeing progress
  if (combat.isFleeing) {
    const grappled = combat.boarders.length > 0 || combat.enemies.some((e) => !e.destroyed && !e.fled && e.grappleProgress > 60);
    if (!grappled) {
      combat.fleeProgress = Math.min(100, combat.fleeProgress + dt * (combat.playerSpeed * 0.48));
      if (combat.fleeProgress >= 100) {
        combat.outcome = 'fled';
        combat.paused = true;
        addCombatLog(combat, 'Broke contact and steamed clear of the ambush!', 'success');
      }
    } else {
      combat.fleeProgress = Math.max(0, combat.fleeProgress - dt * 5);
    }
  }

  checkCombatEnd(state);
}

function handlePlayerCarDestroyed(state: GameState, carId: string): void {
  const combat = state.combat;
  if (!combat) return;
  const idx = state.train.cars.findIndex((c) => c.id === carId);
  if (idx < 0) return;
  const car = state.train.cars[idx];
  if (idx === 0) {
    addCombatLog(combat, 'THE LOCOMOTIVE BOILER HAS RUPTURED! Train wrecked!', 'danger');
    return;
  }

  addCombatLog(combat, `${car.name} was shattered! Crew evacuating to adjacent car!`, 'danger');
  for (const unit of combat.crewUnits) {
    if (unit.carIndex === idx || unit.targetCarIndex === idx) {
      const member = state.crew.find((c) => c.id === unit.crewId && c.alive);
      if (member) {
        member.hp = Math.max(1, member.hp - 18);
        member.morale = Math.max(5, member.morale - 15);
      }
      const safeIdx = Math.max(0, idx - 1);
      unit.carIndex = safeIdx;
      unit.targetCarIndex = safeIdx;
      unit.post = 'car';
    }
  }
}

function stepBoardingMelee(state: GameState, dt: number, rng: SeededRng): void {
  const combat = state.combat;
  if (!combat || combat.boarders.length === 0) return;
  const stats = getTrainStats(state.train);
  const starving = state.supplies.food <= 0;

  const aliveBoarders: EnemyBoarder[] = [];

  for (const boarder of combat.boarders) {
    // Find defenders in the same car OR holding the coupling immediately ahead of this car
    const defenders = combat.crewUnits.filter((u) => {
      if (u.moveProgress > 0) return false;
      if (u.carIndex === boarder.carIndex) return true;
      if (u.post === 'coupling' && u.targetCouplingIndex === boarder.carIndex - 1) return true;
      return false;
    });

    boarder.attackCooldown -= dt;

    if (defenders.length > 0) {
      // Melee exchange!
      if (boarder.attackCooldown <= 0) {
        boarder.attackCooldown = 1.15;
        const targetUnit = rng.pick(defenders);
        const defender = state.crew.find((c) => c.id === targetUnit.crewId && c.alive);
        if (defender) {
          // Holding a coupling grants defensive choke-point reduction!
          const chokeFactor = targetUnit.post === 'coupling' ? 0.65 : 1.0;
          const dmg = Math.max(3, Math.round(boarder.damage * chokeFactor * rng.float(0.85, 1.15)));
          defender.hp = Math.max(0, defender.hp - dmg);
          if (defender.hp <= 0) {
            defender.alive = false;
            combat.crewCasualties.push(defender.name);
            state.stats.crewLost += 1;
            combat.crewUnits = combat.crewUnits.filter((u) => u.crewId !== defender.id);
            addCombatLog(combat, `${defender.name} fell defending ${state.train.cars[boarder.carIndex].name}!`, 'danger');
          }
        }
      }

      // Defenders strike back continuously
      for (const defUnit of defenders) {
        defUnit.actionCooldown -= dt;
        if (defUnit.actionCooldown > 0) continue;
        defUnit.actionCooldown = 1.05;
        const defender = state.crew.find((c) => c.id === defUnit.crewId && c.alive);
        if (!defender) continue;
        const chokeBonus = defUnit.post === 'coupling' ? 1.25 : 1.0;
        const power = getCrewMeleePower(defender, stats.boardingDefenseBonus, starving) * 11 * chokeBonus;
        boarder.hp -= Math.round(power * rng.float(0.85, 1.15));
      }
    } else {
      // Unopposed boarder sabotages car and pushes forward toward engine (car 0)
      const car = state.train.cars[boarder.carIndex];
      if (car && car.hp > 0) {
        car.hp = Math.max(0, car.hp - dt * 4.5);
        if (car.hp <= 0) handlePlayerCarDestroyed(state, car.id);
      }
      if (boarder.carIndex > 0) {
        boarder.pushProgress += dt * 16;
        if (boarder.pushProgress >= 100) {
          boarder.pushProgress = 0;
          boarder.carIndex -= 1;
          addCombatLog(
            combat,
            `${boarder.name} breached the coupling into ${state.train.cars[boarder.carIndex].name}!`,
            'danger',
          );
        }
      }
    }

    if (boarder.hp > 0) {
      aliveBoarders.push(boarder);
    } else {
      addCombatLog(
        combat,
        `Repelled and neutralized ${boarder.name} in ${state.train.cars[boarder.carIndex].name}!`,
        'success',
      );
    }
  }

  combat.boarders = aliveBoarders;
}

function checkCombatEnd(state: GameState): void {
  const combat = state.combat;
  if (!combat || combat.outcome !== 'ongoing') return;

  const engineDead = state.train.cars[0].hp <= 0;
  const crewAllDead = state.crew.every((c) => !c.alive);
  if (engineDead || crewAllDead) {
    combat.outcome = 'defeat';
    combat.paused = true;
    state.runOverReason = engineDead
      ? 'Your locomotive was destroyed in rail combat.'
      : 'Every last hand aboard your train was lost.';
    return;
  }

  const anyEnemyActive = combat.enemies.some((e) => !e.destroyed && !e.fled);
  if (!anyEnemyActive && combat.boarders.length === 0) {
    combat.outcome = 'victory';
    combat.paused = true;
    addCombatLog(combat, 'VICTORY! All hostile rail-vessels silenced or driven off!', 'success');
  }
}
