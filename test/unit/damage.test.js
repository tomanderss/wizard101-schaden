import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { absorb, curve, outgoingFactor, incomingFactor, computeHit, evaluate, baseValues, verdict, modApplies, DEFAULT_CURVE } from '../../js/damage.js';

describe('Grenzkurve (Final Bastion, PvE)', () => {
  test('linear bis zum Knick: 1 Punkt = 1 %', () => {
    assert.equal(curve(0, DEFAULT_CURVE.dmg), 0);
    assert.equal(curve(100, DEFAULT_CURVE.dmg), 1);
    assert.equal(curve(150, DEFAULT_CURVE.dmg), 1.5);
    assert.equal(curve(80, DEFAULT_CURVE.res), 0.8);
  });
  test('danach abnehmend, stetig und unter der Grenze', () => {
    const at = curve(150.0001, DEFAULT_CURVE.dmg);
    assert.ok(Math.abs(at - 1.5) < 1e-4, 'stetig am Knick');
    assert.ok(curve(200, DEFAULT_CURVE.dmg) < 2.0 && curve(200, DEFAULT_CURVE.dmg) > 1.5);
    assert.ok(curve(400, DEFAULT_CURVE.dmg) < DEFAULT_CURVE.dmg.L);
    assert.ok(curve(5000, DEFAULT_CURVE.dmg) <= DEFAULT_CURVE.dmg.L);
    assert.ok(curve(220, DEFAULT_CURVE.dmg) - curve(200, DEFAULT_CURVE.dmg) < 0.2, 'weniger als 1 % je Punkt');
  });
  test('Referenzwert des Final-Bastion-Rechners (Schaden 200 → 2,77270)', () => {
    // calculate.js: 1 + magic(200, 2, 190, -40)
    const f = outgoingFactor(200);
    assert.equal(f.toFixed(5), '2.77270');
  });
  test('Pierce zieht vor der Kurve vom Resist ab, nie unter 0', () => {
    assert.equal(incomingFactor(50, 20), 0.7);
    assert.equal(incomingFactor(20, 50), 1);
    assert.equal(incomingFactor(0, 0), 1);
  });
  test('negativer Resist = Schwäche des Ziels, Pierce wirkt nicht', () => {
    assert.equal(incomingFactor(-20, 30), 1.2);
  });
});

describe('Rundungsregel: nach jedem Schritt abrunden', () => {
  test('335 × 1,06 = 355 (nicht 355,1)', () => {
    const h = computeHit(335, { school: 'fire', mods: [{ kind: 'blade', pct: 6, school: 'any' }] });
    assert.equal(h.steps.at(-1).value, 355);
    assert.equal(h.normal, 355);
  });
  test('jeder Zwischenschritt ist ganzzahlig', () => {
    const h = computeHit(415, { school: 'storm', enchant: 100, caster: { damage: 87, pierce: 20 },
      mods: [{ kind: 'blade', pct: 35, school: 'storm' }, { kind: 'trap', pct: 25, school: 'any' }],
      target: { resist: 30 } });
    for (const s of h.steps) assert.equal(s.value, Math.floor(s.value));
  });
  test('immer abgerundet, auch ab ,5', () => {
    assert.equal(computeHit(1000, { school: 'fire', mods: [{ kind: 'trap', pct: 70 }, { kind: 'blade', pct: 35 }, { kind: 'blade', pct: 35 }] }).steps[1].value, 1350);
    assert.equal(computeHit(1156, { school: 'fire', mods: [{ kind: 'blade', pct: 35 }] }).normal, 1560); // 1560,6 → 1560
    assert.equal(computeHit(101, { school: 'fire', mods: [{ kind: 'blade', pct: 50 }] }).normal, 151); // 151,5 → 151
    assert.equal(computeHit(337, { school: 'fire', mods: [{ kind: 'blade', pct: 6 }] }).normal, 357); // 357,22 → 357
  });
  test('Gleitkomma-Rest kostet keinen Punkt (100 × 1,15 = 115)', () => {
    const h = computeHit(100, { school: 'fire', mods: [{ kind: 'blade', pct: 15 }] });
    assert.equal(h.normal, 115);
  });
});

describe('Reihenfolge', () => {
  test('die Liste ist die Rechenreihenfolge; Karten kommen vorn dazu (zuletzt gespielt wirkt zuerst)', async () => {
    const { insertMods, moveMod, orderMods, migrateModOrder } = await import('../../js/damage.js');
    const A = { kind: 'blade', pct: 35, name: 'A' }, B = { kind: 'blade', pct: 10, name: 'B' };
    let mods = insertMods([], [A]);
    mods = insertMods(mods, [B]);
    const a = computeHit(333, { school: 'fire', mods });
    assert.deepEqual(a.steps.filter((s) => s.key === 'blade').map((s) => s.name), ['B', 'A']);
    // Schnellwerte hinten, Fallen in ihrem Abschnitt
    const Q = { kind: 'quick', pct: -25, name: 'Q' }, T = { kind: 'trap', pct: 40, name: 'T' };
    mods = insertMods(mods, [Q], true);
    mods = insertMods(mods, [T]);
    assert.deepEqual(mods.map((m) => m.name), ['B', 'A', 'Q', 'T']);
    // Schwächung nach vorn ziehen; quer über Abschnitte geht nicht
    assert.deepEqual(moveMod(mods, 2, 0).map((m) => m.name), ['Q', 'B', 'A', 'T']);
    assert.deepEqual(moveMod(mods, 3, 0).map((m) => m.name), ['B', 'A', 'Q', 'T']);
    assert.deepEqual(orderMods([T, A]).map((m) => m.name), ['A', 'T']);
    // alter Stand: Karten in Spielreihenfolge → zuletzt gespielt nach vorn
    assert.deepEqual(migrateModOrder([A, B, Q, T]).map((m) => m.name), ['B', 'A', 'Q', 'T']);
  });
  test('Ausrüstung vor Klingen, Klingen vor Global, Fallen danach, Resist am Ende', () => {
    const h = computeHit(500, { school: 'fire', enchant: 100, caster: { damage: 50, flat: 10 },
      mods: [{ kind: 'trap', pct: 25 }, { kind: 'global', pct: 25 }, { kind: 'blade', pct: 35 }, { kind: 'aura', pct: 15 }],
      target: { resist: 20 } });
    assert.deepEqual(h.steps.map((s) => s.key), ['base', 'enchant', 'gear', 'flat', 'aura', 'blade', 'global', 'trap', 'resist']);
  });
  test('falsche Schule wird übergangen', () => {
    const h = computeHit(100, { school: 'ice', mods: [{ kind: 'blade', pct: 35, school: 'fire' }] });
    assert.equal(h.normal, 100);
    assert.ok(modApplies({ school: ['ice', 'fire'] }, 'ice'));
  });
  test('Schilde senken, Krit verdoppelt am Schluss', () => {
    const h = computeHit(400, { school: 'fire', mods: [{ kind: 'shield', pct: -70 }] });
    assert.equal(h.normal, 120);
    assert.equal(h.crit, 240);
  });
});

describe('Auswertung', () => {
  test('Spanne mit Schritt 5, sonst 1', () => {
    assert.deepEqual(baseValues(405, 420), [405, 410, 415, 420]);
    assert.equal(baseValues(101, 104).length, 4);
    assert.deepEqual(baseValues(300), [300]);
  });
  test('Min/Durchschnitt/Max normal und kritisch', () => {
    const r = evaluate({ school: 'fire', min: 400, max: 500 }, { mods: [] });
    assert.deepEqual([r.normal.min, r.normal.avg, r.normal.max], [400, 450, 500]);
    assert.deepEqual([r.crit.min, r.crit.max], [800, 1000]);
  });
  test('Ampel gegen Gegner-HP', () => {
    const r = evaluate({ school: 'fire', min: 400, max: 500 }, { mods: [] }, { hp: 450 });
    assert.equal(r.hp.normal.state, 'maybe');
    assert.equal(r.hp.crit.state, 'sure');
    assert.equal(evaluate({ school: 'fire', min: 400, max: 500 }, {}, { hp: 1100 }).hp.crit.state, 'no');
    assert.deepEqual(verdict([1, 2, 3, 4], 3), { state: 'maybe', chance: 0.5 });
  });
  test('DoT getrennt, je Runde gerundet, Verzauberung nur auf den Direktschaden', () => {
    const r = evaluate({ school: 'fire', min: 100, max: 100, dot: { total: 301, rounds: 3 } }, { enchant: 100 });
    assert.equal(r.normal.avg, 200);
    assert.deepEqual([r.dot.total, r.dot.perRound], [301, 100]);
  });
  test('reiner DoT bekommt die Verzauberung', () => {
    const r = evaluate({ school: 'fire', min: 0, max: 0, dot: { total: 300, rounds: 3 } }, { enchant: 90 });
    assert.equal(r.normal, null);
    assert.equal(r.dot.total, 390);
  });
  test('X-Pip-Zauber: Schaden je Pip', () => {
    const r = evaluate({ school: 'storm', min: 100, max: 100, perPip: true }, {}, { pips: 5 });
    assert.equal(r.normal.avg, 500);
  });
});

describe('Gesamturteil (normal + kritisch in einer Anzeige)', async () => {
  const { summarize } = await import('../../js/damage.js');
  const r = (hp) => evaluate({ school: 'fire', min: 400, max: 500 }, { mods: [{ kind: 'blade', pct: 100 }] }, { hp });
  test('Faktor = Ø-Ergebnis / Grundschaden', () => { assert.equal(summarize(r(0), 0).factor, 2); });
  test('Stufen', () => {
    assert.equal(summarize(r(700), 700).state, 'sure');
    assert.match(summarize(r(900), 900).text, /^Reicht zu \d+ % · mit Krit sicher$/);
    assert.deepEqual([summarize(r(1500), 1500).state, summarize(r(1500), 1500).text], ['crit', 'Nur mit Krit — dann sicher']);
    assert.match(summarize(r(1900), 1900).text, /^Nur mit Krit — zu \d+ %$/);
    assert.equal(summarize(r(5000), 5000).text, 'Reicht nicht');
    assert.deepEqual(summarize(r(5000), 5000).missing, { normal: { best: 4000, sure: 4200 }, crit: { best: 3000, sure: 3400 } });
    assert.deepEqual(summarize(r(1500), 1500).missing.normal, { best: 500, sure: 700 });
    assert.equal(summarize(r(1500), 1500).missing.crit.best, 0);
    assert.equal(summarize(r(0), 0).state, null);
  });
});

describe('Prisma', () => {
  test('wandelt die Schule; Fallen nach dem Prisma (zuletzt gelegt) greifen noch auf die alte Schule', async () => {
    const { finalSchool } = await import('../../js/damage.js');
    const prism = { kind: 'prism', name: 'Prisma' };
    const deathTrap = { kind: 'trap', pct: 40, school: 'death' };
    const lifeTrap = { kind: 'trap', pct: 40, school: 'life' };
    // gespielt: Lebensfalle, Prisma, Todesfalle → Liste/abgearbeitet: Todesfalle (Tod), Prisma, Lebensfalle (Leben)
    let h = computeHit(1000, { school: 'death', mods: [deathTrap, prism, lifeTrap] });
    assert.equal(h.normal, 1960);
    assert.equal(h.school, 'life');
    // Todesfalle VOR dem Prisma gelegt → nach der Umwandlung wirkungslos
    h = computeHit(1000, { school: 'death', mods: [prism, deathTrap] });
    assert.equal(h.normal, 1000);
    assert.ok(h.steps.some((st) => st.key === 'prism' && st.from === 'death' && st.to === 'life'));
    assert.equal(finalSchool([prism], 'death'), 'life');
    assert.equal(finalSchool([prism], 'balance'), 'balance');
    assert.equal(finalSchool([{ kind: 'prism', from: 'fire', to: 'ice' }], 'death'), 'death');
  });
});

describe('DoT-Urteil (Initial + Schaden über Zeit)', () => {
  test('Initial reicht nicht, mit DoT schon', async () => {
    const { dotVerdict, summarize } = await import('../../js/damage.js');
    const r = evaluate({ school: 'death', min: 170, max: 170, dot: { total: 780, rounds: 3 } }, {}, { hp: 900 });
    assert.equal(summarize(r, 900).state, 'no'); // Initial 170 reicht nicht → Kachel bleibt rot
    const d = dotVerdict(r, 900);
    assert.equal(d.state, 'sure');
    assert.deepEqual(d.total, { min: 950, max: 950 });
    const d2 = dotVerdict(r, 1500);
    assert.equal(d2.state, 'crit'); // Krit: 340 + 1.560
    assert.equal(d2.missing.normal, 550);
    assert.equal(dotVerdict(r, 0), null);
    const { dotTotals } = await import('../../js/damage.js');
    assert.deepEqual(dotTotals(r), { rounds: 3, normal: { min: 950, max: 950 }, crit: { min: 1900, max: 1900 } });
    assert.equal(dotVerdict(evaluate({ school: 'death', min: 300, max: 300 }, {}, { hp: 900 }), 900), null);
    const pure = evaluate({ school: 'death', min: 0, max: 0, dot: { total: 435, rounds: 3 } }, {}, { hp: 400 });
    assert.equal(dotVerdict(pure, 400).state, 'sure');
  });
  test('Runden bis es reicht (Nutzerfall: 200 Leben, DoT 3 × 250 → nach 1 Runde)', async () => {
    const { dotVerdict } = await import('../../js/damage.js');
    const pure = evaluate({ school: 'death', dot: { total: 750, rounds: 3 } }, {}, { hp: 200 });
    assert.equal(dotVerdict(pure, 200).after, 1);
    assert.equal(dotVerdict(pure, 600).after, 3);
    assert.equal(dotVerdict(pure, 450).after, 2);
    // Initial 170 + 260 je Runde: 900 → erst mit der letzten Runde (950)
    const r = evaluate({ school: 'death', min: 170, max: 170, dot: { total: 780, rounds: 3 } }, {}, { hp: 400 });
    assert.equal(dotVerdict(r, 400).after, 1);
    assert.equal(dotVerdict(r, 900).after, 3);
    // Krit: 340 + 520 je Runde → 1.500 nach 3
    assert.equal(dotVerdict(r, 1500).after, 3);
    assert.equal(dotVerdict(r, 800).state, 'sure');
    assert.equal(dotVerdict(r, 800).after, 3);
  });
});

describe('Schnellwerte in Tipp-Reihenfolge (echter Treffer des Nutzers)', () => {
  test('335, Ausrüstung 25 %, +35, −25, +40 → 592 (Spiel)', () => {
    const q = (pct) => ({ kind: 'quick', pct, school: 'any' });
    const h = computeHit(335, { school: 'death', caster: { damage: 25 }, mods: [q(35), q(-25), q(40)] });
    assert.equal(h.normal, 592);
    assert.deepEqual(h.steps.map((s) => s.value), [335, 418, 564, 423, 592]);
  });
});

describe('Pierce durchsticht Schilde (im Spiel bestätigt: Turmschild −50 % mit 1 % Pierce → −49 %)', () => {
  test('Minus-Schnellwert = Schild: Pierce senkt ihn, Rest gegen Resist', () => {
    const shield = { uid: 's', kind: 'quick', pct: -50, school: 'any' };
    let h = computeHit(1000, { school: 'death', caster: { pierce: 1 }, mods: [shield] });
    assert.equal(h.normal, 510);
    assert.equal(h.steps.find((s) => s.uid === 's').pierced, 1);
    // 20 % Pierce: Schild −30 %, nichts mehr übrig für 20 % Resist
    h = computeHit(1000, { school: 'death', caster: { pierce: 20 }, mods: [shield], target: { resist: 20 } });
    assert.equal(h.normal, 560);
    assert.equal(h.pierceLeft, 0);
    // als Schwäche markiert: kein Durchstechen, Pierce geht ganz gegen den Resist
    h = computeHit(1000, { school: 'death', caster: { pierce: 20 }, mods: [{ ...shield, qkind: 'weakness' }], target: { resist: 20 } });
    assert.equal(h.normal, 500);
  });
  test('Reihenfolge des Aufbrauchens: negative Aura des Gegners, dann Schilde, Rest Resist', () => {
    const aura = { uid: 'a', kind: 'targetAura', pct: -10, school: 'any' };
    const tower = { uid: 't', kind: 'shield', pct: -50, school: 'any' };
    const h = computeHit(1000, { school: 'fire', caster: { pierce: 25 }, mods: [tower, aura], target: { resist: 10 } });
    // Aura −10 → 0 (10 verbraucht), Schild −50 → −35 (15 verbraucht), Resist 10 bleibt
    assert.equal(h.steps.find((s) => s.uid === 'a').pierced, 10);
    assert.equal(h.steps.find((s) => s.uid === 't').pierced, 15);
    assert.equal(h.normal, Math.floor(Math.floor(1000 * 0.65) * 1 * 0.9));
  });
  test('Klingen, Fallen und Schwächen werden nicht durchstochen', () => {
    const h = computeHit(1000, { school: 'fire', caster: { pierce: 30 }, mods: [{ kind: 'weakness', pct: -25 }, { kind: 'trap', pct: 40 }] });
    assert.ok(h.steps.every((s) => !s.pierced));
    assert.equal(h.pierceLeft, 30);
  });
});

describe('Schaden über Zeit: Schilde nur auf den Direktschaden', () => {
  const card = { school: 'fire', min: 35, max: 35, dot: { total: 435, rounds: 3 } };
  test('Schild −80 % trifft nur die 35, nicht die 435', () => {
    const r = evaluate(card, { school: 'fire', mods: [{ kind: 'shield', pct: -80, school: 'any' }] });
    assert.equal(r.normal.avg, 7);
    assert.equal(r.dot.total, 435);
  });
  test('Minus-Schnellwert als Schild ebenso, als Schwäche auf beides', () => {
    const q = { kind: 'quick', pct: -50, school: 'any' };
    let r = evaluate(card, { school: 'fire', mods: [q] });
    assert.equal(r.dot.total, 435);
    r = evaluate(card, { school: 'fire', mods: [{ ...q, qkind: 'weakness' }] });
    assert.equal(r.normal.avg, 17);
    assert.equal(r.dot.total, 217);
  });
  test('Klingen und Fallen wirken auf beides', () => {
    const r = evaluate(card, { school: 'fire', mods: [{ kind: 'blade', pct: 100, school: 'any' }, { kind: 'trap', pct: 100, school: 'any' }] });
    assert.equal(r.normal.avg, 140);
    assert.equal(r.dot.total, 1740);
  });
  test('reiner DoT: Schild wirkt auf den DoT', () => {
    const r = evaluate({ school: 'fire', dot: { total: 400, rounds: 4 } }, { school: 'fire', mods: [{ kind: 'shield', pct: -50, school: 'any' }] });
    assert.equal(r.dot.total, 200);
  });
});

describe('Rüstung (Absorb)', () => {
  test('erst Rüstung, Rest aufs Leben', () => {
    assert.deepEqual(absorb(417, 400), { used: 400, left: 0, hp: 17, broken: true });
    assert.deepEqual(absorb(300, 400), { used: 300, left: 100, hp: 0, broken: false });
    assert.deepEqual(absorb(300, 0), { used: 0, left: 0, hp: 300, broken: false });
  });
});
