import { getCompany } from '@/lib/companyServer';
import { getHrLocale, getHrText } from '@/lib/hrLocaleServer';
import { randomUUID } from 'node:crypto';
import Link from 'next/link';
import { submitPublicIdea, submitStaffIdea } from '@/app/staff/actions';
import { StaffInputShell, SubmitMessage } from '@/app/staff/shell';

export async function IdeasForm({ sent, error, publicForm = false, canReview = false }: {
  sent?: string; error?: string; publicForm?: boolean; canReview?: boolean;
}) {
  const { company } = await getCompany();
  const t = getHrText(publicForm ? 'en' : getHrLocale());
  return (
    <StaffInputShell customTitle title={company.ideas} description="Share an idea to improve {company}." publicForm={publicForm}>
      <SubmitMessage sent={sent} error={error} publicForm={publicForm} />
      {sent !== '1' ? <section className="hr-panel">
        <form action={publicForm ? submitPublicIdea : submitStaffIdea} className="hr-form mt-0">
          <input type="hidden" name="submission" value={randomUUID()} />
          {publicForm && <div className="hidden" aria-hidden="true"><label>Website<input type="text" name="website" tabIndex={-1} autoComplete="off" /></label></div>}
          <label className="sm:col-span-2">{t('Idea title')}<input name="title" minLength={3} maxLength={100} required /></label>
          <label className="sm:col-span-2">{t('What would you change?')}<textarea name="idea" rows={5} minLength={10} maxLength={4000} required /></label>
          <label className="sm:col-span-2">{t('How would it help?')}<textarea name="benefit" rows={3} minLength={3} maxLength={1000} required /></label>
          <label className="sm:col-span-2">{t('Email for follow-up (optional)')}<input type="email" name="contact" autoComplete="email" maxLength={254} /></label>
          <div><button className="hr-button">{t('Submit idea')}</button></div>
        </form>
      </section> : <Link className="hr-link" href={publicForm ? '/berrygoodideas' : '/staff/ideas'}>{t('Share another idea')}</Link>}
      {!publicForm && <nav className="flex flex-wrap gap-5 text-sm" aria-label="Staff submissions">
        <Link className="hr-link" href="/staff/feedback">{t('Send anonymous feedback')}</Link>
        {canReview && <Link className="hr-link" href="/staff/ideas/inbox">{t('Ideas Inbox')}</Link>}
      </nav>}
    </StaffInputShell>
  );
}

