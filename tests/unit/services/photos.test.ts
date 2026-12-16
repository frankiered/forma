import { randomBytes } from 'node:crypto';
import sharp from 'sharp';
import { describe, expect, test } from 'vitest';
import { MAX_PHOTO_BYTES, cleanPhoto } from '@/server/services/photos';

/** Left half red, right half blue, so a turn can be seen. */
const picture = (width: number, height: number) => sharp({ create: { width, height, channels: 3, background: '#ff0000' } })
  .composite([{ input: { create: { width: Math.floor(width / 2), height, channels: 3, background: '#0000ff' } }, left: Math.ceil(width / 2), top: 0 }]);
const noise = (side: number) => sharp(randomBytes(side * side * 3), { raw: { width: side, height: side, channels: 3 } });
const pixel = async (bytes: Uint8Array, left: number, top: number) => [...(await sharp(bytes).extract({ left, top, width: 1, height: 1 }).raw().toBuffer())];
const SECRET = 'GPS 12.3456 phone of nobody';

describe('a photo', () => {
  test('loses its location, camera, color profile and every other note', async () => {
    const original = await picture(400, 300).withExif({ IFD0: { Make: 'Invented', ImageDescription: SECRET }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '45/1 4/1 0/1' } }).withIccProfile('p3').jpeg().toBuffer();
    expect((await sharp(original).metadata()).exif).toBeDefined();
    expect(original.includes(SECRET)).toBe(true);
    const clean = await cleanPhoto(original);
    const m = await sharp(clean).metadata();
    expect([m.exif, m.icc, m.iptc, m.xmp, m.orientation]).toEqual([undefined, undefined, undefined, undefined, undefined]);
    expect(Buffer.from(clean).includes(SECRET)).toBe(false);
    expect(Buffer.from(clean).includes('Invented')).toBe(false);
  });
  test('loses what is hidden behind the picture or in a comment', async () => {
    const plain = await picture(100, 100).jpeg().toBuffer();
    const behind = Buffer.concat([plain, Buffer.from(`<script>${SECRET}</script>`)]);
    const note = Buffer.from(SECRET);
    const comment = Buffer.concat([plain.subarray(0, 2), Buffer.from([0xff, 0xfe, 0, note.length + 2]), note, plain.subarray(2)]);
    const twoEnds = Buffer.concat([plain, Buffer.from(SECRET), Buffer.from([0xff, 0xd9])]);
    for (const file of [behind, comment, twoEnds]) {
      const clean = await cleanPhoto(file);
      expect(Buffer.from(clean).includes(SECRET)).toBe(false);
      expect((await sharp(clean).metadata()).width).toBe(100);
    }
  });
  test('is turned the right way up before the note about its rotation is removed', async () => {
    const lying = await picture(400, 200).withMetadata({ orientation: 6 }).jpeg({ quality: 95 }).toBuffer();
    const clean = await cleanPhoto(lying);
    const m = await sharp(clean).metadata();
    expect([m.width, m.height, m.orientation]).toEqual([200, 400, undefined]);
    // A quarter turn to the right puts the left half on top.
    const [top, bottom] = [await pixel(clean, 100, 20), await pixel(clean, 100, 380)];
    expect(top[0]).toBeGreaterThan(200);
    expect(bottom[2]).toBeGreaterThan(200);
  });
  test('is at most 2000 pixels on its longer side, and never made larger', async () => {
    const big = await sharp(await cleanPhoto(await picture(3000, 1500).jpeg().toBuffer())).metadata();
    expect([big.width, big.height]).toEqual([2000, 1000]);
    const small = await sharp(await cleanPhoto(await picture(60, 40).png().toBuffer())).metadata();
    expect([small.width, small.height, small.format]).toEqual([60, 40, 'jpeg']);
  });
  test.each(['png', 'webp'] as const)('in %s becomes a JPEG, with clear parts in white', async (format) => {
    const clean = await cleanPhoto(await sharp({ create: { width: 50, height: 50, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).toFormat(format).toBuffer());
    expect((await sharp(clean).metadata()).format).toBe('jpeg');
    expect((await pixel(clean, 25, 25)).every((v) => v > 250)).toBe(true);
  });
  test('that was cleaned before keeps the same bytes, so a restored copy is equal', async () => {
    const once = await cleanPhoto(await picture(500, 300).jpeg().toBuffer());
    expect(Buffer.from(await cleanPhoto(once)).equals(Buffer.from(once))).toBe(true);
  });
});

describe('refused', () => {
  test('a file over 4 MB', async () => {
    const large = await noise(1500).png().toBuffer();
    expect(large.length).toBeGreaterThan(MAX_PHOTO_BYTES);
    await expect(cleanPhoto(large)).rejects.toMatchObject({ code: 'too_large' });
  });
  test('a file that is not a picture, whatever it calls itself', async () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>';
    for (const text of [svg, '<html></html>', 'GIF89a......', '%PDF-1.7', '']) await expect(cleanPhoto(Buffer.from(text)), text).rejects.toMatchObject({ code: 'invalid', message: expect.stringMatching(/JPEG, PNG or WebP/) });
  });
  test('a file that only starts like a picture, or stops halfway', async () => {
    await expect(cleanPhoto(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(500, 7)]))).rejects.toMatchObject({ code: 'invalid', message: expect.stringMatching(/damaged/) });
    const half = await noise(300).jpeg().toBuffer();
    await expect(cleanPhoto(half.subarray(0, half.length / 2))).rejects.toMatchObject({ code: 'invalid' });
  });
  test('a small file that unpacks to an enormous picture', async () => {
    const bomb = await sharp({ create: { width: 12_000, height: 12_000, channels: 3, background: '#fff' } }).png({ compressionLevel: 9 }).toBuffer();
    expect(bomb.length).toBeLessThan(MAX_PHOTO_BYTES);
    const before = process.memoryUsage().rss;
    await expect(cleanPhoto(bomb)).rejects.toMatchObject({ code: 'invalid', message: expect.stringMatching(/too many pixels/) });
    // Unpacked it would take 432 MB.
    expect(process.memoryUsage().rss - before).toBeLessThan(100_000_000);
  });
});
