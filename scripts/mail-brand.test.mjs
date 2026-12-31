import test from 'node:test';
import assert from 'node:assert/strict';
import { sender, mailOrigin, htmlText, reportSlug, reportColour, checkLabel } from '../lib/mailBrand.ts';
import { clientDefaults } from '../lib/company.ts';
test('portal links require a consistent HTTPS origin', () => {
  assert.equal(
    mailOrigin('https://staff.example.org/', 'https://staff.example.org'),
    'https://staff.example.org',
  );
  for (const args of [
    [],
    ['http://a.example'],
    ['https://a.example', 'https://b.example'],
    ['https://user@a.example'],
    ['https://a.example/path'],
  ])
    assert.throws(() => mailOrigin(...args));
});
test('sender overrides remain intact and brand labels stay separate from the mailbox', () => {
  assert.equal(sender('Example', 'Custom <test@example.org>', 'x'), 'Custom <test@example.org>');
  assert.deepEqual(sender('Office, Ltd', '', 'test@example.org'), {
    name: 'Office, Ltd',
    address: 'test@example.org',
  });
  assert.equal(htmlText('A & <B> "C"'), 'A &amp; &lt;B&gt; &quot;C&quot;');
});
test('report labels, file names and colours are company-specific', () => {
  assert.equal(checkLabel(clientDefaults, 'express'), 'Standards Express');
  assert.equal(reportSlug('Équipe / West'), 'equipe-west');
  assert.equal(reportSlug('...'), 'report');
  assert.equal(reportColour('#123456').css, '#123456');
  assert.notEqual(reportColour('#ffffff').css, '#ffffff');
});
