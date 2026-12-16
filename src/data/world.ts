import type { BiomeType, CommodityType, FactionId } from '../sim/types.ts';

export const FACTIONS: Record<
  FactionId,
  { id: FactionId; name: string; color: string; motto: string; specialty: string }
> = {
  bastion_garrison: {
    id: 'bastion_garrison',
    name: 'Fort Bastion Garrison',
    color: '#c9883b',
    motto: 'Hold the Iron Line',
    specialty: 'Munitions contracts, veteran gunners & guards, artillery refits.',
  },
  saltmarsh_guild: {
    id: 'saltmarsh_guild',
    name: 'Saltmarsh Rail Guild',
    color: '#5fa89a',
    motto: 'Keep the Bridges Standing',
    specialty: 'Freight, bridge reconstruction, workshop cars, fresh surveys.',
  },
  iron_syndicate: {
    id: 'iron_syndicate',
    name: 'Iron Syndicate',
    color: '#c45848',
    motto: 'Steel Pays Steel',
    specialty: 'High-stakes industrial haulage, cheap fuel & materials.',
  },
  free_railers: {
    id: 'free_railers',
    name: 'Free Railers League',
    color: '#b8a05a',
    motto: 'No Crown Owns the Track',
    specialty: 'Passenger escorts, raider bounties, affordable crews.',
  },
};

export const BIOMES: Record<
  BiomeType,
  {
    id: BiomeType;
    name: string;
    groundColor: string;
    accentColor: string;
    mapTint: string;
    raiderBaseline: number;
    description: string;
  }
> = {
  badlands: {
    id: 'badlands',
    name: 'Rust Badlands',
    groundColor: '#3f2e24',
    accentColor: '#664834',
    mapTint: '#9a6845',
    raiderBaseline: 0.42,
    description: 'Red shale plateaus and raider-haunted switches.',
  },
  salt_flats: {
    id: 'salt_flats',
    name: 'Blinded Salt Flats',
    groundColor: '#565046',
    accentColor: '#7b7365',
    mapTint: '#b4aa93',
    raiderBaseline: 0.34,
    description: 'Blinding white crust where parallel tracks run fast and wide.',
  },
  drowned_valley: {
    id: 'drowned_valley',
    name: 'Drowned Valley',
    groundColor: '#293738',
    accentColor: '#3d5456',
    mapTint: '#55797b',
    raiderBaseline: 0.28,
    description: 'Flooded sink-basins spanned by decaying iron trestles.',
  },
  iron_canyon: {
    id: 'iron_canyon',
    name: 'Cinder Gorge',
    groundColor: '#332928',
    accentColor: '#523e3a',
    mapTint: '#805750',
    raiderBaseline: 0.48,
    description: 'Steep grades, soot tunnels, and ambush barricades.',
  },
};

export const COMMODITIES: Record<
  CommodityType,
  { id: CommodityType; name: string; basePrice: number; unit: string; description: string }
> = {
  fuel: {
    id: 'fuel',
    name: 'Coal & Oil',
    basePrice: 12,
    unit: 't',
    description: 'Burns each travel day and powers Full Steam pushes in battle.',
  },
  food: {
    id: 'food',
    name: 'Rations',
    basePrice: 10,
    unit: 'cr',
    description: 'Feeds your crew daily. Running dry slashes morale and efficiency.',
  },
  ammo: {
    id: 'ammo',
    name: 'Shells',
    basePrice: 14,
    unit: 'rd',
    description: 'Artillery shells fired by manned turrets during rail battles.',
  },
  materials: {
    id: 'materials',
    name: 'Iron & Timber',
    basePrice: 18,
    unit: 'u',
    description: 'Repairs hull damage, upgrades the engine, patches tracks, and rebuilds bridges.',
  },
};

export const STATION_NAMES: Array<{
  name: string;
  size: 'outpost' | 'port' | 'fortress';
  faction: FactionId;
  biome: BiomeType;
  description: string;
}> = [
  {
    name: 'Harrow Docks',
    size: 'port',
    faction: 'saltmarsh_guild',
    biome: 'drowned_valley',
    description: 'A sprawling rail-quay of gantry cranes, hiring taverns, and salt-stained freight yards.',
  },
  {
    name: 'Fort Bastion',
    size: 'fortress',
    faction: 'bastion_garrison',
    biome: 'iron_canyon',
    description: 'Besieged rail-citadel anchored to a canyon ridge. Always hungry for munitions.',
  },
  {
    name: 'Deadman’s Crossing',
    size: 'outpost',
    faction: 'free_railers',
    biome: 'badlands',
    description: 'A notorious four-way switchyard where smugglers trade intel and patched rails.',
  },
  {
    name: 'Saltmarsh Depot',
    size: 'port',
    faction: 'saltmarsh_guild',
    biome: 'salt_flats',
    description: 'Brine-caked trestle hub bridging the drowned basin and the white flats.',
  },
  {
    name: 'Cinderforge',
    size: 'fortress',
    faction: 'iron_syndicate',
    biome: 'iron_canyon',
    description: 'Blast-furnace roundhouse belching slag and churning out gun cars.',
  },
  {
    name: 'Redwater Siding',
    size: 'outpost',
    faction: 'free_railers',
    biome: 'drowned_valley',
    description: 'Stilted water-tower town perched above flooded viaducts.',
  },
  {
    name: 'Vulture’s Rest',
    size: 'outpost',
    faction: 'iron_syndicate',
    biome: 'badlands',
    description: 'Scrapyard depot built from wrecked rail-ships and salvaged boiler hulls.',
  },
  {
    name: 'Whitecrust Junction',
    size: 'port',
    faction: 'saltmarsh_guild',
    biome: 'salt_flats',
    description: 'High-speed flatland exchange famous for survey cartographers and tankers.',
  },
  {
    name: 'Garrison Nine',
    size: 'fortress',
    faction: 'bastion_garrison',
    biome: 'badlands',
    description: 'Armored turntable garrison patrolling the eastern frontier lines.',
  },
  {
    name: 'Siltbank Halt',
    size: 'outpost',
    faction: 'free_railers',
    biome: 'drowned_valley',
    description: 'Quiet river-crossing village reliant on escort trains and bridge crews.',
  },
  {
    name: 'Ironhead Terminal',
    size: 'port',
    faction: 'iron_syndicate',
    biome: 'iron_canyon',
    description: 'Deep-cut terminus where Syndicate hauliers price iron high and fuel cheap.',
  },
];

export const SURVEY_BASE_COST = 75;
