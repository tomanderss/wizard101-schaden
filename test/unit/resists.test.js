import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_RULES, ruleValue, pairKind, sanitizeRules, sanitizeOverrides, migrateLegacyTable, cellValue, enemyResist, setOverride, clearOverride, overrideCount, rulesFromRank, spinHp, spinMultiplier } from '../../js/resists.js';

const R = DEFAULT_RULES;
test('Formel: eigene Schule Resist, Gegenschule Boost, Balance-Gegner Boost von Tod/Mythos/Leben', () => {
  assert.equal(enemyResist(R, {}, false, 'death', 'death'), 20);
  assert.equal(enemyResist(R, {}, false, 'life', 'death'), -30);
  assert.equal(enemyResist(R, {}, false, 'balance', 'death'), -30);
  assert.equal(enemyResist(R, {}, false, 'balance', 'fire'), 0);
  assert.equal(enemyResist(R, {}, false, 'fire', 'storm'), 0);
  assert.equal(enemyResist(R, {}, true, 'death', 'death'), 80);
  assert.equal(enemyResist(R, {}, true, 'ice', 'fire'), -30);
  assert.equal(enemyResist(R, {}, false, null, 'fire'), 0);
  assert.equal(pairKind('storm', 'myth'), 'opp');
  assert.equal(pairKind('balance', 'balance'), 'own');
});
test('Formel passt sich dynamisch an, manuelle Korrekturen bleiben', () => {
  const rules = sanitizeRules({ mob: { own: 35, opp: 40 } });
  let o = setOverride({}, 'mob', 'fire', 'fire', 15, 1);
  assert.deepEqual(cellValue(rules, o, 'mob', 'fire', 'fire'), { value: 15, source: 'manual', formula: 35 });
  assert.deepEqual(cellValue(rules, o, 'mob', 'ice', 'ice'), { value: 35, source: 'formula', formula: 35 });
  assert.equal(enemyResist(rules, o, false, 'ice', 'fire'), -40);
  assert.equal(overrideCount(o), 1);
  o = clearOverride(o, 'mob', 'fire', 'fire');
  assert.equal(enemyResist(rules, o, false, 'fire', 'fire'), 35);
  assert.equal(overrideCount(o), 0);
});
test('alte vollständige Tabelle → nur echte Abweichungen werden Korrekturen', () => {
  const legacy = { mob: { fire: { fire: 20, ice: -30, storm: 0, life: 25 } }, boss: { death: { death: 70 } } };
  const o = migrateLegacyTable(legacy);
  assert.deepEqual(o, { mob: { fire: { life: 25 } }, boss: { death: { death: 70 } } });
});
test('Reparieren und Rang-Hilfe', () => {
  assert.deepEqual(sanitizeRules(null), R);
  assert.equal(sanitizeRules({ boss: { own: 'x' } }).boss.own, 80);
  assert.deepEqual(sanitizeOverrides({ mob: { fire: { fire: 'x', ice: '-20' } } }), { mob: { fire: { ice: -20 } }, boss: {} });
  const r = rulesFromRank(R, 4);
  assert.equal(r.mob.own, 30); assert.equal(r.mob.opp, 30); assert.equal(r.boss.own, 50);
  assert.equal(rulesFromRank(R, 12).boss.own, 80);
  assert.equal(ruleValue(sanitizeRules({ mob: { other: -10 } }), 'mob', 'fire', 'storm'), -10);
});
test('Drehrad: 5er-Raster, schneller = größere Sprünge, nie negativ', () => {
  assert.equal(spinHp(5000, 1), 5005);
  assert.equal(spinHp(5003, -1), 5000);
  assert.equal(spinHp(10, -5), 0);
  assert.equal(spinHp(1000, 2, 20), 1200);
  assert.equal(spinMultiplier(0.1), 1);
  assert.ok(spinMultiplier(2) > spinMultiplier(0.5));
});
