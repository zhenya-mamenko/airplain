import { act, fireEvent, render } from '@testing-library/react-native';

import FlightsFilterModal from '@/components/FlightsFilterModal';
import { GlobalContext } from '@/components/GlobalContext';
import emitter from '@/helpers/emitter';

jest.mock('react-native-picasso', () => {
  const { Text, View } = require('react-native');
  return { Text, ThemeProvider: View, View };
});
jest.mock('@/components/DatetimeInput', () => 'DatetimeInput');
jest.mock('@/components/Select', () => ({ MultiSelect: 'MultiSelect' }));
jest.mock('@/components/Separator', () => 'Separator');
jest.mock('@/components/Button', () => {
  const { Pressable, Text } = require('react-native');
  return ({ title, onPress }: { title: string; onPress: () => void }) => (
    <Pressable onPress={onPress}>
      <Text>{title}</Text>
    </Pressable>
  );
});
jest.mock('@/helpers/localization', () => ({
  __esModule: true,
  default: (key: string) => key,
  useLocale: () => 'en',
}));
jest.mock('@/hooks/useColors', () => ({ useThemeColor: () => 'black' }));
jest.mock('@/hooks/useDynamicColorScheme', () => () => 'light');
jest.mock('@/hooks/useTheme', () => () => ({}));

describe('FlightsFilterModal', () => {
  it('only closes through Apply and blocks the underlying screen', () => {
    const setFlightsFilter = jest.fn();
    const screen = render(
      <GlobalContext.Provider
        value={{
          achievements: { image: undefined, data: [] },
          flightsCounts: { actual: 0, past: 0 },
          flightsFilter: { airports: [], dateFrom: undefined, dateTo: undefined },
          setAchievements: jest.fn(),
          setFlightsCount: jest.fn(),
          setFlightsFilter,
          stampsColors: { dark: {}, light: {} },
        }}
      >
        <FlightsFilterModal />
      </GlobalContext.Provider>,
    );

    act(() => emitter.emit('setFlightFilterModalState', true));
    const modal = screen.UNSAFE_getByType(require('react-native').Modal);

    act(() => modal.props.onRequestClose());
    expect(screen.getByText('filter.setup_filter')).toBeTruthy();

    fireEvent.press(screen.getByText('buttons.apply'));
    expect(modal.props.visible).toBe(false);
    expect(setFlightsFilter).toHaveBeenCalledWith({ airports: [], dateFrom: undefined, dateTo: undefined });
  });

  it('applies non-empty dates and airports as one filter update', () => {
    const setFlightsFilter = jest.fn();
    const emit = jest.spyOn(emitter, 'emit');
    const screen = render(
      <GlobalContext.Provider
        value={{
          achievements: { image: undefined, data: [] },
          flightsCounts: { actual: 0, past: 0 },
          flightsFilter: { airports: [], dateFrom: undefined, dateTo: undefined },
          setAchievements: jest.fn(),
          setFlightsCount: jest.fn(),
          setFlightsFilter,
          stampsColors: { dark: {}, light: {} },
        }}
      >
        <FlightsFilterModal />
      </GlobalContext.Provider>,
    );

    act(() => emitter.emit('setFlightFilterModalState', true));
    const datetimeInputs = screen.UNSAFE_getAllByType('DatetimeInput' as any);
    const multiSelect = screen.UNSAFE_getByType('MultiSelect' as any);

    act(() => datetimeInputs[0].props.onChange('2026-01-01'));
    act(() => datetimeInputs[1].props.onChange('2026-01-31'));
    act(() => multiSelect.props.onChange(['JFK', 'LHR']));
    fireEvent.press(screen.getByText('buttons.apply'));

    expect(setFlightsFilter).toHaveBeenCalledWith({
      airports: ['JFK', 'LHR'],
      dateFrom: '2026-01-01',
      dateTo: '2026-01-31',
    });
    expect(emit).toHaveBeenCalledWith('setFlightFilterState', 'filter');
    emit.mockRestore();
  });

  it('clears an existing filter before applying it', () => {
    const setFlightsFilter = jest.fn();
    const emit = jest.spyOn(emitter, 'emit');
    const screen = render(
      <GlobalContext.Provider
        value={{
          achievements: { image: undefined, data: [] },
          flightsCounts: { actual: 0, past: 0 },
          flightsFilter: {
            airports: ['JFK'],
            dateFrom: '2026-01-01',
            dateTo: '2026-01-31',
          },
          setAchievements: jest.fn(),
          setFlightsCount: jest.fn(),
          setFlightsFilter,
          stampsColors: { dark: {}, light: {} },
        }}
      >
        <FlightsFilterModal />
      </GlobalContext.Provider>,
    );

    act(() => emitter.emit('setFlightFilterModalState', true));
    fireEvent.press(screen.getByText('buttons.clear'));
    fireEvent.press(screen.getByText('buttons.apply'));

    expect(setFlightsFilter).toHaveBeenCalledWith({
      airports: [],
      dateFrom: undefined,
      dateTo: undefined,
    });
    expect(emit).toHaveBeenCalledWith('setFlightFilterState', 'filter-outline');
    emit.mockRestore();
  });
});
