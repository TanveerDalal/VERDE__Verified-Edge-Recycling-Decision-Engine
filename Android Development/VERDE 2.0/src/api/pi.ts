// The Pi classifier server (Flask, port 5000): GET /health, POST /scan, POST /classify.

import { fetchJson, PiError } from './http';

export interface ScanResult {
  label?: string | null; // e.g. "Plastic"
  confidence?: number | null; // 0..1
  uncertain?: boolean | null; // true when the model isn't sure
  bin?: string | null;
  steps?: string[] | null;
  warnings?: string[] | null;
  why_it_matters?: string | null;
  probabilities?: Record<string, number> | null; // all 8 classes
  timings_ms?: Record<string, number> | null;
}

export interface ScanOutcome {
  result: ScanResult;
  roundTripMs: number;
  photoUri?: string; // the photo that was classified (shown on the Result screen)
  source?: 'pi' | 'phone'; // who worked it out (the Pi when missing)
}

export const PI_CLASSIFIER_PORT = 5000;

function base(address: string): string {
  if (!address) throw new PiError('Set the Pi address in Settings first.', 'not_set');
  return `http://${address}:${PI_CLASSIFIER_PORT}`;
}

/** A fresh still from the Pi camera's live preview (the Scan screen refreshes it). */
export function snapshotUrl(address: string): string {
  return `${base(address)}/snapshot?t=${Date.now()}`;
}

/** True if the Pi answers /health with status "ok". */
export async function isPiOnline(address: string): Promise<boolean> {
  try {
    const h = await fetchJson<{ status?: string }>(`${base(address)}/health`, { method: 'GET', timeoutMs: 4000 });
    return h.status === 'ok';
  } catch {
    return false;
  }
}

/** Ask the Pi to take a photo with its own camera and classify it. */
export async function scanWithPiCamera(address: string): Promise<ScanOutcome> {
  const start = Date.now();
  const result = await fetchJson<ScanResult>(`${base(address)}/scan`, { method: 'POST', timeoutMs: 30000 });
  // The Pi keeps the photo it just scanned, so the Result screen can show it.
  return { result, roundTripMs: Date.now() - start, photoUri: `${base(address)}/last_scan?t=${Date.now()}`, source: 'pi' };
}

/** Send a photo from the phone to the Pi and classify it there. */
export async function classifyPhoto(address: string, photoUri: string): Promise<ScanOutcome> {
  const start = Date.now();
  // Read the photo into memory first, then send the bytes as the request body.
  // (The Pi accepts a raw image body as well as a multipart "image" field.)
  let photo: Blob;
  try {
    photo = await (await fetch(photoUri)).blob();
  } catch {
    throw new PiError("Couldn't read that photo from the phone. Try another one.", 'photo');
  }
  const result = await fetchJson<ScanResult>(`${base(address)}/classify`, {
    method: 'POST',
    headers: { 'Content-Type': 'image/jpeg' },
    body: photo,
    timeoutMs: 30000,
  });
  return { result, roundTripMs: Date.now() - start, photoUri, source: 'pi' };
}