import { readStarterPolicy } from '@/lib/starterPolicyServer';
import type { HrPerson } from '@/lib/hrDb';
import { saveProfile, setLeadStore } from './actions';

export type AccountOption = { id: number; email: string };
export type StoreOption = { id: number; name: string; isactive: boolean };

export async function ProfileForm({ person, users, stores, directory = false }: {
  person?: HrPerson; users: AccountOption[]; stores: StoreOption[]; directory?: boolean;
}) {
  const {policy}=await readStarterPolicy();
  const listId='roles-'+(person?.id ?? 'new');
  return (
    <form action={saveProfile} className="hr-form">
      <input type="hidden" name="person" value={person?.id ?? ''} />
      {directory && <input type="hidden" name="directory" value="yes" />}
      <label>Name<input name="name" required maxLength={120} defaultValue={person?.name} /></label>
      <label>Job title<input name="title" list={listId} maxLength={100} defaultValue={person?.title} /></label>
      <datalist id={listId}>{policy.roles.map(role=><option key={role.title} value={role.title}/>)}</datalist>
      <label>Home location<select name="store" defaultValue={person?.store_id ?? ''}>
        <option value="">Field based / no home store</option>
        {stores.map((store) => <option value={store.id} key={store.id}>{store.name}</option>)}
      </select></label>
      <fieldset className="sm:col-span-2 rounded-lg border border-slate-200 bg-white px-3 pb-3">
        <legend className="px-1 text-sm font-medium text-slate-700">Secondary locations</legend>
        <input type="hidden" name="edit_secondary_locations" value="yes" />
        <p className="mb-2 text-xs text-slate-600">Choose any other stores where this employee works. HR access and store reports use the home location.</p>
        <div className="grid gap-2 sm:grid-cols-2">
          {stores.filter((store) => store.isactive || person?.secondary_store_ids.includes(store.id)).map((store) =>
            <label key={store.id} className="hr-check">
              <input name="secondary_store" type="checkbox" value={store.id} defaultChecked={person?.secondary_store_ids.includes(store.id)} />
              {store.name}{!store.isactive && ' (archived)'}
            </label>
          )}
        </div>
      </fieldset>
      <label>Personal login<select name="user" defaultValue={person?.user_id ?? ''}>
        <option value="">No login linked</option>
        {users.map((user) => <option value={user.id} key={user.id}>{user.email}</option>)}
      </select></label>
      {directory && !person?.user_id && <label className="sm:col-span-2">New personal login email (optional)
        <input type="email" name="create_email" maxLength={254} autoComplete="email" />
        <span className="text-xs font-normal text-slate-600">Leave Personal login unselected when creating a login. The employee can set their password using Forgot password.</span>
      </label>}
      <label>Employment start<input type="date" name="start" defaultValue={person?.start_date ?? ''} /></label>
      {person ? <label className="hr-check"><input type="checkbox" name="archived" defaultChecked={Boolean(person.archived_at)} /> Archive employee</label>
        : <label className="hr-check"><input type="checkbox" name="checklist" defaultChecked /> Add company onboarding checklist{policy.reviewDays ? ` and probation review (+${policy.reviewDays} days)`: ''}</label>}
      <div><button className="hr-button">{person ? 'Save employee' : 'Create employee'}</button></div>
    </form>
  );
}

export function StoreLeadForm({ person, stores, assigned, directory = false }: {
  person: HrPerson; stores: StoreOption[]; assigned: Array<{ store_id: number }>; directory?: boolean;
}) {
  if (!person.user_id || person.archived_at) return null;
  return (
    <form action={setLeadStore} className="hr-form">
      <input type="hidden" name="person" value={person.id} />
      {directory && <input type="hidden" name="directory" value="yes" />}
      <label>Store Lead access
        <select name="store" required defaultValue="">
          <option value="" disabled>Choose location</option>
          {stores.map((row) => <option key={row.id} value={row.id}>{row.name}{assigned.some((item) => item.store_id === row.id) ? ' · assigned' : ''}</option>)}
        </select>
      </label>
      <div className="flex flex-wrap items-end gap-2"><button name="intent" value="grant" className="hr-button">Grant store access</button>
        <button name="intent" value="remove" className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold">Remove</button></div>
    </form>
  );
}

