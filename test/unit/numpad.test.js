import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isIPad, padWanted, applyKey, MAX_LEN } from '../../js/numpad.js';

test('iPad-Erkennung (auch iPadOS als Macintosh mit Touch)', () => {
  assert.equal(isIPad({ userAgent: 'Mozilla/5.0 (iPad; CPU OS 16_0 like Mac OS X)' }), true);
  assert.equal(isIPad({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', maxTouchPoints: 5 }), true);
  assert.equal(isIPad({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', maxTouchPoints: 0 }), false);
  assert.equal(isIPad({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', maxTouchPoints: 5 }), false);
  assert.equal(padWanted('auto', { userAgent: 'iPad' }), true);
  assert.equal(padWanted('on', { userAgent: 'iPhone' }), true);
  assert.equal(padWanted('off', { userAgent: 'iPad' }), false);
});
test('Tasten: ersetzen beim ersten Druck, löschen, Komma nur bei Kommazahlen, Länge begrenzt', () => {
  assert.equal(applyKey('1200', '4', { fresh: true }), '4');
  assert.equal(applyKey('45', '0'), '450');
  assert.equal(applyKey('450', 'back'), '45');
  assert.equal(applyKey('450', 'back', { fresh: true }), '45');
  assert.equal(applyKey('45', 'clear'), '');
  assert.equal(applyKey('2', ','), '2');
  assert.equal(applyKey('2', ',', { decimal: true }), '2,');
  assert.equal(applyKey('2,5', ',', { decimal: true }), '2,5');
  assert.equal(applyKey('', ',', { decimal: true }), '0,');
  assert.equal(applyKey('0', '7'), '7');
  assert.equal(applyKey('9'.repeat(MAX_LEN), '1'), '9'.repeat(MAX_LEN));
});
