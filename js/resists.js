// resists.js — Gegner-Tabelle: Resist/Boost je Gegnerart (Normal/Boss),
// Gegnerschule und eigener Schule (rein, unit-getestet).
//
// Vorzeichen wie im Rechner: positiv = Resist (Gegner nimmt weniger),
// negativ = Boost (Gegner nimmt mehr).
//
// Vorbelegung nach dem in Community-Wiki und Foren beschriebenen Muster:
// Gegner widerstehen ihrer eigenen Schule und nehmen Boost von der
// Gegenschule (Feuer↔Eis, Sturm↔Mythos, Leben↔Tod; Balance hat keine).
// Werte: Normal 20 % Resist / 30 % Boost (Beispiel des Nutzers), Boss 80 %
// Resist / 30 % Boost (Annahme aus der Recherche) — alles in den
// Einstellungen änderbar und im Rechner überschreibbar.
import { SCHOOLS } from './damage.js';

export const TIERS = ['mob', 'boss'];
export const OPPOSITE = { fire: 'ice', ice: 'fire', storm: 'myth', myth: 'storm', life: 'death', death: 'life' };
export const DEFAULT_PATTERN = { mob: { own: 20, opp: -30 }, boss: { own: 80, opp: -30 } };

const clamp = (n) => Math.max(-500, Math.min(100, Math.round(Number(n) || 0)));

/** Vollständige Standard-Tabelle { mob|boss: { gegner: { meine: wert } } }. */
export function defaultEnemyTable() {
  const t = {};
  for (const tier of TIERS) {
    t[tier] = {};
    for (const enemy of SCHOOLS) {
      t[tier][enemy] = {};
      for (const mine of SCHOOLS) {
        const p = DEFAULT_PATTERN[tier];
        t[tier][enemy][mine] = mine === enemy ? p.own : OPPOSITE[enemy] === mine ? p.opp : 0;
      }
    }
  }
  return t;
}

/** Gespeicherte Tabelle reparieren: fehlende Einträge = Standard, Zahlen begrenzt. */
export function sanitizeEnemyTable(raw) {
  const d = defaultEnemyTable();
  if (!raw || typeof raw !== 'object') return d;
  for (const tier of TIERS) for (const enemy of SCHOOLS) for (const mine of SCHOOLS) {
    const v = raw?.[tier]?.[enemy]?.[mine];
    if (v !== undefined && v !== null && v !== '' && Number.isFinite(Number(v))) d[tier][enemy][mine] = clamp(v);
  }
  return d;
}

/** Wert für einen Kampf; ohne Gegnerschule 0. */
export function enemyResist(table, boss, enemy, mine) {
  if (!enemy || !mine) return 0;
  const v = table?.[boss ? 'boss' : 'mob']?.[enemy]?.[mine];
  return Number.isFinite(Number(v)) ? Number(v) : 0;
}

/** Ein Feld setzen (rein, neue Tabelle). abs ≥ 0, sign 1 = Resist, −1 = Boost. */
export function setEnemyResist(table, tier, enemy, mine, abs, sign) {
  const t = JSON.parse(JSON.stringify(table));
  t[tier][enemy][mine] = clamp((sign < 0 ? -1 : 1) * Math.abs(Number(String(abs).replace(',', '.')) || 0));
  return t;
}

// ── Gegner-HP-Drehrad ──────────────────────────────────────────────────────
export const HP_STEP = 5;
/** Schrittweite je Rast abhängig von der Wischgeschwindigkeit (px/ms). */
export function spinMultiplier(speed) {
  const v = Math.abs(speed);
  return v < 0.25 ? 1 : v < 0.6 ? 4 : v < 1.2 ? 20 : 100;
}
/** Neuer HP-Wert: auf 5er gerastet, nie negativ. */
export function spinHp(current, steps, mult = 1) {
  const base = Math.round((Number(current) || 0) / HP_STEP) * HP_STEP;
  return Math.max(0, base + steps * mult * HP_STEP);
}
