import { test } from 'node:test';
import assert from 'node:assert/strict';
import { provision, validate } from './provision-preview.mjs';
import { clientDefaults } from '../lib/company.ts';
const kit = {
  version: 1,
  id: crypto.randomUUID(),
  origin: 'https://demo.example',
  brand: clientDefaults,
  modules: ['hr'],
  adminName: 'Example',
  email: 'admin@example.org',
  locations: 'A\nB',
};
const env = {
  NEON_ORG_ID: 'org',
  NEON_REGION_ID: 'region',
  NEON_API_KEY: 'neon-key',
  VERCEL_TEAM_ID: 'team',
  VERCEL_TOKEN: 'provider-key',
  FIRST_ADMIN_PASSWORD: 'only-for-local-child',
  PREVIEW_REPO_ID: '12345',
  PREVIEW_BRANCH: 'preview/example',
  PREVIEW_SHA: 'a'.repeat(40),
};
const name = validate(kit);
function mocks() {
  const logs = [],
    calls = [];
  const deps = {
    record: async (msg) => logs.push(msg),
    sleep: async () => {},
    setup: async (vars) => {
      assert.equal(vars.FIRST_ADMIN_PASSWORD, env.FIRST_ADMIN_PASSWORD);
      assert.equal(vars.VERCEL_TOKEN, undefined);
    },
    send: async (url, options) => {
      const body = JSON.parse(options.body || 'null');
      calls.push({ url, body });
      return Response.json(
        [
          {
            project: { id: 'demo', name },
            connection_uris: [{ connection_uri: 'postgresql://demo:secret@db.neon.tech/db' }],
          },
          { name, id: 'prj_new' },
          { id: 'dpl_new' },
          {
            readyState: 'READY',
            url: 'test.vercel.app',
            projectId: 'prj_new',
            meta: { githubCommitSha: env.PREVIEW_SHA },
          },
        ][calls.length - 1],
      );
    },
  };
  return { deps, logs, calls };
}
test('dedicated project, preview-only variables and pinned build', async () => {
  const { deps, logs, calls } = mocks();
  await provision(kit, env, deps);
  assert.equal(calls.length, 4);
  assert.equal(calls[2].body.project, 'prj_new');
  assert.equal(calls[2].body.target, undefined);
  assert.deepEqual(calls[2].body.gitSource, {
    type: 'github',
    repoId: 12345,
    ref: 'preview/example',
    sha: env.PREVIEW_SHA,
  });
  assert.ok(calls[1].body.environmentVariables.every((item) => item.target.join() === 'preview'));
  assert.ok(!JSON.stringify(calls).includes(env.FIRST_ADMIN_PASSWORD));
  assert.ok(!JSON.stringify(logs).includes('secret'));
  assert.match(logs.at(-1), /Preview built/);
});
test('refuses invalid plans and shared database settings before provisioning', async () => {
  const { deps, calls } = mocks();
  for (const fields of [
    { modules: [] },
    { locations: 'A\na' },
    { origin: 'http://example.org' },
    { email: 'x' },
  ])
    assert.throws(() => validate({ ...kit, ...fields }));
  await assert.rejects(provision(kit, { ...env, DATABASE_URL: 'existing' }, deps));
  for (const patch of [
    { PREVIEW_REPO_ID: '' },
    { PREVIEW_REPO_ID: '1.2' },
    { PREVIEW_BRANCH: '' },
    { PREVIEW_BRANCH: 'a/../b' },
  ]) {
    await assert.rejects(provision(kit, { ...env, ...patch }, deps));
  }
  assert.equal(calls.length, 0);
});
test('no deployment after database failure or repeat start', async () => {
  const { deps, calls } = mocks();
  await assert.rejects(
    provision(kit, env, {
      ...deps,
      record: async () => {
        throw Error('journal exists');
      },
    }),
  );
  assert.equal(calls.length, 0);
  await assert.rejects(
    provision(kit, env, {
      ...deps,
      setup: async () => {
        throw Error('failed');
      },
    }),
  );
  assert.equal(calls.length, 1);
});
