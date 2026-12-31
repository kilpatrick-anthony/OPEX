import { getCompany } from '@/lib/companyServer';
import { formatHrDate, getHrLocale, getHrText } from '@/lib/hrLocaleServer';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { HrNavigation } from '@/components/HrNavigation';
import { hrLandingView } from '@/lib/hrDestinations';
import { getInternalUser } from '@/lib/internalUser';
import { HrDashboard } from './dashboard';
import { getHrActor, getHrPerson, listHrPeople, listHrRecords, manages } from '@/lib/hrAccess';
import { hrDatabase, type HrRecord } from '@/lib/hrDb';
import { canViewProfileContact, getProfileContact, getProfilePhotoVersion } from '@/lib/hrProfileDetails';
import { ProfileDetailsPanel } from './profileDetailsPanel';
import { daysUntil, dublinDate, isDue, recordKinds, recordStatuses, type RecordKind } from '@/lib/hrTypes';
import { employeeUpdate } from './actions';
import { ProfileForm, StoreLeadForm, type AccountOption, type StoreOption } from './profileForm';
import RecordForm from './recordForm';
import './hr.css';

export const dynamic = 'force-dynamic';
export async function generateMetadata() {
  const { company } = await getCompany();
  return { title: company.hr + ' | ' + company.name };
}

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
  const locale = getHrLocale();
  const t = getHrText(locale);
  const label = !due ? t('Due date') : days === -1 ? t('1 day overdue') : days < 0 ? t('{n} days overdue', {n:-days})
    : days === 0 ? t('Due today') : days === 1 ? t('1 day left') : t('{n} days left', {n:days});
  return <span className={due && days <= 0 ? 'font-semibold text-red-700' : 'text-slate-600'}>
    {label} · <time dateTime={record.due_date}>{formatHrDate(locale, record.due_date)}</time>
  </span>;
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
  searchParams: { view?: string; person?: string; location?: string; error?: string; saved?: string; archived?: string; profile?: string };
}) {
  const user = await getInternalUser();
  const actor = await getHrActor();
  if (!user || !actor) redirect('/portal');
  if (hrLandingView(searchParams) === 'dashboard') return <HrDashboard role={user.role} actor={actor} />;
  const t = getHrText();
  const overview = actor.isDirector || actor.stores.length > 0;
  const showArchived = actor.isDirector && searchParams.archived === '1';
  const people = await listHrPeople(actor, showArchived);
  const requested = Number(searchParams.person);
  const personId = Number.isInteger(requested) && requested > 0 && requested <= 2_147_483_647
    ? requested : !overview || searchParams.view === 'profile' ? actor.personId : null;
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
  const showPersonalDetails = person && canViewProfileContact(actor, person);
  const [users, stores, assigned, events, contact, photoVersion] = await Promise.all([
    showSetup ? sql`SELECT u.id, u.email FROM users u WHERE u.role <> 'manager' AND (u.isactive OR u.id = ${person?.user_id ?? null})
      AND NOT EXISTS (SELECT 1 FROM hr_people p WHERE p.user_id = u.id AND p.id IS DISTINCT FROM ${person?.id ?? null}::integer)
      ORDER BY u.email` : [],
    showSetup ? sql`SELECT id, name, isactive FROM stores WHERE isactive OR id = ${person?.store_id ?? null}
      OR id = ANY(${person?.secondary_store_ids ?? []}::integer[]) ORDER BY name` : [],
    showSetup && person?.user_id ? sql`SELECT store_id FROM hr_store_leads WHERE user_id = ${person.user_id}` : [],
    person && actor.isDirector ? sql`SELECT event, created_at FROM hr_events WHERE person_id = ${person.id} ORDER BY id DESC LIMIT 10` : [],
    showPersonalDetails ? getProfileContact(actor, person) : undefined,
    person ? getProfilePhotoVersion(person.id) : undefined,
  ]);
  const storeGroups = Array.from(new Map(people.filter((item) => !item.archived_at)
    .map((item) => [item.store_id?.toString() ?? 'field', item.store ?? 'Field based'])).entries())
    .sort((a, b) => a[1].localeCompare(b[1]));

  return (
    <div className="min-h-screen bg-[#f7f4fb] text-slate-950">
      <HrNavigation peopleSelected profileSelected={!overview || Boolean(actor.personId && actor.personId === personId)} />
      <main lang={getHrLocale()} className="mx-auto max-w-7xl space-y-5 px-4 py-6 sm:px-7 lg:py-9">
        {overview && !personId && <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
          <Link className="hr-link" href="/hr/compliance">{t('Monday Compliance')}</Link>
          <Link className="hr-link" href="/hr/leavers">{t('Leaver Checklists')}</Link>
        </div>}
        {person && canEdit && person.user_id !== actor.id && <Link className="hr-link text-sm" href={`/hr/leavers?person=${person.id}`}>Leaver checklist</Link>}
        {searchParams.error === '1' && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-800">The change could not be saved. Check the fields and reload if another person edited this record.</p>}
        {searchParams.saved === '1' && <p role="status" className="rounded-lg bg-green-50 p-3 text-green-800">Changes saved.</p>}
        <section className="rounded-3xl bg-gradient-to-br from-[#4b2065] to-[#783a96] px-6 py-8 text-white sm:px-9">
          <div className="flex items-center gap-4">
            {person && photoVersion && <img src={`/api/hr/photos/${person.id}?v=${encodeURIComponent(photoVersion)}`} alt="" width={80} height={80}
              className="h-16 w-16 shrink-0 rounded-full object-cover ring-2 ring-white/40 sm:h-20 sm:w-20" />}
            <div className="min-w-0">
              <h1 className="break-words text-3xl font-semibold tracking-tight sm:text-4xl">{person?.name ?? t(actor.isDirector ? 'People Overview' : overview ? 'My Team' : 'My Profile')}</h1>
              <p className="mt-2 text-sm text-violet-100 sm:text-base">
                {person ? [person.title, person.store ?? 'Field based', person.archived_at ? 'Archived' : ''].filter(Boolean).join(' · ')
                  : t(overview ? 'Employee records, reviews, training and upcoming deadlines' : 'Your training, reviews, documents and goals')}
              </p>
              {person && person.secondary_stores.length > 0 && <p className="mt-1 text-sm text-violet-100">
                Secondary locations · {person.secondary_stores.join(', ')}
              </p>}
            </div>
          </div>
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
              <h2 className="text-sm font-medium text-slate-600">{t(String(label))}</h2>
              <p className="mt-2 text-3xl font-semibold tabular-nums text-violet-950">{count}</p>
              <p className="mt-1 text-xs text-slate-600">{detail}</p>
            </section>)}
          </div>
        </>}

        {!personId && overview && <>
          {actor.isDirector && storeGroups.length > 0 && <section className="hr-panel">
            <h2 className="text-xl font-semibold">{t('Compliance by location')}</h2>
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
            <h2 className="text-xl font-semibold">{t('Needs attention')}</h2>
            {attention.length === 0 && <p className="mt-3 text-sm text-slate-600">No upcoming deadlines or incomplete checklist items in this view.</p>}
            {attention.length > 0 && <ul className="mt-3 divide-y divide-slate-100">
              {attention.map((record) => <li key={record.id} className="flex flex-wrap items-baseline justify-between gap-1 py-2 text-sm">
                <Link className="hr-link" href={`/hr?person=${record.person_id}#record-${record.id}`}>{personNames.get(record.person_id)} · {record.title}</Link>
                {record.due_date ? <DateStatus record={record} today={today} /> : <span className="text-slate-600">{t(recordStatuses[record.status])} · No due date</span>}
              </li>)}
            </ul>}
          </section>
          <section className="hr-panel">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-xl font-semibold">{t('Employees')}</h2>
              <div className="flex gap-4 text-sm">
                {location && <Link className="hr-link" href="/hr?view=people">All locations</Link>}
                {actor.isDirector && <Link className="hr-link" href={showArchived ? '/hr?view=people' : '/hr?archived=1'}>{showArchived ? 'Active only' : 'Include archived'}</Link>}
              </div>
            </div>
            {visiblePeople.length === 0 && <p className="mt-3 text-sm text-slate-600">{t('No employees in this view.')}</p>}
            {visiblePeople.length > 0 && <ul className="mt-4 grid gap-2 md:grid-cols-2">
              {visiblePeople.map((row) => <li key={row.id}><Link href={`/hr?person=${row.id}`} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 p-3 hover:border-violet-500">
                <span><span className="block font-semibold">{row.name}</span><span className="text-sm text-slate-600">{[row.title, row.store ?? 'Field based'].filter(Boolean).join(' · ')}</span></span>
                {row.archived_at ? <span className="text-sm text-slate-600">Archived</span> : <span className="text-sm font-medium text-violet-800">{t('View profile')}</span>}
              </Link></li>)}
            </ul>}
            {showSetup && <details className="mt-5"><summary className="cursor-pointer font-semibold text-violet-800">Add employee</summary>
              <ProfileForm users={users as AccountOption[]} stores={stores as StoreOption[]} />
            </details>}
          </section>
        </>}

        {person && <>
          {showPersonalDetails && <ProfileDetailsPanel id={person.id} contact={contact} hasPhoto={Boolean(photoVersion)}
            archived={Boolean(person.archived_at)} status={typeof searchParams.profile === 'string' ? searchParams.profile : undefined} />}
          {showSetup && <section className="hr-panel"><details><summary className="cursor-pointer font-semibold text-violet-800">Manage profile and access</summary>
            <ProfileForm person={person} users={users as AccountOption[]} stores={stores as StoreOption[]} />
            <StoreLeadForm person={person} stores={stores as StoreOption[]} assigned={assigned as Array<{ store_id: number }>} />
          </details></section>}
          {canEdit && <section className="hr-panel"><details><summary className="cursor-pointer font-semibold text-violet-800">Add training, review, action or file</summary>
            <RecordForm person={person.id} director={actor.isDirector} />
          </details></section>}
          {groups.map(([label, kinds]) => {
            const items = records.filter((record) => kinds.includes(record.kind));
            return <section className="hr-panel" key={label}>
              <h2 className="text-xl font-semibold">{t(String(label))}</h2>
              {items.length === 0 && <p className="mt-2 text-sm text-slate-600">{t('No records to display.')}</p>}
              {items.length > 0 && <ul className="mt-4 divide-y divide-slate-100">
                {items.map((record) => {
                  const own = person.user_id === actor.id;
                  const intent = record.status === 'published' && reviewKinds.includes(record.kind) && !record.acknowledged_at ? 'acknowledge'
                    : record.kind === 'goal' && record.status === 'open' && record.employee_owner ? 'progress'
                    : ['training', 'requirement'].includes(record.kind) && ['open', 'in_progress'].includes(record.status) ? 'submit' : null;
                  return <li id={`record-${record.id}`} key={record.id} className="py-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="font-semibold">{record.title}</h3>
                      <span className="rounded-full bg-violet-100 px-2.5 py-1 text-xs font-medium text-violet-900">{t(recordStatuses[record.status])}</span>
                    </div>
                    <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-sm text-slate-600">
                      <span>{t(recordKinds[record.kind])}</span>
                      <DateStatus record={record} today={today} />
                      {record.score !== null && <span>Score {record.score}/5</span>}
                      {record.kind === 'goal' && <span>Owner {record.employee_owner ? person.name : 'Manager'}</span>}
                      {record.acknowledged_at && <span>{t('Acknowledged')}</span>}
                    </div>
                    {record.notes && <p className="mt-2 whitespace-pre-wrap break-words text-sm">{record.notes}</p>}
                    {record.has_file && <a className="hr-link mt-2 inline-block text-sm" href={`/api/hr/files/${record.id}`}>{t('Download PDF')}</a>}
                    {own && record.employee_visible && intent && !person.archived_at &&
                      <form action={employeeUpdate} className="mt-3">
                        <input type="hidden" name="record" value={record.id} />
                        <button className="hr-button" name="intent" value={intent}>
                          {t(intent === 'acknowledge' ? 'Acknowledge review' : intent === 'progress' ? 'Start action' : 'Mark ready for verification')}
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

