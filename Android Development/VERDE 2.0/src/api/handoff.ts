// "Continue on WhatsApp": hands the scan (photo and answer) or the Ask chat to the Pi, and gets back a short
// one-time code. The app then opens WhatsApp with "My scan: CODE" ready to send (see logic/handoff.ts).
//   POST http://<pi>:8081/phone/handoff   header X-Token (the Llama token)
//   multipart: payload = JSON text, photo = JPEG (scan only, optional)
//   answer {code, expires_in}; 400 {error}, 403 wrong token, 413 photo too big
// The Pi relay answers on the home network only, so this works on home Wi-Fi.

import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import ReactNativeBlobUtil from 'react-native-blob-util';
import type { HandoffPayload } from '../logic/handoff';
import { PiError } from './http';
import { RELAY_PORT } from './relay';

const PHOTO_WIDTH = 1024; // plenty for a WhatsApp picture, and small enough to send quickly
const UPLOAD_TIMEOUT_MS = 20000;

export interface HandoffResult {
  code: string;
  expiresIn: number; // seconds
  photoSent: boolean;
}

const stripFile = (uri: string) => uri.replace(/^file:\/\//, '');

/**
 * Gets the scan photo ready: a Pi-camera photo is fetched from the Pi first, then every photo is shrunk to a JPEG.
 * Returns null if anything goes wrong, because the handoff still works without the picture.
 */
async function preparePhoto(photoUri: string): Promise<{ path: string; temp: string[] } | null> {
  const temp: string[] = [];
  try {
    let localUri = photoUri;
    if (/^https?:\/\//i.test(photoUri)) {
      const res = await ReactNativeBlobUtil.config({ fileCache: true, appendExt: 'jpg', timeout: 10000 }).fetch(
        'GET',
        photoUri,
      );
      const fetched = res.path();
      if (fetched) temp.push(fetched);
      if (res.info().status !== 200 || !fetched) {
        for (const t of temp) ReactNativeBlobUtil.fs.unlink(t).catch(() => {});
        return null;
      }
      localUri = `file://${fetched}`;
    }
    const small = await manipulateAsync(localUri, [{ resize: { width: PHOTO_WIDTH } }], {
      compress: 0.8,
      format: SaveFormat.JPEG,
    });
    temp.push(stripFile(small.uri));
    return { path: stripFile(small.uri), temp };
  } catch {
    for (const t of temp) ReactNativeBlobUtil.fs.unlink(t).catch(() => {});
    return null;
  }
}

/** Sends the handoff to the Pi. Throws a PiError with a message that is fine to show the person. */
export async function postHandoff(
  address: string,
  token: string,
  payload: HandoffPayload,
  photoUri?: string,
): Promise<HandoffResult> {
  if (!address) throw new PiError('Set the Pi address in Settings first.', 'not_set');
  if (!token) throw new PiError('Set the Llama token in Settings first.', 'auth');

  const photo = payload.kind === 'scan' && photoUri ? await preparePhoto(photoUri) : null;
  const parts: { name: string; data: string; filename?: string; type?: string }[] = [
    { name: 'payload', data: JSON.stringify(payload) },
  ];
  if (photo) {
    parts.push({
      name: 'photo',
      filename: 'scan.jpg',
      type: 'image/jpeg',
      data: ReactNativeBlobUtil.wrap(photo.path),
    });
  }

  try {
    const res = await ReactNativeBlobUtil.config({ timeout: UPLOAD_TIMEOUT_MS }).fetch(
      'POST',
      `http://${address}:${RELAY_PORT}/phone/handoff`,
      { 'X-Token': token, 'Content-Type': 'multipart/form-data' },
      parts,
    );
    const status = res.info().status;
    if (status === 401 || status === 403) throw new PiError('The Pi did not accept the Llama token.', 'auth');
    if (status === 413) throw new PiError('The photo was too big for the Pi.', 'server');
    if (status === 400) {
      let why = '';
      try {
        why = String(((await res.json()) as { error?: unknown }).error ?? '');
      } catch {
        // no reason given
      }
      throw new PiError(`The Pi could not use that${why ? `: ${why}` : '.'}`, 'server');
    }
    if (status !== 200) throw new PiError(`The Pi answered with an error (${status}).`, 'server');
    const data = (await res.json()) as { code?: unknown; expires_in?: unknown };
    if (typeof data.code !== 'string' || !data.code) {
      throw new PiError('The Pi did not send a code back.', 'server');
    }
    return {
      code: data.code,
      expiresIn: typeof data.expires_in === 'number' ? data.expires_in : 1800,
      photoSent: photo !== null,
    };
  } catch (e) {
    if (e instanceof PiError) throw e;
    const message = e instanceof Error ? e.message.toLowerCase() : '';
    if (message.includes('timed out') || message.includes('timeout')) {
      throw new PiError('The Pi took too long to answer.', 'timeout');
    }
    throw new PiError("Can't reach the Pi. Is it on, and are you on the same Wi-Fi?", 'offline');
  } finally {
    // the shrunk photo and any photo fetched from the Pi are only needed for this one upload
    for (const t of photo?.temp ?? []) ReactNativeBlobUtil.fs.unlink(t).catch(() => {});
  }
}
