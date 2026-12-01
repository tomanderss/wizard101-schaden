// fetch-de-names.mjs — holt die DEUTSCHEN Zaubernamen aus dem deutschen
// Fan-Wiki (wizard101freak.fandom.com/de, MediaWiki-API) nach data/names-de.json.
//
// Das deutsche Wiki führt Name, Schule, Pips, Zaubersorte und Stufe — aber
// KEINE Schadenswerte (die stehen dort nur im Kartenbild). Die Werte kommen
// deshalb aus dem englischen Wiki (scripts/wiki-export.js + build-cards.mjs),
// diese Liste liefert die deutschen Namen dazu.
//
// Aufruf: node scripts/fetch-de-names.mjs   (höflich: 1 Anfrage je 400 ms)
import { writeFileSync } from 'node:fs';

const API = 'https://wizard101freak.fandom.com/de/api.php';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(params) {
  const url = API + '?' + new URLSearchParams({ format: 'json', ...params });
  for (let i = 0; i < 4; i++) {
    try {
      const r = await fetch(url, { headers: { 'user-agent': 'w101-schaden name list (fan tool)' } });
      if (r.ok) return r.json();
    } catch {}
    await sleep(1500 * (i + 1));
  }
  throw new Error('Abruf fehlgeschlagen: ' + url);
}

/** Feld aus einem {{Zauber …}}-Aufruf lesen (rein, unit-getestet). */
export function templateField(text, name) {
  const re = new RegExp('\\|\\s*' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*=\\s*([^|}\\n]*)', 'i');
  const m = re.exec(text);
  return m ? m[1].trim() : '';
}

/** Wiki-Verweise glätten: [[Datei:(Button) Schatten.png|…]] → Schatten, [[A|B]] → B. */
export function cleanWikitext(text) {
  return String(text)
    .replace(/\[\[(?:Datei|File|Bild):\(Button\)\s*([^\].|]+)\.png[^\]]*\]\]/gi, '$1')
    .replace(/\[\[(?:Datei|File|Bild):[^\]]*\]\]/gi, '')
    .replace(/\[\[[^\]|]*\|([^\]]*)\]\]/g, '$1')
    .replace(/\[\[([^\]]*)\]\]/g, '$1');
}

export function parseDePage(title, text) {
  text = cleanWikitext(text);
  const name = templateField(text, 'Name') || title.replace(/^Zauber:/, '');
  return {
    de: name.trim(),
    page: title,
    school: templateField(text, 'Schule'),
    pips: templateField(text, 'Nötigte Pips'),
    type: templateField(text, 'Zaubersorte'),
    level: templateField(text, 'Ab Stufe'),
  };
}

async function main() {
  const out = [];
  let cont = {};
  for (;;) {
    const d = await get({ action: 'query', generator: 'categorymembers', gcmtitle: 'Kategorie:Zauber', gcmlimit: '50',
      prop: 'revisions', rvprop: 'content', rvslots: 'main', ...cont });
    for (const p of Object.values(d.query?.pages || {})) {
      const text = p.revisions?.[0]?.slots?.main?.['*'] || '';
      if (!/\{\{\s*Zauber/i.test(text)) continue;
      out.push(parseDePage(p.title, text));
    }
    if (!d.continue) break;
    cont = d.continue;
    await sleep(400);
  }
  out.sort((a, b) => a.de.localeCompare(b.de, 'de'));
  writeFileSync(new URL('../data/names-de.json', import.meta.url), JSON.stringify({ source: API, fetched: new Date().toISOString().slice(0, 10), names: out }, null, 1) + '\n');
  console.log(`✓ ${out.length} deutsche Zaubernamen`);
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e); process.exit(1); });
