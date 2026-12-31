import { cookies } from 'next/headers';
import { getInternalUser } from '@/lib/internalUser';
import { station } from '@/lib/storeClock';
import { getCompany } from '@/lib/companyServer';
import { Terminal } from './terminal';
export default async function Clock() {
  const { company } = await getCompany();
  const user = await getInternalUser();
  const store = user ? null : await station(cookies().get('store-clock')?.value ?? '');
  return (
    <main className="min-h-screen grid place-items-center bg-slate-50 p-4">
      <section className="workspace-card min-w-0 w-full max-w-md p-6">
        <p className="font-semibold text-sm">{company.name}</p>
        <h1 className="text-3xl font-semibold mt-2 mb-6">{store?.name ?? 'Store clock'}</h1>
        {user ? (
          <p>Use a separate signed-out browser on the shared device.</p>
        ) : (
          <Terminal paired={!!store} restricted={!!store?.restricted} />
        )}
      </section>
    </main>
  );
}
