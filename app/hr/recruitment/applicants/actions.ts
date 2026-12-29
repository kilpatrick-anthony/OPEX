'use server';

import { redirect } from 'next/navigation';
import { getHrActor } from '@/lib/hrAccess';
import { recruitmentDb, stages } from '@/lib/hrRecruitment';
import { coreChecklist } from '@/lib/hrTypes';
import { isDate } from '@/lib/peopleDevelopmentDb';

export async function review(form: FormData) {
  const actor = await getHrActor();
  if (!actor?.isDirector) redirect('/portal');
  const field = (key: string) => String(form.get(key) ?? '').trim();
  const id = field('id');
  const rev = Number(field('revision'));
  const home = '/hr/recruitment/applicants';
  if (!Number.isSafeInteger(rev) || rev < 1 || rev > 2147483647) redirect(home);
  const target = home + '?candidate=' + encodeURIComponent(id);
  const sql = await recruitmentDb();
  if (field('action') === 'hire') {
    if (!actor.isAdmin) redirect('/portal');
    const start = field('start');
    const store = Number(field('store'));
    const title = field('title');
    if (!isDate(start) || !title || title.length > 100 || !Number.isInteger(store) || store < 1 || store > 2147483647)
      redirect(target + '&result=invalid');
    const [, result] = await sql.transaction([
      sql`SELECT pg_advisory_xact_lock(56431925)`,
      sql`WITH candidate AS (
        SELECT a.* FROM hr_applications a
        WHERE a.id::text=${id} AND a.stage='Accepted' AND a.revision=${rev} AND a.person_id IS NULL
          AND EXISTS(SELECT FROM stores WHERE id=${store} AND isactive)
          AND NOT EXISTS(SELECT FROM hr_people p LEFT JOIN hr_profile_contacts c ON c.person_id=p.id
            LEFT JOIN users u ON u.id=p.user_id WHERE lower(c.email)=a.email OR lower(u.email)=a.email
            OR lower(trim(p.name))=lower(a.name))
        FOR UPDATE
      ), employee AS (
        INSERT INTO hr_people(name,title,store_id,start_date)
        SELECT name,${title},${store},${start}::date FROM candidate RETURNING id
      ), contact AS (
        INSERT INTO hr_profile_contacts(person_id,email,phone,address,postcode,country)
        SELECT employee.id,email,phone,'','','' FROM employee CROSS JOIN candidate
      ), checklist AS (
        INSERT INTO hr_records(person_id,kind,title,status)
        SELECT employee.id,item.value->>0,item.value->>1,'open' FROM employee
        CROSS JOIN jsonb_array_elements(${JSON.stringify(coreChecklist)}::jsonb) item(value)
      ), audit AS (
        INSERT INTO hr_events(person_id,actor,event)
        SELECT id,${actor.id},'Profile created from accepted application' FROM employee
      )
      UPDATE hr_applications SET person_id=employee.id,stage='Hired',revision=revision+1,
        changed_at=now(),changed_by=${actor.id} FROM employee
      WHERE hr_applications.id::text=${id} RETURNING person_id`,
    ]);
    if (!result.length) redirect(target + '&result=check');
    redirect('/hr?person=' + result[0].person_id + '&saved=1');
  }
  const stage = field('stage');
  const interview = field('interview');
  const offer = field('offer');
  const notes = field('notes');
  if (!stages.some(value => value === stage) || notes.length > 4000 || offer.length > 2000 ||
      (interview && (!isDate(interview.slice(0,10)) || !/^.{10}T([01]\d|2[0-3]):[0-5]\d$/.test(interview))) ||
      (stage === 'Interview' && !interview) || (['Offer','Accepted'].includes(stage) && !offer))
    redirect(target + '&result=invalid');
  const saved = await sql`UPDATE hr_applications SET stage=${stage}, interview=${interview || null},
    offer=${offer}, notes=${notes}, changed_at=now(), changed_by=${actor.id}, revision=revision+1
    WHERE id::text=${id} AND revision=${rev} AND person_id IS NULL RETURNING id`;
  redirect(target + (saved.length ? '&result=saved' : '&result=check'));
}
