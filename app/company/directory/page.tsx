import { SetupKit } from './SetupKit';
import { clientDefaults } from '@/lib/company';
import '@/app/hr/hr.css';
import { randomUUID } from 'node:crypto';
import Link from 'next/link';
import { redirect, notFound } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { profiles, changeProfile } from '@/lib/companyDirectory';
import { getCompany } from '@/lib/companyServer';
import { BrandEditor } from '../BrandEditor';

const home = '/company/directory';
const messages = new Map([
  ['saved', 'Directory updated.'],
  ['invalid', 'Check the branding and use an HTTPS portal address without a path.'],
  ['duplicate', 'This profile or portal address already exists. Review the directory before retrying.'],
  ['stale', 'Profile changed. Reopen it to review the latest version.'],
]);
async function save(data: FormData) {
  'use server';
  const result = await changeProfile(data);
  revalidatePath(home);
  redirect(home + '?result=' + result);
}

export default async function Directory({
  searchParams: q,
}: {
  searchParams: { edit?: string; result?: string };
}) {
  const list = await profiles();
  const { company } = await getCompany();
  const current = list.find((p) => p.id === q.edit && !p.archived);
  if (q.edit && q.edit !== 'new' && !current) notFound();
  const message = messages.get(q.result ?? '');
  return (
    <main className="mx-auto max-w-2xl px-4 py-8">
      <Link href={q.edit ? home : '/company'} className="hr-link">
        ← {q.edit ? 'Company directory' : company.name + ' settings'}
      </Link>
      <h1 className="my-4 text-3xl font-semibold">
        {q.edit ? (current ? 'Edit profile' : 'New company profile') : 'Company directory'}
      </h1>
      <p className="mb-5 text-slate-600">
        Private to your administrator account. Each business needs its own portal and database. Use the setup file for a new portal or import branding in an existing portal’s settings.
      </p>
      {message && (
        <p role="status" className="mb-4">
          {message}
        </p>
      )}
      {q.edit ? (
        <BrandEditor
          key={current?.id ?? 'new'}
          initial={current?.company ?? { ...clientDefaults, name: '' }}
          revision={current?.revision ?? 0}
          profile={{ id: current?.id ?? randomUUID(), origin: current?.origin ?? '' }}
          submit={save}
        />
      ) : (
        <>
          <Link href={home + '?edit=new'} className="brand-bar rounded-xl p-3 inline-block font-semibold">
            Add company
          </Link>
          {list.map((p) => (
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
                    {p.archived ? 'Restore' : 'Archive profile'}
                  </button>
                </form>
              </div>
              {!p.archived && <SetupKit id={p.id} origin={p.origin} company={p.company} />}
            </article>
          ))}
        </>
      )}
    </main>
  );
}
