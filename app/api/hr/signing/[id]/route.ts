import { getHrActor } from '@/lib/hrAccess';
import { documentDatabase } from '@/lib/hrDocumentDb';

export const dynamic = 'force-dynamic';
export async function GET(request: Request, { params }: { params: { id: string } }) {
  const actor = await getHrActor();
  if (!actor) return new Response(null, { status: 403 });
  const id = Number(params.id);
  if (!Number.isInteger(id) || id < 1 || id > 2_147_483_647) return new Response(null, { status: 404 });
  const original = new URL(request.url).searchParams.get('original') === '1';
  const sql = await documentDatabase();
  const [file] = await sql`SELECT encode(CASE WHEN d.status='signed' AND NOT ${original} THEN d.signed_pdf ELSE d.original_pdf END,'base64') AS contents,
    d.status FROM hr_document_issues d JOIN hr_people p ON p.id=d.person_id WHERE d.id=${id} AND
    (${actor.isDirector} OR (p.user_id=${actor.id} AND p.archived_at IS NULL AND d.recipient_user_id=${actor.id} AND d.status IN ('issued','signed')))`;
  if (!file?.contents) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(Buffer.from(file.contents,'base64')), { headers: {
    'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="hr-document-${id}${file.status === 'signed' && !original ? '-signed' : '-original'}.pdf"`,
    'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin', 'Content-Security-Policy': "default-src 'none'; sandbox",
  } });
}
