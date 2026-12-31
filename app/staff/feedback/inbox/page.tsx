import { getCompany } from '@/lib/companyServer';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getInternalUser } from '@/lib/internalUser';
import { staffInputDatabase } from '@/lib/staffInputDb';
import { changeFeedbackStatus } from '@/app/staff/actions';
import { StaffInputShell } from '@/app/staff/shell';

export const dynamic = 'force-dynamic';
export async function generateMetadata() {
  const { company } = await getCompany();
  return { title: 'Staff Feedback Inbox' + ' | ' + company.name };
}

export default async function FeedbackInbox({ searchParams }: { searchParams: { reviewed?: string; page?: string } }) {
  const { company } = await getCompany();
  const user = await getInternalUser();
  if (!user) redirect('/login?next=feedbackInbox');
  if (!['director','super_admin'].includes(user.role)) redirect('/portal');
  const reviewed = searchParams.reviewed === '1';
  const page = Math.max(1, Math.min(20_000, Number.parseInt(searchParams.page ?? '1', 10) || 1));
  const sql = await staffInputDatabase();
  const items = await sql`
    SELECT id, message, received_on::text AS received_on FROM staff_feedback WHERE reviewed = ${reviewed}
    ORDER BY received_on DESC, id LIMIT 26 OFFSET ${(page - 1) * 25}
  ` as Array<{ id: string; message: string; received_on: string }>;
  const pageUrl = (p: number) => `/staff/feedback/inbox?reviewed=${reviewed ? '1' : '0'}&page=${p}`;
  return (
    <StaffInputShell title="Staff Feedback Inbox" description="Anonymous submissions for directors.">
      <nav className="flex flex-wrap gap-5 text-sm" aria-label="Feedback inbox">
        <Link className="hr-link" href="/staff/feedback/inbox" aria-current={!reviewed ? 'page' : undefined}>New feedback</Link>
        <Link className="hr-link" href="/staff/feedback/inbox?reviewed=1" aria-current={reviewed ? 'page' : undefined}>Reviewed</Link>
        <Link className="hr-link" href="/staff/ideas/inbox">{company.ideas} inbox</Link>
      </nav>
      {!items.length && <p className="hr-panel">No feedback in this view.</p>}
      <ul className="space-y-3">{items.slice(0, 25).map((item) => <li className="hr-panel" key={item.id}>
        <time className="text-sm text-slate-600" dateTime={item.received_on}>{item.received_on.split('-').reverse().join('/')}</time>
        <p className="my-3 whitespace-pre-wrap break-words text-sm leading-6">{item.message}</p>
        <form action={changeFeedbackStatus}>
          <input type="hidden" name="id" value={item.id} />
          <button className="hr-button" name="reviewed" value={reviewed ? 'no' : 'yes'}>{reviewed ? 'Move to new feedback' : 'Mark reviewed'}</button>
        </form>
      </li>)}</ul>
      <nav className="flex gap-4 text-sm" aria-label="Feedback pages">
        {page > 1 && <Link className="hr-link" href={pageUrl(page - 1)}>Previous page</Link>}
        {items.length > 25 && <Link className="hr-link" href={pageUrl(page + 1)}>Next page</Link>}
      </nav>
    </StaffInputShell>
  );
}

