import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { StaffInputShell } from '@/app/staff/shell';
import { ApplicationForm } from '@/app/careers/apply/form';
import { getHrActor } from '@/lib/hrAccess';
import { recruitmentDb, stages } from '@/lib/hrRecruitment';
import { review } from './actions';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Applicants | Recruitment' };
const home = '/hr/recruitment/applicants';

export default async function Applicants({ searchParams: q }: {
  searchParams: { job?: string; stage?: string; candidate?: string; result?: string };
}) {
  const actor = await getHrActor();
  if (!actor?.isDirector) redirect('/portal');
  const sql = await recruitmentDb();
  if (q.candidate) {
    const [a] = await sql`SELECT a.id,a.name,a.email,a.phone,a.source,a.stage,a.revision,a.person_id,
      a.notes,a.offer,to_char(a.interview,'YYYY-MM-DD"T"HH24:MI') AS interview,
      v.id AS job,v.title,v.location,v.employer FROM hr_applications a JOIN hr_vacancies v ON v.id=a.vacancy
      WHERE a.id::text=${q.candidate}`;
    if (!a) notFound();
    const stores = actor.isAdmin && a.stage === 'Accepted'
      ? await sql`SELECT id,name FROM stores WHERE isactive ORDER BY name` : [];
    const identity = <>
      <input type="hidden" name="id" value={a.id}/>
      <input type="hidden" name="revision" value={a.revision}/>
    </>;
    return <StaffInputShell customTitle title={a.name} description={[a.title,a.location,a.employer,a.stage].filter(Boolean).join(' · ')}>
      <Link className="hr-link" href={home + '?job=' + a.job}>Back to vacancy applicants</Link>
      <div className="hr-panel flex flex-wrap gap-4 [overflow-wrap:anywhere]">
        <span>{a.email}</span><span>{a.phone}</span><span>{a.source}</span>
        <a className="hr-link" href={home + '/cv?id=' + a.id}>Download CV</a>
      </div>
      {q.result === 'saved' && <p role="status">Application saved.</p>}
      {q.result === 'invalid' && <p role="alert">Check the fields. Interviews require a date and time. Offers and acceptances require written terms.</p>}
      {q.result === 'check' && <p role="alert">No changes saved. Check for an existing profile with the same name or email, a changed application or an inactive store.</p>}
      {a.person_id ? <div className="hr-panel space-y-3">
        <Link className="hr-link" href={'/hr?person=' + a.person_id}>Open employee profile</Link>
        <p>Interview: {a.interview?.replace('T',' ')}</p>
        <p className="whitespace-pre-wrap">Offer: {a.offer}</p>
        <p className="whitespace-pre-wrap">Notes: {a.notes}</p>
      </div> : <form action={review} className="hr-form">
        {identity}
        <label>Stage<select name="stage" defaultValue={a.stage}>{stages.map(s => <option key={s}>{s}</option>)}</select></label>
        <label>Interview (Irish time)<input type="datetime-local" name="interview" defaultValue={a.interview ?? ''}/></label>
        <label className="col-span-full">Offer terms<textarea name="offer" rows={3} maxLength={2000} defaultValue={a.offer}/></label>
        <label className="col-span-full">Private recruitment notes<textarea name="notes" rows={5} maxLength={4000} defaultValue={a.notes}/></label>
        <div><button className="hr-button">Save progress</button></div>
        <p className="text-sm">Saving records the decision internally. Contact the candidate separately.</p>
      </form>}
      {actor.isAdmin && a.stage === 'Accepted' && <details className="hr-panel">
        <summary className="cursor-pointer font-semibold">Create employee profile</summary>
        <form action={review} className="hr-form">
          {identity}
          <label>Confirmed role<input required name="title" maxLength={100} defaultValue={a.title}/></label>
          <label>Home store<select required name="store" defaultValue=""><option disabled value="">Choose store</option>
            {stores.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
          <label>Start date<input required name="start" type="date"/></label>
          <p className="text-sm">Creates a profile with contact details and the onboarding checklist. Login access is managed separately.</p>
          <div><button name="action" value="hire" className="hr-button">Confirm hire and create profile</button></div>
        </form>
      </details>}
    </StaffInputShell>;
  }
  const jobs = await sql`SELECT id,title,location,state FROM hr_vacancies WHERE state <> 'template' ORDER BY updated_at DESC`;
  const job = jobs.find(row => row.id === q.job);
  if (q.job && !job) notFound();
  const people = await sql`SELECT a.id,a.name,a.stage,a.source,v.title,v.location,
    to_char(a.created_at AT TIME ZONE 'Europe/Dublin','DD Mon YYYY') AS applied
    FROM hr_applications a JOIN hr_vacancies v ON v.id=a.vacancy
    WHERE (${q.job || ''}='' OR v.id::text=${q.job || ''}) AND (${q.stage || ''}='' OR a.stage=${q.stage || ''})
    ORDER BY a.created_at DESC`;
  return <StaffInputShell title="Applicants" description="Review applications, schedule interviews and track offers.">
    <Link href="/hr/recruitment" className="hr-link">Recruitment</Link>
    <form className="hr-form">
      <label>Vacancy<select name="job" defaultValue={q.job || ''}><option value="">All vacancies</option>
        {jobs.map(j => <option key={j.id} value={j.id}>{j.title} · {j.location} ({j.state})</option>)}</select></label>
      <label>Stage<select name="stage" defaultValue={q.stage || ''}><option value="">All stages</option>
        {[...stages,'Hired'].map(s => <option key={s}>{s}</option>)}</select></label>
      <div><button className="hr-button">Filter applicants</button></div>
    </form>
    {job && <details className="hr-panel"><summary className="cursor-pointer font-medium">Add applicant from Indeed, email or referral</summary>
      <ApplicationForm key={job.id} job={job.id} manual/></details>}
    <section className="hr-panel divide-y divide-slate-100">
      <h2 className="pb-3 font-semibold">Applications ({people.length})</h2>
      {people.map(p => <Link key={p.id} href={home + '?candidate=' + p.id} className="flex flex-wrap items-center justify-between gap-3 py-4 hover:bg-violet-50">
        <div className="[overflow-wrap:anywhere]"><strong className="text-violet-950">{p.name}</strong>
          <p className="text-sm text-slate-600">{p.title} · {p.location} · {p.applied} · {p.source}</p></div>
        <span className="rounded-full bg-violet-100 px-3 py-1 text-sm font-medium text-violet-950">{p.stage}</span>
      </Link>)}
    </section>
  </StaffInputShell>;
}
