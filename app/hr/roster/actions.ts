'use server';

import { saveLimits } from '@/lib/hourReview';
import { openShiftAction } from '@/lib/openShifts';
import { savingRules, coordinates } from '@/lib/rosterRules';
import { notifyShifts } from '@/lib/rosterPush';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { getHrActor } from '@/lib/hrAccess';
import { planAction } from '@/lib/rosterPlanning';
import { minutesField, reviewAction } from '@/lib/shiftReview';
import { clockMinutes } from '@/lib/hrAttendance';
import { changeShift, draftShift, punch } from '@/lib/hrRosterDb';
import { dublinDate } from '@/lib/hrTypes';
import { formId, isDate } from '@/lib/peopleDevelopmentDb';

export async function rosterAction(data: FormData) {
  const actor = await getHrActor();
  if (!actor) redirect('/hr');
  const field = (name: string) => String(data.get(name) ?? '');
  const action = field('action') === 'draft' && field('person') === 'open' ? 'offer' : field('action');
  const openAction = ['offer', 'claim', 'unclaim', 'assign', 'pass', 'closeOffer'].includes(action);
  const id = formId(field('id'));
  const store = formId(field('store'));
  const person = formId(field('person'));
  const day = field('day');
  const from = field('from');
  const to = field('to');
  let date = isDate(field('week')) ? field('week') : dublinDate();
  const version = formId(field('version'));
  const planned = minutesField(field('planned'));
  let success = false;
  try {
    if (action === 'limits' && store && person) {
      success = await saveLimits(actor, store, person, data);
    } else if (openAction) {
      success = await openShiftAction(actor, data, action);
      if (success && action === 'offer') date = day;
    } else if (['entry', 'coverage', 'radius'].includes(action)) {
      success = await savingRules(actor, data);
    } else if (
      action === 'draft' &&
      planned !== null &&
      store &&
      person &&
      isDate(day) &&
      day >= dublinDate() &&
      clockMinutes(from) !== null &&
      clockMinutes(to) !== null &&
      from !== to
    ) {
      success = await draftShift(actor, store, person, day, from, to, planned);
      if (success) date = day;
    } else if (store && id && version && (action === 'cancel' || action === 'publish')) {
      success = await changeShift(actor, store, id, action === 'publish', version);
      if (success)
        await notifyShifts([id], action === 'publish' ? 'published' : 'cancelled').catch(() =>
          console.warn('Roster alerts unavailable'),
        );
    } else if (!store && id && version && (action === 'in' || action === 'out')) {
      success = await punch(
        actor,
        id,
        action === 'in',
        version,
        coordinates(field('lat'), field('lng'), field('accuracy')),
      );
    } else {
      success = [
        'holiday',
        'grant',
        'decline',
        'retract',
        'budget',
        'template',
        'apply',
        'copy',
        'move',
      ].includes(action)
        ? await planAction(actor, data)
        : await reviewAction(actor, data);
    }
  } catch {
    redirect(`/hr/roster?date=${date}&store=${store ?? ''}&result=retry`);
  }
  revalidatePath('/hr/roster');
  const result = success
    ? action
    : action === 'limits'
      ? 'limitError'
      : openAction
        ? 'offerError'
        : ['apply', 'copy', 'move'].includes(action)
          ? 'conflict'
          : action === 'template'
            ? 'duplicate'
            : action === 'draft'
              ? 'invalid'
              : action === 'in'
                ? 'checkIn'
                : action === 'entry'
                  ? 'entryError'
                  : 'stale';
  redirect(`/hr/roster?date=${date}&store=${store ?? ''}&result=${result}`);
}
