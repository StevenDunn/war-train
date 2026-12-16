export type CarType =
  | 'engine'
  | 'boxcar'
  | 'passenger'
  | 'tanker'
  | 'gun'
  | 'workshop'
  | 'barracks'
  | 'armory';

export type TurretArc = 'forward' | 'broadside' | 'rear';

export type UpgradeTrack = 'boiler' | 'cowcatcher' | 'armor' | 'turretCalibre';

export type CrewRole = 'engineer' | 'gunner' | 'guard' | 'laborer';

export type BiomeType = 'badlands' | 'salt_flats' | 'drowned_valley' | 'iron_canyon';

export type FactionId = 'iron_syndicate' | 'bastion_garrison' | 'saltmarsh_guild' | 'free_railers';

export type ObstacleType = 'none' | 'blockade' | 'damaged_track' | 'downed_bridge';

export type CommodityType = 'fuel' | 'food' | 'ammo' | 'materials';

export type ContractKind = 'freight' | 'munitions' | 'passengers' | 'bridge_repair' | 'raider_hunt';

export type ScreenMode =
  | 'title'
  | 'port'
  | 'map'
  | 'travel'
  | 'encounter'
  | 'combat'
  | 'arrival'
  | 'run_over';

export type ThrottleLevel = 'reverse' | 'slow' | 'cruise' | 'full_steam';

export type SwitchChoice = 'left' | 'straight' | 'right';

export type TrackGrade = 'flat' | 'uphill' | 'downhill';

export type EnemyPositionRole = 'alongside' | 'chaser' | 'ahead';

export interface CarTemplate {
  type: CarType;
  name: string;
  shortLabel: string;
  description: string;
  weight: number;
  baseHp: number;
  cost: number;
  sellValue: number;
  cargoCapacity: number;
  passengerCapacity: number;
  fuelCapacity: number;
  ammoCapacity: number;
  crewCapacity: number;
  hasTurret: boolean;
  defaultArc?: TurretArc;
  repairBonus: number;
  boardingDefenseBonus: number;
  canRebuildBridge: boolean;
}

export interface UpgradeLevelDef {
  level: number;
  name: string;
  cost: number;
  materialsCost: number;
  value: number;
  summary: string;
}

export interface CrewTraitDef {
  id: string;
  name: string;
  description: string;
  gunMod?: number;
  repairMod?: number;
  meleeMod?: number;
  moraleMod?: number;
  fatigueResist?: number;
  foodMod?: number;
}

export interface CrewMember {
  id: string;
  name: string;
  role: CrewRole;
  traitId: string;
  xp: number;
  rank: number; // 1..4
  hp: number;
  maxHp: number;
  morale: number; // 0..100
  fatigue: number; // 0..100 (higher = more tired)
  alive: boolean;
  hireCost: number;
  /** Assigned car ID in train (engine or coupled car) */
  assignedCarId: string | null;
  /** Whether crew is assigned to man the turret on their car (if present) */
  manningTurret: boolean;
  /** Optional coupling index being guarded during combat (between car i and i+1) */
  holdingCouplingIndex: number | null;
}

export interface TrainCar {
  id: string;
  type: CarType;
  name: string;
  hp: number;
  maxHp: number;
  weight: number;
  turretArc?: TurretArc;
  /** Munitions or fragile cargo currently stowed in this car */
  volatileCrates: number;
  fireIntensity: number; // 0..100 during combat
}

export interface EngineUpgrades {
  boiler: number; // 1..4
  cowcatcher: number; // 1..4
  armor: number; // 1..4
  turretCalibre: number; // 1..4
}

export interface TrainState {
  name: string;
  cars: TrainCar[]; // cars[0] is ALWAYS the engine ('engine')
  yardCars: TrainCar[]; // uncoupled cars left in depot yards
  upgrades: EngineUpgrades;
}

export interface Supplies {
  fuel: number;
  food: number;
  ammo: number;
  materials: number;
}

export interface StationNode {
  id: string;
  name: string;
  x: number; // normalized 0..1000 map space
  y: number; // normalized 0..640 map space
  biome: BiomeType;
  faction: FactionId;
  size: 'outpost' | 'port' | 'fortress';
  description: string;
  priceMultipliers: Record<CommodityType, number>;
  hiringPool: CrewMember[];
  marketStock: Supplies;
  availableCars: CarType[];
  contracts: Contract[];
  lastVisitedDay: number | null;
}

export interface EdgeCondition {
  obstacle: ObstacleType;
  obstacleStrength: number; // 1..3
  raiderRisk: number; // 0..1
}

export interface RailEdge {
  id: string;
  from: string;
  to: string;
  distanceDays: number;
  hasBridge: boolean;
  biome: BiomeType;
  grade: TrackGrade;
  truth: EdgeCondition;
  intel: EdgeCondition & {
    ageDays: number;
    surveyed: boolean;
  };
  controlPoints: Array<{ x: number; y: number }>;
}

export interface RailMap {
  seed: number;
  stations: StationNode[];
  edges: RailEdge[];
}

export interface Contract {
  id: string;
  title: string;
  kind: ContractKind;
  originId: string;
  destinationId: string;
  faction: FactionId;
  description: string;
  cargoUnits: number; // crates or passengers or materials needed
  deliveredUnits: number; // tracked if volatile cargo cooks off
  volatileMunitions: boolean;
  rewardScrip: number;
  reputationReward: number;
  deadlineDay: number;
  acceptedDay: number | null;
  requiresBridgeEdgeId?: string;
  completed: boolean;
  failed: boolean;
}

export interface ActiveJourney {
  edgeIds: string[];
  currentEdgeIndex: number;
  daysElapsedOnEdge: number;
  totalDaysOnEdge: number;
  originStationId: string;
  targetStationId: string;
  finalDestinationId: string;
  completedEventsOnEdge: boolean;
}

export interface EncounterChoice {
  id: string;
  label: string;
  description: string;
  disabled?: boolean;
  disabledReason?: string;
  riskTag: 'safe' | 'moderate' | 'high' | 'combat';
}

export interface ActiveEncounter {
  id: string;
  kind: 'blockade' | 'damaged_track' | 'downed_bridge' | 'raider_ambush' | 'derelict';
  title: string;
  subtitle: string;
  description: string;
  edgeId: string;
  strength: number;
  enemyIds?: string[];
  choices: EncounterChoice[];
}

export interface EnemyCarState {
  id: string;
  type: CarType;
  name: string;
  hp: number;
  maxHp: number;
  hasTurret: boolean;
  turretArc?: TurretArc;
  turretCooldown: number;
  fireIntensity: number;
  prizable: boolean;
}

export interface EnemyTrainCombat {
  id: string;
  templateId: string;
  name: string;
  role: EnemyPositionRole;
  lane: number; // 0, 1, 2
  targetLane: number;
  laneVisualY: number; // smooth interpolated lane
  relX: number; // meters relative to player engine (+ ahead, - behind, ~0 alongside)
  speed: number; // m/s
  maxSpeed: number;
  gradePower: number;
  cars: EnemyCarState[];
  crewCount: number;
  maxCrewCount: number;
  grappleProgress: number; // 0..100
  grappledCarId: string | null;
  boardedByPlayer: boolean;
  surrenderedOrCrippled: boolean;
  destroyed: boolean;
  fled: boolean;
  lootScrip: number;
  lootAmmo: number;
  lootFuel: number;
  lootMaterials: number;
  aiDecisionTimer: number;
  morale: number;
}

export interface CombatCrewUnit {
  crewId: string;
  carIndex: number; // current physical car index (0..playerCars.length-1)
  targetCarIndex: number;
  moveProgress: number; // 0..1 when moving between cars
  post: 'turret' | 'car' | 'coupling' | 'boarding_enemy';
  targetCouplingIndex: number | null;
  boardingEnemyId: string | null;
  actionCooldown: number;
}

export interface EnemyBoarder {
  id: string;
  sourceEnemyId: string;
  name: string;
  carIndex: number;
  hp: number;
  maxHp: number;
  damage: number;
  attackCooldown: number;
  pushProgress: number; // tries to push toward engine (car 0)
}

export interface Projectile {
  id: string;
  fromPlayer: boolean;
  x: number; // world-local canvas meters relative to player engine
  laneY: number;
  targetX: number;
  targetLaneY: number;
  progress: number; // 0..1
  speed: number;
  damage: number;
  targetEnemyId?: string;
  targetCarId?: string;
  calibre: number;
}

export interface CombatLogEntry {
  time: number;
  text: string;
  severity: 'info' | 'warn' | 'danger' | 'success';
}

export interface PlayerTurretState {
  carId: string;
  carIndex: number;
  arc: TurretArc;
  cooldown: number;
  maxCooldown: number;
  targetEnemyId: string | null;
  lastFiredAt: number;
  aimAngle: number;
}

export interface CombatState {
  elapsed: number;
  paused: boolean;
  timeScale: 0.5 | 1 | 2;
  biome: BiomeType;
  distanceTraveled: number;
  nextSwitchDistance: number;
  upcomingSwitch: SwitchChoice;
  grade: TrackGrade;
  nextGradeDistance: number;
  playerLane: number; // 0, 1, 2
  playerLaneVisualY: number;
  playerThrottle: ThrottleLevel;
  playerSpeed: number; // m/s
  boilerHeat: number; // 0..100
  turrets: PlayerTurretState[];
  crewUnits: CombatCrewUnit[];
  enemies: EnemyTrainCombat[];
  boarders: EnemyBoarder[];
  projectiles: Projectile[];
  log: CombatLogEntry[];
  munitionsLost: number;
  crewCasualties: string[];
  outcome: 'ongoing' | 'victory' | 'fled' | 'defeat';
  lootCollected: {
    scrip: number;
    ammo: number;
    fuel: number;
    materials: number;
    prizeCars: CarType[];
  };
  fleeProgress: number; // 0..100 when attempting to disengage
  isFleeing: boolean;
  skirmishOnly: boolean;
}

export interface ArrivalReport {
  stationId: string;
  stationName: string;
  contractSettlements: Array<{
    title: string;
    status: 'delivered' | 'partial' | 'late' | 'failed';
    deliveredUnits: number;
    expectedUnits: number;
    scripEarned: number;
    repDelta: number;
  }>;
  prizeCarsAvailable: CarType[];
  travelLog: string[];
}

export interface MetaUnlocks {
  completedRuns: number;
  totalContractsCompleted: number;
  totalBattlesWon: number;
  unlockedIds: string[];
}

export interface RunStats {
  contractsCompleted: number;
  battlesWon: number;
  enemiesBoarded: number;
  crewLost: number;
  distanceDays: number;
  scripEarned: number;
}

export interface GameState {
  version: number;
  seed: number;
  rngState: number;
  day: number;
  screen: ScreenMode;
  scrip: number;
  supplies: Supplies;
  train: TrainState;
  crew: CrewMember[];
  map: RailMap;
  currentStationId: string;
  reputation: Record<FactionId, number>; // -20 .. +100
  activeContracts: Contract[];
  activeJourney: ActiveJourney | null;
  activeEncounter: ActiveEncounter | null;
  combat: CombatState | null;
  arrivalReport: ArrivalReport | null;
  pendingPrizeCars: CarType[];
  log: string[];
  stats: RunStats;
  runOverReason: string | null;
  selectedUnlockIds: string[];
}
