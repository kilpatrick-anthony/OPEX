import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { clientIdentity, parseCompany, parseModules, setupLocations, portalOrigin } from '../lib/company.ts';

export async function verifyClient(kit, env, connect) {
  const identity = clientIdentity(env.CLIENT_PROFILE_ID || '', env.NEXTAUTH_URL || '');
  if (
    !identity ||
    !env.CLIENT_DATABASE_URL ||
    env.DATABASE_URL ||
    (env.NEXT_PUBLIC_APP_URL && portalOrigin(env.NEXT_PUBLIC_APP_URL) !== identity.origin) ||
    kit?.version !== 1 ||
    kit.id !== identity.id ||
    kit.origin !== identity.origin
  ) {
    return ['Check the deployment variables, client ID and portal address.'];
  }
  const modules = parseModules(kit.modules);
  const stores = typeof kit.locations === 'string' && setupLocations(kit.locations);
  const brand = parseCompany(kit.brand);
  const email = typeof kit.email === 'string' && kit.email.trim().toLowerCase();
  const name = typeof kit.adminName === 'string' && kit.adminName.trim();
  if (!modules || !stores || !brand || !email || !name)
    return ['Use a complete setup file with a workspace package.'];
  const sql = connect(env.CLIENT_DATABASE_URL);
  const [row] = await sql`SELECT brand, modules,
    (SELECT count(*)=1 FROM public.users WHERE email=${email} AND name=${name} AND role='super_admin') AS admin_ok,
    (SELECT count(*)=${stores.length} AND bool_and(isactive AND name=ANY(${stores}::text[])) FROM public.stores) AS stores_ok
    FROM public.portal_identity WHERE singleton AND profile_id=${identity.id} AND origin=${identity.origin}
    AND current_schema()='public'`;
  if (!row) return ['The database identity does not match the deployment.'];
  const issues = [];
  if (JSON.stringify(parseCompany(row.brand)) !== JSON.stringify(brand))
    issues.push('Initial branding differs.');
  if (JSON.stringify(parseModules(row.modules)) !== JSON.stringify(modules))
    issues.push('Workspace package differs.');
  if (!row.admin_ok) issues.push('Check the first administrator and role.');
  if (!row.stores_ok) issues.push('Check the list of active locations.');
  return issues;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { neon } = await import('@neondatabase/serverless');
    const kit = JSON.parse(await readFile(process.argv[2], 'utf8'));
    const issues = await verifyClient(kit, process.env, neon);
    if (issues.length) {
      console.error(issues.join('\n'));
      process.exitCode = 1;
    } else
      console.log('Initial database configuration matches the setup file. Continue with a sign-in test.');
  } catch {
    console.error('Unable to verify setup. Check the file, connection and database schema.');
    process.exitCode = 1;
  }
}
