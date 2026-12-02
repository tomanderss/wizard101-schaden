import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { cleanText, templateFields, parsePage, buildCards, attachGerman, schoolKey, baseName, parseModifier } from '../../js/wikiparse.js';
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
    assert.deepEqual(['kind', 'pct', 'school'].map((k) => parsePage(page('Spell:Fireblade', { school: 'Fire', type: 'Charm', description: 'Applies a +35% Fire Blade' }))[k]), ['blade', 35, 'fire']);
    assert.equal(parsePage(page('Spell:Fire Trap', { school: 'Fire', type: 'Ward', description: 'Applies a +25% Fire Trap' })).kind, 'trap');
    assert.equal(parsePage(page('Spell:Fire Shield', { school: 'Ice', type: 'Ward', description: 'Applies a -80% Fire Damage Ward' })).kind, 'shield');
    assert.equal(parsePage(page('Spell:Weakness', { school: 'Balance', type: 'Charm', description: 'Applies a -25% Damage Charm' })).kind, 'weakness');
    assert.deepEqual(['kind', 'pct', 'school'].map((k) => parsePage(page('Spell:Doom', { school: 'Death', type: 'Global', description: 'Applies a +35% Death Damage Global' }))[k]), ['global', 35, 'death']);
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
    assert.match(code, /School Spells/);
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
    const c = parsePage({ title: 'Spell:Fireblade', format: 'text', content: 'ROWS:\nSchool | Fire\nType | Charm\nDescription | Applies a +35% Fire Blade\nTEXT:\n…' });
    assert.deepEqual([c.kind, c.pct, c.school], ['blade', 35, 'fire']);
  });
});

// Beschreibungen WÖRTLICH aus dem echten Wiki-Auszug des Nutzers (Todesschule u. a.).
describe('Echte Wiki-Beschreibungen (Auszug 01.12.2026)', () => {
  const card = (description, school = 'Death', pips = '2 Pip', type = '') => parsePage({ title: 'Spell:X', format: 'fields', school, pips, type, description });
  const pick = (c) => ({ kind: c.kind, min: c.min, max: c.max, pct: c.pct, school: c.school, dot: c.dot });
  test('Schaden: Spanne, fest, Drain, Tausenderpunkt, DoT, alle Gegner', () => {
    assert.deepEqual(pick(card('Deals 65-105 Death Damage')), { kind: 'damage', min: 65, max: 105, pct: undefined, school: 'death', dot: undefined });
    assert.equal(card('Deals 160 Death Drain Damage to target and heals the caster for half of the Damage dealt').min, 160);
    const w = card('Deals 950-1,150 Shadow Damage to target and applies a -75% Damage or Steal Ward on self', 'Shadow');
    assert.deepEqual([w.kind, w.min, w.max, w.school], ['damage', 950, 1150, 'shadow']);
    assert.deepEqual(card('Deals 170 Death Damage and 780 Death Damage over 3 Rounds').dot, { total: 780, rounds: 3 });
    const f = card('Deals 710-810 Death Damage to target and 260 Death Damage over 3 Rounds to all enemies');
    assert.deepEqual([f.min, f.max, f.dot.total, f.aoe], [710, 810, 260, true]);
    assert.equal(card('Deals 730 Death Damage or removes four helpful Charms from caster to deal 1,335 Death Damage').min, 730);
  });
  test('Klinge, Falle, Schild, Schwäche, Global', () => {
    assert.deepEqual(parseModifier('Applies a +35% Storm Blade'), { kind: 'blade', pct: 35, school: 'storm' });
    assert.deepEqual(parseModifier('Applies a +30% Myth Trap'), { kind: 'trap', pct: 30, school: 'myth' });
    assert.deepEqual(parseModifier('Applies a -80% Death Damage Ward'), { kind: 'shield', pct: -80, school: 'death' });
    assert.deepEqual(parseModifier('Applies a -35% Death Damage Charm'), { kind: 'weakness', pct: -35, school: 'death' });
    assert.deepEqual(parseModifier('Applies a +25% Death Damage Global'), { kind: 'global', pct: 25, school: 'death' });
    assert.deepEqual(parseModifier('Applies -70% Life and Myth Damage Wards'), { kind: 'shield', pct: -70, school: ['life', 'myth'] });
    assert.deepEqual(parseModifier('Applies a +70% Damage Ward on target and a +30% Damage Ward on caster'), { kind: 'trap', pct: 70, school: 'any' });
    assert.deepEqual(parseModifier('Removes up to two helpful Charms from target to apply a +30% Death Damage Charm on caster per Charm removed'), { kind: 'blade', pct: 30, school: 'death' });
  });
  test('kein Schadensfaktor: Heilung, Pacify, Pips, Dispel, Schaden an sich selbst', () => {
    for (const d of ['Applies a -65% Healing Charm', 'Applies a -50% outgoing Healing Global', 'Pacifies caster for 1 Round', 'Deals 5% max Health Damage to caster to give 3 Pips to caster', 'Applies a Death Dispel Charm', 'Deals 250 Moon Damage to caster and restores 700 Health to target']) {
      assert.ok(card(d).skip, d);
    }
  });
  test('aus dem echten Tod-Export (02.12.2026): Prisma, Pierce, Amplify, „or Steal“, mehrfache Charms, Selbstschaden', () => {
    assert.deepEqual(parseModifier('Applies a Death to Life Damage Prism Ward'), { kind: 'prism', from: 'death', to: 'life', school: 'any' });
    assert.equal(parseModifier('Applies a Death to Life Damage Prism Ward on all enemies').aoe, true);
    assert.deepEqual(parseModifier('Applies a +30% Death Armor Piercing Charm'), { kind: 'pierce', pct: 30, school: 'death' });
    assert.deepEqual(parseModifier('Applies a +20% Death Armor Piercing and +20% Death Critical Chance Global'), { kind: 'pierce', pct: 20, school: 'death' });
    assert.deepEqual(parseModifier('Applies a +30% outgoing Life and Death Damage Aura for 4 Rounds'), { kind: 'aura', pct: 30, school: ['life', 'death'] });
    assert.deepEqual(parseModifier('Applies a +35% Death Damage or Steal Charm'), { kind: 'blade', pct: 35, school: 'death' });
    assert.deepEqual(parseModifier('Applies three -15% Damage Charms'), { kind: 'weakness', pct: -15, school: 'any', count: 3 });
    assert.deepEqual(parseModifier('Deals 5% max Health Damage to caster to apply two +35% Damage Charms on target'), { kind: 'blade', pct: 35, school: 'any', count: 2 });
    const juju = card('Deals 300 Death Damage to caster and applies a -90% Damage Charm on target');
    assert.equal(juju.kind, 'weakness');
    const ash = card('Deals 375 Death Damage over 4 Rounds and 375 Fire Damage over 4 Rounds');
    assert.equal(ash.school, 'death'); assert.match(ash.note, /mehrere Schulen/);
    const oni = card('Deals 900 Death Damage or removes four helpful Wards from caster to deal 1,680 Death Damage');
    assert.deepEqual([oni.min, oni.alt], [900, 1680]);
  });
  test('Dubletten mit anderer Groß-/Kleinschreibung zählen einmal', () => {
    const p = (t) => ({ title: t, format: 'fields', school: 'Fire', pips: '3', description: 'Deals 410 Fire Damage' });
    assert.equal(buildCards({ pages: [p('Spell:A-Baahh-Calypse'), p('Spell:A-baahh-calypse')] }).cards.length, 1);
  });
});
