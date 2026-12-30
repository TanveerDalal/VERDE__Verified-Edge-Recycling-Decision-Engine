// Verde devices the user has added to this phone (SCRUM-43, SCRUM-44). There is no sign-in yet, so "added" means
// added to this phone and the list is kept here. The code format below is a placeholder (letters and digits, 8 to 16
// of them) until the first device exists and its real pairing code is fixed.

export interface Device {
  id: string;
  name: string;
  /** Normalised code: capitals and digits only. */
  code: string;
  addedAt: number;
}

export const MAX_DEVICES = 10;
export const MAX_NAME = 30;
const CODE_MIN = 8;
const CODE_MAX = 16;

/** Capitals and digits only: spaces, dashes and case in what was typed don't matter. */
export function normaliseCode(raw: string): string {
  return String(raw ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

export function isValidCode(raw: string): boolean {
  const n = normaliseCode(raw);
  return n.length >= CODE_MIN && n.length <= CODE_MAX;
}

/** ABCD-1234 style, for showing back to the person. */
export function prettyCode(code: string): string {
  return normaliseCode(code).replace(/(.{4})(?=.)/g, '$1-');
}

export function defaultName(devices: Device[]): string {
  const names = new Set(devices.map((d) => d.name.toLowerCase()));
  if (!names.has('verde bin')) return 'Verde bin';
  for (let i = 2; i <= MAX_DEVICES + 1; i++) if (!names.has(`verde bin ${i}`)) return `Verde bin ${i}`;
  return 'Verde bin';
}

export type AddResult =
  | { ok: true; devices: Device[]; device: Device }
  | { ok: false; reason: 'invalid-code' | 'duplicate' | 'full' };

export function addDevice(devices: Device[], rawCode: string, rawName: string, now: number): AddResult {
  if (!isValidCode(rawCode)) return { ok: false, reason: 'invalid-code' };
  const code = normaliseCode(rawCode);
  if (devices.some((d) => d.code === code)) return { ok: false, reason: 'duplicate' };
  if (devices.length >= MAX_DEVICES) return { ok: false, reason: 'full' };
  const name = rawName.trim().replace(/\s+/g, ' ').slice(0, MAX_NAME) || defaultName(devices);
  const device: Device = { id: `${now.toString(36)}-${code.slice(-4).toLowerCase()}`, name, code, addedAt: now };
  return { ok: true, devices: [...devices, device], device };
}

export function removeDevice(devices: Device[], id: string): Device[] {
  return devices.filter((d) => d.id !== id);
}

export function findDevice(devices: Device[], id: string | undefined): Device | undefined {
  return devices.find((d) => d.id === id);
}

/** Read the saved list back safely: anything odd is dropped rather than crashing the app. */
export function sanitizeDevices(raw: unknown): Device[] {
  if (!Array.isArray(raw)) return [];
  const out: Device[] = [];
  for (const r of raw) {
    if (!r || typeof r !== 'object') continue;
    const o = r as Record<string, unknown>;
    if (typeof o.id !== 'string' || typeof o.name !== 'string' || typeof o.code !== 'string') continue;
    const code = normaliseCode(o.code);
    if (!isValidCode(code) || out.some((d) => d.code === code || d.id === o.id)) continue;
    out.push({
      id: o.id,
      name: o.name.slice(0, MAX_NAME) || 'Verde bin',
      code,
      addedAt: typeof o.addedAt === 'number' && Number.isFinite(o.addedAt) ? o.addedAt : 0,
    });
  }
  return out.slice(0, MAX_DEVICES);
}

/** The Home plug button only shows once a device exists. With one device it opens that device, with more it opens the list. */
export function homeDeviceTarget(devices: Device[]): { screen: 'Device'; id: string } | { screen: 'MyDevices' } | null {
  if (devices.length === 0) return null;
  if (devices.length === 1) return { screen: 'Device', id: devices[0].id };
  return { screen: 'MyDevices' };
}

/** Nothing can talk to a device yet, so say that plainly instead of showing "online". */
export function statusLine(): string {
  return 'Added on this phone · not connected yet';
}
