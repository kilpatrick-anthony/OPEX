'use client';

import { useFormState, useFormStatus } from 'react-dom';
import Link from 'next/link';
import type { Posting } from '@/lib/hrRecruitment';
import { savePosting } from './actions';

function Controls({ template, live }: { template: boolean; live: boolean }) {
  const { pending } = useFormStatus();
  return <fieldset disabled={pending} className="flex flex-wrap items-center gap-4 disabled:opacity-60">
    {template ? <button className="hr-button" name="state" value="template">Save description</button> : <>
      {!live && <button className="hr-link" name="state" value="draft">Save draft</button>}
      <button className="hr-button" name="state" value="published">{live ? 'Update public vacancy' : 'Publish to job board'}</button>
      {live && <button className="text-sm font-semibold text-red-800" name="state" value="closed">Close vacancy</button>}
    </>}
    <Link href="/hr/recruitment" className="hr-link">Cancel</Link>
  </fieldset>;
}

export function Editor({ posting, template, copy, id }: {
  posting?: Posting; template: boolean; copy: boolean; id: string;
}) {
  const [error, action] = useFormState(savePosting, '');
  return <form action={action} className="hr-form hr-panel [&>*]:col-span-full">
    <input type="hidden" name="id" value={id}/>
    <input type="hidden" name="revision" value={copy ? 0 : posting?.revision ?? 0}/>
    <label>Job title<input required name="title" defaultValue={posting?.title} maxLength={120}/></label>
    {!template && <div className="grid gap-4 sm:grid-cols-2">
      <label>Legal employer<input name="employer" defaultValue={posting?.employer} maxLength={200}/></label>
      <label>Store or location<input name="location" defaultValue={posting?.location} maxLength={200}/></label>
      <label>Pay, hours and contract type<input name="terms" defaultValue={posting?.terms} maxLength={200}/></label>
      <label>Closing date (optional)<input name="closing" type="date" defaultValue={copy ? '' : posting?.closing ?? ''}/></label>
    </div>}
    <label>Job description<textarea required name="description" rows={12} maxLength={15000}
      placeholder="Describe the role, responsibilities, experience and benefits." defaultValue={posting?.description}/></label>
    {!template && <label>External application link (optional). Leave blank to collect CVs here.<input name="apply_url" type="url" maxLength={2048}
      placeholder="https://…" defaultValue={copy ? '' : posting?.apply_url}/></label>}
    {error && <p role="alert" className="text-red-800">{error}</p>}
    <Controls template={template} live={!copy && posting?.state === 'published'}/>
  </form>;
}
