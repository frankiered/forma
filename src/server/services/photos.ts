import type { z } from 'zod';
import type { photo } from '@/contract/v1';
import type { Db } from '../db/db';
import { insert, remove, touch } from '../db/rows';
import { getGarment, type Garment, type StoredPhoto } from './garments';
import { Problem, gone } from './problem';

/** One owner's folder of pictures. It takes photo ids, never paths, so nothing outside the folder can be named. */
export interface PhotoFolder {
  put(id: string, jpeg: Uint8Array): Promise<void>;
  read(id: string): Promise<Uint8Array | null>;
  /** Addresses that work for `seconds`. Photos that cannot be signed are left out. */
  sign(ids: string[], seconds: number): Promise<Map<string, string>>;
  remove(ids: string[]): Promise<void>;
}

export const MAX_PHOTO_BYTES = 4 * 1024 * 1024;
const MAX_SIDE = 2000;
/** A phone takes about 48 million. A small file that unpacks to more than this is a trick. */
const MAX_PIXELS = 64_000_000;
const SIGNED_FOR_SECONDS = 5 * 60;

/** Decides by content, never by name. SVG is left out because it can carry scripts. */
export function isPicture(bytes: Uint8Array): boolean {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) || b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ||
    (b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP');
}

/** True when a JPEG holds the picture and nothing else: no camera data, no comment, nothing stored behind the end. */
function isBare(b: Uint8Array): boolean {
  if (b.at(-2) !== 0xff || b.at(-1) !== 0xd9) return false;
  for (let at = 2; at + 4 <= b.length && b[at] === 0xff;) {
    const marker = b[at + 1]!;
    if (marker === 0xda) {
      let end = at;
      while (end < b.length - 1 && !(b[end] === 0xff && b[end + 1] === 0xd9)) end++;
      return end === b.length - 2;
    }
    if (marker === 0xfe || (marker > 0xe0 && marker <= 0xef)) return false;
    at += 2 + (b[at + 2]! << 8) + b[at + 3]!;
  }
  return false;
}

/**
 * Draws the picture again: turned the right way up, at most 2000 pixels wide or high, and without anything else the file carried.
 * Location, camera and time are gone, and so is whatever was hidden behind the picture. One that already went through here is kept as it is.
 */
export async function cleanPhoto(bytes: Uint8Array): Promise<Uint8Array> {
  if (bytes.byteLength > MAX_PHOTO_BYTES) throw new Problem('too_large', 'That picture is over 4 MB. Choose a smaller one.');
  if (!isPicture(bytes)) throw new Problem('invalid', 'Use a JPEG, PNG or WebP picture.');
  // Loaded here, so calls that have no picture do not wait for it.
  const { default: sharp } = await import('sharp');
  const open = () => sharp(bytes, { limitInputPixels: MAX_PIXELS, failOn: 'error' });
  try {
    const { format, width, height } = await open().metadata();
    if (format === 'jpeg' && width <= MAX_SIDE && height <= MAX_SIDE && isBare(bytes)) {
      // Reads every pixel, so a damaged picture is noticed now.
      await open().stats();
      return bytes;
    }
    const clean = await open().rotate().resize({ width: MAX_SIDE, height: MAX_SIDE, fit: 'inside', withoutEnlargement: true }).flatten({ background: '#ffffff' }).jpeg({ quality: 85 }).toBuffer();
    if (clean.byteLength > MAX_PHOTO_BYTES) throw new Problem('too_large', 'That picture is too detailed to keep. Choose a smaller one.');
    return new Uint8Array(clean);
  } catch (error) {
    if (error instanceof Problem) throw error;
    throw new Problem('invalid', /pixel limit/i.test(String(error)) ? 'That picture has too many pixels. Choose a smaller one.' : 'That picture is damaged and cannot be read.');
  }
}

export async function addPhoto(db: Db, folder: PhotoFolder, garmentId: string, jpeg: Uint8Array, caption: string): Promise<Garment> {
  if (!(await touch(db, 'garments', garmentId)).length) throw gone('garment');
  const [row] = await insert<StoredPhoto>(db, 'photos', [{ garmentId, bytes: jpeg.byteLength, caption }]);
  // Last, so a picture that cannot be stored leaves no row behind.
  await folder.put(row!.id, jpeg);
  return getGarment(db, garmentId);
}
export async function removePhoto(db: Db, id: string): Promise<void> {
  const [row] = await db.query<{ garment_id: string }>('select garment_id from photos where id = $1', [id]);
  await remove(db, 'photos', id, 'photo');
  await touch(db, 'garments', row!.garment_id);
}
export const photoIds = async (db: Db, garmentId?: string): Promise<string[]> =>
  (await db.query<{ id: string }>(`select id from photos ${garmentId ? 'where garment_id = $1' : ''} order by seq`, garmentId ? [garmentId] : [])).map((r) => r.id);

/** Adds an address that works for five minutes. When the store of pictures is down, the rest of the wardrobe still shows. */
export async function withAddresses(folder: PhotoFolder, photos: StoredPhoto[]): Promise<Map<string, z.output<typeof photo>>> {
  const expiresAt = new Date(Date.now() + SIGNED_FOR_SECONDS * 1000).toISOString();
  const urls = photos.length ? await folder.sign(photos.map((p) => p.id), SIGNED_FOR_SECONDS).catch(() => new Map<string, string>()) : new Map<string, string>();
  return new Map(photos.map((p) => [p.id, { id: p.id, caption: p.caption, url: urls.get(p.id) ?? '', expiresAt }]));
}
