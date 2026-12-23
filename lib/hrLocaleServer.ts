import 'server-only';

import { cookies } from 'next/headers';
import { hrLocaleCookie, hrNavigationMessages, makeHrTranslator, resolveHrLocale, type HrLocale } from './hrLocale';
import { hrLessonMessages } from './hrLessonMessages';
import { hrSurveyMessages } from './hrSurveyMessages';
import { hrStaffMessages } from './hrStaffMessages';

export function getHrLocale() {
  return resolveHrLocale(cookies().get(hrLocaleCookie)?.value);
}
export const translateHrText = makeHrTranslator([...hrNavigationMessages, ...hrStaffMessages, ...hrLessonMessages, ...hrSurveyMessages]);

export function getHrText(locale = getHrLocale()) {
  return (english: string, values?: Record<string, string | number>) => translateHrText(locale, english, values);
}

export function formatHrDate(locale: HrLocale, date: string) {
  const value = new Date(`${date}T00:00:00Z`);
  if (!Number.isFinite(value.valueOf())) return date;
  return new Intl.DateTimeFormat(locale === 'en' ? 'en-IE' : locale === 'pt' ? 'pt-BR' : locale, {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
  }).format(value);
}
