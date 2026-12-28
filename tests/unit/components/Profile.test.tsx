import { act, render, waitFor } from '@testing-library/react-native';

import { GlobalContext } from '@/components/GlobalContext';
import Profile from '@/components/Profile';
import type { ContextData } from '@/types';

const mockSetParams = jest.fn();
let mockAchievementId: string | undefined;

jest.mock('@expo/vector-icons/FontAwesome5', () => 'FontAwesome5');
jest.mock('@expo/vector-icons/MaterialCommunityIcons', () => 'MaterialCommunityIcons');
jest.mock('@shopify/react-native-skia', () => {
  const { View } = require('react-native');
  return {
    Canvas: ({ children }: { children: React.ReactNode }) => <View>{children}</View>,
    Image: () => <View />,
    Path: () => <View />,
  };
});
jest.mock('expo-file-system', () => ({
  File: jest.fn().mockImplementation(() => ({
    delete: jest.fn(),
    exists: false,
  })),
  Paths: {
    cache: {
      uri: 'file:///cache/',
    },
  },
}));
jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ achievement: mockAchievementId }),
  useRouter: () => ({ setParams: mockSetParams }),
}));
jest.mock('expo-sharing', () => ({
  isAvailableAsync: jest.fn(() => Promise.resolve(false)),
  shareAsync: jest.fn(),
}));
jest.mock('react-native-picasso', () => {
  const { Text, View } = require('react-native');
  return { Text, View };
});
jest.mock('react-native-view-shot', () => ({
  captureRef: jest.fn(),
}));
jest.mock('@/components/DataCard', () => {
  const { View } = require('react-native');
  return {
    DataCard: ({ children, caption, rightBlock }: any) => (
      <View>
        {caption}
        {rightBlock}
        {children}
      </View>
    ),
    Input: View,
    Value: View,
  };
});
jest.mock('@/constants/settings', () => ({
  getSetting: (_key: string, defaultValue: string) => defaultValue,
  setSetting: jest.fn(),
}));
jest.mock('@/helpers/algs', () => ({
  isPointInPolygon: jest.fn(() => false),
}));
jest.mock('@/helpers/emitter', () => ({
  __esModule: true,
  default: { emit: jest.fn() },
}));
jest.mock('@/helpers/localization', () => ({
  __esModule: true,
  default: (key: string) => key,
}));
jest.mock('@/hooks/useColors', () => ({
  useThemeColor: (key: string) => key,
}));
jest.mock('@/hooks/useDynamicColorScheme', () => ({
  __esModule: true,
  default: () => 'light',
}));

const selectedAchievement: ContextData = {
  achievement: {
    arrivalAirport: 'LHR',
    date: 'January 1, 2026',
    departureAirport: 'JFK',
    id: 'island',
    name: 'Travel to Island',
    svg: [],
  },
  color: 'gold',
  hull: [],
};

const renderProfile = (achievements: { image: any; data: ContextData[] }) =>
  render(
    <GlobalContext.Provider
      value={{
        achievements,
        flightsCounts: { actual: 0, past: 0 },
        flightsFilter: { airports: [], dateFrom: undefined, dateTo: undefined },
        setAchievements: jest.fn(),
        setFlightsCount: jest.fn(),
        setFlightsFilter: jest.fn(),
        stampsColors: { dark: { gold: '#000' }, light: { gold: '#ffd700' } },
      }}
    >
      <Profile />
    </GlobalContext.Provider>,
  );

describe('Profile achievement deep links', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAchievementId = undefined;
  });

  it('opens the requested achievement and removes the consumed query parameter', async () => {
    mockAchievementId = 'island';
    const screen = renderProfile({ image: null, data: [selectedAchievement] });

    await waitFor(() => expect(screen.getByText('Travel to Island')).toBeTruthy());
    expect(mockSetParams).toHaveBeenCalledWith({ achievement: undefined });
  });

  it('waits for achievements to finish loading before handling a cold-start deep link', async () => {
    mockAchievementId = 'island';
    const screen = renderProfile({ image: undefined, data: [] });

    await act(async () => {});
    expect(mockSetParams).not.toHaveBeenCalled();
    expect(screen.queryByText('Travel to Island')).toBeNull();
  });

  it('clears an unknown achievement deep link after loading', async () => {
    mockAchievementId = 'unknown';
    renderProfile({ image: null, data: [selectedAchievement] });

    await waitFor(() => expect(mockSetParams).toHaveBeenCalledWith({ achievement: undefined }));
  });
});
