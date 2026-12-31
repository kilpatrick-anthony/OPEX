'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useModules, useCompany } from '@/components/Workspace';
import { Navbar } from '@/components/Navbar';
import { Card } from '@/components/ui/card';
import { formatCurrency, readJsonSafely } from '@/lib/utils';
import { DEFAULT_PORTAL_ACCESS, PORTAL_OPTIONS, normalizePortalAccess, type PortalKey } from '@/lib/portalAccess';

type StoreRecord = {
  id: number;
  name: string;
  budget: number;
  managerUserId?: number | null;
  managerName?: string | null;
  managerEmail?: string | null;
  managerTitle?: string | null;
  managerPortalAccess?: PortalKey[];
  managerCanManageOakerQuestions?: boolean;
};
type FieldUser  = { id: number; name: string; email: string; role?: 'director' | 'employee' | 'field_team'; title: string | null; budget: number; portalAccess: PortalKey[]; canManageOakerQuestions: boolean; isOfficialOakerChecker: boolean };
type AccountEditor = {
  type: 'store' | 'user';
  userId: number;
  storeId?: number;
  name: string;
  email: string;
  title: string;
  password: string;
  sendWelcomeEmail: boolean;
};

export default function AdminPage() {
  const company=useCompany();
  const modules=useModules();
  const options=PORTAL_OPTIONS.filter(o=>modules.includes(o.key==='recruitment'?'hr':o.key)).map(o=>o.key==='recruitment'?o:{...o,label:company[o.key]});
  const initialAccess=modules.filter(key=>key!=='hr');
  const newAccess:PortalKey[]=initialAccess.length ? initialAccess : ['hr'];
  const [section, setSection] = useState<'stores' | 'field'>('stores');
  const [stores, setStores]       = useState<StoreRecord[]>([]);
  const [fieldUsers, setFieldUsers] = useState<FieldUser[]>([]);
  const [editingBudget, setEditingBudget] = useState<{ id: string; value: string } | null>(null);
  const [saving, setSaving]   = useState(false);
  const [saveError, setSaveError] = useState('');

  // Add store
  const [addingStore, setAddingStore] = useState(false);
  const [addStoreForm, setAddStoreForm] = useState({ name: '', budget: '' });

  // Add user
  const [addingUser, setAddingUser] = useState(false);
  const [addUserForm, setAddUserForm] = useState<{ name: string; email: string; password: string; title: string; portalAccess: PortalKey[] }>({
    name: '',
    email: '',
    password: '',
    title: '',
    portalAccess: newAccess,
  });

  const [addError, setAddError] = useState('');
  const [addSaving, setAddSaving] = useState(false);
  const [accessSavingId, setAccessSavingId] = useState<number | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<{ type: 'store' | 'user'; id: number; name: string } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [accountEditor, setAccountEditor] = useState<AccountEditor | null>(null);
  const [accountSaving, setAccountSaving] = useState(false);
  const [accountError, setAccountError] = useState('');

  useEffect(() => {
    fetch('/api/stores', { cache: 'no-store' })
      .then((r) => readJsonSafely(r))
      .then((data) => {
        if (Array.isArray(data)) {
          setStores(data.map((store: any) => ({
            ...store,
            managerPortalAccess: store.managerPortalAccess
              ? normalizePortalAccess(store.managerPortalAccess)
              : undefined,
          })) as StoreRecord[]);
        }
      })
      .catch(() => {});
    fetch('/api/users', { cache: 'no-store' })
      .then((r) => readJsonSafely(r))
      .then((data) => {
        if (Array.isArray(data)) {
          setFieldUsers(data.map((user: any) => ({
            ...user,
            portalAccess: normalizePortalAccess(user.portalAccess ?? DEFAULT_PORTAL_ACCESS),
          })) as FieldUser[]);
        }
      })
      .catch(() => {});
  }, []);

  function togglePortalAccess(current: PortalKey[], portal: PortalKey): PortalKey[] {
    const normalized = normalizePortalAccess(current);
    return normalized.includes(portal)
      ? normalized.filter((item) => item !== portal)
      : [...normalized, portal];
  }

  async function saveUserPortalAccess(userId: number, nextAccess: PortalKey[]) {
    if (nextAccess.length === 0) {
      setSaveError('Each user needs access to at least one area.');
      return;
    }

    const previous = fieldUsers.find((user) => user.id === userId)?.portalAccess ?? DEFAULT_PORTAL_ACCESS;
    setFieldUsers((prev) => prev.map((user) => user.id === userId ? { ...user, portalAccess: nextAccess } : user));
    setAccessSavingId(userId);
    setSaveError('');

    try {
      const res = await fetch('/api/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, portalAccess: nextAccess }),
      });
      if (!res.ok) {
        const payload = await readJsonSafely(res) as any;
        setFieldUsers((prev) => prev.map((user) => user.id === userId ? { ...user, portalAccess: previous } : user));
        setSaveError(payload?.error ?? 'Failed to save portal access.');
      }
    } catch {
      setFieldUsers((prev) => prev.map((user) => user.id === userId ? { ...user, portalAccess: previous } : user));
      setSaveError('Network error - portal access not saved.');
    } finally {
      setAccessSavingId(null);
    }
  }

  async function saveStorePortalAccess(storeId: number, userId: number, nextAccess: PortalKey[]) {
    if (nextAccess.length === 0) {
      setSaveError('Each user needs access to at least one area.');
      return;
    }

    const previous = stores.find((store) => store.id === storeId)?.managerPortalAccess ?? DEFAULT_PORTAL_ACCESS;
    setStores((prev) => prev.map((store) => (
      store.id === storeId ? { ...store, managerPortalAccess: nextAccess } : store
    )));
    setAccessSavingId(userId);
    setSaveError('');

    try {
      const res = await fetch('/api/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, portalAccess: nextAccess }),
      });
      if (!res.ok) {
        const payload = await readJsonSafely(res) as any;
        setStores((prev) => prev.map((store) => (
          store.id === storeId ? { ...store, managerPortalAccess: previous } : store
        )));
        setSaveError(payload?.error ?? 'Failed to save portal access.');
      }
    } catch {
      setStores((prev) => prev.map((store) => (
        store.id === storeId ? { ...store, managerPortalAccess: previous } : store
      )));
      setSaveError('Network error - portal access not saved.');
    } finally {
      setAccessSavingId(null);
    }
  }

  async function saveUserQuestionBankAccess(userId: number, canManageOakerQuestions: boolean) {
    const previous = fieldUsers.find((user) => user.id === userId)?.canManageOakerQuestions ?? false;
    setFieldUsers((prev) => prev.map((user) => user.id === userId ? { ...user, canManageOakerQuestions } : user));
    setAccessSavingId(userId);
    setSaveError('');

    try {
      const res = await fetch('/api/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, canManageOakerQuestions }),
      });
      if (!res.ok) {
        const payload = await readJsonSafely(res) as any;
        setFieldUsers((prev) => prev.map((user) => user.id === userId ? { ...user, canManageOakerQuestions: previous } : user));
        setSaveError(payload?.error ?? 'Failed to save question bank access.');
      }
    } catch {
      setFieldUsers((prev) => prev.map((user) => user.id === userId ? { ...user, canManageOakerQuestions: previous } : user));
      setSaveError('Network error - question bank access not saved.');
    } finally {
      setAccessSavingId(null);
    }
  }

  async function saveOfficialCheckerAccess(userId: number, isOfficialOakerChecker: boolean) {
    const previous = fieldUsers.find((user) => user.id === userId)?.isOfficialOakerChecker ?? false;
    setFieldUsers((prev) => prev.map((user) => user.id === userId ? { ...user, isOfficialOakerChecker } : user));
    setAccessSavingId(userId);
    setSaveError('');

    try {
      const res = await fetch('/api/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, isOfficialOakerChecker }),
      });
      if (!res.ok) {
        const payload = await readJsonSafely(res) as any;
        setFieldUsers((prev) => prev.map((user) => user.id === userId ? { ...user, isOfficialOakerChecker: previous } : user));
        setSaveError(payload?.error ?? 'Failed to save official checker status.');
      }
    } catch {
      setFieldUsers((prev) => prev.map((user) => user.id === userId ? { ...user, isOfficialOakerChecker: previous } : user));
      setSaveError('Network error - official checker status not saved.');
    } finally {
      setAccessSavingId(null);
    }
  }

  async function saveStoreQuestionBankAccess(storeId: number, userId: number, canManageOakerQuestions: boolean) {
    const previous = stores.find((store) => store.id === storeId)?.managerCanManageOakerQuestions ?? false;
    setStores((prev) => prev.map((store) => (
      store.id === storeId ? { ...store, managerCanManageOakerQuestions: canManageOakerQuestions } : store
    )));
    setAccessSavingId(userId);
    setSaveError('');

    try {
      const res = await fetch('/api/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, canManageOakerQuestions }),
      });
      if (!res.ok) {
        const payload = await readJsonSafely(res) as any;
        setStores((prev) => prev.map((store) => (
          store.id === storeId ? { ...store, managerCanManageOakerQuestions: previous } : store
        )));
        setSaveError(payload?.error ?? 'Failed to save question bank access.');
      }
    } catch {
      setStores((prev) => prev.map((store) => (
        store.id === storeId ? { ...store, managerCanManageOakerQuestions: previous } : store
      )));
      setSaveError('Network error - question bank access not saved.');
    } finally {
      setAccessSavingId(null);
    }
  }

  function openUserDetails(user: FieldUser) {
    setAccountEditor({
      type: 'user',
      userId: user.id,
      name: user.name,
      email: user.email,
      title: user.title ?? '',
      password: '',
      sendWelcomeEmail: false,
    });
    setAccountError('');
  }

  function openStoreLoginDetails(store: StoreRecord) {
    if (!store.managerUserId) return;
    setAccountEditor({
      type: 'store',
      userId: store.managerUserId,
      storeId: store.id,
      name: store.managerName ?? store.name,
      email: store.managerEmail ?? '',
      title: store.managerTitle ?? '',
      password: '',
      sendWelcomeEmail: false,
    });
    setAccountError('');
  }

  async function saveAccountDetails() {
    if (!accountEditor) return;
    const name = accountEditor.name.trim();
    const email = accountEditor.email.trim().toLowerCase();
    const title = accountEditor.title.trim();
    const password = accountEditor.password;

    if (!name || !email) {
      setAccountError('Name and email are required.');
      return;
    }
    if ((password || accountEditor.sendWelcomeEmail) && password.length < 8) {
      setAccountError('Enter a temporary password of at least 8 characters.');
      return;
    }

    setAccountSaving(true);
    setAccountError('');
    try {
      const res = await fetch('/api/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: accountEditor.userId,
          name,
          email,
          title,
          password: password || undefined,
          sendWelcomeEmail: accountEditor.sendWelcomeEmail,
        }),
      });
      const payload = await readJsonSafely(res) as any;
      if (!res.ok) {
        setAccountError(payload?.error ?? 'Failed to save user details.');
        return;
      }

      if (accountEditor.type === 'user') {
        setFieldUsers((prev) => prev.map((user) => (
          user.id === accountEditor.userId ? { ...user, name, email, title: title || null } : user
        )));
      } else if (accountEditor.storeId) {
        setStores((prev) => prev.map((store) => (
          store.id === accountEditor.storeId
            ? { ...store, managerName: name, managerEmail: email, managerTitle: title || null }
            : store
        )));
      }

      setAccountEditor(null);
    } catch {
      setAccountError('Network error - user details not saved.');
    } finally {
      setAccountSaving(false);
    }
  }

  function startEdit(id: string, current: number) {
    setEditingBudget({ id, value: String(current) });
    setSaveError('');
  }

  async function saveBudget(isStore: boolean) {
    if (!editingBudget) return;
    const val = Number(editingBudget.value);
    if (isNaN(val) || val < 0) { setEditingBudget(null); return; }

    if (isStore) {
      setSaving(true);
      setSaveError('');
      try {
        const res = await fetch('/api/stores', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ storeId: Number(editingBudget.id), budget: val }),
        });
        if (!res.ok) {
          const payload = await readJsonSafely(res) as any;
          setSaveError(payload?.error ?? 'Failed to save budget.');
        } else {
          setStores((prev) => prev.map((s) => s.id === Number(editingBudget.id) ? { ...s, budget: val } : s));
        }
      } catch {
        setSaveError('Network error — budget not saved.');
      } finally {
        setSaving(false);
      }
    } else {
      setSaving(true);
      setSaveError('');
      try {
        const res = await fetch('/api/users', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userId: Number(editingBudget.id), budget: val }),
        });
        if (!res.ok) {
          const payload = await readJsonSafely(res) as any;
          setSaveError(payload?.error ?? 'Failed to save budget.');
        } else {
          setFieldUsers((prev) => prev.map((u) => u.id === Number(editingBudget.id) ? { ...u, budget: val } : u));
        }
      } catch {
        setSaveError('Network error — budget not saved.');
      } finally {
        setSaving(false);
      }
    }

    setEditingBudget(null);
  }

  function cancelEdit() { setEditingBudget(null); setSaveError(''); }

  async function saveNewStore() {
    const name = addStoreForm.name.trim();
    const budget = Number(addStoreForm.budget);
    if (!name) { setAddError('Store name is required.'); return; }
    if (isNaN(budget) || budget < 0) { setAddError('Enter a valid budget.'); return; }
    setAddSaving(true);
    setAddError('');
    try {
      const res = await fetch('/api/stores', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, budget }),
      });
      const payload = await readJsonSafely(res) as any;
      if (!res.ok) { setAddError(payload?.error ?? 'Failed to create store.'); return; }
      setStores((prev) => [...prev, payload as StoreRecord].sort((a, b) => a.name.localeCompare(b.name)));
      setAddingStore(false);
      setAddStoreForm({ name: '', budget: '' });
    } catch {
      setAddError('Network error — could not create store.');
    } finally {
      setAddSaving(false);
    }
  }

  async function saveNewUser() {
    const name = addUserForm.name.trim();
    const email = addUserForm.email.trim();
    const password = addUserForm.password;
    const title = addUserForm.title.trim() || null;
    if (!name || !email || !password) { setAddError('Name, email and password are required.'); return; }
    if (addUserForm.portalAccess.length === 0) { setAddError('Select at least one portal area.'); return; }
    setAddSaving(true);
    setAddError('');
    try {
      const res = await fetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, password, title, portalAccess: addUserForm.portalAccess }),
      });
      const payload = await readJsonSafely(res) as any;
      if (!res.ok) { setAddError(payload?.error ?? 'Failed to create user.'); return; }
      setFieldUsers((prev) => [...prev, {
        id: payload.id,
        name: payload.name,
        email: payload.email,
        title: payload.title ?? null,
        budget: 0,
        portalAccess: normalizePortalAccess(payload.portalAccess ?? addUserForm.portalAccess),
        canManageOakerQuestions: Boolean(payload.canManageOakerQuestions),
        isOfficialOakerChecker: Boolean(payload.isOfficialOakerChecker),
      }].sort((a, b) => a.name.localeCompare(b.name)));
      setAddingUser(false);
      setAddUserForm({ name: '', email: '', password: '', title: '', portalAccess: newAccess });
    } catch {
      setAddError('Network error — could not create user.');
    } finally {
      setAddSaving(false);
    }
  }

  async function confirmDeleteItem() {
    if (!confirmDelete) return;
    setDeleting(true);
    try {
      const endpoint = confirmDelete.type === 'store' ? '/api/stores' : '/api/users';
      const bodyKey  = confirmDelete.type === 'store' ? 'storeId' : 'userId';
      const res = await fetch(endpoint, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [bodyKey]: confirmDelete.id }),
      });
      if (!res.ok) {
        const payload = await readJsonSafely(res) as any;
        setSaveError(payload?.error ?? 'Failed to archive.');
      } else {
        if (confirmDelete.type === 'store') {
          setStores((prev) => prev.filter((s) => s.id !== confirmDelete.id));
        } else {
          setFieldUsers((prev) => prev.filter((u) => u.id !== confirmDelete.id));
        }
      }
    } catch {
      setSaveError('Network error — could not archive.');
    } finally {
      setDeleting(false);
      setConfirmDelete(null);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar />
      <main className="container py-10">
        <div className="mb-8">
          <h1 className="text-2xl font-bold text-slate-900">Admin</h1>
        </div>
        <nav className="mb-5 flex flex-wrap gap-2 text-sm" aria-label="Admin sections">
          <button type="button" aria-pressed={section === 'stores'} onClick={() => setSection('stores')}
            className={section === 'stores' ? 'rounded-lg bg-violet-800 px-4 py-2 font-semibold text-white' : 'rounded-lg border border-slate-200 bg-white px-4 py-2 font-semibold'}>Stores</button>
          <button type="button" aria-pressed={section === 'field'} onClick={() => setSection('field')}
            className={section === 'field' ? 'rounded-lg bg-violet-800 px-4 py-2 font-semibold text-white' : 'rounded-lg border border-slate-200 bg-white px-4 py-2 font-semibold'}>Field Team</button>
          {modules.includes('hr') && <Link className="rounded-lg border border-slate-200 bg-white px-4 py-2 font-semibold" href="/admin/people">People &amp; Access</Link>}
        </nav>

        <div className="mb-10 max-w-4xl">

          {/* Store budgets */}
          <Card className={section === 'stores' ? 'overflow-hidden' : 'hidden'}>
            <div className="flex items-center gap-3 border-b border-slate-100 px-6 py-4">
              <span className="rounded-full bg-sky-50 px-3 py-0.5 text-xs font-semibold text-sky-700">Stores</span>
              <span className="text-sm font-semibold text-slate-800">Monthly Budgets</span>
              <span className="ml-auto text-xs text-slate-400">Budget and access</span>
              <button type="button" onClick={() => { setAddingStore(true); setAddError(''); }}
                className="rounded-full bg-sky-600 px-3 py-1 text-xs font-semibold text-white hover:bg-sky-700 transition-colors">
                + Add Store
              </button>
            </div>
            {saveError && (
              <div className="bg-rose-50 px-6 py-2 text-xs font-medium text-rose-600">{saveError}</div>
            )}
            <div className="divide-y divide-slate-50">
              {stores.length === 0 ? (
                <div className="px-6 py-4 text-sm text-slate-400">Loading stores…</div>
              ) : stores.map((store) => {
                const isEditing = editingBudget?.id === String(store.id);
                return (
                  <div key={store.id}>
                  <div className="flex items-center justify-between px-6 py-3 gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-800">{store.name}</p>
                      {store.managerEmail && <p className="truncate text-xs text-slate-400">{store.managerEmail}</p>}
                    </div>
                    {isEditing ? (
                      <div className="flex flex-wrap items-center gap-2 gap-y-2">
                        <span className="text-sm text-slate-400">€</span>
                        <input
                          type="number"
                          min="0"
                          step="100"
                          autoFocus
                          value={editingBudget.value}
                          onChange={(e) => setEditingBudget((p) => p ? { ...p, value: e.target.value } : null)}
                          onKeyDown={(e) => { if (e.key === 'Enter') saveBudget(true); if (e.key === 'Escape') cancelEdit(); }}
                          className="w-28 rounded-xl border border-sky-300 bg-sky-50 px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-sky-400"
                        />
                        <button type="button" onClick={() => saveBudget(true)} disabled={saving}
                          className="rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60">
                          {saving ? 'Saving…' : 'Save'}
                        </button>
                        <button type="button" onClick={cancelEdit} disabled={saving}
                          className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-50">
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-3">
                        <span className="text-sm font-semibold text-slate-900">{formatCurrency(store.budget)}</span>
                        <span className="text-xs text-slate-400">/mo</span>
                        <button type="button" onClick={() => startEdit(String(store.id), store.budget)}
                          className="rounded-full px-2 py-1 text-xs font-semibold text-slate-400 hover:bg-slate-100 hover:text-sky-600 transition-colors"
                          title="Edit budget">
                          Edit
                        </button>
                        {store.managerUserId && (
                          <button type="button" onClick={() => openStoreLoginDetails(store)}
                            className="rounded-full px-2 py-1 text-xs font-semibold text-slate-400 hover:bg-slate-100 hover:text-sky-600 transition-colors"
                            title="Edit login details">
                            Details
                          </button>
                        )}
                        <button type="button" onClick={() => setConfirmDelete({ type: 'store', id: store.id, name: store.name })}
                          className="rounded-full px-2 py-1 text-xs font-semibold text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition-colors"
                          title="Archive store">
                          Archive
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="px-6 pb-4">
                    <div className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-3">
                      <div className="mb-2 flex items-center justify-between gap-3">
                        <span className="text-xs font-semibold uppercase tracking-wide text-slate-400">Portal access</span>
                        {store.managerUserId && accessSavingId === store.managerUserId ? <span className="text-xs text-slate-400">Saving...</span> : null}
                      </div>
                      {store.managerUserId ? (
                        <div className="grid gap-2">
                          {options.map((option) => {
                            const access = store.managerPortalAccess ?? DEFAULT_PORTAL_ACCESS;
                            const checked = access.includes(option.key);
                            return (
                              <button
                                key={option.key}
                                type="button"
                                onClick={() => saveStorePortalAccess(store.id, store.managerUserId!, togglePortalAccess(access, option.key))}
                                disabled={accessSavingId === store.managerUserId || option.key === 'hr'}
                                title={option.key === 'hr' ? 'Manage HR access for personal logins in People & Access' : option.description}
                                className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-xs font-semibold transition ${
                                  checked
                                    ? 'border-sky-200 bg-sky-50 text-sky-700'
                                    : 'border-slate-200 bg-white text-slate-400 hover:border-slate-300 hover:text-slate-600'
                                } disabled:opacity-60`}
                              >
                                <span>{option.label}</span>
                                <span className={`text-[10px] uppercase tracking-wide ${checked ? 'text-sky-600' : 'text-slate-300'}`}>
                                  {option.key === 'hr' ? 'Personal accounts only' : checked ? 'On' : 'Off'}
                                </span>
                              </button>
                            );
                          })}
                          {modules.includes('oaker') && <button
                            type="button"
                            onClick={() => saveStoreQuestionBankAccess(store.id, store.managerUserId!, !store.managerCanManageOakerQuestions)}
                            disabled={accessSavingId === store.managerUserId}
                            title="Allow this login to add, edit, archive, weight, and pin question bank items"
                            className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-xs font-semibold transition ${
                              store.managerCanManageOakerQuestions
                                ? 'border-violet-200 bg-violet-50 text-violet-700'
                                : 'border-slate-200 bg-white text-slate-400 hover:border-slate-300 hover:text-slate-600'
                            } disabled:opacity-60`}
                          >
                            <span>Question Bank Editing</span>
                            <span className={`text-[10px] uppercase tracking-wide ${store.managerCanManageOakerQuestions ? 'text-violet-600' : 'text-slate-300'}`}>
                              {store.managerCanManageOakerQuestions ? 'On' : 'Off'}
                            </span>
                          </button>}
                        </div>
                      ) : (
                        <p className="text-xs text-slate-400">No store login is linked to this store yet.</p>
                      )}
                    </div>
                  </div>
                  </div>
                );
              })}
              <div className="flex items-center justify-between px-6 py-3 bg-slate-50">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Network total</span>
                <span className="text-sm font-bold text-slate-900">
                  {formatCurrency(stores.reduce((s, v) => s + v.budget, 0))}/mo
                </span>
              </div>
              {addingStore && (
                <div className="border-t border-sky-100 bg-sky-50 px-6 py-4 space-y-3">
                  <p className="text-xs font-semibold uppercase tracking-wider text-sky-700">New Store</p>
                  {addError && <p className="text-xs text-rose-600">{addError}</p>}
                  <div className="flex flex-wrap gap-3">
                    <input
                      type="text"
                      placeholder="Store name"
                      autoFocus
                      value={addStoreForm.name}
                      onChange={(e) => setAddStoreForm((p) => ({ ...p, name: e.target.value }))}
                      className="flex-1 min-w-[140px] rounded-xl border border-sky-300 bg-white px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-sky-400"
                    />
                    <div className="flex items-center gap-1">
                      <span className="text-sm text-slate-400">€</span>
                      <input
                        type="number"
                        min="0"
                        step="100"
                        placeholder="Monthly budget"
                        value={addStoreForm.budget}
                        onChange={(e) => setAddStoreForm((p) => ({ ...p, budget: e.target.value }))}
                        className="w-36 rounded-xl border border-sky-300 bg-white px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-sky-400"
                      />
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button type="button" onClick={saveNewStore} disabled={addSaving}
                      className="rounded-xl bg-sky-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-sky-700 disabled:opacity-60">
                      {addSaving ? 'Saving…' : 'Create Store'}
                    </button>
                    <button type="button" onClick={() => { setAddingStore(false); setAddError(''); setAddStoreForm({ name: '', budget: '' }); }} disabled={addSaving}
                      className="rounded-xl border border-slate-200 px-4 py-1.5 text-xs font-medium text-slate-500 hover:bg-white">
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          </Card>

          {/* Field team budgets */}
          <Card className={section === 'field' ? 'overflow-hidden' : 'hidden'}>
            <div className="flex items-center gap-3 border-b border-slate-100 px-6 py-4">
              <span className="rounded-full bg-emerald-50 px-3 py-0.5 text-xs font-semibold text-emerald-700">Field Team</span>
              <span className="text-sm font-semibold text-slate-800">Monthly Budgets</span>
              <span className="ml-auto text-xs text-slate-400">Budget and access</span>
              <button type="button" onClick={() => { setAddingUser(true); setAddError(''); }}
                className="rounded-full bg-emerald-600 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-700 transition-colors">
                + Add Field User
              </button>
            </div>
            <div className="divide-y divide-slate-50">
              {fieldUsers.length === 0 ? (
                <div className="px-6 py-4 text-sm text-slate-400">Loading field team…</div>
              ) : fieldUsers.map((user) => {
                const isEditing = editingBudget?.id === String(user.id);
                return (
                  <div key={user.id}>
                  <div className="flex items-center justify-between px-6 py-3 gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-medium text-slate-800">{user.name}</p>
                        {user.role === 'director' ? (
                          <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-sky-700">Director</span>
                        ) : null}
                      </div>
                      <p className="truncate text-xs text-slate-400">{user.email}</p>
                      {user.title && <p className="text-xs text-slate-400">{user.title}</p>}
                    </div>
                    {isEditing ? (
                      <div className="flex flex-wrap items-center gap-2 gap-y-2">
                        <span className="text-sm text-slate-400">€</span>
                        <input
                          type="number"
                          min="0"
                          step="100"
                          autoFocus
                          value={editingBudget.value}
                          onChange={(e) => setEditingBudget((p) => p ? { ...p, value: e.target.value } : null)}
                          onKeyDown={(e) => { if (e.key === 'Enter') saveBudget(false); if (e.key === 'Escape') cancelEdit(); }}
                          className="w-28 rounded-xl border border-sky-300 bg-sky-50 px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-sky-400"
                        />
                        <button type="button" onClick={() => saveBudget(false)} disabled={saving}
                          className="rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60">
                          {saving ? 'Saving…' : 'Save'}
                        </button>
                        <button type="button" onClick={cancelEdit} disabled={saving}
                          className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-50">
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-3">
                        <span className="text-sm font-semibold text-slate-900">{formatCurrency(user.budget)}</span>
                        <span className="text-xs text-slate-400">/mo</span>
                        <button type="button" onClick={() => startEdit(String(user.id), user.budget)}
                          className="rounded-full px-2 py-1 text-xs font-semibold text-slate-400 hover:bg-slate-100 hover:text-sky-600 transition-colors"
                          title="Edit budget">
                          Edit
                        </button>
                        <button type="button" onClick={() => openUserDetails(user)}
                          className="rounded-full px-2 py-1 text-xs font-semibold text-slate-400 hover:bg-slate-100 hover:text-emerald-600 transition-colors"
                          title="Edit user details">
                          Details
                        </button>
                        <button type="button" onClick={() => setConfirmDelete({ type: 'user', id: user.id, name: user.name })}
                          className="rounded-full px-2 py-1 text-xs font-semibold text-slate-400 hover:bg-rose-50 hover:text-rose-600 transition-colors"
                          title="Archive person">
                          Archive
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="px-6 pb-4">
                    <div className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-3">
                      <div className="mb-2 flex items-center justify-between gap-3">
                        <span className="text-xs font-semibold uppercase tracking-wide text-slate-400">Portal access</span>
                        {accessSavingId === user.id ? <span className="text-xs text-slate-400">Saving...</span> : null}
                      </div>
                      <div className="grid gap-2">
                      {options.map((option) => {
                        const checked = user.portalAccess.includes(option.key);
                        return (
                          <button
                            key={option.key}
                            type="button"
                            onClick={() => saveUserPortalAccess(user.id, togglePortalAccess(user.portalAccess, option.key))}
                            disabled={accessSavingId === user.id}
                            title={option.description}
                            className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-xs font-semibold transition ${
                              checked
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                : 'border-slate-200 bg-white text-slate-400 hover:border-slate-300 hover:text-slate-600'
                            } disabled:opacity-60`}
                          >
                            <span>{option.label}</span>
                            <span className={`text-[10px] uppercase tracking-wide ${checked ? 'text-emerald-600' : 'text-slate-300'}`}>
                              {checked ? 'On' : 'Off'}
                            </span>
                          </button>
                        );
                      })}
                        {modules.includes('oaker') && <button
                          type="button"
                          onClick={() => saveUserQuestionBankAccess(user.id, !user.canManageOakerQuestions)}
                          disabled={accessSavingId === user.id}
                          title="Allow this user to add, edit, archive, weight, and pin question bank items"
                          className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-xs font-semibold transition ${
                            user.canManageOakerQuestions
                              ? 'border-violet-200 bg-violet-50 text-violet-700'
                              : 'border-slate-200 bg-white text-slate-400 hover:border-slate-300 hover:text-slate-600'
                          } disabled:opacity-60`}
                        >
                          <span>Question Bank Editing</span>
                          <span className={`text-[10px] uppercase tracking-wide ${user.canManageOakerQuestions ? 'text-violet-600' : 'text-slate-300'}`}>
                            {user.canManageOakerQuestions ? 'On' : 'Off'}
                          </span>
                        </button>}
                        {modules.includes('oaker') && <button
                          type="button"
                          onClick={() => saveOfficialCheckerAccess(user.id, !user.isOfficialOakerChecker)}
                          disabled={accessSavingId === user.id}
                          title="Checks submitted by this account will be recorded as official checks"
                          className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-xs font-semibold transition ${
                            user.isOfficialOakerChecker
                              ? 'border-amber-200 bg-amber-50 text-amber-800'
                              : 'border-slate-200 bg-white text-slate-400 hover:border-slate-300 hover:text-slate-600'
                          } disabled:opacity-60`}
                        >
                          <span>Official {company.oaker} Checker</span>
                          <span className={`text-[10px] uppercase tracking-wide ${user.isOfficialOakerChecker ? 'text-amber-700' : 'text-slate-300'}`}>
                            {user.isOfficialOakerChecker ? 'On' : 'Off'}
                          </span>
                        </button>}
                      </div>
                    </div>
                  </div>
                  </div>
                );
              })}
              <div className="flex items-center justify-between px-6 py-3 bg-slate-50">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">Team total</span>
                <span className="text-sm font-bold text-slate-900">
                  {formatCurrency(fieldUsers.reduce((s, u) => s + u.budget, 0))}/mo
                </span>
              </div>
              {addingUser && (
                <div className="border-t border-emerald-100 bg-emerald-50 px-6 py-4 space-y-3">
                  <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">New Field Team Member</p>
                  {addError && <p className="text-xs text-rose-600">{addError}</p>}
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <input
                      type="text"
                      placeholder="Full name *"
                      autoFocus
                      value={addUserForm.name}
                      onChange={(e) => setAddUserForm((p) => ({ ...p, name: e.target.value }))}
                      className="rounded-xl border border-emerald-300 bg-white px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400"
                    />
                    <input
                      type="text"
                      placeholder="Job title (optional)"
                      value={addUserForm.title}
                      onChange={(e) => setAddUserForm((p) => ({ ...p, title: e.target.value }))}
                      className="rounded-xl border border-emerald-300 bg-white px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400"
                    />
                    <input
                      type="email"
                      placeholder="Email address *"
                      value={addUserForm.email}
                      onChange={(e) => setAddUserForm((p) => ({ ...p, email: e.target.value }))}
                      className="rounded-xl border border-emerald-300 bg-white px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400"
                    />
                    <input
                      type="password"
                      placeholder="Temporary password * (min 8 chars)"
                      value={addUserForm.password}
                      onChange={(e) => setAddUserForm((p) => ({ ...p, password: e.target.value }))}
                      className="rounded-xl border border-emerald-300 bg-white px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-400"
                    />
                  </div>
                  <div>
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-emerald-700">Portal access</p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {options.map((option) => {
                        const checked = addUserForm.portalAccess.includes(option.key);
                        return (
                          <label
                            key={option.key}
                            className={`flex cursor-pointer items-start gap-3 rounded-xl border bg-white px-3 py-2 text-sm ${
                              checked ? 'border-emerald-300 ring-1 ring-emerald-200' : 'border-emerald-100'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => setAddUserForm((prev) => ({
                                ...prev,
                                portalAccess: togglePortalAccess(prev.portalAccess, option.key),
                              }))}
                              className="mt-1"
                            />
                            <span>
                              <span className="block font-semibold text-slate-800">{option.label}</span>
                              <span className="block text-xs text-slate-500">{option.description}</span>
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button type="button" onClick={saveNewUser} disabled={addSaving}
                      className="rounded-xl bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60">
                      {addSaving ? 'Saving…' : 'Create Person'}
                    </button>
                    <button type="button" onClick={() => { setAddingUser(false); setAddError(''); setAddUserForm({ name: '', email: '', password: '', title: '', portalAccess: newAccess }); }} disabled={addSaving}
                      className="rounded-xl border border-slate-200 px-4 py-1.5 text-xs font-medium text-slate-500 hover:bg-white">
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          </Card>
        </div>

      </main>

      {/* ── Account Details Modal ───────────────────────────────────────── */}
      {accountEditor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <div className="mb-5">
              <h3 className="text-base font-semibold text-slate-900">
                Edit {accountEditor.type === 'store' ? 'Store Login' : 'User Details'}
              </h3>
              <p className="mt-1 text-sm text-slate-500">
                Update profile details, set a new temporary password, or re-send the welcome email.
              </p>
            </div>

            {accountError && <p className="mb-3 rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-600">{accountError}</p>}

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-400">
                Name
                <input
                  type="text"
                  value={accountEditor.name}
                  onChange={(e) => setAccountEditor((prev) => prev ? { ...prev, name: e.target.value } : null)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm normal-case tracking-normal text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-400"
                />
              </label>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-400">
                Email
                <input
                  type="email"
                  value={accountEditor.email}
                  onChange={(e) => setAccountEditor((prev) => prev ? { ...prev, email: e.target.value } : null)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm normal-case tracking-normal text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-400"
                />
              </label>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-400">
                Job title
                <input
                  type="text"
                  value={accountEditor.title}
                  onChange={(e) => setAccountEditor((prev) => prev ? { ...prev, title: e.target.value } : null)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm normal-case tracking-normal text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-400"
                />
              </label>
              <label className="block text-xs font-semibold uppercase tracking-wide text-slate-400">
                New temporary password
                <input
                  type="text"
                  value={accountEditor.password}
                  onChange={(e) => setAccountEditor((prev) => prev ? { ...prev, password: e.target.value } : null)}
                  placeholder="Leave blank to keep current"
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm normal-case tracking-normal text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-400"
                />
              </label>
            </div>

            <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-xl border border-slate-100 bg-slate-50 px-3 py-3 text-sm text-slate-600">
              <input
                type="checkbox"
                checked={accountEditor.sendWelcomeEmail}
                onChange={(e) => setAccountEditor((prev) => prev ? { ...prev, sendWelcomeEmail: e.target.checked } : null)}
                className="mt-1"
              />
              <span>
                <span className="block font-semibold text-slate-800">Re-issue welcome email</span>
                <span className="block text-xs text-slate-500">Requires a new temporary password because the current password cannot be read back.</span>
              </span>
            </label>

            <div className="mt-5 flex justify-end gap-3">
              <button type="button" onClick={() => { setAccountEditor(null); setAccountError(''); }} disabled={accountSaving}
                className="rounded-xl border border-slate-200 px-4 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-50">
                Cancel
              </button>
              <button type="button" onClick={saveAccountDetails} disabled={accountSaving}
                className="rounded-xl bg-sky-600 px-4 py-1.5 text-sm font-semibold text-white hover:bg-sky-700 disabled:opacity-60">
                {accountSaving ? 'Saving...' : 'Save Details'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Confirm Archive Modal ─────────────────────────────────────── */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-base font-semibold text-slate-900">
              Archive {confirmDelete.type === 'store' ? 'Store' : 'Person'}?
            </h3>
            <p className="mt-2 text-sm text-slate-500">
              Are you sure you want to archive <span className="font-semibold text-slate-700">{confirmDelete.name}</span>?
              {confirmDelete.type === 'store'
                ? ' It will no longer appear for new activity and its store login will be disabled. Historical expense submissions and standards checks will remain available.'
                : ' Their login will be disabled and they will no longer appear in administration. Historical expense submissions and standards checks will remain available.'}
            </p>
            {saveError && <p className="mt-2 text-xs text-rose-600">{saveError}</p>}
            <div className="mt-5 flex justify-end gap-3">
              <button type="button" onClick={() => { setConfirmDelete(null); setSaveError(''); }} disabled={deleting}
                className="rounded-xl border border-slate-200 px-4 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-50">
                Cancel
              </button>
              <button type="button" onClick={confirmDeleteItem} disabled={deleting}
                className="rounded-xl bg-rose-600 px-4 py-1.5 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60">
                {deleting ? 'Archiving…' : 'Yes, Archive'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

