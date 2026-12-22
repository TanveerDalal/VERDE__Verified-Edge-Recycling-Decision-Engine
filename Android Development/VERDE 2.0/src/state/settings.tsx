// App settings kept on the phone: where the Pi is, the Llama token, which Llama
// answers in Ask, who answers WhatsApp, and the theme. Saved with AsyncStorage so they survive a restart.

import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';
import { DARK, LIGHT, Palette } from '../theme/colors';

export * from '../logic/settingsDefaults';
import { DEFAULTS, migrateSettings, type Settings, type ThemeMode } from '../logic/settingsDefaults';

const KEY = 'verde.settings.v1';

/** For "Stop" on the notification when no screen is open to hear it: write the setting straight to storage. */
export async function markPhoneStoppedInStorage(): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const next = migrateSettings(raw ? JSON.parse(raw) : {});
    await AsyncStorage.setItem(KEY, JSON.stringify({ ...next, phoneStopped: true }));
  } catch {
    // nothing more to do: the service is stopped either way
  }
}

interface Ctx {
  settings: Settings;
  loaded: boolean;
  palette: Palette;
  update: (patch: Partial<Settings>) => void;
}

const SettingsContext = createContext<Ctx | null>(null);

export function SettingsProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<Settings>(DEFAULTS);
  const [loaded, setLoaded] = useState(false);
  const systemScheme = useColorScheme();

  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(KEY);
        if (raw) {
          const next = migrateSettings(JSON.parse(raw));
          setSettings(next);
          AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
        }
      } catch {
        // first launch or unreadable storage: keep the defaults
      } finally {
        setLoaded(true);
      }
    })();
  }, []);

  const update = useCallback((patch: Partial<Settings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);

  const palette = useMemo<Palette>(() => {
    const dark = settings.themeMode === 'system' ? systemScheme !== 'light' : settings.themeMode === 'dark';
    return dark ? DARK : LIGHT;
  }, [settings.themeMode, systemScheme]);

  const value = useMemo(() => ({ settings, loaded, palette, update }), [settings, loaded, palette, update]);
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings(): Ctx {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error('useSettings must be used inside <SettingsProvider>');
  return ctx;
}
