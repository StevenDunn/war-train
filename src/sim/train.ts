import { CAR_TEMPLATES, UPGRADE_TRACKS } from '../data/cars.ts';
import type { CarType, EngineUpgrades, TrainCar, TrainState, TurretArc, UpgradeTrack } from './types.ts';

let carUidCounter = 1;

export function makeCar(type: CarType, armorLevel = 1, customArc?: TurretArc, customId?: string): TrainCar {
  const tpl = CAR_TEMPLATES[type];
  const armorHpBonus = 1 + (armorLevel - 1) * 0.15;
  const maxHp = Math.round(tpl.baseHp * armorHpBonus);
  return {
    id: customId ?? `car_${type}_${carUidCounter++}`,
    type,
    name: tpl.name,
    hp: maxHp,
    maxHp,
    weight: tpl.weight,
    turretArc: tpl.hasTurret ? customArc ?? tpl.defaultArc : undefined,
    volatileCrates: 0,
    fireIntensity: 0,
  };
}

export function createStarterTrain(spikedCowcatcher = false, starterWorkshop = false): TrainState {
  const upgrades: EngineUpgrades = {
    boiler: 1,
    cowcatcher: spikedCowcatcher ? 2 : 1,
    armor: 1,
    turretCalibre: 1,
  };

  // Matches the design doc's tactical flexibility right from Day 1:
  // Engine (fwd gun) + Broadside Gun + Armored Boxcar + Passenger Coach + Rear Gun
  // Total weight: 16 + 14 + 12 + 16 = 58t / 64t pull cap!
  // Plus a Workshop Car in the yard if unlocked (or buyable in port).
  const cars: TrainCar[] = [
    makeCar('engine', upgrades.armor, 'forward', 'car_engine_0'),
    makeCar('gun', upgrades.armor, 'broadside', 'car_gun_fwd'),
    makeCar('boxcar', upgrades.armor, undefined, 'car_box_main'),
    makeCar('passenger', upgrades.armor, undefined, 'car_pax_main'),
    makeCar('gun', upgrades.armor, 'rear', 'car_gun_rear'),
  ];

  const yardCars: TrainCar[] = [];
  if (starterWorkshop) {
    yardCars.push(makeCar('workshop', upgrades.armor, undefined, 'car_wrk_starter'));
  }

  return {
    name: 'HMS Iron Hound',
    cars,
    yardCars,
    upgrades,
  };
}

export interface TrainDerivedStats {
  totalWeight: number;
  pullingPower: number;
  overweightBy: number;
  cargoCapacity: number;
  passengerCapacity: number;
  fuelCapacity: number;
  ammoCapacity: number;
  crewCapacity: number;
  turretCount: number;
  cowcatcherRating: number;
  armorMitigation: number;
  calibreMultiplier: number;
  gradePower: number;
  repairBonus: number;
  boardingDefenseBonus: number;
  hasWorkshop: boolean;
  totalHp: number;
  totalMaxHp: number;
  fuelPerDay: number;
}

export function getTrainStats(train: TrainState): TrainDerivedStats {
  const boilerDef = UPGRADE_TRACKS.boiler.levels[train.upgrades.boiler - 1];
  const cowDef = UPGRADE_TRACKS.cowcatcher.levels[train.upgrades.cowcatcher - 1];
  const armorDef = UPGRADE_TRACKS.armor.levels[train.upgrades.armor - 1];
  const calibreDef = UPGRADE_TRACKS.turretCalibre.levels[train.upgrades.turretCalibre - 1];

  let totalWeight = 0;
  let cargoCapacity = 0;
  let passengerCapacity = 0;
  let fuelCapacity = 0;
  let ammoCapacity = 0;
  let crewCapacity = 0;
  let turretCount = 0;
  let repairBonus = 0;
  let boardingDefenseBonus = 0;
  let hasWorkshop = false;
  let totalHp = 0;
  let totalMaxHp = 0;

  for (const car of train.cars) {
    const tpl = CAR_TEMPLATES[car.type];
    totalWeight += car.weight;
    cargoCapacity += tpl.cargoCapacity;
    passengerCapacity += tpl.passengerCapacity;
    fuelCapacity += tpl.fuelCapacity;
    ammoCapacity += tpl.ammoCapacity;
    crewCapacity += tpl.crewCapacity;
    if (tpl.hasTurret) turretCount += 1;
    repairBonus += tpl.repairBonus;
    boardingDefenseBonus += tpl.boardingDefenseBonus;
    if (tpl.canRebuildBridge) hasWorkshop = true;
    totalHp += car.hp;
    totalMaxHp += car.maxHp;
  }

  const pullingPower = boilerDef.value;
  const overweightBy = Math.max(0, totalWeight - pullingPower);
  const weightRatio = totalWeight / Math.max(1, pullingPower);
  const fuelPerDay = Math.max(3, Math.round(4 + weightRatio * 4));
  const gradePower = 1 + (train.upgrades.boiler - 1) * 0.19 - Math.max(0, weightRatio - 0.85) * 0.25;

  return {
    totalWeight,
    pullingPower,
    overweightBy,
    cargoCapacity,
    passengerCapacity,
    fuelCapacity,
    ammoCapacity,
    crewCapacity,
    turretCount,
    cowcatcherRating: cowDef.value,
    armorMitigation: armorDef.value,
    calibreMultiplier: calibreDef.value,
    gradePower: Math.max(0.55, gradePower),
    repairBonus,
    boardingDefenseBonus,
    hasWorkshop,
    totalHp,
    totalMaxHp,
    fuelPerDay,
  };
}

export function getUpgradeNextLevel(train: TrainState, track: UpgradeTrack) {
  const current = train.upgrades[track];
  const levels = UPGRADE_TRACKS[track].levels;
  if (current >= levels.length) return null;
  return levels[current];
}

export function applyArmorUpgradeToCars(train: TrainState): void {
  const mult = 1 + (train.upgrades.armor - 1) * 0.15;
  for (const car of [...train.cars, ...train.yardCars]) {
    const tpl = CAR_TEMPLATES[car.type];
    const oldMax = car.maxHp;
    const newMax = Math.round(tpl.baseHp * mult);
    const delta = Math.max(0, newMax - oldMax);
    car.maxHp = newMax;
    car.hp = Math.min(newMax, car.hp + delta);
  }
}

export function moveCarOrder(train: TrainState, carId: string, direction: -1 | 1): boolean {
  const idx = train.cars.findIndex((c) => c.id === carId);
  if (idx <= 0) return false; // cannot move engine
  const nextIdx = idx + direction;
  if (nextIdx <= 0 || nextIdx >= train.cars.length) return false;
  const [car] = train.cars.splice(idx, 1);
  train.cars.splice(nextIdx, 0, car);
  return true;
}

export function toggleGunCarArc(train: TrainState, carId: string): boolean {
  const car = train.cars.find((c) => c.id === carId);
  if (!car || car.type !== 'gun') return false;
  car.turretArc = car.turretArc === 'broadside' ? 'rear' : 'broadside';
  return true;
}

export function storeCarInYard(train: TrainState, carId: string): TrainCar | null {
  const idx = train.cars.findIndex((c) => c.id === carId);
  if (idx <= 0) return null;
  const [car] = train.cars.splice(idx, 1);
  train.yardCars.push(car);
  return car;
}

export function coupleCarFromYard(train: TrainState, carId: string): { ok: boolean; reason?: string } {
  const idx = train.yardCars.findIndex((c) => c.id === carId);
  if (idx < 0) return { ok: false, reason: 'Car not found in yard.' };
  const car = train.yardCars[idx];
  const stats = getTrainStats(train);
  if (stats.totalWeight + car.weight > stats.pullingPower) {
    return {
      ok: false,
      reason: `Overweight by ${stats.totalWeight + car.weight - stats.pullingPower}t. Upgrade Boiler or uncouple another car.`,
    };
  }
  train.yardCars.splice(idx, 1);
  train.cars.push(car);
  return { ok: true };
}

/**
 * Core gun output formula from the design doc:
 * gun output = crew_efficiency * calibre * ammo_factor
 */
export function computeGunOutput(crewEfficiency: number, calibreMultiplier: number, hasAmmo: boolean): number {
  if (!hasAmmo || crewEfficiency <= 0) return 0;
  return crewEfficiency * calibreMultiplier * 1.0;
}
