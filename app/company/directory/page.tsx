import { CreateCompany } from './CreateCompany';
import { AccessLink } from './AccessLink';
import { subscriptionAllows } from '@/lib/clientAccess';
import { CheckPortal } from '../PortalCheck';
import { SetupKit } from './SetupKit';
import { ModulePicker } from '../ModulePicker';
import { moduleKeys, clientDefaults } from '@/lib/company';
import '@/app/hr/hr.css';
import { randomUUID } from 'node:crypto';
import Link from 'next/link';
import { redirect, notFound } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { stages, profiles, changeProfile } from '@/lib/companyDirectory';
import { getCompany } from '@/lib/companyServer';
import { BrandEditor } from '../BrandEditor';

const home = '/company/directory';
const messages = new Map([
  ['linked', 'Key registered. Deploy the client settings and test sign-in.'],
  ['invalidLink', 'Prepare a fresh key and confirm you saved it.'],
  ['invalidTrial', 'Choose a valid trial end date.'],
  ['invalidPlan', 'Choose a status, at least one workspace and a valid review date or leave the date blank.'],
  ['saved', 'Directory updated.'],
  ['invalid', 'Check the branding and use an HTTPS portal address without a path.'],
  ['duplicate', 'This profile or portal address already exists. Review the directory before retrying.'],
  ['stale', 'Profile changed. Reopen it to review the latest version.'],
]);
async function create(data: FormData) {
  'use server';
  if (data.get('action') !== 'wizard') return 'invalid';
  const result = await changeProfile(data);
  revalidatePath(home);
  return result;
}
async function save(data: FormData) {
  'use server';
  const result = await changeProfile(data);
  revalidatePath(home);
  redirect(home + '?result=' + result);
}

export default async function Directory({
  searchParams: q,
}: {
  searchParams: { edit?: string; result?: string; filter?: string; search?: string };
}) {
  const list = await profiles();
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Dublin' }).format(new Date());
  const live = list.filter((p) => !p.archived);
  const due = (p: (typeof list)[number]) =>
    Boolean(p.review && p.review <= today && !p.archived && p.stage !== 'Cancelled');
  const filters = ['All clients', ...stages, 'Review due', 'Archived'];
  const filter = filters.find((f) => f === q.filter) ?? filters[0];
  const search = typeof q.search === 'string' ? q.search.trim().slice(0, 100) : '';
  const shown = list.filter(
    (p) =>
      (filter === 'Archived'
        ? p.archived
        : filter === 'Review due'
          ? due(p)
          : !p.archived && (filter === 'All clients' || p.stage === filter)) &&
      (p.company.name + ' ' + p.origin).toLowerCase().includes(search.toLowerCase()),
  );
  const { company } = await getCompany();
  const current = list.find((p) => p.id === q.edit && !p.archived);
  if (q.edit && q.edit !== 'new' && q.edit !== 'create' && !current) notFound();
  const message = messages.get(q.result ?? '');
  return (
    <main className="mx-auto max-w-2xl px-4 py-8">
      <Link href={q.edit ? home : '/company'} className="hr-link">
        ← {q.edit ? 'Client dashboard' : company.name + ' settings'}
      </Link>
      <h1 className="my-4 text-3xl font-semibold">
        {q.edit === 'create'
          ? 'Create company'
          : q.edit
            ? current
              ? 'Edit profile'
              : 'New company profile'
            : 'Client dashboard'}
      </h1>
      <p className="mb-5 text-slate-600">
        Only you can see your client list. Each business needs its own portal and database. Saving a package
        updates future setup files. Connected portals check account status on each request. Package changes
        apply to new setups. No payments are taken.
      </p>
      {message && (
        <p role="status" className="mb-4">
          {message}
        </p>
      )}
      {q.edit === 'create' ? (
        <CreateCompany id={randomUUID()} create={create} />
      ) : q.edit ? (
        <BrandEditor
          key={current?.id ?? 'new'}
          initial={current?.company ?? { ...clientDefaults, name: '' }}
          revision={current?.revision ?? 0}
          profile={{ id: current?.id ?? randomUUID(), origin: current?.origin ?? '' }}
          submit={save}
        />
      ) : (
        <>
          <Link href={home + '?edit=create'} className="brand-bar rounded-xl p-3 inline-block font-semibold">
            Create company
          </Link>
          <Link href={home + '?edit=new'} className="hr-link ml-4 inline-block py-3">
            Add profile only
          </Link>
          <nav aria-label="Client overview" className="my-5 grid grid-cols-2 sm:grid-cols-4 gap-2">
            {['All clients', 'Trial', 'Active', 'Review due'].map((label) => (
              <Link
                key={label}
                href={home + '?filter=' + encodeURIComponent(label)}
                className="rounded-xl border bg-white p-3 hover:border-slate-500"
              >
                <strong className="block text-2xl">
                  {label === 'All clients'
                    ? live.length
                    : live.filter((p) => (label === 'Review due' ? due(p) : p.stage === label)).length}
                </strong>
                <span className="text-sm">{label}</span>
              </Link>
            ))}
          </nav>
          <form action={home} method="get" className="flex flex-wrap gap-2">
            <input
              aria-label="Search clients"
              placeholder="Company or portal address"
              className="min-w-0 flex-auto rounded-lg border p-2"
              name="search"
              defaultValue={search}
              maxLength={100}
            />
            <select
              aria-label="Client status"
              name="filter"
              defaultValue={filter}
              className="rounded-lg border p-2"
            >
              {filters.map((f) => (
                <option key={f}>{f}</option>
              ))}
            </select>
            <button className="brand-bar rounded-lg px-4 py-2">Filter</button>
          </form>
          {!shown.length && (
            <p className="py-6">
              {list.length ? 'No matching clients.' : 'Add your first company to start tracking its setup.'}
            </p>
          )}
          {shown.map((p) => (
            <article key={p.id} className="workspace-card mt-4 p-5 break-words">
              <h2 className="font-semibold text-lg">
                <span
                  className="inline-block w-3 h-3 rounded-full mr-2"
                  style={{ background: p.company.colour }}
                />
                {p.company.name}
                {p.archived ? ' (archived)' : ''}
              </h2>
              <p className="text-sm text-slate-600">{p.origin || 'Portal address pending'}</p>
              <div className="flex flex-wrap items-center gap-2 mt-3 text-sm">
                <strong className="rounded-full bg-slate-100 px-3 py-1">{p.stage}</strong>
                {p.stage === 'Trial' && (
                  <span>
                    {p.ends
                      ? (p.ends < today ? 'Expired ' : 'Through ') + p.ends.split('-').reverse().join('/')
                      : 'End date needed'}
                  </span>
                )}
                {p.linked && (
                  <span className="font-semibold">
                    {!p.archived && subscriptionAllows(p.stage, p.ends) ? 'Access allowed' : 'Access blocked'}
                  </span>
                )}
                <span>{p.modules?.map((k) => p.company[k]).join(' · ') || 'Package unassigned'}</span>
                {p.review && (
                  <span
                    className={due(p) ? 'font-semibold text-amber-900 bg-amber-50 rounded-lg px-2 py-1' : ''}
                  >
                    {due(p) ? 'Review due' : 'Review'} · {p.review.split('-').reverse().join('/')}
                  </span>
                )}
              </div>
              {!p.archived && (
                <details className="mt-4" key={p.revision}>
                  <summary className="cursor-pointer font-semibold">Manage subscription</summary>
                  <form action={save} className="hr-form">
                    <input type="hidden" name="id" value={p.id} />
                    <input type="hidden" name="revision" value={p.revision} />
                    <label>
                      Account status
                      <select name="stage" defaultValue={p.stage}>
                        {stages.map((stage) => (
                          <option key={stage}>{stage}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Next review (optional)
                      <input name="review" type="date" defaultValue={p.review} />
                    </label>
                    <label className="sm:col-span-2">
                      Trial end date (required for trials, inclusive in Ireland)
                      <input name="ends" type="date" defaultValue={p.ends} />
                    </label>
                    {p.linked && (
                      <p className="sm:col-span-2">
                        Changing status can block access immediately. Select Active to reactivate.
                      </p>
                    )}
                    <ModulePicker company={p.company} available={[...moduleKeys]} enabled={p.modules ?? []} />
                    <button
                      className="hr-button sm:col-span-2 justify-center"
                      name="action"
                      value="subscription"
                    >
                      Save status and package
                    </button>
                  </form>
                </details>
              )}
              <div className="flex flex-wrap gap-4 items-center mt-4">
                {!p.archived && (
                  <>
                    <Link className="hr-link" href={home + '?edit=' + p.id}>
                      Edit or export
                    </Link>
                    {p.origin && (
                      <a
                        href={p.origin + '/portal'}
                        className="hr-link"
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Open portal ↗
                      </a>
                    )}
                  </>
                )}
                <form action={save} className="ml-auto">
                  <input type="hidden" name="id" value={p.id} />
                  <input type="hidden" name="revision" value={p.revision} />
                  <button
                    className="py-2 text-sm underline"
                    name="action"
                    value={p.archived ? 'restore' : 'archive'}
                  >
                    {p.archived ? 'Restore' : p.linked ? 'Archive and block access' : 'Archive profile'}
                  </button>
                </form>
              </div>
              {!p.archived && (
                <SetupKit
                  key={'kit-' + p.revision}
                  assigned={p.modules}
                  id={p.id}
                  origin={p.origin}
                  company={p.company}
                />
              )}
              {!p.archived && p.origin && (
                <CheckPortal
                  key={'check-' + p.revision}
                  id={p.id}
                  origin={p.origin}
                  company={p.company}
                  assigned={p.modules}
                />
              )}
              {!p.archived && p.origin && (
                <AccessLink
                  key={'access-' + p.revision}
                  id={p.id}
                  revision={p.revision}
                  linked={p.linked}
                  save={save}
                />
              )}
            </article>
          ))}
        </>
      )}
    </main>
  );
}
