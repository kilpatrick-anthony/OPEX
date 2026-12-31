import { getCompany } from '@/lib/companyServer';
import { Wordmark } from '@/components/Workspace';
import { getHrLocale, getHrText } from '@/lib/hrLocaleServer';
import { HrNavigation } from '@/components/HrNavigation';
import type { ReactNode } from 'react';
import '@/app/hr/hr.css';

export async function StaffInputShell({ title, description, children, publicForm = false, customTitle = false }: {
  title: string; description: string; children: ReactNode; publicForm?: boolean; customTitle?: boolean;
}) {
  const { company } = await getCompany();
  const locale = publicForm ? 'en' : getHrLocale();
  const t = getHrText(locale);
  return (
    <div className={publicForm ? 'min-h-screen bg-slate-50 text-slate-950' : 'staff-workspace min-h-screen bg-slate-50 text-slate-950'}>
      {publicForm ? (
        <header className="brand-bar">
          <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-5 py-4">
            <Wordmark/>
            {company.website && <a href={company.website} className="text-sm font-semibold underline underline-offset-4">{company.name}</a>}
          </div>
        </header>
      ) : <HrNavigation />}
      <main lang={locale} className="mx-auto max-w-4xl space-y-5 px-4 py-6 sm:px-7 lg:py-9">
        <section className={publicForm ? 'rounded-3xl brand-bar px-6 py-7 text-white sm:px-9' : 'brand-bar rounded-2xl p-4 sm:p-6'}>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{customTitle ? title : t(title)}</h1>
          <p className="mt-2 text-sm text-white/90 sm:text-base">{t(description, {company:company.name})}</p>
        </section>
        {children}
      </main>
    </div>
  );
}

export function SubmitMessage({ sent, error, publicForm = false }: { sent?: string; error?: string; publicForm?: boolean }) {
  const t = getHrText(publicForm ? 'en' : getHrLocale());
  if (sent === '1') return <p role="status" className="rounded-xl bg-green-50 p-4 text-sm text-green-900">{t('Thanks. Your submission has been received.')}</p>;
  if (error === 'busy') return <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-900">{t('The form has reached its daily limit. Please try again tomorrow.')}</p>;
  if (error === 'fields') return <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-900">{t('Check the required fields and their length, then try again.')}</p>;
  return null;
}

