'use client';

import { useCompany } from '@/components/Workspace';

import { useEffect, useMemo, useState } from 'react';
import { format, startOfWeek, startOfMonth, subMonths, startOfQuarter, startOfYear, endOfDay, endOfMonth } from 'date-fns';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Table, TableHeader, TableRow, TableCell } from '@/components/ui/table';
import { Navbar } from '@/components/Navbar';
import { DateRangePicker, type DateRange } from '@/components/ui/date-range-picker';
import { formatCurrency, getApiErrorMessage, readJsonSafely } from '@/lib/utils';

const PERIOD_OPTIONS = [
  { label: 'Week', value: 'week' },
  { label: 'This Month', value: 'month' },
  { label: 'Last Month', value: 'last-month' },
  { label: 'Quarter', value: 'quarter' },
  { label: 'Year', value: 'year' },
] as const;

type Period = (typeof PERIOD_OPTIONS)[number]['value'];

type StoreRow = { id: number; name: string; budget: number };
type UserRow  = { id: number; name: string; title: string | null; budget: number };

type RequestRow = {
  id: number;
  userId: number;
  amount: number;
  status: 'pending' | 'approved' | 'rejected' | 'queried';
  category: string;
  description: string;
  storeName: string;
  requesterName: string;
  createdAt: string;
  dateOnReceipt?: string | null;
  reimbursable?: boolean;
};

const ENTITY_PALETTE = ['#0ea5e9', '#10b981', '#f59e0b', '#7c3aed', '#ef4444', '#0284c7'];

function getPeriodRange(period: Period): { from: Date; to: Date } {
  const now = new Date();
  switch (period) {
    case 'week': {
      const from = startOfWeek(now, { weekStartsOn: 1 });
      return { from, to: now };
    }
    case 'month':
      return { from: startOfMonth(now), to: now };
    case 'last-month': {
      const lm = subMonths(now, 1);
      return { from: startOfMonth(lm), to: endOfMonth(lm) };
    }
    case 'quarter':
      return { from: startOfQuarter(now), to: now };
    case 'year':
      return { from: startOfYear(now), to: now };
  }
}

function receiptDate(row: RequestRow) {
  const date = new Date(row.dateOnReceipt?.slice(0, 10) + 'T00:00:00');
  return Number.isNaN(date.getTime()) ? '—' : format(date, 'd MMM yyyy');
}

function printPayrollReport(groups: PayrollGroup[], dateFrom: Date, dateTo: Date, title: string, warning: string) {
  const w = window.open('', '_blank', 'width=900,height=700');
  if (!w) return;
  const dateLabel = `${format(dateFrom, 'd MMM yyyy')} – ${format(dateTo, 'd MMM yyyy')}`;
  const fmt = (v: number) => new Intl.NumberFormat('en-IE',{style:'currency',currency:'EUR'}).format(v);
  function escapeText(value: string) {
    const node = document.createElement('span');
    node.textContent = value;
    return node.innerHTML;
  }
  const rows = groups.map((g) => `
    <div style="page-break-inside:avoid;margin-bottom:32px">
      <div style="display:flex;align-items:center;justify-content:space-between;border-bottom:2px solid #0ea5e9;padding-bottom:8px;margin-bottom:12px">
        <div>
          <span style="font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:#64748b">${g.type === 'store' ? 'Store' : 'Field Team'}</span>
          <h2 style="margin:2px 0 0;font-size:18px;color:#0f172a">${escapeText(g.name)}</h2>
        </div>
        <div style="text-align:right">
          <span style="font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:#64748b">Total for Reimbursement</span>
          <p style="margin:2px 0 0;font-size:20px;font-weight:700;color:#10b981">${fmt(g.total)}</p>
        </div>
      </div>
      ${g.reimbursable.length === 0 ? '<p style="color:#94a3b8;font-size:13px">No reimbursable expenses in this period.</p>' : `
      <table style="width:100%;border-collapse:collapse;font-size:13px">
        <thead><tr style="background:#f8fafc">
          <th style="padding:8px;text-align:left;border-bottom:1px solid #e2e8f0">Submitted</th>
          <th style="padding:8px;text-align:left">Receipt date</th>
          <th style="padding:8px;text-align:left;border-bottom:1px solid #e2e8f0">Category</th>
          <th style="padding:8px;text-align:left;border-bottom:1px solid #e2e8f0">Description</th>
          <th style="padding:8px;text-align:right;border-bottom:1px solid #e2e8f0">Amount</th>
        </tr></thead>
        <tbody>
          ${g.reimbursable.map((r, i) => `<tr style="background:${i%2===0?'#fff':'#f8fafc'}">
            <td style="padding:8px;border-bottom:1px solid #f1f5f9;white-space:nowrap">${format(new Date(r.createdAt),'d MMM yyyy')}</td>
            <td style="padding:8px">${receiptDate(r)}</td>
            <td style="padding:8px;border-bottom:1px solid #f1f5f9">${escapeText(r.category)}</td>
            <td style="padding:8px;border-bottom:1px solid #f1f5f9;color:#475569">${escapeText(r.description)}</td>
            <td style="padding:8px;border-bottom:1px solid #f1f5f9;text-align:right;font-weight:600">${fmt(r.amount)}</td>
          </tr>`).join('')}
          <tr style="background:#f0fdf4;font-weight:700">
            <td colspan="4" style="padding:8px;border-top:2px solid #10b981">Total for Reimbursement</td>
            <td style="padding:8px;border-top:2px solid #10b981;text-align:right;color:#10b981">${fmt(g.total)}</td>
          </tr>
        </tbody>
      </table>`}
      ${g.excluded.length > 0 ? `
      <p style="margin:16px 0 6px;font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:#94a3b8">Excluded from reimbursement (${g.excluded.length} item${g.excluded.length > 1 ? 's' : ''} — paid via card or other method)</p>
      <table style="width:100%;border-collapse:collapse;font-size:12px;opacity:0.6">
        <tbody>
          ${g.excluded.map((r) => `<tr>
            <td style="padding:5px 8px;color:#94a3b8;white-space:nowrap">${format(new Date(r.createdAt),'d MMM yyyy')}</td>
            <td style="padding:8px">${receiptDate(r)}</td>
            <td style="padding:5px 8px;color:#94a3b8">${escapeText(r.category)}</td>
            <td style="padding:5px 8px;color:#94a3b8">${escapeText(r.description)}</td>
            <td style="padding:5px 8px;color:#94a3b8;text-align:right;text-decoration:line-through">${fmt(r.amount)}</td>
          </tr>`).join('')}
        </tbody>
      </table>` : ''}
    </div>`).join('');
  w.document.write(`<!DOCTYPE html><html><head><title>Expenses — ${dateLabel}</title>
    <style>*{box-sizing:border-box}body{font-family:system-ui,sans-serif;color:#0f172a;padding:40px;max-width:860px;margin:0 auto}h1{font-size:22px;margin:0}@media print{body{padding:20px}}</style>
    </head><body>
    <div style="display:flex;align-items:flex-start;justify-content:space-between;margin-bottom:32px;border-bottom:1px solid #e2e8f0;padding-bottom:20px">
      <div><p style="margin:0;font-size:11px;text-transform:uppercase;letter-spacing:.1em;color:#64748b" id="report-heading"></p>
      <h1>Approved Expenses</h1>
      <p style="margin:4px 0 0;font-size:13px;color:#64748b">${dateLabel}</p></div>
      <p style="margin:0;font-size:11px;color:#94a3b8">Printed ${format(new Date(),'d MMM yyyy, HH:mm')}</p>
    </div>
    ${rows}
    </body></html>`);
  w.document.close();
  const heading = w.document.getElementById('report-heading');
  if (heading) heading.textContent = title;
  w.focus();
  if (warning) {
    const alert = w.document.createElement('p');
    alert.textContent = warning;
    alert.style.color = '#9a3412';
    w.document.body.prepend(alert);
  }
  w.print();
}

type PayrollGroup = {
  key: string;
  name: string;
  type: 'store' | 'employee';
  approved: RequestRow[];
  reimbursable: RequestRow[];
  excluded: RequestRow[];
  total: number;
  color: string;
};

export default function ReportsPage() {
  const company = useCompany();
  const [filter, setFilter] = useState('');
  const matches = (entry: StoreRow | UserRow) => entry.name.toLowerCase().includes(filter.trim().toLowerCase());
  const [period, setPeriod] = useState<Period>('month');
  const [dateRange, setDateRange] = useState<DateRange | undefined>();
  const [selectedEntityKeys, setSelectedEntityKeys] = useState<string[]>([]);

  const [stores, setStores]       = useState<StoreRow[]>([]);
  const [fieldUsers, setFieldUsers] = useState<UserRow[]>([]);
  const [requests, setRequests]   = useState<RequestRow[]>([]);
  const [loading, setLoading]     = useState(true);
  const [error, setError]         = useState('');

  // Load payroll report data.

  async function loadData() {
    setLoading(true);
    setError('');
    try {
      const [reqRes, storesRes, usersRes] = await Promise.all([
        fetch('/api/requests', { cache: 'no-store' }),
        fetch('/api/stores',   { cache: 'no-store' }),
        fetch('/api/users',    { cache: 'no-store' }),
      ]);

      const reqPayload    = await readJsonSafely(reqRes);
      const storesPayload = await readJsonSafely(storesRes);
      const usersPayload  = await readJsonSafely(usersRes);

      if (!reqRes.ok)   throw new Error(getApiErrorMessage(reqRes,   reqPayload,   'Failed to load requests'));

      setRequests(Array.isArray((reqPayload as any)?.requests) ? (reqPayload as any).requests as RequestRow[] : []);
      setStores(Array.isArray(storesPayload) ? storesPayload as StoreRow[] : []);
      setFieldUsers(Array.isArray(usersPayload) ? usersPayload as UserRow[] : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load report data');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { loadData(); }, [period]);

  // ── Entity selector ────────────────────────────────────────────────────

  function toggleEntity(key: string) {
    setSelectedEntityKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  }

  // ── Effective date range ───────────────────────────────────────────────

  const { from: effectiveFrom, to: effectiveTo } = useMemo(() => {
    if (dateRange?.from) return { from: dateRange.from, to: dateRange.to ? endOfDay(dateRange.to) : new Date() };
    return getPeriodRange(period);
  }, [period, dateRange]);

  // ── Requests filtered by effective date range ──────────────────────────

  const dateFilteredRequests = useMemo(() => {
    return requests.filter((r) => {
      const d = new Date(r.createdAt);
      return d >= effectiveFrom && d <= effectiveTo;
    });
  }, [requests, effectiveFrom, effectiveTo]);

  // ── Payroll groups (entity + date filtered, approved only) ──────────────

  const payrollGroups = useMemo<PayrollGroup[]>(() => {
    if (selectedEntityKeys.length === 0) return [];
    return selectedEntityKeys.map((key, idx) => {
      const [type, idStr] = key.split(':');
      const id = Number(idStr);
      let name = '';
      let entityRequests: RequestRow[] = [];
      if (type === 'store') {
        const store = stores.find((s) => s.id === id);
        name = store?.name ?? 'Unknown';
        entityRequests = dateFilteredRequests.filter((r) => r.storeName === (store?.name ?? ''));
      } else {
        const user = fieldUsers.find((u) => u.id === id);
        name = user?.name ?? 'Unknown';
        entityRequests = dateFilteredRequests.filter((r) => r.userId === id);
      }
      const approved = entityRequests.filter((r) => r.status === 'approved');
      const reimbursable = approved.filter((r) => r.reimbursable !== false);
      const excluded = approved.filter((r) => r.reimbursable === false);
      const total    = reimbursable.reduce((s, r) => s + r.amount, 0);
      return { key, name, type: type as 'store' | 'employee', approved, reimbursable, excluded, total, color: ENTITY_PALETTE[idx % ENTITY_PALETTE.length] };
    });
  }, [selectedEntityKeys, dateFilteredRequests, stores, fieldUsers]);

  // ── Render ─────────────────────────────────────────────────────────────

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50"><Navbar />
        <main className="finance container py-10 text-sm text-slate-500">Loading report data...</main>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-slate-50"><Navbar />
        <main className="finance container py-10">
          <p className="text-sm text-rose-600">{error || 'Failed to load reports.'}</p>
          <Button className="mt-4" onClick={loadData}>Retry</Button>
        </main>
      </div>
    );
  }

  const seen = new Set<number>();
  const duplicateIds = new Set<number>();
  for (const group of payrollGroups) {
    for (const row of group.reimbursable) {
      if (seen.has(row.id)) duplicateIds.add(row.id);
      seen.add(row.id);
    }
  }
  const warning = duplicateIds.size
    ? 'Reimbursement counted twice. Check request ' + Array.from(duplicateIds, id => '#' + id).join(', ') + ' and remove overlapping selections.'
    : '';
  const hasPayroll = payrollGroups.length > 0;
  const payrollDateLabel = `${format(effectiveFrom, 'd MMM yyyy')} – ${format(effectiveTo, 'd MMM yyyy')}`;

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar />
      <main className="finance container py-10">

        <p className="text-sm font-medium text-slate-600">{company.opex}</p>
        <h1 className="mt-1 text-3xl font-semibold">Approved expenses</h1>
        <p className="mt-2 text-sm text-slate-600">Choose a pay period and recipients to review reimbursements.</p>
        <div className="mt-6">
          <Card>
            {/* Step 1 — Date range */}
            <div className="border-b pb-5 last:border-0">
              <div className="mb-4 flex items-center gap-3">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-sky-600 text-xs font-bold text-white shrink-0">1</span>
                <div>
                  <p className="text-sm font-semibold text-slate-900">Choose a date range</p>
                  <p className="text-xs text-slate-500">Select the pay period you want to run the report for.</p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {PERIOD_OPTIONS.map((opt) => (
                  <button key={opt.value}
                    onClick={() => { setPeriod(opt.value); setDateRange(undefined); }}
                    className={`rounded-full px-4 py-2 text-sm font-medium transition-colors ${!dateRange && opt.value === period ? 'bg-sky-600 text-white shadow-sm' : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'}`}>
                    {opt.label}
                  </button>
                ))}
                <DateRangePicker range={dateRange} onChange={setDateRange} />
              </div>
              <p className="mt-3 text-sm font-medium text-sky-700">
                Selected period · <span className="font-semibold">{payrollDateLabel}</span>
              </p>
            </div>

            {/* Step 2 — Select entities */}
            {(stores.length > 0 || fieldUsers.length > 0) && (
              <div className="border-b pb-5 last:border-0">
                <div className="mb-4 flex items-center gap-3">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-sky-600 text-xs font-bold text-white shrink-0">2</span>
                  <div>
                    <p className="text-sm font-semibold text-slate-900">Select stores and/or team members</p>
                    <p className="text-xs text-slate-500">
                      Click each store or team member you want included. You can select multiple.
                    </p>
                  </div>
                </div>

                <div className="mb-4 flex flex-wrap items-center gap-3">
                  <input type="search" aria-label="Filter stores and people" placeholder="Find a store or person"
                    className="min-h-11 w-full rounded-xl border px-3 sm:w-72"
                    value={filter} onChange={event => setFilter(event.target.value)}/>
                  <span className="text-sm text-slate-600">{selectedEntityKeys.length} selected</span>
                  {selectedEntityKeys.length > 0 && <button type="button" className="text-sm underline"
                    onClick={() => setSelectedEntityKeys([])}>Clear selection</button>}
                </div>
                {!stores.some(matches) && !fieldUsers.some(matches) && <p role="status">No matches found.</p>}
                {stores.some(matches) && (
                  <div className="rounded-xl border border-slate-100 bg-slate-50 p-4">
                    <p className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-500">Stores</p>
                    <div className="flex flex-wrap gap-2">
                      {stores.filter(matches).map((s) => {
                        const key = `store:${s.id}`;
                        const active = selectedEntityKeys.includes(key);
                        const idx    = selectedEntityKeys.indexOf(key);
                        return (
                          <button key={key} aria-pressed={active} type="button" onClick={() => toggleEntity(key)}
                            className={`rounded-full border px-4 py-2 text-sm font-medium transition-all ${active ? 'border-transparent text-white shadow-sm' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50'}`}
                            style={active ? { background: ENTITY_PALETTE[idx % ENTITY_PALETTE.length] } : {}}>
                            {active ? '✓ ' : ''}{s.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
                {fieldUsers.some(matches) && (
                  <div className="rounded-xl border border-slate-100 bg-slate-50 p-4">
                    <p className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-500">Field team</p>
                    <p className="mb-3 text-xs text-slate-400">Select individual team members to see their personal expenses. Do not select a store AND the same person — this will double-count their expenses.</p>
                    <div className="flex flex-wrap gap-2">
                      {fieldUsers.filter(matches).map((u) => {
                        const key = `employee:${u.id}`;
                        const active = selectedEntityKeys.includes(key);
                        const idx    = selectedEntityKeys.indexOf(key);
                        return (
                          <button key={key} aria-pressed={active} type="button" onClick={() => toggleEntity(key)}
                            className={`rounded-full border px-4 py-2 text-sm font-medium transition-all ${active ? 'border-transparent text-white shadow-sm' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50'}`}
                            style={active ? { background: ENTITY_PALETTE[idx % ENTITY_PALETTE.length] } : {}}>
                            {active ? '✓ ' : ''}{u.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Step 3 — Preview */}
            <div className="border-b pb-5 last:border-0">
              <div className="mb-4 flex items-center gap-3">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-sky-600 text-xs font-bold text-white shrink-0">3</span>
                <div>
                  <p className="text-sm font-semibold text-slate-900">Review and print</p>
                  <p className="text-xs text-slate-500">Check the breakdown below, then print or save it at the bottom of this section.</p>
                </div>
              </div>

            {!hasPayroll && (
              <div className="rounded-2xl border-2 border-dashed border-slate-200 py-10 text-center">
                <p className="text-2xl">👆</p>
                <p className="mt-2 text-sm font-medium text-slate-500">Select at least one store or team member in Step 2 to generate a preview.</p>
              </div>
            )}

            {hasPayroll && (
              <div className="space-y-4">
                {warning && <p role="alert" className="rounded-xl bg-amber-50 p-4 text-sm font-medium text-amber-950">
                  {warning}
                </p>}
                <div className="flex flex-wrap gap-3 rounded-xl bg-emerald-50 border border-emerald-100 px-5 py-4">
                  <div className="mr-auto">
                    <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">Total for reimbursement</p>
                    <p className="text-2xl font-bold text-emerald-700">{formatCurrency(payrollGroups.reduce((s, g) => s + g.total, 0))}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-slate-400">Period</p>
                    <p className="text-sm font-semibold text-slate-700">{payrollDateLabel}</p>
                  </div>
                </div>

                {payrollGroups.map((g) => (
              <div key={g.key} className="rounded-2xl border border-slate-100 overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-4" style={{ borderLeft: `4px solid ${g.color}` }}>
                  <div>
                    <span className="text-xs font-semibold uppercase tracking-wider text-slate-400 mr-2">
                      {g.type === 'store' ? 'Store' : 'Field Team'}
                    </span>
                    <span className="font-semibold text-slate-900">{g.name}</span>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-slate-400">For reimbursement</p>
                    <p className="text-lg font-bold text-emerald-600">{formatCurrency(g.total)}</p>
                  </div>
                </div>
                {g.reimbursable.length === 0 && g.excluded.length === 0 ? (
                  <p className="px-5 py-4 text-sm text-slate-400">No approved expenses in this period.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <Table className="expense-list">
                      <TableHeader>
                        <tr>
                          <th className="px-4 py-3 text-left">Submitted</th>
                          <th className="px-4 py-3 text-left">Receipt Date</th>
                          <th className="px-4 py-3 text-left">Category</th>
                          <th className="px-4 py-3 text-left">Description</th>
                          <th className="px-4 py-3 text-right">Amount</th>
                        </tr>
                      </TableHeader>
                      <tbody>
                        {g.reimbursable.map((r) => (
                          <TableRow key={r.id}>
                            <TableCell data-label="Submitted" className="text-sm text-slate-500 whitespace-nowrap">
                              {format(new Date(r.createdAt), 'd MMM yyyy')}
                            </TableCell>
                            <TableCell data-label="Receipt Date">{receiptDate(r)}</TableCell>
                            <TableCell data-label="Category">
                              <span className="rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-medium text-sky-700">{r.category}</span>
                            </TableCell>
                            <TableCell data-label="Description" className="max-w-xs text-sm text-slate-600">{r.description}</TableCell>
                            <TableCell data-label="Amount" className="text-right font-semibold text-slate-900">{formatCurrency(r.amount)}</TableCell>
                          </TableRow>
                        ))}
                        {g.excluded.map((r) => (
                          <TableRow key={r.id} className="opacity-80">
                            <TableCell data-label="Submitted" className="text-sm text-slate-400 whitespace-nowrap line-through">
                              {format(new Date(r.createdAt), 'd MMM yyyy')}
                            </TableCell>
                            <TableCell data-label="Receipt Date">{receiptDate(r)}</TableCell>
                            <TableCell data-label="Category">
                              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-400 line-through">{r.category}</span>
                            </TableCell>
                            <TableCell data-label="Description" className="max-w-xs text-sm text-slate-400 line-through">{r.description}</TableCell>
                            <TableCell data-label="Amount" className="text-right text-sm text-slate-400 line-through">{formatCurrency(r.amount)}</TableCell>
                          </TableRow>
                        ))}
                        <TableRow>
                          <TableCell colSpan={4} className="font-semibold text-slate-700">
                            Total for reimbursement
                            {g.excluded.length > 0 && <span className="ml-2 text-xs font-normal text-slate-400">({g.excluded.length} item{g.excluded.length > 1 ? 's' : ''} excluded)</span>}
                          </TableCell>
                          <TableCell className="text-right font-bold text-emerald-600">{formatCurrency(g.total)}</TableCell>
                        </TableRow>
                      </tbody>
                    </Table>
                  </div>
                )}
              </div>
            ))}
              </div>
            )}
            {hasPayroll && (
              <div className="mt-6 flex justify-end border-t border-slate-100 pt-6">
                <Button
                  type="button"
                  onClick={() => printPayrollReport(payrollGroups, effectiveFrom, effectiveTo, company.name + ' · ' + company.opex, warning)}
                  className="gap-2 bg-sky-600 text-white hover:bg-sky-700"
                >
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6.72 13.829c-.24.03-.48.062-.72.096m.72-.096a42.415 42.415 0 0 1 10.56 0m-10.56 0L6.34 18m10.94-4.171c.24.03.48.062.72.096m-.72-.096L17.66 18m0 0 .229 2.523a1.125 1.125 0 0 1-1.12 1.227H7.231c-.662 0-1.18-.568-1.12-1.227L6.34 18m11.318 0h1.091A2.25 2.25 0 0 0 21 15.75V9.456c0-1.081-.768-2.015-1.837-2.175a48.055 48.055 0 0 0-1.913-.247M6.34 18H5.25A2.25 2.25 0 0 1 3 15.75V9.456c0-1.081.768-2.015 1.837-2.175a48.056 48.056 0 0 1 1.913-.247m10.5 0a48.536 48.536 0 0 0-10.5 0m10.5 0V3.375c0-.621-.504-1.125-1.125-1.125h-8.25c-.621 0-1.125.504-1.125 1.125v3.659M18 10.5h.008v.008H18V10.5Zm-3 0h.008v.008H15V10.5Z" />
                  </svg>
                  Print / Save Report
                </Button>
              </div>
            )}
            </div>
          </Card>
        </div>

      </main>
    </div>
  );
}
