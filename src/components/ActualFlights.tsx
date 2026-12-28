import * as Notifications from 'expo-notifications';
import { useLocalSearchParams } from 'expo-router';
import { memo, useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AppState, FlatList } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { View } from 'react-native-picasso';

import DepartingFlightCard from '@/components/DepartingFlightCard';
import FlightCard from '@/components/FlightCard';
import { GlobalContext } from '@/components/GlobalContext';
import LandedFlightCard from '@/components/LandedFlightCard';
import { settings as _settings } from '@/constants/settings';
import { fetchActualFlights } from '@/helpers/airdata';
import { syncBackgroundFlights } from '@/helpers/backgroundtasks';
import {
  flightToDepartingFlightData,
  flightToFlightData,
  flightToLandedFlightData,
  startBackgroundTask,
  stopBackgroundTask,
} from '@/helpers/common';
import emitter from '@/helpers/emitter';
import useNow from '@/hooks/useNow';
import type { Flight } from '@/types';

const ActualFlights = memo((props: { now?: Date }) => {
  const currentTime = useNow();
  const now = props.now ?? currentTime;
  const [refreshing, setRefreshing] = useState(false);
  const [flights, setFlights] = useState<Flight[]>([]);
  const { setFlightsCount } = useContext(GlobalContext);

  const timeoutId = useRef<ReturnType<typeof setTimeout> | null>(null);
  // oxlint-disable-next-line no-unused-vars
  const loadFlightsRef = useRef((refreshAnimation: boolean = false, forceRefresh: boolean = false) => {});
  const flightsLoading = useRef(false);

  const subscribe = (callback: Function) => {
    const update = () => callback();
    emitter.on('updateSettings', update);

    return () => {
      emitter.off('updateSettings', update);
    };
  };

  const settings = useSyncExternalStore(subscribe, () => _settings);

  useEffect(() => {
    setFlightsCount('actual', flights.length);
  }, [flights.length, setFlightsCount]);

  useEffect(() => {
    Notifications.requestPermissionsAsync();

    loadFlightsRef.current = async (refreshAnimation: boolean = false, forceRefresh: boolean = false) => {
      if (flightsLoading.current) return;
      flightsLoading.current = true;
      if (timeoutId.current) {
        clearTimeout(timeoutId.current);
        timeoutId.current = null;
      }
      if (refreshAnimation) setRefreshing(true);
      try {
        if (settings.ONLY_MANUAL_REFRESH === 'false' || refreshAnimation || forceRefresh) {
          const flights = await fetchActualFlights(props.now ?? new Date(), forceRefresh);
          await syncBackgroundFlights(flights);
          if (flights.length !== 0) {
            if (settings.ONLY_MANUAL_REFRESH === 'false') {
              startBackgroundTask();
            } else {
              stopBackgroundTask();
            }
          } else {
            stopBackgroundTask();
          }
          setFlights(flights);
        }
        if (settings.ONLY_MANUAL_REFRESH === 'false') {
          const tId = setTimeout(() => loadFlightsRef.current(false, false), 60000);
          timeoutId.current = tId;
        }
      } catch (e) {
        console.error(e);
      } finally {
        flightsLoading.current = false;
        setRefreshing(false);
      }
    };
    loadFlightsRef.current(true, false);

    const callback = ({ refreshAnimation, forceRefresh }: { refreshAnimation?: boolean; forceRefresh?: boolean }) =>
      loadFlightsRef.current(refreshAnimation, forceRefresh);
    emitter.on('updateActualFlights', callback);

    return () => emitter.off('updateActualFlights', callback);
  }, [settings.ONLY_MANUAL_REFRESH, props.now]);

  const appState = useRef(AppState.currentState);
  useEffect(() => {
    const appStateListener = AppState.addEventListener('change', (nextAppState) => {
      if (nextAppState === 'active' && ['background', 'inactive'].includes(appState.current)) {
        loadFlightsRef.current(true);
      }
      appState.current = nextAppState;
    });

    return () => {
      appStateListener.remove();
    };
  }, []);

  const renderFlight = ({ item }: { item: Flight }) => {
    if (item.isArchived) {
      return <FlightCard data={flightToFlightData(item)} />;
    }
    const sd = new Date(item.actualStartDatetime ?? item.startDatetime).getTime() / 1000;
    const cd = now.getTime() / 1000;
    if (sd - cd > 0 && sd - cd < 3600 * 4) {
      return <DepartingFlightCard data={flightToDepartingFlightData(item)} />;
    }
    if (item.status === 'arrived') {
      return <LandedFlightCard data={flightToLandedFlightData(item)} />;
    }
    return <FlightCard data={flightToFlightData(item)} />;
  };

  const { flightId } = useLocalSearchParams();
  const ref = useRef<FlatList>(null);
  useEffect(() => {
    if (flights && flights.length > 0 && typeof flightId === 'string' && ref.current) {
      const index = flights.findIndex((x) => x.flightId === parseInt(flightId));
      if (index !== -1) {
        ref.current.scrollToIndex({ animated: true, index });
      }
    }
  }, [flightId, flights]);

  return (
    <GestureHandlerRootView>
      <View className="bg-surfaceVariant flex-1">
        <FlatList
          data={flights}
          extraData={now}
          keyboardShouldPersistTaps="always"
          keyExtractor={(item: Flight, index: number) => item.flightId?.toString() ?? index.toString()}
          ref={ref}
          refreshing={refreshing}
          renderItem={renderFlight}
          style={{ padding: 8 }}
          onRefresh={() => loadFlightsRef.current(true, settings.FORCE_REQUEST_API_ON_MANUAL_REFRESH === 'true')}
        />
      </View>
    </GestureHandlerRootView>
  );
});

export default ActualFlights;
