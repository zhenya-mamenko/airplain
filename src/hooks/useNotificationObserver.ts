import * as Notifications from 'expo-notifications';
import { type Href, router, useNavigationContainerRef } from 'expo-router';
import { useEffect, useRef } from 'react';

export default function useNotificationObserver() {
  const lastNotificationResponse = Notifications.useLastNotificationResponse();
  const navigationRef = useNavigationContainerRef();
  const handledResponseId = useRef<string | null>(null);
  const processingResponseId = useRef<string | null>(null);

  useEffect(() => {
    if (!lastNotificationResponse) {
      return;
    }

    const data = lastNotificationResponse.notification.request.content.data;
    const url = data?.url;
    if (!url) {
      return;
    }
    if (typeof url !== 'string') {
      console.warn('Cannot open notification: URL must be a string', url);
      return;
    }

    const openNotification = async () => {
      const responseId = `${lastNotificationResponse.notification.request.identifier}:${lastNotificationResponse.actionIdentifier}`;
      if (
        !navigationRef.isReady() ||
        handledResponseId.current === responseId ||
        processingResponseId.current === responseId
      ) {
        return;
      }
      processingResponseId.current = responseId;
      try {
        router.replace(url as Href);
        handledResponseId.current = responseId;
        Notifications.clearLastNotificationResponse();
      } catch (error) {
        console.warn('Cannot open notification', error);
      } finally {
        if (processingResponseId.current === responseId) {
          processingResponseId.current = null;
        }
      }
    };

    // This hook mounts with the root navigator, but Expo Router can still report
    // it as ready a frame later on a cold start.
    const unsubscribeReady = navigationRef.addListener('ready', openNotification);
    const unsubscribeState = navigationRef.addListener('state', openNotification);
    void openNotification();
    return () => {
      unsubscribeReady();
      unsubscribeState();
    };
  }, [lastNotificationResponse, navigationRef]);
}
