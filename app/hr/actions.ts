'use server';
import { readStarterPolicy } from '@/lib/starterPolicyServer';
import { starterItems } from '@/lib/starterPolicy';


import { randomBytes } from 'node:crypto';
import { hashPassword } from '@/lib/password';
import { redirect } from 'next/navigation';
import { getHrActor, getHrPerson, manages } from '@/lib/hrAccess';
import { hrDatabase } from '@/lib/hrDb';
import { recordKinds, statusByKind, type RecordKind, type RecordStatus } from '@/lib/hrTypes';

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
  const editsSecondaryLocations = form.get('edit_secondary_locations') === 'yes';
  const submittedLocations = form.getAll('secondary_store').map((entry) => typeof entry === 'string' ? positive(entry) : null);
  const secondaryStores = [...new Set(submittedLocations.filter((location): location is number => location !== null && location !== store))];
  const start = date(value(form, 'start'));
  const email = value(form, 'create_email').toLowerCase();
  const archived = form.get('archived') === 'on';
  const adminDirectory = form.get('directory') === 'yes';
  const error = (reason: string): never => adminDirectory
    ? redirect(`/admin/people?${id ? `edit=${id}&` : 'add=1&'}error=${reason}`)
    : fail(id ?? undefined);
  if (!name || name.length > 120 || title.length > 100 || start === undefined ||
      (email && (user || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)))) return error('fields');

  const sql = await hrDatabase();
  if (user && !(await sql`SELECT 1 FROM users WHERE id = ${user} AND role <> 'manager'
    AND (isactive OR id = (SELECT user_id FROM hr_people WHERE id = ${id}))`).length) return error('login');
  if (store && !(await sql`SELECT 1 FROM stores WHERE id = ${store} AND (isactive OR id = (SELECT store_id FROM hr_people WHERE id = ${id}))`).length) return error('fields');
  if (editsSecondaryLocations && (submittedLocations.includes(null) || secondaryStores.length && (await sql`
    SELECT id FROM stores WHERE id = ANY(${secondaryStores}::integer[]) AND (
      isactive OR id = ANY(COALESCE((SELECT secondary_store_ids FROM hr_people WHERE id = ${id}), ARRAY[]::integer[]))
    )
  `).length !== secondaryStores.length)) return error('locations');
  const password = email ? await hashPassword(randomBytes(32).toString('base64url')) : null;
  const checklist = !id && form.get('checklist') === 'on' ? starterItems((await readStarterPolicy()).policy,title) : [];
  let saved: number;
  try {
    const [result] = await sql`
      WITH prior AS (
        SELECT id, user_id FROM hr_people WHERE id = ${id} FOR UPDATE
      ), new_login AS (
        INSERT INTO users (name, email, password, role, title, storeid, portalaccess, isactive)
        SELECT ${name}, ${email}, ${password}, 'employee', ${title}, ${store}, 'hr', true
        WHERE ${email} <> '' AND (${id}::integer IS NULL OR EXISTS (SELECT 1 FROM prior))
        RETURNING id
      ), selected_login AS (
        SELECT COALESCE((SELECT id FROM new_login), ${user}::integer) AS id
      ), updated AS (
        UPDATE hr_people p SET name = ${name}, title = ${title}, user_id = selected_login.id, store_id = ${store}, start_date = ${start},
          secondary_store_ids = CASE WHEN ${editsSecondaryLocations} THEN ${secondaryStores}::integer[]
            ELSE array_remove(p.secondary_store_ids, ${store}::integer) END,
          archived_at = CASE WHEN ${archived} THEN COALESCE(p.archived_at, now()) END
        FROM prior, selected_login WHERE p.id = prior.id RETURNING p.id
      ), inserted AS (
        INSERT INTO hr_people (name, title, user_id, store_id, start_date, secondary_store_ids)
        SELECT ${name}, ${title}, id, ${store}, ${start}, ${editsSecondaryLocations ? secondaryStores : []}::integer[] FROM selected_login WHERE ${id}::integer IS NULL
        RETURNING id
      ), changed AS (
        SELECT id FROM updated UNION ALL SELECT id FROM inserted
      ), remove_old_lead_scope AS (
        DELETE FROM hr_store_leads
        WHERE user_id = (SELECT user_id FROM prior)
          AND user_id IS DISTINCT FROM (SELECT id FROM selected_login) AND EXISTS (SELECT 1 FROM changed)
      ), seeded AS (
        INSERT INTO hr_records (person_id, kind, title, status, due_date)
        SELECT changed.id, item.value->>0, item.value->>1, 'open', ${start}::date + (item.value->>2)::integer FROM changed
        CROSS JOIN LATERAL jsonb_array_elements(${JSON.stringify(checklist)}::jsonb) item(value)
      )
      INSERT INTO hr_events (person_id, actor, event)
        SELECT id, ${actor.id}, ${id ? 'Profile updated' : 'Profile created'} FROM changed RETURNING person_id
    `;
    saved = Number(result?.person_id);
  } catch (problem) {
    if ((problem as { code?: string }).code === '23505') return error('duplicate');
    throw problem;
  }

  if (!saved) return error('fields');
  if (adminDirectory) redirect(`/admin/people?edit=${saved}&saved=${email ? 'login' : '1'}`);
  return show(saved);
}

export async function setLeadStore(form: FormData) {
  const actor = await getHrActor();
  const id = positive(value(form, 'person'));
  const store = positive(value(form, 'store'));
  if (!actor?.isAdmin || !id || !store) return fail();
  const person = await getHrPerson(actor, id);
  if (!person?.user_id || person.archived_at) return fail(id);
  const sql = await hrDatabase();
  const remove = form.get('intent') === 'remove';
  if (!remove && !(await sql`
    SELECT 1 FROM stores s, users u WHERE s.id = ${store} AND s.isactive
      AND u.id = ${person.user_id} AND u.isactive AND u.role <> 'manager'
  `).length) return fail(id);
  if (remove) {
    await sql`WITH changed AS (DELETE FROM hr_store_leads WHERE user_id = ${person.user_id} AND store_id = ${store} RETURNING store_id)
      INSERT INTO hr_events (person_id, actor, event) SELECT ${id}, ${actor.id}, 'Store lead access removed' FROM changed`;
  } else {
    await sql`WITH changed AS (INSERT INTO hr_store_leads (user_id, store_id) VALUES (${person.user_id}, ${store}) ON CONFLICT DO NOTHING RETURNING store_id)
      INSERT INTO hr_events (person_id, actor, event) SELECT ${id}, ${actor.id}, 'Store lead access granted' FROM changed`;
  }
  if (form.get('directory') === 'yes') redirect(`/admin/people?edit=${id}&saved=1`);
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

