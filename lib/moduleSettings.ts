import { parseModules, type ModuleKey } from './company';
import { scope, workspaceConnection } from './workspaceDb';

// The deployment package is the upper bound. Portal administrators may enable a subset.
let ready: Promise<unknown> | undefined;
export async function readModules() {
  const { sql, available } = await workspaceConnection();
  ready ??= sql
    .transaction([
      sql`SELECT pg_advisory_xact_lock(56431980)`,
      sql`CREATE TABLE IF NOT EXISTS portal_modules (
      scope text PRIMARY KEY, enabled text[] NOT NULL, revision integer NOT NULL,
      changed_by int NOT NULL, changed_at timestamptz NOT NULL DEFAULT now())`,
    ])
    .catch((error) => {
      ready = undefined;
      throw error;
    });
  await ready;
  const [row] = await sql`SELECT enabled, revision FROM portal_modules WHERE scope=${scope}`;
  const enabled = row ? available.filter((key) => parseModules(row.enabled)?.includes(key)) : available;
  return { available, enabled, revision: Number(row?.revision ?? 0) };
}

export async function setModules(userId: number, values: FormDataEntryValue[], revision: number) {
  const enabled = parseModules(values);
  const current = await readModules();
  if (!enabled || enabled.some((key) => !current.available.includes(key))) return 'modules';
  if (current.revision !== revision) return 'stale';
  const { sql } = await workspaceConnection();
  const rows =
    revision === 0
      ? await sql`INSERT INTO portal_modules(scope,enabled,revision,changed_by)
      VALUES(${scope},${enabled}::text[],1,${userId}) ON CONFLICT DO NOTHING RETURNING revision`
      : await sql`UPDATE portal_modules SET enabled=${enabled}::text[],revision=revision+1,changed_by=${userId},changed_at=now()
      WHERE scope=${scope} AND revision=${revision} RETURNING revision`;
  return rows.length ? 'saved' : 'stale';
}

const routes: Record<ModuleKey, string[]> = {
  hr: [
    '/hr',
    '/api/hr',
    '/staff',
    '/clock',
    '/careers',
    '/berrygoodideas',
    '/training',
    '/roster.webmanifest',
    '/admin/people',
    '/api/reports/hr-digest',
    '/api/reports/staff-feedback',
    '/api/reports/berry-good-ideas',
  ],
  opex: [
    '/dashboard',
    '/requests',
    '/approval',
    '/reports',
    '/audit',
    '/api/dashboard',
    '/api/requests',
    '/api/audit',
    '/api/notifications',
    '/api/reports/weekly-payroll',
  ],
  oaker: ['/oaker', '/api/oaker', '/api/reports/oaker-actions'],
};
export function routeModule(pathname: string) {
  const path = pathname.toLowerCase();
  return (Object.keys(routes) as ModuleKey[]).find((key) =>
    routes[key].some((prefix) => path === prefix || path.startsWith(prefix + '/')),
  );
}
