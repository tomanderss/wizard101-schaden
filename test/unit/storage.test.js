import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { useStore, load, save, KEYS, loadProfiles, sanitizeProfile, newProfile, loadSettings, collectBackup, applyBackup, BACKUP_KIND, PREFIX } from '../../js/storage.js';

function memStore() { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m }; }
let s;
beforeEach(() => { s = memStore(); useStore(s); });

describe('Profile', () => {
  test('ohne Daten gibt es ein Start-Profil mit allen sieben Schulen', () => {
    const [p] = loadProfiles();
    assert.equal(Object.keys(p.stats).length, 7);
    assert.equal(p.critMult, 2);
  });
  test('kaputte Werte werden repariert', () => {
    const p = sanitizeProfile({ name: 'X', school: 'quatsch', stats: { fire: { damage: '120', pierce: 'abc' } }, critMult: 0 });
    assert.equal(p.school, 'fire');
    assert.deepEqual(p.stats.fire, { damage: 120, flat: 0, pierce: 0 });
    assert.equal(p.critMult, 2);
    assert.equal(sanitizeProfile(null), null);
  });
  test('Schlüssel tragen das Präfix', () => {
    save(KEYS.ACTIVE, 'a');
    assert.ok(s.m.has(PREFIX + 'active_profile'));
    assert.equal(load(KEYS.ACTIVE), 'a');
  });
});

describe('Einstellungen', () => {
  test('Kurven-Konstanten: gespeicherte Teile überschreiben, Rest Standard', () => {
    save(KEYS.SETTINGS, { curve: { dmg: { L: 2.5 } } });
    const st = loadSettings();
    assert.equal(st.curve.dmg.L, 2.5);
    assert.equal(st.curve.dmg.k0, 190);
    assert.equal(st.curve.res.L, 1.25);
  });
});

describe('Sicherung', () => {
  test('enthält JEDEN w1s_-Schlüssel und stellt ihn wieder her', () => {
    const p = newProfile('Ana', 'storm', 'p1');
    p.stats.storm.damage = 150;
    save(KEYS.PROFILES, [p]); save(KEYS.ACTIVE, 'p1'); save(KEYS.CUSTOM, [{ id: 'custom:a' }]);
    save(KEYS.COMBAT, { baseMin: '777' }); save('irgendwas_neues', { x: 1 });
    s.setItem('fremd_key', 'nicht unseres');
    const b = collectBackup();
    assert.equal(b.kind, BACKUP_KIND);
    assert.deepEqual(Object.keys(b.data).sort(), ['active_profile', 'combat', 'custom_cards', 'irgendwas_neues', 'profiles']);
    const fresh = memStore(); useStore(fresh);
    save(KEYS.CUSTOM, [{ id: 'alt' }, { id: 'alt2' }]); save('veraltet', 1);
    applyBackup(JSON.parse(JSON.stringify(b)));
    const [q] = loadProfiles();
    assert.equal(q.stats.storm.damage, 150);
    assert.equal(load(KEYS.ACTIVE), 'p1');
    assert.equal(load(KEYS.CUSTOM).length, 1);
    assert.equal(load(KEYS.COMBAT).baseMin, '777');
    assert.deepEqual(load('irgendwas_neues'), { x: 1 });
    assert.equal(load('veraltet'), null, 'Einspielen ersetzt den kompletten Stand');
  });
  test('altes Format v1 wird noch verstanden', () => {
    applyBackup({ kind: BACKUP_KIND, v: 1, profiles: [newProfile('Alt', 'ice', 'a1')], active: 'a1', custom: [] });
    assert.equal(loadProfiles()[0].name, 'Alt');
  });
  test('fremde Dateien werden abgelehnt', () => {
    assert.throws(() => applyBackup({ kind: 'anders' }));
    assert.throws(() => applyBackup({ kind: BACKUP_KIND, v: 2, data: { profiles: [] } }));
  });
});
