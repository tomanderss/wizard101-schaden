import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cmpVersion, newEntries } from '../../js/versions.js';
import { BUILD, CHANGELOG } from '../../js/buildinfo.js';
import { ICON_NAMES, hasIcon, icon } from '../../js/icons.js';
import { SCHOOLS } from '../../js/damage.js';

test('Versionsvergleich numerisch', () => {
  assert.equal(cmpVersion('0.10', '0.9'), 1);
  assert.equal(cmpVersion('1.0', '1.0'), 0);
  assert.equal(cmpVersion('0.2', '1.0'), -1);
});
test('Was ist neu: nur nach der gesehenen Version, Neuinstallation nichts', () => {
  const log = [{ version: '0.3' }, { version: '0.2' }, { version: '0.1' }];
  assert.deepEqual(newEntries(log, '0.1').map((e) => e.version), ['0.3', '0.2']);
  assert.deepEqual(newEntries(log, null), []);
});
test('BUILD = neuester Verlaufseintrag = .release-counter, Verlauf absteigend', () => {
  assert.equal(CHANGELOG[0].version, BUILD);
  assert.equal(readFileSync(new URL('../../.release-counter', import.meta.url), 'utf8').trim(), BUILD);
  for (let i = 1; i < CHANGELOG.length; i++) assert.equal(cmpVersion(CHANGELOG[i - 1].version, CHANGELOG[i].version), 1);
});
test('jede Schule und "any" hat ein Icon, unbekannte Namen liefern nichts', () => {
  for (const s of [...SCHOOLS, 'sun', 'moon', 'star', 'shadow', 'any']) assert.ok(hasIcon(s), s);
  assert.equal(icon('gibtsnicht'), '');
  assert.ok(ICON_NAMES.length > 20);
});
