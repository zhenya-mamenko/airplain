import type { SkImage } from '@shopify/react-native-skia';

import React, { createContext, forwardRef, useCallback, useState } from 'react';

import { useThemeColor } from '@/hooks/useColors';
import type { ContextData, FlightsFilter } from '@/types';

export type FlightsListType = 'actual' | 'past';

interface GlobalProps {
  achievements: { image: SkImage | null | undefined; data: ContextData[] };
  stampsColors: {
    light: { [key: string]: string };
    dark: { [key: string]: string };
  };
  flightsFilter: FlightsFilter;
  flightsCounts: Record<FlightsListType, number>;
  setFlightsFilter: (flightsFilter: FlightsFilter) => void;
  setFlightsCount: (type: FlightsListType, count: number) => void;
  setAchievements: (newAchievements: { image: SkImage | null; data: ContextData[] }) => void;
}

export const GlobalContext = createContext<GlobalProps>({
  achievements: { image: undefined, data: [] },
  stampsColors: {
    light: {},
    dark: {},
  },
  flightsFilter: { dateFrom: undefined, dateTo: undefined, airports: [] },
  flightsCounts: { actual: 0, past: 0 },
  setFlightsFilter: () => {},
  setFlightsCount: () => {},
  setAchievements: () => {},
});

export const GlobalContextProvider = forwardRef(({ children }: { children: any }, _ref) => {
  const [achievements, setAchievements] = useState<{
    image: SkImage | null | undefined;
    data: ContextData[];
  }>({ image: undefined, data: [] });
  const [flightsFilter, setFlightsFilter] = useState<FlightsFilter>({
    airports: [],
    dateFrom: undefined,
    dateTo: undefined,
  });
  const [flightsCounts, setFlightsCounts] = useState<Record<FlightsListType, number>>({
    actual: 0,
    past: 0,
  });
  const setFlightsCount = useCallback(
    (type: FlightsListType, count: number) =>
      setFlightsCounts((current) => (current[type] === count ? current : { ...current, [type]: count })),
    [],
  );

  const stampsColors = {
    light: {} as { [key: string]: string },
    dark: {} as { [key: string]: string },
  };
  for (const key in stampsColors) {
    ['gold', 'blue', 'blue_extra', 'purple', 'red', 'red_extra', 'green', 'green_extra', 'black'].forEach(
      (x: string) => {
        stampsColors[key as keyof typeof stampsColors][x] = useThemeColor(`stamps.${x}`, key as any);
      },
    );
  }

  return (
    <GlobalContext.Provider
      value={{
        achievements,
        flightsFilter,
        flightsCounts,
        stampsColors,
        setFlightsFilter,
        setFlightsCount,
        setAchievements,
      }}
    >
      {children}
    </GlobalContext.Provider>
  );
});
