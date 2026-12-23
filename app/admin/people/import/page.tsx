import Link from 'next/link';
import { redirect } from 'next/navigation';
import { HrNavigation } from '@/components/HrNavigation';
import { getHrActor } from '@/lib/hrAccess';
import { hrDatabase } from '@/lib/hrDb';
import { StaffImportForm } from './StaffImportForm';
import '@/app/hr/hr.css';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Bulk Add Staff | OAKBERRY Internal' };

export default async function BulkAddStaff() {
  const actor = await getHrActor();
  if (!actor?.isAdmin) redirect('/portal');
  const sql = await hrDatabase();
  const stores = await sql`SELECT id, name FROM stores WHERE isactive ORDER BY name`;

  return <div className="min-h-screen bg-[#f7f4fb] text-slate-950">
    <HrNavigation />
    <main className="mx-auto max-w-6xl space-y-5 px-4 py-7 sm:px-7">
      <Link className="hr-link text-sm" href="/admin/people">People &amp; Access</Link>
      <section className="rounded-3xl bg-gradient-to-br from-[#4b2065] to-[#783a96] px-6 py-7 text-white sm:px-9">
        <h1 className="text-3xl font-semibold">Bulk add staff</h1>
        <p className="mt-2 text-sm text-violet-100">Preview your file, correct any flagged rows, then create employee profiles. You can set up staff logins separately.</p>
      </section>
      <StaffImportForm />
      <section className="hr-panel">
        <h2 className="text-lg font-semibold">Active locations</h2>
        <ul className="mt-3 flex flex-wrap gap-2 text-sm">
          {stores.map((store) => <li key={store.id} className="rounded-full bg-violet-50 px-3 py-1">{store.name}</li>)}
        </ul>
      </section>
    </main>
  </div>;
}
