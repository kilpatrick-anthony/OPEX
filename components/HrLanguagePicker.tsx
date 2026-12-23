'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { hrLanguages, hrLocaleCookie, resolveHrLocale, translateHrNavigation, type HrLocale } from '@/lib/hrLocale';

export function HrLanguagePicker({ locale }: { locale: HrLocale }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [selection, setSelection] = useState(locale);

  function changeLanguage(value: string) {
    const next = resolveHrLocale(value);
    const secure = window.location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `${hrLocaleCookie}=${next}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
    setSelection(next);
    startTransition(() => router.refresh());
  }

  return <label className="shrink-0 rounded-md">
    <span className="sr-only">{translateHrNavigation(locale, 'Language')}</span>
    <select value={selection} disabled={pending} onChange={(event) => changeLanguage(event.target.value)}
      className="max-w-[7rem] rounded-lg border border-white/30 bg-[#4a1f60] px-2 py-1.5 text-xs font-medium text-white sm:max-w-none">
      {Object.entries(hrLanguages).map(([code, name]) => <option key={code} value={code} lang={code}>{name}</option>)}
    </select>
  </label>;
}
