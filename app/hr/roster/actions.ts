'use server';

import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { getHrActor } from '@/lib/hrAccess';
import { clockMinutes } from '@/lib/hrAttendance';
import { changeShift, draftShift, punch } from '@/lib/hrRosterDb';
import { dublinDate } from '@/lib/hrTypes';
import { formId, isDate } from '@/lib/peopleDevelopmentDb';

export async function rosterAction(data: FormData) {
  const actor = await getHrActor();
  if (!actor) redirect('/hr');
  const field = (name: string) => String(data.get(name) ?? '');
  const action = field('action');
  const id = formId(field('id'));
  const store = formId(field('store'));
  const person = formId(field('person'));
  const day = field('day');
  const from = field('from');
  const to = field('to');
  let date = isDate(field('week')) ? field('week') : dublinDate();
  let success = false;
  try {
    if (action === 'draft' && store && person && isDate(day) && day >= dublinDate()
        && clockMinutes(from) !== null && clockMinutes(to) !== null && from !== to) {
      success = await draftShift(actor, store, person, day, from, to);
      if (success) date = day;
    } else if (store && id && (action === 'cancel' || action === 'publish')) {
      success = await changeShift(actor, store, id, action === 'publish');
    } else if (!store && id && (action === 'in' || action === 'out')) {
      success = await punch(actor, id, action === 'in');
    }
  } catch {
    redirect('/hr/roster?result=retry');
  }
  revalidatePath('/hr/roster');
  const result = success ? action : action === 'draft' ? 'invalid' : 'stale';
  redirect(`/hr/roster?date=${date}&store=${store ?? ''}&result=${result}`);
}
