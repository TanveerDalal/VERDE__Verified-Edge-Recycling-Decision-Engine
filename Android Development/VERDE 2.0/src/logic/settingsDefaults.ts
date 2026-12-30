// The settings the app saves on the phone, their defaults (Phone first everywhere) and the one-time
// reset that moves phones with older saved settings onto those defaults. No React Native in here, so tests can run it.

export type ThemeMode = 'system' | 'light' | 'dark';
export type Engine = 'pi' | 'phone' | 'builtin';
export type WhatsAppBrain = 'pi' | 'phone';
/** Where something happens: on this phone or on the Raspberry Pi. */
export type Source = 'phone' | 'pi';
/** The pages the Account screen opens for each group of settings. */
export type SettingsSection = 'theme' | 'scan' | 'ask' | 'whatsapp' | 'switchboard' | 'pi';

export interface Settings {
  piAddress: string; // e.g. 10.230.101.96  (no http://, no port)
  llamaToken: string;
  engine: Engine; // 'phone' = Llama 3.2 1B on this phone (default), 'pi' = Llama 3.1 8B on the Pi, 'builtin' = checked answers
  whatsappBrain: WhatsAppBrain; // who answers WhatsApp: this phone (Llama 3.2 1B, default) or the Pi (Llama 3.1 8B)
  cameraSource: Source; // Scan: who takes the photo. 'phone' by default
  modelSource: Source; // Scan: who checks the photo (which EfficientNet runs). 'phone' by default
  themeMode: ThemeMode;
  modesVersion: number; // 3 = the Phone-first defaults and the separate camera/model choice are in place
  relaySynced: boolean; // no longer used: the switchboard now remembers which side answers WhatsApp
  phoneStopped: boolean; // true after Stop on the notification: Llama stays off on this phone until you start it again
  userName: string; // shown in the Profile greeting. Kept on this phone only
  userEmail: string; // optional, kept on this phone only
  addressLine1: string; // the person's address, kept on this phone only. Nothing sends it anywhere
  addressLine2: string;
  addressTown: string;
  addressCounty: string;
  addressPostcode: string; // saved in the form CB1 1AA
  switchboardAddress: string; // Verde's cloud switchboard, e.g. verde-switchboard.something.workers.dev. Typed on the phone, never in the repo
  switchboardKey: string; // this phone's key to the switchboard. Typed on the phone, never in the repo
  verdeWhatsApp: string; // Verde's WhatsApp number as digits with the country code (447...). Typed on the phone, never in the repo
}

/** Bump when the defaults for the modes change, so phones that already saved settings get moved once. */
export const MODES_VERSION = 3;

export const DEFAULTS: Settings = {
  piAddress: '',
  llamaToken: '',
  engine: 'phone',
  whatsappBrain: 'phone',
  cameraSource: 'phone',
  modelSource: 'phone',
  themeMode: 'system',
  modesVersion: MODES_VERSION,
  relaySynced: false,
  phoneStopped: false,
  userName: '',
  userEmail: '',
  addressLine1: '',
  addressLine2: '',
  addressTown: '',
  addressCounty: '',
  addressPostcode: '',
  switchboardAddress: '',
  switchboardKey: '',
  verdeWhatsApp: '',
};

type Saved = Partial<Settings> & { photoScan?: unknown; scanMode?: unknown };

/**
 * Saved settings from an older build keep the Pi address, token and theme.
 *  - Before version 2 (Pi first): the modes are reset to Phone once.
 *  - Version 2 had a single scan mode: it becomes both the camera and the model choice.
 */
export function migrateSettings(saved: Saved): Settings {
  const { photoScan: _photoScan, scanMode, ...rest } = saved;
  const merged: Settings = { ...DEFAULTS, ...rest };
  if (saved.modesVersion === MODES_VERSION) return merged;
  if (saved.modesVersion === 2) {
    const both: Source = scanMode === 'pi' ? 'pi' : 'phone';
    merged.cameraSource = both;
    merged.modelSource = both;
  } else {
    merged.engine = DEFAULTS.engine;
    merged.whatsappBrain = DEFAULTS.whatsappBrain;
    merged.cameraSource = DEFAULTS.cameraSource;
    merged.modelSource = DEFAULTS.modelSource;
    merged.relaySynced = false;
  }
  merged.modesVersion = MODES_VERSION;
  return merged;
}
