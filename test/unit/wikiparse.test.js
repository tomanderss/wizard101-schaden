import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { cleanText, templateFields, parsePage, buildCards, attachGerman, schoolKey, baseName } from '../../js/wikiparse.js';
import { bookmarklet } from '../../js/wikiexport.js';
import { parseDePage, cleanWikitext } from '../../scripts/fetch-de-names.mjs';

const page = (title, fields) => ({ title, content: '{{SpellInfobox\n' + Object.entries(fields).map(([k, v]) => `|${k} = ${v}`).join('\n') + '\n}}\nText' });

describe('Wikitext', () => {
  test('Icons, Verweise und HTML werden zu Text', () => {
    assert.equal(cleanText("Deals 240-280 {{Icon|Fire}} Damage<br/>to [[all enemies|all Enemies]]"), 'Deals 240-280 Fire Damage to all Enemies');
    assert.equal(cleanText('[[File:(Icon) Storm.png|15px]] Damage'), 'Storm Damage');
  });
  test('Vorlagenfelder auch mit verschachtelten Klammern', () => {
    const f = templateFields('{{Box|school = Fire|description = Deals {{Icon|Fire}} [[a|b]]|pipcost=7}}');
    assert.equal(f.school, 'Fire');
    assert.equal(f.pipcost, '7');
    assert.match(f.description, /\{\{Icon\|Fire\}\}/);
  });
  test('Schulen in Englisch und Deutsch', () => {
    assert.equal(schoolKey('Death'), 'death');
    assert.equal(schoolKey('Mythos'), 'myth');
    assert.equal(schoolKey('xyz'), null);
    assert.equal(baseName('Spell:Fire Dragon (Treasure Card)'), 'Fire Dragon');
  });
});

describe('Karten lesen', () => {
  test('Schaden + DoT', () => {
    const c = parsePage(page('Spell:Fire Dragon', { school: 'Fire', pipcost: '7', type: 'Damage', description: 'Deals 240-280 {{Icon|Fire}} Damage and 300 {{Icon|Fire}} Damage over 3 Rounds to all enemies' }));
    assert.equal(c.kind, 'damage');
    assert.deepEqual([c.min, c.max, c.school, c.pips], [240, 280, 'fire', 7]);
    assert.deepEqual(c.dot, { total: 300, rounds: 3 });
    assert.equal(c.aoe, true);
  });
  test('fester Schaden, reiner DoT, je Pip', () => {
    assert.deepEqual([parsePage(page('Spell:A', { school: 'Ice', description: 'Deals 500 Ice Damage' })).min, 500].length, 2);
    const d = parsePage(page('Spell:B', { school: 'Death', description: '600 Death Damage over 3 Rounds' }));
    assert.deepEqual([d.min, d.max, d.dot.total], [0, 0, 600]);
    const x = parsePage(page('Spell:C', { school: 'Storm', pipcost: 'X', description: 'Deals 100 Storm Damage per Pip' }));
    assert.deepEqual([x.perPip, x.min, x.pips], [true, 100, 'X']);
  });
  test('Klinge, Falle, Schild, Global, Aura, Verzauberung', () => {
    assert.deepEqual(['kind', 'pct', 'school'].map((k) => parsePage(page('Spell:Fireblade', { school: 'Fire', type: 'Charm', description: '+35% to next Fire spell' }))[k]), ['blade', 35, 'fire']);
    assert.equal(parsePage(page('Spell:Fire Trap', { school: 'Fire', type: 'Ward', description: '+25% to next Fire Damage spell on target' })).kind, 'trap');
    assert.equal(parsePage(page('Spell:Fire Shield', { school: 'Ice', type: 'Ward', description: '-80% to next Fire spell' })).kind, 'shield');
    assert.equal(parsePage(page('Spell:Weakness', { school: 'Balance', type: 'Charm', description: '-25% to next outgoing Damage spell' })).kind, 'weakness');
    assert.deepEqual(['kind', 'pct', 'school'].map((k) => parsePage(page('Spell:Doom', { school: 'Death', type: 'Global', description: '+35% to all Death Damage spells' }))[k]), ['global', 35, 'death']);
    assert.equal(parsePage(page('Spell:Strong', { school: 'Sun', type: 'Enchantment', description: '+100 Damage' })).flat, 100);
  });
  test('Unlesbares wird übersprungen statt geraten', () => {
    assert.ok(parsePage(page('Spell:Heal', { school: 'Life', description: 'Heals 500 Health' })).skip);
    assert.ok(parsePage({ title: 'Spell:Leer', content: '' }).skip);
  });
  test('buildCards: Quelle, Dubletten, Sortierung', () => {
    const { cards, skipped } = buildCards({ pages: [
      page('Spell:Zeta', { school: 'Fire', description: 'Deals 100 Fire Damage' }),
      page('Spell:Alpha (Treasure Card)', { school: 'Fire', description: 'Deals 100 Fire Damage' }),
      page('Spell:Zeta', { school: 'Fire', description: 'Deals 100 Fire Damage' }),
      page('Spell:Heal', { school: 'Life', description: 'Heals' }),
    ] });
    assert.deepEqual(cards.map((c) => [c.en, c.source]), [['Alpha', 'treasure'], ['Zeta', 'spell']]);
    assert.equal(skipped.length, 1);
  });
});

describe('Deutsche Namen', () => {
  test('nur die geprüfte Zuordnung wird angezeigt, Treffer sind Vorschläge', () => {
    const cards = [{ en: 'Fire Cat', school: 'fire', pips: 1, kind: 'damage', source: 'spell' }, { en: 'Fire Dragon', school: 'fire', pips: 7, kind: 'damage', source: 'spell' }];
    const de = [{ de: 'Feuerkatze', school: 'Feuer', pips: '1', type: 'Schaden' }];
    const out = attachGerman(cards, de, { 'Fire Dragon': 'Feuerdrache' });
    assert.equal(out[0].de, undefined);
    assert.equal(out[0].deGuess, 'Feuerkatze');
    assert.equal(out[1].de, 'Feuerdrache');
  });
  test('deutsches Wiki: Felder und Datei-Verweise', () => {
    const p = parseDePage('Zauber:X', '{{Zauber\n|Name=Sturmhai \n|Schule=[[Datei:(Button) Sturm.png|20px]]\n|Nötigte Pips=3\n|Zaubersorte=Schaden\n|Ab Stufe=10}}');
    assert.deepEqual([p.de, p.school, p.pips, p.type, p.level], ['Sturmhai', 'Sturm', '3', 'Schaden', '10']);
    assert.equal(cleanWikitext('[[A|B]] [[C]]'), 'B C');
  });
});

describe('Export-Lesezeichen', () => {
  test('ist eine javascript:-Adresse ohne Zeilenkommentare', () => {
    const b = bookmarklet();
    assert.match(b, /^javascript:/);
    const code = decodeURIComponent(b.slice(11));
    assert.ok(!/\n/.test(code));
    assert.doesNotThrow(() => new Function(code));
    assert.match(code, /Category:/);
    assert.ok(!/api\.php|Special:Export|action=raw/.test(code), 'keine gesperrten Wege mehr (das Wiki blockt sie)');
  });
});

describe('Gerenderte Seiten (Wiki lehnt Quelltext mit 403 ab)', () => {
  test('Felder aus Tabellenzeilen, Schaden aus dem Text', () => {
    const content = 'ROWS:\nSchool | Fire\nPip Cost | 7\nType | Damage\nDescription | Deals 240-280 Fire Damage and 300 Fire Damage over 3 Rounds to all enemies\nTEXT:\nFire Dragon ...';
    const c = parsePage({ title: 'Spell:Fire Dragon', format: 'text', content });
    assert.deepEqual([c.kind, c.min, c.max, c.school, c.pips, c.dot.total, c.aoe], ['damage', 240, 280, 'fire', 7, 300, true]);
  });
  test('ohne passende Zeilen: Seitentext als Beschreibung', () => {
    const c = parsePage({ title: 'Spell:Storm Shark', format: 'text', content: 'ROWS:\nTEXT:\nStorm Shark Deals 425 Storm Damage to target' });
    assert.deepEqual([c.kind, c.min, c.school], ['damage', 425, 'storm']);
  });
  test('Klinge aus gerenderter Seite', () => {
    const c = parsePage({ title: 'Spell:Fireblade', format: 'text', content: 'ROWS:\nSchool | Fire\nType | Charm\nDescription | +35% to next Fire spell\nTEXT:\n…' });
    assert.deepEqual([c.kind, c.pct, c.school], ['blade', 35, 'fire']);
  });
});
