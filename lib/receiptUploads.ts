const MAX_RECEIPT_FILE_BYTES = 5 * 1024 * 1024;
const MAX_REQUEST_BODY_BYTES = 4 * 1024 * 1024;
const IMAGE_COMPRESSION_THRESHOLD_BYTES = 500 * 1024;
const MAX_IMAGE_DIMENSION = 1800;
const COMPRESSIBLE_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export const RECEIPT_UPLOAD_TOO_LARGE_MESSAGE =
  'Receipt attachments are too large to submit. Reduce image or PDF sizes, or upload fewer receipts.';

function readAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Failed to read receipt file'));
    };
    reader.onerror = () => reject(new Error('Failed to read receipt file'));
    reader.readAsDataURL(file);
  });
}

async function compressReceiptImage(file: File): Promise<string> {
  if (
    file.size <= IMAGE_COMPRESSION_THRESHOLD_BYTES
    || !COMPRESSIBLE_IMAGE_TYPES.has(file.type)
    || typeof createImageBitmap !== 'function'
  ) {
    return readAsDataUrl(file);
  }

  const image = await createImageBitmap(file);
  try {
    const scale = Math.min(1, MAX_IMAGE_DIMENSION / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);

    const context = canvas.getContext('2d');
    if (!context) throw new Error('Unable to process receipt image.');

    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);

    const compressed = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, 'image/jpeg', 0.8);
    });
    if (!compressed) throw new Error('Unable to process receipt image.');

    const compressedDataUrl = await readAsDataUrl(compressed);
    const originalDataUrl = await readAsDataUrl(file);
    return compressedDataUrl.length < originalDataUrl.length ? compressedDataUrl : originalDataUrl;
  } finally {
    image.close();
  }
}

export async function readReceiptFiles(files: File[]): Promise<string[]> {
  if (files.some((file) => file.size > MAX_RECEIPT_FILE_BYTES)) {
    throw new Error('Each receipt file must be under 5 MB.');
  }

  return Promise.all(files.map((file) => (
    file.type.startsWith('image/') ? compressReceiptImage(file) : readAsDataUrl(file)
  )));
}

export function serializeReceiptRequestBody(payload: object): string {
  const body = JSON.stringify(payload);
  if (new TextEncoder().encode(body).byteLength > MAX_REQUEST_BODY_BYTES) {
    throw new Error(RECEIPT_UPLOAD_TOO_LARGE_MESSAGE);
  }
  return body;
}
