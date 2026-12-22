import { getHrActor } from '@/lib/hrAccess';
import { hrDatabase } from '@/lib/hrDb';

export const dynamic = 'force-dynamic';

export async function GET(request: Request, { params }: { params: { id: string } }) {
  const actor = await getHrActor();
  if (!actor) return new Response(null, { status: 403 });
  const id = Number(params.id);
  if (!Number.isInteger(id) || id < 1 || id > 2_147_483_647) return new Response(null, { status: 404 });

  const sql = await hrDatabase();
  const [file] = await sql`
    SELECT encode(f.contents, 'base64') AS contents
    FROM hr_files f JOIN hr_records r ON r.id = f.record_id JOIN hr_people p ON p.id = r.person_id
    WHERE f.record_id = ${id} AND (
      ${actor.isDirector}
      OR (p.user_id = ${actor.id} AND p.archived_at IS NULL AND f.employee_visible AND r.employee_visible AND r.status <> 'draft')
    )
  `;
  if (!file) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(Buffer.from(file.contents, 'base64')), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="oakberry-hr-${id}.pdf"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Cross-Origin-Resource-Policy': 'same-origin',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    },
  });
}
