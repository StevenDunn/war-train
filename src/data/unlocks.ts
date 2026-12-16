export interface MetaUnlockDef {
  id: string;
  name: string;
  description: string;
  requirementText: string;
  unlockCondition: (stats: {
    completedRuns: number;
    totalContractsCompleted: number;
    totalBattlesWon: number;
  }) => boolean;
}

export const META_UNLOCKS: MetaUnlockDef[] = [
  {
    id: 'starter_workshop',
    name: 'Yard Workshop Car',
    description: 'Begin the run with a spare Workshop Car waiting in the yard.',
    requirementText: 'Win 1 rail battle across any run.',
    unlockCondition: (s) => s.totalBattlesWon >= 1,
  },
  {
    id: 'veteran_gunner',
    name: 'Veteran Deadeye Gunner',
    description: 'Start with an extra Rank-2 Deadeye Gunner already signed to your manifest.',
    requirementText: 'Complete 2 contracts across any runs.',
    unlockCondition: (s) => s.totalContractsCompleted >= 2,
  },
  {
    id: 'fresh_charts',
    name: 'Guild Chart Fragments',
    description: 'Start with fresh survey intelligence on all lines within 2 hops of Harrow Docks.',
    requirementText: 'Complete 1 run or 3 contracts.',
    unlockCondition: (s) => s.completedRuns >= 1 || s.totalContractsCompleted >= 3,
  },
  {
    id: 'spiked_cowcatcher',
    name: 'Salvaged Spiked Ram',
    description: 'Start with Cowcatcher Level 2 already bolted to your locomotive.',
    requirementText: 'Win 3 rail battles across any runs.',
    unlockCondition: (s) => s.totalBattlesWon >= 3,
  },
];
