'use client';

import Link from 'next/link';
import { useState } from 'react';
import { hrAreas, type HrDestination } from '@/lib/hrDestinations';
import { translateHrNavigation, type HrLocale } from '@/lib/hrLocale';

function normalise(text: string) {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

export function HrTools({ items, locale }: { items: HrDestination[]; locale: HrLocale }) {
  const [query, setQuery] = useState('');
  const t = (value: string) => translateHrNavigation(locale, value);
  const search = normalise(query);
  const areas = Object.keys(hrAreas) as HrDestination['area'][];
  const groups = areas.map(area => ({
    area,
    links: items.filter(item => item.area === area &&
      normalise([item.label, t(item.label), hrAreas[area], t(hrAreas[area])].join(' ')).includes(search)),
  })).filter(group => group.links.length);

  return <nav aria-label={t('HR navigation')} className="mb-7">
    <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-lg font-semibold">{t('HR navigation')}</h2>
      <input type="search" className="workspace-card min-h-11 w-full px-4 sm:w-80" value={query}
        onChange={event => setQuery(event.target.value)} aria-label={t('Find a tool')} placeholder={t('Find a tool')}/>
    </div>
    {!groups.length && <p role="status" className="py-3 text-slate-600">{t('No matching tools')}</p>}
    <div className="hr-tools grid items-start gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {groups.map(({area, links}) => <section key={area} className="workspace-card min-w-0">
        <h3 className="hidden px-4 py-3 font-semibold sm:block">{t(hrAreas[area])}</h3>
        <details key={String(Boolean(search))} open={Boolean(search)} className="sm:hidden">
          <summary className="min-h-12 cursor-pointer px-4 py-3 font-semibold">{t(hrAreas[area])}</summary>
          <Links links={links} locale={locale}/>
        </details>
        <div className="hidden sm:block"><Links links={links} locale={locale}/></div>
      </section>)}
    </div>
  </nav>;
}

function Links({links, locale}: {links: HrDestination[]; locale: HrLocale}) {
  return <ul className="divide-y border-t">
    {links.map(item => <li key={item.key}>
      <Link href={item.href} className="flex min-h-11 items-center justify-between gap-2 px-4 py-3 text-sm font-medium hover:bg-slate-50">
        {translateHrNavigation(locale,item.label)}<span aria-hidden="true">→</span>
      </Link>
    </li>)}
  </ul>;
}
