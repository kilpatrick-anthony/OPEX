'use client';

import { useState, type FormEvent } from 'react';
import { maxStaffImportRows, staffImportColumns, type StaffImportPreview } from '@/lib/staffImport';
import { importStaff, previewStaffImport } from './actions';

const template = 'data:text/csv;charset=utf-8,' + encodeURIComponent('\uFEFF' + staffImportColumns.join(',') + '\r\n');

export function StaffImportForm() {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<StaffImportPreview | null>(null);
  const [imported, setImported] = useState(0);
  const [pending, setPending] = useState(false);
  const [checklist, setChecklist] = useState(true);
  const ready = preview?.rows.length && !preview.error && preview.rows.every((row) => !row.issues.length);
  const issues = preview?.rows.filter((row) => row.issues.length).length ?? 0;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file || pending) return;

    const confirming = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'import';
    if (confirming && !ready) return;
    setPending(true);
    setImported(0);
    const form = new FormData();
    form.set('staff', file);
    if (checklist) form.set('checklist', 'yes');

    try {
      if (confirming) {
        const result = await importStaff(form);
        setPreview(result);
        setImported(result.imported ?? 0);
      } else {
        setPreview(await previewStaffImport(form));
      }
    } catch {
      setPreview({ rows: [], error: 'The request could not be completed. Preview the file again before importing.' });
    } finally {
      setPending(false);
    }
  }

  return <section className="hr-panel space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-xl font-semibold">Upload staff CSV</h2>
      <a className="hr-link text-sm" download="staff-template.csv" href={template}>Download CSV template</a>
    </div>
    <p id="staff-import-help" className="text-sm leading-6 text-slate-600">
      Open the template in Excel and save as CSV UTF-8. Add up to {maxStaffImportRows} employees per file. Only Name is required.
      Leave Home location blank for field-based staff. Separate multiple secondary locations with a vertical bar (|).
      Use YYYY-MM-DD or DD/MM/YYYY for start dates.
    </p>
    <form onSubmit={submit} className="space-y-4">
      <fieldset disabled={pending} className="space-y-4">
        <label className="grid gap-2 text-sm font-medium">Staff spreadsheet
          <input type="file" accept=".csv,text/csv" required aria-describedby="staff-import-help" onChange={(event) => {
            setFile(event.target.files?.[0] ?? null);
            setPreview(null);
            setImported(0);
          }} className="max-w-full rounded-lg border border-slate-300 p-2" />
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={checklist} onChange={(event) => setChecklist(event.target.checked)} />
          Add the company checklist, including any role training and probation review
        </label>
        <button type="submit" value="preview" className="hr-button">Preview import</button>
      </fieldset>
      {pending && <p role="status" className="text-sm text-slate-600">Processing staff CSV…</p>}
      {imported > 0 && <p role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-900">
        {imported} {imported === 1 ? 'employee profile created' : 'employee profiles created'}.
      </p>}
      {preview?.error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-900">{preview.error}</p>}
      {!!preview?.rows.length && <>
        <p role="status" className="text-sm font-medium">
          {issues ? `Correct ${issues} ${issues === 1 ? 'row' : 'rows'} in your file and preview it again.` : `${preview.rows.length} ${preview.rows.length === 1 ? 'profile' : 'profiles'} ready to import.`}
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Staff import preview</caption>
            <thead className="bg-violet-50"><tr>
              {['Row', ...staffImportColumns, 'Validation'].map((column) =>
                <th scope="col" key={column} className="px-3 py-2">{column}</th>)}
            </tr></thead>
            <tbody className="divide-y divide-slate-200">
              {preview.rows.map((row) => <tr key={row.line} className="align-top">
                <td className="px-3 py-2">{row.line}</td>
                <th scope="row" className="break-words px-3 py-2 font-semibold">{row.name || '—'}</th>
                <td className="break-words px-3 py-2">{row.title || '—'}</td>
                <td className="px-3 py-2">{row.home?.name ?? '—'}</td>
                <td className="px-3 py-2">{row.secondary.map((store) => store.name).join(', ') || '—'}</td>
                <td className="whitespace-nowrap px-3 py-2">{row.start ?? '—'}</td>
                <td className="min-w-40 px-3 py-2">{row.issues.length
                  ? <ul className="list-disc space-y-1 pl-4 text-red-800">{row.issues.map((issue) => <li key={issue}>{issue}</li>)}</ul>
                  : <span className="text-green-800">Ready</span>}</td>
              </tr>)}
            </tbody>
          </table>
        </div>
        {!!ready && <button type="submit" value="import" disabled={pending} className="hr-button disabled:opacity-50">
          Import {preview.rows.length} {preview.rows.length === 1 ? 'profile' : 'profiles'}
        </button>}
      </>}
    </form>
  </section>;
}

