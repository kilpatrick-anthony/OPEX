import { getCompany } from '@/lib/companyServer';
import { getHrText } from '@/lib/hrLocaleServer';
import { randomUUID } from 'node:crypto';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getInternalUser } from '@/lib/internalUser';
import { submitFeedback } from '@/app/staff/actions';
import { StaffInputShell, SubmitMessage } from '@/app/staff/shell';

export const dynamic = 'force-dynamic';
export async function generateMetadata() {
  const { company } = await getCompany();
  return { title: 'Anonymous Staff Feedback' + ' | ' + company.name };
}

export default async function AnonymousFeedbackPage({ searchParams }: { searchParams: { sent?: string; error?: string } }) {
  const t = getHrText();
  const user = await getInternalUser();
  if (!user) redirect('/login?next=feedback');
  return (
    <StaffInputShell title="Anonymous Staff Feedback" description="Share a concern or feedback directly with the directors.">
      <SubmitMessage sent={searchParams.sent} error={searchParams.error} />
      {searchParams.sent !== '1' ? <section className="hr-panel">
        <p className="text-sm leading-6 text-slate-700">{t('Sign-in confirms you have access to the staff portal. Your name, account and store are never recorded with your message. Directors review submissions in a private inbox.')}</p>
        <p className="mt-2 text-sm leading-6 text-slate-700">{t('Website infrastructure can log connection metadata. Leave out names and details that could identify you if you want to stay anonymous.')}</p>
        <form action={submitFeedback} className="hr-form">
          <input type="hidden" name="submission" value={randomUUID()} />
          <label className="sm:col-span-2">{t('Your feedback')}<textarea name="message" rows={7} minLength={10} maxLength={4000} required /></label>
          <div className="sm:col-span-2"><button className="hr-button">{t('Send anonymous feedback')}</button></div>
        </form>
      </section> : <Link className="hr-link" href="/staff/feedback">{t('Send more feedback')}</Link>}
      <nav className="flex flex-wrap gap-5 text-sm" aria-label="Staff submissions">
        <Link className="hr-link" href="/staff/ideas">{t('Share a business idea')}</Link>
        {['director','super_admin'].includes(user.role) && <Link className="hr-link" href="/staff/feedback/inbox">{t('Feedback Inbox')}</Link>}
      </nav>
    </StaffInputShell>
  );
}

