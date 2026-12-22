'use client';

import { useState } from 'react';
import { saveRecord } from './actions';
import { recordKinds, recordStatuses, statusByKind, type RecordKind } from '@/lib/hrTypes';
import type { HrRecord } from '@/lib/hrDb';

export default function RecordForm({ person, director, record }: { person: number; director: boolean; record?: HrRecord }) {
  const [kind, setKind] = useState<RecordKind>(record?.kind ?? 'training');
  const [status, setStatus] = useState(record?.status ?? statusByKind[kind][0]);
  const review = kind === 'review' || kind === 'probation';

  return (
    <form action={saveRecord} className="hr-form">
      <input type="hidden" name="person" value={person} />
      {record ? <>
        <input type="hidden" name="record" value={record.id} />
        <input type="hidden" name="version" value={record.version} />
        <input type="hidden" name="kind" value={kind} />
      </> : (
        <label>Type
          <select name="kind" value={kind} onChange={(event) => {
            const nextKind = event.target.value as RecordKind;
            setKind(nextKind);
            setStatus(statusByKind[nextKind][0]);
          }}>
            {(Object.keys(recordKinds) as RecordKind[]).filter((key) => director || !['permit', 'document'].includes(key))
              .map((key) => <option value={key} key={key}>{recordKinds[key]}</option>)}
          </select>
        </label>
      )}
      <label>Title<input name="title" defaultValue={record?.title} maxLength={120} required /></label>
      <label>Status
        <select name="status" value={status} onChange={(event) => setStatus(event.target.value as typeof status)}>
          {statusByKind[kind].map((key) => <option value={key} key={key}>{recordStatuses[key]}</option>)}
        </select>
      </label>
      <label>{['training', 'permit'].includes(kind) ? 'Expiry or next renewal' : 'Due date'}
        <input type="date" name="due" defaultValue={record?.due_date ?? ''} />
      </label>
      {review && <label>Score (1 to 5)<input type="number" min={1} max={5} name="score" defaultValue={record?.score ?? ''} /></label>}
      <label className="sm:col-span-2">{kind === 'goal' ? 'Target, evidence and next check-in' : 'Notes'}
        <textarea name="notes" maxLength={6000} rows={3} defaultValue={record?.notes} />
      </label>
      {kind === 'goal' && <label className="hr-check"><input name="employee_owner" type="checkbox" defaultChecked={record?.employee_owner} /> Employee owns the action</label>}
      <label key={kind} className="hr-check"><input name="employee_visible" type="checkbox" defaultChecked={record?.employee_visible ?? !['document', 'permit', 'coaching'].includes(kind)} /> Share record with employee</label>
      {director && <>
        <label>PDF evidence (up to 2 MB)<input type="file" name="pdf" accept="application/pdf,.pdf" required={kind === 'document' && !record} /></label>
        <label className="hr-check"><input name="share_pdf" type="checkbox" /> Share this uploaded PDF with employee</label>
      </>}
      <div className="sm:col-span-2"><button type="submit" className="hr-button">{record ? 'Save changes' : 'Add record'}</button></div>
    </form>
  );
}
