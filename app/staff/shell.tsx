import Link from 'next/link';
import type { ReactNode } from 'react';
import '@/app/hr/hr.css';

export function StaffInputShell({ title, description, children, publicForm = false }: {
  title: string; description: string; children: ReactNode; publicForm?: boolean;
}) {
  return (
    <div className="min-h-screen bg-[#f7f4fb] text-slate-950">
      <header className="bg-[#4b2065] text-white">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-5 py-4">
          <span className="text-lg font-bold tracking-tight">OAKBERRY</span>
          {publicForm ? <a href="https://oakberry.ie/" className="text-sm font-semibold underline underline-offset-4">OAKBERRY Ireland</a>
            : <Link className="text-sm font-semibold underline underline-offset-4" href="/portal">All platforms</Link>}
        </div>
      </header>
      <main className="mx-auto max-w-4xl space-y-5 px-4 py-6 sm:px-7 lg:py-9">
        <section className="rounded-3xl bg-gradient-to-br from-[#4b2065] to-[#783a96] px-6 py-7 text-white sm:px-9">
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h1>
          <p className="mt-2 text-sm text-violet-100 sm:text-base">{description}</p>
        </section>
        {children}
      </main>
    </div>
  );
}

export function SubmitMessage({ sent, error }: { sent?: string; error?: string }) {
  if (sent === '1') return <p role="status" className="rounded-xl bg-green-50 p-4 text-sm text-green-900">Thanks. Your submission has been received.</p>;
  if (error === 'busy') return <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-900">The form has reached its daily limit. Please try again tomorrow.</p>;
  if (error === 'fields') return <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-900">Check the required fields and their length, then try again.</p>;
  return null;
}
