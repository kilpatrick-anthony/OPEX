'use server';

import { redirect } from 'next/navigation';
import { getHrActor } from '@/lib/hrAccess';
import { parsePulseQuestions } from '@/lib/hrPulse';
import { recordPulse, savePulseSettings } from '@/lib/hrPulseDb';

export async function submitPulse(form: FormData) {
  const actor = await getHrActor();
  const week = String(form.get('week') ?? '');
  const score = Number(form.get('score'));
  const saved = actor ? await recordPulse(actor, week, score) : false;
  redirect('/hr/pulse?result=' + (saved ? 'saved' : 'error'));
}

export async function updatePulseSettings(form: FormData) {
  const actor = await getHrActor();
  const questions = parsePulseQuestions(String(form.get('questions') ?? ''));
  const saved = actor && questions && await savePulseSettings(actor, form.get('enabled') === 'on', questions);
  redirect('/hr/pulse?result=' + (saved ? 'settings' : 'error'));
}
