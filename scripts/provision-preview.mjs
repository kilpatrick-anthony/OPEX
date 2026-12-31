import { readFile, open } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { clientIdentity, parseCompany, parseModules, setupLocations } from '../lib/company.ts';

export function validate(kit) {
  const id =
    typeof kit?.id === 'string' && typeof kit.origin === 'string' && clientIdentity(kit.id, kit.origin);
  const stores = typeof kit?.locations === 'string' && setupLocations(kit.locations);
  if (
    !id ||
    id.origin !== kit.origin ||
    kit.version !== 1 ||
    !parseCompany(kit.brand) ||
    !parseModules(kit.modules) ||
    !stores ||
    typeof kit.adminName !== 'string' ||
    !kit.adminName.trim() ||
    kit.adminName.trim().length > 100 ||
    typeof kit.email !== 'string' ||
    kit.email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(kit.email)
  )
    throw Error('Invalid setup file. Recheck company, address, package, locations and administrator.');
  return 'ducks-' + id.id;
}

export async function provision(kit, env, { send, setup, record, sleep }) {
  const name = validate(kit);
  const {
    NEON_API_KEY,
    NEON_ORG_ID,
    NEON_REGION_ID,
    VERCEL_TOKEN,
    VERCEL_TEAM_ID,
    PREVIEW_SHA,
    PREVIEW_REPO_ID,
    PREVIEW_BRANCH,
    FIRST_ADMIN_PASSWORD,
  } = env;
  if (
    !NEON_API_KEY ||
    !NEON_ORG_ID ||
    !NEON_REGION_ID ||
    !VERCEL_TOKEN ||
    !VERCEL_TEAM_ID ||
    !/^[1-9]\d*$/.test(PREVIEW_REPO_ID || '') ||
    !Number.isSafeInteger(Number(PREVIEW_REPO_ID)) ||
    !/^[a-zA-Z0-9_][a-zA-Z0-9_./-]{0,199}$/.test(PREVIEW_BRANCH || '') ||
    PREVIEW_BRANCH.split('/').some(
      (part) =>
        !part || part.startsWith('.') || part.endsWith('.') || part.endsWith('.lock') || part.includes('..'),
    ) ||
    !/^[a-f0-9]{40}$/.test(PREVIEW_SHA || '') ||
    !FIRST_ADMIN_PASSWORD ||
    FIRST_ADMIN_PASSWORD.length < 16 ||
    Buffer.byteLength(FIRST_ADMIN_PASSWORD) > 72 ||
    env.DATABASE_URL ||
    env.CLIENT_DATABASE_URL
  )
    throw Error(
      'Check credentials, repository ID, branch, commit, password and database settings in PROVISIONING.md.',
    );
  async function api(url, key, body) {
    let r;
    try {
      r = await send(url, {
        method: body ? 'POST' : 'GET',
        headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
        redirect: 'error',
        signal: AbortSignal.timeout(60000),
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch {
      throw Error('Provider request interrupted. Inspect provider state before recovery.');
    }
    if (!r.ok) throw Error('Provider returned HTTP ' + r.status + '. Check the last recorded step.');
    return r.json().catch(() => {
      throw Error('Invalid provider response.');
    });
  }
  const vercel = (path, body) =>
    api(
      'https://api.vercel.com/' + path + '?teamId=' + encodeURIComponent(VERCEL_TEAM_ID),
      VERCEL_TOKEN,
      body,
    );
  await record('1/4 Requesting Neon project ' + name);
  const neon = await api('https://console.neon.tech/api/v2/projects', NEON_API_KEY, {
    project: { name, org_id: NEON_ORG_ID, region_id: NEON_REGION_ID },
  });
  if (!neon.project?.id || neon.project.name !== name) throw Error('Inspect Neon project creation.');
  await record('Neon project ' + neon.project.id);
  const connection = neon.connection_uris?.[0]?.connection_uri;
  if (
    !connection ||
    !connection.startsWith('postgresql://') ||
    !new URL(connection).hostname.endsWith('.neon.tech')
  )
    throw Error('Check the new project connection in Neon.');
  await record('2/4 Initialising and verifying database');
  await setup({
    CLIENT_PROFILE_ID: kit.id,
    NEXTAUTH_URL: kit.origin,
    CLIENT_DATABASE_URL: connection,
    FIRST_ADMIN_PASSWORD,
  });
  await record('3/4 Database verified. Creating dedicated Vercel project');
  const vars = {
    CLIENT_PROFILE_ID: kit.id,
    NEXTAUTH_URL: kit.origin,
    NEXT_PUBLIC_APP_URL: kit.origin,
    CLIENT_DATABASE_URL: connection,
    NEXTAUTH_SECRET: randomBytes(48).toString('hex'),
  };
  const project = await vercel('v11/projects', {
    name,
    framework: 'nextjs',
    environmentVariables: Object.entries(vars).map(([key, value]) => ({
      key,
      value,
      type: 'encrypted',
      target: ['preview'],
    })),
  });
  if (project.name !== name || !/^prj_[a-zA-Z0-9]+$/.test(project.id))
    throw Error('Unexpected project response. Check Vercel.');
  await record('4/4 Requesting preview for ' + project.id);
  const deployment = await vercel('v13/deployments', {
    name,
    project: project.id,
    gitSource: { type: 'github', repoId: Number(PREVIEW_REPO_ID), ref: PREVIEW_BRANCH, sha: PREVIEW_SHA },
  });
  if (!/^dpl_[a-zA-Z0-9]+$/.test(deployment.id) || deployment.target === 'production')
    throw Error('Unexpected deployment response. Inspect Vercel.');
  await record('Checking deployment ' + deployment.id);
  for (let i = 0; i < 60; i++) {
    const status = await vercel('v13/deployments/' + deployment.id);
    if (
      status.projectId !== project.id ||
      status.target === 'production' ||
      (status.meta?.githubCommitSha && status.meta.githubCommitSha !== PREVIEW_SHA)
    )
      throw Error('Deployment identity mismatch.');
    if (status.readyState === 'READY') {
      if (!/^[a-zA-Z0-9-]+\.vercel\.app$/.test(status.url) || status.meta?.githubCommitSha !== PREVIEW_SHA)
        throw Error('Check deployment URL and source commit.');
      await record('Preview built https://' + status.url + ' · Domain and sign-in checks pending.');
      return;
    }
    if (['ERROR', 'CANCELED', 'CANCELLED'].includes(status.readyState))
      throw Error('Build failed. Review the existing deployment logs.');
    await sleep(5000);
  }
  throw Error('Build still pending. Check Vercel before proceeding.');
}

async function main() {
  const [path, flag, ...extra] = process.argv.slice(2);
  if (!path || extra.length || (flag && flag !== '--apply'))
    throw Error('Expected setup file and optional --apply.');
  const source = await readFile(path, 'utf8');
  const kit = JSON.parse(source);
  const name = validate(kit);
  if (!flag) return console.log('Valid plan for ' + name + '. No resources created.');
  const journal = new URL('./' + name + '.progress', pathToFileURL(path));
  let handle;
  try {
    await provision(kit, process.env, {
      send: fetch,
      sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
      record: async (message) => {
        handle ??= await open(journal, 'wx', 0o600).catch(() => {
          throw Error('Cannot start a new journal. Check permissions or recover the previous run.');
        });
        await handle.writeFile(message + '\n');
        await handle.sync();
        console.log(message);
      },
      setup: async (vars) => {
        const run = spawnSync(
          process.execPath,
          [fileURLToPath(new URL('./setup-client.mjs', import.meta.url)), path],
          { env: vars, stdio: 'inherit' },
        );
        if (run.status !== 0) throw Error('Database setup incomplete. Verify before retrying.');
      },
    });
  } finally {
    await handle?.close();
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch((e) => {
    console.error(
      e instanceof SyntaxError || e.code ? 'Check the private setup file and journal.' : e.message,
    );
    process.exitCode = 1;
  });
