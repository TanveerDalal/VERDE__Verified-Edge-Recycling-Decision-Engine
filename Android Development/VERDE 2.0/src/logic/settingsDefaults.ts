// The settings the app saves on the phone, their defaults (Phone mode first everywhere) and the one-time
// reset that moves phones with older saved settings onto those defaults. No React Native in here, so tests can run it.

export type ThemeMode = 'system' | 'light' | 'dark';
export type Engine = 'pi' | 'phone' | 'builtin';
export type WhatsAppBrain = 'pi' | 'phone';
export type ScanMode = 'phone' | 'pi'; // Phone mode: phone camera + phone model. Pi mode: Pi camera + Pi model.

export interface Settings {
  piAddress: string; // e.g. 10.230.101.96  (no http://, no port)
  llamaToken: string;
  engine: Engine; // 'phone' = Llama 3.2 1B on this phone (default), 'pi' = Llama 3.1 8B on the Pi, 'builtin' = checked answers
  whatsappBrain: WhatsAppBrain; // who answers WhatsApp: this phone (Llama 3.2 1B, default) or the Pi (Llama 3.1 8B)
  scanMode: ScanMode; // 'phone' by default
  themeMode: ThemeMode;
  modesVersion: number; // 2 = the Phone-mode-first defaults have been applied once
  relaySynced: boolean; // true once the Pi has been told that WhatsApp answers in Phone mode
}

/** Bump when the defaults for the modes change, so phones that already saved settings get reset once. */
export const MODES_VERSION = 2;

export const DEFAULTS: Settings = {
  piAddress: '',
  llamaToken: '',
  engine: 'phone',
  whatsappBrain: 'phone',
  scanMode: 'phone',
  themeMode: 'system',
  modesVersion: MODES_VERSION,
  relaySynced: false,
};

/** Saved settings from an older build keep the address, token and theme, but get the Phone-mode defaults once. */
export function migrateSettings(saved: Partial<Settings> & { photoScan?: unknown }): Settings {
  const { photoScan: _old, ...rest } = saved;
  const merged: Settings = { ...DEFAULTS, ...rest };
  if (saved.modesVersion !== MODES_VERSION) {
    merged.engine = DEFAULTS.engine;
    merged.whatsappBrain = DEFAULTS.whatsappBrain;
    merged.scanMode = DEFAULTS.scanMode;
    merged.modesVersion = MODES_VERSION;
    merged.relaySynced = false;
  }
  return merged;
}
