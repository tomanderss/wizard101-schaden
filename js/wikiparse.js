// wikiparse.js — macht aus dem Roh-Export des englischen Wikis
// (wiki.wizard101central.com, s. scripts/wiki-export.js) die Kartendatenbank.
// Rein, ohne DOM: läuft im Browser (Import in der App) UND in Node
// (scripts/build-cards.mjs). Unit-getestet in test/unit/wikiparse.test.js.
//
// Das Wiki beschreibt jede Karte in Textform („Deals 240-280 Fire Damage …“).
// Gelesen wird deshalb vor allem die Beschreibung; Schule/Pips/Art kommen aus
// den Feldern der Vorlage. Was sich nicht sicher lesen lässt, landet in
// `skipped` (mit Grund) statt geraten zu werden.

export const SCHOOL_EN = { fire: 'Fire', ice: 'Ice', storm: 'Storm', myth: 'Myth', life: 'Life', death: 'Death', balance: 'Balance', sun: 'Sun', moon: 'Moon', star: 'Star', shadow: 'Shadow' };
const SCHOOL_BY_EN = Object.fromEntries(Object.entries(SCHOOL_EN).map(([k, v]) => [v.toLowerCase(), k]));
export const SCHOOL_DE = { fire: 'Feuer', ice: 'Eis', storm: 'Sturm', myth: 'Mythos', life: 'Leben', death: 'Tod', balance: 'Balance', sun: 'Sonne', moon: 'Mond', star: 'Stern', shadow: 'Schatten' };
const SCHOOL_BY_DE = Object.fromEntries(Object.entries(SCHOOL_DE).map(([k, v]) => [v.toLowerCase(), k]));

export function schoolKey(name) {
  const s = String(name || '').trim().toLowerCase();
  return SCHOOL_BY_EN[s] || SCHOOL_BY_DE[s] || null;
}

/** Wikitext in lesbaren Text: Icons → Wort, Verweise → Text, HTML weg. */
export function cleanText(t) {
  return String(t || '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/\{\{\s*(?:Icon|Ic|School|SchoolIcon)\s*\|\s*([^}|]+)[^}]*\}\}/gi, ' $1 ')
    .replace(/\[\[(?:File|Image):\s*\(Icon\)\s*([^\].|]+)\.png[^\]]*\]\]/gi, ' $1 ')
    .replace(/\[\[(?:File|Image):[^\]]*\]\]/gi, ' ')
    .replace(/\[\[[^\]|]*\|([^\]]*)\]\]/g, '$1')
    .replace(/\[\[([^\]]*)\]\]/g, '$1')
    .replace(/\{\{\s*([A-Za-z]+)\s*\}\}/g, ' $1 ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/'''?/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Alle |feld = wert-Paare des ersten Vorlagen-Aufrufs (Schlüssel klein). */
export function templateFields(text) {
  const out = {};
  const src = String(text || '');
  const start = src.indexOf('{{');
  if (start < 0) return out;
  // Bis zur passenden schließenden Klammer zählen (verschachtelte {{…}} erlaubt).
  let depth = 0, end = src.length;
  for (let i = start; i < src.length - 1; i++) {
    if (src[i] === '{' && src[i + 1] === '{') { depth++; i++; }
    else if (src[i] === '}' && src[i + 1] === '}') { depth--; i++; if (depth === 0) { end = i - 1; break; } }
  }
  const body = src.slice(start + 2, end);
  // Auf oberster Ebene an | trennen.
  const parts = []; let cur = ''; let d = 0; let link = 0;
  for (let i = 0; i < body.length; i++) {
    const two = body.slice(i, i + 2);
    if (two === '{{') { d++; cur += two; i++; continue; }
    if (two === '}}') { d--; cur += two; i++; continue; }
    if (two === '[[') { link++; cur += two; i++; continue; }
    if (two === ']]') { link--; cur += two; i++; continue; }
    if (body[i] === '|' && d === 0 && link === 0) { parts.push(cur); cur = ''; continue; }
    cur += body[i];
  }
  parts.push(cur);
  for (const p of parts.slice(1)) {
    const eq = p.indexOf('=');
    if (eq < 0) continue;
    out[p.slice(0, eq).trim().toLowerCase()] = p.slice(eq + 1).trim();
  }
  return out;
}

const first = (f, ...keys) => { for (const k of keys) if (f[k] != null && f[k] !== '') return f[k]; return ''; };
const SCHOOL_RE = '(Fire|Ice|Storm|Myth|Life|Death|Balance|Sun|Moon|Star|Shadow)';

function sourceOf(title) {
  if (/treasure card/i.test(title)) return 'treasure';
  if (/item card/i.test(title) || /^ItemCard:/i.test(title)) return 'item';
  if (/\(pet\)|pet card/i.test(title)) return 'pet';
  return 'spell';
}

export function baseName(title) {
  return String(title).replace(/^[A-Za-z]+:/, '').replace(/\s*\((?:Treasure Card|Item Card|Spell)\)\s*$/i, '').trim();
}

/**
 * Eine Wiki-Seite → eine Karte (oder {skip: Grund}).
 * Arten: damage | blade | weakness | trap | shield | global | aura | enchant
 */
/**
 * Gerenderte Seite (Export-Weg „html“/„render“, weil das Wiki Quelltext-Abrufe
 * mit HTTP 403 ablehnt): `ROWS:` = Tabellenzeilen „Feld | Wert“, `TEXT:` =
 * Seitentext, Icons als Wort (Bild-Alt-Text). Liefert dieselben Felder wie die
 * Vorlage.
 */
export function renderedFields(content) {
  const s = String(content || '');
  const rowsPart = s.includes('ROWS:') ? s.slice(s.indexOf('ROWS:') + 5, s.includes('TEXT:') ? s.indexOf('TEXT:') : undefined) : '';
  const text = s.includes('TEXT:') ? s.slice(s.indexOf('TEXT:') + 5).trim() : s;
  const rows = rowsPart.split('\n').map((r) => r.trim()).filter(Boolean);
  const row = (re) => {
    for (const r of rows) {
      const parts = r.split(' | ');
      if (parts.length >= 2 && re.test(parts[0])) return parts.slice(1).join(' ');
    }
    return '';
  };
  // Beschreibung steht in der Zeile NACH der Überschrift „Spell Description“.
  const di = rows.findIndex((r) => /^spell description$/i.test(r));
  const after = di >= 0 && rows[di + 1] && !rows[di + 1].includes(' | ') ? rows[di + 1] : '';
  return {
    description: row(/^(description|effect|spell effect)s?:?$/i) || after || text,
    type: row(/^(type|spell type)s?:?$/i),
    school: row(/^school:?$/i),
    pipcost: row(/^(pip ?cost|pips?|cost):?$/i),
  };
}

const NUM = '(\\d{1,3}(?:,\\d{3})+|\\d+)';
const toNum = (x) => Number(String(x).replace(/,/g, ''));

/**
 * Prozent-Modifikator aus einer Beschreibung (reine Funktion). Erkennt die
 * Formulierungen des Wikis, z. B.:
 *   „Applies a +35% Storm Blade“, „Applies a +30% Myth Trap“,
 *   „Applies a -80% Death Damage Ward“, „Applies a -35% Death Damage Charm“,
 *   „Applies a +25% Death Damage Global“, „Applies -70% Life and Myth Damage Wards“,
 *   „Applies a +70% Damage Ward on target and a +30% Damage Ward on caster“ (Feint).
 * Nur der ERSTE Effekt zählt; Heilung, Pierce und Krit sind kein Schadensfaktor.
 */
const COUNT = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5 };

export function parseModifier(desc) {
  const SN = SCHOOL_RE.replace('(', '(?:');
  // Prisma: „Applies a Death to Life Damage Prism Ward“
  const pr = new RegExp(`${SCHOOL_RE}\\s+to\\s+${SCHOOL_RE}\\s+Damage\\s+Prism`, 'i').exec(desc);
  if (pr) return { kind: 'prism', from: schoolKey(pr[1]), to: schoolKey(pr[2]), school: 'any', ...(/all enemies/i.test(desc) ? { aoe: true } : {}) };
  // Pierce: „+30% Death Armor Piercing Charm“ / „… Armor Piercing and +20% … Critical Chance Global“
  const pi = new RegExp(`\\+\\s*(\\d+)%\\s+((?:${SN}(?:\\s*(?:,|and)\\s*${SN})*\\s+)?)Armor\\s+Piercing`, 'i').exec(desc);
  if (pi) {
    const schools = (pi[2] || '').match(new RegExp(SCHOOL_RE, 'gi')) || [];
    return { kind: 'pierce', pct: Number(pi[1]), school: !schools.length ? 'any' : schools.length === 1 ? schoolKey(schools[0]) : schools.map(schoolKey) };
  }
  const re = new RegExp(`(?:\\b(a|an|one|two|three|four|five)\\s+)?([+-])\\s*(\\d+)%\\s+(?:outgoing\\s+|incoming\\s+)?((?:${SN}(?:\\s*(?:,|and)\\s*${SN})*\\s+)?)(Damage\\s+(?:or\\s+Steal\\s+)?)?(Blades?|Traps?|Shields?|Weakness(?:es)?|Wards?|Charms?|Globals?|Auras?)\\b`, 'i');
  const m = re.exec(desc);
  if (!m) return null;
  const between = desc.slice(m.index, m.index + m[0].length);
  if (/healing|heal|armor piercing|critical|accuracy|pierce|stun|absorb/i.test(between)) return null;
  const val = (m[2] === '-' ? -1 : 1) * Number(m[3]);
  const schools = (m[4] || '').match(new RegExp(SCHOOL_RE, 'gi')) || [];
  const school = !schools.length ? 'any' : schools.length === 1 ? schoolKey(schools[0]) : schools.map(schoolKey);
  const word = m[6].toLowerCase();
  const incoming = /incoming/i.test(between);
  let kind;
  if (word.startsWith('global')) kind = 'global';
  else if (word.startsWith('aura')) kind = incoming ? 'targetAura' : 'aura';
  else if (word.startsWith('blade')) kind = 'blade';
  else if (word.startsWith('trap')) kind = 'trap';
  else if (word.startsWith('shield')) kind = 'shield';
  else if (word.startsWith('weakness')) kind = 'weakness';
  else if (word.startsWith('ward')) kind = val < 0 ? 'shield' : 'trap';
  else kind = val < 0 ? 'weakness' : 'blade';
  if (kind === 'trap' && val < 0) kind = 'shield';
  if (kind === 'shield' && val > 0) kind = 'trap';
  if (kind === 'blade' && val < 0) kind = 'weakness';
  if (kind === 'weakness' && val > 0) kind = 'blade';
  const out = { kind, pct: val, school };
  const count = COUNT[(m[1] || '').toLowerCase()];
  if (count > 1) out.count = count;
  return out;
}

/** Kompaktes Feldformat des Exports (Infobox: School, Pip Cost, Type, Description). */
function fieldsOf(page) {
  if (page.format === 'fields') return { description: page.description || '', type: page.type || '', school: page.school || '', pipcost: page.pips || '' };
  return page.format === 'text' ? renderedFields(page.content) : templateFields(page.content || '');
}

export function parsePage(page) {
  const title = page.title || '';
  const f = fieldsOf(page);
  const desc = cleanText(first(f, 'description', 'desc', 'effect', 'effects', 'spelleffect'));
  const type = cleanText(first(f, 'type', 'spelltype', 'spell type', 'category')).toLowerCase();
  const schoolRaw = cleanText(first(f, 'school', 'schoolname'));
  const pipsRaw = cleanText(first(f, 'pipcost', 'pips', 'pip', 'pip cost', 'cost'));
  const school = schoolKey(schoolRaw);
  const card = { id: title, en: page.name || baseName(title), source: sourceOf(title), school, pips: /^x/i.test(pipsRaw) ? 'X' : (parseInt(pipsRaw, 10) || 0) };
  if (page.accuracy) card.accuracy = parseInt(page.accuracy, 10) || undefined;
  if (!desc) return { skip: 'keine Beschreibung', title };

  // ── Verzauberung (flacher Bonus) ──
  let m;
  if (/enchant/.test(type) && (m = new RegExp(`\\+\\s*${NUM}\\s+Damage`, 'i').exec(desc))) {
    return { ...card, kind: 'enchant', flat: toNum(m[1]), school: 'any', desc };
  }

  // ── Schaden (erster Treffer zählt; „Drain“ erlaubt; Tausenderpunkte) ──
  const S = `${SCHOOL_RE}\\s+(?:Drain\\s+)?Damage`;
  // Schaden, den der Zaubernde selbst nimmt („… Damage to caster“), ist kein Angriff.
  const selfHit = new RegExp(`Deals?\\s+${NUM}\\s+(?:${SCHOOL_RE.replace('(', '(?:')}\\s+)?(?:max\\s+Health\\s+)?Damage\\s+to\\s+caster`, 'i').exec(desc);
  const descDmg = selfHit ? desc.replace(selfHit[0], '') : desc;
  const perPip = new RegExp(`${NUM}\\s*${S}\\s+per\\s+Pip`, 'i').exec(descDmg);
  const direct = new RegExp(`Deals?\\s+${NUM}(?:\\s*-\\s*${NUM})?\\s+${S}(?!\\s+over)`, 'i').exec(descDmg);
  const dot = new RegExp(`${NUM}\\s+${S}\\s+over\\s+(\\d+)\\s+Rounds?`, 'i').exec(descDmg);
  if (perPip || direct || dot) {
    const out = { ...card, kind: 'damage', min: 0, max: 0, desc };
    if (perPip) { out.min = out.max = toNum(perPip[1]); out.perPip = true; out.school = schoolKey(perPip[2]) || school; }
    else if (direct) { out.min = toNum(direct[1]); out.max = toNum(direct[2] || direct[1]); out.school = schoolKey(direct[3]) || school; }
    if (dot && (!direct || dot.index !== direct.index)) { out.dot = { total: toNum(dot[1]), rounds: Number(dot[3]) }; if (!direct && !perPip) out.school = schoolKey(dot[2]) || school; }
    if (/all enemies/i.test(desc)) out.aoe = true;
    if (/Drain\s+Damage/i.test(desc)) out.drain = true;
    // Hinweise auf das, was die App (noch) nicht mitrechnet — ehrlich anzeigen statt raten.
    const notes = [];
    const parts = descDmg.match(new RegExp(`${NUM}\\s+${S}`, 'gi')) || [];
    const partSchools = new Set(parts.map((p) => schoolKey((p.match(new RegExp(SCHOOL_RE, 'i')) || [])[1])));
    if (partSchools.size > 1) notes.push('mehrere Schulen – nur der erste Teil wird gerechnet');
    const after = /Damage\s+after\s+(\d+)\s+Rounds?/i.exec(descDmg);
    if (after) notes.push(`wirkt erst nach ${after[1]} Runden`);
    const alt = new RegExp(`\\bor\\s+[^.]*?to\\s+deal\\s+${NUM}\\s+${S}`, 'i').exec(descDmg);
    if (alt) { out.alt = toNum(alt[1]); notes.push(`oder ${toNum(alt[1]).toLocaleString('de-DE')} unter Bedingung`); }
    const per = new RegExp(`additional\\s+${NUM}\\s+${S}\\s+per`, 'i').exec(descDmg);
    if (per) notes.push(`+${toNum(per[1]).toLocaleString('de-DE')} je entferntem Effekt`);
    if (/split among/i.test(descDmg)) notes.push('wird auf die Ziele aufgeteilt');
    if (notes.length) out.note = notes.join(' · ');
    if (!out.school) return { skip: 'Schule unklar', title };
    return out;
  }

  // ── Prozent-Modifikatoren ──
  const mod = parseModifier(desc);
  if (mod) return { ...card, ...mod, desc };
  return { skip: 'kein Schaden/Modifikator', title };
}

/** Englische Karten mit deutschen Namen verbinden.
 *  Angezeigt wird NUR die geprüfte Zuordnung aus data/de-map.json. Ein
 *  eindeutiger Treffer über Schule + Pips + Grobart in der deutschen Liste wird
 *  als Vorschlag (deGuess) mitgegeben. Ohne Zuordnung bleibt der englische Name. */
export function attachGerman(cards, deNames = [], manual = {}) {
  const coarse = (k) => (k === 'damage' ? 'dmg' : ['blade', 'weakness'].includes(k) ? 'charm' : ['trap', 'shield'].includes(k) ? 'ward' : k);
  const deCoarse = (t) => {
    t = String(t || '').toLowerCase();
    if (t.startsWith('schaden') || t.includes('alle gegner') || t.includes('entzug')) return 'dmg';
    if (t.startsWith('talisman')) return 'charm';
    if (t.includes('schild') || t.includes('falle')) return 'ward';
    if (t.startsWith('global')) return 'global';
    if (t.startsWith('aura')) return 'aura';
    if (t.startsWith('verstärk')) return 'enchant';
    return t;
  };
  const buckets = new Map();
  for (const n of deNames) {
    const key = `${schoolKey(n.school)}|${parseInt(n.pips, 10) || 0}|${deCoarse(n.type)}`;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(n.de);
  }
  const used = new Set(Object.values(manual));
  return cards.map((c) => {
    if (manual[c.en]) return { ...c, de: manual[c.en] };
    if (c.source !== 'spell') return c;
    const list = (buckets.get(`${c.school}|${typeof c.pips === 'number' ? c.pips : 0}|${coarse(c.kind)}`) || []).filter((d) => !used.has(d));
    // Nur ein VORSCHLAG (deGuess): die App zeigt ihn nicht an — ein falscher
    // Name wäre schlimmer als der englische. build-cards.mjs schreibt die
    // Vorschläge zum Prüfen nach data/de-suggest.json.
    return list.length === 1 ? { ...c, deGuess: list[0] } : c;
  });
}

/** Ganzer Export → { cards, skipped } (sortiert, ohne Dubletten). */
export function buildCards(exportJson, deNames = [], manual = {}) {
  const cards = []; const skipped = []; const seen = new Set();
  for (const p of exportJson.pages || []) {
    const r = parsePage(p);
    if (r.skip) { skipped.push(r); continue; }
    const key = String(r.id).toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key); cards.push(r);
  }
  cards.sort((a, b) => a.en.localeCompare(b.en));
  return { cards: attachGerman(cards, deNames, manual), skipped };
}
