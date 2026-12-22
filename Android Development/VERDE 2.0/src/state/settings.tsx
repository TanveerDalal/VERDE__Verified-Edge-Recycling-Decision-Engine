// App settings kept on the phone: where the Pi is, the Llama token, which Llama
// answers in Ask, who answers WhatsApp, and the theme. Saved with AsyncStorage so they survive a restart.

import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';
import { DARK, LIGHT, Palette } from '../theme/colors';

export type ThemeMode = 'system' | 'light' | 'dark';
export type Engine = 'pi' | 'phone' | 'builtin';
export type WhatsAppBrain = 'pi' | 'phone';
export type PhotoScan = 'auto' | 'pi' | 'phone'; // where photos from the phone are classified

export interface Settings {
  piAddress: string; // e.g. 10.230.101.96  (no http://, no port)
  llamaToken: string;
  engine: Engine; // 'pi' = Llama 3.1 8B on the Pi, 'phone' = Llama 3.2 1B on this phone, 'builtin' = checked answers
  whatsappBrain: WhatsAppBrain; // who answers WhatsApp: the Pi (Llama 3.1 8B) or this phone (Llama 3.2 1B)
  photoScan: PhotoScan; // 'auto' = the Pi when it is online, otherwise this phone
  themeMode: ThemeMode;
}

const DEFAULTS: Settings = {
  piAddress: '',
  llamaToken: '',
  engine: 'pi',
  whatsappBrain: 'pi',
  photoScan: 'auto',
  themeMode: 'system',
};

const KEY = 'verde.settings.v1';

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
        if (raw) setSettings({ ...DEFAULTS, ...JSON.parse(raw) });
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