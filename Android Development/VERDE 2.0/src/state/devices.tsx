// The Verde devices added to this phone, saved with AsyncStorage so they survive a restart. Nothing is sent anywhere.

import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { addDevice, type AddResult, type Device, removeDevice, sanitizeDevices } from '../logic/devices';

const KEY = 'verde.devices.v1';

interface Ctx {
  devices: Device[];
  loaded: boolean;
  add: (code: string, name: string) => AddResult;
  remove: (id: string) => void;
}

const DevicesContext = createContext<Ctx | null>(null);

export function DevicesProvider({ children }: { children: React.ReactNode }) {
  const [devices, setDevices] = useState<Device[]>([]);
  const [loaded, setLoaded] = useState(false);
  // Always the newest list, so add() can answer straight away without waiting for a re-render.
  const latest = useRef<Device[]>([]);

  const save = useCallback((next: Device[]) => {
    latest.current = next;
    setDevices(next);
    AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {});
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(KEY);
        if (raw) {
          const saved = sanitizeDevices(JSON.parse(raw));
          // Anything added while loading stays, on top of what was saved.
          const merged = [...saved, ...latest.current.filter((d) => !saved.some((s) => s.code === d.code))];
          latest.current = merged;
          setDevices(merged);
        }
      } catch {
        // first launch or unreadable storage: start with no devices
      } finally {
        setLoaded(true);
      }
    })();
  }, []);

  const add = useCallback(
    (code: string, name: string): AddResult => {
      const result = addDevice(latest.current, code, name, Date.now());
      if (result.ok) save(result.devices);
      return result;
    },
    [save],
  );
  const remove = useCallback((id: string) => save(removeDevice(latest.current, id)), [save]);

  const value = useMemo(() => ({ devices, loaded, add, remove }), [devices, loaded, add, remove]);
  return <DevicesContext.Provider value={value}>{children}</DevicesContext.Provider>;
}

export function useDevices(): Ctx {
  const ctx = useContext(DevicesContext);
  if (!ctx) throw new Error('useDevices must be used inside <DevicesProvider>');
  return ctx;
}
