import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';

import * as Sharing from 'expo-sharing';
import { captureRef } from 'react-native-view-shot';

import Stats, { Top10Card } from '@/components/Stats';
import { getStats } from '@/helpers/sqlite';

jest.mock('react-native-reanimated', () => {
  const { Text, View } = require('react-native');
  return {
    __esModule: true,
    default: {
      Text,
      View,
      createAnimatedComponent: (Component: unknown) => Component,
    },
    useAnimatedStyle: () => ({}),
    useSharedValue: (value: unknown) => ({ value }),
    withTiming: (value: unknown) => value,
  };
});
jest.mock('react-native-worklets', () => ({
  scheduleOnRN: (callback: (...args: unknown[]) => unknown, ...args: unknown[]) => callback(...args),
}));
jest.mock('react-native-gesture-handler', () => {
  const { Pressable, View } = require('react-native');
  const panGesture = {
    minDistance: () => panGesture,
    onEnd: () => panGesture,
  };
  return {
    Gesture: {
      Pan: () => panGesture,
    },
    GestureDetector: View,
    GestureHandlerRootView: View,
    Pressable,
  };
});
jest.mock('react-native-view-shot', () => ({
  captureRef: jest.fn(),
}));
jest.mock('@expo/vector-icons/MaterialCommunityIcons', () => 'MaterialCommunityIcons');
jest.mock('expo-router', () => ({
  router: {
    push: jest.fn(),
  },
}));
jest.mock('expo-sharing', () => ({
  isAvailableAsync: jest.fn(() => Promise.resolve(false)),
  shareAsync: jest.fn(),
}));
jest.mock('expo-image', () => ({ Image: 'Image' }));
jest.mock('@/helpers/localization', () => ({
  __esModule: true,
  default: (key: string) => key,
  useLocale: () => 'en',
}));
jest.mock('@/helpers/airdata', () => ({
  airlineLogoUri: () => '',
  getAirlineData: () => undefined,
  getAirportData: () => undefined,
}));
jest.mock('@/helpers/sqlite', () => ({
  getStats: jest.fn(),
}));
jest.mock('react-native-picasso', () => {
  const { Image, Text, View } = require('react-native');
  return {
    createPicassoComponent: (Component: unknown) => Component ?? Image,
    Text,
    View,
  };
});
jest.mock('@/hooks/useColors', () => ({
  useThemeColor: jest.fn((key: string) => key),
}));

describe('Top10Card', () => {
  it('keeps hooks stable when statistics change from empty to populated', () => {
    const props = {
      animatedStyle: {},
      caption: 'aircrafts',
      data: [] as Array<unknown>,
    };
    const screen = render(<Top10Card {...props} />);

    expect(screen.toJSON()).toBeNull();

    screen.rerender(
      <Top10Card
        {...props}
        data={[
          {
            aircraft: 'A320',
            count: 1,
          },
        ]}
      />,
    );

    expect(screen.getByText(/a320/)).toBeTruthy();
  });

  it('keeps the share button visible while capturing the main statistics card', async () => {
    jest.mocked(Sharing.isAvailableAsync).mockResolvedValue(true);
    jest.mocked(getStats).mockResolvedValue({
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
    });

    let finishSharing!: () => void;
    jest.mocked(Sharing.shareAsync).mockReturnValue(
      new Promise<void>((resolve) => {
        finishSharing = resolve;
      }),
    );
    const screen = render(<Stats />);
    const shareButton = await screen.findByTestId('stats-share-button', {}, { timeout: 1000 });

    await act(async () => {
      fireEvent.press(shareButton);
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    await waitFor(() => expect(captureRef).toHaveBeenCalled());
    expect(screen.getByTestId('stats-share-button')).toBeTruthy();
    expect(within(screen.getByTestId('stats-capture-card')).queryByTestId('stats-share-button')).toBeNull();

    await act(async () => finishSharing());
    await waitFor(() => expect(screen.getByTestId('stats-share-button')).toBeTruthy());
  });
});

describe('Stats loading', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(Sharing.isAvailableAsync).mockResolvedValue(false);
  });

  it('shows an explicit error and reloads statistics after retry', async () => {
    const error = new Error('statistics unavailable');
    const stats = {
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
    jest.mocked(getStats).mockRejectedValueOnce(error).mockResolvedValueOnce(stats);
    const consoleError = jest.spyOn(console, 'error').mockImplementation();
    const screen = render(<Stats />);

    expect(await screen.findByTestId('stats-load-error')).toBeTruthy();
    expect(consoleError).toHaveBeenCalledWith('Failed to load statistics', error);

    fireEvent.press(screen.getByTestId('stats-retry-button'));

    expect(await screen.findByTestId('stats-capture-card', {}, { timeout: 1500 })).toBeTruthy();
    expect(getStats).toHaveBeenCalledTimes(2);
    consoleError.mockRestore();
  });
});
