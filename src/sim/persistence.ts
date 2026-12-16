import { META_UNLOCKS } from '../data/unlocks.ts';
import type { GameState, MetaUnlocks } from './types.ts';

const SAVE_KEY = 'war_train_active_run_v1';
const META_KEY = 'war_train_meta_unlocks_v1';

const memoryStorage = new Map<string, string>();

function getStorage(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> {
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  return {
    getItem: (k: string) => memoryStorage.get(k) ?? null,
    setItem: (k: string, v: string) => {
      memoryStorage.set(k, v);
    },
    removeItem: (k: string) => {
      memoryStorage.delete(k);
    },
  };
}

export function loadMetaUnlocks(): MetaUnlocks {
  const raw = getStorage().getItem(META_KEY);
  if (!raw) {
    return {
      completedRuns: 0,
      totalContractsCompleted: 0,
      totalBattlesWon: 0,
      unlockedIds: [],
    };
  }
  try {
    const parsed = JSON.parse(raw) as Partial<MetaUnlocks>;
    return {
      completedRuns: parsed.completedRuns ?? 0,
      totalContractsCompleted: parsed.totalContractsCompleted ?? 0,
      totalBattlesWon: parsed.totalBattlesWon ?? 0,
      unlockedIds: Array.isArray(parsed.unlockedIds) ? parsed.unlockedIds : [],
    };
  } catch {
    return {
      completedRuns: 0,
      totalContractsCompleted: 0,
      totalBattlesWon: 0,
      unlockedIds: [],
    };
  }
}

export function saveMetaUnlocks(meta: MetaUnlocks): MetaUnlocks {
  const unlocked = new Set(meta.unlockedIds);
  for (const def of META_UNLOCKS) {
    if (def.unlockCondition(meta)) {
      unlocked.add(def.id);
    }
  }
  const updated: MetaUnlocks = {
    ...meta,
    unlockedIds: [...unlocked],
  };
  getStorage().setItem(META_KEY, JSON.stringify(updated));
  return updated;
}

export function recordRunProgressToMeta(
  delta: { runs?: number; contracts?: number; battles?: number },
): { meta: MetaUnlocks; newlyUnlocked: string[] } {
  const prev = loadMetaUnlocks();
  const prevSet = new Set(prev.unlockedIds);
  const next = saveMetaUnlocks({
    completedRuns: prev.completedRuns + (delta.runs ?? 0),
    totalContractsCompleted: prev.totalContractsCompleted + (delta.contracts ?? 0),
    totalBattlesWon: prev.totalBattlesWon + (delta.battles ?? 0),
    unlockedIds: prev.unlockedIds,
  });
  const newlyUnlocked = next.unlockedIds.filter((id) => !prevSet.has(id));
  return { meta: next, newlyUnlocked };
}

export function serializeRun(state: GameState): string {
  return JSON.stringify(state);
}

export function deserializeRun(json: string): GameState {
  const parsed = JSON.parse(json) as GameState;
  if (!parsed || typeof parsed !== 'object' || !parsed.train || !parsed.map) {
    throw new Error('Invalid War Train save file.');
  }
  return parsed;
}

export function saveRunToStorage(state: GameState): void {
  getStorage().setItem(SAVE_KEY, serializeRun(state));
}

export function loadRunFromStorage(): GameState | null {
  const raw = getStorage().getItem(SAVE_KEY);
  if (!raw) return null;
  try {
    return deserializeRun(raw);
  } catch {
    return null;
  }
}

export function clearSavedRun(): void {
  getStorage().removeItem(SAVE_KEY);
}
