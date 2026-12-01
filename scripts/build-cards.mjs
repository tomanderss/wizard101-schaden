// build-cards.mjs — baut data/cards.json aus dem Wiki-Roh-Export.
//
//   1. Export holen: in der App unter Einstellungen ▸ Kartendaten das
//      Lesezeichen kopieren, auf wiki.wizard101central.com antippen.
//   2. Datei als data/wiki-export.json ablegen (nicht versioniert, groß).
//   3. node scripts/build-cards.mjs
//
// Deutsche Namen: data/de-map.json (geprüft, { "Fire Dragon": "Feuerdrache" })
// wird übernommen; eindeutige Vorschläge aus data/names-de.json landen zum
// Prüfen in data/de-suggest.json und werden NICHT angezeigt.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { buildCards } from '../js/wikiparse.js';

const at = (p) => new URL('../' + p, import.meta.url);
const read = (p, d) => (existsSync(at(p)) ? JSON.parse(readFileSync(at(p), 'utf8')) : d);

const exp = read('data/wiki-export.json', null);
if (!exp) { console.error('data/wiki-export.json fehlt (s. Kopf dieser Datei).'); process.exit(1); }
const de = read('data/names-de.json', { names: [] }).names;
const manual = read('data/de-map.json', {});

const { cards, skipped } = buildCards(exp, de, manual);
const suggest = Object.fromEntries(cards.filter((c) => c.deGuess && !c.de).map((c) => [c.en, c.deGuess]));
const clean = cards.map(({ deGuess, ...c }) => c);
writeFileSync(at('data/cards.json'), JSON.stringify({ v: 1, source: exp.source, exportedAt: exp.exportedAt, built: new Date().toISOString().slice(0, 10), cards: clean }) + '\n');
writeFileSync(at('data/de-suggest.json'), JSON.stringify(suggest, null, 1) + '\n');
const reasons = {};
for (const s of skipped) reasons[s.skip] = (reasons[s.skip] || 0) + 1;
const kinds = {};
for (const c of clean) kinds[c.kind] = (kinds[c.kind] || 0) + 1;
console.log(`✓ ${clean.length} Karten`, kinds, `| deutsch: ${clean.filter((c) => c.de).length} | Vorschläge: ${Object.keys(suggest).length}`);
console.log('übersprungen:', reasons);
