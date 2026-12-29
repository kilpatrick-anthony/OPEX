import { getHrActor } from '@/lib/hrAccess';
import { recruitmentDb } from '@/lib/hrRecruitment';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const actor = await getHrActor();
  if (!actor?.isDirector) return new Response(null, { status: 403 });
  const id = new URL(request.url).searchParams.get('id');
  const sql = await recruitmentDb();
  const [row] = await sql`SELECT encode(cv,'base64') AS pdf FROM hr_applications WHERE id::text=${id}`;
  if (!row) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(Buffer.from(row.pdf, 'base64')), { headers: {
    'Content-Type': 'application/pdf',
    'Content-Disposition': 'attachment; filename="CV-' + id + '.pdf"',
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
  } });
}
