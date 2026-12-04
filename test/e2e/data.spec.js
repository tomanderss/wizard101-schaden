import { test, expect } from '@playwright/test';
import { open, openSettings, quick } from './helpers.js';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const tmp = mkdtempSync(join(tmpdir(), 'w1s-'));

test('Einstellungen: Zahnrad oben rechts, fünf Tabs', async ({ page }) => {
  await open(page);
  const gear = await page.locator('.settings-btn').boundingBox();
  expect(gear.x).toBeGreaterThan(300);
  await page.locator('.settings-btn').click();
  await expect(page.locator('.tab')).toHaveText(['Profil', 'Gegner', 'Karten', 'Daten', 'Formel']);
});

test('Kartenübersicht: Arten, Suche, in den Rechner übernehmen', async ({ page }) => {
  await open(page);
  await openSettings(page, 'cards');
  await expect(page.locator('.browse-row')).toHaveCount(3);
  await page.locator('.bk-blade').click();
  await expect(page.locator('.browse-row')).toHaveCount(2);
  await page.locator('.browse-search').fill('feuerkl');
  await expect(page.locator('.browse-row')).toHaveCount(1);
  await page.locator('.browse-row .icon-btn').first().click();
  await expect(page.locator('.mod-item')).toHaveCount(1);
  await expect(page.locator('.mod-name')).toHaveText('Feuerklinge');
});

test('Wiki-Export importieren: Karten sofort in der Übersicht', async ({ page }) => {
  await open(page, { cards: { cards: [] } });
  const file = join(tmp, 'export.json');
  writeFileSync(file, JSON.stringify({ kind: 'w101-wiki-export', v: 1, pages: [
    { title: 'Spell:Meteor', content: '{{SpellInfobox\n|school = Fire\n|pipcost = 5\n|description = Deals 525-605 {{Icon|Fire}} Damage to all enemies\n}}' },
    { title: 'Spell:Fireblade', content: '{{SpellInfobox\n|school = Fire\n|type = Charm\n|description = Applies a +35% Fire Blade\n}}' },
  ] }));
  await openSettings(page, 'cards');
  await page.locator('.import-input').setInputFiles(file);
  await expect(page.locator('.toast')).toContainText('2 neu');
  await expect(page.locator('.browse-row')).toHaveCount(1);
  await page.locator('.browse-row .icon-btn').first().click();
  await expect(page.locator('.res-normal')).toHaveText('525 – 605');
});

test('Mehrere Exportdateien nacheinander: keine Dubletten; einzelne Karten löschen bleibt beim Re-Import gelöscht', async ({ page }) => {
  await open(page, { cards: { cards: [] } });
  const page1 = { title: 'Spell:Banshee', format: 'fields', name: 'Banshee', school: 'Death', pips: '3 Pip', type: 'Damage Spell', description: 'Deals 245-305 Death Damage' };
  const page2 = { title: 'Spell:Anubis', format: 'fields', name: 'Anubis', school: 'Death', pips: '7 Pip', type: 'Damage Spell', description: 'Deals 665 Death Damage' };
  const f1 = join(tmp, 'teil1.json'), f2 = join(tmp, 'teil2.json');
  writeFileSync(f1, JSON.stringify({ kind: 'w101-wiki-export', v: 3, pages: [page1] }));
  writeFileSync(f2, JSON.stringify({ kind: 'w101-wiki-export', v: 3, pages: [page1, page2] }));
  await openSettings(page, 'cards');
  await page.locator('.import-input').setInputFiles(f1);
  await expect(page.locator('.toast')).toContainText('1 neu');
  await page.locator('.import-input').setInputFiles(f2);
  await expect(page.locator('.import-report')).toContainText('1 neu · 1 schon vorhanden');
  await expect(page.locator('.browse-row')).toHaveCount(2);
  page.once('dialog', (d) => d.accept());
  await page.locator('.browse-row', { hasText: 'Anubis' }).locator('.del-btn').click();
  await expect(page.locator('.browse-row')).toHaveCount(1);
  await page.locator('.import-input').setInputFiles(f2);
  await expect(page.locator('.import-report')).toContainText('1 von dir gelöscht');
  await expect(page.locator('.browse-row')).toHaveCount(1);
  await page.locator('.restore-hidden').click();
  await page.locator('.import-input').setInputFiles(f2);
  await expect(page.locator('.browse-row')).toHaveCount(2);
});

test('eigene Karte anlegen (Klinge) und nutzen', async ({ page }) => {
  await open(page, { cards: { cards: [] } });
  await openSettings(page, 'cards');
  await page.locator('.bk-blade').click();
  await page.locator('.btn', { hasText: 'Eigene Karte anlegen' }).click();
  await page.locator('.form-name').fill('Meine Klinge');
  await page.locator('.form-pct').fill('45');
  await page.locator('.save-form').click();
  await expect(page.locator('.browse-row')).toHaveCount(1);
  await page.locator('.browse-row .icon-btn').first().click();
  await page.locator('.base-input').fill('100');
  await expect(page.locator('.res-normal')).toHaveText('145');
});

test('eigene Schadenskarte aus der leeren Suche heraus', async ({ page }) => {
  await open(page, { cards: { cards: [] } });
  await page.locator('.seg button', { hasText: 'Karte' }).click();
  await page.locator('.card-btn').click();
  await page.locator('.empty .btn').click();
  await page.locator('.form-name').fill('Testzauber');
  await page.locator('.dmg-mode button', { hasText: 'Spanne' }).click();
  await page.locator('.form-min').fill('400');
  await page.locator('.form-max').fill('500');
  await page.locator('.save-form').click();
  await page.locator('.card-btn').click();
  await page.locator('.pick').first().click();
  await expect(page.locator('.res-normal')).toHaveText('400 – 500');
});

test('Sicherung enthält ALLES und stellt es wieder her', async ({ page }) => {
  await open(page);
  await openSettings(page, 'profile');
  await page.locator('.name-input').fill('Testmagier');
  await page.locator('.dmg-storm').fill('133');
  await page.locator('.dmg-storm').blur();
  await page.locator('.back-btn').click();
  await page.locator('.base-input').fill('777');
  await quick(page, 'trap', 25);
  await page.waitForTimeout(400);
  const backup = await page.evaluate(() => window.__w1s.Store.collectBackup());
  for (const k of ['profiles', 'active_profile', 'combat', 'settings', 'seen_version', 'debuglog']) expect(Object.keys(backup.data)).toContain(k);
  // Alles löschen, dann einspielen
  await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('w1s_')) localStorage.removeItem(k); });
  await page.reload();
  const file = join(tmp, 'backup.json');
  writeFileSync(file, JSON.stringify(backup));
  await openSettings(page, 'data');
  page.once('dialog', (d) => d.accept());
  await page.locator('.backup-input').setInputFiles(file);
  await page.waitForFunction(() => window.__w1s && window.__w1s.state.ready && window.__w1s.state.profiles[0].name === 'Testmagier');
  await expect(page.locator('.res-normal')).toHaveText('971');
  expect(await page.evaluate(() => window.__w1s.state.profiles[0].stats.storm.damage)).toBe(133);
});

test('Lesezeichen-Code wird angeboten', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await open(page);
  await openSettings(page, 'cards');
  await page.locator('.btn', { hasText: 'Lesezeichen kopieren' }).click();
  await expect(page.locator('.toast')).toContainText('kopiert');
  expect((await page.evaluate(() => navigator.clipboard.readText())).startsWith('javascript:')).toBe(true);
});

test('Update-Prüfung: wartet auf die Installation und zeigt den Hinweis', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const reg = new EventTarget(); reg.installing = null; reg.waiting = null;
    reg.update = async () => {
      const w = new EventTarget(); w.state = 'installing'; reg.installing = w;
      setTimeout(() => { reg.installing = null; reg.waiting = w; w.state = 'installed'; w.dispatchEvent(new Event('statechange')); }, 300);
    };
    window.__w1s.setSwReg(reg);
  });
  await openSettings(page, 'data');
  await page.locator('.version').click();
  await expect(page.locator('.update-banner')).toBeVisible();
  await expect(page.locator('.update-banner')).toContainText('Neue Version bereit');
});

test('Update kommt auch ohne manuelle Prüfung, mittig auf dem Startbildschirm', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const reg = new EventTarget(); reg.installing = null; reg.waiting = null;
    reg.update = async () => {
      const w = new EventTarget(); w.state = 'installing'; reg.installing = w;
      setTimeout(() => { reg.installing = null; reg.waiting = w; w.state = 'installed'; w.dispatchEvent(new Event('statechange')); }, 200);
    };
    window.__w1s.setSwReg(reg);
  });
  expect(await page.evaluate(() => window.__w1s.autoUpdateCheck('test'))).toBe('ready');
  const box = await page.locator('.update-banner').boundingBox();
  const vp = page.viewportSize();
  expect(Math.abs(box.y + box.height / 2 - vp.height / 2)).toBeLessThan(vp.height * 0.15);
  await page.locator('.ub-later').click();
  await expect(page.locator('.update-banner')).toHaveCount(0);
});

test('Eigene Karte: fester Schaden ohne DoT, später bearbeiten (Spanne + DoT) und löschen', async ({ page }) => {
  await open(page, { cards: { cards: [] } });
  await openSettings(page, 'cards');
  await page.locator('.btn', { hasText: 'Eigene Karte anlegen' }).click();
  await expect(page.locator('.form-max')).toHaveCount(0);
  await expect(page.locator('.form-dot')).toHaveCount(0);
  await page.locator('.form-name').fill('Mein Hai');
  await page.locator('.form-min').fill('425');
  await page.locator('.save-form').click();
  await expect(page.locator('.browse-row .pick-sub')).toContainText('425');
  await page.locator('.browse-row .edit-btn').click();
  await expect(page.locator('.sheet-head b')).toHaveText('Karte bearbeiten');
  await expect(page.locator('.form-min')).toHaveValue('425');
  await page.locator('.dmg-mode button', { hasText: 'Spanne' }).click();
  await page.locator('.form-max').fill('475');
  await page.locator('.dot-toggle input').check();
  await page.locator('.form-dot').fill('300');
  await page.locator('.save-form').click();
  await expect(page.locator('.browse-row')).toHaveCount(1);
  await expect(page.locator('.browse-row .pick-sub')).toContainText('425–475 + 300 über 3 Runden');
  await page.locator('.browse-row .edit-btn').click();
  page.once('dialog', (d) => d.accept());
  await page.locator('.delete-form').click();
  await expect(page.locator('.browse-row')).toHaveCount(0);
});

test('Eigener Schild: Vorzeichen automatisch negativ', async ({ page }) => {
  await open(page, { cards: { cards: [] } });
  await openSettings(page, 'cards');
  await page.locator('.bk-shield').click();
  await page.locator('.btn', { hasText: 'Eigene Karte anlegen' }).click();
  await expect(page.locator('.pct-sign')).toHaveText('−');
  await page.locator('.form-name').fill('Turmschild');
  await page.locator('.form-pct').fill('50');
  await page.locator('.save-form').click();
  await expect(page.locator('.browse-row .pick-sub')).toContainText('-50 %');
});

test('Eigene Karte: Pips (auch X) und Kartenbild, Bild erscheint im Rechner', async ({ page }) => {
  await open(page, { cards: { cards: [] } });
  await openSettings(page, 'cards');
  await page.locator('.btn', { hasText: 'Eigene Karte anlegen' }).click();
  await page.locator('.form-name').fill('Mein Drache');
  await page.locator('.form-min').fill('600');
  await expect(page.locator('.form-pips')).toHaveText('4');
  await page.getByRole('button', { name: 'Pips plus' }).click();
  await page.getByRole('button', { name: 'Pips plus' }).click();
  await expect(page.locator('.form-pips')).toHaveText('6');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAADCAYAAAC56t6BAAAAEklEQVR4nGP4z8DAwMDAxMAAAA0eAQXkWkRZAAAAAElFTkSuQmCC', 'base64');
  await page.locator('.form-img').setInputFiles({ name: 'karte.png', mimeType: 'image/png', buffer: png });
  await expect(page.locator('.img-field .card-thumb')).toBeVisible();
  await page.locator('.save-form').click();
  await expect(page.locator('.browse-row .card-thumb')).toBeVisible();
  await expect(page.locator('.browse-row .pick-sub')).toContainText('6 Pips');
  await page.locator('.browse-row .icon-btn').first().click();
  await expect(page.locator('.card-btn .card-thumb')).toBeVisible();
  const saved = await page.evaluate(() => window.__w1s.Store.collectBackup().data.card_images);
  expect(Object.values(saved)[0]).toMatch(/^data:image\/jpeg/);
  await openSettings(page, 'cards');
  await page.locator('.browse-row .edit-btn').click();
  await page.locator('.xpip-toggle input').check();
  await expect(page.locator('.form-pips')).toHaveText('X');
  await page.locator('.save-form').click();
  await expect(page.locator('.browse-row .pick-sub')).toContainText('X Pips');
});

test('Bild für eine Datenkarte nachträglich hinzufügen', async ({ page }) => {
  await open(page);
  await openSettings(page, 'cards');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAADCAYAAAC56t6BAAAAEklEQVR4nGP4z8DAwMDAxMAAAA0eAQXkWkRZAAAAAElFTkSuQmCC', 'base64');
  const chooser = page.waitForEvent('filechooser');
  await page.locator('.browse-row .img-btn').first().click();
  await (await chooser).setFiles({ name: 'k.png', mimeType: 'image/png', buffer: png });
  await expect(page.locator('.browse-row').first().locator('.card-thumb')).toBeVisible();
});

test('Änderungsverlauf lässt sich in den Einstellungen jederzeit öffnen', async ({ page }) => {
  await open(page);
  await openSettings(page, 'data');
  await page.locator('.changelog-btn').click();
  await expect(page.locator('.sheet.news .sheet-head b')).toHaveText('Alle Änderungen');
  expect(await page.locator('.news-entry').count()).toBeGreaterThan(5);
  await page.locator('.sheet.news .icon-btn').click();
  await expect(page.locator('.sheet.news')).toHaveCount(0);
});

test('Deutsche Namen: automatisch übersetzt, in der Übersicht korrigierbar und deutsch suchbar', async ({ page }) => {
  await open(page, { cards: { cards: [
    { id: 'Spell:Banshee', en: 'Banshee', kind: 'damage', school: 'death', pips: 3, min: 245, max: 305, source: 'spell' },
    { id: 'Spell:Mortality', en: 'Mortality', kind: 'damage', school: 'death', pips: 10, min: 780, max: 780, source: 'spell' },
  ] } });
  await openSettings(page, 'cards');
  await expect(page.locator('.browse-row', { hasText: 'Klagegeist' })).toHaveCount(1); // deutsches Wiki
  const mort = page.locator('.browse-row', { hasText: 'Sterblichkeit' });
  await expect(mort.locator('.auto-badge')).toBeVisible(); // automatisch übersetzt
  page.once('dialog', (d) => d.accept('Sterblichkeit des Todes'));
  await mort.locator('.rename-btn').click();
  await expect(page.locator('.browse-row', { hasText: 'Sterblichkeit des Todes' })).toHaveCount(1);
  await page.locator('.browse-search').fill('klagegeist');
  await expect(page.locator('.browse-row')).toHaveCount(1);
  await page.reload();
  await page.waitForFunction(() => window.__w1s && window.__w1s.state.ready);
  await openSettings(page, 'cards');
  await expect(page.locator('.browse-row', { hasText: 'Sterblichkeit des Todes' })).toHaveCount(1);
});

test('Ziffernblock auch in Fenstern: eigene Karte mit Schaden anlegen (iPad-Fall)', async ({ page }) => {
  await open(page, { cards: { cards: [] }, storage: { w1s_settings: { numpad: 'on' } } });
  await openSettings(page, 'cards');
  await page.locator('.btn', { hasText: 'Eigene Karte anlegen' }).click();
  await page.locator('.form-name').fill('Pad-Hai');
  await page.locator('.form-min').click();
  const pad = page.locator('.numpad.np-overlay');
  await expect(pad).toBeVisible();
  // Der Block liegt oben auf: die Taste ist wirklich anklickbar (nicht vom Fenster verdeckt)
  const key = pad.locator('.np-key', { hasText: /^4$/ });
  const box = await key.boundingBox();
  expect(await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('.numpad'), [box.x + box.width / 2, box.y + box.height / 2])).toBe(true);
  for (const k of ['4', '0', '5']) await pad.locator('.np-key', { hasText: new RegExp(`^${k}$`) }).click();
  await expect(page.locator('.form-min')).toHaveValue('405');
  await pad.locator('.np-done').click();
  await expect(page.locator('.numpad')).toHaveCount(0);
  await page.locator('.save-form').click();
  await expect(page.locator('.browse-row', { hasText: 'Pad-Hai' })).toContainText('405');
});

test('Tipp neben ein Fenster schließt nur die Tastatur, die Eingabe bleibt', async ({ page }) => {
  await open(page, { cards: { cards: [] } });
  await openSettings(page, 'cards');
  await page.locator('.btn', { hasText: 'Eigene Karte anlegen' }).click();
  await page.locator('.form-name').fill('Halb fertig');
  await expect(page.locator('.form-name')).toBeFocused();
  // Tipp auf den Hintergrund ganz oben links (neben das Fenster)
  await page.locator('.sheet-bg').click({ position: { x: 5, y: 5 } });
  await expect(page.locator('.form-name')).not.toBeFocused();
  await expect(page.locator('.sheet.form')).toBeVisible();
  await expect(page.locator('.form-name')).toHaveValue('Halb fertig');
  // nochmal daneben: bleibt offen; nur das X schließt
  await page.locator('.sheet-bg').click({ position: { x: 5, y: 5 } });
  await expect(page.locator('.sheet.form')).toBeVisible();
  await page.locator('.sheet.form .sheet-head .icon-btn').click();
  await expect(page.locator('.sheet.form')).toHaveCount(0);
});
