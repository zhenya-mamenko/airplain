import emitter from '@/helpers/emitter';
import { archiveFlight, deleteFlight, insertFlight, setDatabaseRepository, updateFlight } from '@/helpers/sqlite';
import type { Flight } from '@/types';

const mockSyncScheduledFlightReminders = jest.fn();
const mockCancelScheduledFlightReminders = jest.fn();
const mockUpdateStats = jest.fn();
const mockRefreshAchievements = jest.fn();

jest.mock('expo-file-system/legacy', () => ({
  readAsStringAsync: jest.fn(),
}));

jest.mock('@/helpers/notifications', () => ({
  __esModule: true,
  cancelScheduledFlightReminders: (flightId: number | undefined) => mockCancelScheduledFlightReminders(flightId),
  syncScheduledFlightReminders: (flight: any) => mockSyncScheduledFlightReminders(flight),
}));

describe('sqlite notification side effects', () => {
  const createFlight = (overrides: Partial<Flight> = {}): Flight => ({
    airline: 'BA',
    arrivalAirport: 'LHR',
    arrivalAirportTimezone: 'Europe/London',
    arrivalCountry: 'GB',
    departureAirport: 'JFK',
    departureAirportTimezone: 'America/New_York',
    departureCountry: 'US',
    distance: 5540,
    endDatetime: '2099-04-10T20:00:00+00:00',
    extra: {},
    flightId: 7,
    flightNumber: '123',
    info: {},
    isArchived: false,
    recordType: 1,
    startDatetime: '2099-04-10T12:00:00+00:00',
    status: 'scheduled',
    ...overrides,
  });

  const createRepository = () => ({
    archiveFlight: jest.fn(),
    close: jest.fn(),
    deleteFlight: jest.fn(),
    exportFlights: jest.fn(),
    fillDataFromArray: jest.fn(),
    getAchievements: jest.fn(),
    getArchivedFlights: jest.fn(),
    getAirlines: jest.fn(),
    getFlight: jest.fn(),
    getFlights: jest.fn(),
    getRawDatabase: jest.fn(),
    getStats: jest.fn(),
    insertFlight: jest.fn(),
    insertPassengerFromBCBP: jest.fn(),
    isFlightExists: jest.fn(),
    updateFlight: jest.fn(),
    updateFromRecord: jest.fn(),
  });

  beforeEach(() => {
    mockSyncScheduledFlightReminders.mockReset();
    mockCancelScheduledFlightReminders.mockReset();
    mockUpdateStats.mockReset();
    mockRefreshAchievements.mockReset();
    emitter.on('updateStats', mockUpdateStats);
    emitter.on('refreshAchievements', mockRefreshAchievements);
  });

  afterEach(() => {
    emitter.off('updateStats', mockUpdateStats);
    emitter.off('refreshAchievements', mockRefreshAchievements);
    setDatabaseRepository(undefined);
  });

  test('insertFlight syncs scheduled reminders after repository insert', async () => {
    const repository = createRepository();
    repository.insertFlight.mockResolvedValue(true);
    repository.isFlightExists.mockResolvedValue(11);
    setDatabaseRepository(repository as any);

    const flight = createFlight({ flightId: undefined });
    await insertFlight(flight);

    expect(repository.insertFlight).toHaveBeenCalledWith(flight);
    expect(mockSyncScheduledFlightReminders).toHaveBeenCalledWith(expect.objectContaining({ flightId: 11 }));
    expect(mockUpdateStats).not.toHaveBeenCalled();
    expect(mockRefreshAchievements).not.toHaveBeenCalled();
  });

  test('updateFlight syncs scheduled reminders after repository update', async () => {
    const repository = createRepository();
    repository.updateFlight.mockResolvedValue(true);
    setDatabaseRepository(repository as any);

    const flight = createFlight();
    await updateFlight(flight);

    expect(repository.updateFlight).toHaveBeenCalledWith(flight);
    expect(mockSyncScheduledFlightReminders).toHaveBeenCalledWith(flight);
    expect(mockUpdateStats).not.toHaveBeenCalled();
    expect(mockRefreshAchievements).not.toHaveBeenCalled();
  });

  test('archiveFlight cancels reminders when archiving and re-syncs when restoring', async () => {
    const repository = createRepository();
    repository.archiveFlight.mockResolvedValue(undefined);
    repository.getFlight.mockResolvedValue(createFlight({ departureGate: 'A7' }));
    setDatabaseRepository(repository as any);

    await archiveFlight(7, 1);
    await archiveFlight(7, 0);

    expect(mockCancelScheduledFlightReminders).toHaveBeenCalledWith(7);
    expect(mockSyncScheduledFlightReminders).toHaveBeenCalledWith(expect.objectContaining({ flightId: 7 }));
    expect(mockUpdateStats).toHaveBeenCalledTimes(2);
    expect(mockRefreshAchievements).toHaveBeenCalledTimes(2);
  });

  test('deleteFlight cancels reminders after repository delete', async () => {
    const repository = createRepository();
    repository.deleteFlight.mockResolvedValue(true);
    repository.getFlight.mockResolvedValue(createFlight({ isArchived: true }));
    setDatabaseRepository(repository as any);

    await deleteFlight(7);

    expect(repository.deleteFlight).toHaveBeenCalledWith(7);
    expect(mockCancelScheduledFlightReminders).toHaveBeenCalledWith(7);
    expect(mockUpdateStats).toHaveBeenCalledTimes(1);
    expect(mockRefreshAchievements).toHaveBeenCalledTimes(1);
  });

  test('inserted and updated archived flights refresh statistics', async () => {
    const repository = createRepository();
    repository.insertFlight.mockResolvedValue(true);
    repository.isFlightExists.mockResolvedValue(11);
    repository.updateFlight.mockResolvedValue(true);
    setDatabaseRepository(repository as any);

    await insertFlight(createFlight({ flightId: undefined, isArchived: true }));
    await updateFlight(createFlight({ isArchived: true }));

    expect(mockUpdateStats).toHaveBeenCalledTimes(2);
    expect(mockRefreshAchievements).toHaveBeenCalledTimes(2);
  });

  test('deleting an active flight does not refresh statistics', async () => {
    const repository = createRepository();
    repository.deleteFlight.mockResolvedValue(true);
    repository.getFlight.mockResolvedValue(createFlight({ isArchived: false }));
    setDatabaseRepository(repository as any);

    await deleteFlight(7);

    expect(mockUpdateStats).not.toHaveBeenCalled();
    expect(mockRefreshAchievements).not.toHaveBeenCalled();
  });
});
