import { getCompany } from '@/lib/companyServer';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { HrNavigation } from '@/components/HrNavigation';
import { getHrActor, getHrPerson } from '@/lib/hrAccess';
import { hrDatabase, type HrPerson } from '@/lib/hrDb';
import { userCanAccessPortal } from '@/lib/portalAccess';
import { ProfileForm, StoreLeadForm, type AccountOption, type StoreOption } from '@/app/hr/profileForm';
import { changeHrAccess } from './actions';
import '@/app/hr/hr.css';

export const dynamic = 'force-dynamic';
export async function generateMetadata() {
  const { company } = await getCompany();
  return { title: 'People & Access' + ' | ' + company.name };
}

type Account = { id: number; name: string; email: string; role: string; portalaccess: string; isactive: boolean; person_id: number | null };
type DirectoryPerson = HrPerson & { email: string | null; role: string | null; portalaccess: string | null; login_active: boolean | null; lead_stores: string[] };

const errors: Record<string, string> = {
  fields: 'Check the name, location and login email.',
  locations: 'Choose active stores or keep a secondary location already on the profile.',
  login: 'Choose an existing personal login that can be linked to this profile.',
  duplicate: 'That email or login is already in use. Choose an unlinked login or a different email.',
  access: 'HR access could not be changed for that account.',
};

function HrAccessControl({ user, person }: { user: Account; person?: number }) {
  const active = userCanAccessPortal(user.portalaccess, 'hr');
  if (user.role === 'super_admin') return <span className="text-sm text-slate-600">Super Admin access</span>;
  if (!user.isactive || (!active && user.role === 'manager')) return null;
  return (
    <form action={changeHrAccess}>
      <input type="hidden" name="user" value={user.id} />
      {person && <input type="hidden" name="person" value={person} />}
      <button className="rounded-lg border border-violet-200 px-3 py-1.5 text-sm font-semibold text-violet-900 hover:bg-violet-50"
        name="intent" value={active ? 'revoke' : 'grant'}>{active ? 'Remove HR access' : 'Grant HR access'}</button>
    </form>
  );
}

function accessLabel(person: DirectoryPerson) {
  if (person.archived_at) return 'Archived employee';
  if (!person.email) return 'No personal login';
  if (!person.login_active) return 'Login inactive';
  if (person.role === 'manager') return 'Shared login · HR blocked';
  if (person.role === 'super_admin') return 'Super Admin';
  if (!userCanAccessPortal(person.portalaccess, 'hr')) return 'HR access off';
  if (person.role === 'director') return 'Director · company-wide';
  if (person.lead_stores.length) return `Store Lead · ${person.lead_stores.join(', ')}`;
  return 'Own profile';
}

export default async function PeoplePage({ searchParams }: {
  searchParams: { q?: string; location?: string; archived?: string; edit?: string; add?: string; review?: string; saved?: string; error?: string };
}) {
  const { company } = await getCompany();
  const actor = await getHrActor();
  if (!actor?.isAdmin) redirect('/portal');
  const query = typeof searchParams.q === 'string' ? searchParams.q.trim().slice(0, 100) : '';
  const location = typeof searchParams.location === 'string' ? searchParams.location : '';
  const edit = Number(searchParams.edit);
  const person = Number.isInteger(edit) && edit > 0 && edit <= 2_147_483_647 ? await getHrPerson(actor, edit) : undefined;
  const reviewing = searchParams.review === '1';
  const sql = await hrDatabase();
  const [people, stores, eligible, assigned, grants] = await Promise.all([
    reviewing ? [] : sql`
      SELECT p.*, u.email, u.role, u.portalaccess, u.isactive AS login_active, s.name AS store,
        ARRAY(SELECT extra.name FROM stores extra WHERE extra.id = ANY(p.secondary_store_ids) ORDER BY extra.name) AS secondary_stores,
        ARRAY(SELECT lstore.name FROM hr_store_leads l JOIN stores lstore ON lstore.id = l.store_id AND lstore.isactive
          WHERE l.user_id = p.user_id ORDER BY lstore.name) AS lead_stores
      FROM hr_people p LEFT JOIN users u ON u.id = p.user_id LEFT JOIN stores s ON s.id = p.store_id
      WHERE (${searchParams.archived === '1'} OR p.archived_at IS NULL)
        AND (${!location} OR COALESCE(p.store_id::text, 'field') = ${location}
          OR ${location} = ANY(p.secondary_store_ids::text[]))
        AND (${!query} OR strpos(lower(concat_ws(' ', p.name, p.title, u.email)), lower(${query})) > 0)
      ORDER BY p.name, p.id
    `,
    sql`SELECT id, name, isactive FROM stores WHERE isactive
      OR EXISTS (SELECT 1 FROM hr_people WHERE store_id = stores.id OR stores.id = ANY(secondary_store_ids)) ORDER BY name`,
    reviewing ? [] : sql`SELECT u.id, u.email FROM users u WHERE u.role <> 'manager' AND (u.isactive OR u.id = ${person?.user_id ?? null})
      AND NOT EXISTS (SELECT 1 FROM hr_people p WHERE p.user_id = u.id AND p.id IS DISTINCT FROM ${person?.id ?? null}::integer)
      ORDER BY u.email`,
    person?.user_id ? sql`SELECT store_id FROM hr_store_leads WHERE user_id = ${person.user_id}` : [],
    reviewing || person?.user_id ? sql`
      SELECT u.id, u.name, u.email, u.role, u.portalaccess, u.isactive, p.id AS person_id
      FROM users u LEFT JOIN hr_people p ON p.user_id = u.id
      WHERE (u.isactive AND ${reviewing} AND (u.role IN ('director', 'super_admin') OR
        'hr' = ANY(regexp_split_to_array(lower(trim(u.portalaccess)), '[[:space:]]*,[[:space:]]*'))))
        OR (NOT ${reviewing} AND u.id = ${person?.user_id ?? null})
      ORDER BY (u.role = 'manager') DESC, u.name
    ` : [],
  ]);
  const accounts = grants as Account[];
  const account = accounts.find((row) => row.id === person?.user_id);
  return (
    <div className="min-h-screen bg-[#f7f4fb] text-slate-950">
      <HrNavigation />
      <main className="mx-auto max-w-6xl space-y-5 px-4 py-7 sm:px-7">
        <nav className="flex flex-wrap gap-5 text-sm" aria-label="Admin sections">
          <Link className="hr-link" href="/admin">Stores &amp; Field Team</Link>
          <Link className="hr-link" href="/admin/people" aria-current={!reviewing ? 'page' : undefined}>People &amp; Access</Link>
          <Link className="hr-link" href="/admin/people?review=1" aria-current={reviewing ? 'page' : undefined}>Review HR grants</Link>
          <Link className="hr-link" href="/admin/people/ideas-notifications">{company.ideas} notifications</Link>
        </nav>
        <section className="rounded-3xl bg-gradient-to-br from-[#4b2065] to-[#783a96] px-6 py-7 text-white sm:px-9">
          <h1 className="text-3xl font-semibold">{reviewing ? 'Review HR grants' : 'People & Access'}</h1>
          <p className="mt-2 text-sm text-violet-100">{reviewing ? 'Check personal accounts and revoke any legacy HR grants on shared store logins.' : 'Manage employee profiles, personal logins and store assignments.'}</p>
        </section>
        {searchParams.saved && <p role="status" className="rounded-lg bg-green-50 p-3 text-green-900">
          {searchParams.saved === 'login' ? 'Profile and login created. The employee can set their password from the sign-in page.' : 'Changes saved.'}
        </p>}
        {searchParams.error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-800">{errors[searchParams.error] ?? 'The change could not be saved.'}</p>}
        {reviewing ? <section className="hr-panel"><ul className="divide-y divide-slate-100">
          {accounts.map((row) => <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div><p className="font-semibold">{row.name}</p><p className="text-sm text-slate-600">{row.email} · {row.role === 'manager' ? 'Shared account · HR blocked' : row.role === 'director' ? 'Director' : row.role === 'super_admin' ? 'Super Admin' : row.person_id ? 'Employee profile linked' : 'No employee profile linked'}</p></div>
            <HrAccessControl user={row} />
          </li>)}
        </ul></section> : <>
          {(person || searchParams.add === '1') && <section className="hr-panel">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xl font-semibold">{person?.name ?? 'Add employee'}</h2>
              {person && <Link className="hr-link text-sm" href={`/hr?person=${person.id}`}>Open HR profile</Link>}
            </div>
            <ProfileForm key={person?.id ?? 'new'} person={person} users={eligible as AccountOption[]} stores={stores as StoreOption[]} directory />
            {person && account && <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
              <p>{account.email} · {userCanAccessPortal(account.portalaccess, 'hr') ? 'HR access on' : 'HR access off'}</p>
              <HrAccessControl user={account} person={person.id} />
            </div>}
            {person && <StoreLeadForm person={person} stores={stores as StoreOption[]} assigned={assigned as Array<{ store_id: number }>} directory />}
          </section>}
          <section className="hr-panel">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl font-semibold">Employees</h2>
              <div className="flex flex-wrap items-center gap-3">
                <Link className="rounded-lg border border-violet-200 px-3.5 py-2 text-sm font-semibold text-violet-900 hover:bg-violet-50" href="/admin/people/import">Bulk add staff</Link>
                <Link className="hr-button" href="/admin/people?add=1">Add employee</Link>
              </div>
            </div>
            <form action="/admin/people" className="mb-3 flex flex-wrap items-end gap-3 text-sm">
              <label className="grid gap-1">Search people<input name="q" defaultValue={query} className="rounded-lg border border-slate-300 px-3 py-2" /></label>
              <label className="grid gap-1">Location<select name="location" defaultValue={location} className="rounded-lg border border-slate-300 bg-white px-3 py-2">
                <option value="">All locations</option><option value="field">Field based</option>
                {stores.map((row) => <option value={row.id} key={row.id}>{row.name}</option>)}
              </select></label>
              <label className="flex items-center gap-2 py-2"><input type="checkbox" name="archived" value="1" defaultChecked={searchParams.archived === '1'} /> Include archived</label>
              <button className="hr-button">Filter</button>
            </form>
            {!people.length && <p className="py-2 text-sm text-slate-600">No employees in this view.</p>}
            <ul className="divide-y divide-slate-100">{(people as DirectoryPerson[]).map((row) =>
              <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div><Link className="hr-link" href={`/admin/people?edit=${row.id}`}>{row.name}</Link>
                  <p className="text-sm text-slate-600">{[row.title, row.store ?? 'Field based', row.email].filter(Boolean).join(' · ')}</p>
                  {row.secondary_stores.length > 0 && <p className="text-xs text-slate-600">Secondary locations · {row.secondary_stores.join(', ')}</p>}
                </div>
                <span className="rounded-full bg-violet-50 px-3 py-1 text-sm font-medium text-violet-950">{accessLabel(row)}</span>
              </li>)}</ul>
          </section>
        </>}
      </main>
    </div>
  );
}

