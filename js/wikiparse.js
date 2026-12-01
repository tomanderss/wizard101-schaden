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
  return {
    description: row(/^(description|effect|spell effect)s?:?$/i) || text,
    type: row(/^(type|spell type)s?:?$/i),
    school: row(/^school:?$/i),
    pipcost: row(/^(pip ?cost|pips?|cost):?$/i),
  };
}

export function parsePage(page) {
  const title = page.title || '';
  const f = page.format === 'text' ? renderedFields(page.content) : templateFields(page.content || '');
  const desc = cleanText(first(f, 'description', 'desc', 'effect', 'effects', 'spelleffect'));
  const type = cleanText(first(f, 'type', 'spelltype', 'spell type', 'category')).toLowerCase();
  const schoolRaw = cleanText(first(f, 'school', 'schoolname'));
  const pipsRaw = cleanText(first(f, 'pipcost', 'pips', 'pip', 'pip cost', 'cost'));
  const school = schoolKey(schoolRaw);
  const card = { id: title, en: baseName(title), source: sourceOf(title), school, pips: /^x$/i.test(pipsRaw) ? 'X' : (parseInt(pipsRaw, 10) || 0) };
  if (!desc) return { skip: 'keine Beschreibung', title };

  // ── Verzauberung (flacher Bonus) ──
  let m;
  if (/enchant/.test(type) && (m = /\+\s*(\d+)\s+Damage/i.exec(desc))) {
    return { ...card, kind: 'enchant', flat: +m[1], school: school || 'any' };
  }

  // ── Schaden ──
  const perPip = new RegExp(`(\\d+)\\s*${SCHOOL_RE}\\s+Damage\\s+per\\s+Pip`, 'i').exec(desc);
  const direct = new RegExp(`Deals?\\s+(\\d+)(?:\\s*-\\s*(\\d+))?\\s+${SCHOOL_RE}\\s+Damage(?!\\s+over)`, 'i').exec(desc);
  const dot = new RegExp(`(\\d+)\\s+${SCHOOL_RE}\\s+Damage\\s+over\\s+(\\d+)\\s+Rounds?`, 'i').exec(desc);
  if (perPip || direct || dot) {
    const out = { ...card, kind: 'damage', min: 0, max: 0, desc };
    if (perPip) { out.min = out.max = +perPip[1]; out.perPip = true; out.school = schoolKey(perPip[2]) || school; }
    else if (direct) { out.min = +direct[1]; out.max = +(direct[2] || direct[1]); out.school = schoolKey(direct[3]) || school; }
    if (dot) { out.dot = { total: +dot[1], rounds: +dot[3] }; if (!out.school) out.school = schoolKey(dot[2]); }
    if (/all enemies/i.test(desc)) out.aoe = true;
    if (!out.school) return { skip: 'Schule unklar', title };
    return out;
  }

  // ── Prozent-Modifikatoren ──
  const pct = new RegExp(`([+-])\\s*(\\d+)%\\s*(?:to\\s+)?(?:all\\s+)?(?:(?:the\\s+)?next\\s+)?(?:outgoing\\s+|incoming\\s+)?(?:${SCHOOL_RE}\\s+)?(?:Damage|spell|attack)`, 'i').exec(desc);
  if (pct) {
    const val = (pct[1] === '-' ? -1 : 1) * +pct[2];
    const modSchool = pct[3] ? schoolKey(pct[3]) : 'any';
    let kind = null;
    if (/global/.test(type)) kind = 'global';
    else if (/aura/.test(type)) kind = 'aura';
    else if (/ward/.test(type) || /\b(trap|shield)\b/i.test(desc) || /on target/i.test(desc)) kind = val < 0 ? 'shield' : 'trap';
    else if (/charm/.test(type) || /\b(blade|weakness)\b/i.test(desc)) kind = val < 0 ? 'weakness' : 'blade';
    if (!kind) return { skip: 'Modifikator-Art unklar', title };
    return { ...card, kind, pct: val, school: modSchool, desc };
  }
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
    if (seen.has(r.id)) continue;
    seen.add(r.id); cards.push(r);
  }
  cards.sort((a, b) => a.en.localeCompare(b.en));
  return { cards: attachGerman(cards, deNames, manual), skipped };
}
