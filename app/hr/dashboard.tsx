import { taskCounts } from '@/lib/storeTasks';
import { assignments } from '@/lib/hrAcademy';
import { personalNotices } from '@/lib/hrAnnouncements';
import { inbox } from '@/lib/hrInbox';
import Link from 'next/link';
import { HrNavigation } from '@/components/HrNavigation';
import { hrDestinations } from '@/lib/hrDestinations';
import type { HrActor } from '@/lib/hrAccess';
import { formatHrDate, getHrLocale, getHrText } from '@/lib/hrLocaleServer';
import { getWorkforceOverview } from '@/lib/hrWorkforceDb';
import type { WorkforceSummary } from '@/lib/hrWorkforce';
import { getMyHrOverview } from '@/lib/hrPersonalOverviewDb';
import { PulseDashboard } from './pulse/pulseCard';

import { HrTools } from './tools';
import { getCompany } from '@/lib/companyServer';

export async function HrDashboard({ role, actor }: { role: string; actor: HrActor }) {
  const locale = getHrLocale();
  const t = getHrText(locale);
  const [{company}, personal, workforce, queue, notices, training, tasks] = await Promise.all([
    getCompany(),
    getMyHrOverview(),
    actor.isDirector || actor.stores.length ? getWorkforceOverview(actor) : null,
    inbox(actor),
    personalNotices(actor, true),
    assignments(actor, true),
    taskCounts(actor),
  ]);
  const tiles = hrDestinations(role, actor, company.ideas).filter((item) => item.key !== 'dashboard');
  const unread = queue.updates.length + notices.length;
  const required = notices.filter(n => n.required).length;
  return <div className="min-h-screen bg-slate-50 text-slate-950">
    <HrNavigation />
    <main lang={locale} className="hr-overview mx-auto max-w-7xl px-4 py-6 sm:px-7 lg:py-9">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-semibold tracking-tight">{company.hr === 'HR' ? t('HR Dashboard') : company.hr}</h1>
        <div className="flex flex-wrap gap-2">
          {workforce && personal && <a className="workspace-card px-4 py-3 text-sm font-medium" href="#personal-heading">{t('My overview')} ↓</a>}
          <Link className="brand-bar rounded-xl px-4 py-3 text-sm font-semibold" href="/staff/my-week">{t('My Week')} →</Link>
        </div>
      </div>
      {tasks.total > 0 && <Link href="/hr/tasks" className="workspace-card mb-4 p-4 flex flex-wrap justify-between gap-2 font-semibold">
        <span>Store tasks →</span>
        <span>{tasks.total} open · <span className={tasks.late ? 'text-red-700' : ''}>{tasks.late} overdue</span></span>
      </Link>}
      {training.length > 0 && <Link href="/hr/inbox#training" className="workspace-card mb-4 flex flex-wrap justify-between gap-2 p-4 font-semibold">
        <span>Training Academy →</span>
        <span>{training.filter(r => r.own).length} for you{(actor.isDirector || actor.stores.length > 0) && ` · ${training.filter(r => !r.own).length} for your team`}</span>
      </Link>}
      {(queue.reviews > 0 || unread > 0) && (
        <Link href="/hr/inbox" className="workspace-card mb-5 flex flex-wrap items-center justify-between gap-2 p-4 font-semibold">
          <span>Inbox →</span>
          <span>{queue.reviews > 0 && `${queue.reviews} awaiting review · `}{unread} unread updates{required > 0 && ` · ${required} to acknowledge`}</span>
        </Link>
      )}
      {workforce && <WorkforceSummaryCards workforce={workforce} director={actor.isDirector} />}
      {!workforce && personal && <PersonalOverview overview={personal}/>}
      <HrTools items={tiles} locale={locale} />
      <PulseDashboard actor={actor}/>
      {workforce && <WorkforceDetails workforce={workforce} director={actor.isDirector} />}
      {workforce && personal && <PersonalOverview overview={personal}/>}
      {!personal && !actor.isDirector && <p className="mb-5 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">
        Your personal HR figures will appear when your employee profile is linked. Contact HR if you need help.
      </p>}
    </main>
  </div>;
}


function PersonalOverview({ overview }: {
  overview: NonNullable<Awaited<ReturnType<typeof getMyHrOverview>>>;
}) {
  const locale = getHrLocale();
  const t = getHrText(locale);
  const { person, today, week, holiday, weekly, annual, training, awaitingSignature } = overview;
  const profile = `/hr?person=${person.id}`;
  const formatHours = (hours: number) => `${hours.toLocaleString(locale === 'en' ? 'en-IE' : locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} h`;
  const service = person.startDate && person.startDate <= today
    ? (Date.parse(today) - Date.parse(person.startDate)) / 86_400_000 : null;
  const holidayDetail = holiday
    ? `${t('{hours} accrued', {hours:formatHours(holiday.accrued)})} · ${t('As of {date}', {date:formatHrDate(locale, holiday.asOf)})}`
    : t('Awaiting a confirmed holiday balance');
  const lateDetail = t('{minutes} min · {shifts} shifts / {yearMinutes} min this year', {minutes:weekly.lateMinutes,shifts:annual.lateShifts,yearMinutes:annual.lateMinutes});
  return <section aria-labelledby="personal-heading" className="mb-7 space-y-3">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 id="personal-heading" className="scroll-mt-32 text-xl font-semibold text-slate-950">{t('My overview')}</h2>
        <p className="mt-1 text-sm text-slate-600">{person.name}{person.title && ` · ${person.title}`} · {person.store ?? t('Field based')}
          {person.secondaryStores.length > 0 && ` · ${person.secondaryStores.join(', ')}`}</p>
      </div>
      <Link href={profile} className="text-sm font-semibold text-slate-800 underline underline-offset-2 hover:underline">{t('My Profile')}</Link>
    </div>
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
      <div className="brand-bar col-span-2 rounded-2xl p-4 lg:col-span-1">
        <p className="text-sm font-medium">{t('Holiday hours remaining')}</p>
        <p className="mt-2 text-3xl font-semibold tabular-nums tracking-tight">{holiday ? formatHours(holiday.remaining) : '—'}</p>
        <p className="mt-1 text-xs leading-relaxed text-white/90">{holidayDetail}</p>
        {holiday?.newerWeekMissing && <p className="mt-1 text-xs font-medium text-amber-100">{t('Awaiting latest payroll update')}</p>}
      </div>
      <Metric label={t('Documents awaiting signature')} value={String(awaitingSignature)}
        detail={t('Review and sign your documents')} href="/hr/documents"/>
      <Metric label={t('My punctuality')} value={t('{n} late shifts', {n:weekly.lateShifts})} detail={lateDetail}/>
      <Metric label={t('My sick days')} value={`${annual.paid} / ${annual.unpaid}`}
        detail={`${t('Paid / unpaid this year')} · ${weekly.paid} / ${weekly.unpaid} ${t('last payroll week')}`}/>
      <Metric label={t('My training & documentation')} value={training.total ? `${training.current} / ${training.total}` : '—'}
        detail={training.total ? t('Current shared records') : t('No shared records yet')} href={profile}/>
      <Metric label={t('Length of employment')} value={service === null ? '—' : `${(service / 365.2425).toFixed(1)} ${t('yr')}`}
        detail={person.startDate ? t('Start date {date}', {date:formatHrDate(locale,person.startDate)}) : t('Start date not recorded')} href={profile}/>
    </div>
    <div className="flex flex-wrap gap-x-4 gap-y-1 px-1 text-xs text-slate-600">
      <span>{t('Payroll week')} {shortDate(week.weekStart)} – {shortDate(week.weekEnd)}</span>
      {overview.rosterHours !== null && <span>{t('Scheduled hours')} {formatHours(overview.rosterHours)}</span>}
      {annual.pending > 0 && <span>{annual.pending} {t('attendance entries awaiting review this year')}</span>}
    </div>
    <p className="px-1 text-xs leading-relaxed text-slate-500">{t('Attendance figures reflect records entered so far. Holiday hours reflect the recorded payroll balance. Contact HR if you believe a figure needs updating.')}</p>
    {training.items.length > 0 && <div className="workspace-card min-w-0 p-3 sm:p-4">
      <h3 className="text-sm font-semibold text-slate-950">{t('My upcoming and outstanding items')}</h3>
      <ul className="mt-2 divide-y divide-slate-100">
        {training.items.slice(0, 4).map(item => <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
          <Link className="font-medium text-slate-800 underline underline-offset-2 hover:underline" href={`${profile}#record-${item.id}`}>{t(item.title)}</Link>
          <span className={item.urgency === 'Overdue' ? 'text-xs font-medium text-red-700' : 'text-xs text-slate-600'}>
            {t(item.urgency)}{item.due_date && ` · ${formatHrDate(locale,item.due_date)}`}
          </span>
        </li>)}
      </ul>
      {training.items.length > 4 && <Link className="mt-2 inline-block text-sm font-medium text-slate-800 underline underline-offset-2 hover:underline" href={profile}>{t('View all')} ({training.items.length})</Link>}
    </div>}
  </section>;
}

function turnoverLabel(summary: WorkforceSummary) {
  return summary.turnover === null ? '—' : `${summary.turnover.toFixed(1)}%`;
}

type WorkforceProps = {
  workforce: Awaited<ReturnType<typeof getWorkforceOverview>>;
  director: boolean;
};

function WorkforceSummaryCards({ workforce, director }: WorkforceProps) {
  const { total } = workforce;
  const cards = [
    { label: 'Active staff', value: total.active, detail: `${total.upcomingStarters} starting in the next 30 days`, href: '/hr?view=people' },
    { label: 'Rolling 12-month turnover', value: turnoverLabel(total), detail: total.incompleteHistory
      ? 'Employment dates incomplete' : `${total.annualLeavers} confirmed leavers`, href: '/hr/leavers' },
    { label: 'Joined / left, last 30 days', value: `${total.recentJoiners} / ${total.recentLeavers}`,
      detail: `${total.upcomingLeavers} planned departures in the next 30 days`, href: '/hr/leavers' },
    { label: 'Overdue compliance', value: total.overdueCompliance, detail: `${total.overdueLeaverPlans} departure checklists past last day`, href: '/hr/compliance' },
  ];

  return <section aria-labelledby="workforce-heading" className="mb-7 space-y-3">
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <h2 id="workforce-heading" className="text-lg font-semibold text-slate-950">{director ? 'Group workforce' : 'Your stores'}</h2>
      <span className="text-xs text-slate-500">As of <time dateTime={workforce.today}>{workforce.today.split('-').reverse().join('/')}</time></span>
    </div>
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {cards.map((card) => <Link key={card.label} href={card.href}
        className="workspace-card min-w-0 p-3 sm:p-4 hover:border-violet-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600">
        <p className="text-sm font-medium text-slate-600">{card.label}</p>
        <p className={`mt-2 text-2xl font-semibold tabular-nums tracking-tight sm:text-3xl ${card.href === '/hr/compliance' && total.overdueCompliance ? 'text-red-700' : ''}`}>{card.value}</p>
        <p className="mt-1 text-xs leading-relaxed text-slate-500">{card.detail}</p>
      </Link>)}
    </div>
  </section>;
}

function WorkforceDetails({ workforce, director }: WorkforceProps) {
  const t = getHrText();
  const { total, locations, week } = workforce;
  return <section className="mb-7 space-y-3">
    <details className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-slate-950 hover:bg-violet-50">{t('Staff and turnover by store')}</summary>
      <div className="overflow-x-auto">
        <table className="store-report w-full whitespace-nowrap text-left text-sm">
          <thead className="bg-violet-50 text-xs font-semibold text-slate-950">
            <tr>
              <th scope="col" className="px-4 py-3">Home store</th>
              <th scope="col" className="px-4 py-3 text-right">Active</th>
              <th scope="col" className="px-4 py-3 text-right">Joined (30d)</th>
              <th scope="col" className="px-4 py-3 text-right">Left (30d)</th>
              <th scope="col" className="px-4 py-3 text-right">Turnover (12m)</th>
              <th scope="col" className="px-4 py-3 text-right">Overdue records</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {locations.map(({ id, name, inactive, summary }) => <tr key={id}>
              <th scope="row" className="px-4 py-3 font-medium">
                <Link className="text-slate-800 underline underline-offset-2 hover:underline" href={`/hr?view=people&location=${id}`}>{name}</Link>
                {inactive && <span className="ml-2 text-xs text-slate-500">(inactive location)</span>}
              </th>
              <td data-label="Active" className="px-4 py-3 text-right tabular-nums">{summary.active}</td>
              <td data-label="Joined (30d)" className="px-4 py-3 text-right tabular-nums">{summary.recentJoiners}</td>
              <td data-label="Left (30d)" className="px-4 py-3 text-right tabular-nums">{summary.recentLeavers}</td>
              <td data-label="Turnover (12m)" className="px-4 py-3 text-right tabular-nums" title={summary.incompleteHistory ? 'Employment dates incomplete' : undefined}>{turnoverLabel(summary)}</td>
              <td data-label="Overdue records" className={`px-4 py-3 text-right tabular-nums ${summary.overdueCompliance ? 'font-semibold text-red-700' : ''}`}>{summary.overdueCompliance}</td>
            </tr>)}
          </tbody>
        </table>
      </div>
      <p className="border-t border-slate-100 px-4 py-3 text-xs leading-relaxed text-slate-500">
        Based on recorded HR profiles and completed leaver checklists. People are counted once at their home store.
        Turnover uses confirmed departures divided by average opening and current headcount over 12 months.
        Store turnover uses the recorded home store, so historical transfers can affect it.
        A dash indicates missing employment history or no headcount for calculation.
      </p>
    </details>
    <div className="flex flex-wrap items-baseline justify-between gap-2 pt-3">
      <h3 className="text-base font-semibold text-slate-950">Attendance, retention & leave</h3>
      <span className="text-xs text-slate-500">Payroll week {shortDate(week.weekStart)} – {shortDate(week.weekEnd)}</span>
    </div>
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
      <Metric label="Punctuality" value={`${total.weeklyTotals.lateShifts} shifts`}
        detail={`${total.weeklyTotals.lateMinutes} minutes late · ${total.weeklyTotals.pending} attendance entries pending review`}
        href={director ? '/hr/attendance?date=' + week.weekStart : undefined}/>
      <Metric label="Sickness" value={`${total.weeklyTotals.paid} / ${total.weeklyTotals.unpaid} days`}
        detail={`Paid / unpaid · absence rate ${percentage(total.absenceRate)} · ${total.rosterCovered}/${total.rosterExpected} rosters confirmed`}
        href={director ? '/hr/attendance?date=' + week.weekStart : undefined}/>
      <Metric label="Average service" value={tenure(total)} detail={`${total.tenureCovered}/${total.active} active staff with start dates`}/>
      <Metric label="Training & documentation" value={percentage(total.active ? total.compliant / total.active * 100 : null)}
        detail={`${total.compliant}/${total.active} active staff fully compliant`} href="/hr?view=people"/>
      <Metric label="Holiday hours remaining" value={holiday(total, 'holidayRemaining')}
        detail={`${holiday(total, 'holidayAccrued')} accrued · ${total.holidayCovered}/${total.active} balances recorded`}
        href={director ? '/hr/workforce-inputs' : undefined}/>
    </div>
    <details className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <summary className="cursor-pointer px-4 py-3 text-sm font-semibold text-slate-950 hover:bg-violet-50">{t('Attendance, training and leave by store')}</summary>
      <div className="overflow-x-auto">
        <table className="store-report w-full whitespace-nowrap text-left text-sm">
          <thead className="bg-violet-50 text-xs font-semibold text-slate-950">
            <tr>
              <th scope="col" className="px-4 py-3">Home store</th>
              <th scope="col" className="px-4 py-3 text-right">Late shifts / min</th>
              <th scope="col" className="px-4 py-3 text-right">Sick days (P / U)</th>
              <th scope="col" className="px-4 py-3 text-right">Sick days YTD (P / U)</th>
              <th scope="col" className="px-4 py-3 text-right">Absence rate</th>
              <th scope="col" className="px-4 py-3 text-right">Average service</th>
              <th scope="col" className="px-4 py-3 text-right">Fully compliant</th>
              <th scope="col" className="px-4 py-3 text-right">Holiday accrued / remaining</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {locations.map(({ id, name, summary }) => <tr key={id}>
              <th scope="row" className="px-4 py-3 font-medium"><Link className="text-slate-800 underline underline-offset-2 hover:underline" href={`/hr?view=people&location=${id}`}>{name}</Link></th>
              <td data-label="Late shifts / min" className="px-4 py-3 text-right tabular-nums">{summary.weeklyTotals.lateShifts} / {summary.weeklyTotals.lateMinutes}</td>
              <td data-label="Sick days (P / U)" className="px-4 py-3 text-right tabular-nums">{summary.weeklyTotals.paid} / {summary.weeklyTotals.unpaid}</td>
              <td data-label="Sick days YTD (P / U)" className="px-4 py-3 text-right tabular-nums">{summary.annualTotals.paid} / {summary.annualTotals.unpaid}</td>
              <td data-label="Absence rate" className="px-4 py-3 text-right tabular-nums">{percentage(summary.absenceRate)}<span className="block text-xs text-slate-500">{summary.rosterCovered}/{summary.rosterExpected} rosters</span></td>
              <td data-label="Average service" className="px-4 py-3 text-right tabular-nums">{tenure(summary)}<span className="block text-xs text-slate-500">{summary.tenureCovered}/{summary.active} dated</span></td>
              <td data-label="Fully compliant" className="px-4 py-3 text-right tabular-nums">{percentage(summary.active ? summary.compliant / summary.active * 100 : null)}<span className="block text-xs text-slate-500">{summary.compliant}/{summary.active} staff</span></td>
              <td data-label="Holiday accrued / remaining" className="px-4 py-3 text-right tabular-nums">{holiday(summary, 'holidayAccrued')} / {holiday(summary, 'holidayRemaining')}<span className="block text-xs text-slate-500">{summary.holidayCovered}/{summary.active} balances</span></td>
            </tr>)}
          </tbody>
        </table>
      </div>
      <div className="space-y-2 border-t border-slate-100 px-4 py-3 text-xs leading-relaxed text-slate-500">
        <p>Attendance figures reflect recorded verified lates and confirmed paid/unpaid sickness only, allocated by recorded home store. Zero recorded events can reflect missing reports. Absence rate is confirmed sick hours divided by approved scheduled hours, including hours missed through illness. A dash indicates missing coverage, pending sickness, inconsistent hours or no scheduled hours.</p>
        <p>Average service uses known start dates. Compliance requires current core records (employment contract, handbook, identity, fitness to work, HACCP Level 2 and allergens), plus applicable recorded requirements and permissions. Explicit exemptions count as satisfied. Holiday totals show recorded approved balances for active staff at the displayed payroll cutoff, including partial coverage.</p>
        {director && <Link className="font-semibold text-slate-800 underline underline-offset-2 hover:underline" href="/hr/workforce-inputs">Enter or correct approved roster and holiday figures</Link>}
      </div>
    </details>
  </section>;
}

function shortDate(date: string) {
  return date.split('-').reverse().join('/');
}

function percentage(value: number | null) {
  return value === null ? '—' : `${value.toFixed(1)}%`;
}

function tenure(summary: WorkforceSummary) {
  return summary.averageTenureDays === null ? '—' : `${(summary.averageTenureDays / 365.2425).toFixed(1)} yr`;
}

function holiday(summary: WorkforceSummary, key: 'holidayAccrued' | 'holidayRemaining') {
  return summary.holidayCovered ? `${summary[key].toFixed(2)} h` : '—';
}

function Metric({ label, value, detail, href }: { label: string; value: string; detail: string; href?: string }) {
  const contents = <>
    <p className="text-sm font-medium text-slate-600">{label}</p>
    <p className="mt-2 text-xl sm:text-2xl font-semibold tabular-nums tracking-tight text-slate-950">{value}</p>
    <p className="mt-1 text-xs leading-relaxed text-slate-500">{detail}</p>
  </>;
  const style = 'workspace-card min-w-0 p-3 sm:p-4';
  return href ? <Link className={style + ' hover:border-violet-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-600'} href={href}>{contents}</Link> :
    <div className={style}>{contents}</div>;
}

