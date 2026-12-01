import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { norm, searchCards, mergeCards, makeCustom, displayName } from '../../js/cards.js';

const cards = [
  { id: '1', en: 'Fire Dragon', de: 'Feuerdrache', kind: 'damage', school: 'fire' },
  { id: '2', en: 'Fire Cat', de: 'Feuerkatze', kind: 'damage', school: 'fire' },
  { id: '3', en: 'Storm Shark', kind: 'damage', school: 'storm' },
  { id: '4', en: 'Fireblade', de: 'Feuerklinge', kind: 'blade', school: 'fire', pct: 35 },
  { id: '5', en: 'Feint', kind: 'trap', school: 'any', pct: 70 },
];

describe('Suche', () => {
  test('Umlaute/ß werden geglättet', () => { assert.equal(norm('Größe Ä'), 'grosse a'); });
  test('findet deutsch und englisch', () => {
    assert.equal(searchCards(cards, 'feuerdr')[0].id, '1');
    assert.equal(searchCards(cards, 'dragon')[0].id, '1');
    assert.equal(searchCards(cards, 'shark')[0].id, '3');
  });
  test('Wortanfänge mehrerer Wörter', () => { assert.equal(searchCards(cards, 'st sh')[0].id, '3'); });
  test('Filter Art und Schule, "any" passt immer', () => {
    assert.deepEqual(searchCards(cards, '', { kinds: ['trap', 'blade'], school: 'storm' }).map((c) => c.id), ['5']);
    assert.equal(searchCards(cards, '', { kinds: ['damage'] }).length, 3);
  });
  test('exakter Treffer vor Präfix', () => {
    const r = searchCards([{ id: 'a', en: 'Fire' , kind: 'damage'}, { id: 'b', en: 'Fireball', kind: 'damage' }], 'fire');
    assert.equal(r[0].id, 'a');
  });
});

describe('Zusammenführen & eigene Karten', () => {
  test('eigene > Import > ausgeliefert', () => {
    const m = mergeCards([{ id: 'x', en: 'A' }], [{ id: 'x', en: 'B' }], [{ id: 'x', en: 'C' }]);
    assert.equal(m.length, 1);
    assert.equal(m[0].en, 'C');
    assert.equal(m[0].custom, true);
  });
  test('eigene Schadenskarte mit DoT, Werte bereinigt', () => {
    const c = makeCustom({ kind: 'damage', name: 'Test', school: 'ice', min: '500', max: '400', dotTotal: '300' });
    assert.deepEqual([c.min, c.max, c.dot.rounds], [500, 500, 3]);
    assert.equal(displayName(c), 'Test');
  });
  test('eigener Modifikator', () => {
    const t = makeCustom({ kind: 'trap', pct: '25', school: 'fire' });
    assert.deepEqual([t.kind, t.pct, t.school], ['trap', 25, 'fire']);
    assert.equal(makeCustom({ kind: 'enchant', flat: '125' }).flat, 125);
  });
});

describe('Pips bei eigenen Karten', () => {
  test('Zahl wird übernommen und begrenzt, X-Pip setzt perPip', () => {
    assert.equal(makeCustom({ kind: 'damage', name: 'A', min: 100, pips: '7' }).pips, 7);
    assert.equal(makeCustom({ kind: 'damage', name: 'A', min: 100, pips: '99' }).pips, 14);
    const x = makeCustom({ kind: 'damage', name: 'T', min: 100, perPip: true });
    assert.deepEqual([x.pips, x.perPip], ['X', true]);
    assert.equal(makeCustom({ kind: 'blade', name: 'K', pct: 35, pips: 0 }).pips, 0);
  });
});
