// The phone side of bin reminders. It uses react-native-notify-kit, which is already in the Verde app (the phone-mode
// notification uses it), so there is nothing new to install. If the module is ever missing, reminders are simply
// unavailable and the rest of Bin days works as before. Nothing is sent anywhere: the reminders are set on the phone.

import { Platform } from 'react-native';
import { type PlannedReminder, REMINDER_ID_PREFIX } from '../logic/reminders';

export type ReminderPermission = 'granted' | 'denied' | 'undetermined' | 'unavailable';

interface NotifeeModule {
  default: {
    getNotificationSettings: () => Promise<{ authorizationStatus: number }>;
    requestPermission: () => Promise<{ authorizationStatus: number }>;
    createChannel: (c: { id: string; name: string; importance: number }) => Promise<string>;
    getTriggerNotificationIds: () => Promise<string[]>;
    cancelTriggerNotifications: (ids?: string[]) => Promise<void>;
    createTriggerNotification: (n: unknown, t: unknown) => Promise<string>;
    displayNotification: (n: unknown) => Promise<string>;
  };
  TriggerType: { TIMESTAMP: number };
  AndroidImportance: { DEFAULT: number };
}

const CHANNEL_ID = 'verde-bin-reminders';

let cached: NotifeeModule | null | undefined;
function load(): NotifeeModule | null {
  if (cached !== undefined) return cached;
  if (Platform.OS !== 'android') {
    cached = null;
    return cached;
  }
  try {
    // In a try on purpose: a build without the module throws here, and we carry on without reminders.
    const m = require('react-native-notify-kit') as NotifeeModule;
    cached = m && m.default && typeof m.default.createTriggerNotification === 'function' ? m : null;
  } catch {
    cached = null;
  }
  return cached;
}

export function remindersAvailable(): boolean {
  return load() !== null;
}

// react-native-notify-kit: -1 not asked yet, 0 denied, 1 allowed, 2 provisional
function toPermission(status: number): ReminderPermission {
  if (status === 1 || status === 2) return 'granted';
  if (status === 0) return 'denied';
  return 'undetermined';
}

export async function reminderPermission(): Promise<ReminderPermission> {
  const m = load();
  if (!m) return 'unavailable';
  try {
    return toPermission((await m.default.getNotificationSettings()).authorizationStatus);
  } catch {
    return 'unavailable';
  }
}

/** Shows Android's own "allow notifications" question (Android 13 and later). */
export async function askReminderPermission(): Promise<ReminderPermission> {
  const m = load();
  if (!m) return 'unavailable';
  try {
    return toPermission((await m.default.requestPermission()).authorizationStatus);
  } catch {
    return 'unavailable';
  }
}

async function cancelOurs(m: NotifeeModule): Promise<void> {
  const ids = (await m.default.getTriggerNotificationIds()).filter((id) => id.startsWith(REMINDER_ID_PREFIX));
  if (ids.length > 0) await m.default.cancelTriggerNotifications(ids);
}

/**
 * Makes the phone's scheduled reminders exactly the given list: the old Verde bin reminders are cleared, then these are set.
 * An empty list switches reminders off. Other notifications (the phone-mode one) are left alone.
 */
export async function syncReminders(plan: PlannedReminder[]): Promise<boolean> {
  const m = load();
  if (!m) return false;
  try {
    await cancelOurs(m);
    if (plan.length === 0) return true;
    const channelId = await m.default.createChannel({
      id: CHANNEL_ID,
      name: 'Bin day reminders',
      importance: m.AndroidImportance.DEFAULT,
    });
    for (const p of plan) {
      const timestamp = new Date(p.year, p.month - 1, p.day, p.hour, p.minute, 0).getTime(); // the phone's own clock, summer time included
      if (timestamp <= Date.now()) continue;
      await m.default.createTriggerNotification(
        {
          id: p.id,
          title: p.title,
          body: p.body,
          android: { channelId, pressAction: { id: 'default', launchActivity: 'default' } },
        },
        { type: m.TriggerType.TIMESTAMP, timestamp },
      );
    }
    return true;
  } catch {
    return false;
  }
}

/** Shows a notification straight away, so the person can see that Verde is allowed to notify them. */
export async function sendTestReminder(): Promise<boolean> {
  const m = load();
  if (!m) return false;
  try {
    const channelId = await m.default.createChannel({
      id: CHANNEL_ID,
      name: 'Bin day reminders',
      importance: m.AndroidImportance.DEFAULT,
    });
    await m.default.displayNotification({
      id: 'verde-test-reminder',
      title: 'Test: bins out tonight',
      body: 'This is how a bin reminder looks.',
      android: { channelId, pressAction: { id: 'default', launchActivity: 'default' } },
    });
    return true;
  } catch {
    return false;
  }
}
