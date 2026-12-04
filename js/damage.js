// damage.js — Rechenkern (rein, ohne DOM, unit-getestet).
//
// Reihenfolge laut KingsIsle-Entwickler (Twitter, im offiziellen Forum zitiert):
//   eigene Ausrüstung (% dann flach) → eigene Aura → eigene Talismane (Klingen)
//   → globaler Effekt → Aura des Ziels → Schutzzauber des Ziels (Fallen, Schilde)
//   → Ausrüstung des Ziels (flach dann %) → kritischer Treffer
// Gestapelte Klingen/Fallen wirken vom ZULETZT gespielten zum zuerst gespielten.
//
// Schaden-% und Resist-% laufen seit dem Frühjahrs-Update 2021 über eine
// Grenzkurve (bis zum Knick linear 1 % je Punkt, danach abnehmend). Form und
// Konstanten: Final Bastion (mit den Entwicklern abgestimmt), Rechner
// finalbastion.com/w101-damage-resist-pierce-calculator. Pierce zieht vom
// Resist ab, BEVOR die Kurve greift. Die Konstanten sind „Dashboard-Werte“,
// die KingsIsle ändern kann — deshalb in den Einstellungen änderbar.
//
// NUTZERREGEL: Nach JEDEM Schritt wird auf eine ganze Zahl ABGERUNDET
// (355,1 → 355, 355,9 → 355, 1560,6 → 1560), erst dann kommt der nächste
// Faktor. (Zwischenzeitlich kaufmännisch — Nutzerwunsch: doch immer abrunden.)

export const SCHOOLS = ['fire', 'ice', 'storm', 'myth', 'life', 'death', 'balance'];
export const ASTRAL = ['sun', 'moon', 'star', 'shadow'];

export const DEFAULT_CURVE = {
  dmg: { L: 2, k0: 190, n0: -40 },   // PvE: linear bis 150 %, Grenze +200 %
  res: { L: 1.25, k0: 120, n0: -20 },// PvE: linear bis 100 %, Grenze 125 %
  critMult: 2,
};

/** Grenzkurve (Final Bastion „magic“): Stat → Zusatz-Multiplikator (dezimal). */
export function curve(x, { L, k0, n0 }) {
  if (!(x > 0)) return 0;
  if (x <= k0 + n0) return x / 100;
  const k = k0 !== 0 ? Math.log((100 * L) / (100 * L - k0)) / k0 : L / 100;
  const n = Math.log(1 - (k0 + n0) / (100 * L)) + k * (k0 + n0);
  return L - L / Math.exp(k * x - n);
}

/** Ausgehender Faktor aus dem Schaden-Stat (≥ 1). */
export function outgoingFactor(damagePct, c = DEFAULT_CURVE) {
  return Math.max(1 + curve(Number(damagePct) || 0, c.dmg), 1);
}

/** Eingehender Faktor aus Resist des Ziels und eigenem Pierce.
 *  Negativer Resist = Schwäche/Boost des Ziels: linear, Pierce wirkt nicht. */
export function incomingFactor(resistPct, piercePct, c = DEFAULT_CURVE) {
  const r = Number(resistPct) || 0;
  if (r < 0) return 1 - r / 100;
  const eff = Math.max(r - Math.max(Number(piercePct) || 0, 0), 0);
  return Math.max(1 - curve(eff, c.res), 0);
}

// Kaufmännisch runden (ab ,5 auf). Das kleine Epsilon fängt Gleitkomma-Reste
// ab (z. B. 1,15 × 100 = 114,999…), damit ,5 wirklich aufgerundet wird.
// NUTZERREGEL: nach jedem Schritt ABRUNDEN (Epsilon gegen Gleitkomma-Reste, 0,1+0,2 …).
const rnd = (x) => Math.floor(x + 1e-9);

/** Gilt ein Modifikator für diese Schule? (school: 'any' | Schule | [Schulen]) */
export function modApplies(mod, school) {
  const s = mod.school ?? 'any';
  if (s === 'any') return true;
  return Array.isArray(s) ? s.includes(school) : s === school;
}

const pctFactor = (pct) => 1 + (Number(pct) || 0) / 100;

/** Gegenschulen für Prismen (Balance hat keine). */
export const PRISM_TO = { fire: 'ice', ice: 'fire', storm: 'myth', myth: 'storm', life: 'death', death: 'life' };
/** Wandelt ein Prisma diesen Treffer um? `from` leer = „passt immer“ (Schnell-Prisma). */
export function prismConverts(m, school) {
  if (!m || m.kind !== 'prism' || !PRISM_TO[school]) return false;
  return !m.from || m.from === school;
}
/** Schule nach allen Prismen (für den Resist des Gegners). */
export function finalSchool(mods, school) {
  let s = school;
  for (const m of (mods || [])) if (m.kind === 'prism' && prismConverts(m, s)) s = m.to || PRISM_TO[s];
  return s;
}

/**
 * Eine Schadensrechnung für EINEN Basiswert. Liefert Endwert + Rechenweg.
 * @param {number} base       Grundschaden der Karte (ein Wert aus der Spanne)
 * @param {object} ctx
 *   school, enchant (flach), caster {damage, flat, pierce}, mods (in GESPIELTER
 *   Reihenfolge): [{kind:'blade'|'weakness'|'trap'|'shield'|'global'|'aura'|'targetAura', pct, school, name}],
 *   target {resist, flatResist}, curve
 */
export function computeHit(base, ctx) {
  const c = ctx.curve || DEFAULT_CURVE;
  const school = ctx.school;
  const steps = [];
  let v = rnd(Number(base) || 0);
  steps.push({ key: 'base', value: v });
  const push = (key, next, extra = {}) => { v = rnd(next); steps.push({ key, value: v, ...extra }); };

  if (ctx.enchant) push('enchant', v + Number(ctx.enchant), { add: Number(ctx.enchant) });

  const out = outgoingFactor(ctx.caster?.damage, c);
  if (out !== 1) push('gear', v * out, { factor: out });
  const flat = Number(ctx.caster?.flat) || 0;
  if (flat) push('flat', v + flat, { add: flat });

  const all = ctx.mods || [];
  const mods = all.filter((m) => modApplies(m, school));
  const byKind = (...kinds) => mods.filter((m) => kinds.includes(m.kind));

  // ── Pierce wird AUFGEBRAUCHT (im Spiel bestätigt: Turmschild −50 % mit 1 %
  // Pierce zeigt „durchstochen“ −49 %): erst negative Auren des Gegners, dann
  // Schilde (in Rechenreihenfolge), der Rest gegen den Resist. Klingen, Fallen
  // und Schwächen werden nicht durchstochen. Ein Minus-Schnellwert zählt als
  // Schild, außer er ist als Schwäche markiert (`qkind: 'weakness'`).
  const piercePlus = mods.filter((m) => m.kind === 'pierce').reduce((t, m) => t + (Number(m.pct) || 0), 0);
  let pierceLeft = Math.max((Number(ctx.caster?.pierce) || 0) + piercePlus, 0);
  // Gegner-Seite vorab durchgehen: welche Fallen/Schilde greifen (Prisma!), Endschule.
  // Schilde wirken nur auf den Direktschaden, nicht auf den Schaden über Zeit
  // (Nutzerhinweis; Klingen, Schwächen und Fallen wirken auf beides).
  const isQuickShield = (m) => m.kind === 'quick' && (Number(m.pct) || 0) < 0 && m.qkind !== 'weakness';
  const noShield = (m) => !(ctx.noShields && (m.kind === 'shield' || isQuickShield(m)));
  let cur = school;
  const targetSide = [];
  for (const m of all.filter((x) => ['trap', 'shield', 'prism'].includes(x.kind) && noShield(x))) {
    if (m.kind === 'prism') { if (prismConverts(m, cur)) { const to = m.to || PRISM_TO[cur]; targetSide.push({ m, from: cur, to }); cur = to; } continue; }
    if (modApplies(m, cur)) targetSide.push({ m });
  }
  const finalSchool = cur;
  const tAuras = all.filter((x) => x.kind === 'targetAura' && modApplies(x, finalSchool));
  const pierced = new Map();
  const pierce = (m) => {
    const pct = Number(m.pct) || 0;
    if (pct >= 0 || pierceLeft <= 0) return;
    const used = Math.min(pierceLeft, -pct);
    pierceLeft -= used;
    pierced.set(m, used);
  };
  for (const m of tAuras) pierce(m);
  for (const m of byKind('quick')) if (isQuickShield(m) && noShield(m)) pierce(m);
  for (const t of targetSide) if (t.m.kind === 'shield') pierce(t.m);
  const effPct = (m) => (Number(m.pct) || 0) + (pierced.get(m) || 0);
  const apply = (key, m) => { const f = pctFactor(effPct(m)); push(key, v * f, { factor: f, name: m.name, pierced: pierced.get(m) || 0, uid: m.uid }); };

  for (const m of byKind('aura')) apply('aura', m);
  // Die Liste IST die Rechenreihenfolge (Nutzerwunsch: in der App per Ziehen
  // umsortierbar). Wer spielt, legt Karten-Klingen vorn an (zuletzt gespielt
  // wirkt zuerst, `insertMods`), Schnellwerte hinten (Tipp-Reihenfolge).
  // Nachgeprüft: 335, Ausrüstung 25 %, +35, −25, +40 → 592 wie im Spiel.
  for (const m of byKind('blade', 'weakness', 'quick')) if (noShield(m)) apply(m.kind, m);
  for (const m of byKind('global')) apply('global', m);
  // Gegner-Seite: Fallen, Schilde und Prismen in Listenreihenfolge (beim
  // Spielen kommt die zuletzt gelegte nach vorn). Ein Prisma wandelt die Schule
  // um; danach greifen nur noch Fallen/Schilde der neuen Schule.
  for (const t of targetSide) {
    if (t.m.kind === 'prism') push('prism', v, { from: t.from, to: t.to, name: t.m.name });
    else apply(t.m.kind, t.m);
  }
  for (const m of tAuras) apply('targetAura', m);

  const fr = Number(ctx.target?.flatResist) || 0;
  if (fr) push('flatResist', Math.max(v - fr, 0), { add: -fr });
  const inc = incomingFactor(ctx.target?.resist, pierceLeft, c);
  if (inc !== 1) push('resist', v * inc, { factor: inc, pierce: pierceLeft });

  const normal = v;
  const critMult = Number(ctx.critMult ?? c.critMult ?? 2) || 2;
  const crit = rnd(normal * critMult);
  return { normal, crit, critMult, steps, school: finalSchool, pierceLeft };
}

/** Basiswerte einer Spanne: Schritt 5, wenn beide Enden durch 5 teilbar sind
 *  (so würfelt das Spiel klassische Spannen), sonst 1. */
export function baseValues(min, max) {
  min = Math.round(Number(min) || 0); max = Math.round(Number(max ?? min) || 0);
  if (max < min) [min, max] = [max, min];
  const step = min % 5 === 0 && max % 5 === 0 ? 5 : 1;
  const out = [];
  for (let b = min; b <= max; b += step) out.push(b);
  return out.length ? out : [min];
}

/**
 * Komplette Auswertung einer Karte.
 * card: {school, min, max, perPip?, dot?:{total, rounds}}
 * opts.pips: Pip-Zahl für X-Pip-Zauber (Schaden je Pip)
 * Liefert normal/krit je {min, avg, max}, Rechenwege, DoT je Runde und die
 * Ampel gegen opts.hp.
 */
export function evaluate(card, ctx, opts = {}) {
  const school = ctx.school || card.school;
  const c = { ...ctx, school };
  let min = Number(card.min) || 0, max = Number(card.max ?? card.min) || 0;
  if (card.perPip) { const p = Math.max(Number(opts.pips) || 1, 1); min *= p; max *= p; }
  const hasDirect = max > 0;

  const result = { normal: null, crit: null, dot: null, hp: null };
  if (hasDirect) {
    const bases = baseValues(min, max);
    const hits = bases.map((b) => computeHit(b, c));
    const avgBase = rnd((min + max) / 2);
    const avg = computeHit(avgBase, c);
    result.normal = { min: hits[0].normal, max: hits[hits.length - 1].normal, avg: avg.normal, steps: avg.steps, minSteps: hits[0].steps, maxSteps: hits[hits.length - 1].steps };
    result.crit = { min: hits[0].crit, max: hits[hits.length - 1].crit, avg: avg.crit, mult: avg.critMult };
    result._hits = hits;
  }
  if (card.dot && Number(card.dot.total) > 0) {
    // Klingen/Schwächen/Fallen werden beim Ausspielen verbraucht und wirken auf
    // den DoT mit; Schilde nur auf den Direktschaden (Nutzerhinweis). Bei reinen
    // DoT-Zaubern zählen Verzauberung und Schilde auf den DoT.
    const dc = hasDirect ? { ...c, enchant: 0, noShields: true } : c;
    const h = computeHit(card.dot.total, dc);
    const rounds = Math.max(Number(card.dot.rounds) || 1, 1);
    result.dot = { total: h.normal, rounds, perRound: rnd(h.normal / rounds), critTotal: h.crit, critPerRound: rnd(h.crit / rounds), steps: h.steps };
  }
  const hp = Number(opts.hp) || 0;
  if (hp > 0 && result._hits) {
    result.hp = { normal: verdict(result._hits.map((h) => h.normal), hp), crit: verdict(result._hits.map((h) => h.crit), hp), hp };
  }
  delete result._hits;
  return result;
}

/**
 * Rüstung (Absorb) des Gegners: Schaden geht erst in die Rüstung, der Rest aufs
 * Leben. Liefert {used, left, hp} — verbrauchte Rüstung, Rest, Schaden aufs Leben.
 */
export function absorb(dmg, armor) {
  const d = Math.max(Number(dmg) || 0, 0), a = Math.max(Number(armor) || 0, 0);
  const used = Math.min(d, a);
  return { used, left: a - used, hp: d - used, broken: a > 0 && d >= a };
}

/** Ampel: 'sure' (jeder Wurf reicht), 'maybe' (Anteil chance 0..1), 'no'. */
export function verdict(values, hp) {
  const ok = values.filter((v) => v >= hp).length;
  const chance = values.length ? ok / values.length : 0;
  return { state: chance >= 1 ? 'sure' : chance > 0 ? 'maybe' : 'no', chance };
}

/**
 * EIN Gesamturteil aus normal + kritisch (Nutzerwunsch: kein eigener
 * Krit-Block, alles in einer Anzeige). state: 'sure' | 'maybe' | 'crit' | 'no' | null.
 */
/**
 * Reicht es MIT dem Schaden über Zeit? (Nutzerwunsch: das Urteil oben bleibt beim
 * Initialschaden, darunter ein Verweis „mit DoT reicht es / fehlt X“.)
 * Normal: Initial + DoT; Krit: Krit-Initial + Krit-DoT. Ohne Direktschaden zählt
 * nur der DoT. Heilung/Schilde des Gegners während der Runden sind nicht drin.
 */
/** Gesamtschaden Initial + DoT (normal und Krit) — auch ohne Gegner-HP. */
export function dotTotals(result) {
  if (!result || !result.dot) return null;
  const d = result.dot;
  return {
    rounds: d.rounds,
    normal: result.normal ? { min: result.normal.min + d.total, max: result.normal.max + d.total } : { min: d.total, max: d.total },
    crit: result.crit ? { min: result.crit.min + d.critTotal, max: result.crit.max + d.critTotal } : { min: d.critTotal, max: d.critTotal },
  };
}

export function dotVerdict(result, hp) {
  const h = Number(hp) || 0;
  if (!h || !result || !result.dot) return null;
  const d = result.dot;
  const n = result.normal ? { min: result.normal.min + d.total, max: result.normal.max + d.total } : { min: d.total, max: d.total };
  const c = result.crit ? { min: result.crit.min + d.critTotal, max: result.crit.max + d.critTotal } : { min: d.critTotal, max: d.critTotal };
  const state = n.min >= h ? 'sure' : n.max >= h ? 'maybe' : c.max >= h ? 'crit' : 'no';
  // Nach wie vielen Runden es reicht (Nutzerwunsch: nicht pauschal „nach 3 Runden“).
  // Schaden bis Runde k = k × je Runde, in der letzten Runde der genaue Gesamtwert.
  const init = (x) => (result.normal ? x : 0);
  const after = (start, per, total) => {
    for (let k = 0; k <= d.rounds; k++) if (start + (k === d.rounds ? total : k * per) >= h) return k;
    return null;
  };
  const roundsFor = {
    sure: after(init(result.normal?.min), d.perRound, d.total),
    maybe: after(init(result.normal?.max), d.perRound, d.total),
    crit: after(init(result.crit?.max), d.critPerRound, d.critTotal),
  };
  return { state, rounds: d.rounds, after: roundsFor[state] ?? null, total: n, crit: c, missing: { normal: Math.max(0, h - n.max), crit: Math.max(0, h - c.max) } };
}

export function summarize(result, hp) {
  if (!result || !result.normal) return { state: null, text: '', factor: null };
  const base = result.normal.steps && result.normal.steps[0] ? result.normal.steps[0].value : 0;
  const factor = base > 0 ? result.normal.avg / base : null;
  const h = Number(hp) || 0;
  if (!h || !result.hp) return { state: null, text: '', factor };
  const n = result.hp.normal;
  const c = result.hp.crit;
  const pct = (x) => Math.round(x * 100) + ' %';
  const fmt = (x) => Number(x).toLocaleString('de-DE');
  // Fehlender Schaden bis zum Kill — bezogen auf den höchsten Wurf (ab da gibt es
  // überhaupt eine Chance) und auf den niedrigsten (ab da sicher).
  const miss = (hits) => ({ best: Math.max(0, h - hits.max), sure: Math.max(0, h - hits.min) });
  const missing = { normal: miss(result.normal), crit: miss(result.crit) };
  if (n.state === 'sure') return { state: 'sure', text: 'Reicht sicher', factor, missing };
  if (n.state === 'maybe') return { state: 'maybe', text: 'Reicht zu ' + pct(n.chance) + (c.state === 'sure' ? ' · mit Krit sicher' : ''), factor, missing };
  if (c.state === 'sure') return { state: 'crit', text: 'Nur mit Krit — dann sicher', factor, missing };
  if (c.state === 'maybe') return { state: 'crit', text: 'Nur mit Krit — zu ' + pct(c.chance), factor, missing };
  return { state: 'no', text: 'Reicht nicht', factor, missing };
}

/** Rechenabschnitt eines Modifikators: innerhalb eines Abschnitts zählt die
 *  Listenreihenfolge, die Abschnitte selbst liegen fest (Aura → Klingen/
 *  Schwächen/Schnellwerte → Global → Fallen/Schilde/Prisma → Aura des Gegners). */
export const MOD_PHASE = { aura: 0, blade: 1, weakness: 1, quick: 1, global: 2, pierce: 2, trap: 3, shield: 3, prism: 3, targetAura: 4 };
export const modPhase = (m) => MOD_PHASE[m?.kind] ?? 2;
/** Liste in Rechenreihenfolge (stabil: innerhalb eines Abschnitts unverändert). */
export function orderMods(mods) {
  return (mods || []).map((m, i) => [m, i]).sort((a, b) => modPhase(a[0]) - modPhase(b[0]) || a[1] - b[1]).map((x) => x[0]);
}
/**
 * Neue Modifikatoren einfügen: Karten (zuletzt gespielt wirkt zuerst) vorn in
 * ihren Abschnitt, Schnellwerte (`atEnd`, Tipp-Reihenfolge) hinten.
 */
export function insertMods(mods, add, atEnd = false) {
  const out = orderMods(mods);
  for (const m of (atEnd ? add : add.slice().reverse())) {
    const ph = modPhase(m);
    let i = atEnd ? out.findIndex((x) => modPhase(x) > ph) : out.findIndex((x) => modPhase(x) >= ph);
    if (i < 0) i = out.length;
    out.splice(i, 0, m);
  }
  return out;
}
/** Eintrag `from` an die Stelle `to` (Indizes in der geordneten Liste) — nur
 *  innerhalb desselben Abschnitts, sonst unverändert. */
export function moveMod(mods, from, to) {
  const out = orderMods(mods);
  if (from === to || !out[from] || !out[to] || modPhase(out[from]) !== modPhase(out[to])) return out;
  const [m] = out.splice(from, 1);
  out.splice(to, 0, m);
  return out;
}
/** Ältere Stände (Karten-Klingen/Fallen in Spielreihenfolge angehängt) in die
 *  Rechenreihenfolge bringen: früher wirkte die zuletzt gespielte zuerst. */
export function migrateModOrder(mods) {
  const list = mods || [];
  const cardSelf = list.filter((m) => m.kind === 'blade' || m.kind === 'weakness').reverse();
  const quick = list.filter((m) => m.kind === 'quick');
  const target = list.filter((m) => ['trap', 'shield', 'prism'].includes(m.kind)).reverse();
  const rest = list.filter((m) => !['blade', 'weakness', 'quick', 'trap', 'shield', 'prism'].includes(m.kind));
  return orderMods([...rest, ...cardSelf, ...quick, ...target]);
}
