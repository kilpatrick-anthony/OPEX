'use client';

import { useCompany } from '@/components/Workspace';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useCurrentUser } from '@/lib/userContext';
import { OakerNavbar } from '@/components/OakerNavbar';
import { Dialog } from '@/components/ui/dialog';
import { age, kinds, priorities, statuses, transitions, type Action, type Plan, type Status } from '@/lib/actionPlan';
import { compressPhoto, discardPhotos } from '@/lib/photoUpload';
import { photoId } from '@/lib/oakerPhotos';

const input = 'mt-1 block min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-base font-normal text-slate-900 focus:border-purple-500 focus:outline-none focus:ring-2 focus:ring-purple-100';
const primary = 'min-h-11 rounded-xl bg-[#572272] px-5 py-2 text-sm font-semibold text-white hover:bg-purple-900 disabled:opacity-50';
const secondary = 'min-h-11 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50';
const colors = {
  open: 'bg-slate-100 text-slate-700',
  progress: 'bg-sky-50 text-sky-800',
  investment: 'bg-amber-50 text-amber-800',
  review: 'bg-purple-100 text-purple-900',
  resolved: 'bg-emerald-50 text-emerald-800',
};
const filters = ['Outstanding', '14+ days', '28+ days', 'Capex', 'Awaiting review', 'Resolved'] as const;
type Filter = typeof filters[number];

function matches(a: Action, filter: Filter) {
  if (filter === 'Resolved') return !!a.resolved;
  if (a.resolved) return false;
  switch (filter) {
    case '14+ days': return age(a) >= 14;
    case '28+ days': return age(a) >= 28;
    case 'Capex': return a.kind === 'capex';
    case 'Awaiting review': return a.status === 'review';
    default: return true;
  }
}

function date(value: string) {
  return new Date(value).toLocaleDateString('en-IE', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Dublin' });
}

function Summary({ actions }: { actions: Action[] }) {
  const done = actions.filter(a => a.resolved);
  const rate = actions.length ? Math.round(100 * done.length / actions.length) : 0;
  return (
    <div className="mt-3">
      <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
        <div className="h-full rounded-full bg-emerald-500" style={{ width: rate + '%' }} />
      </div>
      <p className="mt-2 text-xs text-slate-600">
        {actions.length ? `${rate}% complete · ${done.length} of ${actions.length} resolved` : 'No actions yet'}
        {done.length > 0 && ` · ${(done.reduce((sum, a) => sum + (Date.parse(a.resolved!) - Date.parse(a.created)), 0) / done.length / 86400000).toFixed(1)} days on average`}
      </p>
    </div>
  );
}

export default function ActionPlans() {
  const company = useCompany();
  const [plan, setPlan] = useState<Plan>();
  const [store, setStore] = useState(0);
  const [filter, setFilter] = useState<Filter>('Outstanding');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<Action | 'new'>();
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  async function load(initial = false) {
    setError('');
    try {
      const response = await fetch('/api/oaker/actions', { cache: 'no-store' });
      if (!response.ok) throw new Error();
      const data: Plan = await response.json();
      setPlan(data);
      if (initial) {
        const requested = Number(new URLSearchParams(location.search).get('store'));
        setStore(data.stores.find(s => s.id === requested)?.id ?? (data.stores.length === 1 ? data.stores[0].id : 0));
      }
    } catch {
      setError('Could not load action plans. Check your connection and account access.');
    }
  }
  useEffect(() => { void load(true); }, []);

  function changeStore(id: number) {
    setStore(id);
    setSearch('');
    setFilter('Outstanding');
    window.history.replaceState(null, '', id ? '?store=' + id : location.pathname);
  }

  const stores = plan?.stores ?? [];
  const name = (id: number) => stores.find(s => s.id === id)?.name ?? 'All stores';
  const actions = (plan?.actions ?? []).filter(a => !store || a.store === store);
  const pendingReviews = actions.filter(a => a.status === 'review').length;
  const visible = actions.filter(a => matches(a, filter) &&
    [a.title, a.owner, name(a.store), a.kind, '#' + a.id, statuses[a.status]].join(' ').toLowerCase().includes(search.toLowerCase().trim()));

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <OakerNavbar />
      <main className="container inspections space-y-5 pb-12">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[.18em] text-purple-800">{company.oaker}</p>
            <h1 className="mt-1 text-3xl font-bold tracking-tight">Action Plans</h1>
          </div>
          <div className="flex w-full flex-wrap items-end gap-2 sm:w-auto">
            <label className="grow text-sm font-medium">Store
              <select className={input} value={store} onChange={e => changeStore(Number(e.target.value))}>
                {stores.length !== 1 && <option value="0">All stores</option>}
                {stores.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </label>
            {plan?.reviewer && stores.length > 0 && <button className={primary} onClick={() => setSelected('new')}>+ Add action</button>}
          </div>
        </div>
        {error && <div role="alert" className="text-rose-700">{error} <button className={secondary} onClick={() => load(true)}>Retry</button></div>}
        {message && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{message}</p>}
        {!plan && !error && <p>Loading action plans…</p>}
        {plan && !stores.length && <p>No active store is assigned to this account. Contact a director for access.</p>}
        {plan && stores.length > 0 && <>
          {plan.reviewer && pendingReviews > 0 && filter !== 'Awaiting review' && (
            <button className="flex w-full flex-wrap items-center justify-between gap-2 rounded-2xl border border-purple-300 bg-purple-50 p-4 text-left text-purple-950 hover:bg-purple-100"
              onClick={() => {
                setFilter('Awaiting review');
                setSearch('');
                requestAnimationFrame(() => document.getElementById('action-list')?.scrollIntoView({ block: 'start' }));
              }}>
              <span className="font-semibold">{pendingReviews} {pendingReviews === 1 ? 'action needs' : 'actions need'} your review</span>
              <span className={primary + ' inline-flex items-center'}>Review submissions →</span>
            </button>
          )}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {filters.map(f => (
              <button key={f} aria-pressed={f === filter} onClick={() => setFilter(f)}
                className={`rounded-2xl border p-4 text-left transition ${f === filter ? 'border-[#502168] bg-[#502168] text-white shadow-md' : 'border-slate-200 bg-white hover:border-purple-300'}`}>
                <span className="block text-sm font-medium">{f}</span>
                <span className={`mt-1 block text-3xl font-bold tabular-nums ${f === filter ? '' : f === '28+ days' ? 'text-rose-700' : f === '14+ days' ? 'text-amber-700' : ''}`}>{actions.filter(a => matches(a, f)).length}</span>
              </button>
            ))}
          </div>
          {!store && plan.reviewer && (
            <details className="rounded-2xl border border-slate-200 bg-white p-4">
              <summary className="cursor-pointer font-semibold">Completion and resolution time by store</summary>
              <div className="mt-4 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                {stores.map(s => <button key={s.id} onClick={() => changeStore(s.id)} className="rounded-xl border p-4 text-left hover:border-purple-400">
                  <strong>{s.name} →</strong><Summary actions={actions.filter(a => a.store === s.id)} />
                </button>)}
              </div>
            </details>
          )}
          <section id="action-list" className="scroll-mt-28 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 p-5">
              <div className="min-w-0">
                <h2 className="text-xl font-semibold">{name(store)} · {filter}</h2>
                <Summary actions={actions} />
              </div>
              <input aria-label="Search actions" type="search" className={input + ' sm:max-w-xs'} value={search} onChange={e => setSearch(e.target.value)} placeholder="Search actions or owners" />
            </div>
            {visible.length === 0 && <p className="border-t px-5 py-10 text-center text-slate-500">No actions match this view.</p>}
            {visible.map(a => (
              <button key={a.id} className="grid w-full gap-3 border-t border-slate-100 p-5 text-left hover:bg-purple-50/40 md:grid-cols-[1fr_12rem_9rem] md:items-center" onClick={() => setSelected(a)}>
                <div className="min-w-0">
                  <div className="flex flex-wrap gap-2 text-xs font-semibold text-slate-500">
                    <span>#{a.id} · {name(a.store)}</span>
                    <span className={a.kind === 'capex' ? 'text-amber-700' : a.kind === 'no' ? 'text-rose-700' : 'text-sky-700'}>{kinds[a.kind]}</span>
                    {a.failures > 1 && <span className="text-rose-700">Repeat failure · {a.failures} checks</span>}
                  </div>
                  <p className="my-1 break-words font-semibold">{a.title}</p>
                  <p className="break-words text-sm text-slate-500">{a.owner || 'Unassigned'} · {a.priority} priority{a.target && ' · Target ' + date(a.target)}</p>
                </div>
                {plan.reviewer && a.status === 'review' ? (
                  <span className={primary + ' inline-flex w-fit items-center'}>Review action →</span>
                ) : (
                  <span className={`w-fit rounded-xl px-3 py-1 text-xs font-semibold ${colors[a.status]}`}>{statuses[a.status]}</span>
                )}
                <div className={`text-sm font-semibold md:text-right ${!a.resolved && age(a) >= 28 ? 'text-rose-700' : !a.resolved && age(a) >= 14 ? 'text-amber-700' : 'text-slate-600'}`}>
                  {a.resolved ? date(a.resolved) : age(a) === 0 ? 'Opened today' : age(a) + (age(a) === 1 ? ' day open' : ' days open')}
                  {!a.resolved && age(a) >= 14 && <span className="block text-xs">{age(a) >= 28 ? 'Final warning due' : 'Overdue'}</span>}
                </div>
              </button>
            ))}
          </section>
          <p className="text-sm text-slate-500">Unresolved actions trigger a reminder after 14 days and a final warning after 28 days, including while awaiting review or investment approval.</p>
        </>}
      </main>
      {selected && plan && <ActionDialog plan={plan} action={selected === 'new' ? undefined : selected} store={store}
        close={() => { setSelected(undefined); void load(); }}
        deleted={id => {
          setSelected(undefined);
          setPlan({ ...plan, actions: plan.actions.filter(a => a.id !== id) });
          setMessage(`Action #${id} deleted.`);
          void load();
        }}
        saved={(id, locationId, nextStatus) => {
          setSelected(undefined);
          if (filter !== 'Awaiting review' || selected === 'new') {
            changeStore(locationId);
            setFilter(nextStatus === 'resolved' ? 'Resolved' : 'Outstanding');
          }
          setMessage(`Action #${id} saved · ${statuses[nextStatus]}`);
          void load();
        }} />}
    </div>
  );
}

function ActionDialog({ action, plan, store, close, saved, deleted }: {
  action?: Action; plan: Plan; store: number; close: () => void;
  deleted: (id: number) => void;
  saved: (id: number, store: number, status: Status) => void;
}) {
  const [locationId, setLocationId] = useState(action?.store ?? store);
  const [status, setStatus] = useState<Status>(action?.status ?? 'open');
  const [photos, setPhotos] = useState<string[]>([]);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [dirty, setDirty] = useState(false);
  const choices = action ? transitions(action, plan.reviewer) : [];
  const reviewing = action?.status === 'review' && plan.reviewer;
  const returning = reviewing && status === 'progress';
  const saveLabel = !action ? 'Create action' : returning ? 'Return for follow-up'
    : status === 'resolved' ? 'Approve resolution' : status === action.status ? 'Save update'
    : status === 'review' ? 'Submit for review' : status === 'progress' ? 'Mark in progress' : 'Save update';
  const storeName = plan.stores.find(s => s.id === locationId)?.name;

  function cancel() {
    if (busy || (dirty && !window.confirm('Discard your unsaved changes?'))) return;
    discardPhotos(photos);
    close();
  }

  async function upload(files: File[]) {
    setError('');
    if (files.length + photos.length > 4 || files.some(f => f.size > 10 * 1024 * 1024)) {
      setError('Choose up to four photos per update, no more than 10 MB each.');
      return;
    }
    try {
      for (const [index, file] of files.entries()) {
        setBusy(`Uploading ${index + 1} of ${files.length}…`);
        const res = await fetch('/api/oaker/photos', { method: 'POST', body: await compressPhoto(file) });
        const data = await res.json();
        if (!res.ok || !photoId(data.url)) throw new Error(data.error || 'Upload failed.');
        setPhotos(previous => [...previous, data.url]);
      }
    } catch {
      setError('Upload interrupted. Check the previews and reselect any missing photos.');
    } finally {
      setBusy('');
    }
  }

  async function deleteAction() {
    if (!action || !plan.canDelete || busy) return;
    const { id, store, revision } = action;
    if (!window.confirm(
      `Permanently delete action #${id} for ${storeName}?\n\n${action.title}\n\n` +
      'This removes its history and follow-up photos and stops future reminders. Original inspection records stay intact. This cannot be undone.'
    )) return;

    setBusy('Deleting…');
    setError('');
    try {
      const response = await fetch('/api/oaker/actions', {
        method: 'DELETE', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, store, revision }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not delete action.');
      discardPhotos(photos);
      deleted(id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete action.');
      setBusy('');
    }
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const fields = new FormData(e.currentTarget);
    setBusy('Saving…');
    setError('');
    try {
      const response = await fetch('/api/oaker/actions', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: action?.id, revision: action?.revision, store: locationId, status, photos,
          title: fields.get('title'), text: fields.get('text'), priority: fields.get('priority'),
          owner: fields.get('owner'), target: fields.get('target') || null,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not save action.');
      saved(result.id, locationId, status);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save action.');
      setBusy('');
    }
  }

  const { user } = useCurrentUser();
  const canOpenHr = user?.role === 'super_admin' || user?.portalAccess.includes('hr');
  return (
    <Dialog open title={action ? `Action #${action.id} · ${storeName}` : 'Add an ad hoc action'}
      description={action ? `${kinds[action.kind]} · ${statuses[action.status]} · Opened ${date(action.created)}` : 'Record an issue outside a check.'}
      onClose={cancel} className="max-w-2xl">
      <form onSubmit={submit} onChange={() => setDirty(true)} className="space-y-3 text-sm font-medium">
        <fieldset disabled={!!busy} className="min-w-0 space-y-3">
          {action && <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="min-w-0 flex-1 basis-44 text-lg font-semibold">{action.title}</h2>
              {canOpenHr && <Link href={`/hr/skills?finding=${action.id}`} className="text-sm font-semibold text-violet-800 underline">Assign HR coaching</Link>}
              {plan.canDelete && <button type="button" onClick={deleteAction}
                className="min-h-11 rounded-xl border border-rose-200 px-3 font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50">
                Delete action
              </button>}
            </div>
            {action.resolved && error && <p role="alert" className="text-rose-700">{error}</p>}
            {reviewing ? (
              <div className="space-y-3 rounded-2xl border border-purple-300 bg-purple-50 p-3">
                <h3 className="text-lg font-bold text-purple-950">Review submission</h3>
                <p className="text-purple-900">Check the evidence below, then choose a decision and confirm it at the bottom.</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {(['resolved', 'progress'] as const).map(choice => (
                    <button key={choice} type="button" aria-pressed={status === choice}
                      onClick={() => {
                        setDirty(true);
                        setStatus(status === choice ? 'review' : choice);
                      }}
                      className={`min-h-12 rounded-xl border-2 px-2 py-2 text-base font-semibold focus-visible:ring-2 focus-visible:ring-purple-500 ${choice === 'resolved'
                        ? status === choice ? 'border-emerald-700 bg-emerald-700 text-white' : 'border-emerald-600 bg-white text-emerald-800'
                        : status === choice ? 'border-amber-700 bg-amber-700 text-white' : 'border-amber-600 bg-white text-amber-900'}`}>
                      {choice === 'resolved' ? 'Approve resolution' : 'Return for follow-up'}
                    </button>
                  ))}
                </div>
                <label className="block font-semibold">Reviewer feedback {returning ? '(required)' : '(optional)'}
                  <textarea name="text" className={input} rows={2} maxLength={4000} required={returning}
                    placeholder={returning ? 'What still needs to be done?' : 'Add a note for the store'} />
                </label>
              </div>
            ) : choices.length > 0 && (
              <div className="rounded-2xl border border-purple-300 bg-purple-50 p-3">
                <label htmlFor="action-step" className="block text-lg font-bold text-purple-950">Next step</label>
                <select id="action-step" value={status} onChange={e => setStatus(e.target.value as Status)}
                  className="mt-2 min-h-14 w-full rounded-xl border-2 border-purple-600 bg-white px-3 text-base font-semibold text-purple-950 shadow-sm focus:outline-none focus:ring-4 focus:ring-purple-200 sm:text-lg">
                  <option value={action.status}>{statuses[action.status]}</option>
                  {choices.map(choice => <option key={choice} value={choice}>
                    {choice === 'review' ? 'Submit for review' : statuses[choice]}
                  </option>)}
                </select>
                <p className="mt-2 text-purple-900">{status === 'review' ? 'Describe the fix or add a photo before submitting.'
                  : action.status === 'open' && status === 'open' ? 'Choose In progress when work begins.' : 'Save below to update this action.'}</p>
              </div>
            )}
            {action.failures > 1 && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Failed in {action.failures} checks. Reminders follow the first failure date.</p>}
            <h3 className="text-sm font-semibold">Activity · newest first</h3>
            <ol className="space-y-2">
              {action.history.slice().reverse().map((entry, index) => (
                <li key={index} className="space-y-1 rounded-xl bg-slate-50 p-3 text-sm">
                  <p className="font-semibold text-purple-900">{entry.label}{entry.inspection && ` · ${entry.mode === 'express' ? 'Express' : 'Full'} check #${entry.inspection}`}</p>
                  <p className="text-xs text-slate-600">{entry.by} · {new Date(entry.at).toLocaleString('en-IE', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Dublin' })}</p>
                  {entry.section && <p>{entry.section} · {entry.standard}</p>}
                  {entry.text && <p className="whitespace-pre-wrap">{entry.text}</p>}
                  {entry.photos.length > 0 && <div className="flex flex-wrap gap-2 pt-1">
                    {entry.photos.map((url, i) => (
                      <a key={url} href={url} target="_blank" rel="noreferrer"><img className="h-20 w-20 rounded-lg object-cover" loading="lazy" src={url} alt={`Evidence ${i + 1} from ${entry.by}`} /></a>
                    ))}
                  </div>}
                </li>
              ))}
            </ol>
          </div>}
          {!action?.resolved && <>
            {!action && <>
              <label className="block">Store
                <select className={input} required value={locationId || ''} onChange={e => setLocationId(Number(e.target.value))}>
                  <option value="">Choose a store</option>
                  {plan.stores.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </label>
              <label className="block">Action title<input required className={input} name="title" maxLength={500} placeholder="What needs to change?" /></label>
            </>}
            <label className="block">Responsible person<input name="owner" defaultValue={action?.owner} className={input} placeholder="Name or role" maxLength={120} /></label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label>Priority<select name="priority" className={input} defaultValue={action?.priority ?? 'Normal'}>
                {priorities.map(p => <option key={p}>{p}</option>)}
              </select></label>
              <label>Target date<input type="date" className={input} name="target" defaultValue={action?.target ?? ''} /></label>
            </div>
            {!reviewing && <label className="block">{action ? 'Progress update' : 'Description'}
              <textarea name="text" className={input} rows={3} maxLength={4000}
                required={status === 'review' && action?.status !== 'review' && !photos.length} />
            </label>}
            <label className="block">Photo evidence · {photos.length}/4
              <input type="file" accept="image/*" multiple disabled={photos.length >= 4} className="mt-2 block w-full text-sm file:rounded-xl file:border-0 file:bg-purple-50 file:p-3 file:text-purple-900"
                onChange={e => { const files = Array.from(e.target.files ?? []); e.target.value = ''; void upload(files); }} />
            </label>
            <div className="flex flex-wrap gap-3">
              {photos.map((url, i) => <button type="button" key={url} className="text-xs text-rose-700" onClick={() => {
                discardPhotos([url]); setPhotos(photos.filter(p => p !== url));
              }}><img src={url} alt={`Evidence ${i + 1}`} className="mb-1 h-16 w-16 rounded-lg object-cover" />Remove</button>)}
            </div>
          </>}
        </fieldset>
        {!action?.resolved && <div className="sticky bottom-0 space-y-2 border-t bg-white pt-3">
          {error && <p role="alert" className="text-rose-700">{error}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className={secondary} disabled={!!busy} onClick={cancel}>Cancel</button>
            <button className={primary} disabled={!!busy}>{busy || (reviewing && status !== 'review' ? returning ? 'Confirm return' : 'Confirm approval' : saveLabel)}</button>
          </div>
        </div>}
      </form>
    </Dialog>
  );
}
