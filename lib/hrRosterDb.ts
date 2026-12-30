import 'server-only';

import { scope } from '@/lib/companyServer';
import { hrDatabase } from '@/lib/hrDb';
import type { HrActor } from '@/lib/hrAccess';

let ready: Promise<unknown> | undefined;

async function rosterDatabase() {
  const sql = await hrDatabase();
  ready ??= sql.transaction([
    sql`SELECT pg_advisory_xact_lock(56431945)`,
    sql`CREATE TABLE IF NOT EXISTS hr_roster_shifts (
      id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      scope text NOT NULL,
      store_id integer NOT NULL REFERENCES stores(id),
      person_id integer NOT NULL REFERENCES hr_people(id),
      starts timestamptz NOT NULL,
      ends timestamptz NOT NULL CHECK (ends > starts),
      created_by integer NOT NULL REFERENCES users(id),
      created_at timestamptz NOT NULL DEFAULT now(),
      published_at timestamptz,
      published_by integer REFERENCES users(id),
      cancelled_at timestamptz,
      cancelled_by integer REFERENCES users(id),
      clock_in timestamptz,
      clock_out timestamptz,
      CHECK (clock_out IS NULL OR (clock_in IS NOT NULL AND clock_out >= clock_in))
    )`,
    sql`CREATE INDEX IF NOT EXISTS hr_roster_week ON hr_roster_shifts(scope,store_id,starts)`,
    sql`CREATE INDEX IF NOT EXISTS hr_roster_person ON hr_roster_shifts(scope,person_id,starts)`,
    sql`CREATE UNIQUE INDEX IF NOT EXISTS hr_roster_open ON hr_roster_shifts(scope,person_id)
        WHERE clock_in IS NOT NULL AND clock_out IS NULL`,
  ]).catch(error => { ready = undefined; throw error; });
  await ready;
  return sql;
}

export type Shift = {
  id: number;
  name: string;
  store: string;
  day: string;
  starts: string;
  ends: string;
  published: boolean;
  can_start: boolean;
  clock_in: string | null;
  clock_out: string | null;
};

export async function rosterWeek(actor: HrActor, requested: number | null, start: string, end: string) {
  const sql = await rosterDatabase();
  const stores = await sql`SELECT id,name FROM stores WHERE isactive AND
    (${actor.isDirector} OR id = ANY(${actor.stores}::integer[])) ORDER BY name` as {id:number; name:string}[];
  const store = stores.find(item => item.id === requested) ?? (actor.personId ? undefined : stores[0]);
  const [people, shifts] = await Promise.all([
    store ? sql`SELECT id,name FROM hr_people WHERE archived_at IS NULL
      AND (store_id = ${store.id} OR ${store.id} = ANY(secondary_store_ids)) ORDER BY name` : [],
    sql`SELECT r.id,p.name,s.name AS store, (starts AT TIME ZONE 'Europe/Dublin')::date::text AS day,
      starts, ends, published_at IS NOT NULL AS published, clock_in, clock_out,
      now() BETWEEN starts - interval '1 hour' AND ends AS can_start
      FROM hr_roster_shifts r JOIN stores s ON s.id=r.store_id JOIN hr_people p ON p.id=r.person_id
      WHERE r.scope=${scope} AND cancelled_at IS NULL
      AND (CASE WHEN ${Boolean(store)} THEN r.store_id=${store?.id ?? null}
           ELSE r.person_id=${actor.personId} AND published_at IS NOT NULL END)
      AND ((starts AT TIME ZONE 'Europe/Dublin')::date BETWEEN ${start}::date AND ${end}::date
        OR (${!store} AND (clock_in IS NOT NULL AND clock_out IS NULL
            OR clock_in IS NULL AND now() BETWEEN starts - interval '1 hour' AND ends)))
      ORDER BY starts,p.name,r.id`,
  ]);
  return { stores, store, people: people as {id:number; name:string}[], shifts: shifts as Shift[] };
}

export async function draftShift(actor: HrActor, store: number, person: number, day: string, from: string, to: string) {
  if (!actor.isDirector && !actor.stores.includes(store)) return false;
  const sql = await rosterDatabase();
  // Serialise competing schedules for this person, including shifts at secondary stores.
  const [, rows] = await sql.transaction([
    sql`SELECT pg_advisory_xact_lock(56431946, ${person}::integer)`,
    sql`WITH times AS (
      SELECT ${day}::date + ${from}::time AS a,
             ${day}::date + ${to}::time + CASE WHEN ${to}::time < ${from}::time
               THEN interval '1 day' ELSE interval '0' END AS b
    ), bounds AS (
      SELECT *, a AT TIME ZONE 'Europe/Dublin' AS lo, b AT TIME ZONE 'Europe/Dublin' AS hi FROM times
    )
    INSERT INTO hr_roster_shifts(scope,store_id,person_id,starts,ends,created_by)
    SELECT ${scope},s.id,p.id,lo,hi,${actor.id} FROM bounds, hr_people p, stores s
    WHERE p.id=${person} AND p.archived_at IS NULL AND s.id=${store} AND s.isactive
      AND (p.store_id=s.id OR s.id=ANY(p.secondary_store_ids))
      AND (p.start_date IS NULL OR p.start_date <= ${day}::date)
      AND hi > lo AND hi > now()
      AND lo AT TIME ZONE 'Europe/Dublin'=a AND hi AT TIME ZONE 'Europe/Dublin'=b
      AND NOT EXISTS (SELECT 1 FROM hr_roster_shifts r WHERE r.scope=${scope}
        AND r.person_id=p.id AND r.cancelled_at IS NULL AND r.starts < hi AND r.ends > lo)
    RETURNING id`,
  ]);
  return rows.length === 1;
}

export async function changeShift(actor: HrActor, store: number, id: number, publish: boolean) {
  if (!actor.isDirector && !actor.stores.includes(store)) return false;
  const sql = await rosterDatabase();
  const rows = publish
    ? await sql`UPDATE hr_roster_shifts r SET published_at=now(),published_by=${actor.id}
        FROM hr_people p, stores s WHERE r.scope=${scope} AND r.id=${id} AND r.store_id=${store}
        AND r.cancelled_at IS NULL AND r.published_at IS NULL AND r.ends > now()
        AND p.id=r.person_id AND p.archived_at IS NULL AND s.id=r.store_id AND s.isactive
        AND (p.store_id=s.id OR s.id=ANY(p.secondary_store_ids)) RETURNING r.id`
    : await sql`UPDATE hr_roster_shifts SET cancelled_at=now(),cancelled_by=${actor.id}
        WHERE scope=${scope} AND id=${id} AND store_id=${store}
        AND cancelled_at IS NULL AND clock_in IS NULL AND (published_at IS NULL OR ends > now()) RETURNING id`;
  return rows.length === 1;
}

export async function punch(actor: HrActor, id: number, start: boolean) {
  if (!actor.personId) return false;
  const sql = await rosterDatabase();
  const [, rows] = await sql.transaction([
    sql`SELECT pg_advisory_xact_lock(56431946, ${actor.personId}::integer)`,
    sql`UPDATE hr_roster_shifts r SET
      clock_in=CASE WHEN ${start} THEN statement_timestamp() ELSE clock_in END,
      clock_out=CASE WHEN ${start} THEN NULL ELSE statement_timestamp() END
      FROM hr_people p WHERE r.scope=${scope} AND r.id=${id} AND p.id=r.person_id
      AND p.id=${actor.personId} AND p.user_id=${actor.id} AND p.archived_at IS NULL
      AND r.cancelled_at IS NULL AND r.published_at IS NOT NULL AND r.clock_out IS NULL
      AND CASE WHEN ${start} THEN r.clock_in IS NULL
        AND statement_timestamp() BETWEEN r.starts - interval '1 hour' AND r.ends
        AND NOT EXISTS (SELECT 1 FROM hr_roster_shifts other WHERE other.scope=r.scope
          AND other.person_id=p.id AND other.clock_in IS NOT NULL AND other.clock_out IS NULL)
        ELSE r.clock_in IS NOT NULL END
    RETURNING r.id`,
  ]);
  return rows.length === 1;
}
