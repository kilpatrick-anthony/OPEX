import { getServerSession } from 'next-auth/next';
import { NextResponse } from 'next/server';
import sharp from 'sharp';
import { authOptions } from '@/lib/authOptions';
import { discardOakerPhotos, getOakerPhoto, saveOakerPhoto } from '@/lib/db';
import { PHOTO_MAX_EDGE, PHOTO_PATH, PHOTO_UPLOAD_BYTES, photoId } from '@/lib/oakerPhotos';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return NextResponse.json({ error: 'Please sign in again.' }, { status: 401 });
  const bytes = Buffer.from(await request.arrayBuffer());
  if (bytes.length > PHOTO_UPLOAD_BYTES) {
    return NextResponse.json({ error: 'Photo too large. Choose a smaller image.' }, { status: 413 });
  }

  let jpeg: Buffer;
  try {
    const image = sharp(bytes, { limitInputPixels: PHOTO_MAX_EDGE ** 2 });
    const { format, width, height } = await image.metadata();
    if (format !== 'jpeg' || Math.max(width, height) > PHOTO_MAX_EDGE) throw new Error();
    // Decode and strip metadata before serving evidence to other staff.
    jpeg = await image.jpeg({ quality: 82, mozjpeg: true }).toBuffer();
  } catch {
    return NextResponse.json({ error: 'Could not read this photo. Please choose another.' }, { status: 400 });
  }
  const id = await saveOakerPhoto(Number(session.user.id), jpeg);
  return NextResponse.json({ url: PHOTO_PATH + id }, { status: 201 });
}

export async function GET(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return new Response(null, { status: 401 });
  const id = photoId(PHOTO_PATH + new URL(request.url).searchParams.get('id'));
  const data = id && await getOakerPhoto(id, { userId: Number(session.user.id) });
  if (!data) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(data), {
    headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, no-store' },
  });
}

export async function DELETE(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) return new Response(null, { status: 401 });
  const urls = await request.json().catch(() => null);
  if (!Array.isArray(urls) || !urls.every(url => photoId(url))) return new Response(null, { status: 400 });
  await discardOakerPhotos(Number(session.user.id), urls.map(url => photoId(url)!));
  return new Response(null, { status: 204 });
}
