import { PHOTO_MAX_EDGE, PHOTO_UPLOAD_BYTES } from './oakerPhotos';

export async function compressPhoto(file: File) {
  const image = new Image();
  image.src = URL.createObjectURL(file);
  try {
    await image.decode();
  } catch {
    throw new Error('Cannot open this image. Try a JPEG or PNG.');
  } finally {
    URL.revokeObjectURL(image.src);
  }
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Cannot prepare photo on this device.');
  for (const edge of [PHOTO_MAX_EDGE, 1024, 800]) {
    const scale = Math.min(1, edge / Math.max(image.naturalWidth, image.naturalHeight));
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.72));
    if (blob && blob.size <= PHOTO_UPLOAD_BYTES) return blob;
  }
  throw new Error('Could not compress this photo. Try a smaller image.');
}

export function discardPhotos(urls: string[]) {
  if (!urls.length) return;
  void fetch('/api/oaker/photos', {
    method: 'DELETE',
    body: JSON.stringify(urls),
    keepalive: true,
  }).catch(() => console.warn('Could not remove unused Oaker photos.'));
}
