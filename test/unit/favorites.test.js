import { test } from 'node:test';
import assert from 'node:assert/strict';
import { favoritesFor, toggleFavorite, cleanPct, DEFAULT_FAVORITES, MAX_FAVORITES } from '../../js/favorites.js';

test('ohne eigene Favoriten gelten die Standardwerte je Richtung', () => {
  assert.deepEqual(favoritesFor({}, 1), DEFAULT_FAVORITES.pos);
  assert.deepEqual(favoritesFor({}, -1), DEFAULT_FAVORITES.neg);
});
test('hinzufügen, entfernen, sortiert, ohne Dubletten, begrenzt', () => {
  assert.deepEqual(toggleFavorite([25, 70], 45), [25, 45, 70]);
  assert.deepEqual(toggleFavorite([25, 45, 70], 45), [25, 70]);
  assert.deepEqual(toggleFavorite([25], '33,4'), [25, 33]);
  assert.deepEqual(toggleFavorite([25], 'x'), [25]);
  assert.equal(toggleFavorite(Array.from({ length: MAX_FAVORITES }, (_, i) => i + 1), 99).length, MAX_FAVORITES);
  assert.deepEqual(favoritesFor({ favorites: { pos: [70, 25, 25, -30] } }, 1), [25, 30, 70]);
});
test('Werte bereinigen', () => {
  assert.equal(cleanPct(-50), 50);
  assert.equal(cleanPct(0), null);
  assert.equal(cleanPct(1000), null);
});

test('Karten-Favoriten stehen oben, sonst gleiche Reihenfolge', async () => {
  const { favCardsFirst, toggleFavCard } = await import('../../js/favorites.js');
  const cards = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }];
  assert.deepEqual(favCardsFirst(cards, ['c', 'a']).map((c) => c.id), ['a', 'c', 'b', 'd']);
  assert.deepEqual(favCardsFirst(cards, []).map((c) => c.id), ['a', 'b', 'c', 'd']);
  assert.deepEqual(toggleFavCard(['a'], 'b'), ['a', 'b']);
  assert.deepEqual(toggleFavCard(['a', 'b'], 'a'), ['b']);
  assert.deepEqual(toggleFavCard(undefined, 'x'), ['x']);
});
