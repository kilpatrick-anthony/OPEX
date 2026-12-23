import { getHrText } from '@/lib/hrLocaleServer';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { StaffInputShell } from '@/app/staff/shell';
import { developmentDatabase, getDevelopmentActor, formId } from '@/lib/peopleDevelopmentDb';
import { archiveHandbookArticle, publishHandbookArticle } from './actions';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Shift Handbook | OAKBERRY' };

export default async function Handbook({ searchParams }: { searchParams: { q?: string; edit?: string; result?: string } }) {
  const t = getHrText();
  const ctx = await getDevelopmentActor();
  if (!ctx) redirect('/login');
  const q = typeof searchParams.q === 'string' ? searchParams.q.trim().slice(0,100) : '';
  const edit = ctx.editor ? formId(searchParams.edit) : null;
  const sql = await developmentDatabase();
  const [articles, stores, selected] = await Promise.all([
    sql`SELECT a.*, s.name AS store FROM hr_handbook_articles a LEFT JOIN stores s ON s.id = a.store_id
      WHERE NOT a.archived AND (${ctx.editor} OR a.store_id IS NULL OR a.store_id = ANY(${ctx.locations}::integer[]))
        AND (${!q} OR strpos(lower(concat_ws(' ', a.title, a.category, a.body)), lower(${q})) > 0)
      ORDER BY a.category, a.title LIMIT 100`,
    ctx.editor ? sql`SELECT id, name FROM stores WHERE isactive ORDER BY name` : [],
    edit ? sql`SELECT * FROM hr_handbook_articles WHERE id = ${edit} AND NOT archived` : [],
  ]);
  const article = selected[0];
  return <StaffInputShell title="Shift Handbook" description="Find the current guide for the task in front of you.">
    <Link className="hr-link text-sm" href="/staff/my-week">{t('My Week')}</Link>
    <form action="/staff/handbook" className="flex flex-wrap items-end gap-3">
      <label className="grid gap-1 text-sm font-medium">{t('Search the handbook')}<input className="rounded-lg border border-slate-300 px-3 py-2" name="q" defaultValue={q}/></label>
      <button className="hr-button">{t('Search')}</button>
    </form>
    {searchParams.result && <p role="status">{t(searchParams.result === 'saved' ? 'Changes saved.' : 'The change could not be saved.')}</p>}
    {ctx.editor && <section className="hr-panel"><details open={Boolean(article)}><summary className="cursor-pointer font-semibold text-violet-800">{article ? 'Publish new revision' : 'Add a handbook guide'}</summary>
      <form className="hr-form" action={publishHandbookArticle}>
        {article && <input type="hidden" name="previous" value={article.id}/>}
        <label>Title<input name="title" maxLength={120} required defaultValue={article?.title}/></label>
        <label>{t('Category')}<input name="category" maxLength={80} required defaultValue={article?.category}/></label>
        <label>Location<select name="store" defaultValue={article?.store_id ?? ''}><option value="">All stores</option>{stores.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
        <label className="sm:col-span-2">Guide<textarea name="body" rows={7} maxLength={18000} required defaultValue={article?.body}/></label>
        <div><button className="hr-button">Publish guide</button></div>
      </form>
    </details></section>}
    {!articles.length && <p className="hr-panel">{t('No guides found.')}</p>}
    {articles.map(a => <details className="hr-panel" key={a.id}><summary className="cursor-pointer font-semibold">{a.title}</summary>
      <p className="mt-2 text-xs text-slate-600">{a.category} · {a.store ?? 'All stores'} · Revision {a.revision}</p>
      <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6">{a.body}</p>
      {ctx.editor && <div className="mt-3 flex gap-4 text-sm"><Link className="hr-link" href={`/staff/handbook?edit=${a.id}`}>Edit guide</Link>
        <form action={archiveHandbookArticle}><input type="hidden" name="article" value={a.id}/><button className="hr-link">Archive guide</button></form></div>}
    </details>)}
  </StaffInputShell>;
}
