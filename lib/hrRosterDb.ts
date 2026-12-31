import 'server-only';

import { scope } from '@/lib/companyServer';
import { hrDatabase } from '@/lib/hrDb';
import type { HrActor } from '@/lib/hrAccess';

let ready: Promise<unknown> | undefined;

export async function rosterDatabase() {
  const sql = await hrDatabase();
  ready ??= sql
    .transaction([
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
      sql`ALTER TABLE hr_roster_shifts
      ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1,
      ADD COLUMN IF NOT EXISTS on_break timestamptz,
      ADD COLUMN IF NOT EXISTS breaks jsonb NOT NULL DEFAULT '[]',
      ADD COLUMN IF NOT EXISTS correction jsonb,
      ADD COLUMN IF NOT EXISTS approved_at timestamptz,
      ADD COLUMN IF NOT EXISTS approved_by integer REFERENCES users(id),
      ADD COLUMN IF NOT EXISTS unpaid integer,
      ADD COLUMN IF NOT EXISTS planned_unpaid integer NOT NULL DEFAULT 0,
      ADD COLUMN IF NOT EXISTS rate_cents integer,
      ADD COLUMN IF NOT EXISTS history jsonb NOT NULL DEFAULT '[]',
      ADD COLUMN IF NOT EXISTS swap_code text NOT NULL DEFAULT left(replace(gen_random_uuid()::text,'-',''),12),
      ADD COLUMN IF NOT EXISTS swap_id integer REFERENCES hr_roster_shifts(id),
      ADD COLUMN IF NOT EXISTS swap_state text`,
      sql`CREATE TABLE IF NOT EXISTS hr_unavailable (
      scope text NOT NULL, person_id integer REFERENCES hr_people(id), day date NOT NULL,
      PRIMARY KEY(scope,person_id,day)
    )`,
      sql`ALTER TABLE hr_unavailable ADD COLUMN IF NOT EXISTS series uuid`,
      sql`CREATE TABLE IF NOT EXISTS hr_roster_policy (
        scope text PRIMARY KEY, early integer NOT NULL CHECK(early BETWEEN 0 AND 240),
        alerts boolean NOT NULL, revision integer NOT NULL DEFAULT 1
      )`,
      sql`CREATE TABLE IF NOT EXISTS hr_accrual_rates (
        scope text, effective date, percent numeric(5,2) NOT NULL CHECK(percent BETWEEN 0 AND 100),
        changed_by integer REFERENCES users(id), PRIMARY KEY(scope,effective)
      )`,
      sql`CREATE TABLE IF NOT EXISTS hr_holiday_entries (
        scope text,person_id integer REFERENCES hr_people(id), day date, reference text,
        hours numeric(8,2) NOT NULL, created_by integer REFERENCES users(id), created_at timestamptz DEFAULT now(),
        PRIMARY KEY(scope,person_id,reference)
      )`,
      sql`CREATE TABLE IF NOT EXISTS hr_roster_radius (
        scope text,store_id integer REFERENCES stores(id),lat double precision,lng double precision,
        metres integer NOT NULL,PRIMARY KEY(scope,store_id)
      )`,
      sql`CREATE TABLE IF NOT EXISTS hr_coverage (
        scope text,store_id integer REFERENCES stores(id),weekday integer,opens time,closes time,
        minimum integer NOT NULL, PRIMARY KEY(scope,store_id,weekday,opens)
      )`,
      sql`CREATE TABLE IF NOT EXISTS hr_push_keys (scope text PRIMARY KEY,public_key text,secret text)`,
      sql`CREATE TABLE IF NOT EXISTS hr_push_devices (
        scope text, endpoint text, user_id integer REFERENCES users(id), keys jsonb, PRIMARY KEY(scope,endpoint)
      )`,
      sql`CREATE TABLE IF NOT EXISTS hr_roster_templates (
        id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        scope text NOT NULL, store_id integer NOT NULL REFERENCES stores(id),
        title text NOT NULL, slots jsonb NOT NULL, created_by integer REFERENCES users(id),
        UNIQUE(scope,store_id,title)
      )`,
      sql`CREATE TABLE IF NOT EXISTS hr_roster_budgets (
        scope text,store_id integer REFERENCES stores(id),week date,cents integer NOT NULL CHECK(cents>=0),
        updated_by integer REFERENCES users(id),PRIMARY KEY(scope,store_id,week)
      )`,
      sql`CREATE TABLE IF NOT EXISTS hr_roster_leave (
        id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        scope text NOT NULL,person_id integer NOT NULL REFERENCES hr_people(id),
        first_day date NOT NULL,last_day date NOT NULL CHECK(last_day>=first_day),
        status text NOT NULL DEFAULT 'pending',requested_at timestamptz NOT NULL DEFAULT now(),
        reviewed_by integer REFERENCES users(id), reviewed_at timestamptz
      )`,
      sql`CREATE TABLE IF NOT EXISTS hr_hour_limits (
        scope text,person_id integer REFERENCES hr_people(id), weekly_minutes integer CHECK(weekly_minutes BETWEEN 1 AND 10080),
        adult_from date, updated_by integer REFERENCES users(id), PRIMARY KEY(scope,person_id)
      )`,
      sql`CREATE TABLE IF NOT EXISTS hr_clock_devices (
        scope text,store_id integer REFERENCES stores(id), pairing text, pair_until timestamptz,
        token text,expires timestamptz,attempts int DEFAULT 0,window_start timestamptz DEFAULT now(),
        PRIMARY KEY(scope,store_id), UNIQUE(scope,pairing), UNIQUE(scope,token)
      )`,
      sql`CREATE TABLE IF NOT EXISTS hr_clock_codes (
        scope text,person_id integer REFERENCES hr_people(id),user_id integer REFERENCES users(id),
        digest text NOT NULL, PRIMARY KEY(scope,person_id), UNIQUE(scope,digest)
      )`,
      sql`ALTER TABLE hr_roster_shifts ADD COLUMN IF NOT EXISTS kiosk_in boolean DEFAULT false,
        ADD COLUMN IF NOT EXISTS kiosk_out boolean DEFAULT false`,
      sql`CREATE TABLE IF NOT EXISTS hr_open_shifts (
        id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        scope text NOT NULL, store_id integer NOT NULL REFERENCES stores(id),
        starts timestamptz NOT NULL, ends timestamptz NOT NULL CHECK(ends>starts),
        planned_unpaid integer NOT NULL CHECK(planned_unpaid>=0),
        created_by integer NOT NULL REFERENCES users(id), request_key uuid NOT NULL,
        closed_by integer REFERENCES users(id), closed_at timestamptz,
        assigned_shift integer UNIQUE REFERENCES hr_roster_shifts(id),
        UNIQUE(scope,request_key)
      )`,
      sql`CREATE INDEX IF NOT EXISTS hr_open_week ON hr_open_shifts(scope,store_id,starts) WHERE closed_at IS NULL`,
      sql`CREATE TABLE IF NOT EXISTS hr_shift_claims (
        id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        offer integer NOT NULL REFERENCES hr_open_shifts(id), person_id integer NOT NULL REFERENCES hr_people(id),
        requested_at timestamptz NOT NULL DEFAULT now(), withdrawn_at timestamptz, declined_by integer REFERENCES users(id)
      )`,
      sql`CREATE UNIQUE INDEX IF NOT EXISTS hr_current_claim ON hr_shift_claims(offer,person_id) WHERE withdrawn_at IS NULL`,
      sql`CREATE INDEX IF NOT EXISTS hr_leave_person ON hr_roster_leave(scope,person_id,first_day)`,
      sql`CREATE INDEX IF NOT EXISTS hr_roster_week ON hr_roster_shifts(scope,store_id,starts)`,
      sql`CREATE INDEX IF NOT EXISTS hr_roster_person ON hr_roster_shifts(scope,person_id,starts)`,
      sql`CREATE UNIQUE INDEX IF NOT EXISTS hr_roster_open ON hr_roster_shifts(scope,person_id)
        WHERE clock_in IS NOT NULL AND clock_out IS NULL`,
    ])
    .catch((error) => {
      ready = undefined;
      throw error;
    });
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
  kiosk_in: boolean;
  kiosk_out: boolean;
  restricted: boolean;
  version: number;
  person_id: number;
  on_break: string | null;
  breaks: { start: string; end: string }[];
  correction: { start: string; end: string; reason: string; unpaid: number } | null;
  approved_at: string | null;
  unpaid: number | null;
  planned_unpaid: number;
  rate_cents: number | null;
  swap_code: string | null;
  rejected: boolean;
  swap_id: number | null;
  swap_state: 'sent' | 'received' | 'accepted' | null;
  swap_start: string | null;
  swap_end: string | null;
  clock_in: string | null;
  clock_out: string | null;
};

export async function rosterWeek(actor: HrActor, requested: number | null, start: string, end: string) {
  const sql = await rosterDatabase();
  const stores = (await sql`SELECT id,name FROM stores WHERE isactive AND
    (${actor.isDirector} OR id = ANY(${actor.stores}::integer[])) ORDER BY name`) as {
    id: number;
    name: string;
  }[];
  const store = stores.find((item) => item.id === requested) ?? (actor.personId ? undefined : stores[0]);
  const [people, shifts, unavailable] = await Promise.all([
    store
      ? sql`SELECT id,name FROM hr_people WHERE archived_at IS NULL
      AND (store_id = ${store.id} OR ${store.id} = ANY(secondary_store_ids)) ORDER BY name`
      : [],
    sql`SELECT r.id,r.version,r.person_id,r.kiosk_in,r.kiosk_out,r.breaks,r.on_break,r.correction,r.approved_at,r.unpaid,r.planned_unpaid,
      CASE WHEN ${actor.isDirector && Boolean(store)} THEN r.rate_cents END AS rate_cents,
      CASE WHEN ${!store} THEN r.swap_code END AS swap_code,
      EXISTS (SELECT 1 FROM jsonb_array_elements(r.history) item WHERE item->'rejected' IS NOT NULL) AS rejected,
      r.swap_id,r.swap_state,
      (SELECT partner.starts FROM hr_roster_shifts partner WHERE partner.id=r.swap_id) AS swap_start,
      (SELECT partner.ends FROM hr_roster_shifts partner WHERE partner.id=r.swap_id) AS swap_end,
      p.name,s.name AS store, (starts AT TIME ZONE 'Europe/Dublin')::date::text AS day,
      starts, ends, published_at IS NOT NULL AS published, clock_in, clock_out,
      EXISTS(SELECT 1 FROM hr_roster_radius g WHERE g.scope=r.scope AND g.store_id=r.store_id) AS restricted,
      now() BETWEEN starts - make_interval(mins=>coalesce((SELECT early FROM hr_roster_policy WHERE scope=${scope}),60)) AND ends AS can_start
      FROM hr_roster_shifts r JOIN stores s ON s.id=r.store_id JOIN hr_people p ON p.id=r.person_id
      WHERE r.scope=${scope} AND cancelled_at IS NULL
      AND (CASE WHEN ${Boolean(store)} THEN r.store_id=${store?.id ?? null}
           ELSE r.person_id=${actor.personId} AND published_at IS NOT NULL END)
      AND ((starts AT TIME ZONE 'Europe/Dublin')::date BETWEEN ${start}::date AND ${end}::date
        OR (${!store} AND (clock_in IS NOT NULL AND clock_out IS NULL
            OR clock_in IS NULL AND now() BETWEEN starts - make_interval(mins=>coalesce((SELECT early FROM hr_roster_policy WHERE scope=${scope}),60)) AND ends)))
      ORDER BY starts,p.name,r.id`,
    sql`SELECT u.day::text,p.name,u.series IS NOT NULL AS recurring FROM hr_unavailable u JOIN hr_people p ON p.id=u.person_id
      WHERE u.scope=${scope} AND p.archived_at IS NULL AND u.day BETWEEN ${start}::date AND ${end}::date
      AND CASE WHEN ${Boolean(store)} THEN p.store_id=${store?.id ?? null}
        OR ${store?.id ?? null}=ANY(p.secondary_store_ids) ELSE p.id=${actor.personId} END ORDER BY u.day,p.name`,
  ]);
  return {
    stores,
    store,
    unavailable: unavailable as { day: string; recurring: boolean; name: string }[],
    people: people as { id: number; name: string }[],
    shifts: shifts as Shift[],
  };
}

export async function draftShift(
  actor: HrActor,
  store: number,
  person: number,
  day: string,
  from: string,
  to: string,
  planned = 0,
) {
  if (!actor.isDirector && !actor.stores.includes(store)) return false;
  return saveDrafts(actor, store, [{ person, day, arrival: from, finish: to, planned }]);
}

export type Slot = { person: number; day: string; arrival: string; finish: string; planned: number };

export async function saveDrafts(
  actor: HrActor,
  store: number,
  slots: Slot[],
  move?: { id: number; version: number },
) {
  if ((!actor.isDirector && !actor.stores.includes(store)) || !slots.length || (move && slots.length !== 1))
    return false;
  const sql = await rosterDatabase();
  // One transaction protects leave, cross-store conflicts and the entire copy operation.
  const [, rows] = await sql.transaction([
    sql`SELECT pg_advisory_xact_lock(56431946,0)`,
    sql`WITH times AS (
      SELECT row_number() over () AS n,person,planned,day, day+arrival AS a,
        day+finish+CASE WHEN finish<arrival THEN interval '1 day' ELSE interval '0' END AS b
      FROM jsonb_to_recordset(${JSON.stringify(slots)}::jsonb)
        AS input(person int,day date,arrival time,finish time,planned int)
    ), bounds AS (
      SELECT *, a AT TIME ZONE 'Europe/Dublin' AS lo,b AT TIME ZONE 'Europe/Dublin' AS hi FROM times
    ), valid AS (
      SELECT t.* FROM bounds t JOIN hr_people p ON p.id=t.person JOIN stores s ON s.id=${store}
      WHERE p.archived_at IS NULL AND s.isactive AND (p.store_id=s.id OR s.id=ANY(p.secondary_store_ids))
      AND (p.start_date IS NULL OR p.start_date<=t.day)
      AND hi>now() AND planned BETWEEN 0 AND 1440 AND hi-lo>make_interval(mins=>planned)
      AND lo AT TIME ZONE 'Europe/Dublin'=a AND hi AT TIME ZONE 'Europe/Dublin'=b
      AND NOT EXISTS (SELECT 1 FROM hr_unavailable u WHERE u.scope=${scope} AND u.person_id=p.id
        AND u.day BETWEEN a::date AND (b-interval '1 microsecond')::date)
      AND NOT EXISTS (SELECT 1 FROM hr_roster_leave l WHERE l.scope=${scope} AND l.person_id=p.id
        AND l.status='approved' AND l.first_day<b AND l.last_day>=t.day)
      AND NOT EXISTS (SELECT 1 FROM hr_roster_shifts r WHERE r.scope=${scope} AND r.id<>${move?.id ?? 0}
        AND r.person_id=p.id AND r.cancelled_at IS NULL AND r.starts<hi AND r.ends>lo)
      AND NOT EXISTS (SELECT 1 FROM bounds x WHERE x.n<>t.n AND x.person=t.person AND x.lo<t.hi AND x.hi>t.lo)
    ), moved AS (
      UPDATE hr_roster_shifts r SET starts=v.lo,ends=v.hi,person_id=v.person,version=r.version+1,
        rate_cents=NULL,history=history || jsonb_build_object('movedBy',${actor.id}::int,'at',now(),'from',r.starts,'person',r.person_id)
      FROM valid v WHERE r.id=${move?.id ?? 0} AND r.scope=${scope} AND r.store_id=${store}
        AND r.version=${move?.version ?? 0} AND r.published_at IS NULL AND r.cancelled_at IS NULL
      RETURNING r.id
    ), added AS (
      INSERT INTO hr_roster_shifts(scope,store_id,person_id,starts,ends,created_by,planned_unpaid)
      SELECT ${scope},${store},person,lo,hi,${actor.id},planned FROM valid
      WHERE ${!move} AND (SELECT count(*) FROM valid)=${slots.length} RETURNING id
    ) SELECT id FROM added UNION ALL SELECT id FROM moved`,
  ]);
  return rows.length === slots.length;
}

export async function changeShift(
  actor: HrActor,
  store: number,
  id: number,
  publish: boolean,
  version: number,
) {
  if (!actor.isDirector && !actor.stores.includes(store)) return false;
  const sql = await rosterDatabase();
  const rows = publish
    ? await sql`UPDATE hr_roster_shifts r SET version=version+1,published_at=now(),published_by=${actor.id}
        FROM hr_people p, stores s WHERE r.scope=${scope} AND r.id=${id} AND r.store_id=${store}
        AND r.version=${version} AND r.cancelled_at IS NULL AND r.published_at IS NULL AND r.ends > now()
        AND p.id=r.person_id AND p.archived_at IS NULL AND s.id=r.store_id AND s.isactive
        AND (p.store_id=s.id OR s.id=ANY(p.secondary_store_ids)) RETURNING r.id`
    : await sql`UPDATE hr_roster_shifts SET cancelled_at=now(),cancelled_by=${actor.id}
        WHERE scope=${scope} AND id=${id} AND store_id=${store}
        AND version=${version} AND cancelled_at IS NULL AND swap_id IS NULL AND correction IS NULL AND clock_in IS NULL AND (published_at IS NULL OR ends > now()) RETURNING id`;
  return rows.length === 1;
}

export async function punch(
  actor: Pick<HrActor, 'id' | 'personId'>,
  id: number,
  start: boolean,
  version: number,
  position?: { lat: number; lng: number; accuracy: number },
  kiosk?: { token: string; digest: string },
) {
  if (!actor.personId) return false;
  const sql = await rosterDatabase();
  const [, rows] = await sql.transaction([
    sql`SELECT pg_advisory_xact_lock(56431946, ${actor.personId}::integer)`,
    sql`UPDATE hr_roster_shifts r SET
      kiosk_in=CASE WHEN ${start} THEN ${!!kiosk}::boolean ELSE kiosk_in END,
      kiosk_out=CASE WHEN ${start} THEN kiosk_out ELSE ${!!kiosk}::boolean END,
      version=version+1, clock_in=CASE WHEN ${start} THEN statement_timestamp() ELSE clock_in END,
      clock_out=CASE WHEN ${start} THEN NULL ELSE statement_timestamp() END
      FROM hr_people p WHERE r.scope=${scope} AND r.id=${id} AND p.id=r.person_id
      AND (${!kiosk} OR EXISTS(SELECT 1 FROM hr_clock_devices d JOIN hr_clock_codes c ON c.scope=d.scope
        WHERE d.scope=r.scope AND d.store_id=r.store_id AND d.token=${kiosk?.token ?? null} AND d.expires>now()
        AND c.person_id=p.id AND c.user_id=p.user_id AND c.digest=${kiosk?.digest ?? null}))
      AND p.id=${actor.personId} AND p.user_id=${actor.id} AND p.archived_at IS NULL
      AND r.cancelled_at IS NULL AND r.published_at IS NOT NULL AND r.clock_out IS NULL
      AND r.version=${version} AND r.correction IS NULL AND r.on_break IS NULL AND r.swap_id IS NULL
      AND CASE WHEN ${start} THEN r.clock_in IS NULL
        AND statement_timestamp() BETWEEN r.starts - make_interval(mins=>coalesce((SELECT early FROM hr_roster_policy WHERE scope=${scope}),60)) AND r.ends
        AND NOT EXISTS (SELECT 1 FROM hr_roster_radius g WHERE g.scope=r.scope AND g.store_id=r.store_id
          AND (${!position} OR ${position?.accuracy ?? 0}::float8>g.metres
            OR 12742000*asin(sqrt(least(1.0,
             sin(radians(g.lat-${position?.lat ?? 0}::float8)/2)^2 +
             cos(radians(g.lat))*cos(radians(${position?.lat ?? 0}::float8))*
             sin(radians(g.lng-${position?.lng ?? 0}::float8)/2)^2)))>g.metres))
        AND NOT EXISTS (SELECT 1 FROM hr_roster_shifts other WHERE other.scope=r.scope
          AND other.person_id=p.id AND other.clock_in IS NOT NULL AND other.clock_out IS NULL)
        ELSE r.clock_in IS NOT NULL END
    RETURNING r.id`,
  ]);
  return rows.length === 1;
}
