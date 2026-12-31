import { getCompany } from '@/lib/companyServer';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { StaffInputShell } from '@/app/staff/shell';
import { getHrActor, listHrPeople } from '@/lib/hrAccess';
import { documentDatabase, listDocumentIssues, type DocumentIssue, type DocumentTemplate } from '@/lib/hrDocumentDb';
import { googleDocumentUrl, googleDocumentsConfigured } from '@/lib/hrDocumentGoogle';
import { SIGNING_CONSENT, EMPLOYER_CONSENT } from '@/lib/hrDocumentPdf';
import { saveTemplate, archiveTemplate, prepareDraft, saveSnapshot, issueDocument, signDocument, voidDocument } from './actions';

export const dynamic = 'force-dynamic';
export async function generateMetadata() {
  const { company } = await getCompany();
  return { title: 'Documents & Signatures' + ' | ' + company.name };
}
const date = (value: string | null) => value ? new Date(value).toLocaleString('en-IE', { timeZone: 'Europe/Dublin' }) : '—';
const messages: Record<string,string> = { 'template-saved':'Template saved.', 'template-archived':'Template archived; previous issues are retained.', 'draft-created':'Draft created. Edit the working document, then prepare a PDF snapshot.', 'snapshot-saved':'Draft saved. Download the PDF and review it before issuing.', issued:'Issued to the employee’s portal.', signed:'Signature recorded. The signed PDF and final audit page are available to download.', voided:'Issue withdrawn.', changed:'This document changed or is no longer available for that action. Refresh and review.', invalid:'Check the required fields.', 'signature-error':'Signature could not be verified. Check your password, typed name and consent.', 'recipient-error':'The employee needs an active individual HR portal account.', 'google-error':'Google Docs copy failed. Check the service account and document folder access.', 'pdf-error':'The PDF could not be prepared. Use a valid, unencrypted PDF under 2 MB, or check Google access.' };

function SignatureFields({ employer = false }: { employer?: boolean }) {
  return <>
    <label>Full name as signature<input name="signature" maxLength={100} required={!employer} autoComplete="name"/></label>
    <label>Confirm your portal password<input type="password" name="password" autoComplete="current-password" required={!employer}/></label>
    <label className="hr-check sm:col-span-2"><input type="checkbox" name="consent" required={!employer}/>{employer ? EMPLOYER_CONSENT : SIGNING_CONSENT}</label>
  </>;
}

function IssueCard({ issue, director, templates, own }: { issue: DocumentIssue; director: boolean; templates: DocumentTemplate[]; own: boolean }) {
  const template = templates.find(t => t.id === issue.template_id);
  const pending = issue.status === 'draft' || issue.status === 'issued';
  return <article className="hr-panel space-y-3" id={`issue-${issue.id}`}>
    <div className="flex flex-wrap items-start justify-between gap-2"><div><h2 className="text-lg font-semibold">{issue.title}</h2><p className="text-sm text-slate-600">{issue.person_name} · Issue #{issue.id}</p></div><span className={`rounded-full px-3 py-1 text-xs font-semibold ${issue.status === 'signed' ? 'bg-green-100 text-green-900' : issue.status === 'issued' ? 'bg-amber-100 text-amber-900' : 'bg-slate-100 text-slate-700'}`}>{({draft:'Draft',issued:'Awaiting signature',signed:'Signed',void:'Withdrawn'})[issue.status]}</span></div>
    {issue.issued_at && <p className="text-sm">Issued {date(issue.issued_at)}{issue.employer_signature ? ` · Employer signed by ${issue.employer_signature.name}` : ''}</p>}
    {issue.signed_at && <p className="text-sm text-green-800">Signed by {issue.employee_signature?.name} · {date(issue.signed_at)}</p>}
    {issue.original_hash && <div className="flex flex-wrap gap-3"><a className="hr-button" href={`/api/hr/signing/${issue.id}${issue.status === 'signed' ? '?original=1' : ''}`}>Download original PDF</a>{issue.status === 'signed' && <a className="hr-button" href={`/api/hr/signing/${issue.id}`}>Download signed PDF + audit</a>}</div>}
    {director && issue.status === 'draft' && <>
      <div className="flex flex-wrap gap-3 text-sm">{issue.google_id && <a className="hr-link" href={googleDocumentUrl(issue.google_id)} target="_blank" rel="noreferrer">Edit working Google Doc ↗</a>}{!issue.google_id && template && <a className="hr-link" href={`https://docs.google.com/document/d/${template.google_id}/copy`} target="_blank" rel="noreferrer">Make a Google Docs copy ↗</a>}</div>
      <form className="hr-form" action={saveSnapshot}><input type="hidden" name="issue" value={issue.id}/><input type="hidden" name="version" value={issue.version}/>
        <label className="sm:col-span-2">Working Google Doc URL<input name="googleUrl" type="url" defaultValue={issue.google_id ? googleDocumentUrl(issue.google_id) : ''} placeholder="https://docs.google.com/document/d/…/edit"/></label>
        <label className="sm:col-span-2">Upload edited PDF (up to 2 MB)<input type="file" name="pdf" accept="application/pdf,.pdf"/></label>
        <div className="flex flex-wrap gap-2"><button className="hr-button" name="intent" value="save">Save draft / PDF</button>{googleDocumentsConfigured() && <button className="hr-button" name="intent" value="export">Export Google Doc to PDF</button>}</div>
      </form>
      {issue.original_hash && <details className="rounded-lg border border-slate-200 p-3"><summary className="cursor-pointer font-semibold text-violet-900">Review and issue to employee</summary>
        <form className="hr-form" action={issueDocument}><input type="hidden" name="issue" value={issue.id}/><input type="hidden" name="version" value={issue.version}/><input type="hidden" name="hash" value={issue.original_hash}/>
          <label className="hr-check sm:col-span-2"><input type="checkbox" name="reviewed" required/> I downloaded and reviewed this PDF and confirm the recipient and contents are correct.</label>
          <label className="hr-check sm:col-span-2"><input type="checkbox" name="employerSign"/> Sign on behalf of the employer before issuing (complete the fields below).</label>
          <SignatureFields employer/><div><button className="hr-button">Issue for signature</button></div>
        </form></details>}
    </>}
    {own && issue.status === 'issued' && <form className="hr-form" action={signDocument}><input type="hidden" name="issue" value={issue.id}/><input type="hidden" name="hash" value={issue.original_hash ?? ''}/>
      <label className="hr-check sm:col-span-2"><input type="checkbox" name="reviewed" required/> I downloaded and read the complete original PDF.</label>
      <SignatureFields/><div><button className="hr-button">Sign document</button></div>
    </form>}
    {director && pending && <details><summary className="text-sm text-slate-600 cursor-pointer">Withdraw issue</summary><form action={voidDocument} className="flex flex-wrap items-center gap-3 mt-2"><input type="hidden" name="issue" value={issue.id}/><label className="hr-check text-sm"><input type="checkbox" name="confirm" required/> Confirm withdrawal</label><button className="hr-link text-sm">Withdraw</button></form></details>}
    {issue.status === 'signed' && <p className="text-xs break-all text-slate-500">Signed file SHA-256: {issue.signed_hash}</p>}
  </article>;
}

export default async function DocumentsPage({searchParams}: {searchParams: {result?: string; issue?: string}}) {
  const actor = await getHrActor(); if (!actor) redirect('/hr');
  const sql = await documentDatabase();
  const [issues, templates, people] = await Promise.all([listDocumentIssues(actor), actor.isDirector ? sql`SELECT id,title,category,google_id,archived FROM hr_document_templates ORDER BY archived,category,title`.then(rows => rows as DocumentTemplate[]) : [], actor.isDirector ? listHrPeople(actor) : []]);
  const sorted = [...issues].sort((a,b) => Number(String(b.id) === searchParams.issue) - Number(String(a.id) === searchParams.issue));
  return <StaffInputShell title="Documents & Signatures" description={actor.isDirector ? 'Reuse paperwork templates, prepare employee documents and track electronic signatures.' : 'Review, sign and download your employment documents.'}>
    {searchParams.result && <p className="hr-panel" role="status">{messages[searchParams.result] ?? 'Check the document status.'}</p>}
    {actor.isDirector && <><section className="hr-panel space-y-3"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-xl font-semibold">Template library</h2><a className="hr-link text-sm" href="https://docs.google.com/document/create" target="_blank" rel="noreferrer">Create Google Doc ↗</a></div>
      <p className="text-sm text-slate-600">Save Google Docs as reusable masters. {googleDocumentsConfigured() ? 'New drafts automatically copy the chosen master into the configured HR Drive folder.' : 'Make an individual copy in Google Docs, edit it and upload its PDF. Automatic copy and export can be enabled by connecting the restricted HR Drive folder.'}</p>
      <details><summary className="cursor-pointer font-semibold text-violet-900">Add a template</summary><form action={saveTemplate} className="hr-form"><label>Name<input name="title" maxLength={120} required placeholder="Team Member contract"/></label><label>Category<input name="category" maxLength={60} required placeholder="Contracts / Handbooks / Policies"/></label><label className="sm:col-span-2">Google Docs master URL<input name="googleUrl" type="url" required/></label><div><button className="hr-button">Save template</button></div></form></details>
      {templates.filter(t=>!t.archived).map(t => <div key={t.id} className="border-t pt-3"><div className="flex flex-wrap items-center justify-between gap-2"><div><p className="font-medium">{t.title}</p><p className="text-xs text-slate-600">{t.category}</p></div><a className="hr-link text-sm" href={googleDocumentUrl(t.google_id)} target="_blank" rel="noreferrer">Edit master ↗</a></div><details><summary className="text-sm text-slate-600 cursor-pointer">Manage template</summary><form action={saveTemplate} className="hr-form"><input type="hidden" name="template" value={t.id}/><label>Name<input name="title" required maxLength={120} defaultValue={t.title}/></label><label>Category<input name="category" required maxLength={60} defaultValue={t.category}/></label><label className="sm:col-span-2">Google Doc URL<input type="url" name="googleUrl" required defaultValue={googleDocumentUrl(t.google_id)}/></label><div><button className="hr-button">Save changes</button></div></form><form action={archiveTemplate}><input type="hidden" name="template" value={t.id}/><button className="hr-link text-sm">Archive template</button></form></details></div>)}
      {!templates.some(t=>!t.archived) && <p className="text-sm text-slate-600">No active templates yet.</p>}
    </section><section className="hr-panel"><h2 className="text-xl font-semibold">Prepare a document</h2><form action={prepareDraft} className="hr-form"><label>Employee<select name="person" required defaultValue=""><option value="" disabled>Choose an employee</option>{people.filter(p=>p.user_id&&!p.archived_at).map(p=><option key={p.id} value={p.id}>{p.name} · {p.store ?? 'Field based'}</option>)}</select></label><label>Template<select name="template"><option value="">Blank / existing document</option>{templates.filter(t=>!t.archived).map(t=><option key={t.id} value={t.id}>{t.category} — {t.title}</option>)}</select></label><label className="sm:col-span-2">Document title<input name="title" required maxLength={120}/></label><div><button className="hr-button">Create draft</button></div></form></section></>}
    <section className="space-y-3"><h2 className="text-xl font-semibold">{actor.isDirector ? 'Document issues' : 'My documents'}</h2>{!sorted.length && <p className="hr-panel text-sm">No documents to display.</p>}{sorted.map(issue=><IssueCard key={issue.id} issue={issue} director={actor.isDirector} own={issue.recipient_user_id===actor.id && issue.person_id===actor.personId} templates={templates}/>)}</section>
    <Link href="/hr" className="hr-link text-sm">HR dashboard</Link>
  </StaffInputShell>;
}

