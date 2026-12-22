// The Android part of background.ts (react-native-notify-kit foreground service).
// Needs the Verde development build. It is only ever loaded with import('./backgroundDriver').

import { Platform } from 'react-native';
import notifee, { AndroidForegroundServiceType, AndroidImportance, EventType, type Event } from 'react-native-notify-kit';
import { markPhoneStoppedInStorage } from '../state/settings';
import type { ForegroundDriver } from './background';
import { requestStop } from './stopSignal';

const CHANNEL_ID = 'verde-phone-brain';
const NOTIFICATION_ID = 'verde-phone-brain';
const STOP_ACTION_ID = 'stop';

let release: (() => void) | null = null;

// The "Stop" button on the notification. While Verde is open the event arrives in the foreground handler, and
// behind other apps in the background one, so both listen. Pressing Stop tells the phone brain to switch itself
// off (PhoneBrain.tsx). If nothing in the app is there to hear it, the setting is saved and the service ended here.
async function onNotificationEvent(event: Event): Promise<void> {
  if (event.type !== EventType.ACTION_PRESS || event.detail.pressAction?.id !== STOP_ACTION_ID) return;
  if (requestStop()) return;
  await markPhoneStoppedInStorage();
  await driver.stop();
}
notifee.onBackgroundEvent(onNotificationEvent);
notifee.onForegroundEvent((event) => {
  onNotificationEvent(event).catch(() => {});
});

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
        // Stop doesn't open the app. It switches Llama off on this phone.
        actions: [{ title: 'Stop', pressAction: { id: STOP_ACTION_ID } }],
      },
    });
  },
  async stop() {
    release?.();
    release = null;
    await notifee.stopForegroundService();
  },
};