import type { CrewRole, CrewTraitDef } from '../sim/types.ts';

export const CREW_ROLES: Record<
  CrewRole,
  {
    label: string;
    shortLabel: string;
    baseHp: number;
    baseHireCost: number;
    gunEfficiency: number;
    repairPower: number;
    meleePower: number;
    description: string;
  }
> = {
  engineer: {
    label: 'Engineer',
    shortLabel: 'ENG',
    baseHp: 85,
    baseHireCost: 185,
    gunEfficiency: 0.55,
    repairPower: 1.75,
    meleePower: 0.85,
    description: 'Boosts steam pressure & grade thrust, repairs cars/fires rapidly, rebuilds downed bridges.',
  },
  gunner: {
    label: 'Gunner',
    shortLabel: 'GUN',
    baseHp: 90,
    baseHireCost: 175,
    gunEfficiency: 1.15,
    repairPower: 0.65,
    meleePower: 1.0,
    description: 'Operates turrets at full calibre output and accuracy. Essential for broadside duels.',
  },
  guard: {
    label: 'Guard',
    shortLabel: 'GRD',
    baseHp: 125,
    baseHireCost: 195,
    gunEfficiency: 0.65,
    repairPower: 0.55,
    meleePower: 1.85,
    description: 'Armored marine who holds couplings against boarders and leads boarding raids.',
  },
  laborer: {
    label: 'Laborer',
    shortLabel: 'LAB',
    baseHp: 95,
    baseHireCost: 125,
    gunEfficiency: 0.5,
    repairPower: 1.25,
    meleePower: 1.05,
    description: 'Clears blockades, patches broken rails cheaply, fights fires, and reinforces couplings.',
  },
};

export const CREW_TRAITS: Record<string, CrewTraitDef> = {
  deadeye: {
    id: 'deadeye',
    name: 'Deadeye',
    description: '+22% turret output and faster target acquisition.',
    gunMod: 0.22,
  },
  iron_lungs: {
    id: 'iron_lungs',
    name: 'Iron Lungs',
    description: '35% slower fatigue gain; shrugs off coal smoke and deck fires.',
    fatigueResist: 0.35,
  },
  stout_hearted: {
    id: 'stout_hearted',
    name: 'Stout-Hearted',
    description: '+15% melee strength and steadier morale under heavy fire.',
    meleeMod: 0.15,
    moraleMod: 12,
  },
  jury_rigger: {
    id: 'jury_rigger',
    name: 'Jury-Rigger',
    description: '+35% hull repair and firefighting speed.',
    repairMod: 0.35,
  },
  scrapper: {
    id: 'scrapper',
    name: 'Dockside Scrapper',
    description: '+28% boarding and coupling defense melee damage.',
    meleeMod: 0.28,
  },
  old_rail_hand: {
    id: 'old_rail_hand',
    name: 'Old Rail-Hand',
    description: '+10% gunnery, +15% repair, and calm in badlands ambushes.',
    gunMod: 0.1,
    repairMod: 0.15,
    moraleMod: 8,
  },
  quartermaster: {
    id: 'quartermaster',
    name: 'Lean Rations',
    description: 'Consumes 25% less food on long voyages.',
    foodMod: -0.25,
  },
  powder_monkey: {
    id: 'powder_monkey',
    name: 'Powder-Runner',
    description: '+16% turret output and swift movement between cars.',
    gunMod: 0.16,
    fatigueResist: 0.15,
  },
  stoic: {
    id: 'stoic',
    name: 'Grim Stoic',
    description: 'High morale floor; never panics when hull plating buckles.',
    moraleMod: 18,
  },
};

export const CREW_FIRST_NAMES = [
  'Wren',
  'Harrow',
  'Brigg',
  'Tessa',
  'Kestrel',
  'Marek',
  'Cora',
  'Gideon',
  'Rook',
  'Nessa',
  'Pike',
  'Flint',
  'Maren',
  'Vance',
  'Bramble',
  'Orla',
  'Dax',
  'Sable',
  'Callum',
  'Vesper',
  'Torin',
  'Inez',
  'Jory',
  'Kellan',
  'Faye',
  'Bram',
  'Lark',
  'Tarn',
];

export const CREW_CALLSIGNS = [
  'Soot',
  'Cinder',
  'Coupler',
  'Gasket',
  'Ironjaw',
  'Salt',
  'Sparks',
  'Rivet',
  'Brass',
  'Gravel',
  'Whistle',
  'Shunt',
  'Ties',
  'Brimstone',
  'Valve',
  'Flange',
];

export const CREW_CHATTER: Record<string, string[]> = {
  combat_start: [
    'Smoke on the parallel line! Battle stations!',
    'Boiler pressure rising — say the word, Captain.',
    'Check the couplings and lock the ammo lockers!',
  ],
  grapple: [
    'Grappling hooks on the flank! Guards to the coupling!',
    'Raiders swinging across the rails — hold the car!',
  ],
  victory: [
    'Rail-ship silenced. Salvage crew standing by.',
    'Clear tracks ahead, Captain. She held together.',
  ],
  low_food: [
    'Hardtack is running thin in the mess car, Captain.',
    'Empty bellies make shaky gunners.',
  ],
};
