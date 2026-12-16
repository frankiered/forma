const LONGEST = 1800;
const LIMIT = 3_900_000;

/**
 * Draws the photo again at a sensible size before it leaves the device.
 * Drawing it again also leaves behind everything hidden in the file, such as the place and the camera.
 */
export async function shrinkPhoto(file: File): Promise<Blob> {
  const picture = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => null);
  if (!picture) throw new Error('That file is not a picture this browser can open.');
  const scale = Math.min(1, LONGEST / Math.max(picture.width, picture.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(picture.width * scale);
  canvas.height = Math.round(picture.height * scale);
  canvas.getContext('2d')!.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  for (const quality of [0.86, 0.7, 0.5]) {
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/jpeg', quality));
    if (blob && blob.size <= LIMIT) return blob;
  }
  throw new Error('That picture is too large, even after making it smaller.');
}
