import { getCompany } from '@/lib/companyServer';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { StaffInputShell } from '@/app/staff/shell';
import { getDevelopmentActor } from '@/lib/peopleDevelopmentDb';
import { listCultureBank } from '@/lib/cultureQuestionBankDb';
import { getHrLocale } from '@/lib/hrLocaleServer';
import type { CultureBankQuestion } from '@/lib/cultureQuestionBank';
import { QuestionGenerator } from './QuestionGenerator';
import { editCultureBank } from './actions';

export const dynamic = 'force-dynamic';
export async function generateMetadata() {
  const { company } = await getCompany();
  return { title: 'Culture Survey Question Bank' + ' | ' + company.name };
}

function BankFields({ item }: { item?: CultureBankQuestion }) {
  return <form action={editCultureBank} className="hr-form">
    {item && <><input type="hidden" name="id" value={item.id}/><input type="hidden" name="version" value={item.version}/></>}
    <label>Topic<input name="topic" required maxLength={80} defaultValue={item?.topic}/></label>
    <label>Type<select name="kind" defaultValue={item?.kind ?? 'rating'}>
      <option value="rating">Rating statement</option><option value="comment">Comment prompt</option>
    </select></label>
    <label className="sm:col-span-2">Question<textarea name="question" required maxLength={240} rows={2} defaultValue={item?.question}/></label>
    <div><button name="intent" value={item ? 'edit' : 'add'} className="hr-button">{item ? 'Save question' : 'Add question'}</button></div>
  </form>;
}

export default async function CultureQuestionBankPage({ searchParams }: { searchParams: { archived?: string; q?: string; result?: string } }) {
  const ctx = await getDevelopmentActor();
  if (!ctx?.editor) redirect('/staff/culture');

  const archived = searchParams.archived === '1';
  const query = typeof searchParams.q === 'string' ? searchParams.q.trim().slice(0,100) : '';
  const shown = (await listCultureBank(archived)).filter((item) => (!archived || item.archived) &&
    `${item.topic} ${item.question}`.toLowerCase().includes(query.toLowerCase()));
  const result = searchParams.result === 'saved' ? 'Question bank updated.'
    : searchParams.result === 'duplicate' ? 'This question already exists. Check archived questions if it is missing from the active list.'
    : searchParams.result === 'error' ? 'The question could not be saved. Check the fields and reload if another editor changed it.' : '';
  return <StaffInputShell title="Culture Survey Question Bank" description="Generate, edit and organise reusable questions for workplace surveys.">
    <Link href="/staff/culture/manage" className="hr-link text-sm">Manage workplace surveys</Link>
    {result && <p role={searchParams.result==='saved' ? 'status' : 'alert'} className="hr-panel text-sm">{result}</p>}
    <QuestionGenerator locale={getHrLocale()}/>
    <details className="hr-panel"><summary className="cursor-pointer font-semibold text-violet-800">Add a question manually</summary><BankFields/></details>
    <section className="hr-panel space-y-3">
      <h2 className="text-xl font-semibold">{archived ? 'Archived questions' : 'Active questions'}</h2>
      <form className="flex flex-wrap items-end gap-3 text-sm">
        {archived && <input type="hidden" name="archived" value="1"/>}
        <label className="grid gap-1">Search by topic or question<input name="q" maxLength={100} defaultValue={query} className="rounded-lg border border-slate-300 p-2"/></label>
        <button className="hr-button">Search</button>
        <Link className="hr-link py-2" href={archived ? './question-bank' : '?archived=1'}>{archived ? 'View active questions' : 'View archived questions'}</Link>
      </form>
      {!shown.length && <p className="text-sm text-slate-600">No matching questions.</p>}
      <ul className="divide-y divide-slate-100">{shown.map((item) => <li key={item.id} className="space-y-2 py-3">
        <p className="text-xs text-slate-600">{item.topic} · {item.kind==='rating' ? 'Rating statement' : 'Comment prompt'}</p>
        <p className="font-medium">{item.question}</p>
        {!item.archived && <details><summary className="cursor-pointer text-sm font-semibold text-violet-800">Edit question</summary><BankFields item={item}/></details>}
        <form action={editCultureBank}>
          <input type="hidden" name="id" value={item.id}/><input type="hidden" name="version" value={item.version}/>
          <button name="intent" value={item.archived ? 'restore' : 'archive'} className="hr-link text-sm">
            {item.archived ? 'Restore question' : 'Archive question'}
          </button>
        </form>
      </li>)}</ul>
    </section>
  </StaffInputShell>;
}

