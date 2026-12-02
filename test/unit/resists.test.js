import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultEnemyTable, sanitizeEnemyTable, enemyResist, setEnemyResist, spinHp, spinMultiplier } from '../../js/resists.js';

test('Standard: eigene Schule Resist, Gegenschule Boost, Rest 0', () => {
  const t = defaultEnemyTable();
  assert.equal(enemyResist(t, false, 'death', 'death'), 20);
  assert.equal(enemyResist(t, false, 'life', 'death'), -30);
  assert.equal(enemyResist(t, false, 'balance', 'death'), 0);
  assert.equal(enemyResist(t, true, 'death', 'death'), 80);
  assert.equal(enemyResist(t, true, 'ice', 'fire'), -30);
  assert.equal(enemyResist(t, false, null, 'fire'), 0);
});
test('setzen und reparieren', () => {
  let t = setEnemyResist(defaultEnemyTable(), 'boss', 'storm', 'myth', '45', -1);
  assert.equal(enemyResist(t, true, 'storm', 'myth'), -45);
  t = sanitizeEnemyTable({ mob: { fire: { fire: '35', ice: 'x' } } });
  assert.equal(t.mob.fire.fire, 35);
  assert.equal(t.mob.fire.ice, -30); // ungültig → Standard
  assert.equal(t.boss.fire.fire, 80);
  assert.equal(sanitizeEnemyTable(null).mob.life.life, 20);
});
test('Drehrad: 5er-Raster, schneller = größere Sprünge, nie negativ', () => {
  assert.equal(spinHp(5000, 1), 5005);
  assert.equal(spinHp(5003, -1), 5000);
  assert.equal(spinHp(10, -5), 0);
  assert.equal(spinHp(1000, 2, 20), 1200);
  assert.equal(spinMultiplier(0.1), 1);
  assert.ok(spinMultiplier(2) > spinMultiplier(0.5));
});
