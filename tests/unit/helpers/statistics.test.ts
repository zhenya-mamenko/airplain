import {
  acknowledgeNewAchievements,
  getFlightsHash,
  getNewAchievements,
  invalidateStatisticsCache,
  loadStatistics,
  resetStatisticsCache,
  takeNewAchievements,
} from '@/helpers/statistics';
import type { AchievementData, StatsData } from '@/types';

const mockFiles = new Map<string, string>();

jest.mock('expo-file-system', () => {
  const getName = (_parent: any, name: string) => name;

  class MockFile {
    exists: boolean;
    private readonly name: string;

    constructor(parent: any, name: string) {
      this.name = getName(parent, name);
      this.exists = mockFiles.has(this.name);
    }

    async text() {
      const value = mockFiles.get(this.name);
      if (value === undefined) {
        throw new Error(`File ${this.name} does not exist`);
      }
      return value;
    }

    write(value: string) {
      mockFiles.set(this.name, value);
      this.exists = true;
    }
  }

  return {
    File: MockFile,
    Paths: {
      cache: {
        uri: 'file:///mock/cache/',
      },
    },
  };
});

const stats: StatsData = {
  all: {
    aircrafts: 1,
    aircraftsData: 'A320:1',
    airlines: 1,
    airlinesData: 'BA:1',
    airports: 2,
    airportsData: 'JFK:1|LHR:1',
    avgDelay: 0,
    avgDistance: 5540,
    avgDuration: 420,
    countries: 2,
    countryCodes: 'US,GB',
    countriesData: 'GB:1|US:1',
    distance: 5540,
    domesticFlights: 0,
    duration: 420,
    flights: 1,
    internationalFlights: 1,
    longHaulFlights: 0,
  },
};

const achievements: AchievementData[] = [
  {
    arrivalAirport: 'LHR',
    departureAirport: 'JFK',
    flightDate: '2026-01-01',
    name: 'US',
  },
];

describe('statistics cache', () => {
  beforeEach(() => {
    mockFiles.clear();
    resetStatisticsCache();
  });

  it('reuses cached SQL results while the flight list hash is unchanged', async () => {
    const repository = {
      getArchivedFlights: jest.fn().mockResolvedValue([{ flight_id: 7, is_archived: 1, status: 'arrived' }]),
      getAchievements: jest.fn().mockResolvedValue(achievements),
      getStats: jest.fn().mockResolvedValue(stats),
    };

    await loadStatistics(repository);
    invalidateStatisticsCache();
    await loadStatistics(repository);
    resetStatisticsCache();
    await loadStatistics(repository);

    expect(repository.getArchivedFlights).toHaveBeenCalledTimes(3);
    expect(repository.getStats).toHaveBeenCalledTimes(1);
    expect(repository.getAchievements).toHaveBeenCalledTimes(1);
    expect(mockFiles.has('statistics.json')).toBe(true);
  });

  it('does not mark achievements as new during the first cache calculation', async () => {
    const repository = {
      getArchivedFlights: jest.fn().mockResolvedValue([{ flight_id: 7, is_archived: 1, status: 'arrived' }]),
      getAchievements: jest.fn().mockResolvedValue(achievements),
      getStats: jest.fn().mockResolvedValue(stats),
    };

    const initial = await loadStatistics(repository);

    expect(takeNewAchievements(initial.achievements)).toEqual([]);
  });

  it('recalculates SQL and exposes only newly added achievements after flights change', async () => {
    const repository = {
      getArchivedFlights: jest
        .fn()
        .mockResolvedValueOnce([{ flight_id: 7, is_archived: 1, status: 'arrived' }])
        .mockResolvedValueOnce([
          { flight_id: 7, is_archived: 1, status: 'arrived' },
          { flight_id: 8, is_archived: 1, status: 'arrived' },
        ]),
      getAchievements: jest
        .fn()
        .mockResolvedValueOnce(achievements)
        .mockResolvedValueOnce([
          ...achievements,
          {
            arrivalAirport: 'FRA',
            departureAirport: 'MUC',
            flightDate: '2026-01-02',
            name: 'DE',
          },
        ]),
      getStats: jest.fn().mockResolvedValue(stats),
    };

    const initial = await loadStatistics(repository);
    expect(takeNewAchievements(initial.achievements)).toEqual([]);

    invalidateStatisticsCache();
    const updated = await loadStatistics(repository);

    expect(repository.getStats).toHaveBeenCalledTimes(2);
    expect(repository.getAchievements).toHaveBeenCalledTimes(2);
    expect(takeNewAchievements(updated.achievements).map((achievement) => achievement.name)).toEqual(['DE']);
    expect(takeNewAchievements(updated.achievements)).toEqual([]);
  });

  it('keeps a pending achievement after a restart until it is acknowledged', async () => {
    const repository = {
      getArchivedFlights: jest
        .fn()
        .mockResolvedValueOnce([{ flight_id: 7, is_archived: 1 }])
        .mockResolvedValueOnce([
          { flight_id: 7, is_archived: 1 },
          { flight_id: 8, is_archived: 1 },
        ])
        .mockResolvedValue([
          { flight_id: 7, is_archived: 1 },
          { flight_id: 8, is_archived: 1 },
        ]),
      getAchievements: jest
        .fn()
        .mockResolvedValueOnce(achievements)
        .mockResolvedValue([
          ...achievements,
          {
            arrivalAirport: 'FRA',
            departureAirport: 'MUC',
            flightDate: '2026-01-02',
            name: 'DE',
          },
        ]),
      getStats: jest.fn().mockResolvedValue(stats),
    };

    await loadStatistics(repository);
    invalidateStatisticsCache();
    const updated = await loadStatistics(repository);

    expect(getNewAchievements(updated.achievements).map((achievement) => achievement.name)).toEqual(['DE']);

    resetStatisticsCache();
    const restarted = await loadStatistics(repository);
    expect(getNewAchievements(restarted.achievements).map((achievement) => achievement.name)).toEqual(['DE']);

    await acknowledgeNewAchievements(['DE']);
    resetStatisticsCache();
    const confirmed = await loadStatistics(repository);
    expect(getNewAchievements(confirmed.achievements)).toEqual([]);
  });

  it('shares an in-flight statistics load between concurrent callers', async () => {
    let resolveFlights: ((flights: any[]) => void) | undefined;
    const repository = {
      getArchivedFlights: jest.fn(
        () =>
          new Promise<any[]>((resolve) => {
            resolveFlights = resolve;
          }),
      ),
      getAchievements: jest.fn().mockResolvedValue(achievements),
      getStats: jest.fn().mockResolvedValue(stats),
    };

    const first = loadStatistics(repository);
    const second = loadStatistics(repository);
    resolveFlights?.([{ flight_id: 7, is_archived: 1 }]);
    await Promise.all([first, second]);

    expect(repository.getArchivedFlights).toHaveBeenCalledTimes(1);
    expect(repository.getStats).toHaveBeenCalledTimes(1);
    expect(repository.getAchievements).toHaveBeenCalledTimes(1);
  });

  it('hashes equivalent flight lists independent of row and object key order', () => {
    const first = [
      { flight_id: 8, is_archived: 1, status: 'arrived' },
      { flight_id: 7, is_archived: 1, status: 'scheduled' },
    ];
    const second = [
      { status: 'scheduled', is_archived: 1, flight_id: 7 },
      { status: 'arrived', is_archived: 1, flight_id: 8 },
    ];

    expect(getFlightsHash(first)).toBe(getFlightsHash(second));
  });

  it('ignores non-archived flights when calculating the statistics hash', () => {
    const archived = [{ flight_id: 7, is_archived: 1, status: 'arrived' }];
    const withActiveFlight = [
      ...archived,
      { flight_id: 8, is_archived: 0, status: 'scheduled', start_datetime: '2099-01-01' },
    ];

    expect(getFlightsHash(withActiveFlight)).toBe(getFlightsHash(archived));
  });
});
