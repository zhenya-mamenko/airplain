import { File, Paths } from 'expo-file-system';

import { cyrb64Hash } from '@/helpers/algs';
import type { AchievementData, StatsData } from '@/types';

const CACHE_VERSION = 3;
const CACHE_FILE = 'statistics.json';

export interface StatisticsRepository {
  getAchievements(): Promise<AchievementData[]>;
  getArchivedFlights(): Promise<any[]>;
  getStats(): Promise<StatsData>;
}

interface StatisticsCache {
  achievements: AchievementData[];
  flightsHash: string;
  pendingAchievements: AchievementData[];
  stats: StatsData;
  version: number;
}

export interface StatisticsSnapshot extends StatisticsCache {}

let memoryCache: StatisticsCache | undefined;
let loadingPromise: Promise<StatisticsSnapshot> | undefined;
let cacheIsDirty = false;
let pendingNewAchievements = new Map<string, AchievementData>();

const isAchievementData = (value: unknown): value is AchievementData => {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const achievement = value as Partial<AchievementData>;
  return (
    typeof achievement.name === 'string' &&
    typeof achievement.flightDate === 'string' &&
    typeof achievement.departureAirport === 'string' &&
    typeof achievement.arrivalAirport === 'string'
  );
};

const normalizeForHash = (value: any): any => {
  if (Array.isArray(value)) {
    return value.map(normalizeForHash);
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, normalizeForHash(value[key])]),
    );
  }
  return value;
};

export const getFlightsHash = (flights: any[]): string => {
  const normalized = flights
    .filter((flight) => flight.is_archived === 1 || flight.isArchived === true || flight.isArchived === 1)
    .map(normalizeForHash)
    .sort((a, b) => {
      const aId = String(a.flight_id ?? '');
      const bId = String(b.flight_id ?? '');
      return aId.localeCompare(bId);
    });
  return cyrb64Hash(JSON.stringify(normalized));
};

const readCache = async (): Promise<StatisticsCache | undefined> => {
  const file = new File(Paths.cache, CACHE_FILE);
  if (!file.exists) {
    return undefined;
  }

  try {
    const cache = JSON.parse(await file.text()) as StatisticsCache;
    if (
      cache.version !== CACHE_VERSION ||
      typeof cache.flightsHash !== 'string' ||
      !cache.stats ||
      !Array.isArray(cache.achievements) ||
      !cache.achievements.every(isAchievementData) ||
      !Array.isArray(cache.pendingAchievements) ||
      !cache.pendingAchievements.every(isAchievementData)
    ) {
      console.warn('Ignoring invalid statistics cache');
      return undefined;
    }
    return cache;
  } catch (error) {
    console.warn('Failed to read statistics cache', error);
    return undefined;
  }
};

const writeCache = async (cache: StatisticsCache) => {
  try {
    const file = new File(Paths.cache, CACHE_FILE);
    file.write(JSON.stringify(cache), { encoding: 'utf8' });
  } catch (error) {
    console.warn('Failed to write statistics cache', error);
  }
};

const rememberNewAchievements = (previous: AchievementData[] | undefined, next: AchievementData[]) => {
  if (!previous) {
    return;
  }

  const previousNames = new Set(previous.map((achievement) => achievement.name));
  next.forEach((achievement) => {
    if (!previousNames.has(achievement.name)) {
      pendingNewAchievements.set(achievement.name, achievement);
    }
  });
};

const restorePendingAchievements = (achievements: AchievementData[]) => {
  achievements.forEach((achievement) => {
    pendingNewAchievements.set(achievement.name, achievement);
  });
};

const retainCurrentPendingAchievements = (currentAchievements: AchievementData[]) => {
  const currentNames = new Set(currentAchievements.map((achievement) => achievement.name));
  pendingNewAchievements.forEach((_achievement, name) => {
    if (!currentNames.has(name)) {
      pendingNewAchievements.delete(name);
    }
  });
};

export const loadStatistics = async (repository: StatisticsRepository): Promise<StatisticsSnapshot> => {
  if (loadingPromise) {
    return loadingPromise;
  }

  loadingPromise = (async () => {
    const flights = await repository.getArchivedFlights();
    const flightsHash = getFlightsHash(flights);

    if (!cacheIsDirty && memoryCache?.flightsHash === flightsHash) {
      return memoryCache;
    }

    const fileCache = await readCache();
    if (fileCache) {
      restorePendingAchievements(fileCache.pendingAchievements);
    }
    if (fileCache?.flightsHash === flightsHash) {
      memoryCache = fileCache;
      retainCurrentPendingAchievements(fileCache.achievements);
      cacheIsDirty = false;
      return fileCache;
    }

    const [stats, achievements] = await Promise.all([repository.getStats(), repository.getAchievements()]);
    const previousAchievements = memoryCache?.achievements ?? fileCache?.achievements;
    if (previousAchievements) {
      rememberNewAchievements(previousAchievements, achievements);
    }
    retainCurrentPendingAchievements(achievements);

    const cache: StatisticsCache = {
      achievements,
      flightsHash,
      pendingAchievements: [...pendingNewAchievements.values()],
      stats,
      version: CACHE_VERSION,
    };
    memoryCache = cache;
    cacheIsDirty = false;
    await writeCache(cache);
    return cache;
  })();

  try {
    return await loadingPromise;
  } finally {
    loadingPromise = undefined;
  }
};

export const getNewAchievements = (currentAchievements: AchievementData[]): AchievementData[] => {
  const currentNames = new Set(currentAchievements.map((achievement) => achievement.name));
  return [...pendingNewAchievements.values()].filter((achievement) => currentNames.has(achievement.name));
};

const persistPendingAchievements = async () => {
  if (!memoryCache) {
    return;
  }

  memoryCache = {
    ...memoryCache,
    pendingAchievements: [...pendingNewAchievements.values()],
  };
  await writeCache(memoryCache);
};

export const acknowledgeNewAchievements = async (achievementNames: string[]) => {
  let changed = false;
  achievementNames.forEach((achievementName) => {
    changed = pendingNewAchievements.delete(achievementName) || changed;
  });
  if (changed) {
    await persistPendingAchievements();
  }
};

export const takeNewAchievements = (currentAchievements: AchievementData[]): AchievementData[] => {
  const achievements = getNewAchievements(currentAchievements);
  void acknowledgeNewAchievements(achievements.map((achievement) => achievement.name));
  return achievements;
};

export const invalidateStatisticsCache = () => {
  cacheIsDirty = true;
};

export const resetStatisticsCache = () => {
  memoryCache = undefined;
  loadingPromise = undefined;
  cacheIsDirty = false;
  pendingNewAchievements = new Map();
};
