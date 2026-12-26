import Link from 'next/link';
import { HrNavigation } from '@/components/HrNavigation';
import { hrDestinations, type HrDestination } from '@/lib/hrDestinations';
import type { HrActor } from '@/lib/hrAccess';
import { getHrLocale, getHrText } from '@/lib/hrLocaleServer';

const accents: Record<HrDestination['area'], string> = {
  start: 'border-l-violet-600 hover:bg-violet-50 focus-visible:ring-violet-600',
  people: 'border-l-emerald-600 hover:bg-emerald-50 focus-visible:ring-emerald-600',
  voice: 'border-l-rose-500 hover:bg-rose-50 focus-visible:ring-rose-600',
  management: 'border-l-sky-600 hover:bg-sky-50 focus-visible:ring-sky-600',
};

export function HrDashboard({ role, actor }: { role: string; actor: HrActor }) {
  const locale = getHrLocale();
  const t = getHrText(locale);
  const tiles = hrDestinations(role, actor).filter((item) => item.key !== 'dashboard');
  return <div className="min-h-screen bg-[#f7f4fb] text-slate-950">
    <HrNavigation />
    <main lang={locale} className="mx-auto max-w-7xl px-4 py-6 sm:px-7 lg:py-9">
      <h1 className="mb-5 text-2xl font-semibold tracking-tight text-violet-950">{t('HR Dashboard')}</h1>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {tiles.map((tile) => <li key={tile.key}>
          <Link href={tile.href}
            className={`group flex min-h-24 h-full items-center justify-between gap-3 rounded-xl border border-slate-200 border-l-4 bg-white px-5 py-5 text-base font-semibold leading-snug text-violet-950 shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${accents[tile.area]}`}>
            <span>{t(tile.label)}</span>
            <span aria-hidden="true" className="shrink-0 text-lg text-violet-700">→</span>
          </Link>
        </li>)}
      </ul>
    </main>
  </div>;
}
