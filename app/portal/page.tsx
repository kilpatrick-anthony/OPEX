'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useCurrentUser } from '@/lib/userContext';
import { Icon, MobileDock, shortcuts, useCompany, useModules, useWorkspaces, Wordmark } from '@/components/Workspace';

const colours = {
  opex:'bg-sky-100 text-sky-800', hr:'bg-violet-100 text-violet-800', oaker:'bg-emerald-100 text-emerald-800',
};

export default function PortalPage() {
  const router = useRouter();
  const {user, isLoading, logout} = useCurrentUser();
  const company = useCompany();
  const areas = useWorkspaces();
  const people=useModules().includes('hr');
  useEffect(() => {
    if (!isLoading && !user) router.replace('/login');
  },[user,isLoading,router]);
  if (!user || isLoading) return null;

  return <div className="min-h-screen bg-slate-50">
    <header className="brand-bar">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-4">
        <div className="min-w-0"><Wordmark/></div>
        <button onClick={logout} className="min-h-11 shrink-0 rounded-full border border-white/40 px-4 text-sm hover:bg-white/10">Sign out</button>
      </div>
    </header>
    <main className="mx-auto max-w-6xl px-5 py-8 md:py-16">
      <h1 className="break-words text-3xl font-semibold tracking-tight md:text-4xl">Hi, {user.name}</h1>
      {areas.length > 0 && <>
        <h2 className="mb-4 mt-7 font-medium text-slate-600">Choose a workspace</h2>
        <nav aria-label="Workspaces" className="workspace-grid">
          {areas.map(({key,href,label,description}) => <Link key={key} href={href}
            className="workspace-card group flex items-center gap-4 p-4 md:flex-col md:items-start md:p-6">
            <span className={'rounded-2xl p-3 ' + colours[key]}><Icon name={key}/></span>
            <span className="min-w-0 flex-1">
              <strong className="block break-words text-lg font-semibold md:text-2xl">{label}</strong>
              <span className="mt-1 block text-sm text-slate-600">{description}</span>
            </span>
            <span aria-hidden="true" className="text-xl text-slate-500 md:self-end">→</span>
          </Link>)}
        </nav>
      </>}
      {!areas.length && !people && <p className="mt-4">Contact your administrator for workspace access.</p>}
      {people && <nav aria-label="Staff tools" className="mt-8 hidden flex-wrap gap-3 md:flex">
        {shortcuts.map(([name,href]) => <Link className="workspace-card flex items-center gap-3 px-5 py-3" key={href} href={href}>
          <Icon name={name}/>{name === 'Feedback' ? 'Anonymous feedback' : name === 'Ideas' ? company.ideas : name}
        </Link>)}
      </nav>}
      {user.role === 'super_admin' && <Link className="mr-5 mt-6 inline-block py-3 text-sm underline" href="/admin">Manage access</Link>}
      {user.role === 'super_admin' && <Link className="mt-6 inline-block py-3 text-sm font-medium underline underline-offset-4" href="/company">Company settings</Link>}
    </main>
    <MobileDock/>
  </div>;
}

