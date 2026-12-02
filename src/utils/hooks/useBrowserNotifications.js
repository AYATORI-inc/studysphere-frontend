import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiGet, apiPost } from '../api';
import {
  readPcNotificationEnabled,
  watchPcNotificationEnabled,
  writePcNotificationEnabled,
} from '../pcNotificationPreference';

const notificationSupported = () => {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return false;
  }
  return true;
};

const urlBase64ToUint8Array = (base64String) => {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');

  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);

  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
};

export const useBrowserNotifications = () => {
  const isSupported = useMemo(() => notificationSupported(), []);

  const [permission, setPermission] = useState(() => {
    if (!isSupported) {
      return 'unsupported';
    }
    try {
      return Notification.permission;
    } catch (error) {
      console.error('通知権限の取得に失敗しました:', error);
      return 'unsupported';
    }
  });

  const autoSubscribeAttemptedRef = useRef(false);
  const subscribeGenerationRef = useRef(0);
  const [enabled, setEnabled] = useState(() => readPcNotificationEnabled());

  useEffect(() => watchPcNotificationEnabled(setEnabled), []);

  useEffect(() => {
    if (!isSupported) return undefined;
    const refreshPermission = () => {
      try {
        setPermission(Notification.permission);
      } catch (error) {
        console.error('通知権限の取得に失敗しました:', error);
      }
    };
    window.addEventListener('focus', refreshPermission);
    return () => window.removeEventListener('focus', refreshPermission);
  }, [isSupported]);

  const subscribeToPush = useCallback(async () => {
    if (!isSupported) {
      return { success: false, message: 'notification-not-supported' };
    }
    if ((typeof Notification !== 'undefined' ? Notification.permission : permission) !== 'granted') {
      return { success: false, message: 'permission-not-granted' };
    }
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
      return { success: false, message: 'push-not-supported' };
    }

    try {
      let registration = await navigator.serviceWorker.getRegistration('/notification-sw.js');
      if (!registration) {
        registration = await navigator.serviceWorker.register('/notification-sw.js');
      }
      await navigator.serviceWorker.ready;

      if (!registration?.pushManager) {
        return { success: false, message: 'push-manager-unavailable' };
      }

      const generation = subscribeGenerationRef.current;
      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        const publicKeyResponse = await apiGet('/api/notifications/config');
        const publicKey = publicKeyResponse?.publicKey || publicKeyResponse?.data?.publicKey;
        if (!publicKeyResponse?.success || !publicKey) {
          return { success: false, message: 'missing-public-key' };
        }
        if (generation !== subscribeGenerationRef.current || !readPcNotificationEnabled()) {
          return { success: false, message: 'cancelled' };
        }

        const applicationServerKey = urlBase64ToUint8Array(publicKey);
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey,
        });
      }

      if (generation !== subscribeGenerationRef.current || !readPcNotificationEnabled()) {
        if (subscription) await subscription.unsubscribe();
        return { success: false, message: 'cancelled' };
      }

      await apiPost('/api/notifications/subscribe', {
        subscription: subscription.toJSON(),
      });

      return { success: true };
    } catch (error) {
      console.error('プッシュ通知の登録に失敗しました:', error);
      autoSubscribeAttemptedRef.current = false;
      return { success: false, message: error.message || 'subscription-error' };
    }
  }, [isSupported, permission]);

  const unsubscribeFromPush = useCallback(async () => {
    if (!('serviceWorker' in navigator)) return { success: true };
    const registration = await navigator.serviceWorker.getRegistration('/notification-sw.js');
    const subscription = await registration?.pushManager?.getSubscription();
    if (subscription) await subscription.unsubscribe();
    return { success: true };
  }, []);

  const requestPermission = useCallback(async () => {
    if (!isSupported) {
      return 'unsupported';
    }
    if (permission === 'granted') {
      return 'granted';
    }
    try {
      const result = await Notification.requestPermission();
      setPermission(result);
      return result;
    } catch (error) {
      console.error('通知権限のリクエストに失敗しました:', error);
      setPermission('denied');
      return 'denied';
    }
  }, [isSupported, permission]);

  const enableNotifications = useCallback(async () => {
    const result = await requestPermission();
    if (result !== 'granted') return { success: false, permission: result };
    writePcNotificationEnabled(true);
    setEnabled(true);
    const subscription = await subscribeToPush();
    return { success: Boolean(subscription?.success), permission: result, message: subscription?.message };
  }, [requestPermission, subscribeToPush]);

  const disableNotifications = useCallback(async () => {
    subscribeGenerationRef.current += 1;
    writePcNotificationEnabled(false);
    setEnabled(false);
    try {
      await unsubscribeFromPush();
      return { success: true };
    } catch (error) {
      console.error('プッシュ通知の解除に失敗しました:', error);
      return { success: false, message: error.message || 'unsubscribe-error' };
    }
  }, [unsubscribeFromPush]);

  const showNotification = useCallback(
    (title, options = {}) => {
      if (!isSupported || permission !== 'granted' || !readPcNotificationEnabled()) {
        return null;
      }
      try {
        const notification = new Notification(title, options);
        return notification;
      } catch (error) {
        console.error('通知の表示に失敗しました:', error);
        return null;
      }
    },
    [isSupported, permission]
  );

  useEffect(() => {
    if (!isSupported || permission !== 'granted' || !enabled) {
      autoSubscribeAttemptedRef.current = false;
      return;
    }
    if (autoSubscribeAttemptedRef.current) {
      return;
    }
    autoSubscribeAttemptedRef.current = true;
    subscribeToPush()
      .then((result) => {
        if (!result?.success) {
          autoSubscribeAttemptedRef.current = false;
        }
      })
      .catch((error) => {
        console.error('自動プッシュ通知登録に失敗しました:', error);
        autoSubscribeAttemptedRef.current = false;
      });
  }, [enabled, isSupported, permission, subscribeToPush]);

  return {
    isSupported,
    permission,
    enabled: enabled && permission === 'granted',
    requestPermission,
    enableNotifications,
    disableNotifications,
    showNotification,
    subscribeToPush,
  };
};

export default useBrowserNotifications;

