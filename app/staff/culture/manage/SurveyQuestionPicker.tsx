'use client';

import { useState } from 'react';
import { addBankQuestions, type CultureBankQuestion } from '@/lib/cultureQuestionBank';

export function SurveyQuestionPicker({ bank, initialQuestions, initialPrompts }: {
  bank: CultureBankQuestion[]; initialQuestions: string; initialPrompts: string;
}) {
  const [questions, setQuestions] = useState(initialQuestions);
  const [prompts, setPrompts] = useState(initialPrompts);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<number[]>([]);
  const [status, setStatus] = useState('');
  const shown = bank.filter((item) => `${item.topic} ${item.question}`.toLowerCase().includes(search.trim().toLowerCase()));

  function addSelection() {
    const result = addBankQuestions(questions,prompts,bank.filter(({id}) => selected.includes(id)));
    setQuestions(result.questions);
    setPrompts(result.prompts);
    setSelected([]);
    setStatus(`Added ${result.added} to this draft.${result.skipped ? ` ${result.skipped} already present.` : ''}${result.full ? ` ${result.full} exceed the survey limits.` : ''}`);
  }

  return <>
    <details className="sm:col-span-2 rounded-xl border border-slate-200 p-3">
      <summary className="cursor-pointer font-semibold text-violet-800">Choose from the question bank</summary>
      <p className="mt-2 text-sm text-slate-600">Questions are copied into this draft. You can edit or remove them below before saving.</p>
      <label className="mt-3">Find a question or topic<input type="search" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
      <div className="mt-2 max-h-80 divide-y divide-slate-100 overflow-y-auto">
        {!shown.length && <p className="p-2 text-sm text-slate-600">No matching questions.</p>}
        {shown.map((item) => <label key={item.id} className="hr-check items-start px-2 py-2">
          <input type="checkbox" checked={selected.includes(item.id)} onChange={(event) => {
            const checked = event.target.checked;
            setSelected((ids) => checked ? [...ids,item.id] : ids.filter((id) => id !== item.id));
          }}/>
          <span><span className="block text-xs text-slate-600">{item.topic} · {item.kind === 'rating' ? 'Rating statement' : 'Comment prompt'}</span>
            <span className="block text-sm">{item.question}</span></span>
        </label>)}
      </div>
      <button type="button" className="hr-button mt-3 disabled:opacity-50" onClick={addSelection} disabled={!selected.length}>
        Add selected to draft ({selected.length})
      </button>
      {status && <p role="status" className="mt-2 text-sm text-violet-950">{status}</p>}
    </details>
    <label className="sm:col-span-2">Rating questions · one “Topic | Question” per line
      <textarea name="questions" rows={9} required maxLength={10000} value={questions} onChange={(event) => setQuestions(event.target.value)}/>
    </label>
    <label className="sm:col-span-2">Optional comment prompts · one per line
      <textarea name="prompts" rows={4} maxLength={2000} value={prompts} onChange={(event) => setPrompts(event.target.value)}/>
    </label>
  </>;
}
