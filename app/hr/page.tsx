import Link from 'next/link';
import { redirect } from 'next/navigation';
import { PlatformSwitcher } from '@/components/PlatformSwitcher';
import { getHrActor, getHrPerson, listHrPeople, listHrRecords, manages } from '@/lib/hrAccess';
import { hrDatabase, type HrPerson, type HrRecord } from '@/lib/hrDb';
import { daysUntil, dublinDate, isDue, recordKinds, recordStatuses, type RecordKind } from '@/lib/hrTypes';
import { employeeUpdate, saveProfile, setLeadStore } from './actions';
import RecordForm from './recordForm';
import './hr.css';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'HR | OAKBERRY Internal' };

const reviewKinds: RecordKind[] = ['review', 'probation'];
const groups: Array<[string, RecordKind[]]> = [
  ['Compliance & Training', ['requirement', 'training', 'permit']],
  ['Reviews & Coaching', ['probation', 'review', 'coaching']],
  ['Action Plans', ['goal']],
  ['Employee Files', ['document']],
];

function DateStatus({ record, today }: { record: HrRecord; today: string }) {
  if (!record.due_date) return null;
  const days = daysUntil(record.due_date, today);
  const due = isDue(record.kind, record.status);
  const label = !due ? 'Due date' : days < 0 ? `${-days} days overdue` : days === 0 ? 'Due today' : `${days} days left`;
  return <span className={due && days <= 0 ? 'font-semibold text-red-700' : 'text-slate-600'}>
    {label} · <time dateTime={record.due_date}>{record.due_date.split('-').reverse().join('/')}</time>
  </span>;
}

function ProfileForm({ person, users, stores }: {
  person?: HrPerson; users: Array<{ id: number; email: string }>; stores: Array<{ id: number; name: string }>;
}) {
  return (
    <form action={saveProfile} className="hr-form">
      <input type="hidden" name="person" value={person?.id ?? ''} />
      <label>Name<input name="name" required maxLength={120} defaultValue={person?.name} /></label>
      <label>Job title<input name="title" maxLength={100} defaultValue={person?.title} /></label>
      <label>Home location<select name="store" defaultValue={person?.store_id ?? ''}>
        <option value="">Field based / no home store</option>
        {stores.map((store) => <option value={store.id} key={store.id}>{store.name}</option>)}
      </select></label>
      <label>Personal login<select name="user" defaultValue={person?.user_id ?? ''}>
        <option value="">No login linked</option>
        {users.map((user) => <option value={user.id} key={user.id}>{user.email}</option>)}
      </select></label>
      <label>Employment start<input type="date" name="start" defaultValue={person?.start_date ?? ''} /></label>
      {person ? <label className="hr-check"><input type="checkbox" name="archived" defaultChecked={Boolean(person.archived_at)} /> Archive employee</label>
        : <label className="hr-check"><input type="checkbox" name="checklist" defaultChecked /> Add core onboarding checklist</label>}
      <div><button className="hr-button">{person ? 'Save employee' : 'Create employee'}</button></div>
    </form>
  );
}

function recordStats(records: HrRecord[], today: string) {
  const due = records.filter((row) => row.due_date && isDue(row.kind, row.status));
  const training = records.filter((row) => ['training', 'requirement'].includes(row.kind) && row.status !== 'exempt');
  const reviews = records.filter((row) => reviewKinds.includes(row.kind));
  const scores = reviews.filter((row) => row.status === 'published' && row.score !== null).map((row) => row.score as number);
  return {
    overdue: due.filter((row) => daysUntil(row.due_date!, today) < 0).length,
    soon: due.filter((row) => { const days = daysUntil(row.due_date!, today); return days >= 0 && days <= 30; }).length,
    trained: training.filter((row) => row.status === 'complete' && (!row.due_date || !isDue(row.kind, row.status) || daysUntil(row.due_date, today) >= 0)).length,
    training: training.length,
    missing: training.filter((row) => row.status !== 'complete' && !row.due_date).length,
    published: reviews.filter((row) => row.status === 'published').length,
    reviews: reviews.length,
    scores,
  };
}

export default async function HrPage({ searchParams }: {
  searchParams: { person?: string; location?: string; error?: string; saved?: string; archived?: string };
}) {
  const actor = await getHrActor();
  if (!actor) redirect('/portal');
  const overview = actor.isDirector || actor.stores.length > 0;
  const showArchived = actor.isDirector && searchParams.archived === '1';
  const people = await listHrPeople(actor, showArchived);
  const requested = Number(searchParams.person);
  const personId = Number.isInteger(requested) && requested > 0 && requested <= 2_147_483_647
    ? requested : overview ? null : actor.personId;
  const person = personId ? await getHrPerson(actor, personId) : undefined;
  const location = searchParams.location;
  const visiblePeople = location ? people.filter((row) => (row.store_id?.toString() ?? 'field') === location) : people;
  const today = dublinDate();
  const records = await listHrRecords(actor, person ? [person] : visiblePeople.filter((row) => !row.archived_at));
  const attention = records.filter((row) => (row.due_date && isDue(row.kind, row.status) && daysUntil(row.due_date, today) <= 30)
    || (!row.due_date && ['training', 'requirement'].includes(row.kind) && !['complete', 'exempt'].includes(row.status)));
  const personNames = new Map(visiblePeople.map((row) => [row.id, row.name]));
  const canEdit = Boolean(person && !person.archived_at && manages(actor, person));
  const stats = recordStats(records, today);
  const mean = stats.scores.length ? (stats.scores.reduce((sum, score) => sum + score, 0) / stats.scores.length).toFixed(1) : '—';
  const sql = await hrDatabase();
  const showSetup = actor.isAdmin && (!personId || !!person);
  const [users, stores, assigned, events] = await Promise.all([
    showSetup ? sql`SELECT id, email FROM users WHERE isactive OR id = ${person?.user_id ?? null} ORDER BY email` : [],
    showSetup ? sql`SELECT id, name FROM stores WHERE isactive OR id = ${person?.store_id ?? null} ORDER BY name` : [],
    showSetup && person?.user_id ? sql`SELECT store_id FROM hr_store_leads WHERE user_id = ${person.user_id}` : [],
    person && actor.isDirector ? sql`SELECT event, created_at FROM hr_events WHERE person_id = ${person.id} ORDER BY id DESC LIMIT 10` : [],
  ]);
  const storeGroups = Array.from(new Map(people.filter((item) => !item.archived_at)
    .map((item) => [item.store_id?.toString() ?? 'field', item.store ?? 'Field based'])).entries())
    .sort((a, b) => a[1].localeCompare(b[1]));

  return (
    <div className="min-h-screen bg-[#f7f4fb] text-slate-950">
      <header className="bg-[#4b2065] text-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-5 py-4">
          <PlatformSwitcher current="hr" />
          <Link className="text-sm font-semibold text-white underline underline-offset-4" href="/portal">All platforms</Link>
        </div>
      </header>
      <main className="mx-auto max-w-7xl space-y-5 px-4 py-6 sm:px-7 lg:py-9">
        {overview && <nav aria-label="HR" className="flex flex-wrap gap-5 text-sm">
          <Link className="hr-link" href="/hr">{actor.isDirector ? 'People Overview' : 'My Team'}</Link>
          {actor.personId && <Link className="hr-link" href={`/hr?person=${actor.personId}`}>My Profile</Link>}
        </nav>}
        {searchParams.error === '1' && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-800">The change could not be saved. Check the fields and reload if another person edited this record.</p>}
        {searchParams.saved === '1' && <p role="status" className="rounded-lg bg-green-50 p-3 text-green-800">Changes saved.</p>}
        <section className="rounded-3xl bg-gradient-to-br from-[#4b2065] to-[#783a96] px-6 py-8 text-white sm:px-9">
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{person?.name ?? (actor.isDirector ? 'People Overview' : overview ? 'My Team' : 'My Profile')}</h1>
          <p className="mt-2 text-sm text-violet-100 sm:text-base">
            {person ? [person.title, person.store ?? 'Field based', person.archived_at ? 'Archived' : ''].filter(Boolean).join(' · ')
              : overview ? 'Employee records, reviews, training and upcoming deadlines' : 'Your training, reviews, documents and goals'}
          </p>
        </section>

        {!person && personId ? <p className="hr-panel">This employee profile is unavailable.</p> : null}
        {!person && !overview && !personId ? <p className="hr-panel">Your employee profile is awaiting setup. Ask your HR administrator to link your personal account.</p> : null}

        {(!personId && overview || person) && <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ['Overdue', stats.overdue, 'Open items past their deadline'],
              ['Due within 30 days', stats.soon, 'Including renewals and reviews'],
              ['Training & compliance current', `${stats.trained}/${stats.training}`, stats.missing ? `${stats.missing} incomplete with no due date` : 'Applicable items recorded'],
              ['Reviews published', `${stats.published}/${stats.reviews}`, stats.scores.length ? `Average ${mean}/5 across ${stats.scores.length} scored` : 'Performance and probation'],
            ].map(([label, count, detail]) => <section key={label} className="hr-panel">
              <h2 className="text-sm font-medium text-slate-600">{label}</h2>
              <p className="mt-2 text-3xl font-semibold tabular-nums text-violet-950">{count}</p>
              <p className="mt-1 text-xs text-slate-600">{detail}</p>
            </section>)}
          </div>
        </>}

        {!personId && overview && <>
          {actor.isDirector && storeGroups.length > 0 && <section className="hr-panel">
            <h2 className="text-xl font-semibold">Compliance by location</h2>
            <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {storeGroups.filter(([key]) => !location || location === key).map(([key, name]) => {
                const ids = new Set(visiblePeople.filter((row) => (row.store_id?.toString() ?? 'field') === key).map((row) => row.id));
                const summary = recordStats(records.filter((row) => ids.has(row.person_id)), today);
                const percent = summary.training ? Math.round(summary.trained * 100 / summary.training) : 0;
                return <Link key={key} href={`/hr?location=${key}`} className="rounded-xl border border-slate-200 p-3 hover:border-violet-500">
                  <p className="font-semibold">{name}</p>
                  <p className="mt-1 text-sm text-slate-600">{summary.training ? `${percent}% current` : 'No checklist items'} · {summary.overdue} overdue</p>
                  <progress aria-label={`Current requirements in ${name}`} className="mt-2 h-2 w-full accent-violet-700" max={100} value={percent} />
                </Link>;
              })}
            </div>
          </section>}
          <section className="hr-panel">
            <h2 className="text-xl font-semibold">Needs attention</h2>
            {attention.length === 0 && <p className="mt-3 text-sm text-slate-600">No upcoming deadlines or incomplete checklist items in this view.</p>}
            {attention.length > 0 && <ul className="mt-3 divide-y divide-slate-100">
              {attention.map((record) => <li key={record.id} className="flex flex-wrap items-baseline justify-between gap-1 py-2 text-sm">
                <Link className="hr-link" href={`/hr?person=${record.person_id}#record-${record.id}`}>{personNames.get(record.person_id)} · {record.title}</Link>
                {record.due_date ? <DateStatus record={record} today={today} /> : <span className="text-slate-600">{recordStatuses[record.status]} · No due date</span>}
              </li>)}
            </ul>}
          </section>
          <section className="hr-panel">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-xl font-semibold">Employees</h2>
              <div className="flex gap-4 text-sm">
                {location && <Link className="hr-link" href="/hr">All locations</Link>}
                {actor.isDirector && <Link className="hr-link" href={showArchived ? '/hr' : '/hr?archived=1'}>{showArchived ? 'Active only' : 'Include archived'}</Link>}
              </div>
            </div>
            {visiblePeople.length === 0 && <p className="mt-3 text-sm text-slate-600">No employees in this view.</p>}
            {visiblePeople.length > 0 && <ul className="mt-4 grid gap-2 md:grid-cols-2">
              {visiblePeople.map((row) => <li key={row.id}><Link href={`/hr?person=${row.id}`} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 hover:border-violet-500">
                <span><span className="block font-semibold">{row.name}</span><span className="text-sm text-slate-600">{[row.title, row.store ?? 'Field based'].filter(Boolean).join(' · ')}</span></span>
                {row.archived_at ? <span className="text-sm text-slate-600">Archived</span> : <span className="text-sm font-medium text-violet-800">View profile</span>}
              </Link></li>)}
            </ul>}
            {showSetup && <details className="mt-5"><summary className="cursor-pointer font-semibold text-violet-800">Add employee</summary>
              <ProfileForm users={users as Array<{ id: number; email: string }>} stores={stores as Array<{ id: number; name: string }>} />
            </details>}
          </section>
        </>}

        {person && <>
          {showSetup && <section className="hr-panel"><details><summary className="cursor-pointer font-semibold text-violet-800">Manage profile and access</summary>
            <ProfileForm person={person} users={users as Array<{ id: number; email: string }>} stores={stores as Array<{ id: number; name: string }>} />
            {person.user_id && !person.archived_at && <form action={setLeadStore} className="hr-form">
              <input type="hidden" name="person" value={person.id} />
              <label>Store Lead access
                <select name="store" required defaultValue="">
                  <option value="" disabled>Choose location</option>
                  {stores.map((row) => <option key={row.id} value={row.id}>{row.name}{assigned.some((item) => item.store_id === row.id) ? ' · assigned' : ''}</option>)}
                </select>
              </label>
              <div className="flex flex-wrap items-end gap-2"><button name="intent" value="grant" className="hr-button">Grant store access</button>
                <button name="intent" value="remove" className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold">Remove</button></div>
            </form>}
          </details></section>}
          {canEdit && <section className="hr-panel"><details><summary className="cursor-pointer font-semibold text-violet-800">Add training, review, action or file</summary>
            <RecordForm person={person.id} director={actor.isDirector} />
          </details></section>}
          {groups.map(([label, kinds]) => {
            const items = records.filter((record) => kinds.includes(record.kind));
            return <section className="hr-panel" key={label}>
              <h2 className="text-xl font-semibold">{label}</h2>
              {items.length === 0 && <p className="mt-2 text-sm text-slate-600">No records to display.</p>}
              {items.length > 0 && <ul className="mt-4 divide-y divide-slate-100">
                {items.map((record) => {
                  const own = person.user_id === actor.id;
                  const intent = record.status === 'published' && reviewKinds.includes(record.kind) && !record.acknowledged_at ? 'acknowledge'
                    : record.kind === 'goal' && record.status === 'open' && record.employee_owner ? 'progress'
                    : ['training', 'requirement'].includes(record.kind) && ['open', 'in_progress'].includes(record.status) ? 'submit' : null;
                  return <li id={`record-${record.id}`} key={record.id} className="py-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="font-semibold">{record.title}</h3>
                      <span className="rounded-full bg-violet-100 px-2.5 py-1 text-xs font-medium text-violet-900">{recordStatuses[record.status]}</span>
                    </div>
                    <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-sm text-slate-600">
                      <span>{recordKinds[record.kind]}</span>
                      <DateStatus record={record} today={today} />
                      {record.score !== null && <span>Score {record.score}/5</span>}
                      {record.kind === 'goal' && <span>Owner {record.employee_owner ? person.name : 'Manager'}</span>}
                      {record.acknowledged_at && <span>Acknowledged</span>}
                    </div>
                    {record.notes && <p className="mt-2 whitespace-pre-wrap break-words text-sm">{record.notes}</p>}
                    {record.has_file && <a className="hr-link mt-2 inline-block text-sm" href={`/api/hr/files/${record.id}`}>Download PDF</a>}
                    {own && record.employee_visible && intent && !person.archived_at &&
                      <form action={employeeUpdate} className="mt-3">
                        <input type="hidden" name="record" value={record.id} />
                        <button className="hr-button" name="intent" value={intent}>
                          {intent === 'acknowledge' ? 'Acknowledge review' : intent === 'progress' ? 'Start action' : 'Mark ready for verification'}
                        </button>
                      </form>}
                    {canEdit && (actor.isDirector || !['permit', 'document'].includes(record.kind)) &&
                      <details className="mt-3"><summary className="cursor-pointer text-sm font-semibold text-violet-800">Edit record</summary>
                        <RecordForm key={record.version} person={person.id} record={record} director={actor.isDirector} />
                      </details>}
                  </li>;
                })}
              </ul>}
            </section>;
          })}
          {actor.isDirector && events.length > 0 && <section className="hr-panel">
            <h2 className="text-xl font-semibold">Recent activity</h2>
            <ul className="mt-3 divide-y divide-slate-100">
              {events.map((event, index) => <li className="flex justify-between gap-2 py-2 text-sm" key={index}>
                <span>{event.event}</span>
                <time dateTime={event.created_at}>{new Date(event.created_at).toLocaleDateString('en-IE', { timeZone: 'Europe/Dublin' })}</time>
              </li>)}
            </ul>
          </section>}
        </>}
      </main>
    </div>
  );
}
