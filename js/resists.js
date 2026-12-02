// resists.js — Gegner-Resist/Boost aus einer FORMEL plus manuellen Korrekturen
// (rein, unit-getestet).
//
// Vorzeichen wie im Rechner: positiv = Resist (Gegner nimmt weniger),
// negativ = Boost (Gegner nimmt mehr).
//
// Formel (Community-Wiki/Foren, keine offizielle Tabelle — alles änderbar):
//  • Gegner widerstehen ihrer EIGENEN Schule (Resist „own“).
//  • Sie nehmen Boost von ihrer GEGENSCHULE: Feuer↔Eis, Sturm↔Mythos,
//    Leben↔Tod („opp“).
//  • Balance hat keine Gegenschule; Balance-Gegner nehmen laut Foren Boost von
//    Tod, Mythos und Leben („balance“).
//  • Alle übrigen Paare: „other“ (Standard 0).
//  • NACH RANG (Standard): Resist gegen die eigene Schule = Boost von der
//    Gegenschule = 10 % · (Rang − 1), für Bosse genauso (Foren: Rang-4-Boss 30 %,
//    Rang-7-Boss 60 %). Balance-Gegner teilen den Boost auf Tod/Mythos/Leben
//    auf (Rang 7: 60 % → je 20 %). Vom Nutzer bestätigt: Rang 3 → 20 %,
//    Rang 4 (Elite und Boss) → 30 % Boost beim Prisma auf Tod-Gegner.
//  • FESTE WERTE (umschaltbar): eigene Felder je Normal/Boss.
// Jedes Feld der Tabelle kann MANUELL korrigiert werden (overrides); alles
// andere folgt dynamisch der Formel.
import { SCHOOLS } from './damage.js';

export const TIERS = ['mob', 'boss'];
export const OPPOSITE = { fire: 'ice', ice: 'fire', storm: 'myth', myth: 'storm', life: 'death', death: 'life' };
export const BALANCE_WEAK = ['death', 'myth', 'life'];
export const DEFAULT_RULES = {
  mode: 'rank', // 'rank' = nach Gegner-Rang, 'fixed' = feste Werte
  mob: { perRank: 10, own: 20, opp: 30, balance: 30, other: 0 },
  boss: { perRank: 10, own: 80, opp: 30, balance: 30, other: 0 },
};
export const DEFAULT_RANK = 3;
export const MAX_RANK = 20;
export const clampRank = (r) => Math.max(1, Math.min(MAX_RANK, Math.round(Number(r) || DEFAULT_RANK)));
/** Bisherige Vorbelegung (v0.21/0.22) — nur für die Übernahme alter Tabellen. */
const LEGACY = { mob: { own: 20, opp: -30 }, boss: { own: 80, opp: -30 } };

const clamp = (n) => Math.max(-500, Math.min(100, Math.round(Number(n) || 0)));
const pct = (n, d) => { const v = Number(String(n ?? '').replace(',', '.')); return Number.isFinite(v) && String(n ?? '').trim() !== '' ? Math.max(0, Math.min(500, Math.round(Math.abs(v)))) : d; };

/** Art des Paars für Anzeige und Formel: 'own' | 'opp' | 'balance' | 'other'. */
export function pairKind(enemy, mine) {
  if (mine === enemy) return 'own';
  if (OPPOSITE[enemy] === mine) return 'opp';
  if (enemy === 'balance' && BALANCE_WEAK.includes(mine)) return 'balance';
  return 'other';
}

/** Formelwert (signiert). own = Resist, opp/balance = Boost, other = Resist (+) / Boost (−). */
export function ruleValue(rules, tier, enemy, mine, rank = DEFAULT_RANK) {
  const r = (rules && rules[tier]) || DEFAULT_RULES[tier];
  const k = pairKind(enemy, mine);
  if ((rules?.mode || DEFAULT_RULES.mode) === 'rank') {
    const v = Math.max(0, Math.min(100, Math.round((Number(r.perRank) || 0) * (clampRank(rank) - 1))));
    if (k === 'own') return v;
    if (k === 'opp') return -v;
    if (k === 'balance') return -Math.floor(v / 3);
    return clamp(r.other);
  }
  if (k === 'own') return clamp(r.own);
  if (k === 'opp' || k === 'balance') return -clamp(Math.abs(r[k]));
  return clamp(r.other);
}

export function sanitizeRules(raw) {
  const out = { mode: raw?.mode === 'fixed' ? 'fixed' : 'rank' };
  for (const t of TIERS) {
    const d = DEFAULT_RULES[t], r = (raw && raw[t]) || {};
    const other = Number(r.other);
    out[t] = { perRank: Math.min(50, pct(r.perRank, d.perRank)), own: pct(r.own, d.own), opp: pct(r.opp, d.opp), balance: pct(r.balance, d.balance), other: Number.isFinite(other) ? clamp(other) : d.other };
  }
  return out;
}

export function sanitizeOverrides(raw) {
  const out = { mob: {}, boss: {} };
  for (const t of TIERS) for (const e of SCHOOLS) for (const m of SCHOOLS) {
    const v = raw?.[t]?.[e]?.[m];
    if (v === undefined || v === null || v === '' || !Number.isFinite(Number(v))) continue;
    (out[t][e] ||= {})[m] = clamp(v);
  }
  return out;
}

/** Alte vollständige Tabelle → nur die Felder, die vom alten Standard abwichen. */
export function migrateLegacyTable(table) {
  const out = { mob: {}, boss: {} };
  if (!table || typeof table !== 'object') return out;
  for (const t of TIERS) for (const e of SCHOOLS) for (const m of SCHOOLS) {
    const v = table?.[t]?.[e]?.[m];
    if (v === undefined || !Number.isFinite(Number(v))) continue;
    const old = m === e ? LEGACY[t].own : OPPOSITE[e] === m ? LEGACY[t].opp : 0;
    if (clamp(v) !== old) (out[t][e] ||= {})[m] = clamp(v);
  }
  return out;
}

/** Wert + Herkunft für eine Zelle. */
export function cellValue(rules, overrides, tier, enemy, mine, rank) {
  const o = overrides?.[tier]?.[enemy]?.[mine];
  if (o !== undefined && Number.isFinite(Number(o))) return { value: Number(o), source: 'manual', formula: ruleValue(rules, tier, enemy, mine, rank) };
  const f = ruleValue(rules, tier, enemy, mine, rank);
  return { value: f, source: 'formula', formula: f };
}

/** Wert für einen Kampf; ohne Gegnerschule 0. */
export function enemyResist(rules, overrides, boss, enemy, mine, rank) {
  if (!enemy || !mine) return 0;
  return cellValue(rules, overrides, boss ? 'boss' : 'mob', enemy, mine, rank).value;
}

/** Manuelle Korrektur setzen (abs ≥ 0, sign 1 = Resist, −1 = Boost) — neue Overrides. */
export function setOverride(overrides, tier, enemy, mine, abs, sign) {
  const o = sanitizeOverrides(overrides);
  (o[tier][enemy] ||= {})[mine] = clamp((sign < 0 ? -1 : 1) * Math.abs(Number(String(abs).replace(',', '.')) || 0));
  return o;
}
/** Korrektur entfernen → Feld folgt wieder der Formel. */
export function clearOverride(overrides, tier, enemy, mine) {
  const o = sanitizeOverrides(overrides);
  if (o[tier][enemy]) { delete o[tier][enemy][mine]; if (!Object.keys(o[tier][enemy]).length) delete o[tier][enemy]; }
  return o;
}
export function overrideCount(overrides) {
  let n = 0;
  for (const t of TIERS) for (const e of Object.keys(overrides?.[t] || {})) n += Object.keys(overrides[t][e]).length;
  return n;
}

