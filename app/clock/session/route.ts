import { cookies } from 'next/headers';
import { pair, record } from '@/lib/storeClock';
import { getInternalUser } from '@/lib/internalUser';
import { coordinates } from '@/lib/rosterRules';
export async function POST(request: Request) {
  if (request.headers.get('x-clock') !== '1' || (await getInternalUser()))
    return new Response(null, { status: 403 });
  const { action, code, lat, lng, accuracy } = await request.json();
  if (typeof code !== 'string') return new Response(null, { status: 400 });
  let ok = false;
  if (action === 'pair') {
    const token = await pair(code);
    if (token) {
      cookies().set('store-clock', token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'strict',
        path: '/clock',
        maxAge: 43200,
      });
      ok = true;
    }
  } else if (action === 'in' || action === 'out') {
    ok = await record(
      cookies().get('store-clock')?.value ?? '',
      code,
      action === 'in',
      coordinates(String(lat ?? ''), String(lng ?? ''), String(accuracy ?? '')),
    );
  }
  return new Response(null, { status: ok ? 204 : 400 });
}
