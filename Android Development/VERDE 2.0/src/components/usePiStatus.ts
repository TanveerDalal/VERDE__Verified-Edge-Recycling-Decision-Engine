import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useState } from 'react';
import { isPiOnline } from '../api/pi';
import { useSettings } from '../state/settings';

export type PiState = 'online' | 'offline' | 'checking' | 'unset';

/** Checks the Pi every time the screen comes into view. */
export function usePiStatus(): { state: PiState; refresh: () => void } {
  const { settings } = useSettings();
  const [state, setState] = useState<PiState>('checking');

  const refresh = useCallback(() => {
    if (!settings.piAddress) {
      setState('unset');
      return;
    }
    setState('checking');
    isPiOnline(settings.piAddress).then((ok) => setState(ok ? 'online' : 'offline'));
  }, [settings.piAddress]);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh]),
  );

  return { state, refresh };
}

export function piLabel(state: PiState): string {
  switch (state) {
    case 'online':
      return 'Pi online';
    case 'offline':
      return 'Pi offline';
    case 'unset':
      return 'Set Pi address';
    default:
      return 'Checking Pi…';
  }
}