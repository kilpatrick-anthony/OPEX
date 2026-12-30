import test from 'node:test';
import assert from 'node:assert/strict';
import { subscriptionAllows, checkAccess, trialDate } from '../lib/clientAccess.ts';

test('Irish trial expiry includes the final day in summer and winter', () => {
  assert.equal(subscriptionAllows('Trial', '2027-07-01', new Date('2027-07-01T22:59:59Z')), true);
  assert.equal(subscriptionAllows('Trial', '2027-07-01', new Date('2027-07-01T23:00:00Z')), false);
  assert.equal(subscriptionAllows('Trial', '2027-12-01', new Date('2027-12-01T23:59:59Z')), true);
  assert.equal(subscriptionAllows('Trial', '2027-12-01', new Date('2027-12-02T00:00:00Z')), false);
  assert.equal(trialDate('2027-02-29'), false);
  assert.equal(trialDate('2028-02-29'), true);
});
test('only active accounts and dated, current trials are allowed', () => {
  for (const stage of ['Trial', 'Onboarding', 'Paused', 'Cancelled', 'invalid'])
    assert.equal(subscriptionAllows(stage, ''), false);
  assert.equal(subscriptionAllows('Active', ''), true);
});
const identity = { id: crypto.randomUUID(), origin: 'https://client.example' };
const token = 'a'.repeat(64);
const control = 'https://owner.example';
test('request checks are uncached and follow suspension and reactivation', async () => {
  for (const allowed of [true, false, true]) {
    const status = await checkAccess(control, token, identity, async (url, options) => {
      assert.equal(url, control + '/api/client-access');
      assert.equal(options.cache, 'no-store');
      assert.equal(options.redirect, 'error');
      assert.deepEqual(JSON.parse(options.body), identity);
      return Response.json({ ...identity, allowed });
    });
    assert.equal(status, allowed ? 200 : 403);
  }
});
test('invalid keys, outages, mismatched profiles and incomplete responses cannot grant access', async () => {
  for (const send of [
    async () => {
      throw Error();
    },
    async () => new Response(null, { status: 503 }),
    async () => Response.json({ ...identity, id: 'other', allowed: true }),
    async () => Response.json({ ...identity, allowed: 'true' }),
    async () => Response.json({ ...identity, origin: 'https://other.example', allowed: true }),
  ]) {
    assert.equal(await checkAccess(control, token, identity, send), 503);
  }
  assert.equal(await checkAccess(control, '', identity, async () => assert.fail()), 503);
});
