export const maxProfilePhotoBytes = 10_000_000;
export const profilePhotoRequestBytes = 2_000_000;

export async function prepareProfilePhoto(photo: File) {
  if (!photo.size || photo.size > maxProfilePhotoBytes) {
    throw new Error('Choose a photo up to 10 MB.');
  }
  if (photo.size <= profilePhotoRequestBytes) return photo;

  if (!['image/jpeg', 'image/png', 'image/webp'].includes(photo.type)) {
    throw new Error('Choose a JPG, PNG or WebP photo.');
  }

  const bitmap = await createImageBitmap(photo, { imageOrientation: 'from-image' });
  try {
    const scale = Math.min(1, 512 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('The photo could not be resized.');
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const resized = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.88));
    if (!resized || resized.size > profilePhotoRequestBytes) {
      throw new Error('The resized photo could not be prepared.');
    }
    return new File([resized], 'profile-photo', { type: resized.type });
  } finally {
    bitmap.close();
  }
}
