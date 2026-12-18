// The Android part of background.ts (react-native-notify-kit foreground service).
// Needs the Verde development build. It is only ever loaded with import('./backgroundDriver').

import { Platform } from 'react-native';
import notifee, { AndroidForegroundServiceType, AndroidImportance } from 'react-native-notify-kit';
import type { ForegroundDriver } from './background';

const CHANNEL_ID = 'verde-phone-brain';
const NOTIFICATION_ID = 'verde-phone-brain';

let release: (() => void) | null = null;

export const driver: ForegroundDriver = {
  async start() {
    if (Platform.OS !== 'android') return; // iOS has no equivalent, and this build is Android only
    // The service stays alive until this promise settles (or stopForegroundService is called).
    notifee.registerForegroundService(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    try {
      await notifee.requestPermission(); // Android 13+ asks before showing the notification
    } catch {
      // the service still runs if the notification is hidden
    }
    const channelId = await notifee.createChannel({
      id: CHANNEL_ID,
      name: 'Verde phone mode',
      importance: AndroidImportance.LOW,
    });
    await notifee.displayNotification({
      id: NOTIFICATION_ID,
      title: 'Verde is answering WhatsApp',
      body: 'Llama 3.2 1B is running on this phone.',
      android: {
        channelId,
        asForegroundService: true,
        ongoing: true,
        foregroundServiceTypes: [AndroidForegroundServiceType.FOREGROUND_SERVICE_TYPE_SPECIAL_USE],
        pressAction: { id: 'default', launchActivity: 'default' },
      },
    });
  },
  async stop() {
    release?.();
    release = null;
    await notifee.stopForegroundService();
  },
};