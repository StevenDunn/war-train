import type { CarType, EnemyPositionRole, TurretArc } from '../sim/types.ts';

export interface EnemyCarBlueprint {
  type: CarType;
  name: string;
  hp: number;
  hasTurret: boolean;
  turretArc?: TurretArc;
  prizable: boolean;
}

export interface EnemyTrainTemplate {
  id: string;
  name: string;
  role: EnemyPositionRole;
  tier: 1 | 2 | 3;
  maxSpeed: number;
  gradePower: number;
  crewCount: number;
  lootScrip: number;
  lootAmmo: number;
  lootFuel: number;
  lootMaterials: number;
  cars: EnemyCarBlueprint[];
  description: string;
}

export const ENEMY_TEMPLATES: Record<string, EnemyTrainTemplate> = {
  raider_railship: {
    id: 'raider_railship',
    name: 'Salt-Corsair Rail-Ship',
    role: 'alongside',
    tier: 1,
    maxSpeed: 28,
    gradePower: 1.0,
    crewCount: 5,
    lootScrip: 310,
    lootAmmo: 16,
    lootFuel: 12,
    lootMaterials: 6,
    description: 'Twin-turret raider broadsider that matches speed and throws grappling lines.',
    cars: [
      { type: 'engine', name: 'Corsair Engine', hp: 72, hasTurret: true, turretArc: 'broadside', prizable: false },
      { type: 'gun', name: 'Broadside Car', hp: 62, hasTurret: true, turretArc: 'broadside', prizable: true },
      { type: 'boxcar', name: 'Plunder Boxcar', hp: 54, hasTurret: false, prizable: true },
    ],
  },
  light_chaser: {
    id: 'light_chaser',
    name: 'Rust-Hound Chaser',
    role: 'chaser',
    tier: 1,
    maxSpeed: 31,
    gradePower: 0.78,
    crewCount: 3,
    lootScrip: 170,
    lootAmmo: 10,
    lootFuel: 8,
    lootMaterials: 3,
    description: 'Nimble rear pursuit rail-craft with a prow cannon. Struggles up steep grades.',
    cars: [
      { type: 'engine', name: 'Hound Engine', hp: 58, hasTurret: true, turretArc: 'forward', prizable: false },
      { type: 'tanker', name: 'Fuel Tender', hp: 44, hasTurret: false, prizable: true },
    ],
  },
  blockade_gunboat: {
    id: 'blockade_gunboat',
    name: 'Iron-Spike Interceptor',
    role: 'ahead',
    tier: 2,
    maxSpeed: 26,
    gradePower: 1.05,
    crewCount: 4,
    lootScrip: 260,
    lootAmmo: 14,
    lootFuel: 10,
    lootMaterials: 6,
    description: 'Holds the track ahead with a heavy stern gun, forcing forward firepower or a track switch.',
    cars: [
      { type: 'engine', name: 'Spike Engine', hp: 76, hasTurret: false, prizable: false },
      { type: 'gun', name: 'Aft Bastion', hp: 68, hasTurret: true, turretArc: 'rear', prizable: true },
    ],
  },
  dread_broadsider: {
    id: 'dread_broadsider',
    name: 'Cinder-Baron Brigantine',
    role: 'alongside',
    tier: 2,
    maxSpeed: 29,
    gradePower: 1.15,
    crewCount: 7,
    lootScrip: 480,
    lootAmmo: 22,
    lootFuel: 18,
    lootMaterials: 10,
    description: 'Heavily plated three-gun pirate rail-ship packed with boarding marines.',
    cars: [
      { type: 'engine', name: 'Baron Engine', hp: 96, hasTurret: true, turretArc: 'broadside', prizable: false },
      { type: 'gun', name: 'Port Battery', hp: 78, hasTurret: true, turretArc: 'broadside', prizable: true },
      { type: 'armory', name: 'Marine Armory', hp: 72, hasTurret: false, prizable: true },
      { type: 'gun', name: 'Stern Battery', hp: 74, hasTurret: true, turretArc: 'broadside', prizable: true },
    ],
  },
  heavy_pursuer: {
    id: 'heavy_pursuer',
    name: 'Ash-Jackal Rammer',
    role: 'chaser',
    tier: 2,
    maxSpeed: 33,
    gradePower: 0.94,
    crewCount: 4,
    lootScrip: 240,
    lootAmmo: 14,
    lootFuel: 12,
    lootMaterials: 5,
    description: 'Twin-boiler pursuit hunter armed with a heavy forward cannon.',
    cars: [
      { type: 'engine', name: 'Jackal Engine', hp: 78, hasTurret: true, turretArc: 'forward', prizable: false },
      { type: 'gun', name: 'Chase Battery', hp: 62, hasTurret: true, turretArc: 'forward', prizable: true },
    ],
  },
  iron_dreadnought: {
    id: 'iron_dreadnought',
    name: 'Red-Line Dreadnought',
    role: 'alongside',
    tier: 3,
    maxSpeed: 27,
    gradePower: 1.25,
    crewCount: 9,
    lootScrip: 720,
    lootAmmo: 30,
    lootFuel: 24,
    lootMaterials: 15,
    description: 'Syndicate war-train carrying broadside artillery, workshop, and elite boarders.',
    cars: [
      { type: 'engine', name: 'Dreadnought Core', hp: 125, hasTurret: true, turretArc: 'broadside', prizable: false },
      { type: 'gun', name: 'Forward Broadside', hp: 92, hasTurret: true, turretArc: 'broadside', prizable: true },
      { type: 'workshop', name: 'Field Forge', hp: 82, hasTurret: false, prizable: true },
      { type: 'gun', name: 'Aft Broadside', hp: 90, hasTurret: true, turretArc: 'broadside', prizable: true },
    ],
  },
};

export interface EncounterWaveDef {
  id: string;
  title: string;
  tier: 1 | 2 | 3;
  enemyIds: string[];
  description: string;
}

export const ENCOUNTER_WAVES: EncounterWaveDef[] = [
  {
    id: 'saltmarsh_pincer',
    title: 'Raider Pincer on the Parallel Line',
    tier: 1,
    enemyIds: ['raider_railship', 'light_chaser'],
    description: 'Smoke on the parallel line! A Salt-Corsair rail-ship pulls alongside while a Rust-Hound chaser closes from behind.',
  },
  {
    id: 'lone_corsair',
    title: 'Broadside Corsair',
    tier: 1,
    enemyIds: ['raider_railship'],
    description: 'A Salt-Corsair rail-ship switches onto the adjacent rail, gunports slamming open.',
  },
  {
    id: 'blockade_trap',
    title: 'Track-Ahead Ambush',
    tier: 2,
    enemyIds: ['blockade_gunboat', 'light_chaser'],
    description: 'An Iron-Spike Interceptor blocks the main line ahead while a chaser snaps at your rear coupling!',
  },
  {
    id: 'baron_fleet',
    title: 'Cinder-Baron Boarding Party',
    tier: 2,
    enemyIds: ['dread_broadsider', 'heavy_pursuer'],
    description: 'The Cinder-Baron Brigantine matches your steam with grappling hooks ready, flanked by an Ash-Jackal pursuer.',
  },
  {
    id: 'redline_dreadnought',
    title: 'Red-Line Dreadnought',
    tier: 3,
    enemyIds: ['iron_dreadnought', 'blockade_gunboat'],
    description: 'A Syndicate war-train rolls out of the iron fog with an interceptor escorting the forward switch.',
  },
];
