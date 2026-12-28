import type { SkImage, SkPath } from '@shopify/react-native-skia';

import { makeAchievementsHash, notifyNewAchievements } from '@/helpers/achievements';
import { showAchievementNotification } from '@/helpers/notifications';
import { acknowledgeNewAchievements, getNewAchievements } from '@/helpers/statistics';
import type { AchievementData } from '@/types';

jest.mock('@shopify/react-native-skia', () => ({
  Skia: {},
}));

jest.mock('@/helpers/notifications', () => ({
  showAchievementNotification: jest.fn(),
}));

jest.mock('@/helpers/statistics', () => ({
  acknowledgeNewAchievements: jest.fn(),
  getNewAchievements: jest.fn(),
}));

jest.mock('@/helpers/sqlite', () => ({
  getStatistics: jest.fn(),
}));

jest.mock('@/helpers/localization', () => ({
  __esModule: true,
  default: jest.fn((key: string) => key),
}));

const mockShowAchievementNotification = jest.mocked(showAchievementNotification);
const mockAcknowledgeNewAchievements = jest.mocked(acknowledgeNewAchievements);
const mockGetNewAchievements = jest.mocked(getNewAchievements);

const achievement: AchievementData = {
  arrivalAirport: 'LHR',
  departureAirport: 'JFK',
  flightDate: '2026-01-01',
  name: 'island',
};

const makePath = (value: string) =>
  ({
    toSVGString: jest.fn(() => value),
  }) as unknown as SkPath;

const makeImage = (value: string) =>
  ({
    encodeToBase64: jest.fn(() => value),
  }) as unknown as SkImage;

describe('achievement helpers', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAcknowledgeNewAchievements.mockResolvedValue();
    mockGetNewAchievements.mockReturnValue([achievement]);
  });

  it('acknowledges only delivered achievement notifications', async () => {
    mockShowAchievementNotification.mockResolvedValue(true);

    await notifyNewAchievements([achievement]);

    expect(mockShowAchievementNotification).toHaveBeenCalledWith('island', 'achievements.island');
    expect(mockAcknowledgeNewAchievements).toHaveBeenCalledWith(['island']);
  });

  it('keeps achievements pending when delivery is denied or fails', async () => {
    mockShowAchievementNotification.mockResolvedValueOnce(false).mockRejectedValueOnce(new Error('failed'));
    const secondAchievement = { ...achievement, name: 'domestic' };
    mockGetNewAchievements.mockReturnValue([achievement, secondAchievement]);
    const warn = jest.spyOn(console, 'warn').mockImplementation();

    await notifyNewAchievements([achievement, secondAchievement]);

    expect(mockAcknowledgeNewAchievements).toHaveBeenCalledWith([]);
    expect(warn).toHaveBeenCalledWith('Failed to send achievement notification', expect.any(Error));
    warn.mockRestore();
  });

  it('does not duplicate notifications from concurrent preparation calls', async () => {
    let resolveDelivery: ((delivered: boolean) => void) | undefined;
    mockShowAchievementNotification.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveDelivery = resolve;
        }),
    );

    const first = notifyNewAchievements([achievement]);
    const second = notifyNewAchievements([achievement]);
    expect(mockShowAchievementNotification).toHaveBeenCalledTimes(1);

    resolveDelivery?.(true);
    await Promise.all([first, second]);

    expect(mockAcknowledgeNewAchievements).toHaveBeenCalledTimes(1);
    expect(mockAcknowledgeNewAchievements).toHaveBeenCalledWith(['island']);
  });

  it('builds the same cache hash for an equivalent achievement order', () => {
    const image = makeImage('background');
    const colors = { dark: { gold: '#111111' }, light: { gold: '#ffffff' } };
    const first = makeAchievementsHash(
      400,
      500,
      [
        { id: 'island', paths: [makePath('M0 0')] },
        { id: 'US', paths: [makePath('M1 1')] },
      ],
      colors,
      image,
    );
    const reordered = makeAchievementsHash(
      400,
      500,
      [
        { id: 'US', paths: [makePath('M1 1')] },
        { id: 'island', paths: [makePath('M0 0')] },
      ],
      colors,
      image,
    );

    expect(reordered).toBe(first);
  });

  it.each([
    {
      name: 'SVG paths',
      achievements: [{ id: 'island', paths: [makePath('M0 1')] }],
      colors: { dark: { gold: '#111111' }, light: { gold: '#ffffff' } },
      image: makeImage('background'),
    },
    {
      name: 'theme colors',
      achievements: [{ id: 'island', paths: [makePath('M0 0')] }],
      colors: { dark: { gold: '#000000' }, light: { gold: '#ffffff' } },
      image: makeImage('background'),
    },
    {
      name: 'background pixels',
      achievements: [{ id: 'island', paths: [makePath('M0 0')] }],
      colors: { dark: { gold: '#111111' }, light: { gold: '#ffffff' } },
      image: makeImage('different-background'),
    },
  ])('invalidates the cache when $name change', ({ achievements, colors, image }) => {
    const original = makeAchievementsHash(
      400,
      500,
      [{ id: 'island', paths: [makePath('M0 0')] }],
      { dark: { gold: '#111111' }, light: { gold: '#ffffff' } },
      makeImage('background'),
    );

    expect(makeAchievementsHash(400, 500, achievements, colors, image)).not.toBe(original);
  });
});
