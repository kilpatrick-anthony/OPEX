import { test } from 'node:test';
import assert from 'node:assert/strict';
import { comparePortal } from '../lib/company.ts';
const now = Date.now();
const profile = {
  id: '12345678-1234-1234-1234-123456789abc',
  origin: 'https://demo.example',
  assigned: ['hr', 'opex'],
};
const report = {
  format: 'portal-check-v1',
  id: profile.id,
  origin: profile.origin,
  created: now,
  available: ['opex', 'hr'],
  enabled: ['hr'],
};
test('distinguishes disabled workspaces from changes to the deployment package', () => {
  assert.deepEqual(comparePortal(report, profile, now), {
    created: now,
    missing: [],
    extra: [],
    paused: ['opex'],
    enabled: ['hr'],
  });
  const result = comparePortal({ ...report, available: ['hr', 'oaker'] }, profile, now);
  assert.deepEqual(result.extra, ['oaker']);
  assert.deepEqual(result.missing, ['opex']);
  assert.deepEqual(result.paused, ['oaker']);
});
test('rejects invalid files, other clients, clock errors and inconsistent packages', () => {
  for (const patch of [
    { id: crypto.randomUUID() },
    { origin: 'https://another.example' },
    { created: now - 86400001 },
    { created: now + 300001 },
    { enabled: ['oaker'] },
    { enabled: [] },
    { available: ['invalid'] },
    { format: 'other' },
  ]) {
    assert.ok(comparePortal({ ...report, ...patch }, profile, now).error);
  }
  for (const bad of [null, {}, 'x', []]) assert.ok(comparePortal(bad, profile, now).error);
});
test('reports enabled modules without inventing an unassigned package', () => {
  const result = comparePortal(report, { ...profile, assigned: null }, now);
  assert.deepEqual(result.enabled, ['hr']);
  assert.deepEqual(result.extra, []);
});

import { verifyClient } from './verify-client.mjs';
import { clientDefaults } from '../lib/company.ts';
test('rejects conflicting deployment settings before connecting', async () => {
  const kit = {
    ...profile,
    version: 1,
    brand: clientDefaults,
    modules: ['hr'],
    locations: 'City',
    email: 'admin@example.org',
    adminName: 'Admin',
  };
  const env = { CLIENT_PROFILE_ID: kit.id, NEXTAUTH_URL: kit.origin, CLIENT_DATABASE_URL: 'example' };
  for (const change of [
    { DATABASE_URL: 'other' },
    { CLIENT_PROFILE_ID: crypto.randomUUID() },
    { NEXT_PUBLIC_APP_URL: 'https://other.example' },
  ]) {
    assert.ok((await verifyClient(kit, { ...env, ...change }, () => assert.fail())).length);
  }
  const connect = () => async () => [
    { brand: kit.brand, modules: ['opex'], admin_ok: false, stores_ok: false },
  ];
  assert.equal((await verifyClient(kit, env, connect)).length, 3);
});
