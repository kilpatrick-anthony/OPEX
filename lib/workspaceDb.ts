import { neon } from '@neondatabase/serverless';
import { clientIdentity, clientDefaults, defaults, moduleKeys, parseModules, parseCompany, portalOrigin } from './company';

export const scope = process.env.VERCEL_ENV === 'preview'
  ? 'preview/' + (process.env.VERCEL_GIT_COMMIT_REF || process.env.VERCEL_URL)
  : process.env.VERCEL_ENV || 'development';

export const dedicated =
  process.env.CLIENT_PROFILE_ID !== undefined || process.env.CLIENT_DATABASE_URL !== undefined;
export const legacyHost = !dedicated && process.env.PORTAL_BRAND !== 'independent';
export const hostDefaults = legacyHost ? defaults : clientDefaults;
async function connect() {
  const url = dedicated ? process.env.CLIENT_DATABASE_URL : process.env.DATABASE_URL;
  if (!url) throw Error('Missing workspace database configuration.');
  const sql = neon(url);
  if (!dedicated) {
    const [row] = await sql`SELECT to_regclass('public.portal_identity') IS NOT NULL AS bound`;
    if (row.bound) throw Error('A client database requires its own deployment settings.');
    return { sql, identity: null, initial: hostDefaults, available: [...moduleKeys] };
  }
  const expected = clientIdentity(process.env.CLIENT_PROFILE_ID || '', process.env.NEXTAUTH_URL || '');
  const publicUrl = process.env.NEXT_PUBLIC_APP_URL;
  if (
    !expected ||
    process.env.DATABASE_URL ||
    (publicUrl && portalOrigin(publicUrl) !== expected.origin) ||
    (process.env.NEXTAUTH_SECRET?.length ?? 0) < 32 ||
    process.env.NEXTAUTH_SECRET === 'temporary-auth-secret-change-me-in-vercel'
  ) {
    throw Error('Check dedicated workspace configuration.');
  }
  const [identity] = await sql`SELECT brand, to_jsonb(p)->'modules' AS modules FROM public.portal_identity p
    WHERE singleton AND profile_id=${expected.id} AND origin=${expected.origin} AND current_schema()='public'`;
  const initial = parseCompany(identity?.brand);
  const available = identity?.modules == null ? [...moduleKeys] : parseModules(identity.modules);
  if (!initial || !available) throw Error('Database does not match this workspace.');
  return { sql, identity: expected, initial, available };
}

let connection: ReturnType<typeof connect> | undefined;
export function workspaceConnection() {
  connection ??= connect().catch((error) => {
    connection = undefined;
    throw error;
  });
  return connection;
}
export async function workspaceSql() {
  return (await workspaceConnection()).sql;
}


