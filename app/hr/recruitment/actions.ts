'use server';

import { redirect } from 'next/navigation';
import { getHrActor } from '@/lib/hrAccess';
import { recruitmentDb, validApplicationLink } from '@/lib/hrRecruitment';
import { dublinDate } from '@/lib/hrTypes';
import { isDate } from '@/lib/peopleDevelopmentDb';

export async function savePosting(previous: string, form: FormData): Promise<string> {
  const actor = await getHrActor();
  if (!actor?.isDirector) redirect('/portal');
  const field = (key: string) => String(form.get(key) ?? '').trim();
  const id = field('id');
  const revision = Number(field('revision'));
  const state = field('state');
  const title = field('title');
  const description = field('description');
  const location = field('location');
  const employer = field('employer');
  const terms = field('terms');
  const link = field('apply_url');
  const closing = field('closing') || null;
  if (!['draft','published','template','closed'].includes(state) ||
      !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id) ||
      !Number.isSafeInteger(revision) || revision < 0) return 'Refresh and try again.';
  if (!title || !description || title.length > 120 || description.length > 15000 ||
      [location, employer, terms].some(value => value.length > 200)) return 'Check the title, description and job details.';
  if (link && (link.length > 2048 || !validApplicationLink(link))) return 'Use an HTTPS application link.';
  if (closing && !isDate(closing)) return 'Choose a valid closing date.';
  if (state === 'published') {
    if (!location || !employer || !link) return 'Add the location, employer and application link before publishing.';
    if (closing && closing < dublinDate()) return 'Choose a closing date today or later.';
  }
  const sql = await recruitmentDb();
  const saved = revision === 0
    ? await sql`INSERT INTO hr_vacancies
        (id,title,description,location,employer,terms,apply_url,closing,state,updated_by)
        VALUES (${id},${title},${description},${location},${employer},${terms},${link},${closing},${state},${actor.id})
        ON CONFLICT DO NOTHING RETURNING id`
    : await sql`UPDATE hr_vacancies SET title=${title}, description=${description},
        location=${location}, employer=${employer}, terms=${terms}, apply_url=${link},
        closing=${closing}, state=${state}, updated_by=${actor.id}, updated_at=now(), revision=revision+1
        WHERE id=${id} AND revision=${revision} AND (state='template')=(${state}::text='template')
        RETURNING id`;
  if (!saved.length) return 'This record has already been saved or changed. Reload before editing again.';
  redirect('/hr/recruitment?view=' + state);
}
