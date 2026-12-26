'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { cultureBatchSizes, suggestedCultureTopics, type CultureBankInput, type QuestionKind } from '@/lib/cultureQuestionBank';
import { hrLanguages, type HrLocale } from '@/lib/hrLocale';
import { draftCultureBankQuestions, saveGeneratedCultureQuestions } from './actions';

type Candidate = CultureBankInput & { keep: boolean };

export function QuestionGenerator({ locale }: { locale: HrLocale }) {
  const router = useRouter();
  const [drafts, setDrafts] = useState<Candidate[]>([]);
  const [pending, setPending] = useState<'draft' | 'save' | null>(null);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const accepted = drafts.filter(({keep}) => keep).length;

  async function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const input = new FormData(event.currentTarget);
    setError('');
    setStatus('');
    setPending('draft');
    try {
      const result = await draftCultureBankQuestions(input);
      if (result.items) {
        setDrafts(result.items.map((item) => ({...item,keep:true})));
        setStatus(`${result.items.length} draft questions ready to review.`);
      } else {
        setError(result.error ?? 'Question generation failed.');
      }
    } catch {
      setError('Question generation could not complete. Please try again.');
    } finally {
      setPending(null);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !accepted) return;
    setError('');
    setStatus('');
    setPending('save');
    try {
      const result = await saveGeneratedCultureQuestions(drafts.filter(({keep}) => keep)
        .map(({ topic, question, kind }) => ({ topic, question, kind })));
      if (typeof result.saved === 'number') {
        setDrafts([]);
        setStatus(`Saved ${result.saved} to the bank.${result.duplicates ? ` ${result.duplicates} already in the bank or archived.` : ''}`);
        router.refresh();
      } else {
        setError(result.error ?? 'The questions could not be saved.');
      }
    } catch {
      setError('The questions could not be saved. Please try again.');
    } finally {
      setPending(null);
    }
  }

  function edit(index: number, patch: Partial<Candidate>) {
    setDrafts((current) => current.map((item,i) => i===index ? {...item,...patch} : item));
  }

  return <section className="hr-panel space-y-4">
    <h2 className="text-xl font-semibold">Generate questions with AI</h2>
    <p className="text-sm text-slate-600">Pick up to six topics. Only the topics, language and question settings are sent for drafting. Leave out names and personal details.</p>
    <form onSubmit={generate} className="space-y-4">
      <fieldset disabled={Boolean(pending)} className="space-y-4">
        <fieldset><legend className="text-sm font-semibold">Suggested topics</legend>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {suggestedCultureTopics.map((topic) => <label key={topic} className="flex items-center gap-2 rounded-lg bg-violet-50 px-3 py-2 text-sm">
              <input type="checkbox" name="topic" value={topic}/>{topic}
            </label>)}
          </div>
        </fieldset>
        <div className="hr-form">
          <label className="sm:col-span-2">Other topics (optional)<input name="custom" placeholder="Separate topics with commas" maxLength={240}/></label>
          <label>Question format<select name="format" defaultValue="mixed">
            <option value="mixed">Ratings and comments</option><option value="rating">Rating statements</option><option value="comment">Comment prompts</option>
          </select></label>
          <label>Batch size<select name="count" defaultValue="10">{cultureBatchSizes.map((size) => <option key={size}>{size}</option>)}</select></label>
          <label>Question language<select name="locale" defaultValue={locale}>{Object.entries(hrLanguages).map(([code, name]) =>
            <option key={code} value={code} lang={code}>{name}</option>)}</select></label>
          <div className="self-end"><button className="hr-button" type="submit">{pending==='draft' ? 'Generating…' : drafts.length ? 'Replace with a new batch' : 'Generate draft questions'}</button></div>
        </div>
      </fieldset>
    </form>
    {status && <p role="status" className="rounded-lg bg-violet-50 p-3 text-sm text-violet-950">{status}</p>}
    {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-900">{error}</p>}
    {drafts.length > 0 && <form onSubmit={save} className="border-t border-slate-200 pt-4">
      <h3 className="font-semibold">Review draft questions</h3>
      <fieldset disabled={Boolean(pending)} className="space-y-3">
        {drafts.map((item,index) => <fieldset key={index} className="rounded-xl border border-slate-200 p-3">
          <legend className="px-1 text-sm font-medium">Question {index+1}</legend>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={item.keep} onChange={(event) => edit(index,{keep:event.target.checked})}/> Keep this question</label>
          <div className="hr-form">
            <label>Topic<input maxLength={80} value={item.topic} disabled={!item.keep} required onChange={(event) => edit(index,{topic:event.target.value})}/></label>
            <label>Type<select value={item.kind} disabled={!item.keep} onChange={(event) => edit(index,{kind:event.target.value as QuestionKind})}>
              <option value="rating">Rating statement</option><option value="comment">Comment prompt</option></select></label>
            <label className="sm:col-span-2">Question<textarea rows={2} maxLength={240} value={item.question} disabled={!item.keep} required
              onChange={(event) => edit(index,{question:event.target.value})}/></label>
          </div>
        </fieldset>)}
        <button type="submit" className="hr-button disabled:opacity-50" disabled={!accepted}>{pending==='save' ? 'Saving…' : `Save selected to bank (${accepted})`}</button>
      </fieldset>
    </form>}
  </section>;
}
