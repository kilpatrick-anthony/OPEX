import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { StaffInputShell } from '@/app/staff/shell';
import { developmentDatabase, formId, getDevelopmentActor } from '@/lib/peopleDevelopmentDb';

export const dynamic = 'force-dynamic';

export default async function NoticeReceipts({ searchParams }: { searchParams: { notice?: string } }) {
  const ctx = await getDevelopmentActor();
  if (!ctx?.editor) redirect('/staff/my-week');
  const id = formId(searchParams.notice);
  if (!id) notFound();
  const sql = await developmentDatabase();
  const [notice] = await sql`SELECT title, store_id, audience, requires_ack FROM hr_notices WHERE id = ${id}`;
  if (!notice) notFound();
  const audience = await sql`
    WITH accounts AS (
      SELECT u.id, u.name, u.role,
        u.role IN ('director','super_admin') OR EXISTS (
          SELECT 1 FROM hr_store_leads l JOIN stores s ON s.id = l.store_id AND s.isactive
          WHERE l.user_id = u.id AND p.id IS NOT NULL AND 'hr' = ANY(string_to_array(u.portalaccess,','))
        ) AS lead,
        (CASE WHEN p.id IS NULL THEN u.storeid ELSE p.store_id END = ${notice.store_id} OR
          ${notice.store_id} = ANY(p.secondary_store_ids) OR EXISTS (
            SELECT 1 FROM hr_store_leads l JOIN stores s ON s.id = l.store_id AND s.isactive
            WHERE l.user_id = u.id AND l.store_id = ${notice.store_id} AND p.id IS NOT NULL
              AND 'hr' = ANY(string_to_array(u.portalaccess,','))
          )) AS matches_store
      FROM users u LEFT JOIN hr_people p ON p.user_id = u.id
      WHERE u.isactive AND u.role <> 'manager' AND p.archived_at IS NULL
    )
    SELECT a.id, a.name, r.acknowledged_at FROM accounts a
    LEFT JOIN hr_notice_receipts r ON r.notice_id = ${id} AND r.user_id = a.id
    WHERE (${notice.store_id}::integer IS NULL OR matches_store) AND
      (${notice.audience} = 'all' OR (${notice.audience} = 'leads' AND lead) OR (${notice.audience} = 'team' AND NOT lead))
    ORDER BY r.acknowledged_at NULLS FIRST, a.name
  `;
  return <StaffInputShell title={notice.title} customTitle description="Acknowledgements from the currently eligible named accounts.">
    <Link href="/staff/my-week" className="hr-link">Back to My Week</Link>
    <section className="hr-panel">
      <p className="font-semibold">{notice.requires_ack ? `${audience.filter(a=>a.acknowledged_at).length} of ${audience.length} acknowledged` : 'This notice does not require acknowledgement.'}</p>
      {notice.requires_ack && <ul className="mt-3 divide-y divide-slate-100">{audience.map(a=><li key={a.id} className="flex justify-between gap-4 py-2 text-sm"><span>{a.name}</span><span>{a.acknowledged_at ? 'Acknowledged' : 'Pending'}</span></li>)}</ul>}
    </section>
  </StaffInputShell>;
}
