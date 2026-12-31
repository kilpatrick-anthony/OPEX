import { getCompany } from '@/lib/companyServer';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getInternalUser } from '@/lib/internalUser';
import { ideaStatuses, staffInputDatabase, type IdeaStatus } from '@/lib/staffInputDb';
import { changeIdeaStatus } from '@/app/staff/actions';
import { StaffInputShell } from '@/app/staff/shell';

export const dynamic = 'force-dynamic';
export async function generateMetadata() {
  const { company } = await getCompany();
  return { title: company.ideas + ' Inbox' + ' | ' + company.name };
}

export default async function IdeasInbox({ searchParams }: { searchParams: { status?: string; page?: string } }) {
  const { company } = await getCompany();
  const user = await getInternalUser();
  if (!user) redirect('/login?next=ideasInbox');
  if (!['director','super_admin'].includes(user.role)) redirect('/portal');
  const filter = searchParams.status && Object.hasOwn(ideaStatuses, searchParams.status) ? searchParams.status : '';
  const page = Math.max(1, Math.min(20_000, Number.parseInt(searchParams.page ?? '1', 10) || 1));
  const sql = await staffInputDatabase();
  const items = await sql`
    SELECT id, title, idea, benefit, contact, submitted_on::text AS submitted_on, status
    FROM business_ideas WHERE (${filter} = '' OR status = ${filter})
    ORDER BY submitted_on DESC, id LIMIT 26 OFFSET ${(page - 1) * 25}
  ` as Array<{ id: string; title: string; idea: string; benefit: string; contact: string | null; submitted_on: string; status: IdeaStatus }>;
  const pageUrl = (p: number) => `/staff/ideas/inbox?status=${filter}&page=${p}`;
  return (
    <StaffInputShell customTitle title={company.ideas + ' Inbox'} description="Review suggestions and track what moves forward.">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <form className="flex items-end gap-3 text-sm" action="/staff/ideas/inbox">
          <label className="grid gap-1">Status
            <select name="status" className="rounded-lg border border-slate-300 bg-white px-3 py-2" defaultValue={filter}>
              <option value="">All statuses</option>
              {Object.entries(ideaStatuses).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
          <button className="hr-button">Filter</button>
        </form>
        <div className="flex flex-wrap gap-4 text-sm">
          <Link className="hr-link" href="/staff/feedback/inbox">Staff Feedback inbox</Link>
          {user.role === 'super_admin' && <Link className="hr-link" href="/admin/people/ideas-notifications">Email recipients</Link>}
        </div>
      </div>
      {!items.length && <p className="hr-panel">No ideas in this view.</p>}
      <ul className="space-y-3">{items.slice(0, 25).map((item) => <li className="hr-panel" key={item.id}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h2 className="break-words text-lg font-semibold">{item.title}</h2>
          <span className="rounded-full bg-violet-100 px-3 py-1 text-xs font-medium text-violet-950">{ideaStatuses[item.status]}</span>
        </div>
        <time className="text-sm text-slate-600" dateTime={item.submitted_on}>{item.submitted_on.split('-').reverse().join('/')}</time>
        <p className="my-3 whitespace-pre-wrap break-words text-sm leading-6">{item.idea}</p>
        <h3 className="text-sm font-semibold">Expected benefit</h3>
        <p className="mb-3 whitespace-pre-wrap break-words text-sm leading-6">{item.benefit}</p>
        {item.contact && <p className="mb-4 break-all text-sm">Follow-up email <span className="font-semibold">{item.contact}</span></p>}
        <form action={changeIdeaStatus} className="flex items-end gap-3">
          <input type="hidden" name="id" value={item.id} />
          <label className="grid gap-1 text-sm">Change status
            <select name="status" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" defaultValue={item.status}>
              {Object.entries(ideaStatuses).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
          <button className="hr-button">Update</button>
        </form>
      </li>)}</ul>
      <nav className="flex gap-4 text-sm" aria-label="Idea pages">
        {page > 1 && <Link className="hr-link" href={pageUrl(page - 1)}>Previous page</Link>}
        {items.length > 25 && <Link className="hr-link" href={pageUrl(page + 1)}>Next page</Link>}
      </nav>
    </StaffInputShell>
  );
}

