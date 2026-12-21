export const PHOTOS_PER_QUESTION = 4;
export const PHOTOS_PER_CHECK = 40;
export const PHOTO_MAX_EDGE = 1280;
export const PHOTO_UPLOAD_BYTES = 1024 * 1024;
export const PHOTO_PATH = '/api/oaker/photos?id=';

export function photoId(value: unknown) {
  if (typeof value !== 'string' || !value.startsWith(PHOTO_PATH)) return null;
  const id = value.slice(PHOTO_PATH.length);
  return /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id) ? id : null;
}

export function photoLimitError(questionCount: number, total: number) {
  if (questionCount > PHOTOS_PER_QUESTION) return `Choose up to ${PHOTOS_PER_QUESTION} photos per question.`;
  if (total > PHOTOS_PER_CHECK) return `A check can have up to ${PHOTOS_PER_CHECK} photos. Remove a photo before adding more.`;
  return '';
}
