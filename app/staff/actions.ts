'use server';

import { redirect } from 'next/navigation';
import { sendBusinessIdeaMail } from '@/lib/businessIdeaMail';
import { getInternalUser } from '@/lib/internalUser';
import { addBusinessIdea, addStaffFeedback, ideaStatuses, staffInputDatabase, validSubmissionId } from '@/lib/staffInputDb';

const value = (form: FormData, key: string) => String(form.get(key) ?? '').trim();

export async function submitFeedback(form: FormData) {
  if (!await getInternalUser()) redirect('/login?next=feedback');
  const message = value(form, 'message');
  const id = value(form, 'submission');
  if (message.length < 10 || message.length > 4000 || !validSubmissionId(id)) redirect('/staff/feedback?error=fields');
  const saved = await addStaffFeedback(id, message);
  redirect(saved ? '/staff/feedback?sent=1' : '/staff/feedback?error=busy');
}

async function saveIdea(form: FormData, publicForm: boolean) {
  if (publicForm) {
    if (process.env.BERRY_GOOD_IDEAS_PUBLIC !== 'true') redirect('https://oakberry.ie/berrygoodideas');
  } else if (!await getInternalUser()) redirect('/login?next=ideas');
  const url = publicForm ? '/berrygoodideas' : '/staff/ideas';
  if (publicForm && value(form, 'website')) redirect(`${url}?sent=1`);

  const id = value(form, 'submission');
  const title = value(form, 'title');
  const idea = value(form, 'idea');
  const benefit = value(form, 'benefit');
  const contact = value(form, 'contact');
  if (!validSubmissionId(id) || title.length < 3 || title.length > 100 || idea.length < 10 || idea.length > 4000 ||
    benefit.length < 3 || benefit.length > 1000 || (contact && (contact.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact)))) {
    redirect(`${url}?error=fields`);
  }
  const saved = await addBusinessIdea({ id, title, idea, benefit, contact: contact || null, publicForm });
  if (saved) {
    try {
      await sendBusinessIdeaMail(id);
    } catch {
      console.error('Berry Good Ideas notifications are pending.');
    }
  }
  redirect(`${url}?${saved ? 'sent=1' : 'error=busy'}`);
}

export async function submitStaffIdea(form: FormData) {
  return saveIdea(form, false);
}

export async function submitPublicIdea(form: FormData) {
  return saveIdea(form, true);
}

export async function changeFeedbackStatus(form: FormData) {
  const user = await getInternalUser();
  if (!user || !['director', 'super_admin'].includes(user.role)) redirect('/portal');
  const id = value(form, 'id');
  const reviewed = value(form, 'reviewed');
  if (validSubmissionId(id) && ['yes', 'no'].includes(reviewed)) {
    const sql = await staffInputDatabase();
    await sql`UPDATE staff_feedback SET reviewed = ${reviewed === 'yes'} WHERE id = ${id}::uuid`;
  }
  redirect('/staff/feedback/inbox');
}

export async function changeIdeaStatus(form: FormData) {
  const user = await getInternalUser();
  if (!user || !['director', 'super_admin'].includes(user.role)) redirect('/portal');
  const id = value(form, 'id');
  const status = value(form, 'status');
  if (validSubmissionId(id) && Object.hasOwn(ideaStatuses, status)) {
    const sql = await staffInputDatabase();
    await sql`UPDATE business_ideas SET status = ${status} WHERE id = ${id}::uuid`;
  }
  redirect('/staff/ideas/inbox');
}
