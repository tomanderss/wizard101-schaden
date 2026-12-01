import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';

// Eine Datei, die nicht in der ASSETS-Liste von sw.js steht, fehlt OFFLINE —
// im Kampf ohne Netz bricht die App dann am fehlenden Import ab.
const sw = readFileSync(new URL('../../sw.js', import.meta.url), 'utf8');
const block = sw.slice(sw.indexOf('ASSETS'), sw.indexOf('\n];', sw.indexOf('ASSETS')));
const files = (dir, ext) => readdirSync(new URL(`../../${dir}/`, import.meta.url)).filter((f) => f.endsWith(ext)).map((f) => `./${dir}/${f}`);

describe('sw.js Precache-Liste', () => {
  test('jedes js/-Modul und jede Laufzeit-Datendatei ist gelistet', () => {
    const need = [...files('js', '.js'), './data/cards.json', './data/names-de.json', './data/de-map.json'];
    for (const p of need) assert.ok(block.includes(`'${p}'`), `${p} fehlt in sw.js`);
  });
  test('kein gelisteter Pfad zeigt ins Leere', () => {
    for (const m of block.matchAll(/'\.\/([^']+)'/g)) assert.ok(existsSync(new URL(`../../${m[1]}`, import.meta.url)), `${m[1]} existiert nicht`);
  });
  test('Cache-Name trägt die aktuelle Version', async () => {
    const { BUILD } = await import('../../js/buildinfo.js');
    assert.match(sw, new RegExp(`w101-schaden-v${BUILD.replace('.', '\\.')}'`));
  });
});
