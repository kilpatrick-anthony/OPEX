import test from 'node:test';
import assert from 'node:assert/strict';
import { parseShiftPlan, tasksFor, versionLessons } from '../lib/shiftPlan.ts';
import { officeLessons, retailLessons } from '../lib/shiftExamples.ts';

test('both packs share four shifts and have separate final tasks', () => {
  for (const lessons of [officeLessons, retailLessons]) {
    const plan = versionLessons(parseShiftPlan(lessons), [], () => crypto.randomUUID());
    const team = tasksFor(plan, 'team'),
      lead = tasksFor(plan, 'lead');
    assert.equal(team.length, 5);
    assert.deepEqual(team.slice(0, 4), lead.slice(0, 4));
    assert.equal(team[4].skill, plan[4].key);
    assert.equal(lead[4].skill, plan[5].key);
    assert.equal(lead[4].local, true);
    assert.equal(lead[1].local, false);
  }
});
test('new versions retain keys only for unchanged lessons', () => {
  const first = versionLessons(officeLessons, [], () => crypto.randomUUID());
  const next = structuredClone(officeLessons);
  next[0].local = false;
  next[1].answer = 2;
  next[2].options.reverse();
  const second = versionLessons(next, first, () => crypto.randomUUID());
  assert.deepEqual(
    second.map((s, i) => s.key === first[i].key),
    [false, false, false, true, true, true],
  );
  assert.equal(first[1].answer, 0);
});
test('rejects invalid packs, incomplete prompts and ambiguous quizzes', () => {
  assert.equal(parseShiftPlan(officeLessons.slice(1)), null);
  for (const patch of [
    { title: officeLessons[1].title },
    { text: ' ' },
    { options: ['A', ' a ', 'B'] },
    { answer: 3 },
    { answer: '1' },
    { local: null },
    { task: 'a'.repeat(161) },
  ]) {
    assert.equal(parseShiftPlan([{ ...officeLessons[0], ...patch }, ...officeLessons.slice(1)]), null);
  }
});
