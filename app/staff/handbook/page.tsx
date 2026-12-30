import { randomUUID } from 'node:crypto';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { StaffInputShell } from '@/app/staff/shell';
import { getDevelopmentActor } from '@/lib/peopleDevelopmentDb';
import { getHrText } from '@/lib/hrLocaleServer';
import { resources, referenceMaterials, searchResources, kinds, type Resource } from '@/lib/hrKnowledge';
import { updateResource } from './actions';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Knowledge Hub' };
const base = '/staff/handbook';
const filters = [...kinds, 'Portal help'];

function Editor({ article, stores }: { article?: Resource; stores: { id: number; name: string }[] }) {
  return (
    <details className="hr-panel" open={Boolean(article)} id="editor">
      <summary className="cursor-pointer font-semibold">
        {article ? 'Revise resource' : 'Add resource'}
      </summary>
      <form action={updateResource} className="hr-form">
        <input type="hidden" name="key" value={randomUUID()} />
        {article && (
          <>
            <input type="hidden" name="article" value={article.id} />
            <input type="hidden" name="revision" value={article.revision} />
          </>
        )}
        <label>
          Type
          <select name="kind" defaultValue={article?.kind ?? 'Procedure'}>
            {kinds.map((k) => (
              <option key={k}>{k}</option>
            ))}
          </select>
        </label>
        <label>
          Audience
          <select name="store" required defaultValue={article ? (article.store_id ?? 'all') : ''}>
            <option value="" disabled>
              Choose an audience
            </option>
            {article?.store_id && !stores.some((s) => s.id === article.store_id) && (
              <option disabled value={article.store_id}>
                Inactive store · choose another
              </option>
            )}
            {stores.map((s) => (
              <option value={s.id} key={s.id}>
                {s.name}
              </option>
            ))}
            <option value="all">All stores</option>
          </select>
        </label>
        <label>
          Title or FAQ question
          <input name="title" required maxLength={120} defaultValue={article?.title} />
        </label>
        <label>
          Topic
          <input
            name="category"
            required
            maxLength={80}
            defaultValue={article?.category}
            placeholder="e.g. Opening and closing"
          />
        </label>
        <label className="sm:col-span-2">
          Content or answer
          <textarea rows={7} name="body" required maxLength={18000} defaultValue={article?.body} />
        </label>
        <label className="sm:col-span-2">
          Document or video link (optional)
          <input
            name="url"
            type="url"
            placeholder="https://"
            maxLength={2048}
            defaultValue={article?.url ?? ''}
          />
        </label>
        <div className="flex items-center gap-4 sm:col-span-2">
          <button className="hr-button" name="action" value="publish">
            {article ? 'Publish revision' : 'Publish resource'}
          </button>
          {article && (
            <Link className="hr-link" href={base}>
              Cancel
            </Link>
          )}
        </div>
      </form>
    </details>
  );
}

function Entry({ item, editor }: { item: Resource; editor: boolean }) {
  return (
    <details className="hr-panel min-w-0">
      <summary className="cursor-pointer break-words font-semibold">
        {item.title}
        <span className="block text-xs mt-1 text-slate-600 font-medium">
          {item.kind} · {item.category}
          {item.revision > 0 && ` · ${item.store ?? 'All stores'} · Revision ${item.revision}`}
        </span>
      </summary>
      <p className="my-4 whitespace-pre-wrap break-words leading-7">{item.body}</p>
      {item.url &&
        (item.revision ? (
          <a className="hr-link" href={item.url} target="_blank" rel="noopener noreferrer">
            Open linked resource ↗
          </a>
        ) : (
          <Link className="hr-link" href={item.url}>
            Open {item.kind === 'Training' ? 'My Week' : item.category} →
          </Link>
        ))}
      {editor && item.revision > 0 && (
        <div className="flex flex-wrap gap-5 mt-4 border-t pt-3">
          <Link href={base + '?edit=' + item.id + '#editor'} className="hr-link">
            Edit
          </Link>
          <details>
            <summary className="cursor-pointer">Archive</summary>
            <form action={updateResource} className="mt-3 grid gap-2">
              <input type="hidden" name="article" value={item.id} />
              <input type="hidden" name="revision" value={item.revision} />
              <label>
                <input type="checkbox" name="confirmed" required /> Remove this resource from staff search
                results
              </label>
              <button className="hr-link text-left" name="action" value="archive">
                Confirm archive
              </button>
            </form>
          </details>
        </div>
      )}
    </details>
  );
}

export default async function Handbook({
  searchParams: params,
}: {
  searchParams: { q?: string; kind?: string; edit?: string; result?: string; page?: string };
}) {
  const ctx = await getDevelopmentActor();
  if (!ctx) redirect('/login');
  const t = getHrText();
  const query = typeof params.q === 'string' ? params.q.trim().slice(0, 120) : '';
  const kind = filters.find((k) => k === params.kind) ?? '';
  const { articles, stores } = await resources(ctx);
  const selected = ctx.editor ? articles.find((a) => a.id === params.edit) : undefined;
  const matches = searchResources([...articles, ...referenceMaterials(ctx, t)], query, '');
  const results = matches.filter((r) => !kind || r.kind === kind);
  const pages = Math.max(1, Math.ceil(results.length / 12));
  const page = Math.min(pages, Math.max(1, Math.floor(Number(params.page) || 1)));
  function url(filter: string, page = 1) {
    const qs = new URLSearchParams();
    if (query) qs.set('q', query);
    if (filter) qs.set('kind', filter);
    if (page > 1) qs.set('page', String(page));
    return base + '?' + qs.toString();
  }
  return (
    <StaffInputShell
      title="Knowledge Hub"
      description="Search the shift handbook, company policies, training and frequently asked questions."
    >
      <section className="hr-panel space-y-4">
        <form action={base} className="flex flex-wrap gap-3 items-end">
          {kind && <input type="hidden" name="kind" value={kind} />}
          <label className="grid grow gap-2 font-medium min-w-0">
            Search {kind || 'all resources'}
            <input
              type="search"
              className="w-full min-w-0 rounded-lg border p-3"
              name="q"
              maxLength={120}
              defaultValue={query}
              placeholder="Try a topic or store name"
            />
          </label>
          <button className="hr-button min-h-11 items-center">{t('Search')}</button>
          {(query || kind) && (
            <Link className="hr-link py-2" href={base}>
              Clear
            </Link>
          )}
        </form>
        <nav aria-label="Resource types" className="flex flex-wrap gap-2">
          {['', ...filters].map((k) => (
            <Link
              key={k}
              href={url(k)}
              aria-current={k === kind ? 'page' : undefined}
              className={
                'rounded-xl px-3 py-3 text-sm font-medium ' +
                (k === kind ? 'brand-bar' : 'bg-slate-100 text-slate-700')
              }
            >
              {k || 'All'} · {k ? matches.filter((m) => m.kind === k).length : matches.length}
            </Link>
          ))}
        </nav>
      </section>
      {params.result && (
        <p role="status">
          {params.result === 'saved'
            ? t('Changes saved.')
            : 'Couldn’t save. Check the latest revision, audience and HTTPS link, then try again.'}
        </p>
      )}
      {ctx.editor && <Editor article={selected} stores={stores as { id: number; name: string }[]} />}
      <div className="flex flex-wrap gap-4 text-sm">
        <Link href="/staff/my-week" className="hr-link">
          {t('My Week')}
        </Link>
        {ctx.hr && (
          <Link href="/hr/skills" className="hr-link">
            {t('Skills & Onboarding')}
          </Link>
        )}
      </div>
      {!results.length && (
        <p className="hr-panel">No matching resources. Try another topic or clear the filters.</p>
      )}
      <div className="grid gap-3">
        {results.slice((page - 1) * 12, page * 12).map((item) => (
          <Entry key={item.id} editor={ctx.editor} item={item} />
        ))}
      </div>
      {pages > 1 && (
        <nav aria-label="Search results" className="flex gap-4 items-center justify-center">
          {page > 1 && (
            <Link className="hr-link py-3" href={url(kind, page - 1)}>
              ← Previous
            </Link>
          )}
          <span>
            Page {page} of {pages}
          </span>
          {page < pages && (
            <Link className="hr-link py-3" href={url(kind, page + 1)}>
              Next →
            </Link>
          )}
        </nav>
      )}
    </StaffInputShell>
  );
}
