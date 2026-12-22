'use server';

import { redirect } from 'next/navigation';
import { getHrActor, getHrPerson, manages } from '@/lib/hrAccess';
import { hrDatabase } from '@/lib/hrDb';
import { coreChecklist, recordKinds, statusByKind, type RecordKind, type RecordStatus } from '@/lib/hrTypes';

const fail = (id?: number): never => redirect(id ? `/hr?person=${id}&error=1` : '/hr?error=1');
const show = (id: number): never => redirect(`/hr?person=${id}&saved=1`);
const value = (form: FormData, key: string) => String(form.get(key) ?? '').trim();

function positive(raw: string) {
  const num = Number(raw);
  return Number.isInteger(num) && num > 0 && num <= 2_147_483_647 ? num : null;
}

function date(raw: string) {
  if (!raw) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw) || raw.startsWith('0000')) return undefined;
  const parsed = new Date(raw);
  return Number.isNaN(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== raw ? undefined : raw;
}

export async function saveProfile(form: FormData) {
  const actor = await getHrActor();
  if (!actor?.isAdmin) return fail();
  const id = positive(value(form, 'person'));
  const name = value(form, 'name');
  const title = value(form, 'title');
  const user = positive(value(form, 'user'));
  const store = positive(value(form, 'store'));
  const start = date(value(form, 'start'));
  if (!name || name.length > 120 || title.length > 100 || start === undefined) return fail(id ?? undefined);
  const sql = await hrDatabase();
  if (user && !(await sql`SELECT 1 FROM users WHERE id = ${user} AND (isactive OR id = (SELECT user_id FROM hr_people WHERE id = ${id}))`).length) return fail(id ?? undefined);
  if (store && !(await sql`SELECT 1 FROM stores WHERE id = ${store} AND (isactive OR id = (SELECT store_id FROM hr_people WHERE id = ${id}))`).length) return fail(id ?? undefined);
  if (user && (await sql`SELECT 1 FROM hr_people WHERE user_id = ${user} AND id IS DISTINCT FROM ${id}::integer`).length) return fail(id ?? undefined);

  if (id) {
    const archived = form.get('archived') === 'on';
    const rows = await sql`
      WITH prior AS (
        SELECT user_id FROM hr_people WHERE id = ${id} FOR UPDATE
      ), changed AS (
        UPDATE hr_people SET name = ${name}, title = ${title}, user_id = ${user}, store_id = ${store}, start_date = ${start},
          archived_at = CASE WHEN ${archived} THEN COALESCE(archived_at, now()) ELSE NULL END
        WHERE id = ${id} RETURNING id
      ), remove_old_lead_scope AS (
        DELETE FROM hr_store_leads
        WHERE user_id = (SELECT user_id FROM prior)
          AND user_id IS DISTINCT FROM ${user}::integer AND EXISTS(SELECT 1 FROM changed)
      )
      INSERT INTO hr_events (person_id, actor, event)
        SELECT id, ${actor.id}, 'Profile updated' FROM changed RETURNING person_id
    `;
    return rows.length ? show(id) : fail();
  }

  const checklist = form.get('checklist') === 'on' ? coreChecklist : [];
  const [created] = await sql`
    WITH person AS (
      INSERT INTO hr_people (name, title, user_id, store_id, start_date) VALUES (${name}, ${title}, ${user}, ${store}, ${start})
      RETURNING id
    ), seeded AS (
      INSERT INTO hr_records (person_id, kind, title, status)
      SELECT person.id, item.value->>0, item.value->>1, 'open' FROM person
      CROSS JOIN LATERAL jsonb_array_elements(${JSON.stringify(checklist)}::jsonb) item(value)
    )
    INSERT INTO hr_events (person_id, actor, event)
      SELECT id, ${actor.id}, 'Profile created' FROM person RETURNING person_id
  `;
  return show(Number(created.person_id));
}

export async function setLeadStore(form: FormData) {
  const actor = await getHrActor();
  const id = positive(value(form, 'person'));
  const store = positive(value(form, 'store'));
  if (!actor?.isAdmin || !id || !store) return fail();
  const person = await getHrPerson(actor, id);
  if (!person?.user_id || person.archived_at) return fail(id);
  const sql = await hrDatabase();
  if (!(await sql`SELECT 1 FROM stores WHERE id = ${store} AND isactive`).length) return fail(id);
  if (form.get('intent') === 'remove') {
    await sql`WITH changed AS (DELETE FROM hr_store_leads WHERE user_id = ${person.user_id} AND store_id = ${store} RETURNING store_id)
      INSERT INTO hr_events (person_id, actor, event) SELECT ${id}, ${actor.id}, 'Store lead access removed' FROM changed`;
  } else {
    await sql`WITH changed AS (INSERT INTO hr_store_leads (user_id, store_id) VALUES (${person.user_id}, ${store}) ON CONFLICT DO NOTHING RETURNING store_id)
      INSERT INTO hr_events (person_id, actor, event) SELECT ${id}, ${actor.id}, 'Store lead access granted' FROM changed`;
  }
  return show(id);
}

export async function saveRecord(form: FormData) {
  const actor = await getHrActor();
  const personId = positive(value(form, 'person'));
  if (!actor || !personId) return fail();
  const person = await getHrPerson(actor, personId);
  if (!person || person.archived_at || !manages(actor, person)) return fail();
  const kind = value(form, 'kind') as RecordKind;
  const status = value(form, 'status') as RecordStatus;
  const title = value(form, 'title');
  const due = date(value(form, 'due'));
  const notes = value(form, 'notes');
  const scoreText = value(form, 'score');
  const score = positive(scoreText);
  const employeeOwner = form.get('employee_owner') === 'on';
  const visible = form.get('employee_visible') === 'on';
  const id = positive(value(form, 'record'));
  const version = positive(value(form, 'version'));
  if (!Object.hasOwn(recordKinds, kind) || !statusByKind[kind].includes(status) || !title || title.length > 120 ||
      notes.length > 6000 || due === undefined || (scoreText && (!score || score > 5 || !['review', 'probation'].includes(kind))) ||
      (['permit', 'document'].includes(kind) && !actor.isDirector)) return fail(personId);

  const upload = form.get('pdf');
  const file = upload instanceof File && upload.size ? upload : null;
  let contents: string | null = null;
  if (file) {
    if (!actor.isDirector || file.size > 2_000_000) return fail(personId);
    const bytes = Buffer.from(await file.arrayBuffer());
    if (bytes.subarray(0, 5).toString('ascii') !== '%PDF-') return fail(personId);
    contents = bytes.toString('base64');
  }
  if (kind === 'document' && !id && !contents) return fail(personId);

  const sql = await hrDatabase();
  // Keep the record, its optional PDF and the audit event in one statement.
  const rows = await sql`
    WITH input AS (
      SELECT ${id}::integer AS id, ${personId}::integer AS person_id, ${kind}::text AS kind,
        ${title}::text AS title, ${status}::text AS status, ${due}::date AS due_date,
        ${notes}::text AS notes, ${score}::integer AS score, ${employeeOwner}::boolean AS employee_owner,
        ${visible}::boolean AS visible
    ), edited AS (
      UPDATE hr_records r SET title = i.title, status = i.status, due_date = i.due_date, notes = i.notes,
        score = i.score, employee_owner = i.employee_owner, employee_visible = i.visible, version = r.version + 1,
        acknowledged_at = CASE WHEN r.title = i.title AND r.status = i.status AND r.notes = i.notes
          AND r.score IS NOT DISTINCT FROM i.score AND r.employee_visible = i.visible THEN r.acknowledged_at END
      FROM input i WHERE r.id = i.id AND r.person_id = i.person_id AND r.kind = i.kind
        AND r.version = ${version}
      RETURNING r.id
    ), inserted AS (
      INSERT INTO hr_records (person_id, kind, title, status, due_date, notes, score, employee_owner, employee_visible)
      SELECT person_id, kind, title, status, due_date, notes, score, employee_owner, visible FROM input WHERE id IS NULL
      RETURNING id
    ), changed AS (
      SELECT id FROM edited UNION ALL SELECT id FROM inserted
    ), attachment AS (
      INSERT INTO hr_files (record_id, contents, employee_visible)
      SELECT id, decode(${contents}::text, 'base64'), ${visible && form.get('share_pdf') === 'on'} FROM changed
      WHERE ${contents}::text IS NOT NULL
      ON CONFLICT (record_id) DO UPDATE SET contents = excluded.contents, employee_visible = excluded.employee_visible
    )
    INSERT INTO hr_events (person_id, record_id, actor, event)
    SELECT ${personId}, id, ${actor.id}, ${id ? 'Record updated' : 'Record created'} FROM changed RETURNING record_id
  `;
  return rows.length ? show(personId) : fail(personId);
}

export async function employeeUpdate(form: FormData) {
  const actor = await getHrActor();
  const id = positive(value(form, 'record'));
  if (!actor?.personId || !id) return fail();
  const person = actor.personId;
  const intent = value(form, 'intent');
  const sql = await hrDatabase();
  const rows = await sql`
    WITH changed AS (
      UPDATE hr_records r SET
        acknowledged_at = CASE WHEN ${intent} = 'acknowledge' THEN now() ELSE acknowledged_at END,
        status = CASE WHEN ${intent} = 'progress' THEN 'in_progress'
                      WHEN ${intent} = 'submit' THEN 'submitted' ELSE status END,
        version = version + 1
      WHERE r.id = ${id} AND r.person_id = ${person} AND r.employee_visible
      AND ((${intent} = 'acknowledge' AND r.kind IN ('review', 'probation') AND r.status = 'published' AND r.acknowledged_at IS NULL)
        OR (${intent} = 'progress' AND r.kind = 'goal' AND r.employee_owner AND r.status = 'open')
        OR (${intent} = 'submit' AND r.kind IN ('training', 'requirement') AND r.status IN ('open', 'in_progress')))
      RETURNING id
    )
    INSERT INTO hr_events (person_id, record_id, actor, event)
    SELECT ${person}, id, ${actor.id}, ${intent} FROM changed RETURNING record_id
  `;
  return rows.length ? show(person) : fail(person);
}
