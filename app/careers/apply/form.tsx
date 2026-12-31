'use client';

import { useCompany } from '@/components/Workspace';
import { useFormState, useFormStatus } from 'react-dom';
import { submitApplication } from './submit';

function Submit() {
  const { pending } = useFormStatus();
  return <button className="hr-button" disabled={pending}>{pending ? 'Saving…' : 'Submit application'}</button>;
}

export function ApplicationForm({ job, manual = false }: { job: string; manual?: boolean }) {
  const {applicantPrivacyUrl}=useCompany();
  const [message, action] = useFormState(submitApplication, '');
  if (message === 'received') return <p role="status" className="hr-panel">
    {manual ? <a className="hr-link" href={'/hr/recruitment/applicants?job=' + job}>Refresh applicant list</a>
      : 'Thank you. We keep one application per email address for this role.'}
  </p>;
  return <form action={action} className="hr-form">
    <input type="hidden" name="job" value={job}/>
    {manual && <label>Source<select name="source"><option>Indeed</option><option>Email</option><option>Referral</option></select></label>}
    <label>Full name<input name="name" required maxLength={120}/></label>
    <label>Email<input name="email" type="email" required maxLength={254}/></label>
    <label>Phone (optional)<input name="phone" type="tel" maxLength={40}/></label>
    <label>CV (PDF, up to 2 MB)<input type="file" name="cv" required accept=".pdf,application/pdf"/></label>
    {!manual && applicantPrivacyUrl && <a className="hr-link col-span-full" href={applicantPrivacyUrl} target="_blank" rel="noopener noreferrer">Applicant privacy notice</a>}
    {message && <p role="alert" className="col-span-full text-red-800">{message}</p>}
    <div><Submit/></div>
  </form>;
}
