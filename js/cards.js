// cards.js — Kartendatenbank: ausgelieferte Daten (data/cards.json) +
// In-App-Import + eigene Karten, dazu die Suche (deutsch UND englisch).
// Rein bis auf `fetchBundled`; unit-getestet in test/unit/cards.test.js.

export const KINDS = {
  damage: 'Schaden', blade: 'Klinge', weakness: 'Schwäche', trap: 'Falle', shield: 'Schild',
  global: 'Global', aura: 'Aura', targetAura: 'Aura (Gegner)', enchant: 'Verzauberung', prism: 'Prisma',
};
/** Wo ein Modifikator liegt: beim Zaubernden oder auf dem Gegner. */
export const MOD_SIDE = { blade: 'self', weakness: 'self', aura: 'self', global: 'field', trap: 'target', shield: 'target', targetAura: 'target', prism: 'target' };

/** Suchform: klein, ohne Akzente, ß→ss, nur Buchstaben/Ziffern. */
export function norm(s) {
  return String(s || '').toLowerCase().replace(/ß/g, 'ss').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
}

export function displayName(c) { return c.de || c.en || c.name || '?'; }

/** Karten zusammenführen: eigene > Import > ausgeliefert (gleiche id ersetzt). */
export function mergeCards(bundled = [], imported = [], custom = []) {
  const map = new Map();
  for (const c of bundled) map.set(c.id, c);
  for (const c of imported) map.set(c.id, c);
  for (const c of custom) map.set(c.id, { ...c, custom: true });
  return [...map.values()];
}

/**
 * Suche mit Rangfolge: exakter Name > Wortanfang > enthalten. Leerer Text =
 * alle (alphabetisch). Filter: kinds (Array), school ('any' passt immer).
 */
export function searchCards(cards, query, { kinds = null, school = null, limit = 60 } = {}) {
  const q = norm(query);
  const words = q ? q.split(' ') : [];
  const out = [];
  for (const c of cards) {
    if (kinds && !kinds.includes(c.kind)) continue;
    if (school && c.school && c.school !== 'any' && c.school !== school) continue;
    const names = [norm(c.de), norm(c.en), norm(c.name)].filter(Boolean);
    let score = 0;
    if (!q) score = 1;
    else {
      for (const n of names) {
        if (n === q) score = Math.max(score, 100);
        else if (n.startsWith(q)) score = Math.max(score, 60);
        else if (words.every((w) => n.split(' ').some((p) => p.startsWith(w)))) score = Math.max(score, 40);
        else if (words.every((w) => n.includes(w))) score = Math.max(score, 20);
      }
    }
    if (score) out.push({ c, score });
  }
  out.sort((a, b) => b.score - a.score || displayName(a.c).localeCompare(displayName(b.c), 'de'));
  return out.slice(0, limit).map((x) => x.c);
}

/** Eigene Karte/Modifikator aus Formulardaten (validiert). */
export function makeCustom(f) {
  const kind = KINDS[f.kind] ? f.kind : 'damage';
  const id = f.id || 'custom:' + Date.now().toString(36);
  const name = String(f.name || '').trim().slice(0, 50) || (kind === 'damage' ? 'Eigene Karte' : KINDS[kind]);
  const school = f.school || 'any';
  if (kind === 'damage') {
    const min = Math.max(0, Math.round(Number(f.min) || 0));
    const max = Math.max(min, Math.round(Number(f.max) || min));
    const perPip = !!f.perPip;
    const pips = perPip ? 'X' : Math.max(0, Math.min(14, Math.round(Number(f.pips) || 0)));
    const card = { id, en: name, name, de: name, kind, school, pips, min, max, source: 'custom' };
    if (perPip) card.perPip = true;
    const dt = Math.round(Number(f.dotTotal) || 0);
    if (dt > 0) card.dot = { total: dt, rounds: Math.max(1, Math.round(Number(f.dotRounds) || 3)) };
    return card;
  }
  const pips = Math.max(0, Math.min(14, Math.round(Number(f.pips) || 0)));
  if (kind === 'enchant') return { id, en: name, name, de: name, kind, school: 'any', flat: Math.round(Number(f.flat) || 0), pips, source: 'custom' };
  return { id, en: name, name, de: name, kind, school, pct: Number(f.pct) || 0, pips, source: 'custom' };
}

export async function fetchBundled(url = './data/cards.json') {
  const r = await fetch(url, { cache: 'no-cache' }).catch(() => null);
  if (!r || !r.ok) return { cards: [], meta: null };
  const d = await r.json();
  return { cards: d.cards || [], meta: { source: d.source, exportedAt: d.exportedAt, built: d.built } };
}
