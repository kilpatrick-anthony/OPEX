import { getCompany } from '@/lib/companyServer';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getInternalUser } from '@/lib/internalUser';
import { staffInputDatabase } from '@/lib/staffInputDb';
import { StaffInputShell } from '@/app/staff/shell';
import { saveIdeaRecipients } from './actions';

export const dynamic = 'force-dynamic';
export async function generateMetadata() {
  const { company } = await getCompany();
  return { title: company.ideas + ' Notifications' + ' | ' + company.name };
}

export default async function IdeaNotifications({ searchParams }: { searchParams: { result?: string } }) {
  const { company } = await getCompany();
  const user = await getInternalUser();
  if (user?.role !== 'super_admin') redirect('/portal');
  const sql = await staffInputDatabase();
  const [accounts, current] = await Promise.all([
    sql`SELECT id, name, email, role FROM users WHERE isactive AND role IN ('director','super_admin') AND trim(email)<>'' ORDER BY name,id`,
    sql`SELECT recipient_ids,version FROM business_idea_mail_settings WHERE id`,
  ]);
  const settings = current[0];
  const all = !settings || settings.recipient_ids === null;
  const selected = new Set<number>(settings?.recipient_ids ?? accounts.filter((account) => account.role==='director').map((account) => account.id));

  return <StaffInputShell customTitle title={company.ideas + ' Notifications'} description="Choose which eligible accounts get an email when a new idea arrives.">
    <nav className="flex flex-wrap gap-4 text-sm">
      <Link href="/admin/people" className="hr-link">People &amp; Access</Link>
      <Link href="/staff/ideas/inbox" className="hr-link">Ideas Inbox</Link>
    </nav>
    {searchParams.result==='saved' && <p role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-900">Notification recipients saved.</p>}
    {searchParams.result==='error' && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-900">Could not save those recipients. Reload to check the current list and try again.</p>}
    <form action={saveIdeaRecipients} className="hr-panel space-y-4">
      <input type="hidden" name="version" value={settings?.version ?? 0}/>
      <fieldset className="space-y-2">
        <legend className="mb-2 text-lg font-semibold">Email recipients</legend>
        <label className="flex items-center gap-2 text-sm"><input type="radio" name="mode" value="all" defaultChecked={all}/> All active Directors</label>
        <label className="flex items-center gap-2 text-sm"><input type="radio" name="mode" value="selected" defaultChecked={!all}/> Selected accounts only</label>
      </fieldset>
      <fieldset className="space-y-1">
        <legend className="mb-1 text-sm font-medium">Accounts for selected mode</legend>
        <p className="mb-2 text-sm text-slate-600">Choose no accounts in selected mode to pause email. Directors and Super Admins can still review submissions in the Ideas Inbox.</p>
        {!accounts.length && <p className="text-sm">No active Director or Super Admin accounts have an email address.</p>}
        {accounts.map((account) => <label key={account.id} className="flex items-start gap-3 rounded-lg border border-slate-200 px-3 py-2 text-sm">
          <input type="checkbox" className="mt-1" name="recipient" value={account.id} defaultChecked={selected.has(account.id)}/>
          <span className="min-w-0"><span className="block font-medium">{account.name} · {account.role==='director' ? 'Director' : 'Super Admin'}</span>
            <span className="break-all text-slate-600">{account.email}</span></span>
        </label>)}
      </fieldset>
      <button className="hr-button">Save notification recipients</button>
    </form>
  </StaffInputShell>;
}

