'use client';

import { Fragment, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCurrentUser } from '@/lib/userContext';
import { canAccess, ROLE_LABELS } from '@/lib/mockUsers';
import { MobileDock, useModules } from './Workspace';
import { PlatformSwitcher } from '@/components/PlatformSwitcher';
import { HrLanguagePicker } from '@/components/HrLanguagePicker';
import { translateHrNavigation, type HrLocale } from '@/lib/hrLocale';
import { hrAreas } from '@/lib/hrDestinations';

export type HrNavItem = {
  area?: keyof typeof hrAreas;
  href: string;
  label: string;
  primary?: boolean;
  exact?: boolean;
  active?: boolean;
};

export function Navbar({ hrItems, staff = false, hrLocale, pulsePending = false }: { hrItems?: HrNavItem[]; staff?: boolean; hrLocale?: HrLocale; pulsePending?: boolean } = {}) {
  const pathname = usePathname();
  const expenses = useModules().includes("opex");
  const { user, logout } = useCurrentUser();
  const [unreadCount, setUnreadCount] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [desktopMoreOpen, setDesktopMoreOpen] = useState(false);
  const desktopMoreRef = useRef<HTMLDivElement | null>(null);

  // Close menu on route change
  useEffect(() => {
    setMenuOpen(false);
    setDesktopMoreOpen(false);
  }, [pathname]);

  useEffect(() => {
    function handleClick(event: MouseEvent) {
      if (!desktopMoreRef.current?.contains(event.target as Node)) {
        setDesktopMoreOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setDesktopMoreOpen(false);
    }

    document.addEventListener('mousedown', handleClick);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClick);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function loadUnread() {
      if (!user || hrItems || !expenses) return;
      try {
        const response = await fetch('/api/notifications?limit=1', { cache: 'no-store' });
        if (!response.ok) return;
        const payload = (await response.json()) as { unreadCount?: number };
        if (!cancelled) setUnreadCount(Number(payload.unreadCount ?? 0));
      } catch {
        // Keep navbar usable even if notification fetch fails.
      }
    }

    if (user) {
      loadUnread();
    } else {
      setUnreadCount(0);
    }

    const handleNotificationsUpdated = () => { loadUnread(); };
    window.addEventListener('notificationsUpdated', handleNotificationsUpdated);

    return () => {
      cancelled = true;
      window.removeEventListener('notificationsUpdated', handleNotificationsUpdated);
    };
  }, [user, pathname, hrItems, expenses]);

  function handleLogout() {
    logout();
  }

  const canViewAnalytics = Boolean(user && user.role !== 'store_staff' && user.role !== 'field_team');
  const canViewAudit = user?.role === 'super_admin' || user?.role === 'director';

  const allNavItems = [
    { href: '/dashboard',          label: 'Dashboard', show: user ? canAccess(user.role, 'dashboard') : true },
    { href: '/approval',           label: 'Approvals', show: user ? canAccess(user.role, 'approval')  : false },
    { href: '/requests',           label: 'Requests',  show: true },
    { href: '/reports',            label: 'Reports',   show: user ? user.role !== 'store_staff' : true },
    { href: '/audit',              label: 'Audit',     show: canViewAudit },
    { href: '/dashboard/compare',  label: 'Compare',   show: canViewAnalytics },
    { href: '/account',            label: 'Account',   show: Boolean(user) },
    ...(user && canAccess(user.role, 'admin') ? [{ href: '/admin', label: 'Admin', show: true }] : []),
  ];
  const primaryLabels = ['Dashboard', 'Approvals', 'Requests', 'Reports'];
  const navItems: HrNavItem[] = hrItems ?? allNavItems.filter((item) => item.show && (expenses || ['/admin','/account'].includes(item.href)))
    .map((item) => ({ ...item, primary: primaryLabels.includes(item.label) }));
  const primaryNavItems = navItems.filter((item) => item.primary);
  const moreNavItems = navItems.filter((item) => !item.primary);

  function matchesPath(item: HrNavItem) {
    return item.active ?? (pathname === item.href || (!item.exact && pathname.startsWith(item.href + '/')));
  }

  // A report or inbox should highlight its own entry, ahead of the parent page.
  const activeHrItem = hrItems?.filter(matchesPath).sort((a, b) => b.href.length - a.href.length)[0];
  const isActive = (item: HrNavItem) => hrItems ? item === activeHrItem : matchesPath(item);

  function closeMenus() {
    setMenuOpen(false);
    setDesktopMoreOpen(false);
  }

  const t = (text: string) => hrLocale ? translateHrNavigation(hrLocale, text) : text;
  const navLabel = hrItems ? t(staff ? 'Staff navigation' : 'HR navigation') : undefined;

  return (
    <>
    <header lang={hrLocale} className="brand-bar sticky top-0 z-50">
      <div className="h-[2px] w-full" style={{ background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.4), transparent)' }} />

      {/* ── Top bar ───────────────────────────────────────────────────── */}
      <div className="container flex items-center justify-between py-3">
        {/* Logo */}
        <PlatformSwitcher current={hrItems ? (staff ? 'staff' : 'hr') : 'opex'} hrLocale={hrLocale} />
        {pulsePending && <Link href="/hr/pulse" className="mx-2 flex shrink-0 items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/25" aria-label={t('Weekly pulse question available')}>
          <span aria-hidden="true" className="h-2 w-2 rounded-full bg-amber-300"/> <span className="hidden sm:inline">{t('Team Pulse')}</span>
        </Link>}

        {/* Desktop nav */}
        <nav aria-label={navLabel} className="hidden xl:flex flex-wrap items-center gap-1 text-sm">
          {primaryNavItems.map((item) => {
            const active = isActive(item);
            return (
              <Link key={item.href} href={item.href} aria-current={hrItems && active ? 'page' : undefined} onClick={hrItems ? closeMenus : undefined}
                className={`rounded-full px-4 py-1.5 font-medium transition-all ${active ? 'text-[#4a1f60] shadow-sm' : 'text-white/80 hover:text-white hover:bg-white/10'}`}
                style={active ? { background: 'rgba(255,255,255,0.95)' } : {}}>
                <span className="relative inline-flex items-center gap-1.5">
                  {t(item.label)}
                  {item.href === '/account' && unreadCount > 0 ? (
                    <span className="flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-bold leading-none text-white">
                      {Math.min(unreadCount, 99)}
                    </span>
                  ) : null}
                </span>
              </Link>
            );
          })}

          {moreNavItems.length > 0 ? (
            <div ref={desktopMoreRef} className="relative">
              <button
                type="button"
                onClick={() => setDesktopMoreOpen((open) => !open)}
                className={`flex items-center gap-1 rounded-full px-4 py-1.5 font-medium transition-all ${desktopMoreOpen || (activeHrItem && !activeHrItem.primary) ? 'bg-white text-[#4a1f60]' : 'text-white/80 hover:bg-white/10 hover:text-white'}`}
                aria-expanded={desktopMoreOpen}
                aria-haspopup={hrItems ? undefined : "menu"}
              >
                {t('More')}
                {unreadCount > 0 && moreNavItems.some((item) => item.href === '/account') ? (
                  <span className="h-2 w-2 rounded-full bg-rose-500 ring-2 ring-[#5c256f]" aria-label={`${unreadCount} unread notifications`} />
                ) : null}
                <svg className={`h-3.5 w-3.5 transition-transform ${desktopMoreOpen ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" />
                </svg>
              </button>

              {desktopMoreOpen ? (
                <div role={hrItems ? undefined : "menu"} className="absolute right-0 top-full mt-2 max-h-[70vh] w-60 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-2 shadow-xl">
                  {moreNavItems.map((item, index) => {
                    const active = isActive(item);
                    return (
                      <Fragment key={item.href}>
                        {item.area && item.area !== moreNavItems[index - 1]?.area && (
                          <h3 className="px-3 pb-1 pt-3 text-xs font-semibold text-violet-800">{t(hrAreas[item.area])}</h3>
                        )}
                        <Link
                          href={item.href}
                          role={hrItems ? undefined : "menuitem"}
                          aria-current={hrItems && active ? 'page' : undefined}
                          onClick={hrItems ? closeMenus : undefined}
                          className={`flex items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${active ? 'bg-sky-50 text-sky-700' : 'text-slate-700 hover:bg-slate-50'}`}
                        >
                          {t(item.label)}
                          {item.href === '/account' && unreadCount > 0 ? (
                            <span className="flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-rose-500 px-1.5 text-[10px] font-bold text-white">
                              {Math.min(unreadCount, 99)}
                            </span>
                          ) : null}
                        </Link>
                      </Fragment>
                    );
                  })}
                </div>
              ) : null}
            </div>
          ) : null}
        </nav>

        {/* Desktop user pill + sign out */}
        {user && (
          <div className="hidden xl:flex items-center gap-2">
            <span className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white"
              style={{ background: 'rgba(255,255,255,0.25)', border: '1px solid rgba(255,255,255,0.2)' }}>
              {user.name.split(' ').map((n) => n[0]).join('').slice(0, 2)}
            </span>
            <button onClick={handleLogout}
              className="rounded-full px-3 py-1.5 text-sm font-medium transition-all hover:bg-white/10"
              style={{ color: 'rgba(255,255,255,0.65)' }}>
              {t('Sign out')}
            </button>
          </div>
        )}

        {/* Mobile: hamburger button */}
        {hrLocale && <div className="ml-auto mr-2 xl:ml-2 xl:mr-0">
          <HrLanguagePicker key={hrLocale} locale={hrLocale} />
        </div>}
        <button
          type="button"
          className="xl:hidden flex shrink-0 h-11 w-11 items-center justify-center rounded-full text-white hover:bg-white/10 transition-colors"
          onClick={() => setMenuOpen((v) => !v)}
          aria-label={t(menuOpen ? 'Close menu' : 'Open menu')}
          aria-expanded={menuOpen}
        >
          {menuOpen ? (
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
            </svg>
          ) : (
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5" />
            </svg>
          )}
        </button>
      </div>

      {/* ── Mobile drawer ─────────────────────────────────────────────── */}
      {menuOpen && (
        <div className="max-h-[calc(100dvh-4rem)] overflow-y-auto xl:hidden border-t border-white/10 pb-4">
          {/* User info */}
          {user && (
            <div className="flex items-center gap-3 px-5 py-3 border-b border-white/10">
              <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                style={{ background: 'rgba(255,255,255,0.25)' }}>
                {user.name.split(' ').map((n) => n[0]).join('').slice(0, 2)}
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-white">{user.name}</p>
                <p className="text-xs" style={{ color: 'rgba(255,255,255,0.6)' }}>
                  {user.role === 'store_staff' ? t('Store') : (user.title || ROLE_LABELS[user.role])}
                </p>
              </div>
            </div>
          )}
          {/* Nav links */}
          <nav aria-label={navLabel} className="flex flex-col px-3 pt-2">
            {navItems.map((item, index) => {
              const active = isActive(item);
              return (
                <Fragment key={item.href}>
                  {item.area && item.area !== navItems[index - 1]?.area && (
                    <h3 className="px-3 pb-1 pt-3 text-xs font-semibold text-white/70">{t(hrAreas[item.area])}</h3>
                  )}
                  <Link href={item.href} aria-current={hrItems && active ? 'page' : undefined} onClick={hrItems ? closeMenus : undefined}
                    className={`flex items-center justify-between rounded-xl px-4 py-3 text-sm font-medium transition-all ${active ? 'bg-white/15 text-white' : 'text-white/75 hover:bg-white/10 hover:text-white'}`}>
                    {t(item.label)}
                    {item.href === '/account' && unreadCount > 0 ? (
                      <span className="flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-rose-500 px-1.5 text-[10px] font-bold text-white">
                        {Math.min(unreadCount, 99)}
                      </span>
                    ) : null}
                  </Link>
                </Fragment>
              );
            })}
          </nav>
          {/* Sign out */}
          {user && (
            <div className="px-3 pt-2 border-t border-white/10 mt-2">
              <button onClick={handleLogout}
                className="w-full rounded-xl px-4 py-3 text-left text-sm font-medium text-white/65 hover:bg-white/10 hover:text-white transition-all">
                {t('Sign out')}
              </button>
            </div>
          )}
        </div>
      )}

      <div className="h-[1px]" style={{ background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.15), transparent)' }} />

      {/* ── Desktop user strip ────────────────────────────────────────── */}
      {user && (
        <div className="hidden xl:flex container items-center justify-end gap-1.5 py-1 text-xs" style={{ color: 'rgba(255,255,255,0.5)' }}>
          <span style={{ color: 'rgba(255,255,255,0.75)' }}>{user.name}</span>
          <span>·</span>
          <span>{user.role === 'store_staff' ? t('Store') : (user.title || ROLE_LABELS[user.role])}</span>
        </div>
      )}
    </header>
    <MobileDock/>
    </>
  );
}
