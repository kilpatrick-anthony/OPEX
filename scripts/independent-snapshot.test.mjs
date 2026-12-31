import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { eligible, prepare } from './independent-snapshot.mjs';

test('exclude customer data, history, deployment settings and unknown files', () => {
  for (const p of [
    '.env.local',
    'public/oakberry-logo.png',
    'public/anything.svg',
    'scripts/db-seed.mjs',
    'scripts/db-reset.mjs',
    'scripts/import-oaker-history.mjs',
    'scripts/independent-snapshot.mjs',
    'vercel.json',
    'lib/../lib/file.ts',
    'lib/fixtures/data.ts',
    'app/exports/client.csv',
    'app/seed.ts',
    'lib/.private.ts',
    'app/settings.json',
  ])
    assert.equal(eligible(p), false, p);
  assert.throws(() => prepare('lib/new.ts', "const url='https://oakberry.ie'"));
  assert.throws(() => prepare('lib/db.ts', 'changed'));
  assert.equal(eligible('lib/file.ts', '120000'), false);
});

test('preview replacements remove client settings while preserving the original files', () => {
  for (const path of [
    'lib/company.ts',
    'lib/oaker.ts',
    'lib/hrLocale.ts',
    'lib/oakerEmail.ts',
    'lib/db.ts',
    'lib/workspaceDb.ts',
    'app/careers/page.tsx',
    'app/hr/attendance/page.tsx',
    'scripts/db-init.mjs',
    'package.json',
  ]) {
    const source = readFileSync(new URL('../' + path, import.meta.url), 'utf8');
    const output = prepare(path, source);
    assert.notEqual(source, output);
    if (path === 'lib/oaker.ts') assert.ok(output.includes('OAKER_QUESTIONS: OakerQuestion[] = [];'));
    assert.doesNotMatch(
      output,
      /oakberry|berryoak|berry good ideas|claude\.ai\/artifact|db:seed|db:reset|import-history|INSERT INTO stores .*Warehouse/i,
    );
    if (path === 'lib/workspaceDb.ts') assert.match(output, /legacyHost = false/);
    if (path === 'lib/oakerEmail.ts') assert.doesNotMatch(output, /readFileSync|logoPath/);
  }
});

test('snapshot selects committed files explicitly and refuses overwrites', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'portal-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const cwd = join(dir, 'source'),
    out = join(dir, 'output');
  mkdirSync(join(cwd, 'lib'), { recursive: true });
  const git = (...args) => execFileSync('git', args, { cwd }).toString().trim();
  git('init', '-q');
  writeFileSync(join(cwd, 'lib/file.ts'), 'original');
  writeFileSync(join(cwd, 'lib/other.ts'), 'other');
  writeFileSync(join(cwd, 'lib/issue.ts'), 'Berryoak');
  writeFileSync(join(cwd, 'vercel.json'), '{}');
  symlinkSync('file.ts', join(cwd, 'lib/link.ts'));
  git('add', '.');
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.org', 'commit', '-qm', 'fixture');
  const sha = git('rev-parse', 'HEAD');
  writeFileSync(join(cwd, 'lib/file.ts'), 'uncommitted');
  const run = (...args) =>
    JSON.parse(
      execFileSync(
        process.execPath,
        [fileURLToPath(new URL('./independent-snapshot.mjs', import.meta.url)), sha, ...args],
        { cwd, stdio: 'pipe' },
      ),
    );
  const report = run();
  assert.deepEqual(report.review, ['lib/issue.ts']);
  assert.deepEqual(report.excluded, ['lib/link.ts', 'vercel.json']);
  assert.throws(() => run(out, 'lib/file.ts', 'lib/issue.ts'));
  assert.throws(() => run(out));
  assert.throws(() => run(join(cwd, 'output'), 'lib/file.ts'));
  assert.ok(!existsSync(out));
  run(out, 'lib/file.ts');
  assert.equal(readFileSync(join(out, 'lib/file.ts'), 'utf8'), 'original');
  for (const path of ['.git', 'lib/other.ts', 'vercel.json']) assert.ok(!existsSync(join(out, path)));
  assert.throws(() => run(out, 'lib/file.ts'));
});

import { lessons } from './independent-lessons.mjs';
import { parseShiftPlan, tasksFor } from '../lib/shiftPlan.ts';
import { makeHrTranslator } from '../lib/hrLocale.ts';

const prepared = (path) => prepare(path, readFileSync(new URL('../' + path, import.meta.url), 'utf8'));

test('independent training works for both roles in six languages', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'portal-lessons-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const moduleFor = async (name) => {
    const content = prepared('lib/' + name + '.ts');
    const file = join(dir, name + '.ts');
    writeFileSync(
      file,
      content
        .replace("import 'server-only';", '')
        .replace("'@/lib/peopleDevelopment'", "'./peopleDevelopment.ts'"),
    );
    return import(pathToFileURL(file).href);
  };
  const { standardSkills } = await moduleFor('peopleDevelopment');
  const { onboardingTasks, onboardingLessons } = await moduleFor('onboardingLessons');
  const { hrLessonMessages } = await moduleFor('hrLessonMessages');
  const translate = makeHrTranslator(hrLessonMessages);
  assert.equal(standardSkills.length, 6);
  assert.equal(new Set(hrLessonMessages.map((r) => r[0])).size, 36);
  const plan = standardSkills.map((s, i) => ({
    ...s,
    task: onboardingTasks(i === 5 ? 'lead' : 'team')[Math.min(i, 4)].title,
    ...onboardingLessons[s.key],
  }));
  assert.ok(parseShiftPlan(plan));
  for (const role of ['team', 'lead'])
    assert.deepEqual(
      tasksFor(plan, role).map((t) => t.skill),
      onboardingTasks(role).map((t) => t.skill),
    );
  for (const [i, lang] of ['en', 'ga', 'pt', 'fr', 'es', 'de'].entries()) {
    for (const [j, l] of plan.entries()) {
      const translated = [l.task, l.text, l.question, ...l.options].map((v) => translate(lang, v));
      assert.deepEqual(translated, lessons[j].languages[i]);
      assert.equal(translated[3 + l.answer], lessons[j].languages[i][3 + lessons[j].answer]);
    }
  }
});

test('starter settings, dashboard and recruitment use independent defaults', () => {
  for (const path of [
    'lib/hrTypes.ts',
    'lib/hrWorkforce.ts',
    'app/hr/dashboard.tsx',
    'app/company/StarterEditor.tsx',
    'app/company/ShiftEditor.tsx',
    'lib/hrLessonMessages.ts',
    'lib/peopleDevelopment.ts',
    'lib/onboardingLessons.ts',
  ]) {
    assert.doesNotMatch(prepared(path), /fit for work|haccp|allergen|food service|matcha|bowl|levelOne/i);
  }
  const hire = prepared('app/hr/recruitment/applicants/actions.ts');
  assert.match(hire, /starterItems\(\(await readStarterPolicy\(\)\).policy, title\)/);
  assert.ok(hire.includes('${start}::date + (item.value->>2)::integer'));
  assert.doesNotMatch(hire, /coreChecklist/);
});

test('review fixed document links and legacy training in new files, allow dynamic template management', () => {
  for (const source of [
    'https://docs.google.com/document/d/abcdefghijk/edit',
    'https://drive.google.com/drive/folders/abcdefghijk',
    'https://drive.google.com/open?id=abcdefghijk',
    'Matcha preparation',
    'HACCP training',
  ]) {
    assert.throws(() => prepare('lib/imported.ts', source));
  }
  for (const path of [
    'lib/hrDocumentGoogle.ts',
    'lib/hrDocumentDb.ts',
    'app/hr/documents/actions.ts',
    'app/hr/documents/page.tsx',
    'lib/hrDocumentPdf.ts',
  ]) {
    assert.equal(prepared(path), readFileSync(new URL('../' + path, import.meta.url), 'utf8'));
  }
});
