import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaults, clientDefaults, parseCompany } from '../lib/company.ts';
import { staffPrompt } from '../lib/staffBrand.ts';
import { hrNavigationMessages, makeHrTranslator } from '../lib/hrLocale.ts';
import { hrStaffMessages } from '../lib/hrStaffMessages.ts';
import { hrSurveyMessages } from '../lib/hrSurveyMessages.ts';

test('legacy exports keep the original brand or get independent neutral defaults', () => {
  for (const profile of [defaults, clientDefaults]) {
    const { website, ideas, ...legacy } = profile;
    assert.deepEqual(parseCompany(legacy), profile);
  }
  const other = {
    ...clientDefaults,
    name: 'Harbour',
    ideas: 'Suggestion Box',
    website: 'https://example.org/about',
  };
  assert.deepEqual(parseCompany(other), other);
  assert.deepEqual(parseCompany(defaults), defaults);
  for (const website of ['http://example.org', 'https://user:pass@example.org', 'javascript:void(0)'])
    assert.equal(parseCompany({ ...other, website }), null);
  for (const ideas of ['', 'a'.repeat(41)]) assert.equal(parseCompany({ ...other, ideas }), null);
});
test('all six staff languages use the current company and preserve custom questions', () => {
  const translate = makeHrTranslator([...hrNavigationMessages, ...hrStaffMessages, ...hrSurveyMessages]);
  const name = 'Oak & Elm $&';
  for (const lang of ['en', 'ga', 'pt', 'fr', 'es', 'de']) {
    for (const [key] of [...hrNavigationMessages, ...hrSurveyMessages].filter(([key]) =>
      key.includes('OAKBERRY'),
    )) {
      const value = staffPrompt(key, name, (input) => translate(lang, input));
      assert.ok(value.includes(name), value);
      assert.ok(!value.includes('OAKBERRY'));
    }
    for (const [key] of hrStaffMessages.filter(([key]) => key.includes('{company}'))) {
      assert.ok(translate(lang, key, { company: name }).includes(name));
    }
  }
  const custom = 'How did the meeting with OAKBERRY go?';
  assert.equal(staffPrompt(custom, name), custom);
});

test('older profiles get safe link defaults and explicit links stay company-specific', () => {
  for (const profile of [clientDefaults, defaults]) {
    const { trainingUrl, applicantPrivacyUrl, ...old } = profile;
    assert.deepEqual(parseCompany(old), profile);
  }
  for (const key of ['trainingUrl', 'applicantPrivacyUrl']) {
    const url = 'https://example.org/staff/notice';
    assert.equal(parseCompany({ ...clientDefaults, [key]: url })[key], url);
    assert.equal(parseCompany({ ...clientDefaults, [key]: 'https://login:password@example.org' }), null);
    assert.equal(parseCompany({ ...clientDefaults, [key]: 'javascript:void(0)' }), null);
    assert.equal(parseCompany(clientDefaults)[key], '');
  }
});
test('new company-branded survey questions retain built-in translations', () => {
  const translate = makeHrTranslator(hrSurveyMessages);
  const key = 'I would recommend OAKBERRY as a place to work.';
  const question = staffPrompt(key, 'North & West');
  assert.ok(!question.includes('OAKBERRY'));
  assert.equal(
    staffPrompt(question, 'North & West', (s) => translate('fr', s)),
    translate('fr', key).replace('OAKBERRY', 'North & West'),
  );
});
