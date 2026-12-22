import { getHrActor, getHrPerson } from '@/lib/hrAccess';
import { hrDatabase } from '@/lib/hrDb';

export const dynamic = 'force-dynamic';

const privateHeaders = {
  'Cache-Control': 'private, no-store',
  'X-Content-Type-Options': 'nosniff',
  'Cross-Origin-Resource-Policy': 'same-origin',
};

export async function GET(_request: Request, { params }: { params: { id: string } }) {
  const actor = await getHrActor();
  if (!actor) return new Response(null, { status: 403, headers: privateHeaders });
  const id = Number(params.id);
  if (!Number.isInteger(id) || id < 1 || id > 2_147_483_647 || !await getHrPerson(actor, id)) {
    return new Response(null, { status: 404, headers: privateHeaders });
  }

  const sql = await hrDatabase();
  const [photo] = await sql`SELECT encode(contents, 'base64') AS contents FROM hr_profile_photos WHERE person_id = ${id}`;
  if (!photo) return new Response(null, { status: 404, headers: privateHeaders });
  return new Response(new Uint8Array(Buffer.from(photo.contents, 'base64')), {
    headers: { ...privateHeaders, 'Content-Type': 'image/webp' },
  });
}
