// Turns a photo from the phone into raw pixels for the scan model.
//  1. shrink it first (a 12 MP photo is slow to decode and the model only needs 224 px)
//  2. decode the JPEG with jpeg-js
//  3. turn it the right way up using the photo's EXIF orientation (the Pi does the same with exif_transpose)

import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { decode } from 'jpeg-js';
import type { cv } from 'react-native-executorch';

type ImageBuffer = cv.ImageBuffer;

export interface PickedPhoto {
  uri: string;
  width?: number;
  height?: number;
  /** EXIF orientation, 1 to 8 (1 = already upright). */
  orientation?: number;
  /** The JPEG bytes, when the photo is already in memory (a photo fetched from the Pi). Skips the shrink step. */
  jpeg?: Uint8Array;
}

const DECODE_WIDTH = 1024;

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Applies an EXIF orientation (2 to 8) to RGBA pixels. Orientation 1 returns the input untouched. */
export function applyOrientation(
  src: Uint8Array,
  width: number,
  height: number,
  orientation: number,
): { data: Uint8Array; width: number; height: number } {
  if (!(orientation >= 2 && orientation <= 8)) return { data: src, width, height };
  const swap = orientation >= 5; // 5 to 8 turn the picture on its side
  const dw = swap ? height : width;
  const dh = swap ? width : height;
  const out = new Uint8Array(dw * dh * 4);
  for (let y = 0; y < dh; y++) {
    for (let x = 0; x < dw; x++) {
      let sx: number;
      let sy: number;
      switch (orientation) {
        case 2: sx = width - 1 - x; sy = y; break; // mirror left-right
        case 3: sx = width - 1 - x; sy = height - 1 - y; break; // upside down
        case 4: sx = x; sy = height - 1 - y; break; // mirror top-bottom
        case 5: sx = y; sy = x; break; // transpose
        case 6: sx = y; sy = height - 1 - x; break; // turn 90 degrees clockwise
        case 7: sx = width - 1 - y; sy = height - 1 - x; break; // transverse
        default: sx = width - 1 - y; sy = x; break; // 8: turn 90 degrees anticlockwise
      }
      const si = (sy * width + sx) * 4;
      const di = (y * dw + x) * 4;
      out[di] = src[si]!;
      out[di + 1] = src[si + 1]!;
      out[di + 2] = src[si + 2]!;
      out[di + 3] = src[si + 3]!;
    }
  }
  return { data: out, width: dw, height: dh };
}

export async function photoToImageBuffer(photo: PickedPhoto): Promise<ImageBuffer> {
  let bytes = photo.jpeg;
  if (!bytes) {
    const small = photo.width && photo.width <= DECODE_WIDTH;
    const shrunk = await manipulateAsync(photo.uri, small ? [] : [{ resize: { width: DECODE_WIDTH } }], {
      format: SaveFormat.JPEG,
      compress: 0.92,
      base64: true,
    });
    if (!shrunk.base64) throw new Error("Couldn't read that photo.");
    bytes = base64ToBytes(shrunk.base64);
  }
  const raw = decode(bytes, { useTArray: true, formatAsRGBA: true, maxMemoryUsageInMB: 256 });
  const turned = applyOrientation(raw.data as Uint8Array, raw.width, raw.height, photo.orientation ?? 1);
  return { data: turned.data, width: turned.width, height: turned.height, format: 'rgba', layout: 'hwc' };
}
