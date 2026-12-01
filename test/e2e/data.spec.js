import { test, expect } from '@playwright/test';
import { open } from './helpers.js';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const tmp = mkdtempSync(join(tmpdir(), 'w1s-'));

test('Wiki-Export importieren: Karten sofort suchbar', async ({ page }) => {
  await open(page, { cards: { cards: [] } });
  const file = join(tmp, 'export.json');
  writeFileSync(file, JSON.stringify({ kind: 'w101-wiki-export', v: 1, pages: [
    { title: 'Spell:Meteor', content: '{{SpellInfobox\n|school = Fire\n|pipcost = 5\n|description = Deals 525-605 {{Icon|Fire}} Damage to all enemies\n}}' },
    { title: 'Spell:Fireblade', content: '{{SpellInfobox\n|school = Fire\n|type = Charm\n|description = +35% to next Fire spell\n}}' },
  ] }));
  await page.locator('.topbar .icon-btn').click();
  await page.locator('.import-input').setInputFiles(file);
  await expect(page.locator('.toast')).toContainText('2 Karten importiert');
  await page.locator('.topbar .icon-btn').first().click();
  await page.locator('.card-btn').click();
  await page.locator('.picker-search input').fill('meteor');
  await page.locator('.pick').first().click();
  await expect(page.locator('.res-normal')).toHaveText('525 – 605');
});

test('Sicherung: exportieren und wieder einspielen', async ({ page }) => {
  await open(page);
  await page.locator('.profile-chip').click();
  await page.locator('.name-input').fill('Testmagier');
  await page.locator('.topbar .icon-btn').first().click();
  await page.locator('.topbar .icon-btn').click();
  const backup = await page.evaluate(() => {
    const s = window.__w1s.Store; return s.collectBackup();
  });
  expect(backup.profiles[0].name).toBe('Testmagier');
  const file = join(tmp, 'backup.json');
  backup.profiles[0].name = 'Zurückgeholt';
  writeFileSync(file, JSON.stringify(backup));
  await page.locator('.import-input').setInputFiles(file);
  await page.waitForFunction(() => window.__w1s && window.__w1s.state.profiles[0].name === 'Zurückgeholt');
});

test('eigene Karte anlegen und benutzen', async ({ page }) => {
  await open(page, { cards: { cards: [] } });
  await page.locator('.card-btn').click();
  await page.locator('.empty .btn').click();
  await page.locator('.form-name').fill('Testzauber');
  await page.locator('.form-min').fill('400');
  await page.locator('.form-max').fill('500');
  await page.locator('.form .btn').last().click();
  await expect(page.locator('.cb-name')).toHaveText('Testzauber');
  await expect(page.locator('.res-normal')).toHaveText('400 – 500');
});

test('Lesezeichen-Code wird angeboten', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await open(page);
  await page.locator('.topbar .icon-btn').click();
  await page.locator('.howto summary').click();
  await page.locator('.howto .btn').click();
  await expect(page.locator('.toast')).toContainText('kopiert');
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  expect(clip.startsWith('javascript:')).toBe(true);
});
