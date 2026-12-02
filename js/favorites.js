// favorites.js — Favoriten der Schnell-Multiplikatoren (rein, unit-getestet).
// Je Richtung (+ Verstärkung / − Schwächung) eine eigene Liste; sie ersetzt die
// großen Standard-Knöpfe. Gespeichert in settings.favorites = { pos: [], neg: [] }.

export const DEFAULT_FAVORITES = { pos: [25, 30, 35, 40, 70], neg: [25, 30, 50, 70, 80] };
export const MAX_FAVORITES = 10;

/** Gültiger Prozentwert (1–500, ganze Zahl) oder null. */
export function cleanPct(v) {
  const n = Math.round(Math.abs(Number(String(v).replace(',', '.'))));
  return Number.isFinite(n) && n >= 1 && n <= 500 ? n : null;
}

/** Liste einer Richtung — fehlt sie, gelten die Standardwerte. */
export function favoritesFor(settings, sign) {
  const key = sign < 0 ? 'neg' : 'pos';
  const list = settings && settings.favorites && Array.isArray(settings.favorites[key]) ? settings.favorites[key] : DEFAULT_FAVORITES[key];
  return [...new Set(list.map(cleanPct).filter(Boolean))].sort((a, b) => a - b);
}

/** Wert hinzufügen/entfernen; neue Liste (sortiert, ohne Dubletten, höchstens MAX). */
export function toggleFavorite(list, v) {
  const n = cleanPct(v);
  if (n == null) return list.slice();
  const has = list.includes(n);
  const next = has ? list.filter((x) => x !== n) : [...list, n];
  return [...new Set(next)].sort((a, b) => a - b).slice(0, MAX_FAVORITES);
}
