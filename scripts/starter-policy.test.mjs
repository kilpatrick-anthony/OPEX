import test from 'node:test';
import assert from 'node:assert/strict';
import { parseStarterPolicy, starterItems, packFor } from '../lib/starterPolicy.ts';
import { coreChecklist } from '../lib/hrTypes.ts';
const baseline = {
  requirements: coreChecklist.filter(([k]) => k === 'requirement').map(([, s]) => s),
  training: coreChecklist.filter(([k]) => k === 'training').map(([, s]) => s),
  roles: [],
  reviewDays: null,
};
const manager = { title: 'Branch Manager', pack: 'lead', training: ['Cash up', ' Induction '] };
const custom = {
  requirements: ['Handbook'],
  training: ['Induction'],
  roles: [manager, { title: 'Lead Designer', pack: 'team', training: [] }],
  reviewDays: 60,
};
test('existing checklist and pack defaults are preserved', () => {
  assert.deepEqual(
    starterItems(baseline, 'Team Member').map(([kind, title]) => [kind, title]),
    coreChecklist,
  );
  assert.equal(packFor(baseline, 'Store Lead'), 'lead');
  assert.equal(packFor(baseline, ''), 'team');
});
test('job titles match exactly after normalisation and training is deduplicated', () => {
  const policy = parseStarterPolicy(custom);
  assert.equal(packFor(policy, ' branch  MANAGER '), 'lead');
  assert.equal(packFor(policy, 'lead designer'), 'team');
  assert.deepEqual(starterItems(policy, 'Branch manager'), [
    ['requirement', 'Handbook', null],
    ['training', 'Induction', null],
    ['training', 'Cash up', null],
    ['probation', 'Probation review', 60],
  ]);
  assert.equal(starterItems(policy, 'Assistant Branch Manager').length, 3);
  assert.equal(starterItems(policy, '').length, 3);
});
test('invalid configurations cannot replace a checklist', () => {
  for (const patch of [
    { roles: [manager, { ...manager, title: ' BRANCH  manager' }] },
    { roles: [{ ...manager, pack: 'director' }] },
    { reviewDays: 0 },
    { reviewDays: 731 },
    { reviewDays: 1.5 },
    { requirements: [], training: [] },
    { requirements: ['A', 'a'] },
    { training: ['x'.repeat(121)] },
    { roles: [null] },
  ])
    assert.equal(parseStarterPolicy({ ...custom, ...patch }), null);
});
