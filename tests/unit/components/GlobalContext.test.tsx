import { fireEvent, render } from '@testing-library/react-native';

import { useContext } from 'react';
import { Pressable, Text } from 'react-native';

import { GlobalContext, GlobalContextProvider } from '@/components/GlobalContext';

jest.mock('@/hooks/useColors', () => ({
  useThemeColor: (key: string) => key,
}));

const ContextProbe = () => {
  const context = useContext(GlobalContext);
  return (
    <>
      <Text testID="counts">{JSON.stringify(context.flightsCounts)}</Text>
      <Text testID="filter">{JSON.stringify(context.flightsFilter)}</Text>
      <Text testID="achievements">{context.achievements.data.length}</Text>
      <Pressable testID="set-actual" onPress={() => context.setFlightsCount('actual', 3)} />
      <Pressable testID="set-past" onPress={() => context.setFlightsCount('past', 2)} />
      <Pressable
        testID="set-filter"
        onPress={() =>
          context.setFlightsFilter({
            airports: ['JFK'],
            dateFrom: '2026-01-01',
            dateTo: undefined,
          })
        }
      />
      <Pressable
        testID="set-achievements"
        onPress={() =>
          context.setAchievements({
            image: null,
            data: [
              {
                achievement: {
                  arrivalAirport: 'LHR',
                  date: 'January 1, 2026',
                  departureAirport: 'JFK',
                  id: 'island',
                  name: 'Island',
                  svg: [],
                },
                color: 'gold',
                hull: [],
              },
            ],
          })
        }
      />
    </>
  );
};

describe('GlobalContextProvider', () => {
  it('updates flight counts without overwriting the other list type', () => {
    const screen = render(
      <GlobalContextProvider>
        <ContextProbe />
      </GlobalContextProvider>,
    );

    fireEvent.press(screen.getByTestId('set-actual'));
    fireEvent.press(screen.getByTestId('set-past'));

    expect(screen.getByTestId('counts')).toHaveTextContent('{"actual":3,"past":2}');
  });

  it('publishes filter and achievement state to consumers', () => {
    const screen = render(
      <GlobalContextProvider>
        <ContextProbe />
      </GlobalContextProvider>,
    );

    fireEvent.press(screen.getByTestId('set-filter'));
    fireEvent.press(screen.getByTestId('set-achievements'));

    expect(screen.getByTestId('filter')).toHaveTextContent('{"airports":["JFK"],"dateFrom":"2026-01-01"}');
    expect(screen.getByTestId('achievements')).toHaveTextContent('1');
  });
});
