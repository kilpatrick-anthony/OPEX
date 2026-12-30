'use client';

import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Table, TableHeader, TableRow, TableCell } from '@/components/ui/table';
import { Navbar } from '@/components/Navbar';
import { Dialog } from '@/components/ui/dialog';
import { formatCurrency, getApiErrorMessage, readJsonSafely } from '@/lib/utils';
import { parseReceiptList } from '@/lib/receipts';

type RequestStatus = 'pending' | 'approved' | 'rejected' | 'queried';

type ApprovalRequest = {
  id: number;
  storeId: number;
  storeName: string;
  requesterName: string;
  submitterName?: string | null;
  submitterJobRole?: string | null;
  amount: number;
  category: string;
  description: string;
  receipt?: string | null;
  createdAt: string;
  dateOnReceipt?: string | null;
  storeRemainingBudget: number;
  status: RequestStatus;
  queryComment?: string;
  actionedByName?: string | null;
  reimbursable?: boolean;
};

const STATUS_STYLES: Record<RequestStatus, string> = {
  pending: 'bg-amber-50 text-amber-700',
  approved: 'bg-emerald-50 text-emerald-700',
  rejected: 'bg-rose-50 text-rose-700',
  queried: 'bg-sky-50 text-sky-700',
};

export default function ApprovalPage() {
  const [requests, setRequests] = useState<ApprovalRequest[]>([]);
  const [stores, setStores] = useState<Array<{ id: number; name: string }>>([]);
  const [storeFilter, setStoreFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('requires-action');
  const [queryId, setQueryId] = useState<number | null>(null);
  const [queryReason, setQueryReason] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [viewRequest, setViewRequest] = useState<ApprovalRequest | null>(null);
  const [detailReimbursable, setDetailReimbursable] = useState(false);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [bulkConfirm, setBulkConfirm] = useState<'approved' | 'rejected' | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editingAmount, setEditingAmount] = useState(false);
  const [editAmount, setEditAmount] = useState('');
  const [savingAmount, setSavingAmount] = useState(false);

  async function loadStores() {
    const response = await fetch('/api/stores', { cache: 'no-store' });
    if (!response.ok) throw new Error('Failed to load stores');
    const data = await readJsonSafely(response);
    setStores(Array.isArray(data) ? (data as Array<{ id: number; name: string }>) : []);
  }

  async function loadRequests() {
    const params = new URLSearchParams();
    if (statusFilter && statusFilter !== 'requires-action') params.set('status', statusFilter);
    if (storeFilter) params.set('storeId', storeFilter);

    const url = params.toString() ? `/api/requests?${params.toString()}` : '/api/requests';
    const response = await fetch(url, { cache: 'no-store' });
    const payload = await readJsonSafely(response);
    if (!response.ok) throw new Error(getApiErrorMessage(response, payload, 'Failed to load requests'));
    setRequests(Array.isArray((payload as any)?.requests) ? (payload as any).requests : []);
  }

  useEffect(() => {
    let canceled = false;
    async function init() {
      setLoading(true);
      setError('');
      try {
        await Promise.all([loadStores(), loadRequests()]);
        const requestId = Number(new URLSearchParams(window.location.search).get('request'));
        if (Number.isInteger(requestId) && requestId > 0) {
          const response = await fetch(`/api/requests/${requestId}`, { cache: 'no-store' });
          const payload = await readJsonSafely(response);
          if (response.ok) {
            const request = (payload as { request?: ApprovalRequest })?.request;
            if (request) {
              setViewRequest(request);
              setDetailReimbursable(request.reimbursable !== false);
            }
          }
        }
      } catch (err) {
        if (!canceled) setError(err instanceof Error ? err.message : 'Failed to initialize approvals');
      } finally {
        if (!canceled) setLoading(false);
      }
    }
    init();
    return () => {
      canceled = true;
    };
  }, []);

  useEffect(() => {
    loadRequests().catch(() => setError('Failed to refresh requests'));
  }, [statusFilter, storeFilter]);

  const pendingCount = requests.filter((request) => request.status === 'pending').length;
  const approvedCount = requests.filter((request) => request.status === 'approved').length;
  const rejectedCount = requests.filter((request) => request.status === 'rejected').length;
  const queriedCount = requests.filter((request) => request.status === 'queried').length;

  const displayedRequests = statusFilter === 'requires-action'
    ? requests.filter((r) => r.status === 'pending' || r.status === 'queried')
    : requests;

  function openReceiptInNewTab(receipt: string) {
    const [header, data] = receipt.split(',');
    const mime = header.match(/:(.*?);/)?.[1] ?? 'application/octet-stream';
    const binary = atob(data);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const blob = new Blob([bytes], { type: mime });
    const url = URL.createObjectURL(blob);
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  async function openRequest(req: ApprovalRequest) {
    setViewRequest(req);
    setDetailReimbursable(req.reimbursable !== false);
    try {
      const res = await fetch(`/api/requests/${req.id}`, { cache: 'no-store' });
      if (res.ok) {
        const data = (await readJsonSafely(res)) as { request?: ApprovalRequest } | null;
        if (data?.request) {
          setViewRequest(data.request);
          setDetailReimbursable(data.request.reimbursable !== false);
        }
      }
    } catch {
      // Non-critical: dialog is already open with list data
    }
  }


  const actionableInView = displayedRequests.filter((request) => request.status === 'pending' || request.status === 'queried');
  const allViewSelected = actionableInView.length > 0 && actionableInView.every((request) => selected.has(request.id));

  const selectedInView = useMemo(
    () => actionableInView.filter((request) => selected.has(request.id)),
    [actionableInView, selected],
  );

  const selectedTotal = selectedInView.reduce((sum, request) => sum + request.amount, 0);

  function toggleOne(id: number) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAll() {
    if (allViewSelected) {
      setSelected((prev) => {
        const next = new Set(prev);
        actionableInView.forEach((request) => next.delete(request.id));
        return next;
      });
      return;
    }

    setSelected((prev) => {
      const next = new Set(prev);
      actionableInView.forEach((request) => next.add(request.id));
      return next;
    });
  }

  async function performAction(id: number, action: 'approved' | 'rejected' | 'queried', comment?: string) {
    const response = await fetch(`/api/requests/${id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, comment: comment || '' }),
    });
    const payload = await readJsonSafely(response);
    if (!response.ok) throw new Error(getApiErrorMessage(response, payload, 'Failed to apply action'));
  }

  async function handleAction(id: number, action: 'approved' | 'rejected', reimbursable = false) {
    setError('');
    setViewRequest(null);
    try {
      await performAction(id, action);
      if (action === 'approved') {
        await fetch(`/api/requests/${id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ reimbursable }),
        });
      }
      await loadRequests();
      setSelected((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to process action');
    }
  }

  async function handleBulkAction(action: 'approved' | 'rejected') {
    setError('');
    try {
      await Promise.all(Array.from(selected).map((id) => performAction(id, action)));
      setSelected(new Set());
      setBulkConfirm(null);
      await loadRequests();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to process bulk action');
    }
  }

  function openQuery(id: number) {
    setViewRequest(null);
    setQueryId(id);
    setQueryReason('');
    setModalOpen(true);
  }

  async function submitQuery() {
    if (!queryId || !queryReason.trim()) return;
    setError('');

    try {
      await performAction(queryId, 'queried', queryReason.trim());
      setSelected((prev) => {
        const next = new Set(prev);
        next.delete(queryId);
        return next;
      });
      setModalOpen(false);
      await loadRequests();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send query');
    }
  }

  async function handleSaveAmount(id: number) {
    if (!editAmount || Number(editAmount) <= 0) {
      setError('Please enter a valid amount.');
      return;
    }

    setSavingAmount(true);
    setError('');
    try {
      const res = await fetch(`/api/requests/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount: Number(editAmount) }),
      });
      const payload = await readJsonSafely(res);
      if (!res.ok) throw new Error(getApiErrorMessage(res, payload, 'Failed to update amount'));
      const updated = (payload as any)?.request as ApprovalRequest | undefined;
      if (updated) {
        setViewRequest(updated);
        setRequests((prev) => prev.map((r) => r.id === updated.id ? { ...r, amount: updated.amount } : r));
      }
      setEditingAmount(false);
      setEditAmount('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update amount');
    } finally {
      setSavingAmount(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar />
      <main className="finance container py-10">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm uppercase tracking-widest text-sky-600">Director approvals</p>
            <h1 className="mt-1 text-3xl font-semibold text-slate-900">Approval Queue</h1>
            <p className="mt-1 text-sm text-slate-500">Review and action pending requests from stores and field team.</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <div className="rounded-3xl border border-amber-200 bg-amber-50 px-5 py-2 text-sm font-medium text-amber-700">{pendingCount} pending</div>
            <div className="rounded-3xl border border-emerald-200 bg-emerald-50 px-5 py-2 text-sm font-medium text-emerald-700">{approvedCount} approved</div>
            <div className="rounded-3xl border border-sky-200 bg-sky-50 px-5 py-2 text-sm font-medium text-sky-700">{queriedCount} queried</div>
            <div className="rounded-3xl border border-rose-200 bg-rose-50 px-5 py-2 text-sm font-medium text-rose-700">{rejectedCount} rejected</div>
          </div>
        </div>

        {error ? <p className="mt-4 text-sm text-rose-600">{error}</p> : null}

        <div className="mt-8 grid gap-8 xl:grid-cols-[1.3fr_0.7fr]">
          <Card className="space-y-6">
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div className="grid gap-4 md:grid-cols-2">
                <select
                  className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm"
                  value={storeFilter}
                  onChange={(e) => setStoreFilter(e.target.value)}
                >
                  <option value="">All stores</option>
                  {stores.map((store) => <option key={store.id} value={store.id}>{store.name}</option>)}
                </select>
                <select
                  className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                >
                  <option value="requires-action">Requires Action</option>
                  <option value="">All</option>
                  <option value="pending">Pending</option>
                  <option value="queried">Queried</option>
                  <option value="approved">Approved</option>
                  <option value="rejected">Rejected</option>
                </select>
              </div>
            </div>

            <div>
              {selected.size > 0 && (
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sky-200 bg-sky-50 px-5 py-3">
                  <p className="text-sm font-medium text-sky-800">
                    {selected.size} request{selected.size !== 1 ? 's' : ''} selected ·{' '}
                    <span className="font-semibold">{formatCurrency(selectedTotal)}</span>
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {bulkConfirm === null ? (
                      <>
                        <button type="button" onClick={() => setBulkConfirm('approved')} className="rounded-xl bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700">Approve all</button>
                        <button type="button" onClick={() => setBulkConfirm('rejected')} className="rounded-xl bg-rose-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-rose-700">Reject all</button>
                        <button type="button" onClick={() => setSelected(new Set())} className="rounded-xl border border-slate-200 bg-white px-4 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50">Clear</button>
                      </>
                    ) : (
                      <>
                        <p className="text-xs font-semibold text-slate-800 self-center pr-2">Confirm {bulkConfirm} for {selected.size} items?</p>
                        <button
                          type="button"
                          onClick={() => handleBulkAction(bulkConfirm)}
                          className={`rounded-xl px-4 py-1.5 text-xs font-semibold text-white ${bulkConfirm === 'approved' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-rose-600 hover:bg-rose-700'}`}
                        >
                          Yes, confirm
                        </button>
                        <button type="button" onClick={() => setBulkConfirm(null)} className="rounded-xl border border-slate-200 bg-white px-4 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50">Cancel</button>
                      </>
                    )}
                  </div>
                </div>
              )}

              <label className="mb-3 flex min-h-11 items-center gap-3 text-sm font-medium lg:hidden">
                <input type="checkbox" checked={allViewSelected} onChange={toggleAll}
                  disabled={!actionableInView.length} className="h-5 w-5"/>
                Select all actionable requests
              </label>
              <Table className="expense-list">
                <TableHeader>
                  <tr>
                    <th className="px-4 py-3 text-left w-10">
                      <input
                        type="checkbox"
                        checked={allViewSelected}
                        onChange={toggleAll}
                        disabled={actionableInView.length === 0}
                        className="h-4 w-4 rounded border-slate-300 text-sky-600 accent-sky-600"
                        title="Select all actionable"
                      />
                    </th>
                    <th className="px-4 py-3 text-left">Store</th>
                    <th className="px-4 py-3 text-left">Requester</th>
                    <th className="px-4 py-3 text-left">Amount</th>
                    <th className="px-4 py-3 text-left">Category</th>
                    <th className="px-4 py-3 text-left">Submitted</th>
                    <th className="px-4 py-3 text-left">Receipt Date</th>
                    <th className="px-4 py-3 text-left">Status</th>
                    <th className="px-4 py-3 text-left">Actions</th>
                  </tr>
                </TableHeader>
                <tbody>
                  {loading ? (
                    <TableRow>
                      <TableCell colSpan={9} className="text-sm text-slate-500">Loading approvals…</TableCell>
                    </TableRow>
                  ) : (
                    displayedRequests.map((request) => {
                      const isActionable = request.status === 'pending' || request.status === 'queried';
                      return (
                        <TableRow key={request.id}>
                          <TableCell data-label="Select" className={`w-10${selected.has(request.id) ? ' bg-sky-50' : ''}`}>
                            {isActionable ? (
                              <input
                                type="checkbox"
                                aria-label={`Select request ${request.id} for ${request.requesterName}`}
                                checked={selected.has(request.id)}
                                onChange={() => toggleOne(request.id)}
                                className="h-4 w-4 rounded border-slate-300 text-sky-600 accent-sky-600"
                              />
                            ) : (
                              <span className="block w-4" />
                            )}
                          </TableCell>
                          <TableCell data-label="Store"><div className="font-medium text-slate-800">{request.storeName}</div></TableCell>
                          <TableCell data-label="Requester">
                            <div>{request.requesterName}</div>
                            {request.submitterName ? (
                              <div className="text-xs text-slate-500">{request.submitterName} · {request.submitterJobRole}</div>
                            ) : null}
                          </TableCell>
                          <TableCell data-label="Amount" className="font-semibold text-slate-900">{formatCurrency(request.amount)}</TableCell>
                          <TableCell data-label="Category">
                            <span className="rounded-full bg-sky-50 px-3 py-1 text-xs font-medium text-sky-700">{request.category}</span>
                          </TableCell>
                          <TableCell data-label="Submitted" className="text-sm text-slate-500">{new Date(request.createdAt).toLocaleDateString('en-IE', { day: 'numeric', month: 'short' })}</TableCell>
                          <TableCell data-label="Receipt Date" className="text-sm text-slate-500">{request.dateOnReceipt ? new Date(`${request.dateOnReceipt.slice(0, 10)}T00:00:00`).toLocaleDateString('en-IE', { day: 'numeric', month: 'short' }) : '-'}</TableCell>
                          <TableCell data-label="Status">
                            <span className={`rounded-full px-3 py-1 text-xs font-medium capitalize ${STATUS_STYLES[request.status]}`}>{request.status}</span>
                          </TableCell>
                          <TableCell data-label="Actions" className="py-3">
                            {isActionable ? (
                              <div className="flex flex-col gap-1.5">
                                <button type="button" onClick={() => openRequest(request)} className="w-24 rounded-xl border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-700 transition-colors hover:bg-sky-100">Review</button>
                              </div>
                            ) : (
                              <div className="flex flex-col gap-1.5">
                                <span className="text-xs text-slate-400 capitalize">— {request.status}</span>
                                <button type="button" onClick={() => openRequest(request)} className="w-24 rounded-xl border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-700 transition-colors hover:bg-sky-100">Review</button>
                              </div>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </tbody>
              </Table>
              {!loading && displayedRequests.length === 0 ? <p className="pt-6 text-sm text-slate-500">No requests match the current filters.</p> : null}
            </div>
          </Card>

          <div className="space-y-4">
            <Card title="Approval guidance" description="Director approval controls and policy." className="space-y-4">
              <ul className="space-y-3 text-sm text-slate-600">
                <li className="flex items-center gap-2"><span className="h-2 w-2 flex-none rounded-full bg-emerald-500" /><span><strong>Approve</strong> authorises spend against the store budget.</span></li>
                <li className="flex items-center gap-2"><span className="h-2 w-2 flex-none rounded-full bg-rose-500" /><span><strong>Reject</strong> blocks the request.</span></li>
                <li className="flex items-center gap-2"><span className="h-2 w-2 flex-none rounded-full bg-sky-500" /><span><strong>Query</strong> requests more detail from the requester.</span></li>
              </ul>
            </Card>

            <Card title="Approvals team" description="Current sign-off authority holders." className="space-y-3">
              {[
                { name: 'Alvin Galligan', role: 'Director' },
                { name: 'Nick Twomey', role: 'Director' },
                { name: "Cian O'Donoghue", role: 'Director' },
                { name: 'Anthony Kilpatrick', role: 'Head of Compliance' },
              ].map((person) => (
                <div key={person.name} className="flex items-center justify-between text-sm">
                  <span className="font-medium text-slate-800">{person.name}</span>
                  <span className="rounded-full bg-sky-50 px-3 py-1 text-xs font-medium text-sky-700">{person.role}</span>
                </div>
              ))}
            </Card>
          </div>
        </div>
      </main>

      <Dialog open={!!viewRequest} title="Request details" description="Full information for this expenditure request." onClose={() => { setViewRequest(null); setEditingAmount(false); setEditAmount(''); }}>
        {viewRequest && (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-2 gap-x-6 gap-y-3">
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Store</p>
                <p className="mt-0.5 font-semibold text-slate-800">{viewRequest.storeName}</p>
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Amount</p>
                <div className="mt-0.5 flex flex-wrap items-center gap-2">
                  <p className="font-semibold text-slate-800">{formatCurrency(viewRequest.amount)}</p>
                  {viewRequest.status === 'pending' || viewRequest.status === 'queried' ? (
                    <button
                      type="button"
                      onClick={() => { setEditingAmount(true); setEditAmount(String(viewRequest.amount)); }}
                      className="rounded-lg border border-sky-200 bg-sky-50 px-2 py-0.5 text-xs font-semibold text-sky-700 hover:bg-sky-100"
                    >
                      Edit
                    </button>
                  ) : null}
                </div>
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Category</p>
                <p className="mt-0.5"><span className="rounded-full bg-sky-50 px-3 py-1 text-xs font-medium text-sky-700">{viewRequest.category}</span></p>
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Status</p>
                <p className="mt-0.5"><span className={`rounded-full px-3 py-1 text-xs font-medium capitalize ${STATUS_STYLES[viewRequest.status]}`}>{viewRequest.status}</span></p>
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Requester</p>
                <p className="mt-0.5 text-slate-800">{viewRequest.requesterName}</p>
              </div>
              {viewRequest.submitterName ? (
                <div>
                  <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Submitted by</p>
                  <p className="mt-0.5 text-slate-800">{viewRequest.submitterName}</p>
                  {viewRequest.submitterJobRole ? <p className="text-xs text-slate-500">{viewRequest.submitterJobRole}</p> : null}
                </div>
              ) : <div />}
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Date submitted</p>
                <p className="mt-0.5 text-slate-800">{new Date(viewRequest.createdAt).toLocaleDateString('en-IE', { day: 'numeric', month: 'long', year: 'numeric' })}</p>
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Date on Receipt</p>
                <p className="mt-0.5 text-slate-800">{viewRequest.dateOnReceipt ? new Date(`${viewRequest.dateOnReceipt.slice(0, 10)}T00:00:00`).toLocaleDateString('en-IE', { day: 'numeric', month: 'long', year: 'numeric' }) : '-'}</p>
              </div>
              {(viewRequest.status === 'approved' || viewRequest.status === 'rejected') && viewRequest.actionedByName ? (
                <div className="col-span-2">
                  <p className="text-xs font-medium uppercase tracking-wide text-slate-400">{viewRequest.status === 'approved' ? 'Approved by' : 'Rejected by'}</p>
                  <p className="mt-0.5 text-slate-800">{viewRequest.actionedByName}</p>
                </div>
              ) : null}
            </div>
            {editingAmount ? (
              <div className="rounded-2xl border border-slate-100 bg-slate-50 px-4 py-3">
                <label className="block text-sm font-medium text-slate-700">
                  Amount (€)
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={editAmount}
                    onChange={(e) => setEditAmount(e.target.value)}
                    className="mt-1.5 w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm font-normal"
                  />
                </label>
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    disabled={savingAmount}
                    onClick={() => handleSaveAmount(viewRequest.id)}
                    className="rounded-xl bg-sky-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
                  >
                    {savingAmount ? 'Saving…' : 'Save Amount'}
                  </button>
                  <button
                    type="button"
                    onClick={() => { setEditingAmount(false); setEditAmount(''); }}
                    className="rounded-xl border border-slate-200 bg-white px-4 py-1.5 text-xs font-medium text-slate-600 hover:bg-white"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : null}
            {/* Reimbursable toggle — only shown for approved requests */}
            {viewRequest.status === 'approved' && (
              <div className="flex items-center justify-between rounded-2xl border border-slate-100 bg-slate-50 px-4 py-3">
                <div>
                  <p className="text-sm font-medium text-slate-800">Include in payroll reimbursement</p>
                  <p className="text-xs text-slate-500">Uncheck if this expense was paid via fuel card or another method and should not be reimbursed.</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={viewRequest.reimbursable !== false}
                  onClick={async () => {
                    const next = viewRequest.reimbursable === false ? true : false;
                    const res = await fetch(`/api/requests/${viewRequest.id}`, {
                      method: 'PATCH',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ reimbursable: next }),
                    });
                    if (res.ok) {
                      const data = (await readJsonSafely(res)) as { request?: ApprovalRequest } | null;
                      const updated = data?.request;
                      if (updated) {
                        setViewRequest(updated);
                        setRequests((prev) => prev.map((r) => r.id === updated.id ? { ...r, reimbursable: updated.reimbursable } : r));
                      }
                    }
                  }}
                  className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none ${viewRequest.reimbursable !== false ? 'bg-emerald-500' : 'bg-slate-300'}`}
                >
                  <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform duration-200 ${viewRequest.reimbursable !== false ? 'translate-x-5' : 'translate-x-0'}`} />
                </button>
              </div>
            )}
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Description</p>
              <p className="mt-1 rounded-2xl border border-slate-100 bg-slate-50 px-4 py-3 text-slate-700">{viewRequest.description || '—'}</p>
            </div>
            {parseReceiptList(viewRequest.receipt).length > 0 ? (
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Receipts</p>
                <div className="mt-1 flex flex-wrap gap-2">
                  {parseReceiptList(viewRequest.receipt).map((receipt, index) => (
                    <button
                      key={`${receipt.slice(0, 32)}-${index}`}
                      type="button"
                      onClick={() => openReceiptInNewTab(receipt)}
                      className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-2 text-sm font-medium text-sky-700 hover:bg-sky-100 transition-colors"
                    >
                      View / Download Receipt {index + 1}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
            {viewRequest.queryComment ? (
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Query comment</p>
                <p className="mt-1 rounded-2xl border border-sky-100 bg-sky-50 px-4 py-3 text-sky-800">{viewRequest.queryComment}</p>
              </div>
            ) : null}
            {(viewRequest.status === 'pending' || viewRequest.status === 'queried') ? (
              <div className="rounded-2xl border border-slate-100 bg-slate-50 px-4 py-3">
                <div>
                  <p className="text-sm font-medium text-slate-800">How was this expense paid?</p>
                  <p className="mt-1 text-xs text-slate-500">Select payroll reimbursement only if this expense should be reimbursed through payroll.</p>
                </div>
                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    aria-pressed={detailReimbursable}
                    onClick={() => setDetailReimbursable(true)}
                    className={`rounded-xl border px-4 py-3 text-left text-sm font-medium transition-colors ${detailReimbursable ? 'border-sky-500 bg-sky-50 text-sky-800 ring-1 ring-sky-500' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`}
                  >
                    Payroll reimbursement
                    <span className="mt-0.5 block text-xs font-normal text-slate-500">Include this expense in payroll.</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={!detailReimbursable}
                    onClick={() => setDetailReimbursable(false)}
                    className={`rounded-xl border px-4 py-3 text-left text-sm font-medium transition-colors ${!detailReimbursable ? 'border-sky-500 bg-sky-50 text-sky-800 ring-1 ring-sky-500' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`}
                  >
                    Already paid another way
                    <span className="mt-0.5 block text-xs font-normal text-slate-500">Cash from till, fuel card, company card, or other payment.</span>
                  </button>
                </div>
              </div>
            ) : null}
            <div className="sticky bottom-0 grid grid-cols-3 gap-2 border-t border-slate-100 bg-white pt-3 sm:flex sm:flex-wrap sm:justify-end sm:gap-3 sm:pt-4 [&>button]:min-h-11 max-sm:[&>button]:px-1">
              {(viewRequest.status === 'pending' || viewRequest.status === 'queried') ? (
                <>
                  <Button
                    type="button"
                    className="bg-sky-600 hover:bg-sky-700"
                    onClick={() => openQuery(viewRequest.id)}
                  >
                    Query
                  </Button>
                  <Button
                    type="button"
                    className="bg-rose-600 hover:bg-rose-700"
                    onClick={() => handleAction(viewRequest.id, 'rejected')}
                  >
                    Reject
                  </Button>
                  <Button
                    type="button"
                    className="bg-emerald-600 hover:bg-emerald-700"
                    onClick={() => handleAction(viewRequest.id, 'approved', detailReimbursable)}
                  >
                    Approve
                  </Button>
                </>
              ) : null}
              <Button className={viewRequest.status === "pending" || viewRequest.status === "queried" ? "max-sm:hidden" : "col-span-3"} variant="secondary" type="button" onClick={() => setViewRequest(null)}>Close</Button>
            </div>
          </div>
        )}
      </Dialog>

      <Dialog open={modalOpen} title="Send query" description="Ask the requester for more details before deciding." onClose={() => setModalOpen(false)}>
        <div className="space-y-4">
          <textarea
            value={queryReason}
            onChange={(e) => setQueryReason(e.target.value)}
            rows={5}
            className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm"
            placeholder="For example, please provide an alternative supplier quote."
          />
          <div className="flex justify-end gap-3">
            <Button variant="secondary" type="button" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="button" onClick={submitQuery} disabled={!queryReason.trim()}>Send query</Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}
