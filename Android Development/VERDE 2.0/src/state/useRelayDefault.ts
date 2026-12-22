// WhatsApp answers in Phone mode by default. The Pi is the one that remembers the mode, so once the app knows the
// Pi address and the Llama token it tells the Pi once. If the Pi can't be reached it tries again next time the app opens.

import { useEffect } from 'react';
import { setRelayMode } from '../api/relay';
import { useSettings } from './settings';

export function useRelayDefault(): void {
  const { settings, loaded, update } = useSettings();
  const { piAddress, llamaToken, relaySynced } = settings;

  useEffect(() => {
    if (!loaded || relaySynced || !piAddress || !llamaToken) return;
    let stale = false;
    setRelayMode(piAddress, llamaToken, 'phone')
      .then(() => {
        if (!stale) update({ whatsappBrain: 'phone', relaySynced: true });
      })
      .catch(() => {
        // Pi off or on another network: stay in Phone mode here and try again next launch
      });
    return () => {
      stale = true;
    };
  }, [loaded, relaySynced, piAddress, llamaToken, update]);
}
